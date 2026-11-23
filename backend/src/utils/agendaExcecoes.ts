import { prisma } from '../database/client'

/**
 * Exceções de disponibilidade: o que vale em UMA data, por cima da regra semanal.
 *
 * A configuração de disponibilidade responde "como é a semana do técnico". O que faltava era
 * responder "e nesta terça?" — uma apresentação que passa do fim do expediente, um plantão de
 * sábado, uma folga, um feriado. Antes disso só havia dois caminhos, os dois ruins: alterar o
 * dia da semana (e com ele todas as outras terças, na esperança de lembrar de desfazer) ou
 * criar uma segunda linha de disponibilidade com data_inicio = data_fim, que nem funcionava —
 * a janela do dia continuava vindo da configuração semanal, que é por técnico e dia da semana,
 * não por linha.
 *
 * A exceção manda no dia inteiro: quando existe uma para a data, a regra semanal não é
 * consultada. É o ponto: ela existe justamente para dizer o que a regra não diz.
 *
 * `disponivel = 0` é a folga — nenhum horário naquele dia, mesmo que a semana diga que trabalha.
 */

export interface ExcecaoDisponibilidade {
  id: number
  tecnicoId: number
  tecnicoNome: string | null
  data: string
  disponivel: boolean
  horaInicio: string | null
  horaFim: string | null
  intervaloMin: number
  intervaloIni: string | null
  intervaloFim: string | null
  motivo: string | null
}

export async function initAgendaExcecoes(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS tecnico_disponibilidade_excecao (
      id            INT AUTO_INCREMENT PRIMARY KEY,
      cod_tecnico   INT NOT NULL,
      data          DATE NOT NULL,
      -- 0 = folga: o dia inteiro fora, mesmo que a semana diga que trabalha.
      disponivel    TINYINT(1) NOT NULL DEFAULT 1,
      hora_inicio   VARCHAR(5) NULL,
      hora_fim      VARCHAR(5) NULL,
      intervalo_min INT NOT NULL DEFAULT 60,
      intervalo_ini VARCHAR(5) NULL,
      intervalo_fim VARCHAR(5) NULL,
      motivo        VARCHAR(200) NULL,
      criado_em     DATETIME NOT NULL DEFAULT NOW(),
      criado_por    INT NULL,
      -- Uma exceção por técnico e dia: duas respostas para a mesma pergunta não existem.
      UNIQUE KEY uk_excecao_tecnico_data (cod_tecnico, data),
      INDEX idx_excecao_data (data)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `)
}

const hhmm = (v: any): string | null => {
  if (!v) return null
  const s = v instanceof Date
    ? `${String(v.getUTCHours()).padStart(2, '0')}:${String(v.getUTCMinutes()).padStart(2, '0')}`
    : String(v).substring(0, 5)
  return /^\d{2}:\d{2}$/.test(s) ? s : null
}

const ymd = (v: any): string => (v instanceof Date
  ? v.toISOString().substring(0, 10)
  : String(v ?? '').substring(0, 10))

function mapear(r: any): ExcecaoDisponibilidade {
  return {
    id: Number(r.id),
    tecnicoId: Number(r.cod_tecnico),
    tecnicoNome: r.tecnicoNome ?? null,
    data: ymd(r.data),
    disponivel: Number(r.disponivel ?? 1) === 1,
    horaInicio: hhmm(r.hora_inicio),
    horaFim: hhmm(r.hora_fim),
    intervaloMin: Number(r.intervalo_min ?? 60) || 60,
    intervaloIni: hhmm(r.intervalo_ini),
    intervaloFim: hhmm(r.intervalo_fim),
    motivo: r.motivo ?? null,
  }
}

/** As exceções de um intervalo de datas, indexadas por `tecnicoId|AAAA-MM-DD`. */
export async function excecoesPorTecnicoData(
  tecnicoIds: number[], dataInicio: string, dataFim: string,
): Promise<Map<string, ExcecaoDisponibilidade>> {
  const mapa = new Map<string, ExcecaoDisponibilidade>()
  if (!tecnicoIds.length) return mapa
  const linhas = await prisma.$queryRawUnsafe<any[]>(
    `SELECT * FROM tecnico_disponibilidade_excecao
      WHERE cod_tecnico IN (${tecnicoIds.map(() => '?').join(',')})
        AND data BETWEEN ? AND ?`,
    ...tecnicoIds, dataInicio, dataFim,
  ).catch(() => [])
  for (const r of linhas) {
    const e = mapear(r)
    mapa.set(`${e.tecnicoId}|${e.data}`, e)
  }
  return mapa
}

/** A exceção de um técnico em uma data, ou null. */
export async function excecaoDoDia(
  tecnicoId: number, data: string,
): Promise<ExcecaoDisponibilidade | null> {
  const [r] = await prisma.$queryRawUnsafe<any[]>(
    `SELECT * FROM tecnico_disponibilidade_excecao WHERE cod_tecnico = ? AND data = ? LIMIT 1`,
    Number(tecnicoId), data,
  ).catch(() => [])
  return r ? mapear(r) : null
}

export async function listarExcecoes(
  dataInicio?: string, dataFim?: string,
): Promise<ExcecaoDisponibilidade[]> {
  const cond: string[] = []
  const vals: any[] = []
  if (dataInicio) { cond.push('e.data >= ?'); vals.push(dataInicio) }
  if (dataFim) { cond.push('e.data <= ?'); vals.push(dataFim) }
  const linhas = await prisma.$queryRawUnsafe<any[]>(
    `SELECT e.*, COALESCE(u.NOME_USUARIO_COMPLETO, u.NOME_USU) AS tecnicoNome
       FROM tecnico_disponibilidade_excecao e
       LEFT JOIN usuario u ON u.COD_USU = e.cod_tecnico
      ${cond.length ? `WHERE ${cond.join(' AND ')}` : ''}
      ORDER BY e.data DESC, tecnicoNome`,
    ...vals,
  ).catch(() => [])
  return linhas.map(mapear)
}

export interface EntradaExcecao {
  tecnicoId: number
  data: string
  disponivel?: boolean
  horaInicio?: string | null
  horaFim?: string | null
  intervaloMin?: number | null
  intervaloIni?: string | null
  intervaloFim?: string | null
  motivo?: string | null
}

/**
 * Grava a exceção. Substitui a que já existir para aquele técnico naquele dia.
 *
 * Lança com mensagem pronta para o usuário: quem está liberando um horário precisa saber o que
 * está errado, não receber "erro ao salvar".
 */
export async function salvarExcecao(e: EntradaExcecao, criadoPor?: number | null): Promise<void> {
  const tecnicoId = Number(e.tecnicoId)
  if (!Number.isFinite(tecnicoId) || tecnicoId <= 0) throw new Error('Informe o técnico.')
  const data = ymd(e.data)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error('Data inválida.')

  const disponivel = e.disponivel !== false
  const ini = hhmm(e.horaInicio)
  const fim = hhmm(e.horaFim)

  if (disponivel) {
    if (!ini || !fim) throw new Error('Informe a hora de início e de fim da exceção.')
    const [hi, mi] = ini.split(':').map(Number)
    const [hf, mf] = fim.split(':').map(Number)
    if (hf * 60 + mf <= hi * 60 + mi) throw new Error('A hora de fim precisa ser depois da de início.')
  }

  const [u] = await prisma.$queryRawUnsafe<any[]>(
    `SELECT COD_USU FROM usuario WHERE COD_USU = ? LIMIT 1`, tecnicoId)
  if (!u) throw new Error('Técnico não encontrado no cadastro.')

  const intervaloMin = Number(e.intervaloMin)

  await prisma.$executeRawUnsafe(
    `INSERT INTO tecnico_disponibilidade_excecao
       (cod_tecnico, data, disponivel, hora_inicio, hora_fim, intervalo_min,
        intervalo_ini, intervalo_fim, motivo, criado_por)
     VALUES (?,?,?,?,?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE
       disponivel = VALUES(disponivel), hora_inicio = VALUES(hora_inicio),
       hora_fim = VALUES(hora_fim), intervalo_min = VALUES(intervalo_min),
       intervalo_ini = VALUES(intervalo_ini), intervalo_fim = VALUES(intervalo_fim),
       motivo = VALUES(motivo), criado_por = VALUES(criado_por), criado_em = NOW()`,
    tecnicoId, data, disponivel ? 1 : 0,
    disponivel ? ini : null, disponivel ? fim : null,
    Number.isFinite(intervaloMin) && intervaloMin > 0 ? intervaloMin : 60,
    hhmm(e.intervaloIni), hhmm(e.intervaloFim),
    String(e.motivo ?? '').slice(0, 200) || null,
    criadoPor ?? null,
  )
}

export async function removerExcecao(id: number): Promise<void> {
  await prisma.$executeRawUnsafe(
    `DELETE FROM tecnico_disponibilidade_excecao WHERE id = ?`, Number(id))
}
