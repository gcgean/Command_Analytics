import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import clsx from 'clsx'
import {
  RefreshCw, Loader2, Star, Search, MoreVertical, AlertTriangle,
  Code2, FlaskConical, CheckCircle2, XCircle, History, UserPlus, Lightbulb, Pencil, Plus, FileText, Copy, Info, ScrollText, CheckCheck, Paperclip, Bug, Archive, ArchiveRestore, Link2, ExternalLink, FileCheck2,
} from 'lucide-react'
import { api, statusAtendimentoLabel } from '../../services/api'
import { usePermissions } from '../../contexts/PermissionsContext'
import { useToast } from '../../components/ui/Toast'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { LancamentoSolicitacao, type PrefillSolicitacao } from './LancamentoSolicitacao'
import { PainelDesempenhoDev } from './PainelDesempenhoDev'
import { PainelPendentesTecnico } from './PainelPendentesTecnico'
import { AuditoriaTimeline } from '../../components/ui/AuditoriaTimeline'
import type { ClienteAnexo, Projeto, Solicitacao, SolicitacaoPendenteAtualizacao, Usuario } from '../../types'

type Aba = 'suporte' | 'finalizadas' | 'pendentes' | 'desempenho' | 'arquivadas' | 'canceladas' | 'por-tecnico'

// Mesmos códigos do Delphi (UMapaAtendimentos.pas). Não existe status 15.
const S = {
  EM_ATENDIMENTO: 2,
  AGUARDANDO_ANALISE_DEV: 4,
  EM_DESENVOLVIMENTO: 13,
  AGUARDANDO_TESTES: 9,
  EM_TESTES: 10,
  TESTADO_OK: 11,
  CORRIGIDO_DEV: 16,
  TESTADO_COM_ERRO: 17,
  ARQUIVADO: 14,
  CONCLUIDO: 7,
  CANCELADO: 8,
} as const

// Ordem fixa do resumo de totalizadores — segue a sequência do fluxo (fila → desenvolvimento →
// testes → resultado), não a ordem em que os status aparecem nos dados carregados.
const ORDEM_STATUS_RESUMO = [1, 3, S.EM_ATENDIMENTO, 6, S.AGUARDANDO_ANALISE_DEV, S.EM_DESENVOLVIMENTO, S.AGUARDANDO_TESTES, S.EM_TESTES, S.TESTADO_OK, S.CORRIGIDO_DEV, S.TESTADO_COM_ERRO]

// Rótulo do status 2 só nesta tela — no resto do sistema (Atendimentos geral, dashboards) esse
// status representa "técnico atendendo agora", e mudar o rótulo global misrepresentaria isso lá.
// Aqui, no contexto do backlog de dev, "Aguardando Desenvolvimento" é o que faz sentido.
const ROTULO_STATUS: Record<number, string> = {
  ...statusAtendimentoLabel,
  [S.EM_ATENDIMENTO]: 'Aguardando Desenvolvimento',
  // No plural ("Arquivados") o rótulo do card fica estranho: cada card é uma solicitação.
  [S.ARQUIVADO]: 'Arquivada',
}

// Cor sólida e única por status — nada de tons repetidos nem de translúcido apagado, cada etapa
// precisa ser reconhecível de longe. A família de cor ainda dá uma pista do sentido geral
// (âmbares/amarelo/laranja = aguardando algo, azuis/roxo = em progresso, verde = positivo,
// vermelho = problema), mas o tom em si nunca se repete entre status diferentes.
const CORES_ETAPA: Record<number, string> = {
  1: 'bg-slate-500 text-white', // Em Fila
  3: 'bg-cyan-600 text-white', // Aguardando Cliente
  4: 'bg-orange-600 text-white', // Aguardando Análise Dev
  6: 'bg-yellow-500 text-slate-900', // Aguardando Procedimento
  // Paleta customizada pedida pelo usuário (nomes das cores conforme o próprio pediu):
  2: 'bg-[#707070] text-white', // Aguardando Desenvolvimento — cinza
  13: 'bg-[#292566] text-white', // Em Desenvolvimento — azul mar
  9: 'bg-[#3E97AF] text-white', // Aguardando Testes — azul ciano
  10: 'bg-[#2E4053] text-white', // Em Testes — azul mediterrâneo
  11: 'bg-[#00473E] text-white', // Testado OK — verde floresta
  17: 'bg-[#C1272D] text-white', // Testado com Erro — vermelho telha
  16: 'bg-[#5C7A36] text-white', // Corrigido pelo Dev — verde folha
  7: 'bg-[#00473E] text-white', // Concluído (aba Finalizadas) — verde floresta, igual Testado OK
  14: 'bg-[#6B4F3A] text-white', // Arquivada (aba Arquivadas) — marrom, fora do fluxo ativo
  8: 'bg-[#7A1F1F] text-white', // Cancelado (só aparece na busca pelo nº do protocolo) — vinho
}

// Mesma família de cor de CORES_ETAPA, só que como texto legível sobre o card branco — usado no
// nome do cliente, número do ticket e nome da etapa, pra tudo isso "acompanhar" a cor do status.
const TEXTO_ETAPA: Record<number, string> = {
  1: 'text-slate-600 dark:text-slate-400',
  3: 'text-cyan-700 dark:text-cyan-400',
  4: 'text-orange-700 dark:text-orange-400',
  6: 'text-yellow-700 dark:text-yellow-500',
  2: 'text-[#707070] dark:text-[#b0b0b0]', // cinza
  13: 'text-[#292566] dark:text-[#8886c4]', // azul mar
  9: 'text-[#2f7488] dark:text-[#7fc3d6]', // azul ciano
  10: 'text-[#2E4053] dark:text-[#96a5b2]', // azul mediterrâneo
  11: 'text-[#00473E] dark:text-[#4fbfae]', // verde floresta
  17: 'text-[#C1272D] dark:text-[#f28c8f]', // vermelho telha
  16: 'text-[#5C7A36] dark:text-[#a3c47c]', // verde folha
  7: 'text-[#00473E] dark:text-[#4fbfae]', // Concluído — igual Testado OK
  14: 'text-[#6B4F3A] dark:text-[#c2a288]', // Arquivada — marrom
  8: 'text-[#7A1F1F] dark:text-[#e08a8a]', // Cancelado — vinho
}

// Cards encerrados que só chegam à aba Suporte pela busca do nº do protocolo: são só consulta.
const STATUS_ENCERRADOS: number[] = [S.CONCLUIDO, S.CANCELADO]

function EtapaBadge({ status, className }: { status: number; className?: string }) {
  return (
    <span className={clsx(
      'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap',
      CORES_ETAPA[status] ?? 'bg-slate-500 text-white',
      className
    )}>
      {ROTULO_STATUS[status] ?? status}
    </span>
  )
}

function hojeISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function formatarDataHora(valor: string | null): string {
  if (!valor) return '—'
  const d = new Date(valor)
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

const CHAVE_FILTRO_ETAPA = 'mapaSolicitacoes:filtroEtapa'
const CHAVE_FILTRO_TECNICO = 'mapaSolicitacoes:filtroTecnicoId'
const CHAVE_FILTRO_DEV = 'mapaSolicitacoes:filtroDesenvolvedorId'
const CHAVE_FILTRO_PROJETO = 'mapaSolicitacoes:filtroProjetoId'

function lerFiltroSalvo(chave: string): string[] {
  try {
    const raw = localStorage.getItem(chave)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.map(String) : []
  } catch {
    return []
  }
}

function salvarFiltro(chave: string, valores: string[]): void {
  try {
    valores.length ? localStorage.setItem(chave, JSON.stringify(valores)) : localStorage.removeItem(chave)
  } catch {
    /* ignora — filtro só deixa de persistir, tela continua funcionando */
  }
}

/**
 * Miniaturas dos anexos da solicitação, com ampliação ao clicar. O download exige token, então
 * cada arquivo vira um object URL — revogados ao desmontar pra não vazar memória.
 */
function GaleriaAnexos({ registroId }: { registroId: number }) {
  const [itens, setItens] = useState<ClienteAnexo[]>([])
  const [carregando, setCarregando] = useState(true)
  const [urls, setUrls] = useState<Record<number, string>>({})
  const [ampliado, setAmpliado] = useState<ClienteAnexo | null>(null)
  const criadas = useRef<string[]>([])

  useEffect(() => {
    let ativo = true
    setCarregando(true)
    api
      .listAnexos({ tabela: 'atendimentos', registroId })
      .then((lista) => {
        if (!ativo) return
        setItens(lista)
        setCarregando(false)
        // Baixa só o que dá pra exibir embutido; o resto fica como chip de download.
        for (const anexo of lista) {
          if (!/^(image|video|audio)\//.test(anexo.mimeType) && anexo.mimeType !== 'application/pdf') continue
          api
            .getAnexoBlob(anexo.id, { download: false })
            .then((blob) => {
              if (!ativo) return
              const url = URL.createObjectURL(blob)
              criadas.current.push(url)
              setUrls((u) => ({ ...u, [anexo.id]: url }))
            })
            .catch(() => {})
        }
      })
      .catch(() => {
        if (!ativo) return
        setItens([])
        setCarregando(false)
      })
    return () => {
      ativo = false
    }
  }, [registroId])

  useEffect(
    () => () => {
      for (const url of criadas.current) URL.revokeObjectURL(url)
      criadas.current = []
    },
    []
  )

  if (carregando) return <p className="text-slate-500">Carregando anexos...</p>
  if (!itens.length) return null

  const conteudoAmpliado = (anexo: ClienteAnexo) => {
    const url = urls[anexo.id]
    if (!url) return <p className="text-slate-500 text-sm">Carregando arquivo...</p>
    if (anexo.mimeType.startsWith('image/')) {
      return <img src={url} alt={anexo.originalName} className="max-w-full max-h-[75vh] mx-auto rounded-lg" />
    }
    if (anexo.mimeType.startsWith('video/')) {
      return <video src={url} controls className="max-w-full max-h-[75vh] mx-auto rounded-lg" />
    }
    if (anexo.mimeType.startsWith('audio/')) return <audio src={url} controls className="w-full" />
    return <iframe title={anexo.originalName} src={url} className="w-full h-[75vh] rounded-lg border border-slate-200 dark:border-slate-700" />
  }

  return (
    <div>
      <p className="text-slate-500 mb-1.5">Anexos ({itens.length})</p>
      <div className="flex flex-wrap gap-2">
        {itens.map((anexo) => {
          const url = urls[anexo.id]
          const ehImagem = anexo.mimeType.startsWith('image/')
          return (
            <button
              key={anexo.id}
              type="button"
              onClick={() => setAmpliado(anexo)}
              title={anexo.originalName}
              className="w-24 h-24 rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-900 hover:border-blue-500 hover:shadow-md transition-all flex flex-col items-center justify-center gap-1 p-1"
            >
              {ehImagem && url ? (
                <img src={url} alt={anexo.originalName} className="w-full h-full object-cover" />
              ) : (
                <>
                  <Paperclip size={18} className="text-slate-400" />
                  <span className="text-[9px] text-slate-500 line-clamp-2 text-center leading-tight px-0.5">
                    {anexo.originalName}
                  </span>
                </>
              )}
            </button>
          )
        })}
      </div>

      <Modal
        isOpen={!!ampliado}
        onClose={() => setAmpliado(null)}
        title={ampliado?.originalName || 'Anexo'}
        size="xl"
      >
        {ampliado && conteudoAmpliado(ampliado)}
      </Modal>
    </div>
  )
}

/** Dropdown com checkboxes — mesmo visual do Select do projeto, mas permite marcar mais de uma opção. */
function MultiSelectFiltro({
  placeholder, options, selecionados, onChange,
}: {
  placeholder: string
  options: Array<{ value: string; label: string }>
  selecionados: string[]
  onChange: (valores: string[]) => void
}) {
  const [aberto, setAberto] = useState(false)
  const [busca, setBusca] = useState('')
  const ref = useRef<HTMLDivElement | null>(null)

  // Sem acento e sem caixa: quem digita "tecnico" precisa achar "Técnico".
  const normalizar = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const filtradas = busca.trim()
    ? options.filter((o) => normalizar(o.label).includes(normalizar(busca.trim())))
    : options

  useEffect(() => {
    if (!aberto) return
    const fechar = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setAberto(false)
        setBusca('')
      }
    }
    document.addEventListener('click', fechar)
    return () => document.removeEventListener('click', fechar)
  }, [aberto])

  const toggle = (value: string) => {
    onChange(selecionados.includes(value) ? selecionados.filter((v) => v !== value) : [...selecionados, value])
  }

  const resumo =
    selecionados.length === 0
      ? placeholder
      : selecionados.length === 1
        ? (options.find((o) => o.value === selecionados[0])?.label ?? placeholder)
        : `${selecionados.length} selecionadas`

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => { setAberto((a) => !a); setBusca('') }}
        className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg px-3 py-2 text-sm w-full text-left flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors"
      >
        <span className={clsx('truncate', selecionados.length === 0 && 'text-slate-500')}>{resumo}</span>
        <span className="text-slate-400 flex-shrink-0">▾</span>
      </button>
      {aberto && (
        <div className="absolute z-40 mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-lg py-1">
          {/* A busca fica fora da área rolável pra não sumir ao descer a lista. */}
          <div className="px-2 pb-1">
            <input
              autoFocus
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Pesquisar..."
              className="w-full rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <div className="max-h-56 overflow-y-auto">
            {selecionados.length > 0 && (
              <button
                type="button"
                className="w-full text-left px-3 py-1.5 text-xs text-blue-600 dark:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-700"
                onClick={() => onChange([])}
              >
                Limpar seleção
              </button>
            )}
            {filtradas.length === 0 ? (
              <p className="px-3 py-2 text-xs text-slate-500">Nada encontrado.</p>
            ) : (
              filtradas.map((opt) => (
                <label key={opt.value} className="flex items-center gap-2 px-3 py-1.5 text-xs hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer">
                  <input type="checkbox" checked={selecionados.includes(opt.value)} onChange={() => toggle(opt.value)} />
                  <span className="text-slate-700 dark:text-slate-300">{opt.label}</span>
                </label>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export function MapaSolicitacoes() {
  const { can } = usePermissions()
  const podeAgir = can('solicitacoes-acoes')
  const { toast } = useToast()
  const location = useLocation()
  const navigate = useNavigate()

  const [aba, setAba] = useState<Aba>('suporte')
  const [itens, setItens] = useState<Solicitacao[]>([])
  const [loading, setLoading] = useState(true)
  const [busca, setBusca] = useState('')
  // Filtros de etapa/técnico/dev aceitam múltipla seleção e persistem entre visitas — evita
  // refiltrar toda vez que volta na tela.
  const [filtroEtapa, setFiltroEtapaState] = useState<string[]>(() => lerFiltroSalvo(CHAVE_FILTRO_ETAPA))
  const [filtroTecnicoId, setFiltroTecnicoIdState] = useState<string[]>(() => lerFiltroSalvo(CHAVE_FILTRO_TECNICO))
  const [filtroDesenvolvedorId, setFiltroDesenvolvedorIdState] = useState<string[]>(() => lerFiltroSalvo(CHAVE_FILTRO_DEV))
  const [filtroProjetoId, setFiltroProjetoIdState] = useState<string[]>(() => lerFiltroSalvo(CHAVE_FILTRO_PROJETO))
  const [filtroPrioritario, setFiltroPrioritario] = useState(false)
  const [modalDetalhes, setModalDetalhes] = useState<Solicitacao | null>(null)
  const [auditoriaItem, setAuditoriaItem] = useState<Solicitacao | null>(null)
  const [menuAberto, setMenuAberto] = useState<number | null>(null)

  const [dataInicio, setDataInicio] = useState(hojeISO())
  const [dataFim, setDataFim] = useState(hojeISO())

  const [devs, setDevs] = useState<Usuario[]>([])
  const [projetos, setProjetos] = useState<Projeto[]>([])
  const [modalLog, setModalLog] = useState<Solicitacao | null>(null)
  const [logLinhas, setLogLinhas] = useState<Array<{ obs: string; data: string; usuario: string | null }>>([])
  const [modalDev, setModalDev] = useState<Solicitacao | null>(null)
  // opcional: o campo pode ir vazio (mandar pra teste). Nos demais o motivo é obrigatório.
  const [modalJustificativa, setModalJustificativa] = useState<{ item: Solicitacao; status: number; titulo: string; opcional?: boolean } | null>(null)
  const [modalCancelar, setModalCancelar] = useState<Solicitacao | null>(null)
  const [modalArquivar, setModalArquivar] = useState<Solicitacao | null>(null)
  const [modalLinkPublico, setModalLinkPublico] = useState(false)
  // Seleção pra montar a nota de atualização. Vale em qualquer aba: o que vai pro cliente pode
  // misturar o que foi concluído agora com algo que já estava fechado antes.
  const [selecionados, setSelecionados] = useState<number[]>([])
  // Mesmo domínio de onde a tela está aberta: em produção vira controle.cilos.com.br/demanda, e
  // em teste local continua apontando pro ambiente certo sem precisar de configuração.
  const linkPublico = `${window.location.origin}/demanda`
  const [modalFinalizar, setModalFinalizar] = useState<Solicitacao | null>(null)
  const [texto, setTexto] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [lancamento, setLancamento] = useState<{ aberto: boolean; item: Solicitacao | null }>({ aberto: false, item: null })
  const [prefillIA, setPrefillIA] = useState<PrefillSolicitacao | null>(null)
  const [abriuPorFaltaDeProjeto, setAbriuPorFaltaDeProjeto] = useState(false)

  // Botão flutuante de Nova Solicitação: aparece só quando o botão do cabeçalho sai da tela.
  // Observa o próprio botão em vez do scroll, porque a rolagem acontece dentro do layout e não
  // na janela — ouvir window.scroll nunca dispararia.
  const botaoNovaRef = useRef<HTMLButtonElement | null>(null)
  const [mostrarNovaFlutuante, setMostrarNovaFlutuante] = useState(false)
  useEffect(() => {
    const alvo = botaoNovaRef.current
    if (!alvo) return
    const obs = new IntersectionObserver(([e]) => setMostrarNovaFlutuante(!e.isIntersecting))
    obs.observe(alvo)
    return () => obs.disconnect()
  }, [podeAgir])
  const [pendentes, setPendentes] = useState<SolicitacaoPendenteAtualizacao[]>([])
  const [modalNotas, setModalNotas] = useState(false)
  const [notasTexto, setNotasTexto] = useState('')
  const [carregandoNotas, setCarregandoNotas] = useState(false)

  // emSegundoPlano: depois de uma ação num card, busca de novo sem tirar a grade da tela. Os cards
  // são reconciliados por id, então só o que mudou é redesenhado — a rolagem e o resto ficam onde
  // estão. O spinner de tela cheia fica só pra troca de aba/filtro, quando a lista é outra mesmo.
  const carregar = useCallback((opcoes?: { emSegundoPlano?: boolean }) => {
    if (!opcoes?.emSegundoPlano) setLoading(true)
    if (aba === 'desempenho') {
      setLoading(false)
      return
    }

    if (aba === 'pendentes') {
      api
        .getPendentesAtualizacao({
          ...(busca.trim() ? { busca: busca.trim() } : {}),
          ...(filtroTecnicoId.length ? { tecnicoId: filtroTecnicoId.map(Number) } : {}),
          ...(filtroDesenvolvedorId.length ? { desenvolvedorId: filtroDesenvolvedorId.map(Number) } : {}),
          ...(filtroProjetoId.length ? { projetoId: filtroProjetoId.map(Number) } : {}),
          ...(filtroPrioritario ? { prioritario: true } : {}),
        })
        .then((res) => {
          setPendentes(res.data)
          setItens([])
          setLoading(false)
        })
        .catch((e: any) => {
          toast.error(e?.message || 'Falha ao carregar os clientes pendentes de atualização.')
          setLoading(false)
        })
      return
    }

    const filtrosComuns = {
      ...(busca.trim() ? { busca: busca.trim() } : {}),
      ...(filtroTecnicoId.length ? { tecnicoId: filtroTecnicoId.map(Number) } : {}),
      ...(filtroDesenvolvedorId.length ? { desenvolvedorId: filtroDesenvolvedorId.map(Number) } : {}),
      ...(filtroProjetoId.length ? { projetoId: filtroProjetoId.map(Number) } : {}),
      ...(filtroPrioritario ? { prioritario: true } : {}),
    }

    const req =
      aba === 'arquivadas'
      ? api.getSolicitacoesArquivadas(filtrosComuns)
      : aba === 'canceladas'
      ? api.getSolicitacoesCanceladas(dataInicio, dataFim, filtrosComuns)
      : aba === 'suporte'
        ? api.getSolicitacoesSuporte({
            ...(busca.trim() ? { busca: busca.trim() } : {}),
            // A etapa NÃO entra aqui de propósito: os totalizadores contam em cima desta lista,
            // e filtrar no servidor zeraria todos os outros, impedindo de clicar de um pro outro.
            // Com o backlog em ~200 registros, filtrar por etapa no cliente sai de graça.
            ...(filtroTecnicoId.length ? { tecnicoId: filtroTecnicoId.map(Number) } : {}),
            ...(filtroDesenvolvedorId.length ? { desenvolvedorId: filtroDesenvolvedorId.map(Number) } : {}),
            ...(filtroProjetoId.length ? { projetoId: filtroProjetoId.map(Number) } : {}),
            ...(filtroPrioritario ? { prioritario: true } : {}),
          })
        : api.getSolicitacoesFinalizadas(dataInicio, dataFim, {
            ...(busca.trim() ? { busca: busca.trim() } : {}),
            ...(filtroTecnicoId.length ? { tecnicoId: filtroTecnicoId.map(Number) } : {}),
            ...(filtroDesenvolvedorId.length ? { desenvolvedorId: filtroDesenvolvedorId.map(Number) } : {}),
            ...(filtroProjetoId.length ? { projetoId: filtroProjetoId.map(Number) } : {}),
            ...(filtroPrioritario ? { prioritario: true } : {}),
          })

    req
      .then((res) => {
        setItens(res.data)
        setLoading(false)
      })
      .catch((e: any) => {
        toast.error(e?.message || 'Falha ao carregar as solicitações.')
        setLoading(false)
      })
  }, [aba, busca, filtroTecnicoId, filtroDesenvolvedorId, filtroProjetoId, filtroPrioritario, dataInicio, dataFim, toast])

  const setFiltroEtapa = (v: string[]) => { setFiltroEtapaState(v); salvarFiltro(CHAVE_FILTRO_ETAPA, v) }
  const setFiltroTecnico = (v: string[]) => { setFiltroTecnicoIdState(v); salvarFiltro(CHAVE_FILTRO_TECNICO, v) }
  const setFiltroDesenvolvedor = (v: string[]) => { setFiltroDesenvolvedorIdState(v); salvarFiltro(CHAVE_FILTRO_DEV, v) }
  const setFiltroProjeto = (v: string[]) => { setFiltroProjetoIdState(v); salvarFiltro(CHAVE_FILTRO_PROJETO, v) }

  useEffect(() => {
    // Busca é digitada — espera o usuário parar antes de bater no servidor.
    const timer = setTimeout(carregar, busca ? 400 : 0)
    return () => clearTimeout(timer)
  }, [carregar, busca])

  useEffect(() => {
    api.getUsuarios().then((u) => setDevs(Array.isArray(u) ? u : [])).catch(() => setDevs([]))
    api.getProjetos().then(setProjetos).catch(() => setProjetos([]))
  }, [])

  // Chegando do assistente de IA com a solicitação já redigida: abre o formulário real com o
  // texto reescrito, pra pessoa conferir e salvar. Nada é gravado sem essa confirmação.
  useEffect(() => {
    const prefill = (location.state as any)?.criarSolicitacaoPrefill as PrefillSolicitacao | undefined
    if (prefill?.clienteId) {
      setPrefillIA(prefill)
      setLancamento({ aberto: true, item: null })
      navigate(location.pathname + location.search, { replace: true, state: null })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Fecha o menu de contexto ao clicar em qualquer lugar fora dele.
  const gridRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (menuAberto === null) return
    const fechar = () => setMenuAberto(null)
    document.addEventListener('click', fechar)
    return () => document.removeEventListener('click', fechar)
  }, [menuAberto])

  const executar = async (fn: () => Promise<any>, sucesso: string) => {
    setSalvando(true)
    try {
      await fn()
      toast.success(sucesso)
      carregar({ emSegundoPlano: true })
      return true
    } catch (e: any) {
      toast.error(e?.message || 'Não foi possível concluir a ação.')
      return false
    } finally {
      setSalvando(false)
    }
  }

  /**
   * Etapa não anda sem projeto (regra do backend). Em vez de deixar a chamada falhar e largar a
   * pessoa com um aviso pedindo pra abrir outra tela, já abre a solicitação no campo que falta.
   */
  const exigirProjeto = (item: Solicitacao): boolean => {
    if (item.projetoId) return true
    if (!podeAgir) {
      toast.error('Esta solicitação está sem projeto e você não tem permissão para informá-lo.')
      return false
    }
    toast.error('Informe o projeto desta solicitação para mudar a etapa.')
    setModalDetalhes(null)
    setMenuAberto(null)
    setAbriuPorFaltaDeProjeto(true)
    setLancamento({ aberto: true, item })
    return false
  }

  const mudarStatus = (item: Solicitacao, status: number, rotulo: string) => {
    if (!exigirProjeto(item)) return Promise.resolve(false)
    return executar(() => api.alterarStatusSolicitacao(item.id, status), `${rotulo} — #${item.id}`)
  }

  const alternarSelecao = (id: number) =>
    setSelecionados((atual) => (atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id]))

  const gerarNotasDaSelecao = async () => {
    if (!selecionados.length) return
    if (!window.confirm(
      `Gerar as notas de atualização de ${selecionados.length} solicitação(ões)?

` +
      'Elas ficam marcadas como já incluídas em nota.'
    )) return

    setModalNotas(true)
    setCarregandoNotas(true)
    try {
      const res = await api.gerarNotasAtualizacao(selecionados)
      setNotasTexto(res.texto)
      setSelecionados([])
      // Recarrega em segundo plano pro ícone de "nota gerada" aparecer nos cards.
      carregar({ emSegundoPlano: true })
    } catch (e: any) {
      toast.error(e?.message || 'Falha ao gerar as notas.')
      setNotasTexto('')
    } finally {
      setCarregandoNotas(false)
    }
  }

  const abrirLog = async (item: Solicitacao) => {
    setModalLog(item)
    setLogLinhas([])
    try {
      const res = await api.getSolicitacaoLog(item.id)
      setLogLinhas(res.data)
    } catch {
      toast.error('Falha ao carregar o log.')
    }
  }

  // Contam sempre a lista inteira (sem a etapa), pra os totalizadores continuarem mostrando o
  // panorama mesmo com uma etapa selecionada.
  const contagens = useMemo(() => {
    const porStatus: Record<number, number> = {}
    for (const i of itens) porStatus[i.status] = (porStatus[i.status] || 0) + 1
    return porStatus
  }, [itens])

  // Etapas que só aparecem quando pedidas (filtro de etapa, totalizador ou busca por cliente). Hoje:
  // Aguardando Análise Dev, cheia de card antigo do Delphi que entupiria "Todas as etapas".
  const ETAPAS_SO_SOB_DEMANDA = [S.AGUARDANDO_ANALISE_DEV] as number[]

  const itensVisiveis = useMemo(() => {
    if (aba !== 'suporte') return itens
    if (filtroEtapa.length) return itens.filter((i) => filtroEtapa.includes(String(i.status)))
    if (busca.trim()) return itens
    return itens.filter((i) => !ETAPAS_SO_SOB_DEMANDA.includes(Number(i.status)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itens, filtroEtapa, aba, busca])

  // "Todos" conta o que aparece sem filtro de etapa, não a carga inteira.
  const totalTodos = useMemo(
    () => (busca.trim() ? itens.length : itens.filter((i) => !ETAPAS_SO_SOB_DEMANDA.includes(Number(i.status))).length),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itens, busca]
  )

  // O menu é alto (~15 itens): abrindo pra baixo ele cobre os cards de baixo. Abre ao lado do
  // card e vira pro outro lado / pra cima quando não couber na janela.
  const [menuPos, setMenuPos] = useState<{ lado: 'esq' | 'dir'; ancorarEmbaixo: boolean }>({
    lado: 'dir',
    ancorarEmbaixo: false,
  })

  const abrirMenu = (e: React.MouseEvent<HTMLButtonElement>, id: number) => {
    e.stopPropagation()
    if (menuAberto === id) {
      setMenuAberto(null)
      return
    }
    const LARGURA_MENU = 224 // w-56
    const ALTURA_MENU = 470 // altura do menu cheio, com todas as ações
    const r = e.currentTarget.getBoundingClientRect()
    setMenuPos({
      lado: r.right + 8 + LARGURA_MENU <= window.innerWidth ? 'dir' : 'esq',
      ancorarEmbaixo: r.top + ALTURA_MENU > window.innerHeight,
    })
    setMenuAberto(id)
  }

  // 1 clique abre os detalhes, 2 cliques abrem a edição. O clique simples espera um pouco pra
  // não disparar junto com o duplo.
  const cliqueCard = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (cliqueCard.current) window.clearTimeout(cliqueCard.current)
    },
    []
  )

  const aoClicarCard = (item: Solicitacao) => {
    if (cliqueCard.current) window.clearTimeout(cliqueCard.current)
    cliqueCard.current = window.setTimeout(() => {
      cliqueCard.current = null
      setModalDetalhes(item)
    }, 220)
  }

  const abrirEdicao = (item: Solicitacao) => {
    setAbriuPorFaltaDeProjeto(false)
    setLancamento({ aberto: true, item })
  }

  const aoClicarDuasVezes = (item: Solicitacao) => {
    if (cliqueCard.current) {
      window.clearTimeout(cliqueCard.current)
      cliqueCard.current = null
    }
    // Sem permissão de ação (ou card já encerrado) não há o que editar — mostra os detalhes.
    if (!podeAgir || STATUS_ENCERRADOS.includes(Number(item.status))) {
      setModalDetalhes(item)
      return
    }
    setModalDetalhes(null)
    abrirEdicao(item)
  }

  const alternarEtapa = (st: number) => {
    const valor = String(st)
    // Clicar na etapa já selecionada sozinha volta pra "todos".
    setFiltroEtapa(filtroEtapa.length === 1 && filtroEtapa[0] === valor ? [] : [valor])
  }

  const acoesDoCard = (item: Solicitacao) => {
    const base = [
      { label: 'Exibir Detalhes', icon: <Info size={13} />, onClick: () => setModalDetalhes(item), sempre: true },
      { label: 'Consultar Log', icon: <History size={13} />, onClick: () => abrirLog(item), sempre: true },
      { label: 'Histórico de Auditoria', icon: <ScrollText size={13} />, onClick: () => setAuditoriaItem(item), sempre: true },
    ]
    if (!podeAgir) return base
    // Concluído/cancelado achado pelo nº do protocolo: só consulta, nada de mudar etapa daqui.
    if ((aba === 'suporte' || aba === 'canceladas') && STATUS_ENCERRADOS.includes(Number(item.status))) return base

    // Na aba Arquivadas a única ação de fluxo é voltar o card pro backlog — o resto do menu
    // (mudar etapa, finalizar) só confundiria quem está revisando o que foi engavetado.
    if (aba === 'arquivadas') {
      return [
        {
          label: 'Desarquivar',
          icon: <ArchiveRestore size={13} />,
          onClick: () => executar(() => api.desarquivarSolicitacao(item.id), `Solicitação #${item.id} desarquivada`),
          destaque: true,
        },
        // Arquivar é "por enquanto não"; revisando a gaveta é que se decide que não vai ser feito
        // mesmo — então cancelar precisa estar à mão aqui, sem ter que desarquivar antes.
        { label: 'Cancelar Atendimento', icon: <XCircle size={13} />, onClick: () => { setTexto(''); setModalCancelar(item) }, perigo: true },
        ...base,
      ]
    }

    return [
      {
        label: 'Marcar como Finalizado',
        icon: <CheckCheck size={13} />,
        onClick: () => { setTexto(item.solucao ?? ''); setModalFinalizar(item) },
        destaque: true,
      },
      { label: 'Alterar / Finalizar', icon: <Pencil size={13} />, onClick: () => abrirEdicao(item) },
      { label: 'Vincular Dev', icon: <UserPlus size={13} />, onClick: () => setModalDev(item) },
      // Destinos de etapa: todos disponíveis a partir de qualquer etapa (avançar ou voltar), menos a
      // atual. Os que pedem texto abrem a janela de observação antes de gravar.
      ...([
        { status: 1, label: 'Em Fila', icon: <History size={13} />, onClick: () => mudarStatus(item, 1, 'Em Fila') },
        { status: 3, label: 'Aguardando Cliente', icon: <Info size={13} />, onClick: () => mudarStatus(item, 3, 'Aguardando Cliente') },
        { status: 6, label: 'Aguardando Procedimento', icon: <ScrollText size={13} />, onClick: () => mudarStatus(item, 6, 'Aguardando Procedimento do Suporte') },
        { status: S.EM_DESENVOLVIMENTO, label: 'Em Desenvolvimento', icon: <Code2 size={13} />, onClick: () => mudarStatus(item, S.EM_DESENVOLVIMENTO, 'Em Desenvolvimento') },
      ] as const).filter((acao) => acao.status !== Number(item.status)),
      ...(Number(item.status) !== S.AGUARDANDO_TESTES ? [{ label: 'Aguardando Testes', icon: <FlaskConical size={13} />, onClick: () => { if (!exigirProjeto(item)) return; setTexto(''); setModalJustificativa({ item, status: S.AGUARDANDO_TESTES, titulo: 'Enviar para testes — observação para o teste', opcional: true }) } }] : []),
      ...(Number(item.status) !== S.AGUARDANDO_ANALISE_DEV ? [{ label: 'Aguardando Análise Dev', icon: <AlertTriangle size={13} />, onClick: () => mudarStatus(item, S.AGUARDANDO_ANALISE_DEV, 'Aguardando Análise do Dev') }] : []),
      ...(Number(item.status) !== S.EM_TESTES ? [{ label: 'Em Testes', icon: <FlaskConical size={13} />, onClick: () => mudarStatus(item, S.EM_TESTES, 'Em Testes') }] : []),
      ...(Number(item.status) !== S.TESTADO_COM_ERRO ? [{ label: 'Testado com Erro', icon: <XCircle size={13} />, onClick: () => { if (!exigirProjeto(item)) return; setTexto(''); setModalJustificativa({ item, status: S.TESTADO_COM_ERRO, titulo: 'Motivo do erro' }) } }] : []),
      ...(Number(item.status) !== S.CORRIGIDO_DEV ? [{ label: 'Corrigido pelo Dev', icon: <Code2 size={13} />, onClick: () => { if (!exigirProjeto(item)) return; setTexto(''); setModalJustificativa({ item, status: S.CORRIGIDO_DEV, titulo: 'Observação da correção' }) } }] : []),
      ...(Number(item.status) !== S.TESTADO_OK ? [{ label: 'Testado OK', icon: <CheckCircle2 size={13} />, onClick: () => mudarStatus(item, S.TESTADO_OK, 'Testado OK') }] : []),
      ...(Number(item.status) !== S.EM_ATENDIMENTO ? [{ label: 'Voltar p/ Aguardando Desenvolvimento', icon: <RefreshCw size={13} />, onClick: () => { if (!exigirProjeto(item)) return; setTexto(''); setModalJustificativa({ item, status: S.EM_ATENDIMENTO, titulo: 'Voltar para o desenvolvimento — por que está voltando?' }) } }] : []),
      {
        label: item.prioritario === 'S' ? 'Remover Prioritário' : 'Marcar como Prioritário',
        icon: <Star size={13} />,
        onClick: () => executar(() => api.togglePrioritarioSolicitacao(item.id), 'Prioridade atualizada'),
      },
      {
        label: item.somenteOrientacao === 'S' ? 'Remover Somente Orientação' : 'Somente Orientação',
        icon: <Lightbulb size={13} />,
        onClick: () => executar(() => api.toggleOrientacaoSolicitacao(item.id), 'Orientação atualizada'),
      },
      ...(item.notaGeradaEm
        ? [{
            label: 'Desfazer nota de atualização',
            icon: <FileCheck2 size={13} />,
            onClick: () => executar(() => api.desfazerNotaAtualizacao(item.id), `#${item.id} liberada para entrar em nota de novo`),
          }]
        : []),
      { label: 'Arquivar', icon: <Archive size={13} />, onClick: () => { setTexto(''); setModalArquivar(item) } },
      { label: 'Cancelar Atendimento', icon: <XCircle size={13} />, onClick: () => { setTexto(''); setModalCancelar(item) }, perigo: true },
      ...base,
    ]
  }

  return (
    // pb-24: espaço no fim da página do tamanho dos botões flutuantes (Nova Solicitação e IA),
    // pra eles não ficarem por cima dos últimos cards quando a lista chega no fim.
    <div className="space-y-5 pb-24">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Mapa de Solicitações</h1>
          <p className="text-slate-600 dark:text-slate-400 text-sm mt-1">
            {loading ? 'Carregando...' : `${itensVisiveis.length} solicitação(ões) — o que cada cliente pediu e em que etapa está`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="btn-secondary flex items-center gap-2"
            onClick={() => setModalLinkPublico(true)}
            title="Link para o cliente enviar demandas"
          >
            <Link2 size={16} /> Link do cliente
          </button>
          <button className="btn-secondary flex items-center gap-2" onClick={() => carregar()} disabled={loading}>
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Atualizar
          </button>
          {podeAgir && (
            <button ref={botaoNovaRef} className="btn-primary flex items-center gap-2" onClick={() => setLancamento({ aberto: true, item: null })}>
              <Plus size={16} /> Nova Solicitação
            </button>
          )}
        </div>
      </div>

      {/* Em Finalizadas tudo é "Concluído", então contar por etapa daria só zeros — ali o resumo é
          por projeto, que é a dimensão que informa algo. Clicar filtra, igual ao de etapas. */}
      {aba === 'finalizadas' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
          <button
            type="button"
            onClick={() => setFiltroProjeto([])}
            title="Mostrar todos os projetos"
            className={clsx(
              'relative overflow-hidden rounded-xl border bg-white dark:bg-slate-800 pl-3 pr-2 py-2 text-left transition-all hover:shadow-md',
              filtroProjetoId.length === 0
                ? 'border-blue-500 dark:border-blue-400 ring-1 ring-blue-500 dark:ring-blue-400 shadow-sm'
                : 'border-slate-200 dark:border-slate-700'
            )}
          >
            <span className="absolute inset-y-0 left-0 w-1 bg-blue-600" />
            <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 truncate">Todos</p>
            <p className="text-xl font-bold leading-tight text-blue-600 dark:text-blue-400">{itens.length}</p>
          </button>

          {projetos.map((proj) => {
            const qtd = itens.filter((i) => i.projetoId === proj.id).length
            const ativo = filtroProjetoId.includes(String(proj.id))
            return (
              <button
                key={proj.id}
                type="button"
                onClick={() =>
                  setFiltroProjeto(
                    filtroProjetoId.length === 1 && filtroProjetoId[0] === String(proj.id) ? [] : [String(proj.id)]
                  )
                }
                title={ativo ? `Remover filtro: ${proj.nome}` : `Filtrar por ${proj.nome}`}
                className={clsx(
                  'relative overflow-hidden rounded-xl border bg-white dark:bg-slate-800 pl-3 pr-2 py-2 text-left transition-all hover:shadow-md hover:opacity-100',
                  ativo
                    ? 'border-blue-500 dark:border-blue-400 ring-1 ring-blue-500 dark:ring-blue-400 shadow-sm'
                    : qtd === 0
                      ? 'border-slate-100 dark:border-slate-700/60 opacity-50'
                      : 'border-slate-200 dark:border-slate-700 shadow-sm'
                )}
              >
                <span className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: proj.cor || '#64748b' }} />
                <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 truncate">
                  {proj.nome}
                </p>
                <p className="text-xl font-bold leading-tight text-slate-700 dark:text-slate-300">{qtd}</p>
              </button>
            )
          })}
        </div>
      )}

      {/* Resumo por etapa — sempre todas, na mesma ordem, mesmo com contagem zero. Clicar filtra.
          Escondido em "Clientes a atualizar": lá a lista não é por etapa. */}
      <div
        hidden={aba === 'pendentes' || aba === 'desempenho' || aba === 'por-tecnico' || aba === 'finalizadas' || aba === 'arquivadas' || aba === 'canceladas'}
        className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-12 gap-2"
      >
        <button
          type="button"
          onClick={() => setFiltroEtapa([])}
          title="Mostrar todas as etapas"
          className={clsx(
            'relative overflow-hidden rounded-xl border bg-white dark:bg-slate-800 pl-3 pr-2 py-2 text-left transition-all hover:shadow-md',
            filtroEtapa.length === 0
              ? 'border-blue-500 dark:border-blue-400 ring-1 ring-blue-500 dark:ring-blue-400 shadow-sm'
              : 'border-slate-200 dark:border-slate-700'
          )}
        >
          <span className="absolute inset-y-0 left-0 w-1 bg-blue-600" />
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 truncate">
            Todos
          </p>
          <p className="text-xl font-bold leading-tight text-blue-600 dark:text-blue-400">{totalTodos}</p>
        </button>

        {ORDEM_STATUS_RESUMO.map((st) => {
          const qtd = contagens[st] ?? 0
          const corFundo = (CORES_ETAPA[st] ?? 'bg-slate-500 text-white').split(' ')[0]
          const ativo = filtroEtapa.includes(String(st))
          return (
            <button
              key={st}
              type="button"
              onClick={() => alternarEtapa(st)}
              title={ativo ? `Remover filtro: ${ROTULO_STATUS[st]}` : `Filtrar por ${ROTULO_STATUS[st]}`}
              className={clsx(
                'relative overflow-hidden rounded-xl border bg-white dark:bg-slate-800 pl-3 pr-2 py-2 text-left transition-all hover:shadow-md hover:opacity-100',
                ativo
                  ? 'border-blue-500 dark:border-blue-400 ring-1 ring-blue-500 dark:ring-blue-400 shadow-sm'
                  : qtd === 0
                    ? 'border-slate-100 dark:border-slate-700/60 opacity-50'
                    : 'border-slate-200 dark:border-slate-700 shadow-sm'
              )}
            >
              <span className={clsx('absolute inset-y-0 left-0 w-1', corFundo)} />
              <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 truncate">
                {ROTULO_STATUS[st]}
              </p>
              <p className={clsx('text-xl font-bold leading-tight', TEXTO_ETAPA[st] ?? 'text-slate-700 dark:text-slate-300')}>
                {qtd}
              </p>
            </button>
          )
        })}
      </div>

      {/* Abas */}
      <div className="flex gap-1 border-b border-slate-200 dark:border-slate-700">
        {([
          ['suporte', 'Backlog de Desenvolvimento'],
          ['finalizadas', 'Solicitações finalizadas'],
          ['pendentes', 'Clientes a atualizar'],
          ['arquivadas', 'Arquivadas'],
          ['canceladas', 'Canceladas'],
          ['desempenho', 'Desempenho do Dev'],
          ['por-tecnico', 'Pendentes por técnico'],
        ] as Array<[Aba, string]>).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setAba(id)}
            className={clsx(
              'px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors',
              aba === id
                ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Filtros da aba — Metas tem os próprios (período, dev, projeto), então some aqui. */}
      <div className="flex flex-wrap gap-3 items-end">
        <div className="w-72">
          <Input
            placeholder={aba === 'suporte' ? 'Pesquisar por cliente ou nº do protocolo...' : 'Pesquisar por cliente...'}
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            icon={<Search className="w-4 h-4" />}
          />
        </div>
        {(aba === 'finalizadas' || aba === 'canceladas') && (
          <>
            <div>
              <label className="block text-xs text-slate-500 mb-1">De</label>
              <input type="date" className="input-field w-auto" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Até</label>
              <input type="date" className="input-field w-auto" value={dataFim} onChange={(e) => setDataFim(e.target.value)} />
            </div>

          </>
        )}
        {/* Etapa só faz sentido no backlog — na aba de finalizadas tudo é "Concluído". */}
        {aba === 'suporte' && (
            <div className="w-52">
              <MultiSelectFiltro
                placeholder="Todas as etapas"
                selecionados={filtroEtapa}
                onChange={setFiltroEtapa}
                options={[
                  { value: String(S.EM_DESENVOLVIMENTO), label: 'Em Desenvolvimento' },
                  { value: '1', label: 'Em Fila' },
                  { value: String(S.EM_ATENDIMENTO), label: 'Aguardando Desenvolvimento' },
                  { value: '3', label: 'Aguardando Cliente' },
                  { value: '6', label: 'Aguardando Procedimento' },
                  { value: String(S.AGUARDANDO_TESTES), label: 'Aguardando Testes' },
                  { value: String(S.EM_TESTES), label: 'Em Testes' },
                  { value: String(S.TESTADO_OK), label: 'Testado OK' },
                  { value: String(S.CORRIGIDO_DEV), label: 'Corrigido pelo Dev' },
                  { value: String(S.TESTADO_COM_ERRO), label: 'Testado com Erro' },
                  { value: String(S.AGUARDANDO_ANALISE_DEV), label: 'Aguardando Análise Dev' },
                ]}
              />
            </div>
          )}
            <div className="w-52">
              <MultiSelectFiltro
                placeholder="Todos os técnicos"
                selecionados={filtroTecnicoId}
                onChange={setFiltroTecnico}
                options={devs.map((d) => ({ value: String(d.id), label: d.nome || d.nomeUsu || '' }))}
              />
            </div>
            <div className="w-52">
              <MultiSelectFiltro
                placeholder="Todos os desenvolvedores"
                selecionados={filtroDesenvolvedorId}
                onChange={setFiltroDesenvolvedor}
                options={devs.map((d) => ({ value: String(d.id), label: d.nome || d.nomeUsu || '' }))}
              />
            </div>
            <div className="w-52">
              <MultiSelectFiltro
                placeholder="Todos os projetos"
                selecionados={filtroProjetoId}
                onChange={setFiltroProjeto}
                options={projetos.map((p) => ({ value: String(p.id), label: p.nome }))}
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 px-1 h-[38px]">
              <input type="checkbox" checked={filtroPrioritario} onChange={(e) => setFiltroPrioritario(e.target.checked)} />
              Só prioritárias e bugs
            </label>
      </div>

      {aba === 'desempenho' && <PainelDesempenhoDev rotuloStatus={ROTULO_STATUS} />}
      {aba === 'por-tecnico' && <PainelPendentesTecnico rotuloStatus={ROTULO_STATUS} />}

      {/* Clientes a atualizar — tabela, porque o que importa aqui é comparar versões, não o kanban */}
      {aba === 'pendentes' && (
        <div>
          {loading ? (
            <div className="flex items-center justify-center h-40 text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin mr-3" /> Verificando versões...
            </div>
          ) : pendentes.length === 0 ? (
            <div className="text-center py-12 text-slate-500">
              <p className="font-medium">Nenhum cliente pendente de atualização.</p>
              <p className="text-sm mt-1">
                Aparecem aqui os clientes que pediram algo já entregue numa versão, mas que continuam
                rodando uma versão anterior a ela.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-left">
                  <tr className="text-xs uppercase text-slate-500">
                    <th className="px-3 py-2">Cliente</th>
                    <th className="px-3 py-2">Solicitação</th>
                    <th className="px-3 py-2">Projeto</th>
                    <th className="px-3 py-2">Quem lançou</th>
                    <th className="px-3 py-2">Versão do cliente</th>
                    <th className="px-3 py-2">Entregue na versão</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                  {pendentes.map((p) => (
                    <tr
                      key={`${p.id}-${p.sistema}`}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                      onClick={() => setModalDetalhes(p)}
                    >
                      <td className="px-3 py-2">
                        <p className="font-medium text-slate-800 dark:text-slate-200">{p.clienteNome}</p>
                        {p.clienteCnpj && <p className="text-xs text-slate-500">CNPJ {p.clienteCnpj}</p>}
                        {p.pastaCliente && (
                          <p className="text-[11px] text-slate-400 break-all" title="Pasta de onde veio a versão comparada">
                            📁 {p.pastaCliente}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-400">#{p.id}</td>
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-400">
                        {p.projetoNome} <span className="text-slate-400">· {p.sistemaLabel}</span>
                      </td>
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{p.tecnicoNome ?? '—'}</td>
                      <td className="px-3 py-2">
                        <span className="badge bg-red-500/15 text-red-600 dark:text-red-400">{p.versaoInstalada}</span>
                      </td>
                      <td className="px-3 py-2">
                        <span className="badge bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                          {p.versaoEntrega}
                        </span>
                        {p.dataEntrega && (
                          <span className="ml-2 text-xs text-slate-400">
                            {new Date(p.dataEntrega).toLocaleDateString('pt-BR')}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Barra da seleção — só aparece quando há algo marcado, pra não ocupar espaço à toa. */}
      {selecionados.length > 0 && aba !== 'pendentes' && aba !== 'desempenho' && (
        <div className="sticky top-2 z-30 flex flex-wrap items-center gap-3 rounded-xl border border-blue-200 dark:border-blue-500/40 bg-blue-50 dark:bg-blue-500/10 px-4 py-2.5 shadow-sm">
          <span className="text-sm font-medium text-blue-800 dark:text-blue-300">
            {selecionados.length} solicitação(ões) selecionada(s)
          </span>
          <button className="btn-primary flex items-center gap-2 !py-1.5" onClick={gerarNotasDaSelecao}>
            <FileText size={14} /> Gerar notas de atualização
          </button>
          <button className="text-sm text-slate-600 dark:text-slate-400 hover:underline" onClick={() => setSelecionados([])}>
            Limpar seleção
          </button>
        </div>
      )}

      {/* Grade de cards — largura cheia; detalhes agora vivem no menu de cada card */}
      <div ref={gridRef} hidden={aba === 'pendentes' || aba === 'desempenho' || aba === 'por-tecnico'}>
        {loading ? (
          <div className="flex items-center justify-center h-40 text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin mr-3" /> Carregando solicitações...
          </div>
        ) : itensVisiveis.length === 0 ? (
          <div className="card text-center py-12 text-sm text-slate-500">Nenhuma solicitação nesta aba.</div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2">
            {itensVisiveis.map((item) => {
              const acoes = acoesDoCard(item)
              return (
                <div
                  key={item.id}
                  className={clsx(
                    'group relative h-full rounded-lg',
                    selecionados.includes(item.id) && 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-slate-900'
                  )}
                >
                  {/* Fora do card clicável: marcar não pode abrir os detalhes. Fica escondido até
                      passar o mouse, a menos que já haja seleção — aí some a caça ao checkbox. */}
                  <label
                    className={clsx(
                      'absolute -top-1.5 -left-1.5 z-20 w-5 h-5 rounded-md border bg-white dark:bg-slate-800 flex items-center justify-center cursor-pointer shadow-sm transition-opacity',
                      selecionados.includes(item.id) || selecionados.length > 0
                        ? 'opacity-100 border-blue-500'
                        : 'opacity-0 group-hover:opacity-100 border-slate-300 dark:border-slate-600'
                    )}
                    title="Selecionar para a nota de atualização"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      className="accent-blue-600 w-3.5 h-3.5 cursor-pointer"
                      checked={selecionados.includes(item.id)}
                      onChange={() => alternarSelecao(item.id)}
                    />
                  </label>
                  {/* Tooltip com a reclamação — mesma informação do "Exibir Detalhes", só que ao passar o mouse.
                      Escondido enquanto o menu de ações deste card está aberto, pra não sobrepor os itens. */}
                  {menuAberto !== item.id && (
                    <div className="pointer-events-none absolute left-0 bottom-full z-20 mb-1 w-64 max-h-56 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-lg p-2.5 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-opacity">
                      <p className="text-[10px] text-slate-500 mb-1">
                        Início: {formatarDataHora(item.dataAtendimento ?? item.dataAbertura)}
                        {item.diasParado > 0 && ` · ${item.diasParado} dia(s)`}
                      </p>
                      <p className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 mb-0.5">Reclamação</p>
                      <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap line-clamp-6">
                        {item.observacoes?.trim() || '—'}
                      </p>
                    </div>
                  )}

                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => aoClicarCard(item)}
                    onDoubleClick={() => aoClicarDuasVezes(item)}
                    onKeyDown={(e) => { if (e.key === 'Enter') setModalDetalhes(item) }}
                    title="1 clique: detalhes · 2 cliques: editar"
                    className="h-full flex flex-col cursor-pointer rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden group-hover:border-slate-300 dark:group-hover:border-slate-600 transition-colors"
                  >
                  {/* Todas as linhas abaixo reservam espaço mesmo vazias: sem isso cada card tinha a
                      altura do que tinha preenchido (projeto, curva, nome em 2 linhas) e a grade ficava torta. */}
                  <div className="p-1.5 flex-1">
                    <div className="flex items-start justify-between gap-1">
                      <p
                        className="text-[10px] font-bold uppercase leading-tight line-clamp-2 flex-1 min-h-[2.5em]"
                        title={item.clienteNome}
                      >
                        <span className={item.atrasado ? 'text-red-600 dark:text-red-400' : (TEXTO_ETAPA[item.status] ?? 'text-slate-700 dark:text-slate-300')}>
                          {item.clienteNome || 'SEM CLIENTE'}
                        </span>
                      </p>
                      <div className="flex items-center gap-0.5 flex-shrink-0">
                        {!!item.anexos && (
                          <span
                            className="flex items-center gap-0.5 rounded-md bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 px-1 py-0.5 text-[10px] font-bold"
                            title={`${item.anexos} anexo(s)`}
                            aria-label={`${item.anexos} anexo(s)`}
                          >
                            <Paperclip size={14} strokeWidth={2.5} />
                            {item.anexos > 1 && item.anexos}
                          </span>
                        )}
                        {item.notaGeradaEm && (
                          <span
                            className="flex items-center rounded-md bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 p-0.5"
                            title={`Nota de atualização gerada em ${new Date(item.notaGeradaEm).toLocaleString('pt-BR')}`}
                            aria-label="Nota de atualização já gerada"
                          >
                            <FileCheck2 size={15} strokeWidth={2.5} />
                          </span>
                        )}
                        {item.bugSistema === 'S' && (
                          <span
                            className="flex items-center rounded-md bg-red-100 dark:bg-red-500/20 text-red-600 dark:text-red-400 p-0.5"
                            title="Bug do sistema"
                            aria-label="Bug do sistema"
                          >
                            <Bug size={15} strokeWidth={2.5} />
                          </span>
                        )}
                        {item.prioritario === 'S' && (
                          <span
                            className="flex items-center rounded-md bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 p-0.5"
                            title="Prioritário / urgente"
                            aria-label="Prioritário / urgente"
                          >
                            <AlertTriangle size={15} strokeWidth={2.5} />
                          </span>
                        )}
                        <button
                          type="button"
                          className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700"
                          onClick={(e) => abrirMenu(e, item.id)}
                        >
                          <MoreVertical size={12} className="text-slate-400" />
                        </button>
                      </div>
                    </div>

                    <p className={clsx(
                      'text-center text-sm font-bold my-0.5',
                      item.atrasado ? 'text-red-600 dark:text-red-400' : (TEXTO_ETAPA[item.status] ?? 'text-slate-700 dark:text-slate-300')
                    )}>
                      {item.id}
                    </p>
                    <p className={clsx(
                      'text-center text-[9px] font-medium -mt-0.5 mb-0.5 truncate',
                      item.atrasado ? 'text-red-600 dark:text-red-400' : (TEXTO_ETAPA[item.status] ?? 'text-slate-500 dark:text-slate-400')
                    )}>
                      {ROTULO_STATUS[item.status]}
                    </p>

                    <div className="flex items-center justify-center gap-1.5 text-[9px] text-slate-500 h-3.5">
                      {item.clienteCurva && <span className="font-bold">{item.clienteCurva}</span>}
                      {item.somenteOrientacao === 'S' && (
                        <span className="text-amber-600 dark:text-amber-400 font-medium">orientação</span>
                      )}
                      {item.atrasado && (
                        <span className="text-red-600 dark:text-red-400 font-medium">{item.diasParado}d</span>
                      )}
                    </div>
                    <p className="flex items-center justify-center gap-1 text-[9px] text-slate-400 dark:text-slate-500 truncate mt-0.5 h-3.5">
                      {item.projetoNome && (
                        <>
                          <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: item.projetoCor || '#64748b' }} />
                          {item.projetoNome}
                        </>
                      )}
                    </p>
                    <p className="text-center text-[9px] text-slate-400 dark:text-slate-500 mt-0.5 h-3.5">
                      {(item.dataAtendimento ?? item.dataAbertura) &&
                        new Date(item.dataAtendimento ?? item.dataAbertura!).toLocaleDateString('pt-BR')}
                    </p>
                    {aba === 'arquivadas' && (item.motivoArquivamento || item.arquivadoEm) && (
                      <p
                        className="text-center text-[9px] text-[#6B4F3A] dark:text-[#c2a288] px-1 truncate"
                        title={[
                          item.motivoArquivamento,
                          item.arquivadoPor ? `por ${item.arquivadoPor}` : '',
                          item.arquivadoEm ? new Date(item.arquivadoEm).toLocaleString('pt-BR') : '',
                        ].filter(Boolean).join(' · ')}
                      >
                        {item.motivoArquivamento || (item.arquivadoEm ? `Arquivada em ${new Date(item.arquivadoEm).toLocaleDateString('pt-BR')}` : '')}
                      </p>
                    )}
                    {aba === 'canceladas' && (item.motivoCancelamento || item.canceladoPorNome) && (
                      <p
                        className="text-center text-[9px] text-[#7A1F1F] dark:text-[#e08a8a] px-1 truncate"
                        title={[
                          item.motivoCancelamento,
                          item.canceladoPorNome ? `por ${item.canceladoPorNome}` : '',
                          item.dataCancelamento ? formatarDataHora(item.dataCancelamento) : '',
                        ].filter(Boolean).join(' · ')}
                      >
                        {item.motivoCancelamento || `Cancelada por ${item.canceladoPorNome}`}
                      </p>
                    )}
                  </div>

                  <div className={clsx(
                    'px-1.5 py-0.5 flex items-center justify-between text-[9px] font-bold uppercase',
                    CORES_ETAPA[item.status] ?? 'bg-slate-500 text-white'
                  )}>
                    <span className="truncate">
                      {item.tecnicoNome ?? '—'}
                      {item.desenvolvedorNome ? ` / ${item.desenvolvedorNome}` : ''}
                    </span>
                    <span className="flex-shrink-0 ml-1 opacity-90" title={ROTULO_STATUS[item.status]}>
                      {item.diasParado}
                    </span>
                  </div>
                  </div>

                  {/* Fora do card visual (que tem overflow-hidden pros cantos arredondados) pra não ser clipado */}
                  {menuAberto === item.id && (
                    <div
                      className={clsx(
                        'absolute z-30 w-56 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-lg py-1',
                        menuPos.lado === 'dir' ? 'left-full ml-1' : 'right-full mr-1',
                        menuPos.ancorarEmbaixo ? 'bottom-0' : 'top-0'
                      )}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {acoes.map((a, i) => (
                        <button
                          key={a.label}
                          type="button"
                          disabled={salvando}
                          onClick={() => { setMenuAberto(null); a.onClick() }}
                          className={clsx(
                            'w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50',
                            (a as any).perigo
                              ? 'text-red-600 dark:text-red-400'
                              : (a as any).destaque
                                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                : 'text-slate-700 dark:text-slate-300',
                            (a as any).destaque && i === 0 && 'border-b border-slate-100 dark:border-slate-700 mb-1 pb-2'
                          )}
                        >
                          {a.icon} {a.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Exibir Detalhes */}
      <Modal isOpen={!!modalDetalhes} onClose={() => setModalDetalhes(null)} title={`Solicitação #${modalDetalhes?.id ?? ''}`} size="xl">
        {modalDetalhes && (
          <div className="space-y-3 text-xs">
            <div>
              <p className="text-slate-500">Cliente</p>
              <p className="font-semibold text-slate-800 dark:text-slate-200">{modalDetalhes.clienteNome}</p>
            </div>
            {modalDetalhes.projetoNome && (
              <div>
                <p className="text-slate-500">Projeto</p>
                <p className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: modalDetalhes.projetoCor || '#64748b' }} />
                  {modalDetalhes.projetoNome}
                </p>
              </div>
            )}
            <div className="flex gap-4">
              <div>
                <p className="text-slate-500">Técnico</p>
                <p className="text-slate-700 dark:text-slate-300">{modalDetalhes.tecnicoNome ?? '—'}</p>
              </div>
              <div>
                <p className="text-slate-500">Desenvolvedor</p>
                <p className="text-slate-700 dark:text-slate-300">{modalDetalhes.desenvolvedorNome ?? '—'}</p>
              </div>
            </div>
            <div>
              <p className="text-slate-500">Início do atendimento</p>
              <p className="text-slate-700 dark:text-slate-300">
                {formatarDataHora(modalDetalhes.dataAtendimento ?? modalDetalhes.dataAbertura)}
                {modalDetalhes.diasParado > 0 && `, ${modalDetalhes.diasParado} dia(s)`}
              </p>
            </div>
            <div>
              <p className="text-slate-500 mb-1">Etapa</p>
              <EtapaBadge status={modalDetalhes.status} />
            </div>
            {Number(modalDetalhes.status) === S.CANCELADO && (
              <div className="rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 p-2.5">
                <p className="font-semibold text-red-700 dark:text-red-400 mb-1">Cancelada / recusada</p>
                <p className="text-slate-700 dark:text-slate-300">
                  Por <strong>{modalDetalhes.canceladoPorNome ?? '—'}</strong>
                  {modalDetalhes.dataCancelamento && ` em ${formatarDataHora(modalDetalhes.dataCancelamento)}`}
                </p>
                {modalDetalhes.motivoCancelamento?.trim() && (
                  <p className="mt-1 whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                    <span className="text-slate-500">Motivo: </span>{modalDetalhes.motivoCancelamento}
                  </p>
                )}
              </div>
            )}
            <div>
              <p className="text-slate-500 mb-1">Reclamação</p>
              <p className="whitespace-pre-wrap text-slate-700 dark:text-slate-300 leading-relaxed">
                {modalDetalhes.observacoes?.trim() || '—'}
              </p>
            </div>

            <GaleriaAnexos registroId={modalDetalhes.id} />
            {modalDetalhes.solucao?.trim() && (
              <div>
                <p className="text-slate-500 mb-1">Solução</p>
                <p className="whitespace-pre-wrap text-slate-700 dark:text-slate-300 max-h-40 overflow-y-auto">
                  {modalDetalhes.solucao}
                </p>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Notas de atualização */}
      <Modal isOpen={modalNotas} onClose={() => setModalNotas(false)} title="Notas de atualização" size="lg">
        {carregandoNotas ? (
          <div className="flex items-center justify-center h-32 text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin mr-2" /> Gerando...
          </div>
        ) : (
          <div className="space-y-3">
            <textarea
              readOnly
              className="input-field w-full h-[60vh] resize-none font-mono text-[13px] leading-relaxed"
              value={notasTexto || 'Nenhuma solicitação concluída no período.'}
            />
            <div className="flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setModalNotas(false)}>Fechar</button>
              <button
                className="btn-primary flex items-center gap-2"
                disabled={!notasTexto}
                onClick={async () => {
                  await navigator.clipboard.writeText(notasTexto)
                  toast.success('Copiado para a área de transferência')
                }}
              >
                <Copy size={14} /> Copiar
              </button>
            </div>
          </div>
        )}
      </Modal>

      {podeAgir && mostrarNovaFlutuante && !lancamento.aberto && (
        <button
          type="button"
          onClick={() => setLancamento({ aberto: true, item: null })}
          className="fixed bottom-5 right-[92px] z-40 h-14 px-5 rounded-full shadow-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium flex items-center gap-2 transition-transform hover:scale-105"
          title="Nova Solicitação"
        >
          <Plus size={18} /> Nova Solicitação
        </button>
      )}

      {/* Lançamento — Novo / Alterar / Finalizar */}
      <LancamentoSolicitacao
        aberto={lancamento.aberto}
        solicitacao={lancamento.item}
        usuarios={devs}
        prefill={prefillIA}
        focarProjeto={abriuPorFaltaDeProjeto}
        onClose={() => {
          setLancamento({ aberto: false, item: null })
          setPrefillIA(null)
          setAbriuPorFaltaDeProjeto(false)
        }}
        onSalvo={() => carregar({ emSegundoPlano: true })}
      />

      {/* Histórico de auditoria — mesmo componente padrão usado em Agenda/Pipeline */}
      {auditoriaItem && (
        <AuditoriaTimeline
          tabela="atendimentos"
          registroId={auditoriaItem.id}
          titulo={`#${auditoriaItem.id} — ${auditoriaItem.clienteNome}`}
          onClose={() => setAuditoriaItem(null)}
        />
      )}

      {/* Log do atendimento */}
      <Modal isOpen={!!modalLog} onClose={() => setModalLog(null)} title={`Log da solicitação #${modalLog?.id ?? ''}`} size="lg">
        {logLinhas.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhum registro de log para esta solicitação.</p>
        ) : (
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {logLinhas.map((l, i) => (
              <div key={i} className="flex gap-3 text-xs border-b border-slate-100 dark:border-slate-700 pb-2">
                <span className="text-slate-500 flex-shrink-0 w-32">{formatarDataHora(l.data)}</span>
                <span className="flex-1 text-slate-700 dark:text-slate-300">{l.obs}</span>
                <span className="text-slate-500 flex-shrink-0">{l.usuario ?? '—'}</span>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Vincular desenvolvedor */}
      <Modal isOpen={!!modalDev} onClose={() => setModalDev(null)} title={`Vincular desenvolvedor — #${modalDev?.id ?? ''}`}>
        <div className="space-y-3">
          <p className="text-xs text-slate-500">
            Sem desenvolvedor vinculado a solicitação não pode ir para "Em Desenvolvimento".
          </p>
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700">
            {devs.map((d) => (
              <button
                key={d.id}
                type="button"
                disabled={salvando}
                className="w-full text-left px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
                onClick={async () => {
                  const ok = await executar(
                    () => api.vincularDesenvolvedor(modalDev!.id, d.id),
                    `Desenvolvedor vinculado — #${modalDev!.id}`
                  )
                  if (ok) setModalDev(null)
                }}
              >
                {d.nome || d.nomeUsu}
              </button>
            ))}
          </div>
        </div>
      </Modal>

      {/* Observação da troca de etapa: obrigatória em Testado com Erro, Corrigido pelo Dev e ao voltar
          pro desenvolvimento; opcional ao mandar pra teste. Vai pro log e pra notificação. */}
      <Modal
        isOpen={!!modalJustificativa}
        onClose={() => setModalJustificativa(null)}
        title={modalJustificativa?.titulo ?? ''}
      >
        <div className="space-y-3">
          <textarea
            className="input-field w-full h-32 resize-none"
            placeholder={modalJustificativa?.opcional ? 'Observação para quem vai testar (opcional)' : 'Descreva o motivo...'}
            autoFocus
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setModalJustificativa(null)}>Cancelar</button>
            <button
              className="btn-primary"
              disabled={(!modalJustificativa?.opcional && !texto.trim()) || salvando}
              onClick={async () => {
                const m = modalJustificativa!
                const ok = await executar(
                  () => api.alterarStatusSolicitacao(m.item.id, m.status, texto.trim()),
                  `Etapa atualizada — #${m.item.id}`
                )
                if (ok) setModalJustificativa(null)
              }}
            >
              {salvando ? 'Salvando...' : 'Confirmar'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Cancelamento */}
      {/* Link público — o endereço é fixo, mas fica aqui pra ninguém precisar decorar nem
          procurar no chat quando for mandar pro cliente. */}
      <Modal isOpen={modalLinkPublico} onClose={() => setModalLinkPublico(false)} title="Link para o cliente enviar demandas">
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Mande este endereço para o cliente. Ele preenche o formulário e a demanda cai aqui no Mapa, na etapa
            <strong> Aguardando Análise Dev</strong>. O cliente recebe as atualizações por e-mail até a solicitação
            ser concluída ou recusada.
          </p>
          <div className="flex gap-2">
            <input className="input-field flex-1 font-mono text-sm" readOnly value={linkPublico} onFocus={(e) => e.target.select()} />
            <button
              className="btn-primary flex items-center gap-2 whitespace-nowrap"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(linkPublico)
                  toast.success('Link copiado!')
                } catch {
                  toast.error('Não foi possível copiar. Selecione o texto e copie com Ctrl+C.')
                }
              }}
            >
              <Copy size={15} /> Copiar
            </button>
          </div>
          <div className="flex justify-between items-center">
            <a href={linkPublico} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-600 dark:text-blue-400 flex items-center gap-1 hover:underline">
              <ExternalLink size={14} /> Abrir o formulário
            </a>
            <button className="btn-secondary" onClick={() => setModalLinkPublico(false)}>Fechar</button>
          </div>
        </div>
      </Modal>

      {/* Arquivar — motivo opcional: muita coisa é engavetada só por falta de prioridade. */}
      <Modal isOpen={!!modalArquivar} onClose={() => setModalArquivar(null)} title={`Arquivar solicitação #${modalArquivar?.id ?? ''}`}>
        <div className="space-y-3">
          <p className="text-xs text-slate-500">
            Ela sai do backlog e das listas principais, e passa a aparecer só na aba Arquivadas. Nada é
            apagado: ao desarquivar, volta para a etapa em que está agora
            {modalArquivar ? ` (${ROTULO_STATUS[Number(modalArquivar.status)] ?? 'etapa atual'})` : ''}.
          </p>
          <textarea
            className="input-field w-full h-24 resize-none"
            placeholder="Motivo (opcional) — ex.: sem previsão, aguardando decisão do cliente"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setModalArquivar(null)}>Voltar</button>
            <button
              className="btn-primary"
              disabled={salvando}
              onClick={async () => {
                const ok = await executar(
                  () => api.arquivarSolicitacao(modalArquivar!.id, texto.trim()),
                  `Solicitação #${modalArquivar!.id} arquivada`
                )
                if (ok) setModalArquivar(null)
              }}
            >
              {salvando ? 'Arquivando...' : 'Arquivar'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!modalCancelar} onClose={() => setModalCancelar(null)} title={`Cancelar solicitação #${modalCancelar?.id ?? ''}`}>
        <div className="space-y-3">
          <p className="text-xs text-red-600 dark:text-red-400">
            O cancelamento é registrado no log com seu usuário e não é desfeito por esta tela.
          </p>
          <textarea
            className="input-field w-full h-28 resize-none"
            placeholder="Motivo do cancelamento"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setModalCancelar(null)}>Voltar</button>
            <button
              className="btn-primary !bg-red-600 hover:!bg-red-700"
              disabled={!texto.trim() || salvando}
              onClick={async () => {
                const ok = await executar(
                  () => api.cancelarSolicitacao(modalCancelar!.id, texto.trim()),
                  `Solicitação #${modalCancelar!.id} cancelada`
                )
                if (ok) setModalCancelar(null)
              }}
            >
              {salvando ? 'Cancelando...' : 'Confirmar cancelamento'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Marcar como Finalizado — atalho direto do menu do card */}
      <Modal isOpen={!!modalFinalizar} onClose={() => setModalFinalizar(null)} title={`Marcar como Finalizado — #${modalFinalizar?.id ?? ''}`}>
        <div className="space-y-3">
          <textarea
            className="input-field w-full h-28 resize-none"
            placeholder="Descreva o que foi feito para resolver... (opcional)"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          <p className="text-xs text-amber-600 dark:text-amber-400">
            Marca a solicitação como concluída e carimba a data de finalização.
          </p>
          <div className="flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setModalFinalizar(null)}>Voltar</button>
            <button
              className="btn-primary !bg-emerald-600 hover:!bg-emerald-700"
              disabled={salvando}
              onClick={async () => {
                const ok = await executar(
                  () => api.finalizarSolicitacao(modalFinalizar!.id, texto.trim()),
                  `Solicitação #${modalFinalizar!.id} finalizada`
                )
                if (ok) setModalFinalizar(null)
              }}
            >
              {salvando ? 'Finalizando...' : 'Confirmar finalização'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
