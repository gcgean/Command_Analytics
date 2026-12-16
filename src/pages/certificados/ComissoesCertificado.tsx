import { useCallback, useEffect, useState } from 'react'
import clsx from 'clsx'
import {
  Building2, Copy, ListOrdered, Loader2, Pencil, Plus, Search, Trash2, UserPlus, Users, Wallet,
} from 'lucide-react'
import { api } from '../../services/api'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { ClienteSearch } from '../../components/ui/ClienteSearch'
import { SearchableSelect } from '../../components/ui/SearchableSelect'
import { useToast } from '../../components/ui/Toast'
import type {
  AgenteCertificado, ContadorComissaoCertificado, IndicacaoCertificado,
} from '../../types'

const brl = (v: number) =>
  `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const dataBR = (v?: string | null) => {
  if (!v) return '—'
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : new Date(v).toLocaleDateString('pt-BR')
}
const primeiroDoMes = () => `${new Date().toISOString().slice(0, 7)}-01`
const hoje = () => new Date().toISOString().slice(0, 10)

/** Validade pelo tipo, como no Delphi: A1 = data + 365 dias, A3 = data + 1095 dias. */
type TipoCertificado = 'A1' | 'A3' | ''
const DIAS_VALIDADE: Record<'A1' | 'A3', number> = { A1: 365, A3: 1095 }
function calcularValidade(data: string, tipo: TipoCertificado): string {
  if (!tipo || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return ''
  const d = new Date(`${data}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + DIAS_VALIDADE[tipo])
  return d.toISOString().slice(0, 10)
}
/** No lançamento antigo o tipo não é gravado: deduz pela distância entre as datas. */
function deduzirTipo(data: string, validade: string): TipoCertificado {
  for (const t of ['A1', 'A3'] as const) if (validade && calcularValidade(data, t) === validade) return t
  return ''
}
const CHAVE_ULTIMA_CERTIFICADORA = 'comissoesCertificado.ultimaCertificadora'

type ClienteNovo = { fj: 'F' | 'J'; documento: string; nome: string; celular: string; email: string; observacao: string }
const mascaraDocumento = (v: string, fj: 'F' | 'J') => {
  const d = v.replace(/\D/g, '').slice(0, fj === 'F' ? 11 : 14)
  return fj === 'F'
    ? d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2')
    : d.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2')
}

/** O que a listagem de contadores mostra — as mesmas colunas do cadastro antigo. */
type ContadorCadastro = {
  id: number
  nome: string | null
  nomeComercial: string | null
  cnpj: string | null
  email: string | null
  telefone: string | null
  descricao: string | null
  perfilContador: string | null
  responsavel: string | null
  cidade: string | null
  chavePix: string | null
}

type SubAba = 'gerenciador' | 'cadastro' | 'contadores' | 'agente'

type Rascunho = {
  id?: number
  clienteId: string
  clienteNome: string
  dataIndicacao: string
  valor: string
  percentual: string
  contadorId: string
  certificadoraId: string
  validadeCertificado: string
  tipoCertificado: TipoCertificado
  /** Cliente criado agora pelo "Cliente sem cadastro": não está na lista em cache da busca. */
  clienteCriado?: boolean
}

/**
 * Comissões de certificado digital — equivale ao "Gerenciador de comissões" do sistema
 * legado, nas mesmas tabelas. O percentual não é fixo: o histórico tem 10%, 25%, 40% e 50%,
 * então quem lança escolhe, e a tela mostra o valor resultante antes de gravar.
 */
export function ComissoesCertificado() {
  const { toast } = useToast()
  const [sub, setSub] = useState<SubAba>('gerenciador')
  const [inicio, setInicio] = useState(primeiroDoMes())
  const [fim, setFim] = useState(hoje())
  const [carregando, setCarregando] = useState(true)

  const [itens, setItens] = useState<IndicacaoCertificado[]>([])
  const [totais, setTotais] = useState({ valorOperacao: 0, valorComissao: 0, total: 0 })
  const [contadores, setContadores] = useState<ContadorComissaoCertificado[]>([])
  const [agentes, setAgentes] = useState<AgenteCertificado[]>([])

  const [busca, setBusca] = useState('')
  const [certificadoraId, setCertificadoraId] = useState('')
  const [certificadoras, setCertificadoras] = useState<Array<{ id: number; nome: string }>>([])
  const [listaContadores, setListaContadores] = useState<Array<{ id: number; nome: string }>>([])
  const [buscaContador, setBuscaContador] = useState('')
  const [cadastro, setCadastro] = useState<ContadorCadastro[]>([])
  const [carregandoCadastro, setCarregandoCadastro] = useState(false)
  const [formContador, setFormContador] = useState<Partial<ContadorCadastro> | null>(null)
  const [form, setForm] = useState<Rascunho | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [clienteNovo, setClienteNovo] = useState<ClienteNovo | null>(null)

  const consultar = useCallback(async () => {
    setCarregando(true)
    try {
      const [ind, porContador, ag] = await Promise.all([
        api.getIndicacoesCertificado({
          inicio, fim,
          busca: busca.trim() || undefined,
          certificadoraId: Number(certificadoraId) || undefined,
        }),
        api.getContadoresComissaoCertificado({ inicio, fim }),
        api.getAgentesCertificado({ inicio, fim }),
      ])
      setItens(ind.itens)
      setTotais({ valorOperacao: ind.valorOperacao, valorComissao: ind.valorComissao, total: ind.total })
      setContadores(porContador.itens)
      setAgentes(ag.itens)
    } catch (e: any) {
      toast.error(e?.message || 'Não foi possível consultar o período.')
    } finally {
      setCarregando(false)
    }
  }, [inicio, fim, busca, certificadoraId, toast])

  useEffect(() => { void consultar() }, [])

  const carregarCadastro = useCallback(async () => {
    setCarregandoCadastro(true)
    try {
      const r: any = await api.getContadores(
        buscaContador.trim() ? { search: buscaContador.trim() } : undefined)
      setCadastro(Array.isArray(r) ? r : (r?.data ?? []))
    } catch (e: any) {
      toast.error(e?.message || 'Não foi possível carregar os contadores.')
    } finally {
      setCarregandoCadastro(false)
    }
  }, [buscaContador, toast])

  // Só busca ao abrir a aba: são 134 escritórios, não vale carregar junto com o resto.
  useEffect(() => { if (sub === 'cadastro') void carregarCadastro() }, [sub, carregarCadastro])
  useEffect(() => {
    api.getCertificadoras().then(setCertificadoras).catch(() => {})
    api.getContadoresSelecao().then(setListaContadores).catch(() => {})
  }, [])

  function novo() {
    // Volta a última certificadora usada neste navegador; se ela sumiu da lista, a primeira.
    const ultima = localStorage.getItem(CHAVE_ULTIMA_CERTIFICADORA) ?? ''
    const certificadoraId = certificadoras.some((c) => String(c.id) === ultima)
      ? ultima
      : (certificadoras[0] ? String(certificadoras[0].id) : '')
    const dataIndicacao = hoje()
    setForm({
      clienteId: '', clienteNome: '', dataIndicacao, valor: '', percentual: '',
      contadorId: '', certificadoraId,
      tipoCertificado: 'A1', validadeCertificado: calcularValidade(dataIndicacao, 'A1'),
    })
  }

  /** Ao escolher o cliente, traz o contador já vinculado a ele (como o Delphi). */
  async function escolherCliente(id: string, nome: string, criado = false) {
    if (!form) return
    setForm((f) => f && { ...f, clienteId: id, clienteNome: nome, clienteCriado: criado })
    if (!id) return
    try {
      const r = await api.getContadorDoClienteCertificado(Number(id))
      if (r.contadorId) setForm((f) => f && f.clienteId === id ? { ...f, contadorId: String(r.contadorId) } : f)
    } catch { /* sem contador vinculado: segue em branco */ }
  }

  async function salvarClienteNovo() {
    if (!clienteNovo) return
    if (!clienteNovo.documento.replace(/\D/g, '')) {
      toast.error(clienteNovo.fj === 'F' ? 'Informe o CPF do cliente.' : 'Informe o CNPJ do cliente.'); return
    }
    if (!clienteNovo.nome.trim()) { toast.error('Informe o nome do cliente.'); return }
    setSalvando(true)
    try {
      const r = await api.criarClienteSemCadastroCertificado({
        fj: clienteNovo.fj,
        documento: clienteNovo.documento,
        nome: clienteNovo.nome.trim(),
        celular: clienteNovo.celular.trim() || undefined,
        email: clienteNovo.email.trim() || undefined,
        observacao: clienteNovo.observacao.trim() || undefined,
      })
      toast.success(`Cliente cadastrado (código ${r.id}).`)
      setClienteNovo(null)
      await escolherCliente(String(r.id), r.nome, true)
    } catch (e: any) {
      toast.error(e?.message || 'Não foi possível cadastrar o cliente.')
    } finally {
      setSalvando(false)
    }
  }

  function editar(i: IndicacaoCertificado) {
    setForm({
      id: i.id,
      clienteId: String(i.clienteId ?? ''),
      clienteNome: i.clienteFantasia || i.cliente,
      dataIndicacao: String(i.dataIndicacao ?? '').slice(0, 10),
      valor: String(i.valor),
      percentual: String(i.percentual),
      contadorId: i.contadorId ? String(i.contadorId) : '',
      certificadoraId: i.certificadoraId ? String(i.certificadoraId) : '',
      validadeCertificado: String(i.validadeCertificado ?? '').slice(0, 10),
      tipoCertificado: deduzirTipo(String(i.dataIndicacao ?? '').slice(0, 10),
        String(i.validadeCertificado ?? '').slice(0, 10)),
    })
  }

  async function salvar() {
    if (!form) return
    if (!form.id && !form.clienteId) { toast.error('Escolha o cliente.'); return }
    if (!form.dataIndicacao) { toast.error('Informe a data da indicação.'); return }
    if (!(Number(form.valor) > 0)) { toast.error('Informe o valor da operação.'); return }
    setSalvando(true)
    try {
      const dados = {
        dataIndicacao: form.dataIndicacao,
        valor: Number(form.valor),
        percentual: Number(form.percentual) || 0,
        contadorId: Number(form.contadorId) || 0,
        certificadoraId: Number(form.certificadoraId) || 0,
        validadeCertificado: form.validadeCertificado || undefined,
      }
      if (form.certificadoraId) localStorage.setItem(CHAVE_ULTIMA_CERTIFICADORA, form.certificadoraId)
      if (form.id) {
        await api.atualizarIndicacaoCertificado(form.id, dados)
        toast.success('Lançamento atualizado.')
      } else {
        const r = await api.criarIndicacaoCertificado({ ...dados, clienteId: Number(form.clienteId) })
        toast.success(`Lançamento criado. Comissão: ${brl(r.comissao)}`)
      }
      setForm(null)
      await consultar()
    } catch (e: any) {
      toast.error(e?.message || 'Não foi possível salvar.')
    } finally {
      setSalvando(false)
    }
  }

  async function salvarContador() {
    if (!formContador) return
    const nome = String(formContador.nome ?? '').trim()
    if (!nome) { toast.error('Informe a razão social.'); return }
    setSalvando(true)
    try {
      const dados = {
        nome,
        nomeComercial: formContador.nomeComercial ?? null,
        cnpj: formContador.cnpj ?? null,
        email: formContador.email ?? null,
        telefone: formContador.telefone ?? null,
        descricao: formContador.descricao ?? null,
        perfilContador: formContador.perfilContador ?? null,
        responsavel: formContador.responsavel ?? null,
        cidade: formContador.cidade ?? null,
        chavePix: formContador.chavePix ?? null,
      }
      if (formContador.id) {
        await api.updateContador(formContador.id, dados)
        toast.success('Contador alterado.')
      } else {
        await api.createContador(dados)
        toast.success('Contador cadastrado.')
      }
      setFormContador(null)
      await carregarCadastro()
      // O seletor do lançamento vem da mesma base: atualizar aqui evita cadastrar e não achar.
      api.getContadoresSelecao().then(setListaContadores).catch(() => {})
    } catch (e: any) {
      toast.error(e?.message || 'Não foi possível salvar o contador.')
    } finally {
      setSalvando(false)
    }
  }

  async function excluir(i: IndicacaoCertificado) {
    if (!confirm(
      `Excluir o lançamento #${i.id}?\n\nCliente: ${i.cliente}\nValor: ${brl(i.valor)}`
      + `\nComissão: ${brl(i.comissao)}`)) return
    try {
      await api.excluirIndicacaoCertificado(i.id)
      toast.success('Lançamento excluído.')
      await consultar()
    } catch (e: any) {
      toast.error(e?.message || 'Não foi possível excluir.')
    }
  }

  const copiar = (texto: string | null) => {
    if (!texto) return
    void navigator.clipboard.writeText(texto).then(() => toast.success('Chave PIX copiada.'))
  }

  const comissaoPrevista = form
    ? (Number(form.valor) * (Number(form.percentual) || 0)) / 100
    : 0

  return (
    <div className="space-y-4 pb-10">
      <div className="flex items-center gap-3">
        <div className="p-2.5 rounded-xl bg-emerald-600 text-white"><Wallet size={22} /></div>
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Comissões de Certificado
          </h1>
          <p className="text-slate-600 dark:text-slate-400 text-sm">
            Indicações de certificado digital, comissão dos escritórios e rateio entre os agentes.
          </p>
        </div>
      </div>

      {/* Período e filtros */}
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-[11px] uppercase tracking-wide text-slate-500 mb-1">De</label>
          <input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)}
            className="input-field w-auto" />
        </div>
        <div>
          <label className="block text-[11px] uppercase tracking-wide text-slate-500 mb-1">Até</label>
          <input type="date" value={fim} onChange={(e) => setFim(e.target.value)}
            className="input-field w-auto" />
        </div>
        <select value={certificadoraId} onChange={(e) => setCertificadoraId(e.target.value)}
          className="input-field w-auto">
          <option value="">Todas as certificadoras</option>
          {certificadoras.map((c) => <option key={c.id} value={String(c.id)}>{c.nome}</option>)}
        </select>
        <div className="relative flex-1 min-w-[14rem]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)}
            placeholder="Cliente ou escritório..." className="input-field w-full pl-9" />
        </div>
        <Button size="sm" loading={carregando} onClick={() => void consultar()}>
          <Search className="w-3.5 h-3.5" /> Visualizar
        </Button>
        <Button size="sm" variant="secondary" onClick={novo}>
          <Plus className="w-3.5 h-3.5" /> Lançar indicação
        </Button>
      </div>

      {/* Totais do período — o rodapé do relatório antigo. */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { rotulo: 'Lançamentos', valor: String(totais.total), cor: 'text-slate-900 dark:text-slate-100' },
          { rotulo: 'Valor operação', valor: brl(totais.valorOperacao), cor: 'text-slate-900 dark:text-slate-100' },
          // Esta é a comissão paga aos ESCRITÓRIOS que indicaram. A do agente é outra conta,
          // sai no rateio por certificadora e aparece na sub-aba Comissão agente.
          { rotulo: 'Comissão dos contadores', valor: brl(totais.valorComissao), cor: 'text-emerald-600 dark:text-emerald-400' },
        ].map((k) => (
          <div key={k.rotulo} className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
            <p className="text-xs text-slate-500">{k.rotulo}</p>
            <p className={clsx('text-2xl font-bold mt-0.5', k.cor)}>{k.valor}</p>
          </div>
        ))}
      </div>

      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-700 overflow-x-auto">
        {([
          ['gerenciador', 'Gerenciador', Wallet],
          ['cadastro', 'Listagem de contadores', Building2],
          ['contadores', 'Qtd por contador', ListOrdered],
          ['agente', 'Comissão agente', Users],
        ] as const).map(([id, rotulo, Icone]) => (
          <button key={id} onClick={() => setSub(id)}
            className={clsx('px-4 py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap inline-flex items-center gap-1.5',
              sub === id
                ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200')}>
            <Icone className="w-3.5 h-3.5" /> {rotulo}
          </button>
        ))}
      </div>

      {carregando ? (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-blue-500" /></div>
      ) : sub === 'gerenciador' ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/50">
              <tr className="text-left text-slate-600 dark:text-slate-400">
                <th className="px-3 py-2.5 font-medium">#</th>
                <th className="px-3 py-2.5 font-medium">Indicação</th>
                <th className="px-3 py-2.5 font-medium">Cliente</th>
                <th className="px-3 py-2.5 font-medium">Contabilidade</th>
                <th className="px-3 py-2.5 font-medium text-right">Operação</th>
                <th className="px-3 py-2.5 font-medium text-right">Comissão</th>
                <th className="px-3 py-2.5 font-medium text-right">%</th>
                <th className="px-3 py-2.5 font-medium">Certificadora</th>
                <th className="px-3 py-2.5 font-medium">Usuário</th>
                <th className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {itens.length === 0 ? (
                <tr><td colSpan={10} className="px-4 py-10 text-center text-slate-500">
                  Nenhum lançamento no período.
                </td></tr>
              ) : itens.map((i) => (
                <tr key={i.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/30">
                  <td className="px-3 py-2.5 text-slate-500">{i.id}</td>
                  <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {dataBR(i.dataIndicacao)}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="block text-slate-800 dark:text-slate-100 truncate max-w-[16rem]">
                      {i.clienteFantasia || i.cliente}
                    </span>
                    {i.clienteFantasia && i.cliente !== i.clienteFantasia && (
                      <span className="block text-[11px] text-slate-400 truncate max-w-[16rem]">{i.cliente}</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    {i.escritorio || i.contador ? (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="text-slate-700 dark:text-slate-200 truncate max-w-[12rem]">
                          {i.escritorio || i.contador}
                        </span>
                        {i.chavePix && (
                          <button onClick={() => copiar(i.chavePix)} title={`PIX: ${i.chavePix}`}
                            className="text-slate-400 hover:text-blue-500">
                            <Copy className="w-3 h-3" />
                          </button>
                        )}
                      </span>
                    ) : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-3 py-2.5 text-right text-slate-700 dark:text-slate-200 whitespace-nowrap">
                    {brl(i.valor)}
                  </td>
                  <td className={clsx('px-3 py-2.5 text-right whitespace-nowrap font-medium',
                    i.comissao > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400')}>
                    {brl(i.comissao)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-slate-500">
                    {i.percentual > 0 ? `${i.percentual}%` : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300 truncate max-w-[12rem]">
                    {i.certificadora || '—'}
                  </td>
                  <td className="px-3 py-2.5 text-slate-500">{i.usuario || '—'}</td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    <button onClick={() => editar(i)} title="Alterar"
                      className="text-slate-400 hover:text-blue-500 mr-2">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => void excluir(i)} title="Excluir lançamento"
                      className="text-slate-400 hover:text-red-500">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : sub === 'cadastro' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[16rem]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={buscaContador} onChange={(e) => setBuscaContador(e.target.value)}
                placeholder="Razão social, nome comercial ou CNPJ..."
                className="input-field w-full pl-9" />
            </div>
            <Button size="sm" variant="secondary" loading={carregandoCadastro}
              onClick={() => void carregarCadastro()}>
              <Search className="w-3.5 h-3.5" /> Visualizar
            </Button>
            <Button size="sm" onClick={() => setFormContador({})}>
              <Plus className="w-3.5 h-3.5" /> Novo contador
            </Button>
          </div>
          <p className="text-xs text-slate-500">{cadastro.length} escritório(s)</p>
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/50">
                <tr className="text-left text-slate-600 dark:text-slate-400">
                  <th className="px-3 py-2.5 font-medium">Cód</th>
                  <th className="px-3 py-2.5 font-medium">Razão social</th>
                  <th className="px-3 py-2.5 font-medium">Nome comercial</th>
                  <th className="px-3 py-2.5 font-medium">CNPJ/CPF</th>
                  <th className="px-3 py-2.5 font-medium">E-mail</th>
                  <th className="px-3 py-2.5 font-medium">Telefone</th>
                  <th className="px-3 py-2.5 font-medium">Descrição contábil</th>
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {carregandoCadastro ? (
                  <tr><td colSpan={8} className="px-4 py-10 text-center">
                    <Loader2 className="w-5 h-5 animate-spin text-blue-500 inline" />
                  </td></tr>
                ) : cadastro.length === 0 ? (
                  <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Nenhum contador encontrado.
                  </td></tr>
                ) : cadastro.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/30">
                    <td className="px-3 py-2.5 text-slate-500">{c.id}</td>
                    <td className="px-3 py-2.5 text-slate-800 dark:text-slate-100">{c.nome || '—'}</td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">{c.nomeComercial || '—'}</td>
                    <td className="px-3 py-2.5 text-slate-500 whitespace-nowrap">{c.cnpj || '—'}</td>
                    <td className="px-3 py-2.5 text-slate-500 truncate max-w-[16rem]">{c.email || '—'}</td>
                    <td className="px-3 py-2.5 text-slate-500 whitespace-nowrap">{c.telefone || '—'}</td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">{c.descricao || '—'}</td>
                    <td className="px-3 py-2.5 text-right">
                      <button onClick={() => setFormContador(c)} title="Alterar contador"
                        className="text-slate-400 hover:text-blue-500">
                        <Pencil className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : sub === 'contadores' ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/50">
              <tr className="text-left text-slate-600 dark:text-slate-400">
                <th className="px-3 py-2.5 font-medium">Escritório</th>
                <th className="px-3 py-2.5 font-medium">Responsável</th>
                <th className="px-3 py-2.5 font-medium">Cidade</th>
                <th className="px-3 py-2.5 font-medium text-right">Indicações</th>
                <th className="px-3 py-2.5 font-medium text-right">Operação</th>
                <th className="px-3 py-2.5 font-medium text-right">Comissão</th>
                <th className="px-3 py-2.5 font-medium text-right">%</th>
                <th className="px-3 py-2.5 font-medium">PIX</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {contadores.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                  Nenhuma indicação de contador no período.
                </td></tr>
              ) : contadores.map((c) => (
                <tr key={c.contadorId} className="hover:bg-slate-50 dark:hover:bg-slate-700/30">
                  <td className="px-3 py-2.5 text-slate-800 dark:text-slate-100">
                    {c.escritorio || c.comercial || `Contador #${c.contadorId}`}
                  </td>
                  <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">{c.responsavel || '—'}</td>
                  <td className="px-3 py-2.5 text-slate-500">{c.cidade || '—'}</td>
                  <td className="px-3 py-2.5 text-right font-medium text-slate-800 dark:text-slate-100">
                    {c.indicacoes}
                  </td>
                  <td className="px-3 py-2.5 text-right text-slate-700 dark:text-slate-200">{brl(c.valor)}</td>
                  <td className="px-3 py-2.5 text-right font-medium text-emerald-600 dark:text-emerald-400">
                    {brl(c.comissao)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-slate-500">{c.percentual}%</td>
                  <td className="px-3 py-2.5">
                    {c.chavePix ? (
                      <button onClick={() => copiar(c.chavePix)}
                        className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline">
                        <Copy className="w-3 h-3" /> copiar
                      </button>
                    ) : <span className="text-slate-400 text-xs">sem chave</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-slate-500">
            O percentual sobe com o volume da <strong>equipe</strong> na certificadora: 0% até 10
            certificados, 1% de 11 a 20, 2% de 21 a 30, 3% de 31 a 40, 4% de 41 a 50 e 5% acima de 51.
            Cada pessoa participa pela fatia que emitiu, com teto de 60% — o excedente é
            redistribuído entre todos.
          </p>
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/50">
                <tr className="text-left text-slate-600 dark:text-slate-400">
                  <th className="px-3 py-2.5 font-medium">Usuário</th>
                  <th className="px-3 py-2.5 font-medium">Certificadora</th>
                  <th className="px-3 py-2.5 font-medium text-right">Emitidos</th>
                  <th className="px-3 py-2.5 font-medium text-right">Equipe</th>
                  <th className="px-3 py-2.5 font-medium text-right">Faixa</th>
                  <th className="px-3 py-2.5 font-medium text-right">Fatia</th>
                  <th className="px-3 py-2.5 font-medium text-right">Base</th>
                  <th className="px-3 py-2.5 font-medium text-right">Comissão</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {agentes.length === 0 ? (
                  <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Nenhum certificado com certificadora informada no período.
                  </td></tr>
                ) : agentes.map((a) => (
                  <tr key={`${a.certificadoraId}-${a.usuarioId}`} className="hover:bg-slate-50 dark:hover:bg-slate-700/30">
                    <td className="px-3 py-2.5 text-slate-800 dark:text-slate-100">{a.usuario}</td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">{a.certificadora || '—'}</td>
                    <td className="px-3 py-2.5 text-right text-slate-700 dark:text-slate-200">{a.qtdIndividual}</td>
                    <td className="px-3 py-2.5 text-right text-slate-500">{a.qtdEquipe}</td>
                    <td className="px-3 py-2.5 text-right text-slate-500">{a.percentualAplicado}%</td>
                    <td className="px-3 py-2.5 text-right text-slate-500">
                      {a.participacaoFinal}%
                      {a.participacaoInicial !== a.participacaoFinal && (
                        <span className="block text-[10px] text-slate-400">
                          antes do rateio: {a.participacaoInicial}%
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-700 dark:text-slate-200">{brl(a.baseCalculo)}</td>
                    <td className="px-3 py-2.5 text-right font-medium text-emerald-600 dark:text-emerald-400">
                      {brl(a.comissao)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Novo / alterar contador */}
      {formContador && (
        <Modal isOpen onClose={() => !salvando && setFormContador(null)}
          title={formContador.id ? `Alterar contador #${formContador.id}` : 'Novo contador'} size="lg">
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              {([
                ['nome', 'Razão social', true],
                ['nomeComercial', 'Nome comercial', false],
                ['cnpj', 'CNPJ / CPF', false],
                ['descricao', 'Descrição contábil', false],
                ['responsavel', 'Responsável', false],
                ['email', 'E-mail', false],
                ['telefone', 'Telefone', false],
                ['cidade', 'Cidade', false],
                ['chavePix', 'Chave PIX', false],
              ] as const).map(([campo, rotulo, obrigatorio]) => (
                <div key={campo}>
                  <label className="block text-xs text-slate-500 mb-1">
                    {rotulo}{obrigatorio && <span className="text-red-500 ml-1">*</span>}
                  </label>
                  <input className="input-field w-full"
                    value={String((formContador as any)[campo] ?? '')}
                    onChange={(e) => setFormContador({ ...formContador, [campo]: e.target.value })} />
                </div>
              ))}
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Perfil do contador</label>
              <textarea className="input-field w-full min-h-[4.5rem]"
                value={String(formContador.perfilContador ?? '')}
                onChange={(e) => setFormContador({ ...formContador, perfilContador: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={() => setFormContador(null)} disabled={salvando}>
                Cancelar
              </Button>
              <Button onClick={() => void salvarContador()} disabled={salvando}>
                {salvando && <Loader2 className="w-4 h-4 animate-spin" />} Salvar
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Lançar / alterar indicação */}
      {form && (
        <Modal isOpen onClose={() => !salvando && !clienteNovo && setForm(null)}
          title={form.id ? `Alterar lançamento #${form.id}` : 'Lançar indicação de certificado'} size="md">
          <div className="space-y-4">
            {form.id || form.clienteCriado ? (
              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-slate-400" />
                <span className="text-sm font-medium text-slate-800 dark:text-slate-100 flex-1 truncate">
                  {form.clienteNome}
                  {form.clienteCriado && <span className="ml-2 text-[11px] font-normal text-emerald-600">cadastrado agora</span>}
                </span>
                {!form.id && (
                  <button type="button" className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                    onClick={() => setForm({ ...form, clienteId: '', clienteNome: '', clienteCriado: false })}>
                    Trocar
                  </button>
                )}
              </div>
            ) : (
              <div className="flex items-end gap-2">
                <div className="flex-1 min-w-0">
                  <ClienteSearch label="Cliente do certificado" required value={form.clienteId}
                    onChange={(id, cliente) => void escolherCliente(id, cliente?.nome || cliente?.nomeRazao || '')} />
                </div>
                <Button variant="secondary" title="Cadastrar cliente que ainda não está no sistema"
                  onClick={() => setClienteNovo({ fj: 'J', documento: '', nome: '', celular: '', email: '', observacao: '' })}>
                  <UserPlus className="w-4 h-4" /> Sem cadastro
                </Button>
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-500 mb-1">Tipo do certificado</label>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5">
                {(['A1', 'A3'] as const).map((t) => (
                  <button key={t} type="button"
                    onClick={() => setForm({
                      ...form, tipoCertificado: t,
                      validadeCertificado: calcularValidade(form.dataIndicacao, t),
                    })}
                    className={clsx('px-4 py-1.5 text-sm rounded-md transition-colors',
                      form.tipoCertificado === t
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700')}>
                    {t} <span className="text-[11px] opacity-75">({t === 'A1' ? '1 ano' : '3 anos'})</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  Data da indicação <span className="text-red-500">*</span>
                </label>
                <input type="date" className="input-field w-full" value={form.dataIndicacao}
                  onChange={(e) => setForm({
                    ...form, dataIndicacao: e.target.value,
                    // Com o tipo escolhido, a validade acompanha a data; sem tipo, fica como está.
                    validadeCertificado: form.tipoCertificado
                      ? calcularValidade(e.target.value, form.tipoCertificado)
                      : form.validadeCertificado,
                  })} />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Validade do certificado</label>
                <input type="date" className="input-field w-full" value={form.validadeCertificado}
                  onChange={(e) => setForm({
                    ...form, validadeCertificado: e.target.value,
                    tipoCertificado: deduzirTipo(form.dataIndicacao, e.target.value),
                  })} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Contabilidade que indicou</label>
                <SearchableSelect value={form.contadorId}
                  onChange={(v) => setForm({ ...form, contadorId: v })}
                  placeholder="Sem indicação" searchPlaceholder="Buscar contabilidade..."
                  options={[
                    { value: '', label: 'Sem indicação' },
                    ...listaContadores.map((c) => ({ value: String(c.id), label: c.nome })),
                  ]} />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Certificadora</label>
                <select className="input-field w-full" value={form.certificadoraId}
                  onChange={(e) => {
                    if (e.target.value) localStorage.setItem(CHAVE_ULTIMA_CERTIFICADORA, e.target.value)
                    setForm({ ...form, certificadoraId: e.target.value })
                  }}>
                  <option value="">Não informada</option>
                  {certificadoras.map((c) => <option key={c.id} value={String(c.id)}>{c.nome}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  Valor da operação <span className="text-red-500">*</span>
                </label>
                <input type="number" step="0.01" min="0" className="input-field w-full" value={form.valor}
                  onChange={(e) => setForm({ ...form, valor: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">% de comissão</label>
                <input type="number" step="1" min="0" max="100" className="input-field w-full"
                  value={form.percentual}
                  onChange={(e) => setForm({ ...form, percentual: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Comissão</label>
                <p className="h-10 flex items-center font-bold text-emerald-600 dark:text-emerald-400">
                  {brl(comissaoPrevista)}
                </p>
              </div>
            </div>
            <p className="text-[11px] text-slate-400">
              Sem contabilidade indicando, deixe o percentual em zero — foi assim na maior parte
              dos lançamentos do histórico.
            </p>

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={() => setForm(null)} disabled={salvando}>Cancelar</Button>
              <Button onClick={() => void salvar()} disabled={salvando}>
                {salvando && <Loader2 className="w-4 h-4 animate-spin" />}
                {form.id ? 'Salvar' : 'Lançar'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Cliente sem cadastro — o UCadCliSemCadastro do Delphi */}
      {clienteNovo && (
        <Modal isOpen onClose={() => !salvando && setClienteNovo(null)} title="Cliente sem cadastro" size="md">
          <div className="space-y-3">
            <div className="grid grid-cols-[8rem_1fr] gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Pessoa</label>
                <select className="input-field w-full" value={clienteNovo.fj}
                  onChange={(e) => {
                    const fj = e.target.value as 'F' | 'J'
                    setClienteNovo({ ...clienteNovo, fj, documento: mascaraDocumento(clienteNovo.documento, fj) })
                  }}>
                  <option value="F">Física</option>
                  <option value="J">Jurídica</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  {clienteNovo.fj === 'F' ? 'CPF' : 'CNPJ'} <span className="text-red-500">*</span>
                </label>
                <input className="input-field w-full" inputMode="numeric" autoFocus
                  placeholder={clienteNovo.fj === 'F' ? '000.000.000-00' : '00.000.000/0000-00'}
                  value={clienteNovo.documento}
                  onChange={(e) => setClienteNovo({ ...clienteNovo, documento: mascaraDocumento(e.target.value, clienteNovo.fj) })} />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">
                {clienteNovo.fj === 'F' ? 'Nome' : 'Razão social'} <span className="text-red-500">*</span>
              </label>
              <input className="input-field w-full" maxLength={60} value={clienteNovo.nome}
                onChange={(e) => setClienteNovo({ ...clienteNovo, nome: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Celular</label>
                <input className="input-field w-full" maxLength={13} value={clienteNovo.celular}
                  onChange={(e) => setClienteNovo({ ...clienteNovo, celular: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">E-mail</label>
                <input className="input-field w-full" type="email" maxLength={100} value={clienteNovo.email}
                  onChange={(e) => setClienteNovo({ ...clienteNovo, email: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Observação</label>
              <textarea className="input-field w-full min-h-[4rem]" value={clienteNovo.observacao}
                onChange={(e) => setClienteNovo({ ...clienteNovo, observacao: e.target.value })} />
            </div>
            <p className="text-[11px] text-slate-400">
              O cliente entra ativo e bloqueado, como no cadastro rápido do sistema antigo.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={() => setClienteNovo(null)} disabled={salvando}>Cancelar</Button>
              <Button onClick={() => void salvarClienteNovo()} disabled={salvando}>
                {salvando && <Loader2 className="w-4 h-4 animate-spin" />} Cadastrar
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
