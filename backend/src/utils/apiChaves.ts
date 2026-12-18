import { createHash, randomBytes } from 'node:crypto'
import { prisma } from '../database/client'

/**
 * Chaves de API para aplicações externas.
 *
 * Login de usuário não serve aqui: o token do sistema expira, está preso a uma pessoa e dá
 * acesso a tudo. Uma aplicação externa precisa de uma credencial própria, revogável sem mexer
 * em ninguém, e limitada ao que ela faz.
 *
 * Guarda só o SHA-256 do token. Quem perder a chave gera outra — não existe "ver a chave de
 * novo", e isso é de propósito: um vazamento do banco não entrega acesso a quem o ler.
 */

/**
 * O que cada chave abre. Uma chave nunca serve para mais de uma integração: quem tem a chave
 * do site de agendamento não lê solicitações, e vice-versa.
 */
export const ESCOPOS_CHAVE = ['agenda', 'solicitacoes'] as const
export type EscopoChave = typeof ESCOPOS_CHAVE[number]

export interface ChaveApi {
  id: number
  nome: string
  escopo: EscopoChave
  usuarioId: number | null
  usuarioNome: string | null
  podeLancar: boolean
  ativo: boolean
  criadoEm: string | null
  ultimoUsoEm: string | null
  chamadas: number
}

const hash = (token: string) => createHash('sha256').update(token.trim()).digest('hex')

async function garantirColuna(coluna: string, definicao: string): Promise<void> {
  const [r] = await prisma.$queryRawUnsafe<Array<{ total: number }>>(`
    SELECT COUNT(*) AS total FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'api_chave' AND COLUMN_NAME = ?`, coluna)
  if (Number(r?.total ?? 0)) return
  try {
    await prisma.$executeRawUnsafe(`ALTER TABLE api_chave ADD COLUMN ${coluna} ${definicao}`)
  } catch (e: any) {
    // Dois processos subindo juntos podem tentar criar a mesma coluna.
    if (!String(e?.message ?? e).includes('Duplicate column name')) throw e
  }
}

export async function initApiChaves(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS api_chave (
      id            INT AUTO_INCREMENT PRIMARY KEY,
      nome          VARCHAR(120) NOT NULL,
      token_hash    CHAR(64) NOT NULL,
      ativo         TINYINT(1) NOT NULL DEFAULT 1,
      criado_em     DATETIME NOT NULL DEFAULT NOW(),
      criado_por    INT NULL,
      ultimo_uso_em DATETIME NULL,
      chamadas      INT NOT NULL DEFAULT 0,
      UNIQUE KEY uq_api_chave_token (token_hash)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `)
  // As chaves anteriores ao escopo eram todas da agenda — o DEFAULT as mantém assim.
  await garantirColuna('escopo', `VARCHAR(30) NOT NULL DEFAULT 'agenda'`)
  // Em nome de quem a integração age: é esse usuário que aparece no histórico do que ela grava.
  await garantirColuna('usuario_id', 'INT NULL')
  // Chave de solicitações só lê e gera notas; gravar card novo é liberado à parte, chave a chave.
  await garantirColuna('pode_lancar', 'TINYINT(1) NOT NULL DEFAULT 0')
}

/** Gera a chave e devolve o token em claro — a única vez em que ele existe fora do cliente. */
export async function criarChave(
  nome: string, criadoPor?: number | null,
  opcoes: { escopo?: string; usuarioId?: number | null; podeLancar?: boolean } = {},
): Promise<{ id: number; token: string }> {
  const limpo = String(nome ?? '').trim().slice(0, 120)
  if (!limpo) throw new Error('Dê um nome à chave — é por ele que se sabe o que revogar.')
  const escopo = (opcoes.escopo ?? 'agenda') as EscopoChave
  if (!ESCOPOS_CHAVE.includes(escopo)) throw new Error('Tipo de chave inválido.')
  const usuarioId = Number(opcoes.usuarioId) || null
  if (escopo === 'solicitacoes' && !usuarioId) {
    throw new Error('Escolha o usuário em nome de quem a chave vai gerar as notas.')
  }
  const token = `ca_${randomBytes(24).toString('hex')}`
  await prisma.$executeRawUnsafe(
    `INSERT INTO api_chave (nome, token_hash, criado_por, escopo, usuario_id, pode_lancar)
     VALUES (?,?,?,?,?,?)`,
    limpo, hash(token), criadoPor ?? null, escopo, usuarioId,
    escopo === 'solicitacoes' && opcoes.podeLancar ? 1 : 0)
  const [r] = await prisma.$queryRawUnsafe<any[]>(`SELECT LAST_INSERT_ID() AS id`)
  return { id: Number(r?.id ?? 0), token }
}

export async function listarChaves(): Promise<ChaveApi[]> {
  const linhas = await prisma.$queryRawUnsafe<any[]>(
    `SELECT k.id, k.nome, k.escopo, k.usuario_id, k.pode_lancar, k.ativo, k.criado_em, k.ultimo_uso_em, k.chamadas,
            COALESCE(NULLIF(u.NOME_USUARIO_COMPLETO, ''), u.NOME_USU) AS usuario_nome
       FROM api_chave k
       LEFT JOIN usuario u ON u.COD_USU = k.usuario_id
      ORDER BY k.ativo DESC, k.nome`).catch(() => [])
  return linhas.map((r) => ({
    id: Number(r.id),
    nome: String(r.nome ?? ''),
    escopo: (r.escopo ?? 'agenda') as EscopoChave,
    usuarioId: r.usuario_id ? Number(r.usuario_id) : null,
    usuarioNome: r.usuario_nome ?? null,
    podeLancar: Number(r.pode_lancar) === 1,
    ativo: Number(r.ativo) === 1,
    criadoEm: r.criado_em ?? null,
    ultimoUsoEm: r.ultimo_uso_em ?? null,
    chamadas: Number(r.chamadas ?? 0),
  }))
}

/** Revoga em vez de apagar: o histórico de quem chamou o quê continua fazendo sentido. */
export async function revogarChave(id: number): Promise<void> {
  await prisma.$executeRawUnsafe(`UPDATE api_chave SET ativo = 0 WHERE id = ?`, Number(id))
}

export interface ChaveAutenticada { id: number; nome: string; usuarioId: number | null; podeLancar: boolean }

/**
 * Valida o token e marca o uso. Devolve `null` para chave inexistente, revogada, ausente ou de
 * outro escopo — a rota responde 401 sem distinguir os casos, que é o que se deve a quem não
 * tem acesso.
 */
export async function autenticarChave(
  token: string | undefined, escopo: EscopoChave,
): Promise<ChaveAutenticada | null> {
  const limpo = String(token ?? '').trim()
  if (!limpo) return null
  const [r] = await prisma.$queryRawUnsafe<any[]>(
    `SELECT id, nome, usuario_id, pode_lancar FROM api_chave
      WHERE token_hash = ? AND ativo = 1 AND escopo = ? LIMIT 1`,
    hash(limpo), escopo).catch(() => [])
  if (!r) return null
  prisma.$executeRawUnsafe(
    `UPDATE api_chave SET ultimo_uso_em = NOW(), chamadas = chamadas + 1 WHERE id = ?`,
    Number(r.id)).catch(() => {})
  return {
    id: Number(r.id), nome: String(r.nome ?? ''),
    usuarioId: r.usuario_id ? Number(r.usuario_id) : null,
    podeLancar: Number(r.pode_lancar) === 1,
  }
}

/**
 * Lê o token do cabeçalho X-API-Key ou de Authorization: Bearer — as duas formas que as
 * integrações costumam mandar.
 */
export function tokenDaRequisicao(headers: Record<string, any>): string {
  const cabecalho = headers['x-api-key']
  const auth = String(headers.authorization ?? '')
  return String(
    (Array.isArray(cabecalho) ? cabecalho[0] : cabecalho)
    ?? (auth.toLowerCase().startsWith('bearer ') ? auth.slice(7) : ''))
}

/**
 * Limite de ritmo por chave, em memória.
 *
 * Não é proteção contra abuso distribuído — é o que impede uma integração com laço errado de
 * derrubar o banco. Reinício do processo zera, e isso é aceitável para o que ele protege.
 */
const JANELA_MS = 60_000
const MAX_POR_JANELA = 120
const contadores = new Map<number, { ate: number; usos: number }>()

export function dentroDoLimite(chaveId: number): boolean {
  const agora = Date.now()
  const atual = contadores.get(chaveId)
  if (!atual || agora > atual.ate) {
    contadores.set(chaveId, { ate: agora + JANELA_MS, usos: 1 })
    return true
  }
  atual.usos += 1
  return atual.usos <= MAX_POR_JANELA
}
