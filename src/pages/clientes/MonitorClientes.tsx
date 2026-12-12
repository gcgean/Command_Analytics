import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle, CheckCircle, ChevronDown, ChevronRight, CloudOff, Copy, Database,
  HardDriveDownload, Loader2, RefreshCcw, Search, ShoppingCart, XCircle,
} from 'lucide-react'
import clsx from 'clsx'
import { Card } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Select } from '../../components/ui/Select'
import { useToast } from '../../components/ui/Toast'
import { api } from '../../services/api'
import type { MonitorBackup, MonitorBackupItem, SituacaoBackup } from '../../types'

type Filtro = 'problemas' | 'erro' | 'atrasado' | 'nunca' | 'ok' | 'todos'

const SITUACAO_BADGE: Record<SituacaoBackup, { label: string; classe: string }> = {
  erro: { label: 'Erro no backup', classe: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300' },
  nunca: { label: 'Nunca enviou', classe: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300' },
  atrasado: { label: 'Atrasado', classe: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' },
  ok: { label: 'Em dia', classe: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' },
}

const JANELAS_VENDA = [3, 7, 15, 30]
const TOLERANCIAS = [1, 2, 3, 7]

/** "2026-12-11 18:47" → "11/12 18:47". A string já vem no horário do servidor. */
function exibirData(valor: string | null): string {
  if (!valor) return '—'
  const [data, hora = ''] = valor.split(' ')
  const [ano, mes, dia] = data.split('-')
  if (!ano || !mes || !dia) return valor
  const anoCurto = ano.slice(2)
  return `${dia}/${mes}/${anoCurto}${hora ? ` ${hora}` : ''}`
}

function exibirTamanho(mb: number | null): string {
  if (mb == null || mb <= 0) return '—'
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb} MB`
}

/** As mensagens do Delphi vêm longas e com quebras; a tabela mostra a primeira linha. */
function resumirErro(erro: string | null): string {
  if (!erro) return ''
  return erro.replace(/\s+/g, ' ').trim()
}

export function MonitorClientes() {
  const navigate = useNavigate()
  const { toast } = useToast()

  const [dados, setDados] = useState<MonitorBackup | null>(null)
  const [loading, setLoading] = useState(true)
  const [filtro, setFiltro] = useState<Filtro>('problemas')
  const [diasVenda, setDiasVenda] = useState(7)
  const [diasBackup, setDiasBackup] = useState(2)
  const [busca, setBusca] = useState('')
  const [buscaAplicada, setBuscaAplicada] = useState('')
  const [expandida, setExpandida] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.getMonitorBackup({
        diasVenda,
        diasBackup,
        situacao: filtro,
        search: buscaAplicada || undefined,
      })
      setDados(data)
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível carregar o monitor de backup.')
    } finally {
      setLoading(false)
    }
  }, [diasVenda, diasBackup, filtro, buscaAplicada, toast])

  useEffect(() => { carregar() }, [carregar])

  const resumo = dados?.resumo
  const itens = dados?.itens ?? []

  const emDia = useMemo(
    () => Math.max((resumo?.instalacoes ?? 0) - (resumo?.comProblema ?? 0), 0),
    [resumo],
  )

  const cartoes: Array<{ chave: Filtro; label: string; valor: number; icon: typeof CloudOff; cor: string; nota: string }> = [
    { chave: 'todos', label: 'Vendendo no período', valor: resumo?.instalacoes ?? 0, icon: ShoppingCart, cor: 'text-slate-600 dark:text-slate-300', nota: `${resumo?.clientes ?? 0} clientes` },
    { chave: 'problemas', label: 'Com problema de backup', valor: resumo?.comProblema ?? 0, icon: AlertTriangle, cor: 'text-rose-600 dark:text-rose-400', nota: `${resumo?.clientesComProblema ?? 0} clientes` },
    { chave: 'erro', label: 'Backup com erro', valor: resumo?.comErro ?? 0, icon: XCircle, cor: 'text-rose-600 dark:text-rose-400', nota: 'o sistema reportou falha' },
    { chave: 'atrasado', label: `Sem subir há +${diasBackup}d`, valor: resumo?.atrasadas ?? 0, icon: CloudOff, cor: 'text-amber-600 dark:text-amber-400', nota: 'sem erro, simplesmente parou' },
    { chave: 'ok', label: 'Em dia', valor: emDia, icon: CheckCircle, cor: 'text-emerald-600 dark:text-emerald-400', nota: 'backup chegou no FTP' },
  ]

  function abrirCliente(item: MonitorBackupItem) {
    navigate(`/clientes/${item.clienteId}`)
  }

  async function copiar(texto: string, oque: string) {
    try {
      await navigator.clipboard.writeText(texto)
      toast.success(`${oque} copiado.`)
    } catch {
      toast.error('O navegador não deixou copiar. Selecione o texto na tela.')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-500/10 rounded-lg">
            <HardDriveDownload className="w-6 h-6 text-blue-500" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Monitor de Backup</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Clientes que estão vendendo no sistema mas cujo backup não está chegando no FTP da Command.
            </p>
          </div>
        </div>
        <Button variant="secondary" onClick={carregar} disabled={loading}>
          <RefreshCcw className={clsx('w-4 h-4 mr-2', loading && 'animate-spin')} />
          Atualizar
        </Button>
      </div>

      {/* Cartões — clicar filtra a lista */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {cartoes.map((c) => {
          const ativo = filtro === c.chave
          return (
            <button
              key={c.chave}
              onClick={() => setFiltro(c.chave)}
              className={clsx(
                'text-left rounded-xl border p-4 transition-colors',
                ativo
                  ? 'border-blue-400 bg-blue-50 dark:border-blue-500/50 dark:bg-blue-500/10'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-blue-300 dark:hover:border-blue-500/40',
              )}
            >
              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide flex items-center gap-1">
                <c.icon className="w-3.5 h-3.5" /> {c.label}
              </p>
              <p className={clsx('text-2xl font-bold mt-1', c.cor)}>{c.valor}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">{c.nota}</p>
            </button>
          )
        })}
      </div>

      {/* Filtros */}
      <Card padding="sm">
        <div className="flex flex-col lg:flex-row gap-3 lg:items-end">
          <div className="flex-1">
            <label className="block text-sm font-medium text-slate-600 dark:text-slate-300 mb-1.5">Buscar</label>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') setBuscaAplicada(busca.trim()) }}
                onBlur={() => setBuscaAplicada(busca.trim())}
                placeholder="Cliente, cidade, pasta do FTP ou código"
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>
          </div>
          <Select
            label="Considerar vendendo nos últimos"
            value={String(diasVenda)}
            onChange={(e) => setDiasVenda(Number(e.target.value))}
            options={JANELAS_VENDA.map((d) => ({ value: String(d), label: `${d} dias` }))}
          />
          <Select
            label="Atrasado a partir de"
            value={String(diasBackup)}
            onChange={(e) => setDiasBackup(Number(e.target.value))}
            options={TOLERANCIAS.map((d) => ({ value: String(d), label: d === 1 ? '1 dia' : `${d} dias` }))}
          />
        </div>
        <p className="text-[11px] text-slate-500 mt-2">
          Cada linha é uma instalação (cliente + pasta no FTP). Só entram instalações que venderam no período —
          é isso que separa a instalação viva da pasta abandonada.
          {resumo && resumo.ignorados > 0 && (
            <> {resumo.ignorados} instalação(ões) fora da conta por estarem marcadas como “não verificar backup”.</>
          )}
        </p>
      </Card>

      {/* Lista */}
      <Card padding="none">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16">
            <Loader2 className="w-7 h-7 text-blue-500 animate-spin" />
            <p className="text-sm text-slate-500">Carregando...</p>
          </div>
        ) : itens.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center px-6">
            <CheckCircle className="w-8 h-8 text-emerald-500" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Nada para acompanhar aqui</p>
            <p className="text-xs text-slate-500">
              Nenhuma instalação se encaixa nesse filtro com os parâmetros atuais.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className="table-header w-8" aria-label="Detalhes" />
                  {['Cliente', 'Instalação (pasta no FTP)', 'Última venda', 'Último envio', 'Sem backup', 'Banco', 'Situação'].map((h) => (
                    <th key={h} className="table-header whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {itens.map((item, i) => {
                  const badge = SITUACAO_BADGE[item.situacao] ?? SITUACAO_BADGE.ok
                  const erro = resumirErro(item.erroBackup)
                  const chave = `${item.clienteId}-${item.codEmp ?? 0}-${i}`
                  const aberta = expandida === chave
                  return (
                    <Fragment key={chave}>
                    <tr
                      className="border-t border-slate-100 dark:border-slate-700/60 hover:bg-slate-50 dark:hover:bg-slate-700/30"
                    >
                      <td className="table-cell align-top">
                        <button
                          onClick={() => setExpandida(aberta ? null : chave)}
                          className="p-1 rounded text-slate-400 hover:text-blue-500 hover:bg-blue-500/10"
                          title={aberta ? 'Fechar detalhes' : 'Ver caminho completo e erro'}
                          aria-expanded={aberta}
                        >
                          {aberta ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </button>
                      </td>
                      <td className="table-cell">
                        <button
                          onClick={() => abrirCliente(item)}
                          className="font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 text-left"
                        >
                          {item.cliente}
                        </button>
                        <p className="text-[11px] text-slate-500">
                          #{item.clienteId}
                          {item.cidade ? ` · ${item.cidade}` : ''}{item.uf ? `/${item.uf}` : ''}
                          {item.telefone ? ` · ${item.telefone}` : ''}
                        </p>
                      </td>
                      <td className="table-cell max-w-[20rem]">
                        <p className="truncate text-slate-600 dark:text-slate-300" title={item.pasta ?? ''}>
                          {item.pasta || '—'}
                        </p>
                        {erro && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400 truncate" title={erro}>
                            {erro}
                          </p>
                        )}
                      </td>
                      <td className="table-cell whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {exibirData(item.ultimaVenda)}
                      </td>
                      <td className="table-cell whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {exibirData(item.ultimoFtp)}
                      </td>
                      <td className="table-cell whitespace-nowrap">
                        {item.diasSemBackup == null ? (
                          <span className="font-semibold text-rose-600 dark:text-rose-400">nunca</span>
                        ) : (
                          <span className={clsx(
                            'font-semibold',
                            item.diasSemBackup > 7 ? 'text-rose-600 dark:text-rose-400'
                              : item.diasSemBackup >= diasBackup ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400',
                          )}>
                            {item.diasSemBackup}d
                          </span>
                        )}
                      </td>
                      <td className="table-cell whitespace-nowrap text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Database className="w-3.5 h-3.5" /> {exibirTamanho(item.tamanhoBancoMb)}
                        </span>
                      </td>
                      <td className="table-cell whitespace-nowrap">
                        <span className={clsx('px-2 py-0.5 rounded-full text-[11px] font-medium', badge.classe)}>
                          {badge.label}
                        </span>
                      </td>
                    </tr>
                    {aberta && (
                      <tr className="bg-slate-50 dark:bg-slate-900/40">
                        <td />
                        <td colSpan={6} className="px-4 py-3 space-y-3">
                          <div>
                            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1">
                              Pasta no FTP da Command
                            </p>
                            <div className="flex items-start gap-2">
                              <code className="flex-1 text-xs break-all text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-2 py-1.5">
                                {item.pasta || '—'}
                              </code>
                              {item.pasta && (
                                <button
                                  onClick={() => copiar(item.pasta as string, 'Caminho da pasta')}
                                  className="p-1.5 rounded text-slate-400 hover:text-blue-500 hover:bg-blue-500/10"
                                  title="Copiar caminho"
                                >
                                  <Copy className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                          {item.erroBackup && (
                            <div>
                              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1">
                                Erro relatado pelo sistema do cliente
                              </p>
                              <div className="flex items-start gap-2">
                                <pre className="flex-1 text-xs whitespace-pre-wrap break-all text-rose-700 dark:text-rose-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-2 py-1.5">
{item.erroBackup}
                                </pre>
                                <button
                                  onClick={() => copiar(item.erroBackup as string, 'Erro')}
                                  className="p-1.5 rounded text-slate-400 hover:text-blue-500 hover:bg-blue-500/10"
                                  title="Copiar erro"
                                >
                                  <Copy className="w-4 h-4" />
                                </button>
                              </div>
                              <p className="text-[11px] text-slate-500 mt-1">
                                Quando a falha é no banco, o caminho do arquivo .FDB na máquina do cliente aparece nessa mensagem.
                              </p>
                            </div>
                          )}
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                            <div>
                              <p className="text-slate-500">Último backup gerado</p>
                              <p className="text-slate-700 dark:text-slate-200">{exibirData(item.ultimoBackup)}</p>
                            </div>
                            <div>
                              <p className="text-slate-500">Última sincronização</p>
                              <p className="text-slate-700 dark:text-slate-200">{exibirData(item.ultimaSincronizacao)}</p>
                            </div>
                            <div>
                              <p className="text-slate-500">Versão retaguarda</p>
                              <p className="text-slate-700 dark:text-slate-200">{item.versaoRetaguarda || '—'}</p>
                            </div>
                            <div>
                              <p className="text-slate-500">Caixas ativos</p>
                              <p className="text-slate-700 dark:text-slate-200">{item.caixas ?? '—'}</p>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
            {dados && itens.length >= dados.parametros.limite && (
              <p className="px-4 py-3 text-xs text-slate-500 border-t border-slate-100 dark:border-slate-700/60">
                Mostrando as {dados.parametros.limite} primeiras. Use a busca para estreitar a lista.
              </p>
            )}
          </div>
        )}
      </Card>
    </div>
  )
}
