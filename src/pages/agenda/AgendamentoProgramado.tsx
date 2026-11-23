import { useState, useEffect, useMemo } from 'react'
import { Settings, Plus, Clock, User, Calendar, X, CheckCircle, Trash2, Ban, Pencil, CheckSquare, Eye, Users, AlertTriangle } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { Card } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { Select } from '../../components/ui/Select'
import { Input, Textarea } from '../../components/ui/Input'
import { DateInput } from '../../components/ui/DateInput'
import { Anexos } from '../../components/ui/Anexos'
import { AnexosDraft } from '../../components/ui/AnexosDraft'
import { ClienteSearch } from '../../components/ui/ClienteSearch'
import { api } from '../../services/api'
import { useToast } from '../../components/ui/Toast'
import type { ExcecaoDisponibilidade } from '../../types'
import clsx from 'clsx'

function timeToMinutes(hhmm: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm)
  if (!m) return null
  return Number(m[1]) * 60 + Number(m[2])
}

function minutesToTime(minutes: number): string {
  const m = ((minutes % (24 * 60)) + (24 * 60)) % (24 * 60)
  const hh = String(Math.floor(m / 60)).padStart(2, '0')
  const mm = String(m % 60).padStart(2, '0')
  return `${hh}:${mm}`
}

function getContinuousBlock(slots: string[], stepMinutes: number) {
  const mins = slots
    .map(s => ({ s, m: timeToMinutes(s) }))
    .filter((x): x is { s: string; m: number } => x.m !== null)
    .sort((a, b) => a.m - b.m)

  if (mins.length !== slots.length || mins.length === 0) {
    return { ok: false as const, error: 'Horários inválidos.' }
  }
  if (stepMinutes <= 0) {
    return { ok: false as const, error: 'Duração inválida.' }
  }
  for (let i = 1; i < mins.length; i++) {
    if (mins[i].m - mins[i - 1].m !== stepMinutes) {
      return { ok: false as const, error: 'Selecione horários contínuos (sem buracos).' }
    }
  }
  const startMinutes = mins[0].m
  const duration = mins.length * stepMinutes
  return { ok: true as const, start: minutesToTime(startMinutes), duration }
}

const DIAS_SEMANA = [
  { val: 0, label: 'Dom' },
  { val: 1, label: 'Seg' },
  { val: 2, label: 'Ter' },
  { val: 3, label: 'Qua' },
  { val: 4, label: 'Qui' },
  { val: 5, label: 'Sex' },
  { val: 6, label: 'Sáb' },
]

// Status para agendamentos programados 
const STATUS_OPTS = [
  { value: 1, label: 'Aguardando',   color: 'bg-amber-500/20 text-amber-400 border-amber-500/30' },
  { value: 2, label: 'Efetuado',     color: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' },
  { value: 3, label: 'Não efetuado', color: 'bg-red-500/20 text-red-400 border-red-500/30' },
  { value: 4, label: 'Reagendado',   color: 'bg-purple-500/20 text-purple-400 border-purple-500/30' },
] as const
const TIPOS_AGENDA = ['Instalação', 'Treinamento', 'Visita', 'Retorno', 'Outros']

const STATUS_COLOR: Record<number, string> = {
  1: 'bg-amber-500/20 text-amber-400',
  2: 'bg-emerald-500/20 text-emerald-400',
  3: 'bg-red-500/20 text-red-400',
  4: 'bg-purple-500/20 text-purple-400',
}
const STATUS_LABEL: Record<number, string> = {
  1: 'Aguardando', 2: 'Efetuado', 3: 'Não efetuado', 4: 'Reagendado',
}
const MAX_DESCRICAO_AGENDAMENTO_PROGRAMADO = 500

// Use local date (not UTC) to avoid timezone bugs
function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function fmtDate(val: any) {
  if (!val) return ''
  
  // Se já estiver no formato BR, apenas retorna
  if (typeof val === 'string' && /^\d{2}\/\d{2}\/\d{4}$/.test(val)) return val

  const s = val instanceof Date
    ? `${val.getUTCFullYear()}-${String(val.getUTCMonth() + 1).padStart(2, '0')}-${String(val.getUTCDate()).padStart(2, '0')}`
    : String(val).substring(0, 10)
  
  if (!s || s.length < 10 || s === 'null' || s === 'undefined') return ''
  
  // Se for ISO yyyy-mm-dd
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split('-')
    return `${d}/${m}/${y}`
  }

  try {
    return new Date(s + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
  } catch {
    return s
  }
}

function formatTime(t: any): string {
  if (!t) return ''
  
  if (typeof t === 'string') {
    if (t.startsWith('1970-') && (!t.includes('T') || t.includes('T00:00:00'))) return ''
    if (t.includes('T')) {
      const match = t.match(/T(\d{2}:\d{2})/)
      if (match) return match[1]
    }
    if (t.includes(':')) return t.substring(0, 5)
  }
  
  const d = new Date(t)
  if (isNaN(d.getTime())) return ''
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}

function addMinutes(hhmm: string, mins: number): string {
  if (!hhmm) return ''
  const [h, m] = hhmm.split(':').map(Number)
  const total = h * 60 + m + mins
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

function formatDurationLabel(duracaoMin: number): string {
  if (!Number.isFinite(duracaoMin) || duracaoMin <= 0) return '-'
  if (duracaoMin < 60) return `${duracaoMin} min`
  const horas = Math.floor(duracaoMin / 60)
  const resto = duracaoMin % 60
  if (!resto) return `${horas}h`
  return `${horas}h ${resto}min`
}

function limparMarcadorTipoAgenda(texto?: string | null): string {
  const valor = String(texto ?? '')
  return valor.replace(/^\s*\[TIPO_AGENDA:[^\]]+\]\s*/i, '').trimStart()
}

function slotMotivoLabel(motivo?: string | null): string {
  switch (motivo) {
    case 'agenda':
      return 'Horário ocupado por agendamento da agenda.'
    case 'programado':
      return 'Horário ocupado por agendamento programado.'
    case 'bloqueio':
      return 'Horário bloqueado para este técnico.'
    case 'intervalo':
      return 'Horário indisponível por intervalo configurado.'
    case 'fora_janela_duracao':
      return 'Sem tempo suficiente para concluir este procedimento.'
    default:
      return 'Horário ocupado.'
  }
}

interface DispItem {
  id: number
  tecnicoId: number
  tecnicoNome: string
  diasSemana: string
  horaInicio: string
  horaFim: string
  intervaloMin: number
  ativo: number
  dataInicio?: string | null
  dataFim?: string | null
  intervaloIni?: string | null
  intervaloFim?: string | null
  diasConfiguracao?: DiaConfiguracao[]
}

interface DiaConfiguracao {
  diaSemana: number
  horaInicio: string
  horaFim: string
  intervaloMin: number
  intervaloIni?: string | null
  intervaloFim?: string | null
}

interface SlotResult {
  tecnicoId: number
  tecnicoNome: string
  data: string
  slotsDisponiveis: string[]
  slotsOcupados: string[]
  slotMotivos?: Record<string, string>
}

interface AgProg {
  id: number
  tecnicoId: number
  tecnicoNome: string
  clienteId: number | null
  clienteNome: string | null
  procedimentoId?: number | null
  procedimentoNome?: string | null
  tipo?: string | null
  data: any
  horaInicio: string
  duracao: number
  descricao: string | null
  status: number
}

interface Tecnico { id: number; nome: string }
interface ProcedimentoOption {
  id: number
  nome: string
  duracaoMin: number
  ativo: boolean
  tecnicoIds?: number[]
  tecnicos?: Array<{ id: number; nome: string }>
}

interface Bloqueio {
  id: number
  tecnicoId: number | null
  tecnicoNome: string | null
  dataIni: string
  horaIni: string
  dataFim: string
  horaFim: string
  motivo: string | null
}

// Helpers for dd/mm/yyyy
function toBRDate(iso: string) {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}
function fromBRDate(br: string) {
  if (!br) return ''
  const [d, m, y] = br.split('/')
  if (!d || !m || !y) return ''
  return `${y}-${m}-${d}`
}
function defaultDiaConfig() {
  return { horaInicio: '08:00', horaFim: '18:00', intervaloMin: '60', usarIntervalo: false, intervaloIni: '12:00', intervaloFim: '13:00' }
}

export function AgendamentoProgramado() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const [activeTab, setActiveTab] = useState<'slots' | 'lista'>('slots')

  const [disponibilidades, setDisponibilidades] = useState<DispItem[]>([])
  // Exceções por data: o que vale em um dia só, por cima da regra semanal.
  const [excecoes, setExcecoes] = useState<ExcecaoDisponibilidade[]>([])
  const [formExcecao, setFormExcecao] = useState({
    tecnicoId: '', data: '', disponivel: true, horaInicio: '', horaFim: '', motivo: '',
  })
  const [salvandoExcecao, setSalvandoExcecao] = useState(false)
  const [allTecnicos, setAllTecnicos] = useState<Tecnico[]>([])
  const [procedimentos, setProcedimentos] = useState<ProcedimentoOption[]>([])
  const [agendamentos, setAgendamentos] = useState<AgProg[]>([])
  const [slotResults, setSlotResults] = useState<SlotResult[]>([])

  const [selectedTecnico, setSelectedTecnico] = useState('')
  const [selectedProcedimento, setSelectedProcedimento] = useState('')
  const [selectedDate, setSelectedDate] = useState(toBRDate(today()))
  const [selectedDateEnd, setSelectedDateEnd] = useState(toBRDate(today()))
  const [listaStatus, setListaStatus] = useState('1')
  const [listaDataInicio, setListaDataInicio] = useState(toBRDate(today()))
  const [listaDataFim, setListaDataFim] = useState(toBRDate(today()))

  const [loadingSlots, setLoadingSlots] = useState(false)
  const [loadingLista, setLoadingLista] = useState(false)

  // Config modal
  const [showConfigModal, setShowConfigModal] = useState(false)
  const [editingTecnico, setEditingTecnico] = useState<number | null>(null)
  const [configForm, setConfigForm] = useState({
    tecnicoId: '',
    diasSemana: [1, 2, 3, 4, 5] as number[],
    diaSelecionado: 1,
    diasConfiguracao: {
      1: { horaInicio: '08:00', horaFim: '18:00', intervaloMin: '60', usarIntervalo: false, intervaloIni: '12:00', intervaloFim: '13:00' },
      2: { horaInicio: '08:00', horaFim: '18:00', intervaloMin: '60', usarIntervalo: false, intervaloIni: '12:00', intervaloFim: '13:00' },
      3: { horaInicio: '08:00', horaFim: '18:00', intervaloMin: '60', usarIntervalo: false, intervaloIni: '12:00', intervaloFim: '13:00' },
      4: { horaInicio: '08:00', horaFim: '18:00', intervaloMin: '60', usarIntervalo: false, intervaloIni: '12:00', intervaloFim: '13:00' },
      5: { horaInicio: '08:00', horaFim: '18:00', intervaloMin: '60', usarIntervalo: false, intervaloIni: '12:00', intervaloFim: '13:00' },
    } as Record<number, { horaInicio: string; horaFim: string; intervaloMin: string; usarIntervalo: boolean; intervaloIni: string; intervaloFim: string }>,
    dataInicio: '',
    dataFim: '',
  })
  const [savingConfig, setSavingConfig] = useState(false)

  // Bloqueio modal
  const [showBloqueioModal, setShowBloqueioModal] = useState(false)
  const [bloqueios, setBloqueios] = useState<Bloqueio[]>([])
  const [bloqueioForm, setBloqueioForm] = useState({
    tecnicoId: '',
    dataIni: toBRDate(today()),
    horaIni: '08:00',
    dataFim: toBRDate(today()),
    horaFim: '18:00',
    motivo: '',
  })
  const [savingBloqueio, setSavingBloqueio] = useState(false)

  // Booking modal — suporta múltiplos slots do mesmo técnico
  const [showBookModal, setShowBookModal] = useState(false)
  const [bookTecnico, setBookTecnico] = useState<{ tecnicoId: number; tecnicoNome: string; data: string } | null>(null)
  const [selectedSlots, setSelectedSlots] = useState<string[]>([])
  const [bookForm, setBookForm] = useState({ clienteId: '', procedimentoId: '', tipo: 'Outros', descricao: '', duracao: '60' })
  const [bookClienteNome, setBookClienteNome] = useState('')
  const [bookFiles, setBookFiles] = useState<File[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [bookError, setBookError] = useState('')



  // Edit agendamento modal
  const [editItem, setEditItem] = useState<AgProg | null>(null)
  const [editForm, setEditForm] = useState({
    tecnicoId: '',
    clienteId: '',
    procedimentoId: '',
    tipo: 'Outros',
    data: '',
    horaInicio: '',
    duracao: '60',
    descricao: '',
  })
  const [savingEdit, setSavingEdit] = useState(false)

  // Status change modal
  const [statusItem, setStatusItem] = useState<AgProg | null>(null)
  const [newStatus, setNewStatus] = useState(1)
  const [savingStatus, setSavingStatus] = useState(false)

  const procedimentosMap = useMemo(
    () => new Map(procedimentos.map((procedimento) => [procedimento.id, procedimento])),
    [procedimentos],
  )
  const procedimentoSelecionado = useMemo(() => {
    const id = Number(selectedProcedimento || 0)
    return Number.isFinite(id) && id > 0 ? (procedimentosMap.get(id) ?? null) : null
  }, [procedimentosMap, selectedProcedimento])
  const tecnicoIdsProcedimento = useMemo(() => {
    const ids = procedimentoSelecionado?.tecnicoIds ?? []
    return Array.isArray(ids) ? ids.filter((id) => Number.isFinite(id) && id > 0) : []
  }, [procedimentoSelecionado])
  const disponibilidadesFiltradas = useMemo(() => {
    if (!tecnicoIdsProcedimento.length) return disponibilidades
    return disponibilidades.filter((disp) => tecnicoIdsProcedimento.includes(Number(disp.tecnicoId)))
  }, [disponibilidades, tecnicoIdsProcedimento])

  function openClienteDetalhe(clienteId?: string | number | null) {
    const id = Number(clienteId)
    if (!Number.isFinite(id) || id <= 0) return
    navigate(`/clientes/${id}`)
  }

  /** Só de hoje em diante: exceção vencida é histórico, e a tela é para decidir. */
  async function carregarExcecoes() {
    const hoje = new Date().toISOString().substring(0, 10)
    await api.getExcecoesDisponibilidade(hoje)
      .then(setExcecoes)
      .catch(() => setExcecoes([]))
  }

  async function salvarExcecao() {
    const f = formExcecao
    if (!f.tecnicoId || !f.data) {
      toast.error('Escolha o técnico e a data.')
      return
    }
    setSalvandoExcecao(true)
    try {
      await api.salvarExcecaoDisponibilidade({
        tecnicoId: Number(f.tecnicoId),
        data: f.data,
        disponivel: f.disponivel,
        horaInicio: f.disponivel ? f.horaInicio : null,
        horaFim: f.disponivel ? f.horaFim : null,
        motivo: f.motivo || null,
      })
      toast.success(f.disponivel ? 'Exceção liberada para essa data.' : 'Folga registrada.')
      setFormExcecao({ tecnicoId: '', data: '', disponivel: true, horaInicio: '', horaFim: '', motivo: '' })
      await carregarExcecoes()
    } catch (e: any) {
      toast.error(e?.message || 'Não foi possível salvar a exceção.')
    } finally {
      setSalvandoExcecao(false)
    }
  }

  async function removerExcecao(id: number) {
    try {
      await api.removerExcecaoDisponibilidade(id)
      setExcecoes((atual) => atual.filter((x) => x.id !== id))
      toast.success('Exceção removida — vale a regra semanal de novo.')
    } catch (e: any) {
      toast.error(e?.message || 'Não foi possível remover.')
    }
  }

  // ── Load initial data ──────────────────────────────────────────
  useEffect(() => {
    api.getDisponibilidades().then((d: any) => setDisponibilidades(d)).catch(() => {})
    void carregarExcecoes()
    api.getBloqueios().then((b: any) => setBloqueios(b)).catch(() => {})
    api.getProcedimentos({ ativo: '1' }).then((p: any) => setProcedimentos(Array.isArray(p) ? p : [])).catch(() => {})
    const mapTecnicos = (input: any): Tecnico[] => {
      const list = Array.isArray(input)
        ? input
        : Array.isArray(input?.usuarios)
          ? input.usuarios
          : Array.isArray(input?.data)
            ? input.data
            : []

      return list
        .map((x: any) => ({
          id: Number(x?.id ?? x?.COD_USU ?? x?.codUsu),
          nome: x?.nome || x?.nomeCompleto || x?.nomeUsu || `#${x?.id ?? x?.COD_USU ?? x?.codUsu}`,
          ativo: x?.ativo,
        }))
        .filter((x: any) => Number.isFinite(x.id) && x.id > 0)
        .filter((x: any) => {
          if (x.ativo === undefined || x.ativo === null) return true
          return x.ativo === true || x.ativo === 1 || x.ativo === '1' || x.ativo === 'S' || x.ativo === 's'
        })
        .map((x: any) => ({ id: x.id, nome: x.nome }))
    }

    api.getUsuarios()
      .then((u: any) => {
        const mapped = mapTecnicos(u)
        setAllTecnicos(mapped)
      })
      .catch(() => {
        setAllTecnicos([])
      })
  }, [])

  useEffect(() => {
    if (activeTab === 'lista') fetchAgendamentos()
  }, [activeTab, listaStatus, listaDataInicio, listaDataFim, selectedTecnico])

  useEffect(() => {
    if (activeTab !== 'slots') return
    if (!selectedProcedimento) return
    const dIni = fromBRDate(selectedDate)
    const dFim = fromBRDate(selectedDateEnd)
    if (!dIni || !dFim) return
    fetchSlots()
  }, [selectedProcedimento]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!selectedTecnico) return
    if (!tecnicoIdsProcedimento.length) return
    if (tecnicoIdsProcedimento.includes(Number(selectedTecnico))) return
    setSelectedTecnico('')
    setSelectedSlots([])
    setBookTecnico(null)
    setSlotResults([])
  }, [selectedTecnico, tecnicoIdsProcedimento])

  useEffect(() => {
    if (bookForm.procedimentoId) {
      const p = findProcedimentoById(bookForm.procedimentoId)
      if (p) {
        setBookForm((prev) => ({ ...prev, duracao: String(p.duracaoMin) }))
      }
    }
  }, [procedimentos]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (editForm.procedimentoId) {
      const p = findProcedimentoById(editForm.procedimentoId)
      if (p) {
        setEditForm((prev) => ({ ...prev, duracao: String(p.duracaoMin) }))
      }
    }
  }, [procedimentos]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Fetch slots ────────────────────────────────────────────────
  function fetchSlots() {
    const dIni = fromBRDate(selectedDate)
    const dFim = fromBRDate(selectedDateEnd)
    if (!dIni || !dFim) return
    if (!selectedProcedimento) return

    setLoadingSlots(true)
    setSlotResults([])
    const params: Record<string, string> = { 
      dataInicio: dIni,
      dataFim: dFim,
      procedimentoId: selectedProcedimento,
    }
    if (selectedTecnico) params.tecnicoId = selectedTecnico
    api.getSlots(params)
      .then((r: any) => setSlotResults(r))
      .catch(() => {})
      .finally(() => setLoadingSlots(false))
  }

  // ── Fetch agendamentos ─────────────────────────────────────────
  function fetchAgendamentos() {
    const dIni = fromBRDate(listaDataInicio)
    const dFim = fromBRDate(listaDataFim)
    if (!dIni || !dFim) return

    setLoadingLista(true)
    const params: Record<string, string> = {}
    if (listaStatus) params.status = listaStatus
    if (selectedTecnico) params.tecnicoId = selectedTecnico
    if (dIni) params.dataInicio = dIni
    if (dFim) params.dataFim = dFim

    api.getAgendamentosProg(params)
      .then((r: any) => setAgendamentos(r))
      .catch(() => {})
      .finally(() => setLoadingLista(false))
  }

  function findProcedimentoById(idRaw: string | number | null | undefined) {
    const id = Number(idRaw ?? 0)
    if (!Number.isFinite(id) || id <= 0) return null
    return procedimentosMap.get(id) ?? null
  }

  // Após salvar um agendamento de Instalação ou Treinamento, pergunta se o usuário quer criar
  // o processo de implantação já com cliente, procedimento e descrição prontos (substitui o
  // antigo botão "Criar processo de implantação").
  function abrirCriacaoProcessoImplantacao(clienteId: string, clienteNome: string, titulo: string, observacao: string) {
    navigate('/implantacao', {
      state: {
        criarProcessoPrefill: {
          clienteId: Number(clienteId),
          clienteNome,
          titulo,
          observacao: observacao || '',
        },
      },
    })
  }

  const TIPOS_SUGEREM_PROCESSO = ['Instalação', 'Treinamento']

  function onChangeProcedimentoBook(procedimentoId: string) {
    const procedimento = findProcedimentoById(procedimentoId)
    setBookForm((prev) => ({
      ...prev,
      procedimentoId,
      duracao: String(procedimento?.duracaoMin ?? (prev.duracao || '60')),
    }))
  }

  function onChangeProcedimentoEdit(procedimentoId: string) {
    const procedimento = findProcedimentoById(procedimentoId)
    setEditForm((prev) => ({
      ...prev,
      procedimentoId,
      duracao: String(procedimento?.duracaoMin ?? (prev.duracao || '60')),
    }))
  }

  // ── Config modal ───────────────────────────────────────────────
  function openEditConfig(d: DispItem) {
    const diasCfg = (d.diasConfiguracao && d.diasConfiguracao.length > 0)
      ? d.diasConfiguracao
      : d.diasSemana.split(',').map((diaSemana) => ({
        diaSemana: Number(diaSemana),
        horaInicio: d.horaInicio,
        horaFim: d.horaFim,
        intervaloMin: d.intervaloMin,
        intervaloIni: d.intervaloIni ?? null,
        intervaloFim: d.intervaloFim ?? null,
      }))
    const diasSelecionados = diasCfg.map((x) => Number(x.diaSemana)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
    const diasConfiguracao: Record<number, { horaInicio: string; horaFim: string; intervaloMin: string; usarIntervalo: boolean; intervaloIni: string; intervaloFim: string }> = {}
    for (const item of diasCfg) {
      const dia = Number(item.diaSemana)
      if (!Number.isInteger(dia) || dia < 0 || dia > 6) continue
      diasConfiguracao[dia] = {
        horaInicio: String(item.horaInicio || d.horaInicio).substring(0, 5),
        horaFim: String(item.horaFim || d.horaFim).substring(0, 5),
        intervaloMin: String(item.intervaloMin || d.intervaloMin || 60),
        usarIntervalo: !!(item.intervaloIni && item.intervaloFim),
        intervaloIni: item.intervaloIni ? String(item.intervaloIni).substring(0, 5) : '12:00',
        intervaloFim: item.intervaloFim ? String(item.intervaloFim).substring(0, 5) : '13:00',
      }
    }
    setEditingTecnico(d.tecnicoId)
    setConfigForm({
      tecnicoId: String(d.tecnicoId),
      diasSemana: diasSelecionados,
      diaSelecionado: diasSelecionados[0] ?? 1,
      diasConfiguracao,
      dataInicio: d.dataInicio ? toBRDate(String(d.dataInicio).substring(0, 10)) : '',
      dataFim: d.dataFim ? toBRDate(String(d.dataFim).substring(0, 10)) : '',
    })
    setShowConfigModal(true)
  }

  function toggleDia(val: number) {
    setConfigForm((f) => {
      const already = f.diasSemana.includes(val)
      const diasSemana = already
        ? f.diasSemana.filter((d) => d !== val)
        : [...f.diasSemana, val].sort((a, b) => a - b)
      const diasConfiguracao = { ...f.diasConfiguracao }
      if (!already && !diasConfiguracao[val]) diasConfiguracao[val] = defaultDiaConfig()
      if (already) delete diasConfiguracao[val]
      const diaSelecionado = diasSemana.includes(f.diaSelecionado) ? f.diaSelecionado : (diasSemana[0] ?? 1)
      return { ...f, diasSemana, diasConfiguracao, diaSelecionado }
    })
  }

  function updateDiaConfiguracao(field: 'horaInicio' | 'horaFim' | 'intervaloMin' | 'usarIntervalo' | 'intervaloIni' | 'intervaloFim', value: string | boolean) {
    setConfigForm((f) => {
      const dia = f.diaSelecionado
      const atual = f.diasConfiguracao[dia] ?? defaultDiaConfig()
      return {
        ...f,
        diasConfiguracao: {
          ...f.diasConfiguracao,
          [dia]: {
            ...atual,
            [field]: value,
          },
        },
      }
    })
  }

  async function saveConfig() {
    if (!configForm.tecnicoId || !configForm.diasSemana.length) return
    const diasConfiguracao = configForm.diasSemana
      .sort((a, b) => a - b)
      .map((diaSemana) => {
        const conf = configForm.diasConfiguracao[diaSemana] ?? defaultDiaConfig()
        return {
          diaSemana,
          horaInicio: conf.horaInicio,
          horaFim: conf.horaFim,
          intervaloMin: Number(conf.intervaloMin || 60),
          intervaloIni: conf.usarIntervalo ? conf.intervaloIni : null,
          intervaloFim: conf.usarIntervalo ? conf.intervaloFim : null,
        }
      })
      .filter((x) => x.horaInicio && x.horaFim)
    if (!diasConfiguracao.length) return

    const baseDia = diasConfiguracao[0]
    setSavingConfig(true)
    try {
      await api.saveDisponibilidade({
        tecnicoId: Number(configForm.tecnicoId),
        diasSemana: diasConfiguracao.map((x) => x.diaSemana).join(','),
        horaInicio: baseDia.horaInicio,
        horaFim: baseDia.horaFim,
        intervaloMin: Number(baseDia.intervaloMin),
        dataInicio: fromBRDate(configForm.dataInicio) || null,
        dataFim: fromBRDate(configForm.dataFim) || null,
        intervaloIni: baseDia.intervaloIni,
        intervaloFim: baseDia.intervaloFim,
        diasConfiguracao,
      })
      const updated: any = await api.getDisponibilidades()
      setDisponibilidades(updated)
      setShowConfigModal(false)
    } catch { } finally {
      setSavingConfig(false)
    }
  }

  async function deleteConfig(tecnicoId: number) {
    if (!confirm('Remover disponibilidade deste técnico?')) return
    await api.deleteDisponibilidade(tecnicoId).catch(() => {})
    setDisponibilidades(d => d.filter(x => x.tecnicoId !== tecnicoId))
  }

  // ── Booking ────────────────────────────────────────────────────
  function openBook(tecnicoId: number, tecnicoNome: string, data: string, hora: string) {
    const procedimentoSelecionado = findProcedimentoById(selectedProcedimento)
    setBookTecnico({ tecnicoId, tecnicoNome, data })
    setSelectedSlots([hora])
    setBookForm({
      clienteId: '',
      procedimentoId: selectedProcedimento || '',
      tipo: 'Outros',
      descricao: '',
      duracao: String(procedimentoSelecionado?.duracaoMin ?? 60),
    })
    setBookClienteNome('')
    setBookError('')
    setShowBookModal(true)
  }

  function toggleSlotSelection(tech: SlotResult, hora: string) {
    // If no tecnico or different date selected yet, start fresh
    if (!bookTecnico || bookTecnico.tecnicoId !== tech.tecnicoId || bookTecnico.data !== tech.data) {
      const procedimentoSelecionado = findProcedimentoById(selectedProcedimento)
      setBookTecnico({ tecnicoId: tech.tecnicoId, tecnicoNome: tech.tecnicoNome, data: tech.data })
      setSelectedSlots([hora])
      setBookForm({
        clienteId: '',
        procedimentoId: selectedProcedimento || '',
        tipo: 'Outros',
        descricao: '',
        duracao: String(procedimentoSelecionado?.duracaoMin ?? 60),
      })
      setBookClienteNome('')
      setBookError('')
      return
    }
    setSelectedSlots(prev => {
      const next = prev.includes(hora) ? prev.filter(h => h !== hora) : [...prev, hora]
      next.sort()
      const procedimentoIdEfetivo = selectedProcedimento || bookForm.procedimentoId
      const procedimentoSelecionado = procedimentoIdEfetivo ? findProcedimentoById(procedimentoIdEfetivo) : null
      const step = Number(procedimentoSelecionado?.duracaoMin ?? (Number(bookForm.duracao) || 60))
      const block = getContinuousBlock(next, step)
      setBookForm(f => ({ ...f, duracao: String(block.ok ? block.duration : (procedimentoSelecionado?.duracaoMin ?? (Number(f.duracao) || 60))) }))
      return next
    })
  }

  function openBookModal() {
    if (!bookTecnico || selectedSlots.length === 0) return
    const procedimentoSelecionado = findProcedimentoById(selectedProcedimento)
    if (selectedProcedimento) {
      setBookForm((prev) => ({
        ...prev,
        procedimentoId: selectedProcedimento,
        duracao: String(procedimentoSelecionado?.duracaoMin ?? (prev.duracao || 60)),
      }))
    }
    const procedimentoIdEfetivo = selectedProcedimento || bookForm.procedimentoId
    const procedimento = procedimentoIdEfetivo ? findProcedimentoById(procedimentoIdEfetivo) : null
    const step = Number(procedimento?.duracaoMin ?? (Number(bookForm.duracao) || 60))
    const block = getContinuousBlock(selectedSlots, step)
    if (!block.ok) {
      setBookError(block.error)
      return
    }
    setBookForm((prev) => ({ ...prev, duracao: String(block.duration) }))
    setBookError('')
    setShowBookModal(true)
  }

  async function saveBook() {
    if (!bookTecnico || selectedSlots.length === 0 || !bookForm.clienteId) { setBookError('Selecione um cliente.'); return }
    const procedimentoIdEfetivo = bookForm.procedimentoId || selectedProcedimento
    if (!procedimentoIdEfetivo) { setBookError('Selecione o procedimento.'); return }
    const descricaoNormalizada = bookForm.descricao.trim()
    if (descricaoNormalizada.length > MAX_DESCRICAO_AGENDAMENTO_PROGRAMADO) {
      setBookError(`A descrição pode ter no máximo ${MAX_DESCRICAO_AGENDAMENTO_PROGRAMADO} caracteres.`)
      return
    }
    const procedimento = findProcedimentoById(procedimentoIdEfetivo)
    if (!procedimento) { setBookError('Procedimento inválido.'); return }
    const step = Number(procedimento.duracaoMin)
    const block = getContinuousBlock(selectedSlots, step)
    if (!block.ok) { setBookError(block.error); return }
    setSubmitting(true)
    setBookError('')
    try {
      await api.validarDuracaoAgendamentoProg({
        tecnicoId: bookTecnico.tecnicoId,
        data: bookTecnico.data,
        horaInicio: block.start,
        duracao: block.duration,
      })

      const created: any = await api.createAgendamentoProg({
        tecnicoId: bookTecnico.tecnicoId,
        clienteId: Number(bookForm.clienteId),
        procedimentoId: Number(procedimentoIdEfetivo),
        data: bookTecnico.data,
        horaInicio: block.start,
        duracao: block.duration,
        tipo: bookForm.tipo || 'Outros',
        descricao: descricaoNormalizada || undefined,
        temAnexos: bookFiles.length > 0,
      })
      const createdId = Number(created?.id)
      if (bookFiles.length && createdId) {
        await api.uploadAnexos({ tabela: 'agendamento_programado', registroId: createdId, files: bookFiles })
        await api.notifyAgendamentoProg(createdId)
      }

      setShowBookModal(false)
      const clienteIdSalvo = bookForm.clienteId
      const clienteNomeSalvo = bookClienteNome
      const tipoSalvo = bookForm.tipo || 'Outros'
      const descricaoSalva = descricaoNormalizada
      const tituloSalvo = procedimento.nome
      setSelectedSlots([])
      setBookTecnico(null)
      setBookFiles([])
      setBookForm({ clienteId: '', procedimentoId: '', tipo: 'Outros', descricao: '', duracao: '60' })
      setBookClienteNome('')
      fetchSlots()
      fetchAgendamentos()
      setActiveTab('lista')

      if (clienteIdSalvo && TIPOS_SUGEREM_PROCESSO.includes(tipoSalvo)) {
        const desejaCriarProcesso = window.confirm(
          `Deseja criar um processo de implantação para este agendamento de ${tipoSalvo.toLowerCase()}?`
        )
        if (desejaCriarProcesso) {
          abrirCriacaoProcessoImplantacao(clienteIdSalvo, clienteNomeSalvo, tituloSalvo, descricaoSalva)
        }
      }
    } catch (e: any) {
      setBookError(e.message || 'Erro ao salvar agendamento.')
    } finally {
      setSubmitting(false)
    }
  }

  // ── Edit agendamento ───────────────────────────────────────────
  function openEdit(ag: AgProg) {
    setEditItem(ag)
    const rawData = ag.data instanceof Date
      ? `${ag.data.getUTCFullYear()}-${String(ag.data.getUTCMonth()+1).padStart(2,'0')}-${String(ag.data.getUTCDate()).padStart(2,'0')}`
      : String(ag.data ?? '').substring(0, 10)
    setEditForm({
      tecnicoId: String(ag.tecnicoId),
      clienteId: ag.clienteId ? String(ag.clienteId) : '',
      procedimentoId: ag.procedimentoId ? String(ag.procedimentoId) : '',
      tipo: ag.tipo || 'Outros',
      data: toBRDate(rawData),
      horaInicio: formatTime(ag.horaInicio),
      duracao: String(ag.duracao),
      descricao: limparMarcadorTipoAgenda(ag.descricao),
    })
  }

  async function saveEdit() {
    if (!editItem) return
    const dVal = fromBRDate(editForm.data)
    if (!dVal) return
    if (!editForm.procedimentoId) {
      alert('Selecione o procedimento.')
      return
    }
    const descricaoNormalizada = editForm.descricao.trim()
    if (descricaoNormalizada.length > MAX_DESCRICAO_AGENDAMENTO_PROGRAMADO) {
      alert(`A descrição pode ter no máximo ${MAX_DESCRICAO_AGENDAMENTO_PROGRAMADO} caracteres.`)
      return
    }

    setSavingEdit(true)
    try {
      await api.updateAgendamentoProg(editItem.id, {
        tecnicoId: Number(editForm.tecnicoId),
        clienteId: editForm.clienteId ? Number(editForm.clienteId) : null,
        procedimentoId: editForm.procedimentoId ? Number(editForm.procedimentoId) : null,
        tipo: editForm.tipo || 'Outros',
        data: dVal,
        horaInicio: editForm.horaInicio,
        duracao: Number(editForm.duracao),
        descricao: descricaoNormalizada || null,
      })
      setEditItem(null)
      fetchAgendamentos()
    } catch { } finally {
      setSavingEdit(false)
    }
  }

  // ── Status change ──────────────────────────────────────────────
  function openStatusChange(ag: AgProg) {
    setStatusItem(ag)
    setNewStatus(ag.status)
  }

  async function saveStatus() {
    if (!statusItem) return
    setSavingStatus(true)
    try {
      await api.updateAgendamentoProgStatus(statusItem.id, newStatus)
      setStatusItem(null)
      fetchAgendamentos()
    } catch { } finally {
      setSavingStatus(false)
    }
  }

  // ── Bloqueio ───────────────────────────────────────────────────
  async function saveBloqueio() {
    const dIni = fromBRDate(bloqueioForm.dataIni)
    const dFim = fromBRDate(bloqueioForm.dataFim)
    if (!dIni || !dFim) return

    // Confirmação só no caso geral: é o que fecha a agenda de todo mundo, e já aconteceu de ser
    // criado sem querer achando que valia para uma pessoa só.
    if (!bloqueioForm.tecnicoId) {
      const periodo = bloqueioForm.dataIni === bloqueioForm.dataFim
        ? `${bloqueioForm.dataIni}, das ${bloqueioForm.horaIni} às ${bloqueioForm.horaFim}`
        : `${bloqueioForm.dataIni} ${bloqueioForm.horaIni} até ${bloqueioForm.dataFim} ${bloqueioForm.horaFim}`
      const ok = confirm(
        `Este bloqueio vale para TODOS os ${allTecnicos.length} técnicos.\n\n` +
        `Período: ${periodo}\n\n` +
        'Ninguém poderá ser agendado nesse intervalo. Confirma?'
      )
      if (!ok) return
    }

    setSavingBloqueio(true)
    try {
      await api.createBloqueio({
        tecnicoId: bloqueioForm.tecnicoId ? Number(bloqueioForm.tecnicoId) : null,
        dataIni: dIni,
        horaIni: bloqueioForm.horaIni,
        dataFim: dFim,
        horaFim: bloqueioForm.horaFim,
        motivo: bloqueioForm.motivo || undefined,
      })
      const updated: any = await api.getBloqueios()
      setBloqueios(updated)
      setBloqueioForm({ tecnicoId: '', dataIni: toBRDate(today()), horaIni: '08:00', dataFim: toBRDate(today()), horaFim: '18:00', motivo: '' })
      setShowBloqueioModal(false)
      // Refresh slots after blocking period
      if (slotResults.length > 0) fetchSlots()
    } catch { } finally {
      setSavingBloqueio(false)
    }
  }

  async function removeBloqueio(id: number) {
    if (!confirm('Remover este bloqueio?')) return
    await api.deleteBloqueio(id).catch(() => {})
    setBloqueios(b => b.filter(x => x.id !== id))
    if (slotResults.length > 0) fetchSlots()
  }

  function openConfigCreate() {
    setEditingTecnico(null)
    setConfigForm({
      tecnicoId: '',
      diasSemana: [1, 2, 3, 4, 5],
      diaSelecionado: 1,
      diasConfiguracao: {
        1: defaultDiaConfig(),
        2: defaultDiaConfig(),
        3: defaultDiaConfig(),
        4: defaultDiaConfig(),
        5: defaultDiaConfig(),
      },
      dataInicio: '',
      dataFim: '',
    })
    setShowConfigModal(true)
  }

  const tecnicosFromDisponibilidades = Array.from(
    disponibilidades.reduce((acc, item) => {
      if (!acc.has(item.tecnicoId)) {
        acc.set(item.tecnicoId, { id: item.tecnicoId, nome: item.tecnicoNome || `#${item.tecnicoId}` })
      }
      return acc
    }, new Map<number, Tecnico>()).values()
  )
  const tecnicosBase = allTecnicos.length > 0 ? allTecnicos : tecnicosFromDisponibilidades
  const configuredTecnicoIds = new Set(disponibilidades.map(d => d.tecnicoId))
  const availableTecnicos = tecnicosBase.filter(t => !configuredTecnicoIds.has(t.id))
  const createModeTecnicos = availableTecnicos.length > 0 ? availableTecnicos : tecnicosBase
  const diaConfigAtual = configForm.diasConfiguracao[configForm.diaSelecionado] ?? defaultDiaConfig()

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-600 dark:text-slate-400">Gerencie disponibilidades e agende horários com os técnicos</p>
        <div className="flex gap-2">
          <Button variant="secondary" icon={<Ban className="w-4 h-4" />} onClick={() => setShowBloqueioModal(true)}>
            Bloqueios
          </Button>
          <Button variant="secondary" icon={<Settings className="w-4 h-4" />} onClick={openConfigCreate}>
            Disponibilidades
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-slate-200 dark:border-slate-800">
        {(['slots', 'lista'] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={clsx(
              'px-4 py-2 text-sm font-medium border-b-2 transition-colors',
              activeTab === tab ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            )}
          >
            {tab === 'slots' ? 'Horários Disponíveis' : 'Lista de Agendamentos'}
          </button>
        ))}
      </div>

      {/* ── Tab: Horários Disponíveis ── */}
      {activeTab === 'slots' && (
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap gap-4 items-end">
              <div className="flex-1 min-w-[220px]">
                <Select
                  label="Procedimento *"
                  options={[
                    { value: '', label: 'Selecione o procedimento' },
                    ...procedimentos.map((p) => ({ value: String(p.id), label: `${p.nome} · ${formatDurationLabel(p.duracaoMin)}` })),
                  ]}
                  value={selectedProcedimento}
                  onChange={e => {
                    setSelectedProcedimento(e.target.value)
                    setSelectedSlots([])
                    setBookTecnico(null)
                    setSlotResults([])
                  }}
                />
              </div>
              <div className="flex-1 min-w-[180px]">
                <Select
                  label="Técnico"
                  options={[
                    { value: '', label: 'Todos os técnicos com agenda' },
                    ...disponibilidadesFiltradas.map(d => ({ value: String(d.tecnicoId), label: d.tecnicoNome }))
                  ]}
                  value={selectedTecnico}
                  onChange={e => setSelectedTecnico(e.target.value)}
                />
              </div>
              <div className="flex-1 min-w-[160px]">
                <DateInput
                  label="Data Início"
                  mode="br"
                  value={selectedDate}
                  onChange={setSelectedDate}
                />
              </div>
              <div className="flex-1 min-w-[160px]">
                <DateInput
                  label="Data Fim"
                  mode="br"
                  value={selectedDateEnd}
                  onChange={setSelectedDateEnd}
                />
              </div>
              <Button
                onClick={fetchSlots}
                icon={<Calendar className="w-4 h-4" />}
                disabled={!selectedProcedimento}
                title={!selectedProcedimento ? 'Selecione o procedimento para buscar horários.' : undefined}
              >
                Buscar Horários
              </Button>
            </div>
          </Card>

          {loadingSlots && <div className="text-center py-10 text-slate-400 text-sm">Buscando horários...</div>}

          {!loadingSlots && slotResults.length === 0 && (
            <div className="text-center py-12 text-slate-500">
              <Clock className="w-10 h-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm">
                {selectedProcedimento
                  ? 'Selecione técnico/data e clique em Buscar Horários.'
                  : 'Selecione primeiro o procedimento para calcular horários disponíveis.'}
              </p>
              {disponibilidades.length === 0 && (
                <p className="text-xs mt-2 text-amber-400">Nenhuma disponibilidade configurada ainda.</p>
              )}
            </div>
          )}

          {!loadingSlots && slotResults.length > 0 && (
            <>
              {/* Barra de seleção múltipla */}
              {bookTecnico && selectedSlots.length > 0 && (
                (() => {
                  const procedimentoIdEfetivo = selectedProcedimento || bookForm.procedimentoId
                  const procedimento = procedimentoIdEfetivo ? findProcedimentoById(procedimentoIdEfetivo) : null
                  const step = Number(procedimento?.duracaoMin ?? (Number(bookForm.duracao) || 60))
                  const block = getContinuousBlock(selectedSlots, step)
                  const canAgendar = block.ok
                  return (
                <div className="flex items-center justify-between p-3 rounded-xl bg-blue-600/10 border border-blue-500/30">
                  <div className="flex items-center gap-3">
                    <div className="flex gap-1 flex-wrap">
                      {selectedSlots.map(h => (
                        <span key={h} className="px-2 py-0.5 rounded-lg bg-blue-600 text-white text-xs font-medium">{h}</span>
                      ))}
                    </div>
                    <span className="text-sm text-slate-700 dark:text-slate-300">
                      {selectedSlots.length} horário{selectedSlots.length > 1 ? 's' : ''} selecionado{selectedSlots.length > 1 ? 's' : ''} — {bookTecnico.tecnicoNome}
                    </span>
                    {!canAgendar && (
                      <span className="text-xs text-red-400">Selecione horários contínuos (sem buracos)</span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button variant="secondary" onClick={() => { setSelectedSlots([]); setBookTecnico(null) }}>Limpar</Button>
                    <Button onClick={openBookModal} disabled={!canAgendar} icon={<Plus className="w-4 h-4" />}>Agendar</Button>
                  </div>
                </div>
                  )
                })()
              )}

              <div className="space-y-8">
                {Object.entries(slotResults.reduce<Record<string, SlotResult[]>>((acc, r) => {
                  (acc[r.data] = acc[r.data] || []).push(r)
                  return acc
                }, {})).sort(([a], [b]) => a.localeCompare(b)).map(([date, results]) => (
                  <div key={date} className="space-y-4">
                    <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center gap-2">
                      <Calendar className="w-4 h-4" />
                      {fmtDate(date)}
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                      {results.map(tech => {
                        const isActiveTecnico = bookTecnico?.tecnicoId === tech.tecnicoId
                        return (
                          <Card key={tech.tecnicoId + '-' + tech.data}>
                            <div className="flex items-center gap-2 mb-4">
                              <div className="w-8 h-8 bg-blue-600 rounded-full flex items-center justify-center">
                                <User className="w-4 h-4 text-white" />
                              </div>
                              <div>
                                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{tech.tecnicoNome}</p>
                                <p className="text-xs text-slate-500">{fmtDate(tech.data)}</p>
                              </div>
                              {isActiveTecnico && selectedSlots.length > 0 && (
                                <span className="ml-auto text-xs px-2 py-0.5 rounded-full bg-blue-600/20 text-blue-400 border border-blue-500/30">
                                  {selectedSlots.length} selecionado{selectedSlots.length > 1 ? 's' : ''}
                                </span>
                              )}
                            </div>

                            {tech.slotsDisponiveis.length === 0 && tech.slotsOcupados.length === 0 && (
                              <p className="text-xs text-slate-500 text-center py-4">Sem agenda neste dia da semana.</p>
                            )}
                            {tech.slotsDisponiveis.length === 0 && tech.slotsOcupados.length > 0 && (
                              <p className="text-xs text-amber-400 text-center py-2">Todos os horários estão ocupados.</p>
                            )}

                            <div className="flex flex-wrap gap-2">
                              {tech.slotsDisponiveis.map(hora => {
                                const isSelected = isActiveTecnico && selectedSlots.includes(hora)
                                return (
                                  <button
                                    key={hora}
                                    onClick={() => toggleSlotSelection(tech, hora)}
                                    className={clsx(
                                      'px-3 py-1.5 rounded-lg text-sm font-medium transition-all',
                                      isSelected
                                        ? 'bg-blue-500 text-white ring-2 ring-blue-400 ring-offset-1 ring-offset-white dark:ring-offset-slate-900'
                                        : 'bg-blue-600 hover:bg-blue-500 text-white'
                                    )}
                                  >
                                    {hora}
                                  </button>
                                )
                              })}
                              {tech.slotsOcupados.map(hora => (
                                <span
                                  key={hora}
                                  className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 text-sm font-medium cursor-not-allowed line-through"
                                  title={slotMotivoLabel(tech.slotMotivos?.[hora])}
                                  aria-label={slotMotivoLabel(tech.slotMotivos?.[hora])}
                                >
                                  {hora}
                                </span>
                              ))}
                            </div>

                            {tech.slotsDisponiveis.length > 0 && (
                              <p className="text-xs text-slate-500 mt-3">
                                Clique nos horários para selecionar · {tech.slotsDisponiveis.length} disponível{tech.slotsDisponiveis.length > 1 ? 'is' : ''}
                              </p>
                            )}
                          </Card>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Tab: Lista de Agendamentos ── */}
      {activeTab === 'lista' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-4 items-end">
            <div className="w-48">
              <DateInput
                label="Data Início"
                mode="br"
                value={listaDataInicio}
                onChange={setListaDataInicio}
              />
            </div>
            <div className="w-48">
              <DateInput
                label="Data Fim"
                mode="br"
                value={listaDataFim}
                onChange={setListaDataFim}
              />
            </div>
            <div className="w-48">
              <Select
                label="Status"
                options={[
                  { value: '', label: 'Todos' },
                  { value: '1', label: 'Aguardando' },
                  { value: '2', label: 'Efetuado' },
                  { value: '3', label: 'Não efetuado' },
                  { value: '4', label: 'Reagendado' },
                ]}
                value={listaStatus}
                onChange={e => setListaStatus(e.target.value)}
              />
            </div>
            <div className="w-48">
              <Select
                label="Técnico"
                options={[
                  { value: '', label: 'Todos' },
                  ...disponibilidades.map(d => ({ value: String(d.tecnicoId), label: d.tecnicoNome }))
                ]}
                value={selectedTecnico}
                onChange={e => setSelectedTecnico(e.target.value)}
              />
            </div>
            <Button onClick={fetchAgendamentos} variant="secondary">Atualizar</Button>
          </div>

          {loadingLista ? (
            <div className="text-center py-10 text-slate-400 text-sm">Carregando...</div>
          ) : agendamentos.length === 0 ? (
            <div className="text-center py-12 text-slate-500">
              <CheckCircle className="w-10 h-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm">Nenhum agendamento encontrado.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {agendamentos.map(ag => (
                <Card key={ag.id} className="py-3">
                  <div className="flex items-center gap-4">
                    <div className="flex-1 grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div>
                        <p className="text-xs text-slate-500">Técnico</p>
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{ag.tecnicoNome}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Cliente</p>
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{ag.clienteNome || '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Data / Hora</p>
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                          {String(ag.data).startsWith('1970') ? '—' : fmtDate(ag.data)} · {formatTime(ag.horaInicio)} – {addMinutes(formatTime(ag.horaInicio), ag.duracao)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Procedimento</p>
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{ag.procedimentoNome || 'Não definido'}</p>
                        <p className="text-xs text-slate-500">{formatDurationLabel(ag.duracao)}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className={clsx('text-xs px-2 py-1 rounded-full', STATUS_COLOR[ag.status] ?? 'bg-slate-500/20 text-slate-400')}>
                        {STATUS_LABEL[ag.status] ?? '—'}
                      </span>
                      {ag.clienteId ? (
                        <button
                          onClick={() => openClienteDetalhe(ag.clienteId)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-blue-400 hover:bg-blue-500/10 transition-colors"
                          title="Ver cliente"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      ) : null}
                      {/* Alterar Status */}
                      <button
                        onClick={() => openStatusChange(ag)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-amber-400 hover:bg-amber-500/10 transition-colors"
                        title="Alterar Status"
                      >
                        <CheckSquare className="w-4 h-4" />
                      </button>
                      {/* Editar */}
                      <button
                        onClick={() => openEdit(ag)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-blue-400 hover:bg-blue-500/10 transition-colors"
                        title="Alterar Agendamento"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      {/* Cancelar */}
                      <button
                        onClick={async () => {
                          if (!confirm('Cancelar este agendamento?')) return
                          await api.cancelAgendamentoProg(ag.id).catch(() => {})
                          fetchAgendamentos()
                        }}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                        title="Cancelar"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {limparMarcadorTipoAgenda(ag.descricao) && (
                    <p className="text-xs text-slate-500 mt-2">{limparMarcadorTipoAgenda(ag.descricao)}</p>
                  )}
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Modal: Bloqueios ── */}
      <Modal isOpen={showBloqueioModal} onClose={() => setShowBloqueioModal(false)} title="Bloqueios de Agendamento" size="lg">
        <div className="space-y-6">
          <p className="text-xs text-slate-600 dark:text-slate-400">Bloqueios impedem novos agendamentos programados nos horários definidos. Não afetam agendamentos já existentes.</p>

          {bloqueios.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-3">Bloqueios Ativos</p>
              <div className="space-y-2">
                {bloqueios.map(b => (
                  <div key={b.id} className="flex items-center justify-between p-3 rounded-lg bg-red-500/10 border border-red-500/20">
                    <div>
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-200 flex flex-wrap items-center gap-2">
                        {/* Bloqueio sem técnico fecha a agenda da equipe inteira. Antes aparecia como
                            texto comum, igual ao nome de uma pessoa, e passava despercebido. */}
                        {b.tecnicoNome ?? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600 text-white text-[11px] font-bold uppercase tracking-wide">
                            <Users className="w-3 h-3" /> Todos os técnicos
                          </span>
                        )}
                        <span className="text-xs text-slate-600 dark:text-slate-400">
                          {fmtDate(b.dataIni)} {b.horaIni} → {fmtDate(b.dataFim)} {b.horaFim}
                        </span>
                      </p>
                      {b.motivo && <p className="text-xs text-slate-500 mt-0.5">{b.motivo}</p>}
                    </div>
                    <button onClick={() => removeBloqueio(b.id)} className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/20 transition-colors">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-3">Novo Bloqueio</p>
            <div className="space-y-4">
              <Select
                label="Técnico"
                options={[
                  { value: '', label: `Todos os técnicos (${allTecnicos.length}) — bloqueio geral` },
                  ...allTecnicos.map(t => ({ value: String(t.id), label: t.nome }))
                ]}
                value={bloqueioForm.tecnicoId}
                onChange={e => setBloqueioForm(f => ({ ...f, tecnicoId: e.target.value }))}
              />
              {/* O engano comum é deixar em branco achando que bloqueia só uma pessoa. O aviso
                  aparece antes de salvar, enquanto ainda dá pra escolher o técnico. */}
              {!bloqueioForm.tecnicoId && (
                <div className="flex gap-2 items-start rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-3">
                  <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    Este bloqueio vai fechar a agenda de <strong>todos os {allTecnicos.length} técnicos</strong> no
                    período. Use assim para feriado ou parada geral. Se for a ausência de uma pessoa só,
                    selecione o técnico acima.
                  </p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <DateInput
                  label="Data início"
                  mode="br"
                  value={bloqueioForm.dataIni}
                  onChange={(value) => setBloqueioForm(f => ({ ...f, dataIni: value }))}
                />
                <Input label="Hora início" type="time" value={bloqueioForm.horaIni} onChange={e => setBloqueioForm(f => ({ ...f, horaIni: e.target.value }))} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <DateInput
                  label="Data fim"
                  mode="br"
                  value={bloqueioForm.dataFim}
                  onChange={(value) => setBloqueioForm(f => ({ ...f, dataFim: value }))}
                />
                <Input label="Hora fim" type="time" value={bloqueioForm.horaFim} onChange={e => setBloqueioForm(f => ({ ...f, horaFim: e.target.value }))} />
              </div>
              <Input
                label="Motivo (opcional)"
                placeholder="Ex: Feriado, Reunião interna..."
                value={bloqueioForm.motivo}
                onChange={e => setBloqueioForm(f => ({ ...f, motivo: e.target.value }))}
              />
              <div className="flex justify-end gap-3">
                <Button variant="secondary" onClick={() => setShowBloqueioModal(false)}>Fechar</Button>
                <Button onClick={saveBloqueio} disabled={savingBloqueio || !bloqueioForm.dataIni || !bloqueioForm.dataFim}>
                  {savingBloqueio ? 'Salvando...' : 'Criar Bloqueio'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </Modal>

      {/* ── Modal: Gerenciar Disponibilidades ── */}
      <Modal isOpen={showConfigModal} onClose={() => setShowConfigModal(false)} title="Disponibilidades dos Técnicos" size="lg">
        <div className="space-y-6">
          {disponibilidades.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-3">Técnicos Configurados</p>
              <div className="space-y-2">
                {disponibilidades.map(d => (
                  <div key={d.tecnicoId} className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <div>
                      {(() => {
                        const diasCfg = (d.diasConfiguracao && d.diasConfiguracao.length > 0)
                          ? [...d.diasConfiguracao].sort((a, b) => a.diaSemana - b.diaSemana)
                          : d.diasSemana.split(',').map((diaSemana) => ({
                            diaSemana: Number(diaSemana),
                            horaInicio: d.horaInicio,
                            horaFim: d.horaFim,
                            intervaloMin: d.intervaloMin,
                            intervaloIni: d.intervaloIni ?? null,
                            intervaloFim: d.intervaloFim ?? null,
                          }))
                        const resumo = diasCfg.map((cfg) => {
                          const diaLabel = DIAS_SEMANA.find((x) => x.val === Number(cfg.diaSemana))?.label ?? String(cfg.diaSemana)
                          const base = `${diaLabel} ${cfg.horaInicio}–${cfg.horaFim} · ${cfg.intervaloMin} min`
                          if (cfg.intervaloIni && cfg.intervaloFim) return `${base} · almoço ${cfg.intervaloIni}–${cfg.intervaloFim}`
                          return base
                        }).join(' | ')
                        return (
                          <>
                            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{d.tecnicoNome}</p>
                            <p className="text-xs text-slate-500 mt-0.5">{resumo}</p>
                          </>
                        )
                      })()}
                      {(d.dataInicio || d.dataFim) && (
                        <p className="text-xs text-amber-500/80 mt-0.5">
                          Válido: {d.dataInicio ? String(d.dataInicio).substring(0, 10) : '...'} → {d.dataFim ? String(d.dataFim).substring(0, 10) : 'sem limite'}
                        </p>
                      )}
                    </div>
                    <div className="flex gap-1">
                      <button onClick={() => openEditConfig(d)} className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-blue-400 hover:bg-blue-500/10 transition-colors text-xs">
                        Editar
                      </button>
                      <button onClick={() => deleteConfig(d.tecnicoId)} className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Exceções por data ── */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1">
              Exceções por data
            </p>
            <p className="text-xs text-slate-500 mb-3">
              Vale só no dia escolhido e manda na regra semanal — para uma apresentação que passa
              do expediente, um plantão ou uma folga. Vale também para a API de agendamento.
            </p>

            {excecoes.length > 0 && (
              <div className="space-y-2 mb-3">
                {excecoes.map((e) => (
                  <div key={e.id} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <div>
                      <p className="text-sm text-slate-800 dark:text-slate-200">
                        {e.tecnicoNome ?? `Técnico ${e.tecnicoId}`}
                        <span className="text-slate-400"> · </span>
                        {String(e.data).substring(8, 10)}/{String(e.data).substring(5, 7)}
                      </p>
                      <p className="text-xs mt-0.5">
                        {e.disponivel ? (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            {e.horaInicio}–{e.horaFim}
                          </span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400">folga — dia inteiro</span>
                        )}
                        {e.motivo && <span className="text-slate-500"> · {e.motivo}</span>}
                      </p>
                    </div>
                    <button onClick={() => removerExcecao(e.id)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-colors">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select className="input-field" value={formExcecao.tecnicoId}
                onChange={(ev) => setFormExcecao((f) => ({ ...f, tecnicoId: ev.target.value }))}>
                <option value="">Técnico...</option>
                {tecnicosBase.map((t: any) => (
                  <option key={t.id} value={t.id}>{t.nome}</option>
                ))}
              </select>
              <input type="date" className="input-field" value={formExcecao.data}
                onChange={(ev) => setFormExcecao((f) => ({ ...f, data: ev.target.value }))} />

              <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 sm:col-span-2">
                <input type="checkbox" checked={!formExcecao.disponivel}
                  onChange={(ev) => setFormExcecao((f) => ({ ...f, disponivel: !ev.target.checked }))} />
                É folga — nenhum horário nesse dia
              </label>

              {formExcecao.disponivel && (
                <>
                  <input type="time" className="input-field" value={formExcecao.horaInicio}
                    onChange={(ev) => setFormExcecao((f) => ({ ...f, horaInicio: ev.target.value }))}
                    placeholder="Início" />
                  <input type="time" className="input-field" value={formExcecao.horaFim}
                    onChange={(ev) => setFormExcecao((f) => ({ ...f, horaFim: ev.target.value }))}
                    placeholder="Fim" />
                </>
              )}

              <input className="input-field sm:col-span-2" maxLength={200}
                value={formExcecao.motivo}
                onChange={(ev) => setFormExcecao((f) => ({ ...f, motivo: ev.target.value }))}
                placeholder="Motivo (ex.: apresentação do sistema, 1h)" />
            </div>

            <Button onClick={salvarExcecao} disabled={salvandoExcecao} className="mt-3">
              {salvandoExcecao ? 'Salvando...' : 'Salvar exceção'}
            </Button>
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-3">
              {editingTecnico ? 'Editar Disponibilidade' : 'Adicionar Técnico'}
            </p>
            <div className="space-y-4">
              <Select
                label="Técnico"
                options={
                  editingTecnico
                    ? disponibilidades.filter(d => d.tecnicoId === editingTecnico).map(d => ({ value: String(d.tecnicoId), label: d.tecnicoNome }))
                    : createModeTecnicos.map(t => ({ value: String(t.id), label: t.nome }))
                }
                placeholder="Selecione o técnico"
                value={configForm.tecnicoId}
                onChange={e => setConfigForm(f => ({ ...f, tecnicoId: e.target.value }))}
              />
              {!editingTecnico && createModeTecnicos.length === 0 && (
                <p className="text-xs text-amber-500/80">
                  Nenhum técnico ativo disponível para configuração.
                </p>
              )}

              <div>
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mb-2">Dias da semana</p>
                <div className="flex gap-2 flex-wrap">
                  {DIAS_SEMANA.map(dia => (
                    <button
                      key={dia.val}
                      onClick={() => toggleDia(dia.val)}
                      className={clsx(
                        'w-10 h-10 rounded-lg text-xs font-semibold transition-colors border',
                        configForm.diasSemana.includes(dia.val)
                          ? 'bg-blue-600 text-white border-blue-500'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500'
                      )}
                    >
                      {dia.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-3">
                <Select
                  label="Editar dia"
                  options={configForm.diasSemana.length
                    ? configForm.diasSemana.map((dia) => ({
                      value: String(dia),
                      label: DIAS_SEMANA.find((x) => x.val === dia)?.label || String(dia),
                    }))
                    : [{ value: '', label: 'Selecione ao menos um dia' }]}
                  value={configForm.diasSemana.length ? String(configForm.diaSelecionado) : ''}
                  onChange={(e) => setConfigForm((f) => ({ ...f, diaSelecionado: Number(e.target.value || 0) }))}
                />

                <div className="grid grid-cols-3 gap-4">
                  <Input label="Hora início" type="time" value={diaConfigAtual.horaInicio} onChange={e => updateDiaConfiguracao('horaInicio', e.target.value)} />
                  <Input label="Hora fim" type="time" value={diaConfigAtual.horaFim} onChange={e => updateDiaConfiguracao('horaFim', e.target.value)} />
                  <Select
                    label="Intervalo de slot"
                    options={[
                      { value: '30', label: '30 min' },
                      { value: '60', label: '60 min' },
                      { value: '90', label: '90 min' },
                      { value: '120', label: '2 horas' },
                    ]}
                    value={diaConfigAtual.intervaloMin}
                    onChange={e => updateDiaConfiguracao('intervaloMin', e.target.value)}
                  />
                </div>

                <div>
                  <label className="flex items-center gap-2 cursor-pointer mb-2">
                    <input
                      type="checkbox"
                      checked={diaConfigAtual.usarIntervalo}
                      onChange={e => updateDiaConfiguracao('usarIntervalo', e.target.checked)}
                      className="w-4 h-4 rounded accent-blue-600"
                    />
                    <span className="text-sm font-medium text-slate-600 dark:text-slate-300">Bloquear intervalo de almoço neste dia</span>
                  </label>
                  {diaConfigAtual.usarIntervalo && (
                    <div className="grid grid-cols-2 gap-4 mt-2">
                      <Input label="Início do almoço" type="time" value={diaConfigAtual.intervaloIni} onChange={e => updateDiaConfiguracao('intervaloIni', e.target.value)} />
                      <Input label="Fim do almoço" type="time" value={diaConfigAtual.intervaloFim} onChange={e => updateDiaConfiguracao('intervaloFim', e.target.value)} />
                    </div>
                  )}
                </div>
              </div>

              <div>
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mb-2">
                  Período de validade <span className="text-slate-500 text-xs font-normal">(opcional — deixe em branco para sempre)</span>
                </p>
                <div className="grid grid-cols-2 gap-4">
                  <DateInput
                    label="Data início"
                    mode="br"
                    value={configForm.dataInicio}
                    onChange={(value) => setConfigForm(f => ({ ...f, dataInicio: value }))}
                  />
                  <DateInput
                    label="Data fim"
                    mode="br"
                    value={configForm.dataFim}
                    onChange={(value) => setConfigForm(f => ({ ...f, dataFim: value }))}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3">
                <Button variant="secondary" onClick={() => { setShowConfigModal(false); setEditingTecnico(null) }}>Fechar</Button>
                <Button onClick={saveConfig} disabled={!configForm.tecnicoId || !configForm.diasSemana.length}>
                  {savingConfig ? 'Salvando...' : 'Salvar Disponibilidade'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </Modal>

      {/* ── Modal: Novo Agendamento (booking slot) ── */}
      <Modal
        isOpen={showBookModal}
        onClose={() => setShowBookModal(false)}
        title={bookTecnico ? `Agendar — ${bookTecnico.tecnicoNome}` : 'Novo Agendamento'}
        size="md"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 p-3 rounded-lg bg-blue-500/10 border border-blue-500/20">
            <Clock className="w-4 h-4 text-blue-400 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{bookTecnico?.tecnicoNome} · {fmtDate(selectedDate)}</p>
              <div className="flex gap-1 flex-wrap mt-1.5">
                {selectedSlots.map(h => (
                  <span key={h} className="px-2 py-0.5 rounded-lg bg-blue-600 text-white text-xs font-medium">{h}</span>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <ClienteSearch
              label="Cliente *"
              value={bookForm.clienteId}
              onChange={(id, cliente) => {
                setBookForm(f => ({ ...f, clienteId: id }))
                setBookClienteNome(cliente ? (cliente.nome || cliente.nomeRazao || '') : '')
              }}
              required
            />
            {bookForm.clienteId && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => openClienteDetalhe(bookForm.clienteId)}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-blue-500 hover:bg-blue-500/10 transition-colors"
                  title="Ver detalhes do cliente"
                >
                  <Eye className="w-4 h-4" />
                  Ver cliente
                </button>
              </div>
            )}
          </div>

          <Select
            label="Tipo"
            options={TIPOS_AGENDA.map((tipo) => ({ value: tipo, label: tipo }))}
            value={bookForm.tipo}
            onChange={e => setBookForm(f => ({ ...f, tipo: e.target.value }))}
          />
          <Select
            label="Procedimento *"
            options={procedimentos.map((p) => ({ value: String(p.id), label: `${p.nome} · ${formatDurationLabel(p.duracaoMin)}` }))}
            placeholder={procedimentos.length ? 'Selecione o procedimento' : 'Nenhum procedimento ativo'}
            value={bookForm.procedimentoId || selectedProcedimento}
            onChange={e => onChangeProcedimentoBook(e.target.value)}
          />
          <Input label="Duração calculada" value={formatDurationLabel(Number(bookForm.duracao || 0))} readOnly />

          <Textarea
            label="Descrição (opcional)"
            placeholder="Descreva o objetivo do agendamento..."
            value={bookForm.descricao}
            onChange={e => setBookForm(f => ({ ...f, descricao: e.target.value }))}
            maxLength={MAX_DESCRICAO_AGENDAMENTO_PROGRAMADO}
            rows={4}
          />
          <p className="text-right text-xs text-slate-500">
            {bookForm.descricao.length}/{MAX_DESCRICAO_AGENDAMENTO_PROGRAMADO}
          </p>

          <AnexosDraft files={bookFiles} onChange={setBookFiles} />

          {bookError && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-sm text-red-400">
              {bookError}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-1">
            <Button variant="secondary" onClick={() => setShowBookModal(false)}>Cancelar</Button>
            <Button onClick={saveBook} disabled={submitting || !bookForm.clienteId || !(bookForm.procedimentoId || selectedProcedimento)}>
              {submitting ? 'Salvando...' : 'Confirmar Agendamento'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ── Modal: Alterar Agendamento ── */}
      <Modal isOpen={!!editItem} onClose={() => setEditItem(null)} title="Alterar Agendamento" size="md">
        <div className="space-y-4">
          <Select
            label="Técnico"
            options={allTecnicos.map(t => ({ value: String(t.id), label: t.nome }))}
            placeholder="Selecione o técnico"
            value={editForm.tecnicoId}
            onChange={e => setEditForm(f => ({ ...f, tecnicoId: e.target.value }))}
          />
          <div className="space-y-2">
            <ClienteSearch
              label="Cliente"
              value={editForm.clienteId}
              onChange={id => setEditForm(f => ({ ...f, clienteId: id }))}
            />
            {editForm.clienteId && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => openClienteDetalhe(editForm.clienteId)}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-blue-500 hover:bg-blue-500/10 transition-colors"
                  title="Ver detalhes do cliente"
                >
                  <Eye className="w-4 h-4" />
                  Ver cliente
                </button>
              </div>
            )}
          </div>
          <Select
            label="Tipo"
            options={TIPOS_AGENDA.map((tipo) => ({ value: tipo, label: tipo }))}
            placeholder="Selecione o tipo"
            value={editForm.tipo}
            onChange={e => setEditForm(f => ({ ...f, tipo: e.target.value }))}
          />
          <Select
            label="Procedimento *"
            options={procedimentos.map((p) => ({ value: String(p.id), label: `${p.nome} · ${formatDurationLabel(p.duracaoMin)}` }))}
            placeholder={procedimentos.length ? 'Selecione o procedimento' : 'Nenhum procedimento ativo'}
            value={editForm.procedimentoId}
            onChange={e => onChangeProcedimentoEdit(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-4">
            <DateInput
              label="Data"
              mode="br"
              value={editForm.data}
              onChange={(value) => setEditForm(f => ({ ...f, data: value }))}
            />
            <Input label="Hora início" type="time" value={editForm.horaInicio} onChange={e => setEditForm(f => ({ ...f, horaInicio: e.target.value }))} />
          </div>
          <Input label="Duração calculada" value={formatDurationLabel(Number(editForm.duracao || 0))} readOnly />
          <Textarea
            label="Descrição"
            placeholder="Descrição..."
            value={editForm.descricao}
            onChange={e => setEditForm(f => ({ ...f, descricao: e.target.value }))}
            maxLength={MAX_DESCRICAO_AGENDAMENTO_PROGRAMADO}
            rows={4}
          />
          <p className="text-right text-xs text-slate-500">
            {editForm.descricao.length}/{MAX_DESCRICAO_AGENDAMENTO_PROGRAMADO}
          </p>
          {editItem && (
            <Anexos tabela="agendamento_programado" registroId={editItem.id} />
          )}
          <div className="flex justify-end gap-3 pt-1">
            <Button variant="secondary" onClick={() => setEditItem(null)}>Cancelar</Button>
            <Button onClick={saveEdit} disabled={savingEdit || !editForm.procedimentoId}>
              {savingEdit ? 'Salvando...' : 'Salvar Alterações'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ── Modal: Alterar Status ── */}
      <Modal isOpen={!!statusItem} onClose={() => setStatusItem(null)} title="Alterar Status" size="sm">
        <div className="space-y-4">
          {statusItem && (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {statusItem.clienteNome || statusItem.tecnicoNome} · {statusItem.horaInicio} em {fmtDate(statusItem.data)}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            {STATUS_OPTS.map(opt => (
              <button
                key={opt.value}
                onClick={() => setNewStatus(opt.value)}
                className={clsx(
                  'px-3 py-2.5 rounded-lg text-sm font-medium border transition-all',
                  newStatus === opt.value
                    ? opt.color + ' ring-2 ring-offset-2 ring-offset-white dark:ring-offset-slate-900 ring-current'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="flex justify-end gap-3 pt-1">
            <Button variant="secondary" onClick={() => setStatusItem(null)}>Cancelar</Button>
            <Button onClick={saveStatus} disabled={savingStatus}>
              {savingStatus ? 'Salvando...' : 'Confirmar'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
