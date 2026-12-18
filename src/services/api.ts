import type {
  ExcecaoDisponibilidade,
  Cliente, Atendimento, AgendaItem, Plano, Assinatura, PipelineItem,
  Negocio, Lead, AnaliseFinanceira, AnaliseFaturamento, LancamentoBancoHoras, TipoMovimentoBancoHoras, Comissao, Tarefa, Video, Meta,
  ChaveIaExterna, ConsumoIaExterna, InstalacaoPendenteIa, PoliticaProvisionamentoIa, DestinatarioComunicado, ComunicadoHistorico, EntregaComunicado,
  MetaDev, PropostaOrcamento, ParametrosPrecificacao, MigracaoTabelada,
  PrecificacaoPublicaResposta, LinkPrecificacao, ClientePaycore, ServidorPaycore, ResultadoSyncPaycore, FaturamentoPaycore, SaudeCobrancaPaycore, ConfigCrm, CanalCrm, ConfigRevendas, TesteRevendas, MapaRevendas, DashboardRevendas,
  PlanoComissao, VendedorComissao, CandidatoComissao, RegraCanalComissao, ComissaoAvulsa, TipoAvulsa, RateioVenda, ApuracaoComissao, MeuDesempenhoComissao, PainelCrm, NegocioFunil, ListaNegociosFunil, FiltrosFunil, NegocioCrm, VendedorCrm, ResultadoSyncCrm, AvaliacaoNPS, MonitorAtendimento, Campanha, CampanhaPayload, CampanhaCliente, FiltroClientesCampanha,
  ListaLancamentosComissao, ListaPendentesComissao, RankingComissao, RankingTreinamento,
  RegraUpgrade, RankingAtendimento, ChaveApi,
  Cancelamento, ListaCancelamentos,
  IndicacaoCertificado, ListaIndicacoesCertificado, ContadorComissaoCertificado, AgenteCertificado, Contador, Versao, Servidor, Conexao, ConexoesResposta, EtapaCadastro,
  ChecklistCadastro, ServicoCadastro, ImplantacaoChecklistDetalhe, ImplantacaoPainel, ImplantacaoConfiguracaoCliente, ImplantacaoConcluidosResposta, Usuario,
  StatusAtendimento, ProcedimentoCadastro, ClienteAnexo, ConfiguracaoNotificacaoAgendamento, NotificacaoPlataforma,
  PlanoCatalogo, SistemaPlanos, TerminalSmartPos, GrupoSmartPos, PendentesPorTecnico,
  ModeloTriagem, ModeloTriagemCompleto, AtendimentoTriagem, AtendimentoTriagemDetalhe,
  PerguntaTriagem, CenarioTriagem, ChecklistTriagem, TriagemPublica, RespostaProntaTriagem,
  AnexoTriagem,
  StatusProcessamentoNotificacaoAgendamento, TipoMetaCadastro, MetaCadastroItem, CertificadoDigitalItem, CertificadoDigitalGraficoItem,
  DashboardMensalidadesAbc, DashboardMensalidadesAgrupamento, DashboardMensalidadesConcentracao,
  DashboardMensalidadesEstatisticas, DashboardMensalidadesFaixa, DashboardMensalidadesFiltros,
  DashboardMensalidadesOpcoesFiltros, DashboardMensalidadesRanking, DashboardMensalidadesResumo,
  DesempenhoEquipe, Operadora, ClienteMaquininha, MaquininhasRelatorio, TipoMaquininha, StatusMaquininha,
  MonitorBackup,
  ClientesSemMaquininhaResposta, LembretesFixosResposta, TipoRecorrenciaLembrete, Solicitacao, Projeto, TipoProjeto, SistemaVersaoProjeto, SolicitacaoPendenteAtualizacao, DashboardDev
} from '../types'

// ============================================================
// CONFIGURAÇÃO BASE
// ============================================================
function normalizeApiBaseUrl(raw: string): string {
  try {
    const parsed = new URL(raw)
    const normalizedPath = parsed.pathname.replace(/\/+$/, '')
    if (normalizedPath === '' || normalizedPath === '/') {
      parsed.pathname = '/api'
    } else if (normalizedPath === '/api') {
      parsed.pathname = '/api'
    }
    return parsed.toString().replace(/\/+$/, '')
  } catch {
    return raw.replace(/\/+$/, '')
  }
}

const BASE_URL = (() => {
  // 1) Query-string override: ?api=https://example.com/api
  if (typeof window !== 'undefined') {
    const qsApi = new URLSearchParams(window.location.search).get('api')
    if (qsApi) return normalizeApiBaseUrl(qsApi)
  }
  // 2) LocalStorage override (útil para testes): api_base_override
  const lsOverride = typeof window !== 'undefined' ? localStorage.getItem('api_base_override') : null
  if (lsOverride) return normalizeApiBaseUrl(lsOverride)
  // 3) VITE_API_URL (se definido)
  const envUrl = import.meta.env.VITE_API_URL as string | undefined
  if (envUrl) {
    if (typeof window !== 'undefined' && window.location?.protocol === 'https:' && envUrl.startsWith('http://')) {
      // Em páginas HTTPS, evitar conteúdo misto
      return normalizeApiBaseUrl(envUrl.replace('http://', 'https://'))
    }
    return normalizeApiBaseUrl(envUrl)
  }
  // 4) Autodetecção por domínio
  if (typeof window !== 'undefined') {
    const { origin, hostname, protocol } = window.location
    // Ambiente local
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return 'http://localhost:3333/api'
    }
    // Produção: usar o mesmo domínio com prefixo /api
    const base = `${origin}/api`
    // Se por alguma razão estiver em HTTP, manter; em HTTPS, já é seguro
    return base
  }
  // Fallback (build sem window)
  return 'http://localhost:3333/api'
})()

export const API_BASE_URL = BASE_URL

type PaginatedResponse<T> = {
  total: number
  page: number
  limit: number
  pages: number
  data: T[]
}

const DEFAULT_TIMEOUT_MS = (() => {
  const raw = (import.meta.env as any)['VITE_API_TIMEOUT_MS'] as string | undefined
  const ms = raw ? Number(raw) : 20000
  return Number.isFinite(ms) && ms > 0 ? ms : 20000
})()

function getToken(): string | null {
  const directToken = localStorage.getItem('auth_token')
  if (directToken) return directToken

  // Fallback: token persistido no Zustand (evita chamadas sem token em sessões restauradas).
  const persistedAuth = localStorage.getItem('command-analytics-auth')
  if (!persistedAuth) return null

  try {
    const parsed = JSON.parse(persistedAuth) as { state?: { token?: string | null } }
    const restoredToken = parsed?.state?.token ?? null
    if (restoredToken) {
      localStorage.setItem('auth_token', restoredToken)
      return restoredToken
    }
  } catch {
    // ignore parse failure and proceed without token
  }

  return null
}

function isAbortError(err: unknown): boolean {
  const anyErr = err as any
  if (!anyErr) return false
  if (anyErr.name === 'AbortError') return true
  const message = String(anyErr?.message ?? '')
  return message.toLowerCase().includes('aborted')
}

async function fetchWithTimeout(input: string, init: RequestInit, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController()
  const externalSignal = init.signal
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort()
    } else {
      externalSignal.addEventListener('abort', () => controller.abort(), { once: true })
    }
  }

  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    })
  } catch (err: any) {
    if (isAbortError(err)) {
      throw new Error('Tempo limite excedido ao conectar na API. Tente novamente.')
    }
    throw err
  } finally {
    window.clearTimeout(timeoutId)
  }
}

// Chamadas de IA esperam o provedor (até 90s no backend). O limite padrão de 20s abortava antes,
// e a pessoa via "tempo limite ao conectar na API" como se o sistema tivesse caído.
const TIMEOUT_IA_MS = 100_000

async function fetchApi<T>(path: string, options: RequestInit = {}, timeoutMs?: number): Promise<T> {
  const token = getToken()
  const baseHeaders: Record<string, string> = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }
  if (options.body !== undefined && typeof options.body === 'string') {
    baseHeaders['Content-Type'] = 'application/json'
  }
  let res: Response
  try {
    res = await fetchWithTimeout(`${BASE_URL}${path}`, {
      ...options,
      headers: {
        ...baseHeaders,
        ...options.headers,
      },
    }, timeoutMs)
  } catch (err: any) {
    if (String(err?.message ?? '').toLowerCase().includes('tempo limite')) {
      throw err
    }
    throw new Error('Falha de conexão com a API. Verifique sua rede, CORS ou disponibilidade do servidor.')
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status} ${res.statusText || ''}`.trim() }))
    const backendError = typeof err?.error === 'string' ? err.error.trim() : ''
    const backendMessage = typeof err?.message === 'string' ? err.message.trim() : ''
    // Nome de classe de erro não é mensagem pra usuário: quando o backend mandar um, use o texto
    // do campo `message`. Foi o que fez aparecer o toast "PrismaClientKnownRequestError" na tela.
    const genericErrors = new Set(['Internal Server Error', 'Erro desconhecido'])
    const pareceNomeDeClasse = /^[A-Z][A-Za-z]*(Error|Exception)$/.test(backendError)
    const message =
      backendMessage && (!backendError || genericErrors.has(backendError) || pareceNomeDeClasse)
        ? backendMessage
        : backendError || backendMessage || `HTTP ${res.status}`
    const erroApi = new Error(message) as Error & { status?: number; details?: any }
    erroApi.status = res.status
    erroApi.details = err
    throw erroApi
  }
  if (res.status === 204) return undefined as T
  return res.json()
}

// ============================================================
// API SERVICE
// ============================================================
/** Monta a query string do funil ignorando filtros vazios. */
function queryFunil(f?: FiltrosFunil): string {
  if (!f) return ''
  const qs = new URLSearchParams()
  Object.entries(f).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v))
  })
  const q = qs.toString()
  return q ? `?${q}` : ''
}

export const api = {
  // ─── Auth ──────────────────────────────────────────────────
  health: async () => fetchApi('/health'),
  healthRaw: async () => {
    const token = getToken()
    const headers: Record<string, string> = {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }
    try {
      const res = await fetchWithTimeout(`${BASE_URL}/health`, { headers })
      return { ok: res.ok, status: res.status, statusText: res.statusText }
    } catch {
      return { ok: false, status: 0, statusText: 'network_error' }
    }
  },
  login: async (usuario: string, senha: string) => {
    const data = await fetchApi<{ token: string; user: Record<string, unknown> }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ usuario, senha }),
    })
    localStorage.setItem('auth_token', data.token)
    return { user: data.user, token: data.token }
  },
  refreshToken: async () => {
    const data = await fetchApi<{ token: string; user: Record<string, unknown> }>('/auth/refresh', {
      method: 'POST',
    })
    localStorage.setItem('auth_token', data.token)
    return { user: data.user, token: data.token }
  },

  logout: () => {
    localStorage.removeItem('auth_token')
  },

  getMe: () => fetchApi('/auth/me'),

  alterarSenha: (senhaAtual: string, novaSenha: string) =>
    fetchApi('/auth/senha', { method: 'PUT', body: JSON.stringify({ senhaAtual, novaSenha }) }),

  // ─── Dashboard ─────────────────────────────────────────────
  getDashboardKPIs: () => fetchApi('/dashboard/kpis'),
  getDesempenhoEquipe: (meses = 12) => fetchApi<DesempenhoEquipe>(`/dashboard/desempenho-equipe?meses=${meses}`),
  getDashboardMensalidadesResumo: (params?: DashboardMensalidadesFiltros) => {
    const qs = params ? '?' + new URLSearchParams(params as Record<string, string>).toString() : ''
    return fetchApi<DashboardMensalidadesResumo>(`/dashboard/mensalidades/resumo${qs}`)
  },
  getDashboardMensalidadesFaixas: (params?: DashboardMensalidadesFiltros) => {
    const qs = params ? '?' + new URLSearchParams(params as Record<string, string>).toString() : ''
    return fetchApi<DashboardMensalidadesFaixa[]>(`/dashboard/mensalidades/faixas${qs}`)
  },
  getDashboardMensalidadesAbc: (params?: DashboardMensalidadesFiltros) => {
    const qs = params ? '?' + new URLSearchParams(params as Record<string, string>).toString() : ''
    return fetchApi<DashboardMensalidadesAbc>(`/dashboard/mensalidades/abc${qs}`)
  },
  getDashboardMensalidadesConcentracao: (params?: DashboardMensalidadesFiltros) => {
    const qs = params ? '?' + new URLSearchParams(params as Record<string, string>).toString() : ''
    return fetchApi<DashboardMensalidadesConcentracao>(`/dashboard/mensalidades/concentracao${qs}`)
  },
  getDashboardMensalidadesEstatisticas: (params?: DashboardMensalidadesFiltros) => {
    const qs = params ? '?' + new URLSearchParams(params as Record<string, string>).toString() : ''
    return fetchApi<DashboardMensalidadesEstatisticas>(`/dashboard/mensalidades/estatisticas${qs}`)
  },
  getDashboardMensalidadesRankings: (params: DashboardMensalidadesFiltros & { tipo: string; page?: string; limit?: string }) => {
    const qs = '?' + new URLSearchParams(params as unknown as Record<string, string>).toString()
    return fetchApi<DashboardMensalidadesRanking>(`/dashboard/mensalidades/rankings${qs}`)
  },
  getDashboardMensalidadesAgrupamentos: (params: DashboardMensalidadesFiltros & { agruparPor: string }) => {
    const qs = '?' + new URLSearchParams(params as unknown as Record<string, string>).toString()
    return fetchApi<DashboardMensalidadesAgrupamento[]>(`/dashboard/mensalidades/agrupamentos${qs}`)
  },
  getDashboardMensalidadesInsights: (params?: DashboardMensalidadesFiltros) => {
    const qs = params ? '?' + new URLSearchParams(params as Record<string, string>).toString() : ''
    return fetchApi<string[]>(`/dashboard/mensalidades/insights${qs}`)
  },
  getDashboardMensalidadesOpcoes: () => fetchApi<DashboardMensalidadesOpcoesFiltros>('/dashboard/mensalidades/opcoes'),

  // ─── Clientes ──────────────────────────────────────────────
  getClientes: (params?: { status?: string; segmento?: string; curvaABC?: string; search?: string; contadorId?: string; page?: string; limit?: string }) => {
    const qs = params ? '?' + new URLSearchParams(params as Record<string, string>).toString() : ''
    return fetchApi<Cliente[]>(`/clientes${qs}`)
  },
  getClientesPaged: (params: {
    page: number
    limit: number
    search?: string
    ativo?: string
    bloqueado?: string
    curvaABC?: string
    codCla?: string
    contadorId?: string
    semMaquininha?: boolean
    somenteBeta?: boolean
  }, options?: RequestInit) => {
    const qs = '?' + new URLSearchParams({
      page: String(params.page),
      limit: String(params.limit),
      ...(params.search ? { search: params.search } : {}),
      ...(params.ativo !== undefined ? { ativo: params.ativo } : {}),
      ...(params.bloqueado !== undefined ? { bloqueado: params.bloqueado } : {}),
      ...(params.curvaABC ? { curvaABC: params.curvaABC } : {}),
      ...(params.codCla ? { codCla: params.codCla } : {}),
      ...(params.contadorId ? { contadorId: params.contadorId } : {}),
      ...(params.semMaquininha ? { semMaquininha: 'true' } : {}),
      ...(params.somenteBeta ? { somenteBeta: 'true' } : {}),
    }).toString()
    return fetchApi<PaginatedResponse<Cliente>>(`/clientes${qs}`, options)
  },
  getSegmentos: () => fetchApi<Array<{ id: number; descricao: string }>>('/segmentos'),
  getClassificacoes: (options?: RequestInit) => fetchApi<Array<{ id: number; nome: string | null }>>('/classificacoes', options),
  getClienteById: (id: number, options?: RequestInit) => fetchApi<Cliente>(`/clientes/${id}`, options),
  createCliente: (data: Partial<Cliente>) => fetchApi<Cliente>('/clientes', { method: 'POST', body: JSON.stringify(data) }),
  updateCliente: (id: number, data: Partial<Cliente>) => fetchApi<Cliente>(`/clientes/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  updateClienteProntuario: (id: number, data: { observacoes: string; baseObservacoes?: string }) =>
    fetchApi<Cliente>(`/clientes/${id}/prontuario`, { method: 'PUT', body: JSON.stringify(data) }),
  getMonitorClientes: () => fetchApi('/clientes/monitor/resumo'),
  toggleClienteBeta: (id: number) => fetchApi<Cliente>(`/clientes/${id}/beta`, { method: 'PATCH' }),

  // ─── Atendimentos ──────────────────────────────────────────
  getAtendimentos: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : ''
    return fetchApi<Atendimento[]>(`/atendimentos${qs}`)
  },
  getAtendimentoById: (id: number) => fetchApi<Atendimento>(`/atendimentos/${id}`),
  createAtendimento: (data: Partial<Atendimento>) =>
    fetchApi<Atendimento>('/atendimentos', { method: 'POST', body: JSON.stringify(data) }),
  updateAtendimento: (id: number, data: Partial<Atendimento>) =>
    fetchApi<Atendimento>(`/atendimentos/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  updateStatusAtendimento: (id: number, status: number, extra?: { solucao?: string; dataFechamento?: string }) =>
    fetchApi<Atendimento>(`/atendimentos/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, ...extra }) }),

  // ─── Agenda ────────────────────────────────────────────────
  getAgenda: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : ''
    return fetchApi<AgendaItem[]>(`/agenda${qs}`)
  },
  createAgendaItem: (data: Partial<AgendaItem>) =>
    fetchApi<AgendaItem>('/agenda', { method: 'POST', body: JSON.stringify(data) }),
  notifyAgendaItem: (id: number) =>
    fetchApi<{ ok: boolean }>(`/agenda/${id}/notificar`, { method: 'POST' }),
  updateAgendaStatus: (id: number, status: number) =>
    fetchApi<AgendaItem>(`/agenda/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  updateAgendaNota: (id: number, nota: string) =>
    fetchApi<AgendaItem>(`/agenda/${id}/nota`, { method: 'PATCH', body: JSON.stringify({ nota }) }),
  updateAgendaItem: (id: number, data: Partial<AgendaItem>) =>
    fetchApi<AgendaItem>(`/agenda/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteAgendaItem: (id: number) => fetchApi(`/agenda/${id}`, { method: 'DELETE' }),

  // ─── Anexos (Agenda / Agendamentos Programados) ─────────────
  listAnexos: (params: { tabela: 'agenda' | 'agendamento_programado' | 'cliente_prontuario' | 'banco_de_horas' | 'atendimentos'; registroId: number }) => {
    const qs = '?' + new URLSearchParams({ tabela: params.tabela, registroId: String(params.registroId) }).toString()
    return fetchApi<ClienteAnexo[]>(`/anexos${qs}`)
  },
  uploadAnexos: async (params: { tabela: 'agenda' | 'agendamento_programado' | 'cliente_prontuario' | 'banco_de_horas' | 'atendimentos'; registroId: number; files: File[]; onProgress?: (percent: number) => void }) => {
    const qs = '?' + new URLSearchParams({ tabela: params.tabela, registroId: String(params.registroId) }).toString()
    const fd = new FormData()
    for (const file of params.files) fd.append('files', file)

    const token = getToken()

    return await new Promise<ClienteAnexo[]>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', `${BASE_URL}/anexos${qs}`)
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)

      xhr.upload.onprogress = (evt) => {
        if (!evt.lengthComputable) return
        const percent = Math.max(0, Math.min(100, Math.round((evt.loaded / evt.total) * 100)))
        params.onProgress?.(percent)
      }

      xhr.onload = () => {
        try {
          if (xhr.status < 200 || xhr.status >= 300) {
            const parsed = JSON.parse(xhr.responseText || '{}')
            reject(new Error(parsed?.error || `HTTP ${xhr.status}`))
            return
          }
          const parsed = JSON.parse(xhr.responseText || '[]')
          resolve(parsed)
        } catch {
          reject(new Error('Resposta inválida do servidor.'))
        }
      }

      xhr.onerror = () => reject(new Error('Falha de rede ao enviar anexos.'))
      xhr.send(fd)
    })
  },
  deleteAnexo: (id: number) => fetchApi(`/anexos/${id}`, { method: 'DELETE' }),
  getAnexoBlob: async (id: number, opts?: { download?: boolean }) => {
    const token = getToken()
    const headers: Record<string, string> = {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }
    const download = opts?.download !== false
    const res = await fetch(`${BASE_URL}/anexos/${id}/download?download=${download ? '1' : '0'}`, { headers })
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Erro desconhecido' }))
      throw new Error(err.error || `HTTP ${res.status}`)
    }
    return res.blob()
  },

  // ─── Auditoria ─────────────────────────────────────────────
  getAuditoria: (tabela: string, registroId: number) =>
    fetchApi<any[]>(`/auditoria?tabela=${tabela}&registroId=${registroId}`),

  // ─── Maquininhas de cartão ──────────────────────────────────
  getOperadoras: () => fetchApi<Operadora[]>('/maquininhas/operadoras'),
  getMaquininhasCliente: (clienteId: number) =>
    fetchApi<ClienteMaquininha[]>(`/maquininhas?clienteId=${clienteId}`),
  createMaquininha: (data: { clienteId: number; operadoraId: number; tipo: TipoMaquininha; quantidade: number; statusIntegracao: StatusMaquininha; observacao?: string }) =>
    fetchApi<{ ok: boolean; id: number }>('/maquininhas', { method: 'POST', body: JSON.stringify(data) }),
  updateMaquininha: (id: number, data: Partial<{ operadoraId: number; tipo: TipoMaquininha; quantidade: number; statusIntegracao: StatusMaquininha; observacao: string }>) =>
    fetchApi<{ ok: boolean }>(`/maquininhas/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteMaquininha: (id: number) => fetchApi<{ ok: boolean }>(`/maquininhas/${id}`, { method: 'DELETE' }),
  // ─── Monitor de backup ─────────────────────────────────────
  getMonitorBackup: (params?: { diasVenda?: number; diasBackup?: number; situacao?: string; search?: string }) => {
    const qs = new URLSearchParams()
    if (params?.diasVenda) qs.set('diasVenda', String(params.diasVenda))
    if (params?.diasBackup) qs.set('diasBackup', String(params.diasBackup))
    if (params?.situacao) qs.set('situacao', params.situacao)
    if (params?.search) qs.set('search', params.search)
    const s = qs.toString()
    return fetchApi<MonitorBackup>(`/monitor-backup${s ? `?${s}` : ''}`)
  },

  getMaquininhasRelatorio: (params?: { operadoraId?: number; tipo?: TipoMaquininha; statusIntegracao?: StatusMaquininha }) => {
    const qs = new URLSearchParams()
    if (params?.operadoraId) qs.set('operadoraId', String(params.operadoraId))
    if (params?.tipo) qs.set('tipo', params.tipo)
    if (params?.statusIntegracao) qs.set('statusIntegracao', params.statusIntegracao)
    const s = qs.toString()
    return fetchApi<MaquininhasRelatorio>(`/maquininhas/relatorio${s ? `?${s}` : ''}`)
  },
  getClientesSemMaquininha: (params?: { search?: string; page?: number; pageSize?: number }) => {
    const qs = new URLSearchParams()
    if (params?.search) qs.set('search', params.search)
    if (params?.page) qs.set('page', String(params.page))
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize))
    const s = qs.toString()
    return fetchApi<ClientesSemMaquininhaResposta>(`/maquininhas/sem-cadastro${s ? `?${s}` : ''}`)
  },

  // ─── Banco de Horas ──────────────────────────────────────────
  getBancoHoras: () => fetchApi<LancamentoBancoHoras[]>('/banco-horas'),
  createLancamentoBancoHoras: (data: {
    funcionarioId: number; tipo: TipoMovimentoBancoHoras; horas: number
    dataInicio: string; dataFim: string; observacao: string
  }) => fetchApi<{ ok: boolean; id: number }>('/banco-horas', { method: 'POST', body: JSON.stringify(data) }),

  // ─── Lembretes fixos recorrentes ────────────────────────────
  getLembretesFixos: () => fetchApi<LembretesFixosResposta>('/lembretes-fixos'),
  createLembreteFixo: (data: {
    usuarioId: number; titulo: string; mensagem: string; tipoRecorrencia: TipoRecorrenciaLembrete
    intervaloDias?: number; diaMes?: number; diaSemana?: number; hora: string; somenteUsuarioVisualizar?: boolean
  }) => fetchApi<{ ok: boolean; id: number }>('/lembretes-fixos', { method: 'POST', body: JSON.stringify(data) }),
  updateLembreteFixo: (id: number, data: Partial<{
    usuarioId: number; titulo: string; mensagem: string; tipoRecorrencia: TipoRecorrenciaLembrete
    intervaloDias: number; diaMes: number; diaSemana: number; hora: string; somenteUsuarioVisualizar: boolean; ativo: boolean
  }>) => fetchApi<{ ok: boolean }>(`/lembretes-fixos/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteLembreteFixo: (id: number) => fetchApi<{ ok: boolean }>(`/lembretes-fixos/${id}`, { method: 'DELETE' }),
  deleteLinhasLembreteLegado: (ids: number[]) =>
    fetchApi<{ ok: boolean; removidos: number }>('/lembretes-fixos/linhas', { method: 'DELETE', body: JSON.stringify({ ids }) }),

  // ─── Disponibilidade de Técnicos ───────────────────────────────
  getDisponibilidades: () => fetchApi<any[]>('/agenda/disponibilidade'),
  saveDisponibilidade: (data: {
    tecnicoId: number
    diasSemana: string
    horaInicio: string
    horaFim: string
    intervaloMin: number
    dataInicio?: string | null
    dataFim?: string | null
    intervaloIni?: string | null
    intervaloFim?: string | null
    diasConfiguracao?: Array<{
      diaSemana: number
      horaInicio: string
      horaFim: string
      intervaloMin: number
      intervaloIni?: string | null
      intervaloFim?: string | null
    }>
  }) =>
    fetchApi('/agenda/disponibilidade', { method: 'POST', body: JSON.stringify(data) }),
  getExcecoesDisponibilidade: (inicio?: string, fim?: string) => {
    const qs = new URLSearchParams()
    if (inicio) qs.set('inicio', inicio)
    if (fim) qs.set('fim', fim)
    const q = qs.toString()
    return fetchApi<ExcecaoDisponibilidade[]>(`/agenda/disponibilidade/excecoes${q ? `?${q}` : ''}`)
  },
  salvarExcecaoDisponibilidade: (dados: {
    tecnicoId: number; data: string; disponivel?: boolean
    horaInicio?: string | null; horaFim?: string | null
    intervaloMin?: number | null; intervaloIni?: string | null; intervaloFim?: string | null
    motivo?: string | null
  }) => fetchApi<{ ok: boolean }>('/agenda/disponibilidade/excecoes', {
    method: 'POST', body: JSON.stringify(dados),
  }),
  removerExcecaoDisponibilidade: (id: number) =>
    fetchApi<{ ok: boolean }>(`/agenda/disponibilidade/excecoes/${id}`, { method: 'DELETE' }),
  deleteDisponibilidade: (tecnicoId: number) => fetchApi(`/agenda/disponibilidade/${tecnicoId}`, { method: 'DELETE' }),
  getSlots: (params: Record<string, string>) =>
    fetchApi<any[]>(`/agenda/slots?${new URLSearchParams(params).toString()}`),
  getAgendamentosProg: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : ''
    return fetchApi<any[]>(`/agenda/agendamentos-prog${qs}`)
  },
  validarDuracaoAgendamentoProg: (data: { tecnicoId: number; data: string; horaInicio: string; duracao: number; agendamentoIdIgnorar?: number | null }) =>
    fetchApi<{ ok: boolean }>('/agenda/agendamentos-prog/validar-duracao', { method: 'POST', body: JSON.stringify(data) }),
  createAgendamentoProg: (data: { tecnicoId: number; clienteId?: number; procedimentoId: number; data: string; horaInicio: string; duracao?: number; descricao?: string; temAnexos?: boolean; tipo?: string }) =>
    fetchApi('/agenda/agendamentos-prog', { method: 'POST', body: JSON.stringify(data) }),
  notifyAgendamentoProg: (id: number) =>
    fetchApi<{ ok: boolean }>(`/agenda/agendamentos-prog/${id}/notificar`, { method: 'POST' }),
  cancelAgendamentoProg: (id: number) => fetchApi(`/agenda/agendamentos-prog/${id}`, { method: 'DELETE' }),
  updateAgendamentoProg: (id: number, data: { tecnicoId?: number; clienteId?: number | null; procedimentoId?: number | null; data?: string; horaInicio?: string; duracao?: number; descricao?: string | null; tipo?: string | null }) =>
    fetchApi(`/agenda/agendamentos-prog/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  updateAgendamentoProgStatus: (id: number, status: number) =>
    fetchApi(`/agenda/agendamentos-prog/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  updateAgendamentoProgNota: (id: number, nota: string) =>
    fetchApi(`/agenda/agendamentos-prog/${id}/nota`, { method: 'PATCH', body: JSON.stringify({ nota }) }),

  // ─── Bloqueios ─────────────────────────────────────────────
  getBloqueios: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : ''
    return fetchApi<any[]>(`/agenda/bloqueios${qs}`)
  },
  createBloqueio: (data: { tecnicoId?: number | null; dataIni: string; horaIni: string; dataFim: string; horaFim: string; motivo?: string }) =>
    fetchApi('/agenda/bloqueios', { method: 'POST', body: JSON.stringify(data) }),
  deleteBloqueio: (id: number) => fetchApi(`/agenda/bloqueios/${id}`, { method: 'DELETE' }),

  // ─── Planos ────────────────────────────────────────────────
  getPlanos: (filtros?: { sistemaId?: string; tipo?: string; todos?: boolean }) => {
    const q = new URLSearchParams()
    if (filtros?.sistemaId) q.set('sistemaId', filtros.sistemaId)
    if (filtros?.tipo) q.set('tipo', filtros.tipo)
    if (filtros?.todos) q.set('todos', 'true')
    const qs = q.toString()
    return fetchApi<PlanoCatalogo[]>(`/planos${qs ? `?${qs}` : ''}`)
  },
  getPendentesPorTecnico: (tecnicoId?: number) =>
    fetchApi<PendentesPorTecnico>(
      `/solicitacoes/pendentes-por-tecnico${tecnicoId ? `?tecnicoId=${tecnicoId}` : ''}`),

  // ─── SmartPOS homologados ──────────────────────────────────
  getSmartPos: (filtros?: { busca?: string; adquirente?: string; todos?: boolean }) => {
    const q = new URLSearchParams()
    if (filtros?.busca) q.set('busca', filtros.busca)
    if (filtros?.adquirente) q.set('adquirente', filtros.adquirente)
    if (filtros?.todos) q.set('todos', 'true')
    const qs = q.toString()
    return fetchApi<{ grupos: GrupoSmartPos[]; total: number }>(`/smartpos${qs ? `?${qs}` : ''}`)
  },
  salvarSmartPos: (id: number | null, dados: Record<string, unknown>) =>
    id
      ? fetchApi<TerminalSmartPos>(`/smartpos/${id}`, { method: 'PUT', body: JSON.stringify(dados) })
      : fetchApi<TerminalSmartPos>('/smartpos', { method: 'POST', body: JSON.stringify(dados) }),
  excluirSmartPos: (id: number) =>
    fetchApi<{ ok: boolean }>(`/smartpos/${id}`, { method: 'DELETE' }),
  enviarFotoSmartPos: async (id: number, arquivo: File) => {
    const fd = new FormData()
    fd.append('foto', arquivo)
    const token = getToken()
    const res = await fetch(`${BASE_URL}/smartpos/${id}/imagem`, {
      method: 'POST', body: fd, headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    const corpo = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(corpo?.error || `HTTP ${res.status}`)
    return corpo as { ok: boolean }
  },
  getFotoSmartPosBlob: async (id: number) => {
    const token = getToken()
    const res = await fetch(`${BASE_URL}/smartpos/${id}/imagem`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return res.blob()
  },

  getSistemasPlanos: () =>
    fetchApi<{ sistemas: SistemaPlanos[]; semSistema: number }>('/planos/sistemas'),
  salvarPlano: (id: number | null, dados: Record<string, unknown>) =>
    id
      ? fetchApi<PlanoCatalogo>(`/planos/${id}`, { method: 'PUT', body: JSON.stringify(dados) })
      : fetchApi<PlanoCatalogo>('/planos', { method: 'POST', body: JSON.stringify(dados) }),
  // A imagem é multipart e a leitura é autenticada, então vai por fetch direto.
  enviarImagemPlano: async (id: number, arquivo: File) => {
    const fd = new FormData()
    fd.append('imagem', arquivo)
    const token = getToken()
    const res = await fetch(`${BASE_URL}/planos/${id}/imagem`, {
      method: 'POST', body: fd, headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    const corpo = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(corpo?.error || `HTTP ${res.status}`)
    return corpo as { ok: boolean }
  },
  removerImagemPlano: (id: number) =>
    fetchApi<{ ok: boolean }>(`/planos/${id}/imagem`, { method: 'DELETE' }),
  getImagemPlanoBlob: async (id: number) => {
    const token = getToken()
    const res = await fetch(`${BASE_URL}/planos/${id}/imagem`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return res.blob()
  },
  getAssinaturas: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : ''
    return fetchApi<Assinatura[]>(`/planos/assinaturas${qs}`)
  },
  updateAssinatura: (id: number, data: Partial<Assinatura>) =>
    fetchApi<Assinatura>(`/planos/assinaturas/${id}`, { method: 'PUT', body: JSON.stringify(data) }),

  // ─── Pipeline / Implantação ────────────────────────────────
  getPipeline: () => fetchApi<PipelineItem[]>('/pipeline'),
  updatePipelineEtapa: (id: number, etapa: number, observacoes?: string) =>
    fetchApi<PipelineItem>(`/pipeline/${id}/etapa`, { method: 'PATCH', body: JSON.stringify({ etapa, observacoes }) }),
  getImplantacaoPainel: (params?: { search?: string; status?: string; dataCadastroInicial?: string; dataCadastroFinal?: string; page?: number; pageSize?: number }) => {
    const searchParams = new URLSearchParams()
    if (params?.search) searchParams.set('search', params.search)
    if (params?.status) searchParams.set('status', params.status)
    if (params?.dataCadastroInicial) searchParams.set('dataCadastroInicial', params.dataCadastroInicial)
    if (params?.dataCadastroFinal) searchParams.set('dataCadastroFinal', params.dataCadastroFinal)
    if (params?.page) searchParams.set('page', String(params.page))
    if (params?.pageSize) searchParams.set('pageSize', String(params.pageSize))
    const qs = searchParams.toString() ? `?${searchParams.toString()}` : ''
    return fetchApi<ImplantacaoPainel>(`/pipeline/implantacao/painel${qs}`)
  },
  getImplantacaoChecklist: (clienteId: number, status?: number, processoId?: number) => {
    const params = new URLSearchParams()
    if (status) params.set('status', String(status))
    if (processoId) params.set('processoId', String(processoId))
    const qs = params.toString()
    return fetchApi<ImplantacaoChecklistDetalhe>(`/pipeline/implantacao/${clienteId}/checklist${qs ? `?${qs}` : ''}`)
  },
  getImplantacaoConfiguracao: (clienteId: number, processoId?: number) =>
    fetchApi<ImplantacaoConfiguracaoCliente>(`/pipeline/implantacao/${clienteId}/configuracao${processoId ? `?processoId=${processoId}` : ''}`),
  updateImplantacaoConfiguracao: (
    clienteId: number,
    data: { statusInstal?: number; responsavelId?: number | null; checklistIds?: number[]; observacao?: string; processoId?: number; servicoId?: number | null; dataLimite?: string | null }
  ) => fetchApi<{ ok: boolean }>(`/pipeline/implantacao/${clienteId}/configuracao`, { method: 'PUT', body: JSON.stringify(data) }),
  getImplantacaoResponsaveis: () => fetchApi<Array<{ id: number; nome: string }>>('/pipeline/implantacao/responsaveis'),
  desativarProcessoImplantacao: (clienteId: number, processoId: number) =>
    fetchApi<{ ok: boolean }>(`/pipeline/implantacao/${clienteId}/processos/${processoId}/desativar`, { method: 'PATCH' }),
  updateImplantacaoStatus: (clienteId: number, status: number, observacao?: string, processoId?: number) =>
    fetchApi<{ ok: boolean }>(`/pipeline/implantacao/${clienteId}/status`, { method: 'PATCH', body: JSON.stringify({ status, observacao, processoId }) }),
  updateImplantacaoResponsavel: (clienteId: number, responsavelId: number | null, observacao?: string, processoId?: number) =>
    fetchApi<{ ok: boolean }>(`/pipeline/implantacao/${clienteId}/responsavel`, { method: 'PATCH', body: JSON.stringify({ responsavelId, observacao, processoId }) }),
  marcarItemChecklistImplantacao: (clienteId: number, data: { checklistId: number; itemIndex: number; marcado: boolean; observacao?: string; processoId?: number }) =>
    fetchApi<{ ok: boolean }>(`/pipeline/implantacao/${clienteId}/checklist`, { method: 'PATCH', body: JSON.stringify(data) }),
  transicaoImplantacao: (clienteId: number, data: {
    statusDestino: number
    observacao?: string
    checklist?: Array<{ checklistId: number; itemIndex: number; marcado: boolean; observacao?: string }>
    processoId?: number
    responsavelId?: number | null
  }) => fetchApi<{ ok: boolean }>(`/pipeline/implantacao/${clienteId}/transicao`, { method: 'PATCH', body: JSON.stringify(data) }),
  addImplantacaoObservacao: (clienteId: number, observacao: string, processoId?: number) =>
    fetchApi<{ ok: boolean }>(`/pipeline/implantacao/${clienteId}/observacao`, { method: 'POST', body: JSON.stringify({ observacao, processoId }) }),
  criarProcessoImplantacao: (data: { clienteId: number; tipo: 'novo_cliente' | 'novo_servico'; titulo: string; servicoId?: number | null; statusInstal?: number; responsavelId?: number | null; observacao?: string; checklistIds?: number[]; criadoPorId?: number | null }) =>
    fetchApi<{ ok: boolean; processoId: number }>('/pipeline/implantacao/processos', { method: 'POST', body: JSON.stringify(data) }),
  getImplantacaoConcluidos: (params?: { search?: string; situacao?: string; responsavelId?: number; dataInicial?: string; dataFinal?: string; page?: number; pageSize?: number }) => {
    const searchParams = new URLSearchParams()
    if (params?.search) searchParams.set('search', params.search)
    if (params?.situacao && params.situacao !== 'all') searchParams.set('situacao', params.situacao)
    if (params?.responsavelId) searchParams.set('responsavelId', String(params.responsavelId))
    if (params?.dataInicial) searchParams.set('dataInicial', params.dataInicial)
    if (params?.dataFinal) searchParams.set('dataFinal', params.dataFinal)
    if (params?.page) searchParams.set('page', String(params.page))
    if (params?.pageSize) searchParams.set('pageSize', String(params.pageSize))
    const qs = searchParams.toString() ? `?${searchParams.toString()}` : ''
    return fetchApi<ImplantacaoConcluidosResposta>(`/pipeline/implantacao/concluidos${qs}`)
  },
  reabrirProcessoImplantacao: (clienteId: number, processoId: number, data: { statusDestino: number; motivo: string }) =>
    fetchApi<{ ok: boolean }>(`/pipeline/implantacao/${clienteId}/processos/${processoId}/reabrir`, { method: 'PATCH', body: JSON.stringify(data) }),

  // ─── CRM ───────────────────────────────────────────────────
  getPainelCrm: (f?: FiltrosFunil) => fetchApi<PainelCrm>(`/crm/painel${queryFunil(f)}`),
  getNegocios: (f?: FiltrosFunil) => fetchApi<ListaNegociosFunil>(`/crm/negocios${queryFunil(f)}`),
  createNegocio: (data: Partial<Negocio>) =>
    fetchApi<Negocio>('/crm/negocios', { method: 'POST', body: JSON.stringify(data) }),
  updateNegocioStatus: (id: number, status: string, dataFechamento?: string) =>
    fetchApi<Negocio>(`/crm/negocios/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, dataFechamento }) }),
  getLeads: () => fetchApi<Lead[]>('/crm/leads'),
  createLead: (data: Partial<Lead>) =>
    fetchApi<Lead>('/crm/leads', { method: 'POST', body: JSON.stringify(data) }),

  // ─── Financeiro ────────────────────────────────────────────
  getAnaliseFinanceira: () => fetchApi<AnaliseFinanceira[]>('/financeiro/analise'),
  getComissoes: () => fetchApi<Comissao[]>('/financeiro/comissoes'),

  // ── Lancamentos de comissao (mesmas tabelas da tela Delphi UComissoes) ──
  getLancamentosComissao: (p: { inicio: string; fim: string; colaboradorId?: number }) => {
    const qs = new URLSearchParams({ inicio: p.inicio, fim: p.fim })
    if (p.colaboradorId) qs.set('colaboradorId', String(p.colaboradorId))
    return fetchApi<ListaLancamentosComissao>(`/comissoes/lancamentos?${qs}`)
  },
  getPendentesComissao: (p: { inicio: string; fim: string }) =>
    fetchApi<ListaPendentesComissao>(`/comissoes/pendentes?inicio=${p.inicio}&fim=${p.fim}`),
  getRankingComissao: (p: { inicio: string; fim: string }) =>
    fetchApi<{ inicio: string; fim: string; itens: RankingComissao[] }>(`/comissoes/ranking?inicio=${p.inicio}&fim=${p.fim}`),
  getRateiosVenda: (busca?: string) =>
    fetchApi<RateioVenda[]>(`/comissoes/rateios${busca ? `?busca=${encodeURIComponent(busca)}` : ''}`),
  salvarRateioVenda: (idProcesso: number, participantes: Array<{ usuarioId: number; percentual: number }>) =>
    fetchApi<{ ok: boolean }>(`/comissoes/rateios/${idProcesso}`, {
      method: 'POST', body: JSON.stringify({ participantes }),
    }),
  getComissoesAvulsas: (competencia?: string) =>
    fetchApi<ComissaoAvulsa[]>(`/comissoes/avulsas${competencia ? `?competencia=${competencia}` : ''}`),
  criarComissaoAvulsa: (dados: {
    usuarioId: number; competencia: string; data?: string; tipo: TipoAvulsa
    descricao: string; observacao?: string; valor: number
  }) =>
    fetchApi<{ ok: boolean }>('/comissoes/avulsas', { method: 'POST', body: JSON.stringify(dados) }),
  atualizarComissaoAvulsa: (id: number, dados: {
    usuarioId: number; competencia: string; data?: string; tipo: TipoAvulsa
    descricao: string; observacao?: string; valor: number
  }) =>
    fetchApi<{ ok: boolean }>(`/comissoes/avulsas/${id}`, {
      method: 'PUT', body: JSON.stringify(dados),
    }),
  excluirComissaoAvulsa: (id: number) =>
    fetchApi<{ ok: boolean }>(`/comissoes/avulsas/${id}`, { method: 'DELETE' }),
  excluirLancamentoDaMeta: (dados: { chave: string; descricao?: string; motivo?: string }) =>
    fetchApi<{ ok: boolean }>('/metas/excluidos', {
      method: 'POST', body: JSON.stringify(dados),
    }),
  restaurarLancamentoNaMeta: (chave: string) =>
    fetchApi<{ ok: boolean }>(`/metas/excluidos/${encodeURIComponent(chave)}`,
      { method: 'DELETE' }),
  getChavesApi: () => fetchApi<ChaveApi[]>('/integracao/chaves'),
  criarChaveApi: (nome: string, escopo: ChaveApi['escopo'] = 'agenda', usuarioId?: number | null, podeLancar = false) =>
    fetchApi<{ id: number; token: string }>('/integracao/chaves', {
      method: 'POST', body: JSON.stringify({ nome, escopo, usuarioId, podeLancar }),
    }),
  revogarChaveApi: (id: number) =>
    fetchApi<{ ok: boolean }>(`/integracao/chaves/${id}`, { method: 'DELETE' }),
  getRegrasCanal: () => fetchApi<RegraCanalComissao[]>('/comissoes/canais'),
  getOpcoesCanais: () =>
    fetchApi<Array<{ canal: string; negocios: number; faturamento: number }>>('/comissoes/canais/opcoes'),
  getApuracaoCanais: (p: { inicio: string; fim: string }) =>
    fetchApi<{ inicio: string; fim: string; itens: RegraCanalComissao[] }>(
      `/comissoes/canais/apuracao?inicio=${p.inicio}&fim=${p.fim}`),
  salvarRegraCanal: (dados: { usuarioId: number; canal: string; blocoValor: number; valorPorBloco: number; ativo?: boolean }) =>
    fetchApi<{ ok: boolean }>('/comissoes/canais', { method: 'POST', body: JSON.stringify(dados) }),
  excluirRegraCanal: (id: number) =>
    fetchApi<{ ok: boolean }>(`/comissoes/canais/${id}`, { method: 'DELETE' }),
  getRegrasUpgrade: () =>
    fetchApi<{
      regras: RegraUpgrade[]; premioCampeao: number
      premioAtendente: number; minimoAtendimentos: number
    }>('/comissoes/upgrade-regras'),
  getRankingAtendimentos: (p: { inicio: string; fim: string }) =>
    fetchApi<{
      inicio: string; fim: string; minimo: number; premio: number; elegiveis: number
      itens: RankingAtendimento[]
    }>(`/comissoes/atendimentos-ranking?inicio=${p.inicio}&fim=${p.fim}`),
  salvarRegrasUpgrade: (
    regras: Array<{ termo: string | null; percentual: number; ordem?: number; ativo?: boolean }>,
    extras?: { premioCampeao?: number; premioAtendente?: number; minimoAtendimentos?: number },
  ) => fetchApi<{ ok: boolean }>('/comissoes/upgrade-regras', {
    method: 'PUT', body: JSON.stringify({ regras, ...extras }),
  }),
  getComissaoCertificados: (p: { inicio: string; fim: string }) =>
    fetchApi<{
      inicio: string; fim: string; total: number; valorComissao: number; valorEmitido: number
      itens: AgenteCertificado[]
    }>(`/comissoes/certificados?inicio=${p.inicio}&fim=${p.fim}`),
  getRankingTreinamentos: (p: { inicio: string; fim: string }) =>
    fetchApi<{ inicio: string; fim: string; itens: RankingTreinamento[] }>(`/comissoes/treinamentos?inicio=${p.inicio}&fim=${p.fim}`),
  // ── Comissões de certificado digital (aba do sistema legado) ──
  getIndicacoesCertificado: (p: {
    inicio: string; fim: string; contadorId?: number; certificadoraId?: number
    usuarioId?: number; busca?: string; comComissao?: boolean
  }) => {
    const qs = new URLSearchParams({ inicio: p.inicio, fim: p.fim })
    if (p.contadorId) qs.set('contadorId', String(p.contadorId))
    if (p.certificadoraId) qs.set('certificadoraId', String(p.certificadoraId))
    if (p.usuarioId) qs.set('usuarioId', String(p.usuarioId))
    if (p.busca) qs.set('busca', p.busca)
    if (p.comComissao !== undefined) qs.set('comComissao', String(p.comComissao))
    return fetchApi<ListaIndicacoesCertificado>(`/certificados/comissoes/indicacoes?${qs}`)
  },
  getContadoresComissaoCertificado: (p: { inicio: string; fim: string }) =>
    fetchApi<{
      inicio: string; fim: string; total: number; valorOperacao: number; valorComissao: number
      itens: ContadorComissaoCertificado[]
    }>(`/certificados/comissoes/por-contador?inicio=${p.inicio}&fim=${p.fim}`),
  getAgentesCertificado: (p: { inicio: string; fim: string }) =>
    fetchApi<{ inicio: string; fim: string; total: number; valorComissao: number; itens: AgenteCertificado[] }>(
      `/certificados/comissoes/agente?inicio=${p.inicio}&fim=${p.fim}`),
  getCertificadoras: () =>
    fetchApi<Array<{ id: number; nome: string }>>('/certificados/comissoes/certificadoras'),
  getContadoresSelecao: (busca?: string) =>
    fetchApi<Array<{ id: number; nome: string; responsavel: string | null; cidade: string | null; chavePix: string | null }>>(
      `/certificados/comissoes/contadores${busca ? `?busca=${encodeURIComponent(busca)}` : ''}`),
  getContadorDoClienteCertificado: (clienteId: number) =>
    fetchApi<{ contadorId: number | null }>(`/certificados/comissoes/clientes/${clienteId}/contador`),
  criarClienteSemCadastroCertificado: (dados: {
    fj: 'F' | 'J'; documento: string; nome: string; celular?: string; email?: string; observacao?: string
  }) =>
    fetchApi<{ id: number; nome: string; nomeRazao: string; cnpj: string }>('/certificados/comissoes/clientes-sem-cadastro', {
      method: 'POST', body: JSON.stringify(dados),
    }),
  criarIndicacaoCertificado: (dados: {
    clienteId: number; dataIndicacao: string; valor: number; percentual?: number; comissao?: number
    contadorId?: number; certificadoraId?: number; tipo?: number; tipoCliente?: string
    validadeCertificado?: string
  }) => fetchApi<{ id: number; comissao: number }>('/certificados/comissoes/indicacoes', {
    method: 'POST', body: JSON.stringify(dados),
  }),
  atualizarIndicacaoCertificado: (id: number, dados: Record<string, any>) =>
    fetchApi<{ ok: boolean; comissao: number }>(`/certificados/comissoes/indicacoes/${id}`, {
      method: 'PUT', body: JSON.stringify(dados),
    }),
  excluirIndicacaoCertificado: (id: number) =>
    fetchApi<{ ok: boolean }>(`/certificados/comissoes/indicacoes/${id}`, { method: 'DELETE' }),

  // ── Cancelamentos de integração ──
  getCancelamentos: (p: { situacao?: string; busca?: string; inicio?: string; fim?: string } = {}) => {
    const qs = new URLSearchParams()
    if (p.situacao) qs.set('situacao', p.situacao)
    if (p.busca) qs.set('busca', p.busca)
    if (p.inicio) qs.set('inicio', p.inicio)
    if (p.fim) qs.set('fim', p.fim)
    const q = qs.toString()
    return fetchApi<ListaCancelamentos>(`/cancelamentos${q ? `?${q}` : ''}`)
  },
  getOperadorasCancelamento: () => fetchApi<string[]>('/cancelamentos/operadoras'),
  criarCancelamento: (dados: { clienteId: number; dataSolicitacao: string; operadora?: string; observacao?: string }) =>
    fetchApi<{ id: number }>('/cancelamentos', { method: 'POST', body: JSON.stringify(dados) }),
  atualizarCancelamento: (id: number, dados: { dataSolicitacao?: string; operadora?: string | null; observacao?: string | null }) =>
    fetchApi<Cancelamento>(`/cancelamentos/${id}`, { method: 'PUT', body: JSON.stringify(dados) }),
  marcarEnvioOperadora: (id: number, enviado: boolean) =>
    fetchApi<Cancelamento>(`/cancelamentos/${id}/operadora`, { method: 'PATCH', body: JSON.stringify({ enviado }) }),
  marcarCancelamentoFinanceiro: (id: number, cancelado: boolean) =>
    fetchApi<Cancelamento>(`/cancelamentos/${id}/financeiro`, { method: 'PATCH', body: JSON.stringify({ cancelado }) }),
  excluirCancelamento: (id: number) =>
    fetchApi<{ ok: boolean }>(`/cancelamentos/${id}`, { method: 'DELETE' }),

  getColaboradoresComissao: () =>
    fetchApi<Array<{ id: number; nome: string }>>('/comissoes/colaboradores'),
  lancarComissao: (dados: { logId: number; colaboradorId: number; percentual?: number }) =>
    fetchApi<{ id: number; valor: number; percentual: number }>('/comissoes/lancamentos', { method: 'POST', body: JSON.stringify(dados) }),
  excluirLancamentoComissao: (id: number) =>
    fetchApi<{ ok: boolean }>(`/comissoes/lancamentos/${id}`, { method: 'DELETE' }),
  updateComissaoStatus: (id: number, status: string, dataPagamento?: string) =>
    fetchApi<Comissao>(`/financeiro/comissoes/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, dataPagamento }) }),
  getMRR: () => fetchApi('/financeiro/mrr'),
  getAnaliseFaturamento: (meses = 6) => fetchApi<AnaliseFaturamento>(`/faturamento/analise?meses=${meses}`),

  // ─── Desenvolvimento ───────────────────────────────────────
  getTarefas: () => fetchApi<Tarefa[]>('/tarefas'),
  createTarefa: (data: Partial<Tarefa>) =>
    fetchApi<Tarefa>('/tarefas', { method: 'POST', body: JSON.stringify(data) }),
  updateTarefaProgresso: (id: number, percentualConclusao: number, status?: string) =>
    fetchApi<Tarefa>(`/tarefas/${id}/progresso`, { method: 'PATCH', body: JSON.stringify({ percentualConclusao, status }) }),

  // ─── Vídeos ────────────────────────────────────────────────
  getVideos: (params?: { page?: string; limit?: string; categoriaId?: string; tipo?: string; search?: string }) => {
    const qs = params ? '?' + new URLSearchParams(params as Record<string, string>).toString() : ''
    return fetchApi(`/videos${qs}`)
  },
  createVideo: (data: Partial<Video>) =>
    fetchApi<Video>('/videos', { method: 'POST', body: JSON.stringify(data) }),
  visualizarVideo: (id: number) => fetchApi(`/videos/${id}/visualizar`, { method: 'POST' }),

  // ─── Metas / NPS ───────────────────────────────────────────
  getMetas: () => fetchApi<Meta[]>('/metas'),
  getNPS: () => fetchApi<AvaliacaoNPS[]>('/metas/nps'),
  getNPSKpi: () => fetchApi('/metas/nps/kpi'),
  getMetasComercial: (mes?: string) => fetchApi(`/metas/comercial${mes ? `?mes=${mes}` : ''}`),
  getTiposMeta: () => fetchApi<TipoMetaCadastro[]>('/metas/tipos'),
  createTipoMeta: (data: Partial<TipoMetaCadastro>) =>
    fetchApi<TipoMetaCadastro>('/metas/tipos', { method: 'POST', body: JSON.stringify(data) }),
  updateTipoMeta: (id: number, data: Partial<TipoMetaCadastro>) =>
    fetchApi(`/metas/tipos/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  getMetasCadastro: () => fetchApi<MetaCadastroItem[]>('/metas/cadastro'),
  createMetaCadastro: (data: {
    nome?: string
    descricao?: string
    tipoMetaId?: number | null
    setorResponsavel?: string
    valorMeta?: number
    competencia?: string
    dataInicio?: string
    dataFim?: string
    ativo?: boolean
    usuariosVisualizacao?: number[]
  }) =>
    fetchApi('/metas/cadastro', { method: 'POST', body: JSON.stringify(data) }),
  updateMetaCadastro: (id: number, data: {
    nome?: string
    descricao?: string
    tipoMetaId?: number | null
    setorResponsavel?: string
    valorMeta?: number
    competencia?: string
    dataInicio?: string
    dataFim?: string
    ativo?: boolean
    usuariosVisualizacao?: number[]
  }) =>
    fetchApi(`/metas/cadastro/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  createNPS: (data: Partial<AvaliacaoNPS>) =>
    fetchApi<AvaliacaoNPS>('/metas/nps', { method: 'POST', body: JSON.stringify(data) }),

  // ─── Monitor ───────────────────────────────────────────────
  getMonitor: () => fetchApi<MonitorAtendimento[]>('/monitor'),
  updateMonitorStatus: (id: number, status: string, atendente?: string) =>
    fetchApi<MonitorAtendimento>(`/monitor/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, atendente }) }),

  // ─── Campanhas (mensagens exibidas aos clientes no ERP) ────
  getCampanhas: () => fetchApi<Campanha[]>('/campanhas'),
  createCampanha: (data: CampanhaPayload) =>
    fetchApi<{ id: number }>('/campanhas', { method: 'POST', body: JSON.stringify(data) }),
  updateCampanha: (id: number, data: CampanhaPayload) =>
    fetchApi<{ ok: boolean }>(`/campanhas/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  toggleCampanha: (id: number) =>
    fetchApi<{ ok: boolean; ativa: boolean }>(`/campanhas/${id}/toggle`, { method: 'PATCH' }),
  deleteCampanha: (id: number) => fetchApi(`/campanhas/${id}`, { method: 'DELETE' }),
  uploadImagemCampanha: (file: File) => {
    const form = new FormData()
    form.append('file', file)
    return fetchApi<{ caminho: string }>('/campanhas/imagem', { method: 'POST', body: form }, 120000)
  },
  getImagemCampanhaBlob: async (caminho: string) => {
    const token = getToken()
    const res = await fetch(`${BASE_URL}/campanhas/imagem?caminho=${encodeURIComponent(caminho)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return res.blob()
  },
  getClientesCampanha: (id: number, params: { search?: string; page?: number; limit?: number } = {}) => {
    const qs = new URLSearchParams()
    if (params.search) qs.set('search', params.search)
    if (params.page) qs.set('page', String(params.page))
    if (params.limit) qs.set('limit', String(params.limit))
    const query = qs.toString()
    return fetchApi<{ total: number; page: number; limit: number; data: CampanhaCliente[] }>(`/campanhas/${id}/clientes${query ? `?${query}` : ''}`)
  },
  addClientesCampanha: (id: number, data: { clienteIds?: number[]; todosAtivos?: boolean; filtros?: FiltroClientesCampanha }) =>
    fetchApi<{ ok: boolean; adicionados: number }>(`/campanhas/${id}/clientes`, { method: 'POST', body: JSON.stringify(data) }),
  getOpcoesClientesCampanha: (estado?: string) =>
    fetchApi<{
      estados: string[]
      cidades: string[]
      planos: Array<{ id: number; descricao: string }>
      classificacoes: Array<{ id: number; nome: string }>
    }>(`/campanhas/opcoes-clientes${estado ? `?estado=${encodeURIComponent(estado)}` : ''}`),
  getClientesDisponiveisCampanha: (id: number, params: FiltroClientesCampanha & { page?: number; limit?: number } = {}) => {
    const qs = new URLSearchParams()
    if (params.search) qs.set('search', params.search)
    if (params.estado) qs.set('estado', params.estado)
    if (params.cidade) qs.set('cidade', params.cidade)
    if (params.planoId) qs.set('planoId', String(params.planoId))
    if (params.classificacaoId) qs.set('classificacaoId', String(params.classificacaoId))
    if (params.incluirInativos) qs.set('incluirInativos', 'true')
    if (params.page) qs.set('page', String(params.page))
    if (params.limit) qs.set('limit', String(params.limit))
    const query = qs.toString()
    return fetchApi<{
      total: number; page: number; limit: number
      data: Array<{ id: number; nome: string; cnpj: string | null; cidade: string | null; uf: string | null; ativo: boolean }>
    }>(`/campanhas/${id}/clientes-disponiveis${query ? `?${query}` : ''}`)
  },
  removeClienteCampanha: (id: number, clienteId: number) =>
    fetchApi(`/campanhas/${id}/clientes/${clienteId}`, { method: 'DELETE' }),
  removeTodosClientesCampanha: (id: number) =>
    fetchApi<{ ok: boolean; removidos: number }>(`/campanhas/${id}/clientes`, { method: 'DELETE' }),

  // ─── Contadores ────────────────────────────────────────────
  getContadores: (params?: { page?: string; limit?: string; search?: string; cidade?: string }) => {
    const qs = params ? '?' + new URLSearchParams(params as Record<string, string>).toString() : ''
    return fetchApi(`/contadores${qs}`)
  },
  getCertificadosDigitais: (params?: { dataIni?: string; dataFin?: string }) => {
    const qs = params ? '?' + new URLSearchParams(Object.entries(params).filter(([, value]) => !!value) as [string, string][]).toString() : ''
    return fetchApi<CertificadoDigitalItem[]>(`/certificados/listagem${qs}`)
  },
  getCertificadosDigitaisGrafico: () => fetchApi<CertificadoDigitalGraficoItem[]>('/certificados/proximos-12-meses'),
  getContador: (id: number) => fetchApi(`/contadores/${id}`),
  createContador: (data: Partial<Contador> | Record<string, unknown>) =>
    fetchApi('/contadores', { method: 'POST', body: JSON.stringify(data) }),
  updateContador: (id: number, data: Partial<Contador> | Record<string, unknown>) =>
    fetchApi(`/contadores/${id}`, { method: 'PUT', body: JSON.stringify(data) }),

  // ─── Versões ───────────────────────────────────────────────
  getVersoes: () => fetchApi<Versao[]>('/versoes'),
  createVersao: (data: Partial<Versao>) =>
    fetchApi<Versao>('/versoes', { method: 'POST', body: JSON.stringify(data) }),

  // ─── Servidores ────────────────────────────────────────────
  getServidores: () => fetchApi<Servidor[]>('/servidores'),
  getServidor: (id: number) => fetchApi<Servidor>(`/servidores/${id}`),
  verificarServidorAgora: (id: number) => fetchApi<Servidor>(`/servidores/${id}/verificar-agora`, { method: 'POST' }),
  toggleServidorSomenteAdmin: (id: number) => fetchApi<Servidor>(`/servidores/${id}/somente-admin`, { method: 'PATCH' }),
  getAlertasServidor: (id: number) =>
    fetchApi<Array<{
      usuarioId: number; nome: string; temTelegram: boolean
      queda: boolean; ram: boolean; disco: boolean
    }>>(`/servidores/${id}/alertas`),
  salvarAlertasServidor: (
    id: number,
    usuarios: Array<{ usuarioId: number; queda: boolean; ram: boolean; disco: boolean }>,
  ) =>
    fetchApi<{ ok: boolean }>(`/servidores/${id}/alertas`, { method: 'PUT', body: JSON.stringify({ usuarios }) }),

  // ─── Conexões ──────────────────────────────────────────────
  getConexoes: (params?: { servidorId?: number; search?: string; status?: string; force?: boolean }) => {
    const qs = params
      ? '?' + new URLSearchParams({
          ...(params.servidorId ? { servidorId: String(params.servidorId) } : {}),
          ...(params.search ? { search: params.search } : {}),
          ...(params.status ? { status: params.status } : {}),
          ...(params.force ? { force: 'true' } : {}),
        }).toString()
      : ''
    return fetchApi<ConexoesResposta>(`/connections${qs}`)
  },
  getSaudeConexao: (servidorId: number, connectionId: string) =>
    fetchApi<{ id: string; name: string; status: string; ok: boolean; checkedAt?: string }>(
      `/connections/saude?servidorId=${servidorId}&connectionId=${encodeURIComponent(connectionId)}`
    ),
  // ─── Mapa de Solicitações (setor de desenvolvimento) ───
  getSolicitacoesSuporte: (params?: { status?: number[]; tecnicoId?: number[]; desenvolvedorId?: number[]; projetoId?: number[]; busca?: string; prioritario?: boolean }) => {
    const qs = params
      ? '?' + new URLSearchParams({
          ...(params.status?.length ? { status: params.status.join(',') } : {}),
          ...(params.tecnicoId?.length ? { tecnicoId: params.tecnicoId.join(',') } : {}),
          ...(params.desenvolvedorId?.length ? { desenvolvedorId: params.desenvolvedorId.join(',') } : {}),
          ...(params.projetoId?.length ? { projetoId: params.projetoId.join(',') } : {}),
          ...(params.busca ? { busca: params.busca } : {}),
          ...(params.prioritario ? { prioritario: 'true' } : {}),
        }).toString()
      : ''
    return fetchApi<{ total: number; data: Solicitacao[] }>(`/solicitacoes/suporte${qs}`)
  },
  getSolicitacoesFinalizadas: (
    dataInicio: string,
    dataFim: string,
    filtros?: { tecnicoId?: number[]; desenvolvedorId?: number[]; projetoId?: number[]; busca?: string; prioritario?: boolean }
  ) => {
    const qs = new URLSearchParams({ dataInicio, dataFim })
    if (filtros?.tecnicoId?.length) qs.set('tecnicoId', filtros.tecnicoId.join(','))
    if (filtros?.desenvolvedorId?.length) qs.set('desenvolvedorId', filtros.desenvolvedorId.join(','))
    if (filtros?.projetoId?.length) qs.set('projetoId', filtros.projetoId.join(','))
    if (filtros?.busca) qs.set('busca', filtros.busca)
    if (filtros?.prioritario) qs.set('prioritario', 'true')
    return fetchApi<{ total: number; data: Solicitacao[] }>(`/solicitacoes/finalizadas?${qs.toString()}`)
  },
  getSolicitacoesCanceladas: (
    dataInicio: string,
    dataFim: string,
    filtros?: { tecnicoId?: number[]; desenvolvedorId?: number[]; projetoId?: number[]; busca?: string; prioritario?: boolean }
  ) => {
    const qs = new URLSearchParams({ dataInicio, dataFim })
    if (filtros?.tecnicoId?.length) qs.set('tecnicoId', filtros.tecnicoId.join(','))
    if (filtros?.desenvolvedorId?.length) qs.set('desenvolvedorId', filtros.desenvolvedorId.join(','))
    if (filtros?.projetoId?.length) qs.set('projetoId', filtros.projetoId.join(','))
    if (filtros?.busca) qs.set('busca', filtros.busca)
    if (filtros?.prioritario) qs.set('prioritario', 'true')
    return fetchApi<{ total: number; data: Solicitacao[] }>(`/solicitacoes/canceladas?${qs.toString()}`)
  },
  getSolicitacoesArquivadas: (filtros?: { tecnicoId?: number[]; desenvolvedorId?: number[]; projetoId?: number[]; busca?: string; prioritario?: boolean }) => {
    const qs = new URLSearchParams()
    if (filtros?.tecnicoId?.length) qs.set('tecnicoId', filtros.tecnicoId.join(','))
    if (filtros?.desenvolvedorId?.length) qs.set('desenvolvedorId', filtros.desenvolvedorId.join(','))
    if (filtros?.projetoId?.length) qs.set('projetoId', filtros.projetoId.join(','))
    if (filtros?.busca) qs.set('busca', filtros.busca)
    if (filtros?.prioritario) qs.set('prioritario', 'true')
    const q = qs.toString()
    return fetchApi<{ total: number; data: Solicitacao[] }>(`/solicitacoes/arquivadas${q ? `?${q}` : ''}`)
  },
  arquivarSolicitacao: (id: number, motivo?: string) =>
    fetchApi<{ ok: boolean }>(`/solicitacoes/${id}/arquivar`, { method: 'POST', body: JSON.stringify({ motivo: motivo ?? '' }) }),
  desarquivarSolicitacao: (id: number) =>
    fetchApi<{ ok: boolean; status: number }>(`/solicitacoes/${id}/desarquivar`, { method: 'POST' }),

  // ─── Metas do desenvolvimento (checklist por período) ──────
  getMetasDev: (filtros: { inicio: string; fim: string; desenvolvedorId?: number | null; projetoId?: number | null }) => {
    const qs = new URLSearchParams({ inicio: filtros.inicio, fim: filtros.fim })
    if (filtros.desenvolvedorId) qs.set('desenvolvedorId', String(filtros.desenvolvedorId))
    if (filtros.projetoId) qs.set('projetoId', String(filtros.projetoId))
    return fetchApi<{ data: MetaDev[]; resumo: { total: number; concluidas: number; pendentes: number; percentual: number | null } }>(
      `/metas-dev?${qs.toString()}`)
  },
  criarMetaDev: (dados: Partial<MetaDev> & { periodoInicio: string; periodoFim: string; titulo: string }) =>
    fetchApi<{ ok: boolean; id: number }>('/metas-dev', { method: 'POST', body: JSON.stringify(dados) }),
  atualizarMetaDev: (id: number, dados: Partial<MetaDev>) =>
    fetchApi<{ ok: boolean }>(`/metas-dev/${id}`, { method: 'PUT', body: JSON.stringify(dados) }),
  concluirMetaDev: (id: number, concluida: boolean) =>
    fetchApi<{ ok: boolean }>(`/metas-dev/${id}/concluir`, { method: 'PATCH', body: JSON.stringify({ concluida }) }),
  excluirMetaDev: (id: number) => fetchApi<{ ok: boolean }>(`/metas-dev/${id}`, { method: 'DELETE' }),

  // ─── PayCore (plataformas de assinatura) ───────────────────
  getClientesPaycore: (filtros?: { servidorId?: number; appId?: string }) => {
    const qs = new URLSearchParams()
    if (filtros?.servidorId) qs.set('servidorId', String(filtros.servidorId))
    if (filtros?.appId) qs.set('appId', filtros.appId)
    const q = qs.toString()
    return fetchApi<ClientePaycore[]>(`/paycore/clientes${q ? `?${q}` : ''}`)
  },
  /** usuarioId nulo devolve o cliente ao vendedor que o CRM apontar. */
  definirVendedorPaycore: (customerId: string, usuarioId: number | null, motivo?: string) =>
    fetchApi<{ ok: boolean; vendedorId: number | null; vendedorNome: string | null; origem: string | null }>(
      `/paycore/clientes/${customerId}/vendedor`,
      { method: 'PUT', body: JSON.stringify({ usuarioId, motivo }) }),
  cadastrarClientesPendentesPaycore: () =>
    fetchApi<{
      criados: number; vinculados: number; semDocumento: number
      nomes: string[]; erros: string[]
    }>('/paycore/clientes/cadastrar-pendentes', { method: 'POST' }),
  getFaturamentoPaycore: (inicio?: string, fim?: string) => {
    const qs = new URLSearchParams()
    if (inicio) qs.set('inicio', inicio)
    if (fim) qs.set('fim', fim)
    const q = qs.toString()
    return fetchApi<FaturamentoPaycore>(`/paycore/faturamento${q ? `?${q}` : ''}`)
  },
  getSaudeCobrancaPaycore: () =>
    fetchApi<SaudeCobrancaPaycore>('/paycore/saude-cobranca'),
  getServidoresPaycore: () => fetchApi<ServidorPaycore[]>('/paycore/servidores'),
  criarServidorPaycore: (dados: { nome: string; baseUrl: string; apiKey?: string; ativo?: boolean }) =>
    fetchApi<{ ok: boolean }>('/paycore/servidores', { method: 'POST', body: JSON.stringify(dados) }),
  atualizarServidorPaycore: (id: number, dados: { nome: string; baseUrl: string; apiKey?: string; ativo?: boolean }) =>
    fetchApi<{ ok: boolean }>(`/paycore/servidores/${id}`, { method: 'PUT', body: JSON.stringify(dados) }),
  excluirServidorPaycore: (id: number) =>
    fetchApi<{ ok: boolean }>(`/paycore/servidores/${id}`, { method: 'DELETE' }),
  testarServidorPaycore: (id: number) =>
    fetchApi<{ servidor: string; ok: boolean; testes: Array<{ rota: string; status: number | string; total: number | null; campos: string[]; amostra: Record<string, unknown> | null; erro?: string }> }>(
      `/paycore/servidores/${id}/testar`, { method: 'POST' }, 120_000),
  sincronizarPaycore: (servidorId?: number) =>
    fetchApi<{ resultados: ResultadoSyncPaycore[] }>('/paycore/sincronizar', {
      method: 'POST', body: JSON.stringify({ servidorId }),
    }, 180_000),

  // ─── Remuneração comercial (fixo + comissão por faixa) ─────
  getPlanosComissao: () => fetchApi<PlanoComissao[]>('/comissoes/planos'),
  criarPlanoComissao: (dados: {
    nome: string; descricao?: string; tipo: string; valorBonus?: number
    escopoProduto?: string; metaReferencia?: number
  }) => fetchApi<{ ok: boolean }>('/comissoes/planos', { method: 'POST', body: JSON.stringify(dados) }),
  excluirPlanoComissao: (id: number) =>
    fetchApi<{ ok: boolean }>(`/comissoes/planos/${id}`, { method: 'DELETE' }),
  salvarPlanoComissao: (id: number, dados: PlanoComissao) =>
    fetchApi<{ ok: boolean }>(`/comissoes/planos/${id}`, { method: 'PUT', body: JSON.stringify(dados) }),
  getVendedoresComissao: () => fetchApi<VendedorComissao[]>('/comissoes/vendedores'),
  getCandidatosComissao: () => fetchApi<CandidatoComissao[]>('/comissoes/candidatos'),
  salvarVendedorComissao: (dados: {
    usuarioId: number; planoId: number; dataAdmissao?: string
    fixoPersonalizado?: number; metaIndividual?: number; ativo?: boolean
    /** Valor cheio do bônus por meta batida; ausente ou 0 = não recebe por meta. */
    bonusMeta?: number; bonusTreinamento?: boolean
  }) => fetchApi<{ ok: boolean }>('/comissoes/vendedores', { method: 'POST', body: JSON.stringify(dados) }),
  excluirVendedorComissao: (usuarioId: number) =>
    fetchApi<{ ok: boolean }>(`/comissoes/vendedores/${usuarioId}`, { method: 'DELETE' }),
  /** Só o percentual da meta geral — nenhum valor em reais trafega aqui. */
  getPercentualMetaGeral: (mes: string) =>
    fetchApi<{ competencia: string; percMeta: number; batida: boolean; diasRestantes: number; encerrado: boolean }>(
      `/metas/comercial/percentual?mes=${mes}`),
  getMeuDesempenho: (competencia: string, usuarioId?: number) =>
    fetchApi<MeuDesempenhoComissao>(
      `/comissoes/meu-desempenho?competencia=${competencia}${usuarioId ? `&usuarioId=${usuarioId}` : ''}`),
  getApuracaoComissao: (competencia: string) =>
    fetchApi<ApuracaoComissao>(`/comissoes/apuracao?competencia=${competencia}`),
  fecharComissao: (competencia: string, usuarioId?: number) =>
    fetchApi<{ fechados: number }>('/comissoes/apuracao/fechar', {
      method: 'POST', body: JSON.stringify({ competencia, usuarioId }),
    }),
  reabrirComissao: (competencia: string, usuarioId: number) =>
    fetchApi<{ ok: boolean }>('/comissoes/apuracao/reabrir', {
      method: 'POST', body: JSON.stringify({ competencia, usuarioId }),
    }),

  // ─── Revendas (banco externo, sincronização diária) ────────
  getDashboardRevendas: (filtros?: { inicio?: string; fim?: string }) => {
    const qs = new URLSearchParams()
    if (filtros?.inicio) qs.set('inicio', filtros.inicio)
    if (filtros?.fim) qs.set('fim', filtros.fim)
    const q = qs.toString()
    return fetchApi<DashboardRevendas>(`/revendas/dashboard${q ? `?${q}` : ''}`)
  },
  getConfigRevendas: () => fetchApi<ConfigRevendas>('/revendas/config'),
  salvarConfigRevendas: (dados: {
    host: string; porta: number; usuario: string; senha?: string; banco: string; ativo: boolean; horaSync: string
  }) => fetchApi<{ ok: boolean }>('/revendas/config', { method: 'PUT', body: JSON.stringify(dados) }),
  testarConexaoRevendas: () =>
    fetchApi<TesteRevendas>('/revendas/testar', { method: 'POST' }, 60_000),
  mapearBancoRevendas: (filtro?: string) =>
    fetchApi<MapaRevendas>(`/revendas/mapa${filtro ? `?filtro=${encodeURIComponent(filtro)}` : ''}`, undefined, 120_000),
  amostraTabelaRevendas: (tabela: string, limite = 20) =>
    fetchApi<{ tabela: string; linhas: Record<string, unknown>[] }>(
      `/revendas/amostra?tabela=${encodeURIComponent(tabela)}&limite=${limite}`, undefined, 60_000),
  sincronizarRevendas: () =>
    fetchApi<{ revendas: number; clientes: number; faturamento: number; erro?: string }>(
      '/revendas/sincronizar', { method: 'POST' }, 300_000),

  // ─── CRM Cilos (consulta de vendedores e vendas) ───────────
  getConfigCrm: () => fetchApi<ConfigCrm>('/crm-integracao/config'),
  salvarConfigCrm: (dados: { baseUrl: string; email: string; senha?: string; ativo?: boolean }) =>
    fetchApi<{ ok: boolean }>('/crm-integracao/config', { method: 'PUT', body: JSON.stringify(dados) }),
  sincronizarCrm: (completa = false) =>
    fetchApi<ResultadoSyncCrm>('/crm-integracao/sincronizar', {
      method: 'POST', body: JSON.stringify({ completa }),
    }, 300_000),
  getNegociosCrm: (filtros?: {
    busca?: string; status?: string; vendedor?: string; canal?: string; limite?: number
  }) => {
    const qs = new URLSearchParams()
    if (filtros?.busca) qs.set('busca', filtros.busca)
    if (filtros?.status) qs.set('status', filtros.status)
    if (filtros?.vendedor) qs.set('vendedor', filtros.vendedor)
    if (filtros?.canal) qs.set('canal', filtros.canal)
    if (filtros?.limite) qs.set('limite', String(filtros.limite))
    const q = qs.toString()
    return fetchApi<NegocioCrm[]>(`/crm-integracao/negocios${q ? `?${q}` : ''}`)
  },
  getVendedoresCrm: () => fetchApi<VendedorCrm[]>('/crm-integracao/vendedores'),
  getCanaisCrm: (p: { inicio?: string; fim?: string } = {}) => {
    const qs = new URLSearchParams()
    if (p.inicio) qs.set('inicio', p.inicio)
    if (p.fim) qs.set('fim', p.fim)
    const q = qs.toString()
    return fetchApi<CanalCrm[]>(`/crm-integracao/canais${q ? `?${q}` : ''}`)
  },
  getVendedorPorDocumento: (documento: string) =>
    fetchApi<{ vendedorId: number | null; vendedorNome: string | null; origem: string | null; negocioId?: number }>(
      `/crm-integracao/vendedor?documento=${encodeURIComponent(documento)}`),

  // ─── Tabela de migração ────────────────────────────────────
  getMigracoes: (todos = false) =>
    fetchApi<MigracaoTabelada[]>(`/orcamentos/migracoes${todos ? '?todos=true' : ''}`),
  criarMigracao: (dados: { sistema: string; tipo: string; descricao?: string; valor: number; ativo?: boolean }) =>
    fetchApi<{ ok: boolean }>('/orcamentos/migracoes', { method: 'POST', body: JSON.stringify(dados) }),
  atualizarMigracao: (id: number, dados: { sistema: string; tipo: string; descricao?: string; valor: number; ativo?: boolean }) =>
    fetchApi<{ ok: boolean }>(`/orcamentos/migracoes/${id}`, { method: 'PUT', body: JSON.stringify(dados) }),
  excluirMigracao: (id: number) =>
    fetchApi<{ ok: boolean }>(`/orcamentos/migracoes/${id}`, { method: 'DELETE' }),

  // ─── Parâmetros de precificação (custos padrão) ────────────
  // ─── Precificação por link aberto (revendas) ───────────────
  getPrecificacaoPublica: (token: string) =>
    fetchApi<PrecificacaoPublicaResposta>(`/precificacao-publica/parametros/${token}`),
  getLinksPrecificacao: () => fetchApi<LinkPrecificacao[]>('/precificacao-publica/links'),
  criarLinkPrecificacao: (nome: string) =>
    fetchApi<{ token: string }>('/precificacao-publica/links', {
      method: 'POST', body: JSON.stringify({ nome }),
    }),
  atualizarLinkPrecificacao: (id: number, dados: { nome?: string; ativo?: boolean }) =>
    fetchApi<{ ok: boolean }>(`/precificacao-publica/links/${id}`, {
      method: 'PUT', body: JSON.stringify(dados),
    }),
  excluirLinkPrecificacao: (id: number) =>
    fetchApi<{ ok: boolean }>(`/precificacao-publica/links/${id}`, { method: 'DELETE' }),

  // ─── Triagem guiada ────────────────────────────────────────
  getModelosTriagem: () => fetchApi<ModeloTriagem[]>('/triagem/modelos'),
  getModeloTriagem: (slug: string) => fetchApi<ModeloTriagemCompleto>(`/triagem/modelos/${slug}`),

  getAtendimentosTriagem: (filtros?: { modelo?: string; situacao?: string; busca?: string }) => {
    const q = new URLSearchParams()
    if (filtros?.modelo) q.set('modelo', filtros.modelo)
    if (filtros?.situacao) q.set('situacao', filtros.situacao)
    if (filtros?.busca) q.set('busca', filtros.busca)
    const s = q.toString()
    return fetchApi<AtendimentoTriagem[]>(`/triagem/atendimentos${s ? `?${s}` : ''}`)
  },
  getResumoTriagem: (filtros?: { modelo?: string; busca?: string }) => {
    const q = new URLSearchParams()
    if (filtros?.modelo) q.set('modelo', filtros.modelo)
    if (filtros?.busca) q.set('busca', filtros.busca)
    const s = q.toString()
    return fetchApi<{
      total: number; emTriagem: number; aguardandoCliente: number; clienteRespondeu: number
      processosAbertos: number; encerradas: number; canceladas: number
      prontasParaProcesso: number; prioridadeAlta: number
    }>(`/triagem/atendimentos-resumo${s ? `?${s}` : ''}`)
  },
  getAtendimentoTriagem: (id: number) =>
    fetchApi<AtendimentoTriagemDetalhe>(`/triagem/atendimentos/${id}`),
  criarAtendimentoTriagem: (dados: {
    modelo: string; cnpj?: string; clienteId?: number; clienteNome?: string
    contato?: string; telefone?: string
  }) => fetchApi<{ id: number }>('/triagem/atendimentos', {
    method: 'POST', body: JSON.stringify(dados),
  }),
  salvarRespostasTriagem: (id: number, respostas: Record<string, any>) =>
    fetchApi<{
      respostas: Record<string, any>
      cenarioAtual: CenarioTriagem | null
      checklist: ChecklistTriagem | null
      perguntas: PerguntaTriagem[]
      pendencias: string[]
    }>(`/triagem/atendimentos/${id}/respostas`, {
      method: 'PUT', body: JSON.stringify({ respostas }),
    }),
  concluirTriagem: (id: number) =>
    fetchApi<{ processoId: number; cenario: string; etapa: number | null; efeito?: string | null }>(
      `/triagem/atendimentos/${id}/concluir`, { method: 'POST' }),
  cancelarTriagem: (id: number, motivo?: string) =>
    fetchApi<{ ok: boolean }>(`/triagem/atendimentos/${id}/cancelar`, {
      method: 'POST', body: JSON.stringify({ motivo }),
    }),
  reabrirTriagem: (id: number) =>
    fetchApi<{ ok: boolean }>(`/triagem/atendimentos/${id}/reabrir`, { method: 'POST' }),
  excluirTriagem: (id: number) =>
    fetchApi<{ ok: boolean; arquivosRemovidos: number }>(`/triagem/atendimentos/${id}`, {
      method: 'DELETE',
    }),
  gerarLinkTriagem: (id: number) =>
    fetchApi<{ token: string }>(`/triagem/atendimentos/${id}/link`, { method: 'POST' }),
  revogarLinkTriagem: (id: number) =>
    fetchApi<{ ok: boolean }>(`/triagem/atendimentos/${id}/link`, { method: 'DELETE' }),

  // Sem autenticação: é o formulário que o cliente abre pelo link.
  getTriagemPublica: (token: string) => fetchApi<TriagemPublica>(`/triagem/publico/${token}`),
  salvarTriagemPublica: (token: string, respostas: Record<string, any>, finalizar = false) =>
    fetchApi<{ ok: boolean; finalizado: boolean; perguntas: PerguntaTriagem[] }>(
      `/triagem/publico/${token}`, {
        method: 'PUT', body: JSON.stringify({ respostas, finalizar }),
      }),

  // Fotos da triagem. Multipart vai direto no fetch, fora do fetchApi (que serializa JSON).
  enviarAnexoTriagem: async (id: number, chave: string, arquivos: File[]) => {
    const fd = new FormData()
    for (const f of arquivos) fd.append('files', f)
    const token = getToken()
    const res = await fetch(
      `${BASE_URL}/triagem/atendimentos/${id}/anexos?chave=${encodeURIComponent(chave)}`,
      { method: 'POST', body: fd, headers: token ? { Authorization: `Bearer ${token}` } : {} })
    const corpo = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(corpo?.error || `HTTP ${res.status}`)
    return corpo as { aceitos: number; recusados: string[]; respostas: Record<string, any>; anexos: AnexoTriagem[] }
  },
  removerAnexoTriagem: (anexoId: number) =>
    fetchApi<{ ok: boolean }>(`/triagem/anexos/${anexoId}`, { method: 'DELETE' }),
  getAnexoTriagemBlob: async (anexoId: number) => {
    const token = getToken()
    const res = await fetch(`${BASE_URL}/triagem/anexos/${anexoId}/arquivo`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return res.blob()
  },

  enviarAnexoTriagemPublica: async (token: string, chave: string, arquivos: File[]) => {
    const fd = new FormData()
    for (const f of arquivos) fd.append('files', f)
    const res = await fetch(
      `${BASE_URL}/triagem/publico/${token}/anexos?chave=${encodeURIComponent(chave)}`,
      { method: 'POST', body: fd })
    const corpo = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(corpo?.error || `HTTP ${res.status}`)
    return corpo as { aceitos: number; recusados: string[]; anexos: AnexoTriagem[] }
  },
  removerAnexoTriagemPublica: (token: string, anexoId: number) =>
    fetchApi<{ ok: boolean }>(`/triagem/publico/${token}/anexos/${anexoId}`, { method: 'DELETE' }),

  getTriagemDoProcesso: (processoId: number) =>
    fetchApi<{
      triagemId: number | null
      modelo: string | null
      cenario: { nome: string; alerta: string | null; passos: string[] } | null
      respostas: Array<{ chave: string; grupo: string; texto: string; valor: string }>
      anexos: AnexoTriagem[]
    }>(`/triagem/por-processo/${processoId}`),

  getRespostasProntasTriagem: (filtros?: { busca?: string; categoria?: string; modelo?: string }) => {
    const q = new URLSearchParams()
    if (filtros?.busca) q.set('busca', filtros.busca)
    if (filtros?.categoria) q.set('categoria', filtros.categoria)
    if (filtros?.modelo) q.set('modelo', filtros.modelo)
    const s = q.toString()
    return fetchApi<RespostaProntaTriagem[]>(`/triagem/respostas${s ? `?${s}` : ''}`)
  },

  getParametrosPrecificacao: () => fetchApi<ParametrosPrecificacao>('/orcamentos/parametros'),
  salvarParametrosPrecificacao: (dados: ParametrosPrecificacao) =>
    fetchApi<ParametrosPrecificacao>('/orcamentos/parametros', { method: 'PUT', body: JSON.stringify(dados) }),

  // ─── Propostas de orçamento (comercial) ────────────────────
  getPropostas: (clienteId?: number) =>
    fetchApi<PropostaOrcamento[]>(`/orcamentos${clienteId ? `?clienteId=${clienteId}` : ''}`),
  salvarProposta: (dados: {
    clienteId: number | null; clienteNome: string; valorPlano: number; subtotal: number
    descontoPerc: number; total: number; parcelas: number; validadeDias: number
    observacoes?: string; itens: Array<{ descricao: string; detalhe?: string; valor: number }>
    enviarPara?: string
    custoImplantacao?: number; custoMensal?: number; precoImplantacao?: number
    lucroImplantacao?: number; lucroMensal?: number; margemPerc?: number
    impostosPerc?: number; comissaoPerc?: number; paybackMeses?: number | null
    dados?: Record<string, unknown>
  }) =>
    fetchApi<{ ok: boolean; id: number; emailEnviado: boolean; erroEmail?: string }>('/orcamentos', {
      method: 'POST',
      body: JSON.stringify(dados),
    }),
  atualizarProposta: (id: number, dados: Record<string, unknown>) =>
    fetchApi<{ ok: boolean }>(`/orcamentos/${id}`, { method: 'PUT', body: JSON.stringify(dados) }),
  reenviarProposta: (id: number, para: string) =>
    fetchApi<{ ok: boolean }>(`/orcamentos/${id}/reenviar`, { method: 'POST', body: JSON.stringify({ para }) }),

  // ─── Link público de demandas (sem login) ──────────────────
  buscarClientePublico: (documento: string) =>
    fetchApi<{ encontrado: boolean; nome: string }>(`/publico/cliente?documento=${encodeURIComponent(documento)}`),
  enviarDemandaPublica: (dados: { nome: string; email: string; whatsapp: string; documento: string; descricao: string }) =>
    fetchApi<{ ok: boolean; id: number; token: string; clienteEncontrado: boolean; clienteNome: string | null }>('/publico/solicitacoes', {
      method: 'POST',
      body: JSON.stringify(dados),
    }),
  // Anexos vão numa segunda chamada, já com o número da solicitação criada e o token devolvido.
  enviarAnexosDemandaPublica: (id: number, token: string, arquivos: File[]) => {
    const form = new FormData()
    arquivos.forEach((a) => form.append('arquivos', a))
    return fetchApi<{ ok: boolean; enviados: number }>(
      `/publico/anexos?id=${id}&token=${encodeURIComponent(token)}`,
      { method: 'POST', body: form },
      120_000,
    )
  },

  // ─── Configuração de e-mail (SMTP) ─────────────────────────
  getConfigEmail: () =>
    fetchApi<{ ativo: boolean; host: string; porta: number; seguro: boolean; usuario: string; remetenteNome: string; remetenteEmail: string; temSenha: boolean }>('/email/config'),
  salvarConfigEmail: (dados: { ativo: boolean; host: string; porta: number; seguro: boolean; usuario: string; senha?: string; remetenteNome: string; remetenteEmail: string }) =>
    fetchApi<{ temSenha: boolean }>('/email/config', { method: 'PUT', body: JSON.stringify(dados) }),
  testarEmail: (para: string) =>
    fetchApi<{ ok: boolean }>('/email/testar', { method: 'POST', body: JSON.stringify({ para }) }),

  getAlertaDemandaUsuario: (id: number) => fetchApi<{ novaDemanda: boolean }>(`/usuarios/${id}/alerta-demanda`),
  salvarAlertaDemandaUsuario: (id: number, novaDemanda: boolean) =>
    fetchApi<{ novaDemanda: boolean }>(`/usuarios/${id}/alerta-demanda`, { method: 'PUT', body: JSON.stringify({ novaDemanda }) }),

  getPendentesAtualizacao: (filtros?: { tecnicoId?: number[]; desenvolvedorId?: number[]; projetoId?: number[]; busca?: string; prioritario?: boolean }) => {
    const qs = new URLSearchParams()
    if (filtros?.tecnicoId?.length) qs.set('tecnicoId', filtros.tecnicoId.join(','))
    if (filtros?.desenvolvedorId?.length) qs.set('desenvolvedorId', filtros.desenvolvedorId.join(','))
    if (filtros?.projetoId?.length) qs.set('projetoId', filtros.projetoId.join(','))
    if (filtros?.busca) qs.set('busca', filtros.busca)
    if (filtros?.prioritario) qs.set('prioritario', 'true')
    const q = qs.toString()
    return fetchApi<{ total: number; data: SolicitacaoPendenteAtualizacao[] }>(
      `/solicitacoes/pendentes-atualizacao${q ? `?${q}` : ''}`
    )
  },
  getDashboardDev: (dataInicio: string, dataFim: string) =>
    fetchApi<DashboardDev>(`/solicitacoes/dashboard-dev?dataInicio=${dataInicio}&dataFim=${dataFim}`),
  gerarAnaliseDev: (dataInicio: string, dataFim: string, desenvolvedorId?: number | null) =>
    fetchApi<{ texto: string; analisadas: number }>('/solicitacoes/dashboard-dev/analise', {
      method: 'POST',
      body: JSON.stringify({ dataInicio, dataFim, desenvolvedorId: desenvolvedorId ?? null }),
    }, TIMEOUT_IA_MS),
  // Notas saem das solicitações escolhidas na tela, não de um período inteiro.
  gerarNotasAtualizacao: (ids: number[]) =>
    fetchApi<{ total: number; texto: string }>('/solicitacoes/notas-atualizacao', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
  desfazerNotaAtualizacao: (id: number) =>
    fetchApi<{ ok: boolean }>(`/solicitacoes/${id}/nota-atualizacao`, { method: 'DELETE' }),
  getSolicitacaoLog: (id: number) =>
    fetchApi<{ data: Array<{ obs: string; data: string; usuario: string | null }> }>(`/solicitacoes/${id}/log`),
  alterarStatusSolicitacao: (id: number, status: number, observacao?: string) =>
    fetchApi<{ ok: boolean }>(`/solicitacoes/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, observacao }),
    }),
  vincularDesenvolvedor: (id: number, desenvolvedorId: number | null) =>
    fetchApi<{ ok: boolean; desenvolvedorNome: string | null }>(`/solicitacoes/${id}/desenvolvedor`, {
      method: 'PATCH',
      body: JSON.stringify({ desenvolvedorId }),
    }),
  togglePrioritarioSolicitacao: (id: number) =>
    fetchApi<{ ok: boolean; prioritario: boolean }>(`/solicitacoes/${id}/prioritario`, { method: 'PATCH' }),
  toggleOrientacaoSolicitacao: (id: number) =>
    fetchApi<{ ok: boolean; somenteOrientacao: boolean }>(`/solicitacoes/${id}/orientacao`, { method: 'PATCH' }),
  criarSolicitacao: (data: {
    clienteId: number; observacoes: string; status: number; tipoContato?: number
    tecnicoId?: number | null; desenvolvedorId?: number | null; projetoId?: number | null
    urgente?: boolean; foraHorario?: boolean; bugSistema?: boolean
  }) => fetchApi<{ ok: boolean; id: number }>('/solicitacoes', { method: 'POST', body: JSON.stringify(data) }),
  atualizarSolicitacao: (id: number, data: Record<string, unknown>) =>
    fetchApi<{ ok: boolean }>(`/solicitacoes/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  finalizarSolicitacao: (id: number, solucao: string) =>
    fetchApi<{ ok: boolean }>(`/solicitacoes/${id}/finalizar`, { method: 'POST', body: JSON.stringify({ solucao }) }),
  getCatalogoProcedimentos: () =>
    fetchApi<{ data: Array<{ id: number; descricao: string; pontuacao: number }> }>('/solicitacoes/procedimentos'),

  // ─── Cadastro de Projetos (Mapa de Solicitações) ───
  getProjetos: (ativo?: boolean) =>
    fetchApi<Projeto[]>(`/projetos${ativo !== undefined ? `?ativo=${ativo}` : ''}`),
  createProjeto: (data: { nome: string; cor?: string; tipo?: TipoProjeto; sistemaVersao?: SistemaVersaoProjeto | null }) =>
    fetchApi<{ id: number }>('/projetos', { method: 'POST', body: JSON.stringify(data) }),
  updateProjeto: (id: number, data: { nome: string; cor?: string; tipo?: TipoProjeto; ativo?: boolean; sistemaVersao?: SistemaVersaoProjeto | null }) =>
    fetchApi<{ ok: boolean }>(`/projetos/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  toggleProjeto: (id: number) =>
    fetchApi<{ ok: boolean; ativo: boolean }>(`/projetos/${id}/toggle`, { method: 'PATCH' }),
  deleteProjeto: (id: number) => fetchApi<void>(`/projetos/${id}`, { method: 'DELETE' }),
  getProcedimentosSolicitacao: (id: number) =>
    fetchApi<{ data: Array<{ id: number; descricao: string; pontuacao: number; data: string }> }>(`/solicitacoes/${id}/procedimentos`),
  addProcedimentoSolicitacao: (id: number, procedimentoId: number) =>
    fetchApi<{ ok: boolean }>(`/solicitacoes/${id}/procedimentos`, { method: 'POST', body: JSON.stringify({ procedimentoId }) }),
  removeProcedimentoSolicitacao: (id: number, procedimentoId: number) =>
    fetchApi<{ ok: boolean }>(`/solicitacoes/${id}/procedimentos/${procedimentoId}`, { method: 'DELETE' }),

  cancelarSolicitacao: (id: number, motivo: string) =>
    fetchApi<{ ok: boolean }>(`/solicitacoes/${id}/cancelar`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),

  executarAcaoConexao: (servidorId: number, connectionId: string, acao: 'abrir' | 'reiniciar' | 'fechar', connectionName?: string) =>
    fetchApi<{ ok: boolean }>('/connections/acao', {
      method: 'POST',
      body: JSON.stringify({ servidorId, connectionId, connectionName, acao }),
    }),
  toggleConexaoSomenteAdmin: (servidorId: number, connectionId: string) =>
    fetchApi<{ somenteAdmin: boolean }>('/connections/visibilidade', {
      method: 'POST',
      body: JSON.stringify({ servidorId, connectionId }),
    }),

  // ─── Usuários ──────────────────────────────────────────────
  getUsuarios: () => fetchApi<Usuario[]>('/usuarios'),
  getUsuariosTodos: () => fetchApi<Usuario[]>('/usuarios/todos'),
  createUsuario: (data: Partial<Usuario> & { senha?: string }) =>
    fetchApi<Usuario>('/usuarios', { method: 'POST', body: JSON.stringify(data) }),
  updateUsuario: (id: number, data: Partial<Usuario> & { senha?: string }) =>
    fetchApi<Usuario>(`/usuarios/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  toggleUsuario: (id: number) => fetchApi<Usuario>(`/usuarios/${id}/toggle`, { method: 'PATCH' }),
  gerarCodigoTelegramUsuario: (id: number) =>
    fetchApi<{ codigo: string; botUsername: string | null; expiraEm: number }>(`/usuarios/${id}/telegram/gerar-codigo`, { method: 'POST' }),
  statusTelegramUsuario: (id: number) =>
    fetchApi<{ idTelegram: string | null }>(`/usuarios/${id}/telegram/status`),
  desconectarTelegramUsuario: (id: number) =>
    fetchApi<{ ok: boolean }>(`/usuarios/${id}/telegram/desconectar`, { method: 'POST' }),

  // ─── Grupos de Acesso ────────────────────────────────────
  getGrupos: () => fetchApi<any[]>('/grupos'),
  getGruposRecursos: () => fetchApi<any[]>('/grupos/recursos'),
  getGrupoById: (id: number) => fetchApi<any>(`/grupos/${id}`),
  createGrupo: (data: { nome: string; descricao?: string; superGrupo?: boolean }) =>
    fetchApi('/grupos', { method: 'POST', body: JSON.stringify(data) }),
  updateGrupo: (id: number, data: { nome?: string; descricao?: string; superGrupo?: boolean; ativo?: boolean }) =>
    fetchApi(`/grupos/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteGrupo: (id: number) => fetchApi(`/grupos/${id}`, { method: 'DELETE' }),
  setGrupoPermissoes: (id: number, recursos: string[]) =>
    fetchApi(`/grupos/${id}/permissoes`, { method: 'PUT', body: JSON.stringify({ recursos }) }),
  addUserToGrupo: (id: number, usuarioId: number) =>
    fetchApi(`/grupos/${id}/usuarios`, { method: 'POST', body: JSON.stringify({ usuarioId }) }),
  removeUserFromGrupo: (id: number, usuarioId: number) =>
    fetchApi(`/grupos/${id}/usuarios/${usuarioId}`, { method: 'DELETE' }),

  // ─── Telegram ──────────────────────────────────────────────
  getTelegramConfig: () => fetchApi<any>('/telegram/config'),
  updateTelegramConfig: (data: any) =>
    fetchApi('/telegram/config', { method: 'PUT', body: JSON.stringify(data) }),
  sendTelegramMessage: (data: { userId: string; mensagem: string }) =>
    fetchApi('/telegram/enviar', { method: 'POST', body: JSON.stringify(data) }),

  // ─── Assistente de IA ────────────────────────────────────────
  getAssistenteStatus: () => fetchApi<{ disponivel: boolean }>('/assistente/status'),
  conversarAssistente: (historico: Array<{ papel: 'user' | 'assistant'; conteudo: string }>) =>
    fetchApi<{ texto: string; proposta: { ferramenta: string; dados: Record<string, any> } | null }>(
      '/assistente/conversar',
      { method: 'POST', body: JSON.stringify({ historico }) },
      TIMEOUT_IA_MS
    ),
  melhorarDescricaoIA: (texto: string) =>
    fetchApi<{ texto: string }>('/assistente/melhorar-descricao', {
      method: 'POST',
      body: JSON.stringify({ texto }),
    }, TIMEOUT_IA_MS),
  getAssistenteConfig: () =>
    fetchApi<{ ativo: boolean; modelo: string; temApiKey: boolean; modelosDisponiveis: string[] }>('/assistente/config'),
  updateAssistenteConfig: (data: { ativo?: boolean; modelo?: string; apiKey?: string }) =>
    fetchApi<{ ok: boolean }>('/assistente/config', { method: 'PUT', body: JSON.stringify(data) }),

  // ─── Comunicados por Telegram ──────────────────────────────
  getDestinatariosComunicado: () =>
    fetchApi<DestinatarioComunicado[]>('/comunicados/destinatarios'),
  enviarComunicado: (dados: { titulo?: string; mensagem: string; usuarios: number[] }) =>
    fetchApi<{ id: number; destinatarios: number; entregues: number; falhas: number }>(
      '/comunicados/enviar', { method: 'POST', body: JSON.stringify(dados) }, 300_000),
  getHistoricoComunicados: () =>
    fetchApi<ComunicadoHistorico[]>('/comunicados/historico'),
  getEntregasComunicado: (id: number) =>
    fetchApi<EntregaComunicado[]>(`/comunicados/historico/${id}`),
  reenviarComunicado: (id: number) =>
    fetchApi<{ tentados: number; entregues: number; falhas: number }>(
      `/comunicados/${id}/reenviar`, { method: 'POST' }, 300_000),

  // ─── IA para sistemas externos (ERP Delphi) ────────────────
  getChavesIaExterna: () => fetchApi<ChaveIaExterna[]>('/ia-externa/chaves'),
  getPoliticaProvisionamentoIa: () =>
    fetchApi<PoliticaProvisionamentoIa>('/ia-externa/politica'),
  salvarPoliticaProvisionamentoIa: (dados: { autoClientes: boolean; exigirClienteAtivo: boolean }) =>
    fetchApi<{ ok: boolean }>('/ia-externa/politica', { method: 'PUT', body: JSON.stringify(dados) }),
  desbloquearInstalacaoIa: (cnpj: string, instalacao: string) =>
    fetchApi<{ ok: boolean }>('/ia-externa/instalacoes-autorizadas/desbloquear', {
      method: 'POST', body: JSON.stringify({ cnpj, instalacao }),
    }),
  getInstalacoesPendentesIa: () =>
    fetchApi<InstalacaoPendenteIa[]>('/ia-externa/instalacoes-pendentes'),
  autorizarInstalacaoIa: (dados: { cnpj: string; instalacao: string; observacao?: string }) =>
    fetchApi<{ ok: boolean }>('/ia-externa/instalacoes-autorizadas', {
      method: 'POST', body: JSON.stringify(dados),
    }),
  revogarInstalacaoIa: (cnpj: string, instalacao: string) =>
    fetchApi<{ ok: boolean }>(
      `/ia-externa/instalacoes-autorizadas?cnpj=${encodeURIComponent(cnpj)}`
      + `&instalacao=${encodeURIComponent(instalacao)}`, { method: 'DELETE' }),
  getConsumoIaExterna: (dias = 30) =>
    fetchApi<ConsumoIaExterna>(`/ia-externa/consumo?dias=${dias}`),
  criarChaveIaExterna: (dados: { nome: string; limiteDia?: number }) =>
    fetchApi<{ chave: string; aviso: string }>('/ia-externa/chaves', {
      method: 'POST', body: JSON.stringify(dados),
    }),
  atualizarChaveIaExterna: (id: number, dados: { nome?: string; ativo?: boolean; limiteDia?: number }) =>
    fetchApi<{ ok: boolean }>(`/ia-externa/chaves/${id}`, { method: 'PUT', body: JSON.stringify(dados) }),
  excluirChaveIaExterna: (id: number) =>
    fetchApi<{ ok: boolean }>(`/ia-externa/chaves/${id}`, { method: 'DELETE' }),

  // ─── Notificações de Agendamento ───────────────────────────
  getNotificacoesAgendamentoConfig: () =>
    fetchApi<ConfiguracaoNotificacaoAgendamento>('/notificacoes/config-agendamento'),
  updateNotificacoesAgendamentoConfig: (data: ConfiguracaoNotificacaoAgendamento) =>
    fetchApi<ConfiguracaoNotificacaoAgendamento>('/notificacoes/config-agendamento', { method: 'PUT', body: JSON.stringify(data) }),
  getNotificacoesPlataforma: (limit = 20) =>
    fetchApi<NotificacaoPlataforma[]>(`/notificacoes/plataforma?limit=${limit}`),
  markNotificacaoPlataformaLida: (id: number) =>
    fetchApi<{ ok: boolean }>(`/notificacoes/plataforma/${id}/lida`, { method: 'PATCH' }),
  getNotificacoesAgendamentoStatus: () =>
    fetchApi<StatusProcessamentoNotificacaoAgendamento>('/notificacoes/status-agendamento'),
  processarNotificacoesAgendamentoAgora: () =>
    fetchApi<StatusProcessamentoNotificacaoAgendamento>('/notificacoes/processar-agendamento', { method: 'POST' }),

  // ─── Cadastro de Etapas ───────────────────────────────────
  getEtapas: (params?: { tela?: string; ativo?: '0' | '1' }) => {
    const qs = params ? '?' + new URLSearchParams(params as Record<string, string>).toString() : ''
    return fetchApi<EtapaCadastro[]>(`/etapas${qs}`)
  },
  getEtapasTelas: () => fetchApi<Array<{ id: string; label: string }>>('/etapas/telas'),
  createEtapa: (data: { nome: string; cor: string; telas: string[]; ordem?: number; ativo?: boolean; slaDias?: number | null }) =>
    fetchApi<{ id: number }>('/etapas', { method: 'POST', body: JSON.stringify(data) }),
  updateEtapa: (id: number, data: { nome: string; cor: string; telas: string[]; ordem?: number; ativo?: boolean; slaDias?: number | null }) =>
    fetchApi(`/etapas/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  toggleEtapa: (id: number) => fetchApi<{ ok: boolean; ativo: boolean }>(`/etapas/${id}/toggle`, { method: 'PATCH' }),
  deleteEtapa: (id: number) => fetchApi(`/etapas/${id}`, { method: 'DELETE' }),
  reorderEtapas: (ids: number[]) => fetchApi<{ ok: boolean }>('/etapas/reorder', { method: 'PATCH', body: JSON.stringify({ ids }) }),

  // ─── Cadastro de Checklists ───────────────────────────────
  getChecklists: (params?: { tela?: string; ativo?: '0' | '1' }) => {
    const qs = params ? '?' + new URLSearchParams(params as Record<string, string>).toString() : ''
    return fetchApi<ChecklistCadastro[]>(`/checklists${qs}`)
  },
  getChecklistsTelas: () => fetchApi<Array<{ id: string; label: string }>>('/checklists/telas'),
  createChecklist: (data: { nome: string; descricao?: string; itens: string[]; etapas?: string[]; telas: string[]; ordem?: number; ativo?: boolean }) =>
    fetchApi<{ id: number }>('/checklists', { method: 'POST', body: JSON.stringify(data) }),
  updateChecklist: (id: number, data: { nome: string; descricao?: string; itens: string[]; etapas?: string[]; telas: string[]; ordem?: number; ativo?: boolean }) =>
    fetchApi(`/checklists/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  toggleChecklist: (id: number) => fetchApi<{ ok: boolean; ativo: boolean }>(`/checklists/${id}/toggle`, { method: 'PATCH' }),
  deleteChecklist: (id: number) => fetchApi(`/checklists/${id}`, { method: 'DELETE' }),

  // ─── Cadastro de Serviços ─────────────────────────────────
  getServicos: (params?: { ativo?: '0' | '1' }) => {
    const qs = params ? '?' + new URLSearchParams(params as Record<string, string>).toString() : ''
    return fetchApi<ServicoCadastro[]>(`/servicos${qs}`)
  },
  createServico: (data: { nome: string; descricao?: string; checklistIds?: number[]; ordem?: number; ativo?: boolean }) =>
    fetchApi<{ id: number }>('/servicos', { method: 'POST', body: JSON.stringify(data) }),
  updateServico: (id: number, data: { nome: string; descricao?: string; checklistIds?: number[]; ordem?: number; ativo?: boolean }) =>
    fetchApi(`/servicos/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  toggleServico: (id: number) => fetchApi<{ ok: boolean; ativo: boolean }>(`/servicos/${id}/toggle`, { method: 'PATCH' }),
  deleteServico: (id: number) => fetchApi(`/servicos/${id}`, { method: 'DELETE' }),

  // ─── Cadastro de Procedimentos ───────────────────────────
  getProcedimentos: (params?: { ativo?: '0' | '1' }) => {
    const qs = params ? '?' + new URLSearchParams(params as Record<string, string>).toString() : ''
    return fetchApi<ProcedimentoCadastro[]>(`/procedimentos${qs}`)
  },
  createProcedimento: (data: { nome: string; descricao?: string; duracaoMin?: number; ordem?: number; ativo?: boolean; tecnicoIds?: number[] }) =>
    fetchApi<{ id: number }>('/procedimentos', { method: 'POST', body: JSON.stringify(data) }),
  updateProcedimento: (id: number, data: { nome: string; descricao?: string; duracaoMin?: number; ordem?: number; ativo?: boolean; tecnicoIds?: number[] }) =>
    fetchApi(`/procedimentos/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  toggleProcedimento: (id: number) => fetchApi<{ ok: boolean; ativo: boolean }>(`/procedimentos/${id}/toggle`, { method: 'PATCH' }),
  deleteProcedimento: (id: number) => fetchApi(`/procedimentos/${id}`, { method: 'DELETE' }),
}

// ============================================================
// LABELS E MAPAS (mantidos no frontend - sem necessidade de API)
// ============================================================
export const statusAtendimentoLabel: Record<StatusAtendimento, string> = {
  0: 'Atrasado',
  1: 'Na Fila',
  2: 'Em Atendimento',
  3: 'Aguardando Cliente',
  4: 'Aguardando Dev',
  5: 'Em Análise Dev',
  6: 'Aguardando Procedimento',
  7: 'Concluído',
  8: 'Cancelado',
  9: 'Aguardando Testes',
  10: 'Em Testes',
  11: 'Testado OK',
  12: 'Aprovado Dev',
  13: 'Em Desenvolvimento',
  14: 'Arquivados',
  16: 'Corrigido Dev',
  17: 'Testado com Erro',
}

export const departamentoColors: Record<string, string> = {
  Suporte: 'bg-blue-500/20 text-blue-400',
  Fiscal: 'bg-amber-500/20 text-amber-400',
  Financeiro: 'bg-green-500/20 text-green-400',
  Comercial: 'bg-purple-500/20 text-purple-400',
  Certificado: 'bg-orange-500/20 text-orange-400',
  CS: 'bg-cyan-500/20 text-cyan-400',
  Instalação: 'bg-pink-500/20 text-pink-400',
  Treinamento: 'bg-indigo-500/20 text-indigo-400',
  Técnico: 'bg-red-500/20 text-red-400',
}
