import { prisma } from '../database/client'

/**
 * Cadastro na base própria dos clientes que só existem no PayCore.
 *
 * Quem assina pelo PayCore nasce lá e não existe aqui. Sem `cod_cli` o cliente não aparece na
 * listagem, e sem aparecer na listagem não há prontuário, agendamento nem processo de
 * implantação para ele — a pessoa paga e o atendimento não tem onde registrar nada.
 *
 * O cadastro vai para a faixa 10.000.000+, onde moram os clientes vindos de fora (CRM,
 * importações). Duas razões: o Delphi gera `cod_cli` pela sequência de baixo, e usar a mesma
 * faixa seria disputar número com ele; e as contas de meta e comissão olham só abaixo de
 * 10.000.000, então trazer o histórico do PayCore não mexe em valor já fechado. A tela de
 * Implantação é a exceção deliberada — ela aceita esta faixa quando o cliente veio do PayCore,
 * senão cadastrar não resolveria metade do problema.
 *
 * O CNPJ é a chave. Cliente sem documento no PayCore fica de fora: não há como reconhecê-lo
 * depois, e o cadastro de hoje viraria duplicata no dia em que alguém preencher o documento lá.
 */

export interface ResultadoCadastro {
  /** Tinham documento e ainda não existiam aqui. */
  criados: number
  /** Já existiam na base pelo CNPJ: só faltava o vínculo. */
  vinculados: number
  /** Sem documento no PayCore — nada a fazer até alguém preencher lá. */
  semDocumento: number
  nomes: string[]
  erros: string[]
}

const soDigitos = (v: any) => String(v ?? '').replace(/\D/g, '')

/** O documento como o cadastro legado guarda: com pontuação. */
function formatarDocumento(doc: string): string {
  if (doc.length === 14) {
    return doc.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
  }
  if (doc.length === 11) {
    return doc.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')
  }
  return doc
}

const texto = (v: any, max: number): string | null => {
  const s = String(v ?? '').trim()
  return s ? s.slice(0, max) : null
}

/**
 * O telefone em dígitos, no que cabe em CELULAR_CLI (13 caracteres).
 *
 * O PayCore devolve o número de várias formas — "(96) 91399932", "5399705508", com +55, com
 * ramal. Truncar seria pior que não ter: um telefone cortado parece válido e alguém liga para
 * ele. Então número que não couber em 13 dígitos tenta os últimos 11 (DDD + celular) e, se nem
 * assim fizer sentido, fica de fora.
 */
function telefoneCurto(v: any): string | null {
  const d = String(v ?? '').replace(/\D/g, '')
  if (!d) return null
  if (d.length <= 13) return d.length >= 8 ? d : null
  const ultimos = d.slice(-11)
  return ultimos.length === 11 ? ultimos : null
}

/** O cod_cli de quem já está na base com aquele documento. */
async function buscarPorDocumento(doc: string): Promise<number | null> {
  const [c] = await prisma.$queryRawUnsafe<any[]>(
    `SELECT cod_cli FROM cliente
      WHERE REPLACE(REPLACE(REPLACE(REPLACE(CNPJ_CLI,'.',''),'/',''),'-',''),' ','') = ?
      ORDER BY CASE WHEN COALESCE(ATIVO,'S') = 'S' THEN 0 ELSE 1 END, cod_cli
      LIMIT 1`, doc)
  return c?.cod_cli ? Number(c.cod_cli) : null
}

/**
 * Cria o cliente e devolve o código.
 *
 * O próximo código sai de um `INSERT ... SELECT MAX+1` numa instrução só. Calcular o máximo
 * antes e inserir depois abriria uma janela entre as duas coisas — e a rotina roda de hora em
 * hora enquanto alguém pode estar cadastrando pela tela.
 */
async function criarCliente(pc: any, doc: string): Promise<number | null> {
  const documentoFormatado = formatarDocumento(doc)
  const nome = texto(pc.razao_social, 60) ?? texto(pc.nome_fantasia, 60) ?? 'SEM NOME'

  await prisma.$executeRawUnsafe(
    `INSERT INTO cliente
       (cod_cli, FJ_CLI, NOME_CLI, NOME_FANTASIA, CNPJ_CLI, EMAIL_CLI, CELULAR_CLI,
        ATIVO, BLOQUEADO_CLI, DATACADASTRO_CLI, DATA_DESATIVACAO, COD_CON, receber_carne_impresso)
     SELECT COALESCE(MAX(c.cod_cli), 9999999) + 1,
            ?, ?, ?, ?, ?, ?, 'S', 'S', CURDATE(), '1900-01-01', 1, 'N'
       FROM cliente c WHERE c.cod_cli >= 10000000`,
    doc.length === 11 ? 'F' : 'J',
    nome,
    texto(pc.nome_fantasia, 60),
    documentoFormatado,
    texto(pc.email, 100),
    telefoneCurto(pc.telefone),
  )

  return buscarPorDocumento(doc)
}

/**
 * Traz para a base própria todo cliente do PayCore que ainda não está aqui.
 *
 * Idempotente: roda quantas vezes quiser. O que já tem vínculo é ignorado, e o que existe na
 * base pelo CNPJ é vinculado em vez de duplicado.
 */
export async function cadastrarClientesPaycore(): Promise<ResultadoCadastro> {
  const r: ResultadoCadastro = { criados: 0, vinculados: 0, semDocumento: 0, nomes: [], erros: [] }

  const pendentes = await prisma.$queryRawUnsafe<any[]>(
    `SELECT servidor_id, customer_id, documento, razao_social, nome_fantasia, email, telefone
       FROM paycore_cliente
      WHERE cod_cli IS NULL
      ORDER BY razao_social`).catch(() => [])

  for (const pc of pendentes) {
    const doc = soDigitos(pc.documento)
    if (doc.length !== 11 && doc.length !== 14) {
      r.semDocumento += 1
      continue
    }

    try {
      const existente = await buscarPorDocumento(doc)
      const codCli = existente ?? await criarCliente(pc, doc)
      if (!codCli) {
        r.erros.push(`${pc.razao_social}: cadastrado mas não foi possível reler o código.`)
        continue
      }

      await prisma.$executeRawUnsafe(
        `UPDATE paycore_cliente SET cod_cli = ?
          WHERE servidor_id = ? AND customer_id = ?`,
        codCli, Number(pc.servidor_id), pc.customer_id)

      if (existente) r.vinculados += 1
      else { r.criados += 1; r.nomes.push(`${codCli} · ${pc.razao_social}`) }
    } catch (e: any) {
      r.erros.push(`${pc.razao_social}: ${String(e?.message ?? e).slice(0, 160)}`)
    }
  }

  return r
}

/**
 * Condição SQL que libera, na tela de Implantação, os clientes da faixa externa que vieram do
 * PayCore. `alias` é como a tabela `cliente` foi nomeada na consulta.
 *
 * O filtro original é `cod_cli < 10000000`, que existe para a tela não encher com os mais de
 * mil clientes importados do CRM. Quem paga pelo PayCore não é esse caso: é cliente de verdade,
 * e precisa de processo de implantação como qualquer outro.
 */
export function sqlClienteVisivelNaImplantacao(alias = 'C'): string {
  return `(${alias}.cod_cli < 10000000 OR EXISTS (
    SELECT 1 FROM paycore_cliente pcv WHERE pcv.cod_cli = ${alias}.cod_cli
  ))`
}
