import { useEffect, useRef, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Headphones, Calendar, Monitor,
  Users, BarChart3, GitBranch, Briefcase, BookUser,
  DollarSign, Award, Package,
  Code2, Tag, Video, Target, Server, Database, Store, Percent, Trophy,
  ChevronDown, ChevronRight, LogOut, Command, Menu, X, Star,
  MessageSquare, ClipboardList, Map, TrendingUp, FileText, Search,
  Smartphone, ShoppingBag, Megaphone, Clock, Settings, Receipt, ShieldCheck, Palette, ListChecks, Activity, KeyRound, WalletCards, Wallet, Archive, CreditCard, Bell, Cable, FolderKanban
} from 'lucide-react'
import clsx from 'clsx'
import { useAuthStore } from '../../store/authStore'
import { usePermissions } from '../../contexts/PermissionsContext'

interface NavItem {
  label: string
  icon: React.ReactNode
  to?: string
  recurso?: string
  children?: NavItem[]
}

const navGroups: { group: string; items: NavItem[] }[] = [
  {
    group: 'OPERACIONAL',
    items: [
      { label: 'Comunicados', icon: <Megaphone className="w-4 h-4" />, to: '/comunicados', recurso: 'comunicados' },
      { label: 'Dashboard',            icon: <LayoutDashboard className="w-4 h-4" />, to: '/dashboard',      recurso: 'dashboard' },
      {
        label: 'Atendimentos', icon: <Headphones className="w-4 h-4" />, recurso: 'atendimentos', children: [
          { label: 'Todos Atendimentos', icon: <ClipboardList className="w-4 h-4" />, to: '/atendimentos' },
          { label: 'Novo Atendimento',   icon: <MessageSquare className="w-4 h-4" />, to: '/atendimentos/novo' },
          { label: 'Histórico',          icon: <FileText className="w-4 h-4" />,      to: '/atendimentos/historico' },
          { label: 'Mapa',               icon: <Map className="w-4 h-4" />,           to: '/atendimentos/mapa' },
        ]
      },
      {
        label: 'Agenda', icon: <Calendar className="w-4 h-4" />, children: [
          { label: 'Calendário',    icon: <Calendar className="w-4 h-4" />,     to: '/agenda',              recurso: 'agenda' },
          { label: 'Agendamentos', icon: <ClipboardList className="w-4 h-4" />, to: '/agenda/agendamentos', recurso: 'agenda-agendamentos' },
          { label: 'Lembretes Fixos', icon: <Bell className="w-4 h-4" />, to: '/agenda/lembretes-fixos', recurso: 'agenda-lembretes-fixos' },
        ]
      },
      { label: 'Monitor Atendimentos', icon: <Monitor className="w-4 h-4" />, to: '/monitor', recurso: 'monitor' },
    ]
  },
  {
    group: 'CLIENTES',
    items: [
      { label: 'Clientes',         icon: <Users className="w-4 h-4" />,    to: '/clientes',         recurso: 'clientes' },
      { label: 'Monitor de Backup', icon: <BarChart3 className="w-4 h-4" />,to: '/clientes/monitor', recurso: 'monitor-clientes' },
      { label: 'Dashboard de Mensalidades', icon: <WalletCards className="w-4 h-4" />, to: '/clientes/dashboard-mensalidades', recurso: 'dashboard-mensalidades' },
      {
        label: 'Implantação', icon: <GitBranch className="w-4 h-4" />, recurso: 'implantacao', children: [
          { label: 'Dashboard',      icon: <Activity className="w-4 h-4" />,     to: '/implantacao/dashboard',        recurso: 'implantacao' },
          { label: 'Pipeline',       icon: <GitBranch className="w-4 h-4" />,    to: '/implantacao',                  recurso: 'implantacao' },
          { label: 'Acompanhamento', icon: <ClipboardList className="w-4 h-4" />,to: '/implantacao/acompanhamento',   recurso: 'implantacao-acompanhamento' },
          { label: 'Encerrados',     icon: <Archive className="w-4 h-4" />,      to: '/implantacao/encerrados',       recurso: 'implantacao-concluidos' },
        ]
      },
      { label: 'Triagem Guiada', icon: <ListChecks className="w-4 h-4" />, to: '/triagem', recurso: 'triagem' },
      { label: 'SmartPOS Compatíveis', icon: <Smartphone className="w-4 h-4" />, to: '/smartpos', recurso: 'smartpos' },
      {
        label: 'CRM / Negócios', icon: <Briefcase className="w-4 h-4" />, children: [
          { label: 'Negócios',          icon: <TrendingUp className="w-4 h-4" />, to: '/crm',       recurso: 'crm' },
          { label: 'Pesquisa de Leads', icon: <BookUser className="w-4 h-4" />,   to: '/crm/leads', recurso: 'crm-leads' },
        ]
      },
      { label: 'Contadores', icon: <BookUser className="w-4 h-4" />, to: '/contadores', recurso: 'contadores' },
      { label: 'Maquininhas', icon: <CreditCard className="w-4 h-4" />, to: '/clientes/maquininhas', recurso: 'maquininhas-relatorio' },
    ]
  },
  {
    group: 'FINANCEIRO',
    items: [
      { label: 'Análise Financeira', icon: <DollarSign className="w-4 h-4" />, to: '/financeiro', recurso: 'financeiro' },
      { label: 'Faturamento de Clientes', icon: <CreditCard className="w-4 h-4" />, to: '/financeiro/faturamento', recurso: 'faturamento-clientes' },
      { label: 'Comissões',          icon: <Award className="w-4 h-4" />,      to: '/comissoes',  recurso: 'comissoes' },
      {
        label: 'Planos', icon: <Package className="w-4 h-4" />, recurso: 'planos', children: [
          { label: 'Catálogo de Planos', icon: <ShoppingBag className="w-4 h-4" />, to: '/planos' },
          { label: 'Assinaturas',        icon: <FileText className="w-4 h-4" />,    to: '/planos/assinaturas' },
        ]
      },
    ]
  },
  {
    group: 'DESENVOLVIMENTO',
    items: [
      { label: 'Mapa de Solicitações', icon: <ClipboardList className="w-4 h-4" />, to: '/atendimentos/solicitacoes', recurso: 'solicitacoes' },
      { label: 'Cadastro de Projetos', icon: <FolderKanban className="w-4 h-4" />, to: '/cadastro-projetos', recurso: 'cadastro-projetos' },
      { label: 'Tarefas Dev',       icon: <Code2 className="w-4 h-4" />, to: '/desenvolvimento', recurso: 'desenvolvimento' },
      { label: 'Metas de Tarefas por Período', icon: <ListChecks className="w-4 h-4" />, to: '/metas/periodo', recurso: 'metas-periodo' },
      { label: 'Versões e Licenças',icon: <Tag className="w-4 h-4" />,   to: '/versoes',         recurso: 'versoes' },
    ]
  },
  {
    group: 'MARKETING',
    items: [
      { label: 'Campanhas', icon: <Megaphone className="w-4 h-4" />, to: '/campanhas', recurso: 'campanhas' },
      { label: 'Vídeos',    icon: <Video className="w-4 h-4" />,     to: '/videos',    recurso: 'videos' },
    ]
  },
  {
    group: 'COMERCIAL',
    items: [
      { label: 'Boletim Comercial', icon: <Target className="w-4 h-4" />, to: '/metas', recurso: 'boletim-comercial' },
      // O orçamento é o cálculo que o comercial faz antes de fechar; ficava dentro de Implantação,
      // que é o time que executa depois.
      { label: 'Precificação', icon: <Receipt className="w-4 h-4" />, to: '/implantacao/orcamento', recurso: 'implantacao-orcamento' },
      { label: 'Tabela de Migração', icon: <Database className="w-4 h-4" />, to: '/comercial/migracoes', recurso: 'tabela-migracao' },
      { label: 'Clientes PayCore', icon: <CreditCard className="w-4 h-4" />, to: '/comercial/paycore', recurso: 'paycore-clientes' },
      { label: 'CRM Cilos', icon: <Briefcase className="w-4 h-4" />, to: '/comercial/crm', recurso: 'crm-integracao' },
      { label: 'Revendas', icon: <Store className="w-4 h-4" />, to: '/comercial/revendas', recurso: 'revendas' },
      { label: 'Meu Desempenho', icon: <Trophy className="w-4 h-4" />, to: '/comercial/meu-desempenho', recurso: 'meu-desempenho' },
      { label: 'Remuneração Comercial', icon: <Percent className="w-4 h-4" />, to: '/comercial/remuneracao', recurso: 'remuneracao-comercial' },
    ]
  },
  {
    group: 'CERTIFICADOS DIGITAIS',
    items: [
      { label: 'Controle de Certificados Digitais', icon: <KeyRound className="w-4 h-4" />, to: '/certificados-digitais', recurso: 'certificados-digitais' },
      { label: 'Comissões de Certificado', icon: <Wallet className="w-4 h-4" />, to: '/comissoes-certificado', recurso: 'comissoes-certificado' },
    ]
  },
  {
    group: 'RH',
    items: [
      { label: 'Banco de Horas', icon: <Clock className="w-4 h-4" />, to: '/banco-horas', recurso: 'banco-horas' },
      { label: 'Histórico de Treinamentos', icon: <FileText className="w-4 h-4" />, to: '/historico-treinamentos', recurso: 'historico-treinamentos' },
    ]
  },
  {
    group: 'INFRAESTRUTURA',
    items: [
      { label: 'Servidores em Nuvem', icon: <Server className="w-4 h-4" />,      to: '/servidores',    recurso: 'servidores' },
      { label: 'Conexões',            icon: <Cable className="w-4 h-4" />,       to: '/conexoes',      recurso: 'conexoes' },
      { label: 'Usuários',            icon: <Users className="w-4 h-4" />,       to: '/usuarios',      recurso: 'usuarios' },
      { label: 'Grupos de Acesso',    icon: <ShieldCheck className="w-4 h-4" />, to: '/grupos-acesso', recurso: 'grupos-acesso' },
      { label: 'Chaves de API',       icon: <KeyRound className="w-4 h-4" />,   to: '/chaves-api',    recurso: 'chaves-api' },
      { label: 'Cadastro de Etapas',  icon: <Palette className="w-4 h-4" />,     to: '/cadastro-etapas', recurso: 'cadastro-etapas' },
      { label: 'Cadastro de Procedimentos',  icon: <ClipboardList className="w-4 h-4" />,     to: '/cadastro-procedimentos', recurso: 'cadastro-procedimentos' },
      { label: 'Cadastro de Checklist',  icon: <ListChecks className="w-4 h-4" />,     to: '/cadastro-checklists', recurso: 'cadastro-checklists' },
      { label: 'Cadastro de Serviços',  icon: <Package className="w-4 h-4" />,     to: '/cadastro-servicos', recurso: 'cadastro-servicos' },
      { label: 'Configurações',       icon: <Settings className="w-4 h-4" />,    to: '/configuracoes', recurso: 'configuracoes' },
    ]
  },
]

function filterItems(items: NavItem[], can: (r: string) => boolean): NavItem[] {
  return items
    .filter(item => !item.recurso || can(item.recurso))
    .map(item => {
      if (!item.children) return item
      const filteredChildren = filterItems(item.children, can)
      return { ...item, children: filteredChildren }
    })
    .filter(item => !item.children || item.children.length > 0)
}

function filterGroups(groups: typeof navGroups, can: (r: string) => boolean) {
  return groups
    .map(g => ({ ...g, items: filterItems(g.items, can) }))
    .filter(g => g.items.length > 0)
}

// Favoritos ficam por usuário e por navegador. Guarda só o endereço da tela: o que aparece vem do
// menu já filtrado por permissão, então favorito de tela que a pessoa perdeu acesso some sozinho.
const chaveFavoritos = (usuarioId: number | string | undefined) => `sidebar:favoritos:${usuarioId ?? 'anonimo'}`

function lerFavoritos(chave: string): string[] {
  try {
    const salvo = JSON.parse(localStorage.getItem(chave) ?? '[]')
    return Array.isArray(salvo) ? salvo.filter((v) => typeof v === 'string') : []
  } catch {
    return []
  }
}

/** Todos os itens clicáveis do menu, com o nome do grupo pai quando for submenu. */
function itensFolha(items: NavItem[], pai?: string): Array<NavItem & { rotulo: string }> {
  return items.flatMap((item) =>
    item.children
      ? itensFolha(item.children, item.label)
      : item.to
        ? [{ ...item, rotulo: pai ? `${pai} › ${item.label}` : item.label }]
        : []
  )
}

function NavItemComponent({
  item,
  depth = 0,
  collapsed,
  onNavigate,
  favoritos,
  alternarFavorito,
  rotulo,
}: {
  item: NavItem
  depth?: number
  collapsed: boolean
  onNavigate: () => void
  favoritos: string[]
  alternarFavorito: (to: string) => void
  rotulo?: string
}) {
  const [open, setOpen] = useState(false)

  if (item.children) {
    if (collapsed) return null
    return (
      <div>
        <button
          onClick={() => setOpen(!open)}
          className={clsx('sidebar-link w-full', depth > 0 && 'pl-6')}
        >
          {item.icon}
          <span className="flex-1 text-left">{item.label}</span>
          {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        </button>
        {open && (
          <div className="mt-0.5 ml-3 pl-3 border-l border-slate-200 dark:border-slate-700">
            {item.children.map(child => (
              <NavItemComponent
                key={child.label}
                item={child}
                depth={depth + 1}
                collapsed={collapsed}
                onNavigate={onNavigate}
                favoritos={favoritos}
                alternarFavorito={alternarFavorito}
              />
            ))}
          </div>
        )}
      </div>
    )
  }

  if (collapsed) {
    return (
      <NavLink
        to={item.to!}
        title={item.label}
        onClick={onNavigate}
        className={({ isActive }) =>
          clsx(
            'flex items-center justify-center p-2.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-800 transition-all duration-200',
            isActive && 'text-white bg-blue-600 hover:bg-blue-600'
          )
        }
      >
        {item.icon}
      </NavLink>
    )
  }

  const favorito = favoritos.includes(item.to!)
  return (
    <div className="group relative">
      <NavLink
        to={item.to!}
        onClick={onNavigate}
        className={({ isActive }) =>
          clsx('sidebar-link pr-8', isActive && 'active', depth > 0 && 'text-xs py-2')
        }
      >
        {item.icon}
        <span className="truncate">{rotulo ?? item.label}</span>
      </NavLink>
      {/* Fora do link: clicar na estrela não pode navegar. */}
      <button
        type="button"
        onClick={() => alternarFavorito(item.to!)}
        title={favorito ? 'Remover dos favoritos' : 'Fixar nos favoritos'}
        aria-label={favorito ? 'Remover dos favoritos' : 'Fixar nos favoritos'}
        className={clsx(
          'absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded transition-opacity',
          favorito
            ? 'text-amber-500 opacity-100'
            : 'text-slate-400 hover:text-amber-500 opacity-0 group-hover:opacity-100 focus:opacity-100'
        )}
      >
        <Star className={clsx('w-3.5 h-3.5', favorito && 'fill-amber-400')} />
      </button>
    </div>
  )
}

/**
 * Compara ignorando acento e caixa: o menu tem "Precificação", "Comissões", "Implantação",
 * e quem procura digita "precificacao" ou "comissoes" sem pensar duas vezes.
 */
const normalizar = (t: string) =>
  t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

interface SidebarProps {
  open: boolean
  onToggle: () => void
  onNavigate: () => void
}

export function Sidebar({ open, onToggle, onNavigate }: SidebarProps) {
  const logout = useAuthStore(s => s.logout)
  const user = useAuthStore(s => s.user)
  const navigate = useNavigate()
  const { can } = usePermissions()

  // On desktop: open=true → full, open=false → icon-only
  // On mobile:  open=true → drawer over content, open=false → hidden
  const collapsed = !open

  const visibleGroups = filterGroups(navGroups, can)

  const chave = chaveFavoritos(user?.id)
  const [favoritos, setFavoritos] = useState<string[]>(() => lerFavoritos(chave))
  useEffect(() => setFavoritos(lerFavoritos(chave)), [chave])

  const [busca, setBusca] = useState('')
  const campoBusca = useRef<HTMLInputElement>(null)

  // Ctrl+K / Cmd+K é o atalho que todo mundo já tenta antes de procurar com o mouse.
  useEffect(() => {
    const atalho = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (collapsed) onToggle()
        setTimeout(() => campoBusca.current?.focus(), 50)
      }
    }
    window.addEventListener('keydown', atalho)
    return () => window.removeEventListener('keydown', atalho)
  }, [collapsed, onToggle])

  const alternarFavorito = (to: string) => {
    setFavoritos((atuais) => {
      const novos = atuais.includes(to) ? atuais.filter((f) => f !== to) : [...atuais, to]
      try {
        localStorage.setItem(chave, JSON.stringify(novos))
      } catch {
        /* sem storage: continua valendo só nesta sessão */
      }
      return novos
    })
  }

  // Na ordem em que foram fixados; só telas que a pessoa ainda pode abrir.
  const disponiveis = visibleGroups.flatMap((g) => itensFolha(g.items))
  const itensFavoritos = favoritos.flatMap((to) => disponiveis.filter((i) => i.to === to).slice(0, 1))

  const termo = busca.trim()
  const resultados = termo
    ? disponiveis.filter((i) => normalizar(i.rotulo).includes(normalizar(termo)))
    : []

  // Navegar fecha a busca: deixar o filtro aceso esconderia o menu inteiro na tela seguinte.
  const aoNavegar = () => { setBusca(''); onNavigate() }

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  const iniciais = user?.nome
    ?.split(' ')
    .map(n => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'CA'

  return (
    <>
      {/* Mobile overlay */}
      {open && (
        <div
          className="fixed inset-0 bg-black/50 z-20 lg:hidden"
          onClick={onToggle}
        />
      )}

      <aside
        className={clsx(
          'fixed top-0 left-0 h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 z-30 flex flex-col transition-all duration-300',
          open
            ? 'translate-x-0 w-64'
            : '-translate-x-full lg:translate-x-0 lg:w-16'
        )}
      >
        {/* Logo */}
        <div className="flex items-center gap-3 p-4 border-b border-slate-200 dark:border-slate-800 min-h-[64px]">
          <div className="flex-shrink-0 w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center">
            <Command className="w-5 h-5 text-white" />
          </div>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">Command Analytics</p>
              <p className="text-xs text-slate-500 truncate">Cilos Sistema</p>
            </div>
          )}
          <button
            onClick={onToggle}
            className="ml-auto text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 p-1 rounded hidden lg:flex"
          >
            {collapsed ? <Menu className="w-4 h-4" /> : <X className="w-4 h-4" />}
          </button>
        </div>

        {/* Busca de menu: o sistema passou de cinquenta telas, e rolar procurando pelo nome
            virou o caminho mais lento para chegar em qualquer uma delas. */}
        {!collapsed && (
          <div className="px-3 pt-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                ref={campoBusca}
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setBusca('')
                  if (e.key === 'Enter' && resultados[0]?.to) {
                    navigate(resultados[0].to)
                    aoNavegar()
                  }
                }}
                placeholder="Buscar menu..."
                aria-label="Buscar menu"
                className="w-full pl-8 pr-7 py-1.5 text-sm rounded-lg bg-slate-100 dark:bg-slate-800 border border-transparent focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none transition-colors"
              />
              {busca && (
                <button type="button" onClick={() => setBusca('')} aria-label="Limpar busca"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto py-4 px-2 space-y-4">
          {termo && (
            <div>
              <p className="px-3 mb-1 text-xs font-semibold text-slate-600 uppercase tracking-widest">
                {resultados.length} resultado{resultados.length === 1 ? '' : 's'}
              </p>
              {resultados.length === 0 ? (
                <p className="px-3 py-4 text-xs text-slate-400">
                  Nenhum menu com esse nome. Telas sem permissão não aparecem na busca.
                </p>
              ) : (
                <div className="space-y-0.5">
                  {resultados.map((item) => (
                    <NavItemComponent
                      key={`busca-${item.to}`}
                      item={item}
                      rotulo={item.rotulo}
                      collapsed={collapsed}
                      onNavigate={aoNavegar}
                      favoritos={favoritos}
                      alternarFavorito={alternarFavorito}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
          {!termo && itensFavoritos.length > 0 && (
            <div>
              {!collapsed && (
                <p className="px-3 mb-1 text-xs font-semibold text-amber-600 dark:text-amber-500 uppercase tracking-widest flex items-center gap-1">
                  <Star className="w-3 h-3 fill-amber-400" /> Favoritos
                </p>
              )}
              <div className={clsx('space-y-0.5', !collapsed && 'pb-3 border-b border-slate-200 dark:border-slate-800')}>
                {itensFavoritos.map(item => (
                  <NavItemComponent
                    key={`fav-${item.to}`}
                    item={item}
                    rotulo={item.rotulo}
                    collapsed={collapsed}
                    onNavigate={onNavigate}
                    favoritos={favoritos}
                    alternarFavorito={alternarFavorito}
                  />
                ))}
              </div>
            </div>
          )}
          {!termo && visibleGroups.map(group => (
            <div key={group.group}>
              {!collapsed && (
                <p className="px-3 mb-1 text-xs font-semibold text-slate-600 uppercase tracking-widest">
                  {group.group}
                </p>
              )}
              <div className="space-y-0.5">
                {group.items.map(item => (
                  <NavItemComponent
                    key={item.label}
                    item={item}
                    collapsed={collapsed}
                    onNavigate={onNavigate}
                    favoritos={favoritos}
                    alternarFavorito={alternarFavorito}
                  />
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* Footer */}
        <div className="p-2 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-1">
          <button
            onClick={() => { navigate('/perfil'); onNavigate() }}
            title="Meu Perfil"
            className={clsx(
              'flex items-center gap-2 px-2 py-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all duration-200',
              collapsed && 'w-full justify-center'
            )}
          >
            <div className="w-6 h-6 bg-blue-600 rounded-full flex items-center justify-center flex-shrink-0">
              <span className="text-xs font-bold text-white">{iniciais.slice(0, 1)}</span>
            </div>
            {!collapsed && <span className="text-sm font-medium truncate">{user?.nome?.split(' ')[0]}</span>}
          </button>
          <button
            onClick={handleLogout}
            title="Sair"
            className={clsx(
              'flex items-center gap-3 px-3 py-2.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 transition-all duration-200 text-sm font-medium',
              collapsed ? 'w-full justify-center' : 'flex-1'
            )}
          >
            <LogOut className="w-4 h-4 flex-shrink-0" />
            {!collapsed && <span>Sair</span>}
          </button>
        </div>
      </aside>
    </>
  )
}
