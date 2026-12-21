import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { prisma } from '../database/client'
import { paraLatin1 } from '../utils/textoLatin1'
import {
  autenticarChave, dentroDoLimite, tokenDaRequisicao, type ChaveAutenticada,
} from '../utils/apiChaves'
import {
  STATUS, gerarNotaAtualizacao, lancarSolicitacao, mudarStatusSolicitacao, podeAgirEmSolicitacoes,
} from './solicitacoes'

/**
 * API de solicitações para automatizar as notas de atualização.
 *
 * Faz por fora o que a aba Finalizadas do Mapa de Solicitações faz na tela: listar o que ainda
 * não saiu em nota e gerar a nota das escolhidas, marcando-as. O texto da nota é montado pela
 * mesma função do botão — não existe uma segunda regra de como a nota sai.
 *
 * Só entra chave do escopo `solicitacoes`, e toda chave desse escopo tem um usuário dono: é em
 * nome dele que a marca de nota e o histórico das solicitações são gravados.
 *
 * Gravar — lançar card novo ou mudar a etapa — é liberado à parte (`pode_lancar` na chave) e
 * ainda exige que o dono tenha, na tela, a permissão de agir nas solicitações.
 */

/** As etapas que a integração pode marcar, pelo nome que ela usa. */
const STATUS_GRAVAVEIS: Record<string, number> = {
  em_desenvolvimento: STATUS.EM_DESENVOLVIMENTO,
  aguardando_testes: STATUS.AGUARDANDO_TESTES,
}
/** Card fechado não se reabre por integração — só pela tela, por alguém olhando. */
const STATUS_FECHADOS: number[] = [STATUS.CONCLUIDO, STATUS.CANCELADO, STATUS.ARQUIVADO]

/** Janela em que a mesma descrição para o mesmo cliente é tratada como reenvio. */
const JANELA_DUPLICADO_MIN = 10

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
const soDigitos = (v: any) => String(v ?? '').replace(/\D/g, '')

/**
 * Acha o cliente pelo código ou pelo CPF/CNPJ. O documento é gravado com ou sem máscara,
 * conforme quem cadastrou — por isso a comparação é só pelos dígitos. Mais de um cadastro com
 * o mesmo documento é recusado: escolher um ao acaso lançaria o card no cliente errado.
 */
async function resolverCliente(clienteId: any, documento: any):
  Promise<{ ok: true; id: number } | { ok: false; erro: string }> {
  if (clienteId) {
    const id = Number(clienteId)
    const c = Number.isInteger(id) && id > 0
      ? await prisma.cliente.findUnique({ where: { id }, select: { id: true } })
      : null
    return c ? { ok: true, id: c.id } : { ok: false, erro: `Cliente ${clienteId} não encontrado.` }
  }
  const doc = soDigitos(documento)
  if (doc.length !== 11 && doc.length !== 14) {
    return { ok: false, erro: 'Informe clienteId ou documento (CPF com 11 dígitos ou CNPJ com 14).' }
  }
  const achados = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
    `SELECT cod_cli AS id FROM cliente
      WHERE REPLACE(REPLACE(REPLACE(REPLACE(CNPJ_CLI, '.', ''), '/', ''), '-', ''), ' ', '') = ?
      LIMIT 2`, doc)
  if (!achados.length) return { ok: false, erro: `Nenhum cliente com o documento ${doc}.` }
  if (achados.length > 1) {
    return { ok: false, erro: `Mais de um cliente com o documento ${doc}. Informe o clienteId.` }
  }
  return { ok: true, id: Number(achados[0].id) }
}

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

/** Banco "Server" em banco_dados_versoes — o que marca cada versão liberada. */
const BANCO_SERVER = 1

/** Última versão do banco Server, a mesma da tela Controle de Versões > Bancos de Dados. */
async function ultimaVersaoServer(): Promise<{ versao: number; data: string } | null> {
  // A data sai como texto: é um dia sem hora, e virar Date aqui poderia recuá-la pelo fuso.
  const [v] = await prisma.$queryRawUnsafe<Array<{ versao: number; data: string }>>(
    `SELECT versao, DATE_FORMAT(data, '%Y-%m-%d') AS data FROM banco_versoes
      WHERE banco_id = ? AND data IS NOT NULL
      ORDER BY data DESC, id DESC LIMIT 1`, BANCO_SERVER)
  return v ? { versao: Number(v.versao), data: String(v.data) } : null
}

/** Motivo de a chave não poder gravar, ou null se pode. */
async function bloqueioDeGravacao(chave: ChaveAutenticada): Promise<string | null> {
  if (!chave.podeLancar) return 'Esta chave não tem permissão para lançar ou mudar a etapa de solicitações.'
  if (!(await podeAgirEmSolicitacoes(Number(chave.usuarioId)))) {
    return 'O usuário dono da chave não tem permissão para agir nas solicitações.'
  }
  return null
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
   * &desdeUltimaVersao=true  (começa no dia da última versão do banco Server; dataInicio, se
   *                           vier, prevalece)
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
    let dataInicio = q.dataInicio || null
    let versaoBanco: number | null = null
    if (q.desdeUltimaVersao === 'true' && !dataInicio) {
      const ultima = await ultimaVersaoServer()
      // Sem versão não há de onde começar: devolver tudo seria responder outra pergunta.
      if (!ultima) return reply.status(409).send({ error: 'Nenhuma versão do banco Server com data. Informe dataInicio.' })
      dataInicio = ultima.data
      versaoBanco = ultima.versao
    }
    let faixa: { gte?: Date; lt?: Date } | undefined
    if (dataInicio || q.dataFim) {
      faixa = {}
      if (dataInicio) faixa.gte = new Date(`${dataInicio}T00:00:00`)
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

    return { total: data.length, periodo: { dataInicio, dataFim: q.dataFim || null, versaoBanco }, data }
  })

  /** Projetos ativos — os ids que o lançamento aceita em projetoId. */
  app.get('/projetos', { schema: { tags: ['Integração'] } }, async () => {
    const projetos = await prisma.projeto.findMany({
      where: { ativo: true }, select: { id: true, nome: true }, orderBy: { nome: 'asc' },
    })
    return { data: projetos }
  })

  /** Usuários ativos — os ids que o lançamento aceita em desenvolvedorId e tecnicoId. */
  app.get('/usuarios', { schema: { tags: ['Integração'] } }, async () => {
    const usuarios = await prisma.usuario.findMany({
      where: { ativo: 'S' }, select: { id: true, nomeUsu: true, nomeCompleto: true },
      orderBy: { nomeUsu: 'asc' },
    })
    return { data: usuarios.map((u) => ({ id: u.id, nome: nomeUsuario(u) })) }
  })

  /**
   * POST /api/integracao/solicitacoes
   * Body: { clienteId | documento, descricao, projetoId, desenvolvedorId,
   *         status?, tecnicoId?, urgente?, bugSistema? }
   *
   * Lança o card como a tela de Novo atendimento: mesmas validações, log, auditoria e aviso ao
   * desenvolvedor. Quem lança é o dono da chave.
   */
  app.post('/', { schema: { tags: ['Integração'] } }, async (request: RequisicaoComChave, reply) => {
    const chave = request.chave!
    const usuarioId = Number(chave.usuarioId)
    const bloqueio = await bloqueioDeGravacao(chave)
    if (bloqueio) return reply.status(403).send({ error: bloqueio })

    const b = (request.body ?? {}) as Record<string, any>
    const descricao = String(b.descricao ?? '').trim()
    if (!descricao) return reply.status(400).send({ error: 'Informe a descricao da solicitação.' })

    const cliente = await resolverCliente(b.clienteId, b.documento)
    if (!cliente.ok) return reply.status(400).send({ error: cliente.erro })

    const projetoId = Number(b.projetoId)
    const projeto = Number.isInteger(projetoId) && projetoId > 0
      ? await prisma.projeto.findFirst({ where: { id: projetoId, ativo: true }, select: { id: true } })
      : null
    if (!projeto) return reply.status(400).send({ error: 'projetoId inválido ou inativo. Veja GET /projetos.' })

    const idsUsuario = [b.desenvolvedorId, b.tecnicoId].filter((v) => v !== undefined && v !== null && v !== '')
      .map(Number)
    if (idsUsuario.some((n) => !Number.isInteger(n) || n <= 0)) {
      return reply.status(400).send({ error: 'desenvolvedorId e tecnicoId devem ser ids de usuário. Veja GET /usuarios.' })
    }
    if (idsUsuario.length) {
      const ativos = await prisma.usuario.count({ where: { id: { in: idsUsuario }, ativo: 'S' } })
      if (ativos !== new Set(idsUsuario).size) {
        return reply.status(400).send({ error: 'desenvolvedorId ou tecnicoId não é um usuário ativo. Veja GET /usuarios.' })
      }
    }

    // Reenvio ou laço do outro sistema: o mesmo texto para o mesmo cliente há poucos minutos é o
    // mesmo card. O texto é comparado já convertido, como fica gravado.
    const limite = new Date(Date.now() - JANELA_DUPLICADO_MIN * 60_000)
    const recentes = await prisma.atendimento.findMany({
      where: { clienteId: cliente.id, dataAbertura: { gte: limite } },
      select: { id: true, observacoes: true },
    })
    const alvo = paraLatin1(descricao).slice(0, 5000).trim()
    const repetido = recentes.find((a) => String(a.observacoes ?? '').trim() === alvo)
    if (repetido) {
      return reply.status(409).send({
        error: `Já existe uma solicitação igual para este cliente lançada há menos de ${JANELA_DUPLICADO_MIN} minutos.`,
        id: repetido.id,
      })
    }

    const r = await lancarSolicitacao({
      clienteId: cliente.id,
      observacoes: descricao,
      projetoId,
      desenvolvedorId: b.desenvolvedorId,
      tecnicoId: b.tecnicoId,
      status: b.status,
      urgente: b.urgente === true,
      bugSistema: b.bugSistema === true,
    }, usuarioId, `Atendimento lançado (API: ${chave.nome})`)
    if (!r.ok) return reply.status(r.status).send({ error: r.erro })
    return reply.status(201).send({ ok: true, id: r.id })
  })

  /**
   * PATCH /api/integracao/solicitacoes/:id/status
   * Body: { status: "em_desenvolvimento" | "aguardando_testes", observacao? }
   *
   * Mesmas travas da tela (projeto informado; desenvolvedor vinculado para ir a desenvolvimento),
   * mais uma: card concluído, cancelado ou arquivado não se mexe por aqui.
   */
  app.patch('/:id/status', { schema: { tags: ['Integração'] } }, async (request: RequisicaoComChave, reply) => {
    const chave = request.chave!
    const bloqueio = await bloqueioDeGravacao(chave)
    if (bloqueio) return reply.status(403).send({ error: bloqueio })

    const id = Number((request.params as { id: string }).id)
    if (!Number.isInteger(id) || id <= 0) return reply.status(400).send({ error: 'Id inválido.' })

    const b = (request.body ?? {}) as { status?: string; observacao?: string }
    const status = STATUS_GRAVAVEIS[String(b.status ?? '').trim().toLowerCase()]
    if (!status) {
      return reply.status(400).send({ error: `Status inválido. Use: ${Object.keys(STATUS_GRAVAVEIS).join(', ')}.` })
    }

    const atual = await prisma.atendimento.findUnique({ where: { id }, select: { status: true } })
    if (!atual) return reply.status(404).send({ error: 'Solicitação não encontrada.' })
    if (STATUS_FECHADOS.includes(Number(atual.status))) {
      return reply.status(409).send({ error: 'A solicitação está concluída, cancelada ou arquivada. Reabra pela tela.' })
    }
    // Já está na etapa pedida: nada a fazer, e não vale poluir o log nem notificar de novo.
    if (Number(atual.status) === status) return { ok: true, alterado: false }

    const observacao = typeof b.observacao === 'string' ? b.observacao.slice(0, 250) : undefined
    const r = await mudarStatusSolicitacao(id, status, observacao, Number(chave.usuarioId), ` (API: ${chave.nome})`)
    if (!r.ok) return reply.status(r.status).send({ error: r.erro })
    return { ok: true, alterado: true }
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
