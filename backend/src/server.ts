import './env'
import Fastify from 'fastify'
import cors from '@fastify/cors'
import jwt from '@fastify/jwt'
import swagger from '@fastify/swagger'
import swaggerUi from '@fastify/swagger-ui'
import multipart from '@fastify/multipart'
import { Prisma } from '@prisma/client'

// Routes
import { authRoutes } from './routes/auth'
import { clientesRoutes } from './routes/clientes'
import { segmentosRoutes } from './routes/segmentos'
import { classificacoesRoutes } from './routes/classificacoes'
import { atendimentosRoutes } from './routes/atendimentos'
import { solicitacoesRoutes } from './routes/solicitacoes'
import { agendaRoutes } from './routes/agenda'
import { planosRoutes } from './routes/planos'
import { pipelineRoutes } from './routes/pipeline'
import { crmRoutes } from './routes/crm'
import { financeiroRoutes } from './routes/financeiro'
import { tarefasRoutes } from './routes/tarefas'
import { videosRoutes } from './routes/videos'
import { metasRoutes } from './routes/metas'
import { monitorRoutes } from './routes/monitor'
import { monitorBackupRoutes } from './routes/monitorBackup'
import { campanhasRoutes } from './routes/campanhas'
import { contadoresRoutes } from './routes/contadores'
import { certificadosRoutes } from './routes/certificados'
import { comissoesCertificadoRoutes } from './routes/comissoesCertificado'
import { versoesRoutes } from './routes/versoes'
import { servidoresRoutes } from './routes/servidores'
import { dashboardRoutes } from './routes/dashboard'
import { usuariosRoutes } from './routes/usuarios'
import { gruposRoutes } from './routes/grupos'
import { auditoriaRoutes } from './routes/auditoria'
import { telegramRoutes } from './routes/telegram'
import { etapasRoutes } from './routes/etapas'
import { checklistsRoutes } from './routes/checklists'
import { servicosRoutes } from './routes/servicos'
import { projetosRoutes } from './routes/projetos'
import { initProjetos } from './utils/projetos'
import { procedimentosRoutes } from './routes/procedimentos'
import { anexosRoutes } from './routes/anexos'
import { notificacoesRoutes } from './routes/notificacoes'
import { maquininhasRoutes } from './routes/maquininhas'
import { lembretesFixosRoutes } from './routes/lembretesFixos'
import { faturamentoRoutes } from './routes/faturamento'
import { bancoHorasRoutes } from './routes/bancoHoras'
import { assistenteRoutes } from './routes/assistente'
import { iaExternaRoutes, initIaExterna } from './routes/iaExterna'
import { comunicadosRoutes, initComunicados } from './routes/comunicados'
import { initComunicadoCampeoes, startComunicadoCampeoesScheduler } from './utils/comunicadoCampeoes'
import { precificacaoPublicaRoutes, initPrecificacaoPublica } from './routes/precificacaoPublica'
import { triagemRoutes } from './routes/triagem'
import { initTriagem } from './utils/triagem'
import { cancelamentosRoutes } from './routes/cancelamentos'
import { initCancelamentos } from './utils/cancelamentos'
import { initPlanoImagens } from './utils/planoImagens'
import { initAgendaEquipe } from './utils/agendaEquipe'
import { initSmartPos } from './utils/smartpos'
import { smartposRoutes } from './routes/smartpos'
import { connectionsRoutes } from './routes/connections'
import { initAuditoria } from './utils/auditoria'
import { initEtapas } from './utils/etapas'
import { initChecklists } from './utils/checklists'
import { initProcedimentos } from './utils/procedimentos'
import { initAnexos } from './utils/anexos'
import { initMetasCadastro } from './utils/metasCadastro'
import { ensureProntuarioGuard } from './utils/prontuarioGuard'
import { ensureMaquininhas } from './utils/maquininhas'
import { ensureLembretesFixos, startLembretesFixosScheduler } from './utils/lembretesFixos'
import { ensureServidorMonitorColumns, startServidorMonitorScheduler } from './utils/servidorMonitor'
import { ensureVisibilidadeTables } from './utils/visibilidade'
import { startNotificacoesVencimentoScheduler } from './utils/notificacoesVencimento'
import { initNotificacoesAgendamento, startNotificacoesAgendamentoScheduler } from './utils/notificacoesAgendamento'
import { startTelegramPollingScheduler } from './utils/telegramBot'
import { startClientesDesatualizadosScheduler } from './utils/notificacaoClientesDesatualizados'
import { initAlertasServidor } from './utils/alertasServidor'
import { initArquivoSolicitacoes } from './utils/arquivoSolicitacoes'
import { initDemandaPublica } from './utils/demandaPublica'
import { ensureConfiguracaoEmail } from './utils/email'
import { publicoRoutes } from './routes/publico'
import { integracaoAgendaRoutes, chavesApiRoutes } from './routes/integracaoAgenda'
import { integracaoSolicitacoesRoutes } from './routes/integracaoSolicitacoes'
import { initApiChaves } from './utils/apiChaves'
import { initAgendaExcecoes } from './utils/agendaExcecoes'
import { initMetaExcluido } from './utils/metaExcluido'
import { emailRoutes } from './routes/email'
import { metasDevRoutes, initMetasDev } from './routes/metasDev'
import { orcamentosRoutes, initOrcamentos } from './routes/orcamentos'
import { paycoreRoutes } from './routes/paycore'
import { initPaycoreSync, startPaycoreSyncScheduler } from './utils/paycoreSync'
import { crmIntegracaoRoutes } from './routes/crmIntegracao'
import { initCrmSync, startCrmSyncScheduler } from './utils/crmSync'
import { revendasRoutes } from './routes/revendas'
import { comissoesRoutes } from './routes/comissoes'
import { comissoesLancamentosRoutes } from './routes/comissoesLancamentos'
import { initComissoes } from './utils/comissoes'
import { initComissaoCanal } from './utils/comissaoCanal'
import { initComissaoAvulsa } from './utils/comissaoAvulsa'
import { initRateioVenda } from './utils/rateioVenda'
import { initComissaoUpgrade, initComissaoConfig } from './utils/comissaoUpgrade'
import { initRevendasSync, startRevendasSyncScheduler } from './utils/revendasSync'
import { initNotasGeradas } from './routes/solicitacoes'
import { ensureConfiguracaoIA } from './ia/config'

// Em produção o logger ficava desligado, então erro nenhum era gravado — quando algo falhava na
// tela, não havia o que investigar no `pm2 logs`. Nível 'warn' registra os erros sem o ruído de
// uma linha por requisição.
const app = Fastify({ logger: process.env.NODE_ENV === 'development' ? true : { level: 'warn' } })
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '30d'

function isDatabaseUnavailableError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientInitializationError) return true
  const message = error instanceof Error ? error.message : String(error ?? '')
  return /Can't reach database server|database server at/i.test(message)
}

// ─── Plugins ──────────────────────────────────────────────────
app.register(cors, {
  origin: true,
  credentials: true,
})

app.register(jwt, {
  secret: process.env.JWT_SECRET || 'command-analytics-secret',
  sign: { expiresIn: JWT_EXPIRES_IN },
})

app.register(multipart, {
  limits: {
    // 50MB — precisa caber vídeos/áudios curtos anexados em solicitações, não só documentos.
    fileSize: 50 * 1024 * 1024,
  },
})

app.setErrorHandler((error, _request, reply) => {
  if (isDatabaseUnavailableError(error)) {
    return reply.status(503).send({
      error: 'Serviço temporariamente indisponível.',
      message: 'Não foi possível conectar ao banco de dados no momento. Tente novamente em instantes.',
    })
  }

  app.log.error(error)

  // Erro do Prisma virava o toast "PrismaClientKnownRequestError" na tela: o nome da classe não
  // diz nada a quem está usando nem a quem vai investigar. Aqui vira uma frase em português, e o
  // código (P2003, P2000...) com a coluna envolvida fica no log do servidor.
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    const meta = error.meta ?? {}
    const alvo = String((meta as any).target ?? (meta as any).field_name ?? (meta as any).column_name ?? '')
    const detalhe = alvo ? ` (campo: ${alvo})` : ''
    const porCodigo: Record<string, { status: number; message: string }> = {
      P2000: { status: 400, message: `Um dos campos ficou maior que o limite permitido${detalhe}.` },
      P2002: { status: 409, message: `Já existe um registro com esse valor${detalhe}.` },
      P2003: { status: 400, message: `Um dos vínculos informados não existe mais${detalhe}. Recarregue a tela e tente de novo.` },
      P2025: { status: 404, message: 'O registro não foi encontrado. Ele pode ter sido excluído por outra pessoa.' },
      P2024: { status: 503, message: 'O banco de dados está sobrecarregado no momento. Tente novamente em instantes.' },
      P1017: { status: 503, message: 'A conexão com o banco de dados caiu. Tente novamente.' },
    }
    const conhecido = porCodigo[error.code]
    console.error(`[prisma ${error.code}] ${_request.method} ${_request.url}`, JSON.stringify(meta))
    return reply.status(conhecido?.status ?? 500).send({
      error: conhecido?.message ?? `Falha ao gravar no banco de dados (${error.code}).`,
      code: error.code,
      message: conhecido?.message ?? error.message,
    })
  }

  return reply.status(error.statusCode && error.statusCode >= 400 ? error.statusCode : 500).send({
    error: error.name || 'Internal Server Error',
    message: error.message || 'Erro interno do servidor.',
  })
})

app.register(swagger, {
  openapi: {
    info: { title: 'Command Analytics API', version: '1.0.0', description: 'API interna do sistema Command Analytics (Cilos Sistema)' },
    tags: [
      { name: 'Auth', description: 'Autenticação' },
      { name: 'Clientes', description: 'Gestão de clientes' },
      { name: 'Atendimentos', description: 'Suporte e atendimentos' },
      { name: 'Agenda', description: 'Agenda de visitas e treinamentos' },
      { name: 'Planos', description: 'Planos e assinaturas' },
      { name: 'Pipeline', description: 'Implantação / pipeline' },
      { name: 'CRM', description: 'Negócios e leads' },
      { name: 'Financeiro', description: 'Análise financeira e comissões' },
      { name: 'Tarefas', description: 'Desenvolvimento' },
      { name: 'Vídeos', description: 'Vídeos de treinamento' },
      { name: 'Metas', description: 'Metas e NPS' },
      { name: 'Monitor', description: 'Monitor de atendimentos em tempo real' },
      { name: 'Campanhas', description: 'Campanhas de marketing' },
      { name: 'Contadores', description: 'Contadores parceiros' },
      { name: 'Certificados', description: 'Controle de certificados digitais' },
      { name: 'Versões', description: 'Versões e licenças' },
      { name: 'Servidores', description: 'Infraestrutura em nuvem' },
      { name: 'Dashboard', description: 'KPIs do dashboard' },
      { name: 'Usuários', description: 'Gestão de usuários' },
      { name: 'Etapas', description: 'Cadastro de etapas customizadas' },
      { name: 'Checklists', description: 'Cadastro de checklists customizados' },
      { name: 'Procedimentos', description: 'Cadastro de procedimentos com duração' },
      { name: 'Auditoria', description: 'Histórico de alterações' },
    ],
  },
})

app.register(swaggerUi, {
  routePrefix: '/docs',
  uiConfig: { docExpansion: 'list', deepLinking: true },
})

// ─── API prefix ────────────────────────────────────────────────
app.register(async (api) => {
  // Health check dentro do prefixo
  api.get('/health', async () => ({ status: 'ok', timestamp: new Date().toISOString(), version: '1.0.0' }))

  // Rotas da aplicação
  api.register(authRoutes,         { prefix: '/auth' })
  api.register(usuariosRoutes,     { prefix: '/usuarios' })
  api.register(clientesRoutes,     { prefix: '/clientes' })
  api.register(segmentosRoutes,    { prefix: '/segmentos' })
  api.register(classificacoesRoutes,{ prefix: '/classificacoes' })
  api.register(atendimentosRoutes, { prefix: '/atendimentos' })
  api.register(solicitacoesRoutes, { prefix: '/solicitacoes' })
  api.register(agendaRoutes,       { prefix: '/agenda' })
  // Porta para aplicações externas: chave de API própria, sem sessão de usuário.
  api.register(integracaoAgendaRoutes, { prefix: '/integracao/agenda' })
  api.register(integracaoSolicitacoesRoutes, { prefix: '/integracao/solicitacoes' })
  api.register(chavesApiRoutes,    { prefix: '/integracao/chaves' })
  api.register(planosRoutes,       { prefix: '/planos' })
  api.register(pipelineRoutes,     { prefix: '/pipeline' })
  api.register(crmRoutes,          { prefix: '/crm' })
  api.register(financeiroRoutes,   { prefix: '/financeiro' })
  api.register(tarefasRoutes,      { prefix: '/tarefas' })
  api.register(videosRoutes,       { prefix: '/videos' })
  api.register(metasRoutes,        { prefix: '/metas' })
  api.register(monitorRoutes,      { prefix: '/monitor' })
  api.register(monitorBackupRoutes,{ prefix: '/monitor-backup' })
  api.register(campanhasRoutes,    { prefix: '/campanhas' })
  api.register(contadoresRoutes,   { prefix: '/contadores' })
  api.register(certificadosRoutes, { prefix: '/certificados' })
  api.register(comissoesCertificadoRoutes, { prefix: '/certificados/comissoes' })
  api.register(versoesRoutes,      { prefix: '/versoes' })
  api.register(servidoresRoutes,   { prefix: '/servidores' })
  api.register(connectionsRoutes,  { prefix: '/connections' })
  api.register(dashboardRoutes,    { prefix: '/dashboard' })
  api.register(gruposRoutes,       { prefix: '/grupos' })
  api.register(auditoriaRoutes,    { prefix: '/auditoria' })
  api.register(telegramRoutes,     { prefix: '/telegram' })
  api.register(etapasRoutes,       { prefix: '/etapas' })
  api.register(checklistsRoutes,   { prefix: '/checklists' })
  api.register(servicosRoutes,     { prefix: '/servicos' })
  api.register(projetosRoutes,     { prefix: '/projetos' })
  api.register(procedimentosRoutes,{ prefix: '/procedimentos' })
  api.register(anexosRoutes,       { prefix: '/anexos' })
  api.register(notificacoesRoutes, { prefix: '/notificacoes' })
  api.register(maquininhasRoutes,  { prefix: '/maquininhas' })
  api.register(lembretesFixosRoutes, { prefix: '/lembretes-fixos' })
  api.register(faturamentoRoutes,  { prefix: '/faturamento' })
  api.register(bancoHorasRoutes,   { prefix: '/banco-horas' })
  api.register(assistenteRoutes,   { prefix: '/assistente' })
  api.register(iaExternaRoutes,    { prefix: '/ia-externa' })
  api.register(comunicadosRoutes,  { prefix: '/comunicados' })
  api.register(precificacaoPublicaRoutes, { prefix: '/precificacao-publica' })
  api.register(triagemRoutes,      { prefix: '/triagem' })
  api.register(cancelamentosRoutes, { prefix: '/cancelamentos' })
  api.register(smartposRoutes,     { prefix: '/smartpos' })
  api.register(emailRoutes,        { prefix: '/email' })
  api.register(metasDevRoutes,     { prefix: '/metas-dev' })
  api.register(orcamentosRoutes,   { prefix: '/orcamentos' })
  api.register(paycoreRoutes,      { prefix: '/paycore' })
  api.register(crmIntegracaoRoutes,{ prefix: '/crm-integracao' })
  api.register(revendasRoutes,    { prefix: '/revendas' })
  api.register(comissoesRoutes,   { prefix: '/comissoes' })
  api.register(comissoesLancamentosRoutes, { prefix: '/comissoes' })
  // Sem authMiddleware de propósito: é o formulário que o cliente abre pelo link público.
  api.register(publicoRoutes,      { prefix: '/publico' })
}, { prefix: '/api' })

// ─── Start ─────────────────────────────────────────────────────
const PORT = Number(process.env.PORT) || 3333

app.listen({ port: PORT, host: '0.0.0.0' }, async (err) => {
  if (err) { app.log.error(err); process.exit(1) }
  console.log(`\n🚀 Command Analytics API rodando em http://localhost:${PORT}`)
  console.log(`📖 Documentação Swagger: http://localhost:${PORT}/docs`)
  console.log(`💾 Banco de dados: SQLite (${process.env.DATABASE_URL})`)
  console.log(`🔐 Expiração do token JWT: ${JWT_EXPIRES_IN}`)
  // Garante que a tabela de auditoria existe
  initAuditoria()
    .then(() => console.log('✓ Tabela de auditoria verificada'))
    .catch(e => console.warn('⚠ Auditoria init:', e.message))
  initProjetos()
    .then(() => console.log('✓ Tabela de cadastro de projetos verificada'))
    .catch(e => console.warn('⚠ Projetos init:', e.message))
  initEtapas()
    .then(() => console.log('✓ Tabela de cadastro de etapas verificada'))
    .catch(e => console.warn('⚠ Etapas init:', e.message))
  initChecklists()
    .then(() => console.log('✓ Tabela de cadastro de checklists verificada'))
    .catch(e => console.warn('⚠ Checklists init:', e.message))
  initProcedimentos()
    .then(() => console.log('✓ Tabela de cadastro de procedimentos verificada'))
    .catch(e => console.warn('⚠ Procedimentos init:', e.message))
  initAnexos()
    .then(() => console.log('✓ Tabela de anexos verificada'))
    .catch(e => console.warn('⚠ Anexos init:', e.message))
  initNotasGeradas()
    .then(() => console.log('✓ Tabela de notas de atualização verificada'))
    .catch(e => console.warn('⚠ Notas de atualização init:', e.message))
  initCrmSync()
    .then(() => { console.log('✓ Tabelas do CRM verificadas'); startCrmSyncScheduler() })
    .catch(e => console.warn('⚠ CRM init:', e.message))
  initTriagem()
    .then(() => console.log('✓ Tabelas de triagem verificadas'))
    .catch(e => console.warn('⚠ Triagem init:', e.message))
  initCancelamentos()
    .then(() => console.log('✓ Tabela de cancelamentos verificada'))
    .catch(e => console.warn('⚠ Cancelamentos init:', e.message))
  initPlanoImagens()
    .then(() => console.log('✓ Tabela de imagem de plano verificada'))
    .catch(e => console.warn('⚠ Imagem de plano init:', e.message))
  initAgendaEquipe()
    .then(() => console.log('✓ Tabela de equipe da agenda verificada'))
    .catch(e => console.warn('⚠ Equipe da agenda init:', e.message))
  initSmartPos()
    .then(() => console.log('✓ Tabela de SmartPOS homologados verificada'))
    .catch(e => console.warn('⚠ SmartPOS init:', e.message))
  initPrecificacaoPublica()
    .then(() => console.log('✓ Tabela de links de precificação verificada'))
    .catch(e => console.warn('⚠ Precificação pública init:', e.message))
  initApiChaves()
  initAgendaExcecoes()
  initMetaExcluido()
    .then(() => console.log('✓ Tabela de chaves de API verificada'))
    .catch(e => console.warn('⚠ Chaves de API init:', e.message))
  initComunicados()
    .then(() => console.log('✓ Tabelas de comunicados verificadas'))
    .catch(e => console.warn('⚠ Comunicados init:', e.message))
  initComunicadoCampeoes()
    .then(() => { console.log('✓ Tabela do comunicado dos campeões verificada'); startComunicadoCampeoesScheduler() })
    .catch(e => console.warn('⚠ Comunicado dos campeões init:', e.message))
  initIaExterna()
    .then(() => console.log('✓ Tabelas da IA externa verificadas'))
    .catch(e => console.warn('⚠ IA externa init:', e.message))
  initComissoes()
    .then(() => console.log('✓ Tabelas de comissão verificadas'))
    .catch(e => console.warn('⚠ Comissões init:', e.message))
  initComissaoCanal()
    .then(() => console.log('✓ Tabela de comissão por canal verificada'))
    .catch(e => console.warn('⚠ Comissão por canal init:', e.message))
  initComissaoAvulsa()
    .then(() => console.log('✓ Tabela de comissão avulsa verificada'))
    .catch(e => console.warn('⚠ Comissão avulsa init:', e.message))
  initRateioVenda()
    .then(() => console.log('✓ Tabela de rateio de venda verificada'))
    .catch(e => console.warn('⚠ Rateio de venda init:', e.message))
  initComissaoConfig().catch(() => {})
  initComissaoUpgrade()
    .then(() => console.log('✓ Regras de % dos upgrades verificadas'))
    .catch(e => console.warn('⚠ Regras de upgrade init:', e.message))
  initRevendasSync()
    .then(() => { console.log('✓ Tabelas de revendas verificadas'); startRevendasSyncScheduler() })
    .catch(e => console.warn('⚠ Revendas init:', e.message))
  initPaycoreSync()
    .then(() => { console.log('✓ Tabelas do PayCore verificadas'); startPaycoreSyncScheduler() })
    .catch(e => console.warn('⚠ PayCore init:', e.message))
  initOrcamentos()
    .then(() => console.log('✓ Tabela de propostas de orçamento verificada'))
    .catch(e => console.warn('⚠ Orçamentos init:', e.message))
  initMetasDev()
    .then(() => console.log('✓ Tabela de metas do desenvolvimento verificada'))
    .catch(e => console.warn('⚠ Metas do dev init:', e.message))
  initDemandaPublica()
    .then(() => console.log('✓ Tabelas de demanda pública verificadas'))
    .catch(e => console.warn('⚠ Demanda pública init:', e.message))
  ensureConfiguracaoEmail()
    .then(() => console.log('✓ Tabela de configuração de e-mail verificada'))
    .catch(e => console.warn('⚠ Configuração de e-mail init:', e.message))
  initArquivoSolicitacoes()
    .then(() => console.log('✓ Tabela de solicitações arquivadas verificada'))
    .catch(e => console.warn('⚠ Arquivo de solicitações init:', e.message))
  initAlertasServidor()
    .then(() => console.log('✓ Tabelas de alertas de servidor verificadas'))
    .catch(e => console.warn('⚠ Alertas de servidor init:', e.message))
  initMetasCadastro()
    .then(() => console.log('✓ Tabelas de cadastro de metas verificadas'))
    .catch(e => console.warn('⚠ Metas cadastro init:', e.message))
  ensureProntuarioGuard()
    .then(() => console.log('✓ Proteção do prontuário do cliente verificada'))
    .catch(e => console.warn('⚠ Proteção do prontuário init:', e.message))
  ensureMaquininhas()
    .then(() => console.log('✓ Tabelas de maquininhas verificadas'))
    .catch(e => console.warn('⚠ Maquininhas init:', e.message))
  ensureLembretesFixos()
    .then(() => { console.log('✓ Tabelas de lembretes fixos verificadas'); startLembretesFixosScheduler() })
    .catch(e => console.warn('⚠ Lembretes fixos init:', e.message))
  initNotificacoesAgendamento()
    .then(() => console.log('✓ Tabelas de notificações de agendamento verificadas'))
    .catch(e => console.warn('⚠ Notificações init:', e.message))
  startNotificacoesAgendamentoScheduler()
  ensureServidorMonitorColumns()
    .then(() => { console.log('✓ Tabelas de monitoramento de servidores verificadas'); startServidorMonitorScheduler() })
    .catch(e => console.warn('⚠ Monitor de servidores init:', e.message))
  ensureVisibilidadeTables()
    .then(() => console.log('✓ Tabelas de visibilidade (somente admin) verificadas'))
    .catch(e => console.warn('⚠ Visibilidade init:', e.message))
  startNotificacoesVencimentoScheduler()
  startTelegramPollingScheduler()
  startClientesDesatualizadosScheduler()
  ensureConfiguracaoIA()
    .then(() => console.log('✓ Tabela de configuração da IA verificada'))
    .catch(e => console.warn('⚠ Configuração da IA init:', e.message))
})
