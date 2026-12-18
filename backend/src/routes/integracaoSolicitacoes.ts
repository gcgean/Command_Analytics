import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { prisma } from '../database/client'
import {
  autenticarChave, dentroDoLimite, tokenDaRequisicao, type ChaveAutenticada,
} from '../utils/apiChaves'
import { STATUS, gerarNotaAtualizacao } from './solicitacoes'

/**
 * API de solicitações para automatizar as notas de atualização.
 *
 * Faz por fora o que a aba Finalizadas do Mapa de Solicitações faz na tela: listar o que ainda
 * não saiu em nota e gerar a nota das escolhidas, marcando-as. O texto da nota é montado pela
 * mesma função do botão — não existe uma segunda regra de como a nota sai.
 *
 * Só entra chave do escopo `solicitacoes`, e toda chave desse escopo tem um usuário dono: é em
 * nome dele que a marca de nota e o histórico das solicitações são gravados.
 */

/** Os status que a integração enxerga, pelo nome que ela usa nos filtros. */
const STATUS_POR_NOME: Record<string, number> = {
  finalizadas: STATUS.CONCLUIDO,
  aguardando_testes: STATUS.AGUARDANDO_TESTES,
  em_testes: STATUS.EM_TESTES,
}
const NOME_POR_STATUS: Record<number, string> = Object.fromEntries(
  Object.entries(STATUS_POR_NOME).map(([nome, status]) => [status, nome]))

interface RequisicaoComChave extends FastifyRequest {
  chave?: ChaveAutenticada
}

async function exigirChave(request: RequisicaoComChave, reply: FastifyReply) {
  const chave = await autenticarChave(tokenDaRequisicao(request.headers), 'solicitacoes')
  if (!chave) {
    return reply.status(401).send({ error: 'Chave de API ausente ou inválida.' })
  }
  if (!chave.usuarioId) {
    return reply.status(403).send({ error: 'Chave sem usuário dono. Gere outra chave na tela de Chaves de API.' })
  }
  if (!dentroDoLimite(chave.id)) {
    return reply.status(429).send({ error: 'Muitas requisições. Tente de novo em um minuto.' })
  }
  request.chave = chave
}

const ehData = (v: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ''))
const paraLista = (v?: string) =>
  String(v ?? '').split(',').map((x) => Number(x.trim())).filter((n) => Number.isInteger(n) && n > 0)
const nomeUsuario = (u: any) => u?.nomeCompleto || u?.nomeUsu || null

/**
 * Filtro dos status aceitos. Finalizada só conta se passou pelo desenvolvimento, como na aba
 * Finalizadas — senão vem junto todo atendimento de suporte concluído.
 */
function filtroStatusAceitos(statusLista: number[], faixa?: { gte?: Date; lt?: Date }) {
  const grupos: Record<string, any>[] = []
  if (statusLista.includes(STATUS.CONCLUIDO)) {
    grupos.push({
      status: STATUS.CONCLUIDO, desenvolvedorId: { not: null },
      ...(faixa ? { dataFechamento: faixa } : {}),
    })
  }
  const emTeste = statusLista.filter((s) => s !== STATUS.CONCLUIDO)
  if (emTeste.length) {
    // Ainda sem data de fechamento: o período vale pelo último andamento, que o sistema carimba
    // a cada troca de status.
    grupos.push({ status: { in: emTeste }, ...(faixa ? { dataUltAlteracao: faixa } : {}) })
  }
  return grupos
}

export async function integracaoSolicitacoesRoutes(app: FastifyInstance) {
  app.addHook('preHandler', exigirChave)

  /** Confere se a chave está viva, sem efeito nenhum. */
  app.get('/ping', async (request: RequisicaoComChave) => ({
    ok: true, chave: request.chave?.nome, agora: new Date().toISOString(),
  }))

  /**
   * GET /api/integracao/solicitacoes
   * ?status=finalizadas,aguardando_testes,em_testes  (padrão: os três)
   * &projetoId=3,5  &dataInicio=2026-12-01  &dataFim=2026-12-15
   * &semNota=false  (padrão: true — só as que ainda não saíram em nota)
   */
  app.get('/', { schema: { tags: ['Integração'] } }, async (request, reply) => {
    const q = request.query as Record<string, string | undefined>

    const nomes = String(q.status ?? Object.keys(STATUS_POR_NOME).join(','))
      .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
    const invalidos = nomes.filter((n) => !(n in STATUS_POR_NOME))
    if (invalidos.length) {
      return reply.status(400).send({
        error: `Status inválido: ${invalidos.join(', ')}. Use: ${Object.keys(STATUS_POR_NOME).join(', ')}.`,
      })
    }
    const statusLista = [...new Set(nomes.map((n) => STATUS_POR_NOME[n]))]

    if ((q.dataInicio && !ehData(q.dataInicio)) || (q.dataFim && !ehData(q.dataFim))) {
      return reply.status(400).send({ error: 'Datas no formato AAAA-MM-DD.' })
    }
    let faixa: { gte?: Date; lt?: Date } | undefined
    if (q.dataInicio || q.dataFim) {
      faixa = {}
      if (q.dataInicio) faixa.gte = new Date(`${q.dataInicio}T00:00:00`)
      if (q.dataFim) {
        const fim = new Date(`${q.dataFim}T00:00:00`)
        fim.setDate(fim.getDate() + 1)
        faixa.lt = fim
      }
    }

    const where: Record<string, any> = { OR: filtroStatusAceitos(statusLista, faixa) }
    const projetos = paraLista(q.projetoId)
    if (projetos.length) where.projetoId = { in: projetos }

    const itens = await prisma.atendimento.findMany({
      where,
      select: {
        id: true, protocolo: true, status: true, observacoes: true, solucao: true,
        dataFechamento: true, dataUltAlteracao: true, projetoId: true,
        projeto: { select: { nome: true } },
        cliente: { select: { nome: true } },
        desenvolvedor: { select: { nomeUsu: true, nomeCompleto: true } },
      },
      orderBy: { id: 'asc' },
      take: 2000,
    })

    const ids = itens.map((a) => a.id)
    const notas = ids.length
      ? await prisma.$queryRawUnsafe<Array<{ atendimento_id: number; gerada_em: Date }>>(
        `SELECT atendimento_id, gerada_em FROM solicitacao_nota_gerada
          WHERE atendimento_id IN (${ids.map(() => '?').join(',')})`, ...ids)
      : []
    const notaPorId = new Map(notas.map((n) => [Number(n.atendimento_id), n.gerada_em]))

    const semNota = q.semNota !== 'false'
    const data = itens
      .filter((a) => !semNota || !notaPorId.has(a.id))
      .map((a) => ({
        id: a.id,
        protocolo: a.protocolo,
        status: NOME_POR_STATUS[Number(a.status)] ?? String(a.status),
        projetoId: a.projetoId,
        projetoNome: a.projeto?.nome ?? null,
        clienteNome: a.cliente?.nome ?? null,
        desenvolvedorNome: nomeUsuario(a.desenvolvedor),
        dataFechamento: a.dataFechamento,
        dataUltimoAndamento: a.dataUltAlteracao,
        descricao: a.observacoes ?? '',
        solucao: a.solucao ?? '',
        notaGeradaEm: notaPorId.get(a.id) ?? null,
      }))

    return { total: data.length, data }
  })

  /**
   * POST /api/integracao/solicitacoes/notas-atualizacao
   * Body: { ids: [123, 456] }
   *
   * Gera a nota com o mesmo texto do botão da tela e marca as solicitações. Só aceita ids que
   * a listagem acima poderia devolver — a chave não marca solicitação de outra etapa.
   */
  app.post('/notas-atualizacao', { schema: { tags: ['Integração'] } }, async (request: RequisicaoComChave, reply) => {
    const { ids } = (request.body ?? {}) as { ids?: unknown }
    const lista = [...new Set((Array.isArray(ids) ? ids : []).map(Number)
      .filter((n) => Number.isInteger(n) && n > 0))]
    if (!lista.length) return reply.status(400).send({ error: 'Informe os ids das solicitações em "ids".' })
    if (lista.length > 500) return reply.status(400).send({ error: 'No máximo 500 solicitações por nota.' })

    const aceitas = await prisma.atendimento.findMany({
      where: { id: { in: lista }, OR: filtroStatusAceitos(Object.values(STATUS_POR_NOME)) },
      select: { id: true },
    })
    const idsAceitos = new Set(aceitas.map((a) => a.id))
    const recusados = lista.filter((id) => !idsAceitos.has(id))
    if (recusados.length) {
      return reply.status(422).send({
        error: 'Algumas solicitações não existem ou não estão finalizadas, aguardando testes ou em testes.',
        recusados,
      })
    }

    const r = await gerarNotaAtualizacao(
      lista, Number(request.chave!.usuarioId),
      `Incluída na nota de atualização (API: ${request.chave!.nome})`)
    if (!r) return reply.status(404).send({ error: 'Nenhuma das solicitações foi encontrada.' })
    return r
  })
}
