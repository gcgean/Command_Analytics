import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { Prisma } from '@prisma/client'
import { prisma } from '../database/client'
import { authMiddleware } from '../middleware/auth'
import { getUserPermissions } from './grupos'
import { registrarAuditoria } from '../utils/auditoria'
import { notificarAtualizacaoSolicitacao } from '../utils/notificacoesSolicitacoes'
import { SISTEMAS_VERSAO, type SistemaVersao } from './projetos'
import { compararVersao, versoesMaisNovasDoCliente } from '../utils/versaoInstaladaCliente'
import { ProvedorDeepSeek, MSG_IA_LENTA } from '../ia/deepseek'
import { obterConfigIA } from '../ia/config'
import { registrarArquivamento, consumirArquivamento, infoArquivamento } from '../utils/arquivoSolicitacoes'
import { paraLatin1 } from '../utils/textoLatin1'



// Códigos de Status_Atendimento — contrato com o sistema Delphi legado (UMapaAtendimentos.pas,
// combo CbSituacao). Não existe status 15. Alterar esses números quebra o fluxo real de
// suporte/desenvolvimento, porque o Delphi grava nessa mesma tabela em produção.
export const STATUS = {
  EM_FILA: 1,
  EM_ATENDIMENTO: 2,
  AGUARDANDO_CLIENTE: 3,
  AGUARDANDO_ANALISE_DEV: 4,
  EM_ANALISE_DEV: 5,
  AGUARDANDO_PROCEDIMENTO_SUPORTE: 6,
  CONCLUIDO: 7,
  CANCELADO: 8,
  AGUARDANDO_TESTES: 9,
  EM_TESTES: 10,
  TESTADO_OK: 11,
  APROVADO_DEV: 12,
  EM_DESENVOLVIMENTO: 13,
  ARQUIVADO: 14,
  CORRIGIDO_DEV: 16,
  TESTADO_COM_ERRO: 17,
} as const

// Abas do mapa, exatamente como o Delphi as consulta.
export const STATUS_SUPORTE = [1, 2, 3, 6, 13, 16, 17]
export const STATUS_TESTES = [9, 10, 11, 16, 17]
// Aba única "Backlog de Desenvolvimento" — os filtros da tela substituem a antiga aba separada
// de testes, então por padrão mostra as duas frentes juntas.
const STATUS_BACKLOG = Array.from(new Set([...STATUS_SUPORTE, ...STATUS_TESTES]))
// "Aguardando Análise Dev" vem junto na carga pra poder ser filtrada, contada e achada na busca —
// mas a tela esconde essa etapa na visão "Todas as etapas": são quase 200 cards herdados do Delphi,
// abertos há mais de um ano, que entupiriam o Backlog. Sem isso, card movido pra ela sumia de vez.
const STATUS_MAPA = [...STATUS_BACKLOG, STATUS.AGUARDANDO_ANALISE_DEV]

// Status em que o atendimento fica "parado esperando alguém" — passando de 3 dias nesse
// estado o Delphi pinta o card de vermelho.
const STATUS_CONTAM_ATRASO = [1, 4, 6]
const DIAS_PARA_ATRASO = 3

const nome = (u: any) => u?.nomeCompleto || u?.nomeUsu || null

const INCLUDE_CARD = {
  cliente: { select: { id: true, nome: true, curvaABC: true, telefone: true } },
  tecnico: { select: { id: true, nomeUsu: true, nomeCompleto: true } },
  desenvolvedor: { select: { id: true, nomeUsu: true, nomeCompleto: true } },
  projeto: { select: { id: true, nome: true, cor: true } },
} as const

/**
 * Marca quais solicitações já entraram numa nota de atualização. Fica em tabela à parte: é
 * informação da nossa rotina de release, não do atendimento em si, e `atendimentos` é do Delphi.
 */
export async function initNotasGeradas(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS solicitacao_nota_gerada (
      atendimento_id INT PRIMARY KEY,
      gerada_em      DATETIME NOT NULL DEFAULT NOW(),
      usuario_id     INT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `)
}

function paraCard(a: any) {
  const { cliente, tecnico, desenvolvedor, projeto, ...rest } = a
  const referencia = a.dataAtendimento ?? a.dataAbertura
  const diasParado = referencia
    ? Math.floor((Date.now() - new Date(referencia).getTime()) / 86_400_000)
    : 0
  return {
    ...rest,
    clienteNome: cliente?.nome ?? '',
    clienteCurva: cliente?.curvaABC ?? null,
    clienteTelefone: cliente?.telefone ?? null,
    projetoNome: projeto?.nome ?? null,
    projetoCor: projeto?.cor ?? null,
    tecnicoNome: nome(tecnico),
    desenvolvedorNome: nome(desenvolvedor),
    diasParado,
    atrasado: diasParado > DIAS_PARA_ATRASO && STATUS_CONTAM_ATRASO.includes(Number(a.status)),
  }
}

/** paraCard + nome de quem cancelou — não há relação Prisma pra cod_usu_cancelamento. */
async function paraCardsComCancelamento(itens: Array<{ usuarioCancelamentoId: number | null }>) {
  const ids = [...new Set(itens.map((a) => a.usuarioCancelamentoId).filter((x): x is number => !!x))]
  const usuarios = ids.length
    ? await prisma.usuario.findMany({ where: { id: { in: ids } }, select: { id: true, nomeUsu: true, nomeCompleto: true } })
    : []
  return itens.map((a) => ({
    ...paraCard(a),
    canceladoPorNome: a.usuarioCancelamentoId ? nome(usuarios.find((u) => u.id === a.usuarioCancelamentoId)) : null,
  }))
}

/**
 * Preenche quantos anexos cada card tem. A tabela agendamento_anexo é SQL puro (não é modelo
 * Prisma), então não dá pra pedir _count no include — uma query agrupada só pelos ids da página
 * resolve com um roundtrip, usando o índice (tabela, registro_id).
 */
async function comAnexos<T extends { id: number }>(
  cards: T[],
): Promise<Array<T & { anexos: number; notaGeradaEm: Date | null }>> {
  if (!cards.length) return []
  const ids = Prisma.join(cards.map((c) => Number(c.id)))
  const linhas = await prisma.$queryRaw<Array<{ registroId: number; total: bigint | number }>>`
    SELECT registro_id AS registroId, COUNT(*) AS total
      FROM agendamento_anexo
     WHERE tabela = 'atendimentos' AND registro_id IN (${ids})
     GROUP BY registro_id
  `
  const porId = new Map(linhas.map((l) => [Number(l.registroId), Number(l.total)]))

  // Marca de "já saiu em nota de atualização" — vem junto pra o card mostrar o ícone sem uma
  // segunda chamada por cartão.
  const notas = await prisma.$queryRaw<Array<{ atendimento_id: number; gerada_em: Date }>>`
    SELECT atendimento_id, gerada_em FROM solicitacao_nota_gerada WHERE atendimento_id IN (${ids})
  `
  const notaPorId = new Map(notas.map((n) => [Number(n.atendimento_id), n.gerada_em]))

  return cards.map((c) => ({
    ...c,
    anexos: porId.get(Number(c.id)) ?? 0,
    notaGeradaEm: notaPorId.get(Number(c.id)) ?? null,
  }))
}

/** Lista legível das diferenças entre o registro antes e os dados gravados na alteração. */
async function descreverMudancas(antes: Record<string, any>, depois: Record<string, any>): Promise<string[]> {
  const mudou = (campo: string) =>
    depois[campo] !== undefined && String(antes[campo] ?? '').trim() !== String(depois[campo] ?? '').trim()
  const trecho = (t: unknown) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 150) || '(vazio)'
  const simNao = (v: unknown) => (v === 'S' ? 'sim' : 'não')

  const idsUsuario = ['tecnicoId', 'desenvolvedorId']
    .flatMap((c) => (mudou(c) ? [antes[c], depois[c]] : []))
    .filter(Boolean)
    .map(Number)
  const idsCliente = mudou('clienteId') ? [antes.clienteId, depois.clienteId].filter(Boolean).map(Number) : []
  const idsProjeto = mudou('projetoId') ? [antes.projetoId, depois.projetoId].filter(Boolean).map(Number) : []

  const [usuarios, clientes, projetos] = await Promise.all([
    idsUsuario.length
      ? prisma.usuario.findMany({ where: { id: { in: idsUsuario } }, select: { id: true, nomeUsu: true, nomeCompleto: true } })
      : Promise.resolve([]),
    idsCliente.length
      ? prisma.cliente.findMany({ where: { id: { in: idsCliente } }, select: { id: true, nome: true } })
      : Promise.resolve([]),
    idsProjeto.length
      ? prisma.projeto.findMany({ where: { id: { in: idsProjeto } }, select: { id: true, nome: true } })
      : Promise.resolve([]),
  ])
  const nomeUsuario = (uid: unknown) =>
    uid ? nome(usuarios.find((u) => u.id === Number(uid))) ?? `#${uid}` : 'ninguém'
  const nomeCliente = (cid: unknown) => (cid ? clientes.find((c) => c.id === Number(cid))?.nome ?? `#${cid}` : 'nenhum')
  const nomeProjeto = (pid: unknown) => (pid ? projetos.find((p) => p.id === Number(pid))?.nome ?? `#${pid}` : 'nenhum')

  const linhas: string[] = []
  if (mudou('clienteId')) linhas.push(`Cliente: ${nomeCliente(antes.clienteId)} → ${nomeCliente(depois.clienteId)}`)
  if (mudou('projetoId')) linhas.push(`Projeto: ${nomeProjeto(antes.projetoId)} → ${nomeProjeto(depois.projetoId)}`)
  if (mudou('tecnicoId')) linhas.push(`Técnico: ${nomeUsuario(antes.tecnicoId)} → ${nomeUsuario(depois.tecnicoId)}`)
  if (mudou('desenvolvedorId'))
    linhas.push(`Desenvolvedor: ${nomeUsuario(antes.desenvolvedorId)} → ${nomeUsuario(depois.desenvolvedorId)}`)
  // 'N' e vazio significam a mesma coisa nesses campos (o Delphi grava um, a tela grava o outro).
  const mudouFlag = (campo: string) => depois[campo] !== undefined && simNao(antes[campo]) !== simNao(depois[campo])
  if (mudouFlag('prioritario')) linhas.push(`Urgente: ${simNao(antes.prioritario)} → ${simNao(depois.prioritario)}`)
  if (mudouFlag('bugSistema')) linhas.push(`Bug do sistema: ${simNao(antes.bugSistema)} → ${simNao(depois.bugSistema)}`)
  if (mudou('observacoes')) linhas.push(`Descrição alterada. Antes: "${trecho(antes.observacoes)}"`)
  if (mudou('solucao')) linhas.push(`Solução: "${trecho(depois.solucao)}"`)
  return linhas
}

/**
 * Equivalente ao dm.GravaLogdoATendimento do Delphi. A tabela log_atendimento não tem chave
 * primária, então não dá pra modelar no Prisma — vai em SQL puro mesmo.
 */
async function gravarLog(atendimentoId: number, usuarioId: number, observacao: string) {
  await prisma.$executeRaw`
    INSERT INTO log_atendimento (cod_Atendimento, obs_atendimento, data_hora_log, cod_usu)
    VALUES (${atendimentoId}, ${paraLatin1(observacao).slice(0, 300)}, NOW(), ${usuarioId})
  `
}

/**
 * Equivalente ao AlterarStatusAtendimento do Delphi: muda o status e carimba Data_Ult_alteracao,
 * sempre acompanhado de um registro no log.
 */
async function alterarStatus(atendimentoId: number, usuarioId: number, status: number, log: string) {
  await prisma.atendimento.update({
    where: { id: atendimentoId },
    data: { status, dataUltAlteracao: new Date() },
  })
  await gravarLog(atendimentoId, usuarioId, log)
}

/**
 * Toda ação que grava passa por aqui. Ver a tela (permissão 'solicitacoes') não dá direito de
 * mexer na etapa — pra isso o usuário precisa de 'solicitacoes-acoes'.
 */
/** Se o usuário pode mexer nas solicitações (lançar, mudar etapa) — a mesma regra da tela. */
export async function podeAgirEmSolicitacoes(usuarioId: number): Promise<boolean> {
  const permissoes = await getUserPermissions(usuarioId)
  return permissoes.includes('*') || permissoes.includes('solicitacoes-acoes')
}

async function exigirPermissaoDeAcao(request: FastifyRequest, reply: FastifyReply) {
  const usuarioId = Number((request.user as any)?.id || 0)
  if (!(await podeAgirEmSolicitacoes(usuarioId))) {
    return reply.status(403).send({ error: 'Você não tem permissão para alterar a etapa das solicitações.' })
  }
}

/**
 * Monta o texto da nota de atualização das solicitações escolhidas e marca cada uma como "já
 * saiu em nota". Usado pelo botão da aba Finalizadas e pela integração por chave de API — a
 * nota sai igual pelos dois caminhos. Devolve `null` se nenhum id existir.
 */
export async function gerarNotaAtualizacao(
  lista: number[], usuarioId: number, observacaoLog = 'Incluída na nota de atualização',
): Promise<{ total: number; texto: string } | null> {
  const itens = await prisma.atendimento.findMany({
    where: { id: { in: lista } },
    select: { id: true, observacoes: true, solucao: true, projeto: { select: { nome: true } } },
    orderBy: { dataFechamento: 'asc' },
  })
  if (!itens.length) return null

  // O que o pessoal digita vem cheio de linha em branco, espaço no fim e indentação solta.
  // Limpa cada linha e derruba sequências de linhas vazias, senão a lista sai esparramada.
  const limpar = (texto: string) =>
    texto
      .split('\n')
      .map((linha) => linha.trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()

  // Duas solicitações do mesmo pedido (cliente diferente, mesmo texto) viram uma linha só.
  const vistos = new Map<string, { projeto: string | null; texto: string }>()
  for (const a of itens) {
    const texto = limpar(a.observacoes ?? '')
    if (!texto) continue
    const chave = texto.toLowerCase()
    if (!vistos.has(chave)) vistos.set(chave, { projeto: a.projeto?.nome ?? null, texto })
  }
  const comTexto = [...vistos.values()]

  const cabecalho = [
    `NOTAS DE ATUALIZAÇÃO — ${new Date().toLocaleDateString('pt-BR')}`,
    `${itens.length} ${itens.length === 1 ? 'solicitação' : 'solicitações'}` +
      (comTexto.length !== itens.length ? ` · ${comTexto.length} descrição(ões) distinta(s)` : ''),
    '',
  ]

  // Sem número de item nem número do ticket: a nota vai pro cliente, e id interno não diz nada
  // pra ele. Agrupa por projeto (na ordem em que apareceram) pra não repetir o nome do projeto
  // linha a linha.
  const porProjeto = new Map<string, typeof comTexto>()
  for (const a of comTexto) {
    const chave = a.projeto ?? ''
    const grupo = porProjeto.get(chave)
    if (grupo) grupo.push(a)
    else porProjeto.set(chave, [a])
  }

  const blocos = [...porProjeto.entries()].map(([projeto, itensDoProjeto]) => {
    const corpo = itensDoProjeto
      .map((a) =>
        a.texto
          .split('\n')
          .map((linha, i) => (linha ? (i === 0 ? `- ${linha}` : `  ${linha}`) : ''))
          .join('\n')
      )
      .join('\n\n')
    return projeto ? `${projeto.toUpperCase()}\n${corpo}` : corpo
  })

  // A marca vai em todas as selecionadas, inclusive nas sem texto: elas foram consideradas
  // nesta rodada, e reaparecer como "ainda não saiu em nota" faria o pessoal gerar de novo.
  for (const a of itens) {
    await prisma.$executeRaw`
      INSERT INTO solicitacao_nota_gerada (atendimento_id, gerada_em, usuario_id)
      VALUES (${a.id}, NOW(), ${usuarioId || null})
      ON DUPLICATE KEY UPDATE gerada_em = NOW(), usuario_id = VALUES(usuario_id)
    `
    await gravarLog(a.id, usuarioId, observacaoLog)
  }

  return { total: itens.length, texto: comTexto.length ? [...cabecalho, blocos.join('\n\n')].join('\n') : '' }
}

/**
 * Lança uma solicitação nova — a aba "Salvar atendimento" do lançamento. Usado pela tela e pela
 * integração por chave de API, para as duas portas seguirem a mesma regra de abertura, o mesmo
 * log, a mesma auditoria e a mesma notificação ao desenvolvedor.
 */
export async function lancarSolicitacao(
  b: Record<string, any>, usuarioId: number, observacaoLog = 'Atendimento lançado',
): Promise<{ ok: true; id: number } | { ok: false; status: number; erro: string }> {
  if (!b.clienteId) return { ok: false, status: 400, erro: 'Selecione o cliente.' }
  if (!b.observacoes?.trim()) return { ok: false, status: 400, erro: 'Descreva os dados do atendimento.' }
  if (!b.desenvolvedorId) return { ok: false, status: 400, erro: 'Selecione o desenvolvedor responsável.' }
  if (!b.projetoId) return { ok: false, status: 400, erro: 'Informe o projeto da solicitação.' }

  // Todas as etapas do fluxo de desenvolvimento — dá pra lançar direto no ponto em que o item está.
  const statusAbertura: number[] = [1, 2, 3, 4, 6, 9, 10, 11, 13, 16, 17]
  const status = Number(b.status ?? STATUS.EM_ATENDIMENTO)
  if (!statusAbertura.includes(status)) {
    return { ok: false, status: 400, erro: 'Status de abertura inválido.' }
  }
  if (status === STATUS.AGUARDANDO_TESTES && !b.desenvolvedorId) {
    return { ok: false, status: 400, erro: 'Vincule um desenvolvedor para abrir aguardando testes.' }
  }

  const agora = new Date()
  const bug = b.bugSistema ? 'S' : ''
  const criado = await prisma.atendimento.create({
    data: {
      clienteId: Number(b.clienteId),
      tipoContato: Number(b.tipoContato ?? 0),
      observacoes: paraLatin1(String(b.observacoes)).slice(0, 5000),
      status,
      dataAbertura: agora,
      dataAtendimento: b.dataAtendimento ? new Date(b.dataAtendimento) : agora,
      usuarioLancId: usuarioId,
      // O Delphi grava 'S' ou string vazia — não 'N'. Manter igual pra não divergir das telas legadas.
      prioritario: b.urgente ? 'S' : '',
      foraHorario: b.foraHorario ? 'S' : '',
      bugSistema: bug,
      // Bug do sistema entra como prioridade A, exatamente como no lançamento legado.
      prioridade: bug ? 'A' : '',
      // Sem técnico escolhido o atendimento fica com quem lançou.
      tecnicoId: b.tecnicoId ? Number(b.tecnicoId) : usuarioId,
      desenvolvedorId: b.desenvolvedorId ? Number(b.desenvolvedorId) : null,
      projetoId: b.projetoId ? Number(b.projetoId) : null,
    },
    select: { id: true },
  })

  await gravarLog(criado.id, usuarioId, observacaoLog)
  await registrarAuditoria({
    tabela: 'atendimentos',
    registroId: criado.id,
    acao: 'CRIACAO',
    usuarioId,
    dadosDepois: { clienteId: Number(b.clienteId), status, observacoes: String(b.observacoes).slice(0, 500) },
  })
  void notificarAtualizacaoSolicitacao(criado.id, usuarioId, 'Nova solicitação para você', { apenasDesenvolvedor: true, rotuloAutor: 'Lançado por' })
  return { ok: true, id: criado.id }
}

/**
 * Troca de etapa do fluxo — o PATCH /:id/status da tela. Compartilhado com a integração por chave
 * de API para as duas portas seguirem as mesmas travas, o mesmo log e a mesma notificação.
 */
export async function mudarStatusSolicitacao(
  id: number, status: number, observacao: string | undefined, usuarioId: number, sufixoLog = '',
): Promise<{ ok: true } | { ok: false; status: number; erro: string }> {
  const permitidos: number[] = [
    STATUS.EM_FILA, STATUS.AGUARDANDO_CLIENTE, STATUS.AGUARDANDO_PROCEDIMENTO_SUPORTE,
    STATUS.EM_ATENDIMENTO, STATUS.AGUARDANDO_ANALISE_DEV, STATUS.EM_ANALISE_DEV,
    STATUS.APROVADO_DEV, STATUS.EM_DESENVOLVIMENTO, STATUS.AGUARDANDO_TESTES,
    STATUS.EM_TESTES, STATUS.TESTADO_OK, STATUS.CORRIGIDO_DEV, STATUS.TESTADO_COM_ERRO,
  ]
  if (!permitidos.includes(Number(status))) {
    return { ok: false, status: 400, erro: 'Status não permitido por esta tela.' }
  }

  const atual = await prisma.atendimento.findUnique({
    where: { id: id },
    select: { id: true, status: true, desenvolvedorId: true, projetoId: true },
  })
  if (!atual) return { ok: false, status: 404, erro: 'Solicitação não encontrada.' }

  // Sem projeto a solicitação não entra no painel de desempenho nem na verificação de versão dos
  // clientes — então a etapa não anda até alguém informar qual é.
  if (!atual.projetoId) {
    return { ok: false, status: 400, erro: 'Informe o projeto desta solicitação antes de mudar a etapa (use Alterar / Finalizar).' }
  }

  // Mesma trava do Delphi: sem desenvolvedor vinculado não vai pra desenvolvimento.
  if (Number(status) === STATUS.EM_DESENVOLVIMENTO && !atual.desenvolvedorId) {
    return { ok: false, status: 400, erro: 'Vincule um desenvolvedor antes de colocar em desenvolvimento.' }
  }

  // Justificativa é o que aparece no log — o Delphi pede ela nesses dois passos.
  // Voltar pro desenvolvimento também exige o porquê: é o registro de por que o item regrediu.
  const exigeJustificativa: number[] = [STATUS.TESTADO_COM_ERRO, STATUS.CORRIGIDO_DEV, STATUS.EM_ATENDIMENTO]
  if (exigeJustificativa.includes(Number(status)) && !observacao?.trim()) {
    return { ok: false, status: 400, erro: 'Informe a justificativa para essa alteração.' }
  }

  const rotulos: Record<number, string> = {
    [STATUS.EM_FILA]: 'Em Fila',
    [STATUS.AGUARDANDO_CLIENTE]: 'Aguardando Cliente',
    [STATUS.AGUARDANDO_PROCEDIMENTO_SUPORTE]: 'Aguardando Procedimento do Suporte',
    [STATUS.EM_ATENDIMENTO]: 'Voltou para Aguardando Desenvolvimento',
    [STATUS.AGUARDANDO_ANALISE_DEV]: 'Aguardando Análise do Desenvolvimento',
    [STATUS.EM_ANALISE_DEV]: 'Em Análise pelo Desenvolvimento',
    [STATUS.APROVADO_DEV]: 'Aprovado pelo Desenvolvimento',
    [STATUS.EM_DESENVOLVIMENTO]: 'Em Desenvolvimento',
    [STATUS.AGUARDANDO_TESTES]: 'Aguardando Testes',
    [STATUS.EM_TESTES]: 'Em Testes',
    [STATUS.TESTADO_OK]: 'Testado OK',
    [STATUS.CORRIGIDO_DEV]: 'Corrigido pelo desenvolvimento',
    [STATUS.TESTADO_COM_ERRO]: 'Testado com Erros',
  }
  const texto = (observacao?.trim()
    ? `${rotulos[Number(status)]}: ${observacao.trim()}`
    : rotulos[Number(status)]) + sufixoLog

  await alterarStatus(id, usuarioId, Number(status), texto)
  await registrarAuditoria({
    tabela: 'atendimentos',
    registroId: id,
    acao: 'STATUS',
    usuarioId,
    dadosAntes: { status: atual.status },
    dadosDepois: { status: Number(status), observacao: observacao?.trim() || null },
  })
  void notificarAtualizacaoSolicitacao(id, usuarioId, texto)
  return { ok: true }
}

export async function solicitacoesRoutes(app: FastifyInstance) {
  // ─────────────────────────────── Leitura ───────────────────────────────

  // GET /solicitacoes/suporte — cards da aba Suporte
  app.get('/suporte', { preHandler: authMiddleware, schema: { tags: ['Solicitações'] } }, async (request) => {
    const { tecnicoId, desenvolvedorId, clienteId, status, busca, prioritario, projetoId } = request.query as Record<string, string>

    // Cada filtro aceita uma lista separada por vírgula (multi-seleção na tela) ou um valor único.
    const paraLista = (v?: string) => v?.split(',').map(Number).filter((n) => !Number.isNaN(n)) ?? []

    const statusLista = paraLista(status)
    const tecnicoLista = paraLista(tecnicoId)
    const desenvolvedorLista = paraLista(desenvolvedorId)
    const projetoLista = paraLista(projetoId)

    const where: Record<string, any> = { status: { in: statusLista.length ? statusLista : STATUS_MAPA } }
    if (tecnicoLista.length) where.tecnicoId = { in: tecnicoLista }
    if (desenvolvedorLista.length) where.desenvolvedorId = { in: desenvolvedorLista }
    if (projetoLista.length) where.projetoId = { in: projetoLista }
    if (clienteId) where.clienteId = Number(clienteId)
    if (busca) where.cliente = { nome: { contains: busca } }
    // Bug do sistema também é prioridade (já entra como prioridade A no lançamento).
    if (prioritario === 'true') where.OR = [{ prioritario: 'S' }, { bugSistema: 'S' }]

    // Busca só com dígitos é o nº do protocolo: acha o card em qualquer etapa (inclusive cancelado
    // ou concluído, que não aparecem em aba nenhuma) e ignora os demais filtros — quem digita o
    // número quer aquele card, não o recorte atual da tela.
    const protocolo = /^\d+$/.test(busca?.trim() ?? '') ? Number(busca.trim()) : null
    const itens = await prisma.atendimento.findMany({
      where: protocolo ? { id: protocolo } : where,
      include: INCLUDE_CARD,
      orderBy: { id: 'asc' },
    })

    const cards = await paraCardsComCancelamento(itens)
    return { total: cards.length, data: await comAnexos(cards) }
  })

  // GET /solicitacoes/arquivadas — aba "Arquivadas": o que foi tirado do backlog sem ser cancelado
  app.get('/arquivadas', { preHandler: authMiddleware, schema: { tags: ['Solicitações'] } }, async (request) => {
    const { tecnicoId, desenvolvedorId, projetoId, busca, prioritario } = request.query as Record<string, string>
    const paraLista = (v?: string) => v?.split(',').map(Number).filter((n) => !Number.isNaN(n)) ?? []

    const where: Record<string, any> = { status: STATUS.ARQUIVADO }
    const tecnicoLista = paraLista(tecnicoId)
    const desenvolvedorLista = paraLista(desenvolvedorId)
    const projetoLista = paraLista(projetoId)
    if (tecnicoLista.length) where.tecnicoId = { in: tecnicoLista }
    if (desenvolvedorLista.length) where.desenvolvedorId = { in: desenvolvedorLista }
    if (projetoLista.length) where.projetoId = { in: projetoLista }
    if (busca) where.cliente = { nome: { contains: busca } }
    if (prioritario === 'true') where.OR = [{ prioritario: 'S' }, { bugSistema: 'S' }]

    const itens = await prisma.atendimento.findMany({ where, include: INCLUDE_CARD, orderBy: { id: 'desc' } })
    const cards = await comAnexos(itens.map(paraCard))
    // Motivo e data do arquivamento ficam na tabela à parte — juntados aqui pra aparecerem no card.
    const info = await infoArquivamento(cards.map((c: any) => Number(c.id)))
    return {
      total: cards.length,
      data: cards.map((c: any) => ({
        ...c,
        motivoArquivamento: info.get(Number(c.id))?.motivo ?? null,
        arquivadoEm: info.get(Number(c.id))?.arquivadoEm ?? null,
        arquivadoPor: info.get(Number(c.id))?.usuarioNome ?? null,
      })),
    }
  })

  // GET /solicitacoes/canceladas — aba "Canceladas": o que foi recusado/cancelado (por período)
  app.get('/canceladas', { preHandler: authMiddleware, schema: { tags: ['Solicitações'] } }, async (request) => {
    const { dataInicio, dataFim, tecnicoId, desenvolvedorId, projetoId, busca, prioritario } =
      request.query as Record<string, string>
    const paraLista = (v?: string) => v?.split(',').map(Number).filter((n) => !Number.isNaN(n)) ?? []
    const tecnicoLista = paraLista(tecnicoId)
    const desenvolvedorLista = paraLista(desenvolvedorId)
    const projetoLista = paraLista(projetoId)

    const filtros: Record<string, any>[] = [{ status: STATUS.CANCELADO }]
    if (tecnicoLista.length) filtros.push({ tecnicoId: { in: tecnicoLista } })
    if (desenvolvedorLista.length) filtros.push({ desenvolvedorId: { in: desenvolvedorLista } })
    if (projetoLista.length) filtros.push({ projetoId: { in: projetoLista } })
    if (busca) filtros.push({ cliente: { nome: { contains: busca } } })
    if (prioritario === 'true') filtros.push({ OR: [{ prioritario: 'S' }, { bugSistema: 'S' }] })
    if (dataInicio || dataFim) {
      const faixa: Record<string, Date> = {}
      if (dataInicio) faixa.gte = new Date(`${dataInicio}T00:00:00`)
      if (dataFim) {
        const fim = new Date(`${dataFim}T00:00:00`)
        fim.setDate(fim.getDate() + 1)
        faixa.lt = fim
      }
      // Cancelamento antigo do Delphi nem sempre gravou data_hora_cancelamento (~1/3 dos casos);
      // nesses vale a última alteração, que é quando o status virou Cancelado.
      filtros.push({ OR: [{ dataCancelamento: faixa }, { dataCancelamento: null, dataUltAlteracao: faixa }] })
    }

    const itens = await prisma.atendimento.findMany({
      where: { AND: filtros },
      include: INCLUDE_CARD,
      orderBy: { id: 'desc' },
      take: 500,
    })
    const cards = await paraCardsComCancelamento(itens)
    return { total: cards.length, data: await comAnexos(cards) }
  })

  // GET /solicitacoes/finalizadas — aba Solicitações finalizadas (por período)
  app.get('/finalizadas', { preHandler: authMiddleware, schema: { tags: ['Solicitações'] } }, async (request) => {
    const { dataInicio, dataFim, tecnicoId, desenvolvedorId, projetoId, busca, prioritario } =
      request.query as Record<string, string>

    // Mesmos filtros da aba de backlog — a etapa não entra porque aqui tudo é Concluído.
    const paraLista = (v?: string) => v?.split(',').map(Number).filter((n) => !Number.isNaN(n)) ?? []
    const tecnicoLista = paraLista(tecnicoId)
    const desenvolvedorLista = paraLista(desenvolvedorId)
    const projetoLista = paraLista(projetoId)

    // Só o que passou pelo desenvolvimento. Sem isso a aba mistura todo atendimento de suporte
    // concluído no período (812 contra 45 num intervalo real) e deixa de ser o mapa de
    // desenvolvimento que o Delphi mostra.
    const where: Record<string, any> = { status: STATUS.CONCLUIDO, desenvolvedorId: { not: null } }
    if (tecnicoLista.length) where.tecnicoId = { in: tecnicoLista }
    if (desenvolvedorLista.length) where.desenvolvedorId = { in: desenvolvedorLista }
    if (projetoLista.length) where.projetoId = { in: projetoLista }
    if (busca) where.cliente = { nome: { contains: busca } }
    // Bug do sistema também é prioridade (já entra como prioridade A no lançamento).
    if (prioritario === 'true') where.OR = [{ prioritario: 'S' }, { bugSistema: 'S' }]
    if (dataInicio || dataFim) {
      where.dataFechamento = {}
      if (dataInicio) where.dataFechamento.gte = new Date(`${dataInicio}T00:00:00`)
      if (dataFim) {
        const fim = new Date(`${dataFim}T00:00:00`)
        fim.setDate(fim.getDate() + 1)
        where.dataFechamento.lt = fim
      }
    }

    const itens = await prisma.atendimento.findMany({
      where,
      include: INCLUDE_CARD,
      orderBy: { dataFechamento: 'desc' },
      take: 500,
    })
    return { total: itens.length, data: await comAnexos(itens.map(paraCard)) }
  })

  // GET /solicitacoes/notas-atualizacao — botão "Notas de atualização" da aba Finalizadas:
  // junta o Obs_Atendimento de tudo que foi concluído no período, pronto pra virar release notes.
  // POST /solicitacoes/notas-atualizacao — gera a nota apenas das solicitações escolhidas na tela
  // e marca cada uma como "já saiu em nota". Antes era por período, o que arrastava tudo que
  // fechou no intervalo: quem monta a nota quer escolher o que vai pro cliente.
  app.post('/notas-atualizacao', { preHandler: authMiddleware, schema: { tags: ['Solicitações'] } }, async (request, reply) => {
    const { ids } = request.body as { ids?: number[] }
    const lista = (ids ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0)
    if (!lista.length) return reply.status(400).send({ error: 'Selecione ao menos uma solicitação.' })

    const usuarioId = Number((request.user as any)?.id || 0)
    const r = await gerarNotaAtualizacao(lista, usuarioId)
    if (!r) return reply.status(404).send({ error: 'Nenhuma das solicitações foi encontrada.' })
    return r
  })

  // DELETE /solicitacoes/:id/nota-atualizacao — desfaz a marca (gerou por engano)
  app.delete('/:id/nota-atualizacao', { preHandler: authMiddleware, schema: { tags: ['Solicitações'] } }, async (request) => {
    const { id } = request.params as { id: string }
    await prisma.$executeRaw`DELETE FROM solicitacao_nota_gerada WHERE atendimento_id = ${Number(id)}`
    return { ok: true }
  })

  // GET /solicitacoes/pendentes-atualizacao — aba "Clientes a atualizar".
  // Fecha o ciclo suporte → desenvolvimento → cliente: mostra quem pediu algo que já foi entregue
  // numa versão, mas continua rodando uma versão anterior a ela.
  app.get('/pendentes-atualizacao', { preHandler: authMiddleware, schema: { tags: ['Solicitações'] } }, async (request) => {
    const { tecnicoId, desenvolvedorId, projetoId, busca, prioritario } = request.query as Record<string, string>
    const paraLista = (v?: string) => v?.split(',').map(Number).filter((n) => !Number.isNaN(n)) ?? []
    const tecnicoLista = paraLista(tecnicoId)
    const desenvolvedorLista = paraLista(desenvolvedorId)
    const projetoLista = paraLista(projetoId)

    const where: Record<string, any> = {
      status: STATUS.CONCLUIDO,
      dataFechamento: { not: null },
      projeto: { sistemaVersao: { not: null } },
    }
    if (tecnicoLista.length) where.tecnicoId = { in: tecnicoLista }
    if (desenvolvedorLista.length) where.desenvolvedorId = { in: desenvolvedorLista }
    if (projetoLista.length) where.projetoId = { in: projetoLista }
    if (busca) where.cliente = { nome: { contains: busca } }
    // Bug do sistema também é prioridade (já entra como prioridade A no lançamento).
    if (prioritario === 'true') where.OR = [{ prioritario: 'S' }, { bugSistema: 'S' }]

    const concluidas = await prisma.atendimento.findMany({
      where,
      // Igual ao card, mas precisa também de qual versão o projeto acompanha.
      include: {
        ...INCLUDE_CARD,
        cliente: { select: { id: true, nome: true, curvaABC: true, telefone: true, cnpj: true } },
        projeto: { select: { id: true, nome: true, cor: true, sistemaVersao: true } },
      },
      orderBy: { dataFechamento: 'desc' },
      take: 1000,
    })
    if (!concluidas.length) return { total: 0, data: [] }

    // Versões lançadas dos sistemas envolvidos, uma vez só — comparar em memória evita uma
    // consulta por solicitação.
    const sistemas = [...new Set(concluidas.map((a) => a.projeto?.sistemaVersao).filter(Boolean) as string[])]
    const idsSistema = sistemas.map((s) => SISTEMAS_VERSAO[s as SistemaVersao].sistemaId)
    const versoes = await prisma.versao.findMany({
      where: { sistemaId: { in: idsSistema }, data: { not: null } },
      select: { sistemaId: true, versao: true, data: true },
      orderBy: { data: 'asc' },
    })

    // Versão instalada em cada cliente (tabela legada, sem modelo Prisma).
    const clienteIds = [...new Set(concluidas.map((a) => a.clienteId).filter(Boolean) as number[])]
    // Maior versão entre as pastas de cada cliente — ver versaoInstaladaCliente.ts.
    const porCliente = await versoesMaisNovasDoCliente(clienteIds)

    const pendentes = concluidas.flatMap((a) => {
      const sistema = a.projeto?.sistemaVersao as SistemaVersao | null | undefined
      if (!sistema || !a.clienteId || !a.dataFechamento) return []

      // A entrega saiu na primeira versão publicada depois que a solicitação foi concluída.
      const sistemaId = SISTEMAS_VERSAO[sistema].sistemaId
      const entrega = versoes.find((v) => v.sistemaId === sistemaId && v.data! >= a.dataFechamento!)
      if (!entrega) return []

      const instalada = porCliente.get(a.clienteId)?.[sistema]
      const instaladaTexto = instalada?.versao ?? ''
      if (!instaladaTexto) return []
      if (compararVersao(instaladaTexto, entrega.versao) >= 0) return []

      return [{
        ...paraCard(a),
        sistema,
        sistemaLabel: SISTEMAS_VERSAO[sistema].label,
        versaoInstalada: instaladaTexto,
        clienteCnpj: a.cliente?.cnpj ?? null,
        pastaCliente: instalada?.pasta || null,
        versaoEntrega: entrega.versao,
        dataEntrega: entrega.data,
      }]
    })

    return { total: pendentes.length, data: pendentes }
  })

  // GET /solicitacoes/:id/log — "Consultar Log do Atendimento (F11)"
  app.get('/:id/log', { preHandler: authMiddleware, schema: { tags: ['Solicitações'] } }, async (request) => {
    const { id } = request.params as { id: string }
    const linhas = await prisma.$queryRaw<Array<{ obs: string; data: Date; usuario: string | null }>>`
      SELECT l.obs_atendimento AS obs, l.data_hora_log AS data,
             COALESCE(u.NOME_USUARIO_COMPLETO, u.NOME_USU) AS usuario
        FROM log_atendimento l
        LEFT JOIN usuario u ON u.COD_USU = l.cod_usu
       WHERE l.cod_Atendimento = ${Number(id)}
       ORDER BY l.data_hora_log DESC
       LIMIT 200
    `
    return { data: linhas }
  })

  // GET /solicitacoes/procedimentos — catálogo de procedimentos (tabela legada)
  app.get('/procedimentos', { preHandler: authMiddleware, schema: { tags: ['Solicitações'] } }, async () => {
    const linhas = await prisma.$queryRaw<Array<{ id: number; descricao: string; pontuacao: number }>>`
      SELECT cod_procedimento AS id, TRIM(descricao) AS descricao, COALESCE(pontuacao, 0) AS pontuacao
        FROM procedimentos
       WHERE descricao IS NOT NULL AND TRIM(descricao) <> ''
       ORDER BY TRIM(descricao)
    `
    return { data: linhas }
  })

  // GET /solicitacoes/:id/procedimentos — procedimentos efetuados no atendimento
  app.get('/:id/procedimentos', { preHandler: authMiddleware, schema: { tags: ['Solicitações'] } }, async (request) => {
    const { id } = request.params as { id: string }
    const linhas = await prisma.$queryRaw<Array<{ id: number; descricao: string; pontuacao: number; data: Date }>>`
      SELECT p.cod_procedimento AS id, p.descricao, pa.pontuacao, pa.data_hora_lan AS data
        FROM procedimentos_atendimentos pa
        INNER JOIN procedimentos p ON p.cod_procedimento = pa.cod_procedimento
       WHERE pa.cod_atendimento = ${Number(id)}
       ORDER BY pa.data_hora_lan
    `
    return { data: linhas }
  })

  // ─────────────────────────────── Ações ───────────────────────────────

  // POST /solicitacoes — Novo Atendimento (aba "Salvar atendimento" do lançamento)
  app.post('/', { preHandler: [authMiddleware, exigirPermissaoDeAcao], schema: { tags: ['Solicitações'] } }, async (request, reply) => {
    const b = request.body as Record<string, any>
    const usuarioId = Number((request.user as any)?.id || 0)

    const r = await lancarSolicitacao(b, usuarioId)
    if (!r.ok) return reply.status(r.status).send({ error: r.erro })
    return reply.status(201).send({ ok: true, id: r.id })
  })

  // PUT /solicitacoes/:id — Alterar Atendimento
  app.put('/:id', { preHandler: [authMiddleware, exigirPermissaoDeAcao], schema: { tags: ['Solicitações'] } }, async (request, reply) => {
    const { id } = request.params as { id: string }
    const b = request.body as Record<string, any>
    const usuarioId = Number((request.user as any)?.id || 0)

    const atual = await prisma.atendimento.findUnique({
      where: { id: Number(id) },
      select: {
        clienteId: true, observacoes: true, solucao: true, tipoContato: true,
        tecnicoId: true, desenvolvedorId: true, prioritario: true, foraHorario: true, bugSistema: true, projetoId: true,
      },
    })
    if (!atual) return reply.status(404).send({ error: 'Solicitação não encontrada.' })

    const dados: Record<string, any> = { dataUltAlteracao: new Date() }
    if (b.clienteId) dados.clienteId = Number(b.clienteId)
    if (b.observacoes !== undefined) dados.observacoes = paraLatin1(String(b.observacoes)).slice(0, 5000)
    if (b.solucao !== undefined) dados.solucao = paraLatin1(String(b.solucao)).slice(0, 2000)
    if (b.tipoContato !== undefined) dados.tipoContato = Number(b.tipoContato)
    // O técnico responsável nunca é zerado: vindo vazio, mantém o que já estava gravado e, se nem
    // isso existir, fica com quem está alterando (mesma regra do lançamento no POST).
    if (b.tecnicoId !== undefined) dados.tecnicoId = Number(b.tecnicoId) || atual.tecnicoId || usuarioId
    if (b.desenvolvedorId !== undefined) dados.desenvolvedorId = b.desenvolvedorId ? Number(b.desenvolvedorId) : null
    if (b.projetoId !== undefined) dados.projetoId = b.projetoId ? Number(b.projetoId) : null
    if (b.urgente !== undefined) dados.prioritario = b.urgente ? 'S' : ''
    if (b.foraHorario !== undefined) dados.foraHorario = b.foraHorario ? 'S' : ''
    if (b.bugSistema !== undefined) {
      dados.bugSistema = b.bugSistema ? 'S' : ''
      dados.prioridade = b.bugSistema ? 'A' : ''
    }

    await prisma.atendimento.update({ where: { id: Number(id) }, data: dados })

    // O que de fato mudou, em linguagem de gente — vai no log e na notificação. Sem isso quem
    // recebe só lê "Atendimento alterado" e precisa abrir a tela pra descobrir o quê.
    const mudancas = await descreverMudancas(atual, dados)
    const resumo = mudancas.length
      ? `Atendimento alterado:\n${mudancas.map((m) => `• ${m}`).join('\n')}`
      : 'Atendimento alterado'
    await gravarLog(Number(id), usuarioId, resumo.replace(/\n/g, ' '))
    const { dataUltAlteracao, ...dadosAuditados } = dados
    await registrarAuditoria({
      tabela: 'atendimentos',
      registroId: Number(id),
      acao: 'ALTERACAO',
      usuarioId,
      dadosAntes: atual,
      dadosDepois: { ...atual, ...dadosAuditados },
    })
    // Salvar sem mudar nada não gera aviso.
    if (mudancas.length) void notificarAtualizacaoSolicitacao(Number(id), usuarioId, resumo)
    return { ok: true }
  })

  // POST /solicitacoes/:id/finalizar — aba "Finalização" do lançamento
  // POST /solicitacoes/:id/arquivar — tira do backlog sem cancelar (status 14)
  app.post('/:id/arquivar', { preHandler: [authMiddleware, exigirPermissaoDeAcao], schema: { tags: ['Solicitações'] } }, async (request, reply) => {
    const { id } = request.params as { id: string }
    const { motivo } = request.body as { motivo?: string }
    const usuarioId = Number((request.user as any)?.id || 0)

    const atual = await prisma.atendimento.findUnique({ where: { id: Number(id) }, select: { status: true } })
    if (!atual) return reply.status(404).send({ error: 'Solicitação não encontrada.' })
    if (atual.status === STATUS.ARQUIVADO) return reply.status(400).send({ error: 'Essa solicitação já está arquivada.' })
    // Concluída ou cancelada já saiu do backlog: arquivar só embaralharia o histórico.
    if (atual.status === STATUS.CONCLUIDO || atual.status === STATUS.CANCELADO) {
      return reply.status(400).send({ error: 'Solicitação concluída ou cancelada não precisa ser arquivada.' })
    }

    const texto = motivo?.trim()
      ? `Arquivada: ${motivo.trim()}`
      : 'Arquivada (não será feita no momento)'
    await registrarArquivamento(Number(id), atual.status ?? null, motivo?.trim() || null, usuarioId || null)
    await alterarStatus(Number(id), usuarioId, STATUS.ARQUIVADO, texto)
    await registrarAuditoria({
      tabela: 'atendimentos',
      registroId: Number(id),
      acao: 'STATUS',
      usuarioId,
      dadosAntes: { status: atual.status },
      dadosDepois: { status: STATUS.ARQUIVADO, observacao: motivo?.trim() || null },
    })
    void notificarAtualizacaoSolicitacao(Number(id), usuarioId, texto)
    return { ok: true }
  })

  // POST /solicitacoes/:id/desarquivar — volta pra etapa em que estava antes de ser arquivada
  app.post('/:id/desarquivar', { preHandler: [authMiddleware, exigirPermissaoDeAcao], schema: { tags: ['Solicitações'] } }, async (request, reply) => {
    const { id } = request.params as { id: string }
    const usuarioId = Number((request.user as any)?.id || 0)

    const atual = await prisma.atendimento.findUnique({ where: { id: Number(id) }, select: { status: true } })
    if (!atual) return reply.status(404).send({ error: 'Solicitação não encontrada.' })
    if (atual.status !== STATUS.ARQUIVADO) return reply.status(400).send({ error: 'Essa solicitação não está arquivada.' })

    // Sem registro da etapa anterior (arquivadas pelo Delphi, antes desta tela), volta pra fila.
    const anterior = await consumirArquivamento(Number(id))
    const destino = anterior && STATUS_MAPA.includes(anterior) ? anterior : STATUS.EM_FILA
    const texto = `Desarquivada${anterior && destino === anterior ? '' : ' (voltou para Em Fila)'}`

    await alterarStatus(Number(id), usuarioId, destino, texto)
    await registrarAuditoria({
      tabela: 'atendimentos',
      registroId: Number(id),
      acao: 'STATUS',
      usuarioId,
      dadosAntes: { status: STATUS.ARQUIVADO },
      dadosDepois: { status: destino },
    })
    void notificarAtualizacaoSolicitacao(Number(id), usuarioId, texto)
    return { ok: true, status: destino }
  })

  app.post('/:id/finalizar', { preHandler: [authMiddleware, exigirPermissaoDeAcao], schema: { tags: ['Solicitações'] } }, async (request, reply) => {
    const { id } = request.params as { id: string }
    const { solucao } = request.body as { solucao?: string }
    const usuarioId = Number((request.user as any)?.id || 0)

    const atual = await prisma.atendimento.findUnique({ where: { id: Number(id) }, select: { id: true, status: true } })
    if (!atual) return reply.status(404).send({ error: 'Solicitação não encontrada.' })
    if (atual.status === STATUS.CONCLUIDO) return reply.status(400).send({ error: 'Essa solicitação já está concluída.' })

    const solucaoTexto = paraLatin1(solucao?.trim() ?? '')
    const agora = new Date()
    await prisma.atendimento.update({
      where: { id: Number(id) },
      data: {
        status: STATUS.CONCLUIDO,
        solucao: solucaoTexto.slice(0, 2000),
        dataFechamento: agora,
        dataUltAlteracao: agora,
      },
    })
    await gravarLog(Number(id), usuarioId, solucaoTexto ? `Atendimento finalizado: ${solucaoTexto}` : 'Atendimento finalizado')
    await registrarAuditoria({
      tabela: 'atendimentos',
      registroId: Number(id),
      acao: 'STATUS',
      usuarioId,
      dadosAntes: { status: atual.status },
      dadosDepois: { status: STATUS.CONCLUIDO, solucao: solucaoTexto.slice(0, 500) },
    })
    void notificarAtualizacaoSolicitacao(Number(id), usuarioId, solucaoTexto ? `Finalizada: ${solucaoTexto}` : 'Finalizada')
    return { ok: true }
  })

  // POST /solicitacoes/:id/procedimentos — registra um procedimento efetuado
  app.post('/:id/procedimentos', { preHandler: [authMiddleware, exigirPermissaoDeAcao], schema: { tags: ['Solicitações'] } }, async (request, reply) => {
    const { id } = request.params as { id: string }
    const { procedimentoId } = request.body as { procedimentoId: number }
    const usuarioId = Number((request.user as any)?.id || 0)

    if (!procedimentoId) return reply.status(400).send({ error: 'Selecione o procedimento.' })

    const [proc] = await prisma.$queryRaw<Array<{ descricao: string; pontuacao: number }>>`
      SELECT descricao, pontuacao FROM procedimentos WHERE cod_procedimento = ${Number(procedimentoId)}
    `
    if (!proc) return reply.status(404).send({ error: 'Procedimento não encontrado.' })

    await prisma.$executeRaw`
      INSERT INTO procedimentos_atendimentos (cod_atendimento, cod_procedimento, pontuacao, data_hora_lan)
      VALUES (${Number(id)}, ${Number(procedimentoId)}, ${proc.pontuacao ?? 0}, NOW())
    `
    await gravarLog(Number(id), usuarioId, `Procedimento efetuado: ${proc.descricao}`)
    await registrarAuditoria({
      // Mesmo 'atendimentos' do card: o Histórico de Auditoria filtra por tabela, e com outro nome
      // o procedimento ficava gravado mas nunca aparecia na timeline da solicitação.
      tabela: 'atendimentos',
      registroId: Number(id),
      acao: 'ALTERACAO',
      usuarioId,
      dadosDepois: { procedimentoAdicionado: proc.descricao },
    })
    return reply.status(201).send({ ok: true })
  })

  // DELETE /solicitacoes/:id/procedimentos/:procedimentoId
  app.delete('/:id/procedimentos/:procedimentoId', { preHandler: [authMiddleware, exigirPermissaoDeAcao], schema: { tags: ['Solicitações'] } }, async (request) => {
    const { id, procedimentoId } = request.params as { id: string; procedimentoId: string }
    const usuarioId = Number((request.user as any)?.id || 0)

    await prisma.$executeRaw`
      DELETE FROM procedimentos_atendimentos
       WHERE cod_atendimento = ${Number(id)} AND cod_procedimento = ${Number(procedimentoId)}
    `
    await gravarLog(Number(id), usuarioId, 'Procedimento removido')
    await registrarAuditoria({
      tabela: 'atendimentos',
      registroId: Number(id),
      acao: 'ALTERACAO',
      usuarioId,
      dadosAntes: { procedimentoRemovido: Number(procedimentoId) },
    })
    return { ok: true }
  })

  // PATCH /solicitacoes/:id/status — troca de status genérica do fluxo
  app.patch('/:id/status', { preHandler: [authMiddleware, exigirPermissaoDeAcao], schema: { tags: ['Solicitações'] } }, async (request, reply) => {
    const { id } = request.params as { id: string }
    const { status, observacao } = request.body as { status: number; observacao?: string }
    const usuarioId = Number((request.user as any)?.id || 0)

    const r = await mudarStatusSolicitacao(Number(id), Number(status), observacao, usuarioId)
    if (!r.ok) return reply.status(r.status).send({ error: r.erro })
    return { ok: true }
  })

  // PATCH /solicitacoes/:id/desenvolvedor — "Vincular Dev"
  app.patch('/:id/desenvolvedor', { preHandler: [authMiddleware, exigirPermissaoDeAcao], schema: { tags: ['Solicitações'] } }, async (request, reply) => {
    const { id } = request.params as { id: string }
    const { desenvolvedorId } = request.body as { desenvolvedorId: number | null }
    const usuarioId = Number((request.user as any)?.id || 0)

    const atual = await prisma.atendimento.findUnique({ where: { id: Number(id) }, select: { desenvolvedorId: true } })
    if (!atual) return reply.status(404).send({ error: 'Solicitação não encontrada.' })

    if (desenvolvedorId) {
      const dev = await prisma.usuario.findUnique({
        where: { id: Number(desenvolvedorId) },
        select: { id: true, nomeUsu: true, nomeCompleto: true },
      })
      if (!dev) return reply.status(404).send({ error: 'Desenvolvedor não encontrado.' })

      await prisma.atendimento.update({
        where: { id: Number(id) },
        data: { desenvolvedorId: dev.id, dataUltAlteracao: new Date() },
      })
      await gravarLog(Number(id), usuarioId, `Desenvolvedor vinculado: ${nome(dev)}`)
      await registrarAuditoria({
        tabela: 'atendimentos',
        registroId: Number(id),
        acao: 'ALTERACAO',
        usuarioId,
        dadosAntes: { desenvolvedorId: atual.desenvolvedorId },
        dadosDepois: { desenvolvedorId: dev.id },
      })
      void notificarAtualizacaoSolicitacao(Number(id), usuarioId, `Desenvolvedor vinculado: ${nome(dev)}`)
      return { ok: true, desenvolvedorNome: nome(dev) }
    }

    await prisma.atendimento.update({
      where: { id: Number(id) },
      data: { desenvolvedorId: null, dataUltAlteracao: new Date() },
    })
    await gravarLog(Number(id), usuarioId, 'Desenvolvedor desvinculado')
    await registrarAuditoria({
      tabela: 'atendimentos',
      registroId: Number(id),
      acao: 'ALTERACAO',
      usuarioId,
      dadosAntes: { desenvolvedorId: atual.desenvolvedorId },
      dadosDepois: { desenvolvedorId: null },
    })
    void notificarAtualizacaoSolicitacao(Number(id), usuarioId, 'Desenvolvedor desvinculado')
    return { ok: true, desenvolvedorNome: null }
  })

  // PATCH /solicitacoes/:id/prioritario — "Marcar como Prioritário" (a estrela do card)
  app.patch('/:id/prioritario', { preHandler: [authMiddleware, exigirPermissaoDeAcao], schema: { tags: ['Solicitações'] } }, async (request, reply) => {
    const { id } = request.params as { id: string }
    const usuarioId = Number((request.user as any)?.id || 0)

    const atual = await prisma.atendimento.findUnique({
      where: { id: Number(id) },
      select: { prioritario: true },
    })
    if (!atual) return reply.status(404).send({ error: 'Solicitação não encontrada.' })

    const marcado = atual.prioritario === 'S'
    await prisma.atendimento.update({
      where: { id: Number(id) },
      data: { prioritario: marcado ? 'N' : 'S', dataUltAlteracao: new Date() },
    })
    await gravarLog(Number(id), usuarioId, marcado ? 'Removido como prioritário' : 'Marcado como prioritário')
    await registrarAuditoria({
      tabela: 'atendimentos',
      registroId: Number(id),
      acao: 'ALTERACAO',
      usuarioId,
      dadosAntes: { prioritario: atual.prioritario },
      dadosDepois: { prioritario: marcado ? 'N' : 'S' },
    })
    void notificarAtualizacaoSolicitacao(Number(id), usuarioId, marcado ? 'Removido como prioritário' : 'Marcado como prioritário')
    return { ok: true, prioritario: !marcado }
  })

  // PATCH /solicitacoes/:id/orientacao — "Somente Orientação (Não Desenvolver)"
  app.patch('/:id/orientacao', { preHandler: [authMiddleware, exigirPermissaoDeAcao], schema: { tags: ['Solicitações'] } }, async (request, reply) => {
    const { id } = request.params as { id: string }
    const usuarioId = Number((request.user as any)?.id || 0)

    const atual = await prisma.atendimento.findUnique({
      where: { id: Number(id) },
      select: { somenteOrientacao: true },
    })
    if (!atual) return reply.status(404).send({ error: 'Solicitação não encontrada.' })

    const marcado = atual.somenteOrientacao === 'S'
    await prisma.atendimento.update({
      where: { id: Number(id) },
      data: { somenteOrientacao: marcado ? 'N' : 'S', dataUltAlteracao: new Date() },
    })
    await gravarLog(Number(id), usuarioId, marcado ? 'Removido de Somente Orientação' : 'Marcado como Somente Orientação (não desenvolver)')
    await registrarAuditoria({
      tabela: 'atendimentos',
      registroId: Number(id),
      acao: 'ALTERACAO',
      usuarioId,
      dadosAntes: { somenteOrientacao: atual.somenteOrientacao },
      dadosDepois: { somenteOrientacao: marcado ? 'N' : 'S' },
    })
    void notificarAtualizacaoSolicitacao(
      Number(id),
      usuarioId,
      marcado ? 'Removido de Somente Orientação' : 'Marcado como Somente Orientação (não desenvolver)'
    )
    return { ok: true, somenteOrientacao: !marcado }
  })

  // POST /solicitacoes/:id/cancelar — "Cancelar Atendimento"
  app.post('/:id/cancelar', { preHandler: [authMiddleware, exigirPermissaoDeAcao], schema: { tags: ['Solicitações'] } }, async (request, reply) => {
    const { id } = request.params as { id: string }
    const { motivo } = request.body as { motivo?: string }
    const usuarioId = Number((request.user as any)?.id || 0)

    if (!motivo?.trim()) return reply.status(400).send({ error: 'Informe o motivo do cancelamento.' })

    const atual = await prisma.atendimento.findUnique({ where: { id: Number(id) }, select: { status: true } })
    if (!atual) return reply.status(404).send({ error: 'Solicitação não encontrada.' })

    await prisma.atendimento.update({
      where: { id: Number(id) },
      data: {
        status: STATUS.CANCELADO,
        motivoCancelamento: paraLatin1(motivo.trim()).slice(0, 300),
        usuarioCancelamentoId: usuarioId,
        dataCancelamento: new Date(),
        dataUltAlteracao: new Date(),
      },
    })
    // Cancelou uma arquivada: o registro de "de onde ela veio" não serve mais pra nada.
    if (atual.status === STATUS.ARQUIVADO) await consumirArquivamento(Number(id))
    await gravarLog(Number(id), usuarioId, `Atendimento cancelado: ${motivo.trim()}`)
    await registrarAuditoria({
      tabela: 'atendimentos',
      registroId: Number(id),
      acao: 'STATUS',
      usuarioId,
      dadosAntes: { status: atual.status },
      dadosDepois: { status: STATUS.CANCELADO, motivo: motivo.trim().slice(0, 300) },
    })
    void notificarAtualizacaoSolicitacao(Number(id), usuarioId, `Cancelada: ${motivo.trim()}`)
    return { ok: true }
  })

  /**
   * GET /solicitacoes/pendentes-por-tecnico — quanto cada técnico tem na mão agora.
   *
   * "Pendente" é tudo que não foi concluído, cancelado nem arquivado. Não é recorte de
   * período: a pergunta é o acúmulo de hoje, não o que entrou no mês.
   */
  app.get('/pendentes-por-tecnico', { preHandler: authMiddleware, schema: { tags: ['Solicitações'] } }, async (request) => {
    const { tecnicoId } = request.query as Record<string, string>

    const where: Record<string, any> = {
      status: { notIn: [STATUS.CONCLUIDO, STATUS.CANCELADO, STATUS.ARQUIVADO] },
    }
    if (tecnicoId) where.tecnicoId = Number(tecnicoId) || undefined

    const linhas = await prisma.atendimento.findMany({
      where,
      select: {
        id: true, status: true, tecnicoId: true, prioridade: true, bugSistema: true,
        dataAbertura: true, observacoes: true,
        tecnico: { select: { id: true, nomeUsu: true, nomeCompleto: true } },
        cliente: { select: { id: true, nome: true } },
        desenvolvedor: { select: { id: true, nomeUsu: true, nomeCompleto: true } },
      },
      orderBy: { dataAbertura: 'asc' },
    })

    const agora = Date.now()
    const diasDe = (d: Date | null) =>
      d ? Math.max(0, Math.round((agora - new Date(d).getTime()) / 86_400_000)) : null

    const porTecnico = new Map<string, any>()
    for (const a of linhas) {
      // Sem técnico é um grupo de verdade, não um detalhe: é trabalho sem dono.
      const chave = a.tecnicoId == null ? 'sem' : String(a.tecnicoId)
      if (!porTecnico.has(chave)) {
        porTecnico.set(chave, {
          tecnicoId: a.tecnicoId ?? null,
          nome: a.tecnico?.nomeCompleto || a.tecnico?.nomeUsu || 'Sem técnico',
          total: 0,
          porStatus: {} as Record<number, number>,
          maisAntigaDias: 0,
          prioritarias: 0,
          itens: [] as any[],
        })
      }
      const g = porTecnico.get(chave)
      const dias = diasDe(a.dataAbertura as Date | null) ?? 0
      g.total += 1
      g.porStatus[Number(a.status)] = (g.porStatus[Number(a.status)] ?? 0) + 1
      if (dias > g.maisAntigaDias) g.maisAntigaDias = dias
      const prioritaria = String(a.prioridade ?? '').trim() === 'S'
        || String(a.bugSistema ?? '').trim() === 'S'
      if (prioritaria) g.prioritarias += 1
      g.itens.push({
        id: Number(a.id),
        status: Number(a.status),
        clienteId: a.cliente?.id ?? null,
        clienteNome: a.cliente?.nome ?? null,
        desenvolvedorNome: a.desenvolvedor?.nomeCompleto || a.desenvolvedor?.nomeUsu || null,
        abertaEm: a.dataAbertura,
        diasEmAberto: dias,
        prioritaria,
        resumo: String(a.observacoes ?? '').replace(/\s+/g, ' ').trim().slice(0, 160) || null,
      })
    }

    const tecnicos = [...porTecnico.values()].sort((a, b) => b.total - a.total)
    return {
      total: linhas.length,
      semTecnico: porTecnico.get('sem')?.total ?? 0,
      tecnicos,
    }
  })

  // GET /solicitacoes/dashboard-dev — números do painel de desempenho do desenvolvimento.
  // Sem IA aqui de propósito: os números precisam aparecer na hora; a leitura da IA é um passo
  // separado e opcional (POST .../analise), pra IA lenta ou indisponível não derrubar o painel.
  app.get('/dashboard-dev', { preHandler: authMiddleware, schema: { tags: ['Solicitações'] } }, async (request, reply) => {
    const { dataInicio, dataFim } = request.query as Record<string, string>
    if (!dataInicio || !dataFim) return reply.status(400).send({ error: 'Informe dataInicio e dataFim.' })

    const inicio = new Date(`${dataInicio}T00:00:00`)
    const fim = new Date(`${dataFim}T00:00:00`)
    fim.setDate(fim.getDate() + 1)
    const limiteAtraso = new Date()
    limiteAtraso.setDate(limiteAtraso.getDate() - 30)

    const selecao = {
      id: true, status: true, desenvolvedorId: true, projetoId: true,
      dataAbertura: true, dataAtendimento: true, dataFechamento: true,
      desenvolvedor: { select: { id: true, nomeUsu: true, nomeCompleto: true } },
      projeto: { select: { id: true, nome: true } },
    } as const

    // Só o que é trabalho de desenvolvimento. Sem isso o painel afoga: a esmagadora maioria dos
    // atendimentos é suporte comum, sem desenvolvedor, e entraria como "Sem desenvolvedor".
    const ehDesenvolvimento = { desenvolvedorId: { not: null } }
    // Trabalho que o dev já produziu mas ainda não virou "Concluído": está na esteira de teste.
    // O 17 (Testado com Erro) fica FORA daqui de propósito — voltou com problema é retrabalho,
    // não entrega, e é contado à parte como sinal de qualidade.
    const STATUS_EM_TESTE = [STATUS.AGUARDANDO_TESTES, STATUS.EM_TESTES, STATUS.TESTADO_OK, STATUS.CORRIGIDO_DEV]

    const [lancadas, finalizadas, abertasAntigas, geralPorStatus, emTeste, comErro] = await Promise.all([
      // Lançadas no período (independente de já terem sido concluídas).
      prisma.atendimento.findMany({ where: { ...ehDesenvolvimento, dataAbertura: { gte: inicio, lt: fim } }, select: selecao }),
      // Concluídas no período — é a entrega efetiva.
      prisma.atendimento.findMany({
        where: { ...ehDesenvolvimento, status: STATUS.CONCLUIDO, dataFechamento: { gte: inicio, lt: fim } },
        select: selecao,
      }),
      // Em aberto há mais de 30 dias: o acúmulo importa mesmo fora do período escolhido.
      prisma.atendimento.findMany({
        where: {
          ...ehDesenvolvimento,
          status: { notIn: [STATUS.CONCLUIDO, STATUS.CANCELADO, STATUS.ARQUIVADO] },
          dataAbertura: { lt: limiteAtraso },
        },
        select: selecao,
      }),
      prisma.atendimento.groupBy({ by: ['status'], where: ehDesenvolvimento, _count: { _all: true } }),
      // Estado atual, não recorte do período: o gestor quer saber o que está parado na esteira agora.
      prisma.atendimento.findMany({ where: { ...ehDesenvolvimento, status: { in: STATUS_EM_TESTE } }, select: selecao }),
      prisma.atendimento.findMany({ where: { ...ehDesenvolvimento, status: STATUS.TESTADO_COM_ERRO }, select: selecao }),
    ])

    const dias = (a: Date | null, b: Date | null) =>
      a && b ? Math.max(0, Math.round((b.getTime() - a.getTime()) / 86_400_000)) : null

    type Linha = {
      desenvolvedorId: number | null; desenvolvedorNome: string
      lancadas: number; finalizadas: number; atrasadas30: number
      emTeste: number; testadoComErro: number
      diasMedioConclusao: number | null; taxaConclusao: number
    }
    const porDev = new Map<number, Linha>()
    const linha = (id: number | null, nomeDev: string | null): Linha => {
      const chave = id ?? 0
      if (!porDev.has(chave)) {
        porDev.set(chave, {
          desenvolvedorId: id, desenvolvedorNome: nomeDev || 'Sem desenvolvedor',
          lancadas: 0, finalizadas: 0, atrasadas30: 0, emTeste: 0, testadoComErro: 0,
          diasMedioConclusao: null, taxaConclusao: 0,
        })
      }
      return porDev.get(chave)!
    }

    for (const a of lancadas) linha(a.desenvolvedorId, nome(a.desenvolvedor)).lancadas += 1
    for (const a of abertasAntigas) linha(a.desenvolvedorId, nome(a.desenvolvedor)).atrasadas30 += 1
    for (const a of emTeste) linha(a.desenvolvedorId, nome(a.desenvolvedor)).emTeste += 1
    for (const a of comErro) linha(a.desenvolvedorId, nome(a.desenvolvedor)).testadoComErro += 1

    const duracoes = new Map<number, number[]>()
    for (const a of finalizadas) {
      const l = linha(a.desenvolvedorId, nome(a.desenvolvedor))
      l.finalizadas += 1
      const d = dias(a.dataAtendimento ?? a.dataAbertura, a.dataFechamento)
      if (d !== null) {
        const chave = a.desenvolvedorId ?? 0
        duracoes.set(chave, [...(duracoes.get(chave) ?? []), d])
      }
    }
    for (const [chave, valores] of duracoes) {
      const l = porDev.get(chave)
      if (l && valores.length) l.diasMedioConclusao = Math.round(valores.reduce((x, y) => x + y, 0) / valores.length)
    }
    // Taxa compara SÓ grandezas do mesmo período: finalizadas no período sobre recebidas no
    // período. "Em teste" é estado atual (inclui item aberto muito antes), e somá-lo aqui gerava
    // porcentagem sem sentido — um dev com 6 recebidas e 10 em teste antigos aparecia com 200%.
    // Pode passar de 100% legitimamente, quando o período fecha mais do que recebeu.
    for (const l of porDev.values()) {
      l.taxaConclusao = l.lancadas > 0 ? Math.round((l.finalizadas / l.lancadas) * 100) : 0
    }

    const contar = <T>(itens: T[], chave: (i: T) => string | number | null) => {
      const m = new Map<string | number, number>()
      for (const i of itens) {
        const k = chave(i) ?? '—'
        m.set(k, (m.get(k) ?? 0) + 1)
      }
      return m
    }

    // Atenção ao significado: é o que foi LANÇADO no período, agrupado pela etapa em que está
    // agora — não "quantas chegaram nessa etapa durante o período", que exigiria histórico.
    const statusPeriodo = contar([...lancadas], (a) => a.status)
    const porProjeto = contar([...finalizadas], (a) => a.projeto?.nome ?? 'Sem projeto')

    return {
      periodo: { dataInicio, dataFim },
      totais: {
        lancadas: lancadas.length,
        finalizadas: finalizadas.length,
        atrasadas30: abertasAntigas.length,
        emTeste: emTeste.length,
        testadoComErro: comErro.length,
        taxaConclusao: lancadas.length ? Math.round((finalizadas.length / lancadas.length) * 100) : 0,
      },
      desenvolvedores: [...porDev.values()].sort((a, b) => b.finalizadas - a.finalizadas),
      porStatusPeriodo: [...statusPeriodo.entries()].map(([status, total]) => ({ status: Number(status), total })),
      porStatusGeral: geralPorStatus.map((g) => ({ status: Number(g.status), total: g._count._all })),
      porProjeto: [...porProjeto.entries()].map(([projeto, total]) => ({ projeto: String(projeto), total })),
    }
  })


  // POST /solicitacoes/dashboard-dev/analise — leitura da IA sobre o período.
  // Recebe os números já calculados e uma amostra do que foi entregue, e devolve texto corrido.
  // Passo separado porque custa crédito de API e leva segundos; o painel já funciona sem ele.
  app.post('/dashboard-dev/analise', { preHandler: authMiddleware, schema: { tags: ['Solicitações'] } }, async (request, reply) => {
    const config = await obterConfigIA()
    if (!config.ativo || !config.apiKey) return reply.status(503).send({ error: 'Assistente de IA não configurado.' })

    const { dataInicio, dataFim, desenvolvedorId } = request.body as {
      dataInicio?: string; dataFim?: string; desenvolvedorId?: number | null
    }
    if (!dataInicio || !dataFim) return reply.status(400).send({ error: 'Informe dataInicio e dataFim.' })

    const inicio = new Date(`${dataInicio}T00:00:00`)
    const fim = new Date(`${dataFim}T00:00:00`)
    fim.setDate(fim.getDate() + 1)

    const where: Record<string, any> = {
      status: STATUS.CONCLUIDO,
      dataFechamento: { gte: inicio, lt: fim },
      desenvolvedorId: desenvolvedorId ? Number(desenvolvedorId) : { not: null },
    }

    const entregues = await prisma.atendimento.findMany({
      where,
      select: {
        id: true, observacoes: true, dataAbertura: true, dataAtendimento: true, dataFechamento: true,
        desenvolvedor: { select: { nomeUsu: true, nomeCompleto: true } },
        projeto: { select: { nome: true } },
      },
      orderBy: { dataFechamento: 'desc' },
      take: 60,
    })
    // Estado atual da esteira. Sem isso a leitura fica torta: quem entregou perto do fim do
    // período pareceria parado, e retrabalho não apareceria em lugar nenhum.
    const ondeDev: Record<string, any> = desenvolvedorId
      ? { desenvolvedorId: Number(desenvolvedorId) }
      : { desenvolvedorId: { not: null } }
    const selecaoCurta = {
      observacoes: true,
      desenvolvedor: { select: { nomeUsu: true, nomeCompleto: true } },
      projeto: { select: { nome: true } },
    } as const
    const [emTeste, comErro] = await Promise.all([
      prisma.atendimento.findMany({
        where: {
          ...ondeDev,
          status: { in: [STATUS.AGUARDANDO_TESTES, STATUS.EM_TESTES, STATUS.TESTADO_OK, STATUS.CORRIGIDO_DEV] },
        },
        select: selecaoCurta,
        take: 40,
      }),
      prisma.atendimento.findMany({ where: { ...ondeDev, status: STATUS.TESTADO_COM_ERRO }, select: selecaoCurta, take: 30 }),
    ])

    if (!entregues.length && !emTeste.length && !comErro.length) {
      return reply.status(400).send({ error: 'Nada concluído nem em teste para analisar.' })
    }

    const resumir = (itens: typeof emTeste) =>
      itens
        .map((i) => `- [${i.projeto?.nome ?? 'sem projeto'}] ${nome(i.desenvolvedor) ?? 'sem dev'}: ${(i.observacoes ?? '').replace(/\s+/g, ' ').trim().slice(0, 180)}`)
        .join('\n') || '- nenhum'

    const linhas = entregues.map((a) => {
      const ini = a.dataAtendimento ?? a.dataAbertura
      const dias = ini && a.dataFechamento
        ? Math.max(0, Math.round((a.dataFechamento.getTime() - ini.getTime()) / 86_400_000))
        : null
      const texto = (a.observacoes ?? '').replace(/\s+/g, ' ').trim().slice(0, 220)
      return `- [${a.projeto?.nome ?? 'sem projeto'}] ${nome(a.desenvolvedor) ?? 'sem dev'} · ${dias ?? '?'} dia(s): ${texto}`
    })

    const escopo = desenvolvedorId
      ? `do desenvolvedor ${nome(entregues[0].desenvolvedor) ?? ''}`
      : 'de toda a equipe de desenvolvimento'

    const instrucao = `Você analisa o desempenho ${escopo} do Cilos Sistema (ERP) para um gestor, no período de ${dataInicio} a ${dataFim}.

Abaixo está o que foi CONCLUÍDO no período: projeto, responsável, dias entre início e conclusão, e a descrição da solicitação.

${linhas.join('\n')}

JÁ PRODUZIDO PELO DEV, AGUARDANDO OU EM TESTE AGORA (${emTeste.length}) — trabalho feito, ainda não concluído:
${resumir(emTeste)}

VOLTOU COM ERRO NO TESTE AGORA (${comErro.length}) — sinal de retrabalho:
${resumir(comErro)}

Escreva uma análise objetiva em português do Brasil, em texto corrido com subtítulos, cobrindo:
1. Para onde o desenvolvimento está indo: que tipo de trabalho predominou (correção de bug, melhoria, relatório, ajuste fiscal...) e o que isso indica sobre o rumo do produto.
2. Onde está acertando e onde está errando, com base no que foi entregue.
3. Ritmo: itens que levaram muito mais tempo que a média e o que eles têm em comum (complexidade real, espera por terceiros, ou item que ficou parado).
4. Se o trabalho parece assertivo — resolve a causa ou fica em paliativo, entrega valor ao cliente ou é retrabalho.
5. Assertividade: compare o volume concluído com o que voltou com erro no teste. Muito retrabalho sugere entrega apressada ou requisito mal entendido; pouco retrabalho com volume alto em teste sugere fluxo saudável.
6. Recomendações práticas ao gestor.

Regras:
- Baseie CADA afirmação nos itens listados. Não invente número, cliente, prazo ou fato que não esteja acima.
- Estes dados mostram o QUE foi entregue e em quantos dias — não mostram esforço, dificuldade real, nem o que a pessoa fez fora daqui. Não conclua que alguém é lento ou improdutivo a partir disso; aponte padrões e diga explicitamente o que precisaria ser verificado antes de virar conclusão sobre uma pessoa.
- Se a amostra for pequena demais para sustentar alguma conclusão, diga isso em vez de forçar.
- Os blocos "em teste" e "voltou com erro" são o estado ATUAL da esteira, não um recorte do período — não os trate como se tivessem ocorrido dentro das datas.
- Sem saudação e sem markdown de tabela. Texto direto.`

    try {
      const provedor = new ProvedorDeepSeek(config.apiKey, config.modelo)
      const resposta = await provedor.conversar([{ papel: 'user', conteudo: instrucao }], [])
      const texto = resposta.texto?.trim()
      if (!texto) return reply.status(502).send({ error: 'A IA não devolveu uma análise. Tente novamente.' })
      return { texto, analisadas: entregues.length, emTeste: emTeste.length, comErro: comErro.length }
    } catch (e: any) {
      request.log.error(e)
      if (e?.message === MSG_IA_LENTA) return reply.status(504).send({ error: MSG_IA_LENTA })
      return reply.status(502).send({ error: 'Falha ao consultar a IA. Tente novamente.' })
    }
  })

}
