import type { FastifyInstance } from 'fastify'
import { prisma } from '../database/client'
import { authMiddleware } from '../middleware/auth'

type CertificadoRow = {
  id: number
  razaoEmpresa: string | null
  nomeFantasia: string | null
  cidade: string | null
  telefone: string | null
  celular: string | null
  email: string | null
  cnpj: string | null
  tipo: string | null
  validade: Date | string | null
  ultimaSincronizacao: Date | string | null
  tipoCliente: string | null
  contadorNome: string | null
  contadorTelefone: string | null
  contadorEmail: string | null
}

function toDateOnly(value: Date | string | null | undefined): string | null {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString().slice(0, 10)
}

function diffDaysFromToday(value: Date | string | null | undefined): number | null {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const target = new Date(date)
  target.setHours(0, 0, 0, 0)
  return Math.round((target.getTime() - today.getTime()) / 86400000)
}

function formatSituacao(dias: number | null): string {
  if (dias === null) return 'Sem validade'
  if (dias < 0) return `VENCIDO - ${Math.abs(dias)} DIAS`
  if (dias === 0) return 'VENCE HOJE'
  return `A VENCER - ${dias} DIAS`
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

function endOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0)
}

function addMonths(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, 1)
}

export async function certificadosRoutes(app: FastifyInstance) {
  app.get('/listagem', { preHandler: authMiddleware, schema: { tags: ['Certificados'] } }, async (request) => {
    const { dataIni, dataFin } = request.query as { dataIni?: string; dataFin?: string }
    const hoje = new Date()
    const inicio = dataIni ? new Date(`${dataIni}T00:00:00`) : startOfMonth(hoje)
    const fim = dataFin ? new Date(`${dataFin}T23:59:59`) : endOfMonth(hoje)

    const rows = await prisma.$queryRaw<CertificadoRow[]>`
      SELECT
        C.ID AS id,
        C.RAZAO_EMP AS razaoEmpresa,
        C.NOME_FANTASIA AS nomeFantasia,
        C.CIDADE AS cidade,
        C.TELEFONE AS telefone,
        C.CELULAR_CLI AS celular,
        C.EMAIL_CLI AS email,
        C.CNPJ_CLI AS cnpj,
        C.TIPO AS tipo,
        C.DATA_VAL_CERT_DIG AS validade,
        C.DATA_SINCR_DADOS AS ultimaSincronizacao,
        C.tipo_cliente AS tipoCliente,
        CO.NOME_COMERCIAL AS contadorNome,
        CO.TELEFONE AS contadorTelefone,
        CO.EMAIL AS contadorEmail
      FROM certificados C
      JOIN (
          SELECT
            CNPJ_CLI,
            MAX(CONCAT(DATE_FORMAT(DATA_VAL_CERT_DIG, '%Y%m%d'), LPAD(ID, 12, '0'))) AS K
          FROM certificados
          WHERE DATA_VAL_CERT_DIG BETWEEN ${inicio} AND ${fim}
          GROUP BY CNPJ_CLI
      ) U
        ON U.CNPJ_CLI = C.CNPJ_CLI
       AND U.K = CONCAT(DATE_FORMAT(C.DATA_VAL_CERT_DIG, '%Y%m%d'), LPAD(C.ID, 12, '0'))
      LEFT JOIN (
        SELECT CNPJ_CLI, MAX(cod_cli) AS cod_cli
        FROM cliente
        GROUP BY CNPJ_CLI
      ) CIU ON CIU.CNPJ_CLI = C.CNPJ_CLI
      LEFT JOIN (
        SELECT CE1.*
        FROM contador_cliente CE1
        INNER JOIN (
          SELECT COD_CLIENTE, MAX(ID_REG) AS ID
          FROM contador_cliente
          GROUP BY COD_CLIENTE
        ) Ultimo
          ON CE1.COD_CLIENTE = Ultimo.COD_CLIENTE
         AND CE1.ID_REG = Ultimo.ID
      ) CE ON CE.COD_CLIENTE = CIU.cod_cli
      LEFT JOIN contador CO ON CO.ID_CONTADOR = CE.COD_CONTADOR
      -- Renovado por lançamento manual (mais de 60 dias depois deste vencimento): já não é
      -- contato a fazer. Dentro de 60 dias é o mesmo certificado e vale o sincronizado.
      LEFT JOIN (
        SELECT CL.CNPJ_CLI,
               MAX(COALESCE(I.validade_certificado, DATE_ADD(I.data_indicacao, INTERVAL 365 DAY))) AS mx
          FROM indicacao_contador I
          JOIN cliente CL ON CL.cod_cli = I.id_cliente
         WHERE I.tipo = 0 AND CL.CNPJ_CLI <> ''
         GROUP BY CL.CNPJ_CLI
      ) R ON R.CNPJ_CLI = C.CNPJ_CLI
      WHERE R.mx IS NULL OR R.mx <= DATE_ADD(C.DATA_VAL_CERT_DIG, INTERVAL 60 DAY)
      ORDER BY C.DATA_VAL_CERT_DIG ASC
    `

    /*
     * Certificados lançados na tela de Comissões de Certificado (indicacao_contador, tipo 0).
     * Muitos clientes não sincronizam o certificado; sem isto eles nunca apareceriam aqui.
     *
     * Desde ago/2025 o lançamento do Delphi não grava a validade. Nos 1.378 que gravaram ela
     * é sempre data da indicação + 365 dias (A1), então sem validade usa essa estimativa e a
     * linha sai marcada como estimada.
     *
     * Um por cliente (o de validade mais nova). Some quando há certificado sincronizado do
     * mesmo CNPJ vencendo até 60 dias antes ou depois — é o mesmo certificado, e o
     * sincronizado é o dado mais fiel — ou quando outro cadastro do mesmo CNPJ tem lançamento
     * mais novo.
     */
    const lancados = await prisma.$queryRaw<Array<CertificadoRow & { estimada: number }>>`
      SELECT
        I.id AS id,
        CL.NOME_CLI AS razaoEmpresa,
        CL.NOME_FANTASIA AS nomeFantasia,
        CL.CIDRES_CLI AS cidade,
        CL.TELRES_CLI AS telefone,
        CL.CELULAR_CLI AS celular,
        CL.EMAIL_CLI AS email,
        CL.CNPJ_CLI AS cnpj,
        NULL AS tipo,
        COALESCE(I.validade_certificado, DATE_ADD(I.data_indicacao, INTERVAL 365 DAY)) AS validade,
        IF(I.validade_certificado IS NULL, 1, 0) AS estimada,
        NULL AS ultimaSincronizacao,
        NULL AS tipoCliente,
        CO.NOME_COMERCIAL AS contadorNome,
        CO.TELEFONE AS contadorTelefone,
        CO.EMAIL AS contadorEmail
      FROM indicacao_contador I
      JOIN (
          SELECT
            id_cliente,
            MAX(CONCAT(DATE_FORMAT(COALESCE(validade_certificado, DATE_ADD(data_indicacao, INTERVAL 365 DAY)), '%Y%m%d'),
                       LPAD(id, 12, '0'))) AS K
          FROM indicacao_contador
          WHERE tipo = 0
            AND COALESCE(validade_certificado, DATE_ADD(data_indicacao, INTERVAL 365 DAY)) BETWEEN ${inicio} AND ${fim}
          GROUP BY id_cliente
      ) U
        ON U.id_cliente = I.id_cliente
       AND U.K = CONCAT(DATE_FORMAT(COALESCE(I.validade_certificado, DATE_ADD(I.data_indicacao, INTERVAL 365 DAY)), '%Y%m%d'),
                        LPAD(I.id, 12, '0'))
      JOIN cliente CL ON CL.cod_cli = I.id_cliente
      LEFT JOIN contador CO
        ON CO.ID_CONTADOR = COALESCE(NULLIF(I.id_contador, 0), NULLIF(CL.contador_certificado, 0))
      LEFT JOIN (
        SELECT CNPJ_CLI, MAX(DATA_VAL_CERT_DIG) AS mx
          FROM certificados
         WHERE CNPJ_CLI <> ''
         GROUP BY CNPJ_CLI
      ) S ON S.CNPJ_CLI = CL.CNPJ_CLI
      LEFT JOIN (
        SELECT CL2.CNPJ_CLI,
               MAX(COALESCE(I2.validade_certificado, DATE_ADD(I2.data_indicacao, INTERVAL 365 DAY))) AS mx
          FROM indicacao_contador I2
          JOIN cliente CL2 ON CL2.cod_cli = I2.id_cliente
         WHERE I2.tipo = 0 AND CL2.CNPJ_CLI <> ''
         GROUP BY CL2.CNPJ_CLI
      ) R ON R.CNPJ_CLI = CL.CNPJ_CLI
      WHERE (S.mx IS NULL
             OR S.mx < DATE_SUB(COALESCE(I.validade_certificado, DATE_ADD(I.data_indicacao, INTERVAL 365 DAY)), INTERVAL 60 DAY))
        AND (R.mx IS NULL
             OR R.mx <= COALESCE(I.validade_certificado, DATE_ADD(I.data_indicacao, INTERVAL 365 DAY)))
    `

    // Dois cadastros do mesmo CNPJ com a mesma validade: uma linha só.
    const vistos = new Set<string>()
    const lancadosUnicos = lancados.filter((r) => {
      const chave = String(r.cnpj ?? '').replace(/\D/g, '') || `#${r.id}`
      if (vistos.has(chave)) return false
      vistos.add(chave)
      return true
    })

    const todos = [
      ...rows.map((row) => ({ row, origem: 'sincronizado' as const, estimada: false })),
      ...lancadosUnicos.map((row) => ({ row, origem: 'lancamento' as const, estimada: Number(row.estimada) === 1 })),
    ].sort((a, b) => String(toDateOnly(a.row.validade)).localeCompare(String(toDateOnly(b.row.validade))))

    return todos.map(({ row, origem, estimada }) => {
      const diasParaVencimento = diffDaysFromToday(row.validade)
      return {
        id: Number(row.id),
        origem,
        validadeEstimada: estimada,
        razaoEmpresa: row.razaoEmpresa || '',
        nomeFantasia: row.nomeFantasia || '',
        cidade: row.cidade || '',
        telefone: row.telefone || '',
        celular: row.celular || '',
        email: row.email || '',
        cnpj: row.cnpj || '',
        tipo: row.tipo || '',
        validade: toDateOnly(row.validade),
        ultimaSincronizacao: toDateOnly(row.ultimaSincronizacao),
        tipoCliente: row.tipoCliente || '',
        contadorNome: row.contadorNome || '',
        contadorTelefone: row.contadorTelefone || '',
        contadorEmail: row.contadorEmail || '',
        diasParaVencimento,
        situacao: formatSituacao(diasParaVencimento),
      }
    })
  })

  app.get('/proximos-12-meses', { preHandler: authMiddleware, schema: { tags: ['Certificados'] } }, async () => {
    const hoje = new Date()
    const inicio = startOfMonth(hoje)
    const fim = endOfMonth(addMonths(inicio, 11))

    const rows = await prisma.$queryRaw<Array<{ referencia: string; total: number }>>`
      SELECT
        DATE_FORMAT(base.validade, '%Y-%m') AS referencia,
        COUNT(*) AS total
      FROM (
        -- Mesma regra da listagem: por CNPJ vale o vencimento mais novo, venha ele da
        -- sincronização ou de um lançamento na tela de comissões (validade estimada em
        -- data + 365 quando não gravada). Lançamento a até 60 dias de um sincronizado do
        -- mesmo CNPJ é o mesmo certificado e não entra.
        SELECT v.cnpj, MAX(v.validade) AS validade
        FROM (
          SELECT c.CNPJ_CLI AS cnpj, c.DATA_VAL_CERT_DIG AS validade
          FROM certificados c
          WHERE c.DATA_VAL_CERT_DIG IS NOT NULL
          UNION ALL
          SELECT COALESCE(NULLIF(cl.CNPJ_CLI, ''), CONCAT('#', cl.cod_cli)) AS cnpj,
                 COALESCE(i.validade_certificado, DATE_ADD(i.data_indicacao, INTERVAL 365 DAY)) AS validade
          FROM indicacao_contador i
          JOIN cliente cl ON cl.cod_cli = i.id_cliente
          LEFT JOIN (
            SELECT CNPJ_CLI, MAX(DATA_VAL_CERT_DIG) AS mx
              FROM certificados
             WHERE CNPJ_CLI <> ''
             GROUP BY CNPJ_CLI
          ) s ON s.CNPJ_CLI = cl.CNPJ_CLI
          WHERE i.tipo = 0
            AND (s.mx IS NULL
                 OR s.mx < DATE_SUB(COALESCE(i.validade_certificado, DATE_ADD(i.data_indicacao, INTERVAL 365 DAY)), INTERVAL 60 DAY))
        ) v
        GROUP BY v.cnpj
      ) base
      WHERE base.validade BETWEEN ${inicio} AND ${fim}
      GROUP BY DATE_FORMAT(base.validade, '%Y-%m')
      ORDER BY referencia ASC
    `

    const mapa = new Map<string, number>()
    for (const row of rows) {
      mapa.set(String(row.referencia), Number(row.total ?? 0))
    }

    return Array.from({ length: 12 }, (_, index) => {
      const data = addMonths(inicio, index)
      const referencia = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`
      return {
        referencia,
        mesLabel: data.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '').toUpperCase(),
        total: mapa.get(referencia) ?? 0,
      }
    })
  })
}
