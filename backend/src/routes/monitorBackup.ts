import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import { prisma } from '../database/client'
import { authMiddleware } from '../middleware/auth'

/**
 * Monitor de backup: clientes que estão vendendo no sistema mas cujo backup
 * não está chegando no FTP da Command.
 *
 * A unidade monitorada é a INSTALAÇÃO (uma linha de dados_gerais_clientes =
 * cliente + pasta no FTP), não o cliente: um mesmo cliente pode ter várias
 * pastas (matriz, filial, cópias de teste, instalações abandonadas). Exigir
 * venda recente NA PRÓPRIA LINHA é o que separa a instalação viva da pasta
 * abandonada — uma pasta velha nunca mais vende, então nunca entra na lista.
 *
 * O Delphi grava 2000-01-01 no lugar de NULL em várias colunas de data, por
 * isso qualquer data anterior a 2015 é tratada como "nunca aconteceu".
 */

const DIAS_VENDA_PADRAO = 7
const DIAS_BACKUP_PADRAO = 2
const LIMITE_ITENS = 500

/** Data sentinela do Delphi (2000-01-01) conta como "nunca". */
const SQL_FTP_NUNCA = Prisma.sql`(d.DATA_ULT_FTP IS NULL OR YEAR(d.DATA_ULT_FTP) < 2015)`

type Situacao = 'problemas' | 'atrasado' | 'erro' | 'nunca' | 'ok' | 'todos'

const SITUACOES: Situacao[] = ['problemas', 'atrasado', 'erro', 'nunca', 'ok', 'todos']

function inteiro(valor: unknown, padrao: number, min: number, max: number): number {
  const n = Number(valor)
  if (!Number.isFinite(n)) return padrao
  return Math.min(Math.max(Math.trunc(n), min), max)
}

/**
 * Datas saem do SQL já formatadas como "YYYY-MM-DD HH:mm" no horário do servidor.
 * Passar por `new Date()` aqui seria um erro: o driver entrega DATETIME local
 * rotulado como UTC, e a tela mostraria tudo 3 horas atrás.
 */
function dataOuNula(valor: unknown): string | null {
  const texto = String(valor ?? '').trim()
  if (!texto || texto.startsWith('2000-01-01') || texto < '2015') return null
  return texto
}

export async function monitorBackupRoutes(app: FastifyInstance) {
  // GET /monitor-backup — resumo + lista de instalações
  app.get('/', {
    preHandler: authMiddleware,
    schema: { tags: ['Monitor de Backup'], summary: 'Clientes vendendo sem backup no FTP' },
  }, async (request) => {
    const { diasVenda, diasBackup, situacao, search } = request.query as Record<string, string>

    const janelaVenda = inteiro(diasVenda, DIAS_VENDA_PADRAO, 1, 365)
    const limiteBackup = inteiro(diasBackup, DIAS_BACKUP_PADRAO, 1, 90)
    const filtro: Situacao = SITUACOES.includes(situacao as Situacao) ? (situacao as Situacao) : 'problemas'
    const busca = String(search ?? '').trim()

    // Instalação viva: cliente ativo, não-balcão, da base interna, que vendeu na janela.
    const base = Prisma.sql`
      FROM dados_gerais_clientes d
      JOIN cliente c ON c.cod_cli = d.COD_CLI
      WHERE c.ATIVO = 'S'
        AND COALESCE(c.cod_cla, 0) <> 30
        AND c.cod_cli < 10000000
        AND COALESCE(c.Nao_Verificar_Backup, '') <> 'S'
        AND d.DATA_HORA_ULT_VENDA >= NOW() - INTERVAL ${janelaVenda} DAY
    `

    const atrasado = Prisma.sql`(NOT ${SQL_FTP_NUNCA} AND d.DATA_ULT_FTP < NOW() - INTERVAL ${limiteBackup} DAY)`
    const comErro = Prisma.sql`(COALESCE(d.erro_backup, '') <> '')`

    const [resumoRow] = await prisma.$queryRaw<Array<Record<string, bigint | null>>>`
      SELECT COUNT(*)                                              AS instalacoes,
             COUNT(DISTINCT d.COD_CLI)                             AS clientes,
             SUM(${SQL_FTP_NUNCA})                                 AS nunca,
             SUM(${atrasado})                                      AS atrasadas,
             SUM(${comErro})                                       AS comErro,
             SUM(${SQL_FTP_NUNCA} OR ${atrasado} OR ${comErro})    AS comProblema,
             COUNT(DISTINCT CASE WHEN ${SQL_FTP_NUNCA} OR ${atrasado} OR ${comErro}
                                 THEN d.COD_CLI END)               AS clientesComProblema
      ${base}
    `

    // Clientes marcados no Delphi como "não verificar backup" ficam fora da lista,
    // mas o total aparece na tela pra ninguém achar que a conta não fecha.
    const [ignoradosRow] = await prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT COUNT(*) AS n
        FROM dados_gerais_clientes d
        JOIN cliente c ON c.cod_cli = d.COD_CLI
       WHERE c.ATIVO = 'S'
         AND COALESCE(c.cod_cla, 0) <> 30
         AND c.cod_cli < 10000000
         AND COALESCE(c.Nao_Verificar_Backup, '') = 'S'
         AND d.DATA_HORA_ULT_VENDA >= NOW() - INTERVAL ${janelaVenda} DAY
    `

    const condicoes: Prisma.Sql[] = []
    if (filtro === 'problemas') condicoes.push(Prisma.sql`(${SQL_FTP_NUNCA} OR ${atrasado} OR ${comErro})`)
    if (filtro === 'atrasado') condicoes.push(atrasado)
    if (filtro === 'erro') condicoes.push(comErro)
    if (filtro === 'nunca') condicoes.push(SQL_FTP_NUNCA)
    if (filtro === 'ok') condicoes.push(Prisma.sql`(NOT ${SQL_FTP_NUNCA} AND NOT ${atrasado} AND NOT ${comErro})`)

    if (busca) {
      const like = `%${busca}%`
      condicoes.push(Prisma.sql`(
        c.NOME_CLI LIKE ${like} OR c.NOME_FANTASIA LIKE ${like}
        OR c.CIDRES_CLI LIKE ${like} OR d.PASTA_BACKUP_FTP LIKE ${like}
        OR CAST(d.COD_CLI AS CHAR) = ${busca}
      )`)
    }

    const extras = condicoes.length ? Prisma.sql`AND ${Prisma.join(condicoes, ' AND ')}` : Prisma.empty

    const linhas = await prisma.$queryRaw<any[]>`
      SELECT d.COD_CLI                              AS clienteId,
             COALESCE(NULLIF(c.NOME_FANTASIA, ''), c.NOME_CLI) AS cliente,
             c.CIDRES_CLI                           AS cidade,
             c.ESTRES_CLI                           AS uf,
             COALESCE(NULLIF(c.CELULAR_CLI, ''), c.TELRES_CLI) AS telefone,
             d.cod_emp                              AS codEmp,
             d.PASTA_BACKUP_FTP                     AS pasta,
             DATE_FORMAT(d.DATA_HORA_ULT_VENDA, '%Y-%m-%d %H:%i') AS ultimaVenda,
             DATE_FORMAT(d.DATA_ULT_FTP,        '%Y-%m-%d %H:%i') AS ultimoFtp,
             DATE_FORMAT(d.DATA_ULT_BACKUP,     '%Y-%m-%d %H:%i') AS ultimoBackup,
             DATE_FORMAT(d.DATA_SINCR_DADOS,    '%Y-%m-%d %H:%i') AS ultimaSincronizacao,
             NULLIF(d.erro_backup, '')              AS erroBackup,
             d.tamanho_banco_real                   AS tamanhoBancoMb,
             d.versao_exe_retaguarda                AS versaoRetaguarda,
             d.QTD_CAIXAS_ATIVOS                    AS caixas,
             CASE WHEN ${SQL_FTP_NUNCA} THEN NULL
                  ELSE DATEDIFF(NOW(), d.DATA_ULT_FTP) END AS diasSemBackup,
             CASE WHEN ${SQL_FTP_NUNCA} THEN 'nunca'
                  WHEN ${comErro}       THEN 'erro'
                  WHEN ${atrasado}      THEN 'atrasado'
                  ELSE 'ok' END                     AS situacao
      ${base}
      ${extras}
      ORDER BY (CASE WHEN ${SQL_FTP_NUNCA} THEN 0
                     WHEN ${comErro} THEN 1
                     WHEN ${atrasado} THEN 2
                     ELSE 3 END),
               d.DATA_ULT_FTP ASC
      LIMIT ${LIMITE_ITENS}
    `

    const numero = (v: unknown) => (v === null || v === undefined ? 0 : Number(v))

    return {
      parametros: { diasVenda: janelaVenda, diasBackup: limiteBackup, situacao: filtro, limite: LIMITE_ITENS },
      resumo: {
        instalacoes: numero(resumoRow?.instalacoes),
        clientes: numero(resumoRow?.clientes),
        nunca: numero(resumoRow?.nunca),
        atrasadas: numero(resumoRow?.atrasadas),
        comErro: numero(resumoRow?.comErro),
        comProblema: numero(resumoRow?.comProblema),
        clientesComProblema: numero(resumoRow?.clientesComProblema),
        ignorados: numero(ignoradosRow?.n),
      },
      itens: linhas.map((l) => ({
        clienteId: Number(l.clienteId),
        cliente: l.cliente ?? '—',
        cidade: l.cidade ?? null,
        telefone: l.telefone ?? null,
        uf: l.uf ?? null,
        codEmp: l.codEmp != null ? Number(l.codEmp) : null,
        pasta: l.pasta ?? null,
        ultimaVenda: dataOuNula(l.ultimaVenda),
        ultimoFtp: dataOuNula(l.ultimoFtp),
        ultimoBackup: dataOuNula(l.ultimoBackup),
        ultimaSincronizacao: dataOuNula(l.ultimaSincronizacao),
        erroBackup: l.erroBackup ?? null,
        tamanhoBancoMb: l.tamanhoBancoMb != null ? Number(l.tamanhoBancoMb) : null,
        versaoRetaguarda: l.versaoRetaguarda ?? null,
        caixas: l.caixas != null ? Number(l.caixas) : null,
        diasSemBackup: l.diasSemBackup != null ? Number(l.diasSemBackup) : null,
        situacao: String(l.situacao),
      })),
    }
  })
}
