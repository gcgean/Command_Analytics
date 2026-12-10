import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '../database/client'
import { authMiddleware } from '../middleware/auth'
import { sqlClienteVisivelNaImplantacao } from '../utils/paycoreClientes'
import { initEtapas } from '../utils/etapas'
import { initChecklists } from '../utils/checklists'
import { initServicos } from '../utils/servicos'
import { registrarNotificacao } from '../utils/notificacoesAgendamento'
import { TelegramService } from '../services/telegram'
import { registrarAuditoria } from '../utils/auditoria'
import { getUserPermissions } from './grupos'

type EtapaBase = {
  status: number
  nome: string
  descricao: string
  cor: string
  slaDias: number
}

type ClienteImplantacaoRow = {
  clienteId: number
  clienteNome: string | null
  nomeFantasia: string | null
  cnpj: string | null
  cidade: string | null
  uf: string | null
  celular: string | null
  telefone: string | null
  email: string | null
  statusInstal: number | null
  statusPrimPgto: string | null
  dtPrimeiroPgto: Date | null
  ultimaVenda: Date | null
  dataCadastro: Date | null
  observacoes: string | null
  responsavelId: number | null
  responsavelNome: string | null
  responsavelAtualizadoEm: Date | null
  dtStatus1: Date | null
  dtStatus2: Date | null
  dtStatus3: Date | null
  dtStatus4: Date | null
  dtStatus5: Date | null
  dtStatus6: Date | null
  dtStatus7: Date | null
  dtStatus8: Date | null
  dtStatus9: Date | null
  dtStatus10: Date | null
  dtStatus11: Date | null
  dtStatus12: Date | null
  dtStatus13: Date | null
  dtStatus14: Date | null
  dtStatus15: Date | null
  dtStatus16: Date | null
}

type ProcessoImplantacaoRow = {
  processoId: number
  clienteId: number
  tipo: string
  titulo: string | null
  servicoNome: string | null
  servicoId: number | null
  statusAtual: number | null
  observacao: string | null
  dataLimite: Date | null
  processoPrincipal: number | boolean
  criadoEm: Date | null
  atualizadoEm: Date | null
  responsavelId: number | null
  responsavelNome: string | null
  responsavelAtualizadoEm: Date | null
  criadoPor: number | null
  criadorNome: string | null
}

type ChecklistRow = {
  id: number
  nome: string
  descricao: string | null
  itens: string | null
  etapas: string | null
  telas: string | null
  ativo: number | boolean
  ordem: number
}

type MarcacaoRow = {
  cliente_id: number
  processo_id: number | null
  checklist_id: number
  item_indice: number
  marcado: number | boolean
  observacao: string | null
}

type ChecklistClienteRow = {
  cliente_id: number
  processo_id: number | null
  checklist_id: number
}

type EtapaConfigRow = {
  nome: string
  cor: string
  ordem: number
  telas: string | null
  ativo: number | boolean
  status_ref: number | null
  sla_dias: number | null
}

type StatusMovRow = {
  cliente_id: number
  processo_id: number | null
  ultima_data: Date | null
}

type TimelineRow = {
  id: number
  processo_id: number | null
  tipo: string
  status_origem: number | null
  status_destino: number | null
  checklist_id: number | null
  item_indice: number | null
  marcado: number | boolean | null
  responsavel_id: number | null
  responsavel_nome: string | null
  observacao: string | null
  usuario_id: number | null
  usuario_nome: string | null
  data_hora: Date
}

type UsuarioAtivoRow = {
  id: number
  nome: string | null
}

type ProcessoContextoRow = {
  processoId: number
  clienteId: number
  tipo: string
  titulo: string | null
  servicoNome: string | null
  servicoId: number | null
  statusAtual: number | null
  observacao: string | null
  processoPrincipal: number | boolean
}

// A ORDEM deste array define a ordem de exibição (colunas do Kanban, dropdowns e dashboard).
// O campo `status` é uma IDENTIDADE FIXA amarrada a colunas legadas no banco (DT_em_instalacao, etc.)
// e ao STATUS_INSTAL dos clientes — NÃO renumere o significado de um status existente.
// Novas etapas recebem status novos (17+). O número sequencial exibido vem de `ordem` (posição+1).
const ETAPAS_PADRAO: EtapaBase[] = [
  { status: 17, nome: 'Levantamento / Kickoff', descricao: 'Reunião inicial de levantamento de requisitos e alinhamento', cor: '#8b5cf6', slaDias: 3 },
  { status: 8, nome: 'Teste Demonstração', descricao: 'Cliente em período de validação/trial', cor: '#334155', slaDias: 10 },
  { status: 1, nome: 'Aguardando Instalação', descricao: 'Cliente aguardando início da implantação', cor: '#3b82f6', slaDias: 2 },
  { status: 11, nome: 'Aguardando Cliente para Instalação', descricao: 'Dependência de retorno/aprovação do cliente', cor: '#0ea5e9', slaDias: 5 },
  { status: 2, nome: 'Em Instalação', descricao: 'Processo técnico de instalação em execução', cor: '#2563eb', slaDias: 5 },
  { status: 18, nome: 'Parametrização / Config. Fiscal', descricao: 'Configuração de regras do negócio (regime, NFC-e/NF-e/TEF)', cor: '#0891b2', slaDias: 4 },
  { status: 12, nome: 'Aguardando Migração', descricao: 'Preparação para migração de dados', cor: '#64748b', slaDias: 5 },
  { status: 15, nome: 'Em Migração', descricao: 'Migração de dados em execução', cor: '#1d4ed8', slaDias: 7 },
  { status: 16, nome: 'Em Conferência de Migração', descricao: 'Validação da migração com o cliente', cor: '#1f2937', slaDias: 4 },
  { status: 3, nome: 'Agendar Treinamento', descricao: 'Aguardando agendamento com o cliente', cor: '#4f46e5', slaDias: 3 },
  { status: 4, nome: 'Reagendar Treinamento', descricao: 'Treinamento precisa de nova data', cor: '#7c3aed', slaDias: 4 },
  { status: 13, nome: 'Primeiro Treinamento', descricao: 'Primeiro ciclo de treinamento em andamento', cor: '#14b8a6', slaDias: 3 },
  { status: 14, nome: 'Segundo Treinamento', descricao: 'Segundo ciclo de treinamento em andamento', cor: '#22c55e', slaDias: 3 },
  { status: 5, nome: 'Treinamento Concluído', descricao: 'Treinamentos iniciais finalizados', cor: '#16a34a', slaDias: 2 },
  { status: 19, nome: 'Go-live / Homologação', descricao: 'Cliente em produção real, emitindo/operando de verdade', cor: '#059669', slaDias: 5 },
  { status: 6, nome: 'Retorno CS', descricao: 'Acompanhamento do sucesso do cliente', cor: '#0ea5e9', slaDias: 7 },
  { status: 9, nome: 'Pós-venda', descricao: 'Atuação comercial após implantação', cor: '#65a30d', slaDias: 14 },
  { status: 7, nome: 'Concluído', descricao: 'Implantação finalizada', cor: '#10b981', slaDias: 0 },
  { status: 10, nome: 'Desistência', descricao: 'Processo encerrado por desistência', cor: '#dc2626', slaDias: 0 },
]

// Conjunto de status válidos (identidades) do catálogo fixo — usado como fallback e para
// backfill. As validações dos endpoints usam getStatusValidos(), que também inclui as
// identidades sintéticas de etapas novas criadas via Cadastro de Etapas.
const STATUS_VALIDOS = new Set(ETAPAS_PADRAO.map((e) => e.status))

// Etapas que encerram o processo. O Kanban esconde o status 7, então esses processos só
// são consultáveis pela tela de Encerrados.
const STATUS_CONCLUIDO = 7
const STATUS_DESISTENCIA = 10
const STATUS_ENCERRAMENTO = new Set([STATUS_CONCLUIDO, STATUS_DESISTENCIA])

async function getStatusValidos(): Promise<Set<number>> {
  await ensureImplantacaoBootstrap()
  const rows = await prisma.$queryRaw<Array<{ status_ref: number | null; telas: string | null }>>`
    SELECT status_ref, telas FROM cadastro_etapas WHERE status_ref IS NOT NULL
  `
  const validos = new Set(STATUS_VALIDOS)
  rows
    .filter((r) => parseJsonArray(r.telas).includes('implantacao'))
    .forEach((r) => validos.add(Number(r.status_ref)))
  return validos
}

type ChecklistSeed = {
  nome: string
  descricao: string
  etapas: string[]
  itens: string[]
  ordem: number
}

const CHECKLISTS_PADRAO: ChecklistSeed[] = [
  {
    nome: 'Preparação Inicial',
    descricao: 'Itens essenciais antes de iniciar a instalação.',
    etapas: ['1', '11'],
    ordem: 10,
    itens: [
      'Confirmar dados cadastrais e contatos principais',
      'Validar CNPJ e regime tributário',
      'Confirmar plano contratado e módulos inclusos',
      'Coletar acesso remoto e permissões técnicas',
      'Agendar janela de implantação com responsável',
    ],
  },
  {
    nome: 'Execução de Instalação',
    descricao: 'Validações técnicas durante instalação.',
    etapas: ['2', '12', '15', '16'],
    ordem: 20,
    itens: [
      'Validar pré-requisitos de servidor e rede',
      'Instalar aplicação principal e serviços',
      'Configurar base de dados e usuários iniciais',
      'Executar checklist fiscal (NFC-e/NF-e/TEF quando aplicável)',
      'Validar impressoras, balança e periféricos críticos',
      'Registrar evidências técnicas da instalação',
    ],
  },
  {
    nome: 'Treinamentos Operacionais',
    descricao: 'Controle dos treinamentos por etapa.',
    etapas: ['3', '4', '13', '14', '5'],
    ordem: 30,
    itens: [
      'Definir agenda e participantes do treinamento',
      'Aplicar treinamento de operação diária',
      'Aplicar treinamento de retaguarda e financeiro',
      'Registrar dúvidas e plano de reforço',
      'Validar entendimento com checklist final de treinamento',
    ],
  },
  {
    nome: 'Go-live e Sucesso do Cliente',
    descricao: 'Acompanhamento após entrada em produção.',
    etapas: ['6', '8', '9', '7', '10'],
    ordem: 40,
    itens: [
      'Validar primeira venda/faturamento em produção',
      'Confirmar envio de documentos fiscais e integrações',
      'Realizar contato de sucesso em até 7 dias',
      'Registrar pendências e plano de ação pós-venda',
      'Formalizar encerramento da implantação',
    ],
  },
]

let bootstrapPromise: Promise<void> | null = null

function parseJsonArray(raw: string | null): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.map(String) : []
  } catch {
    return []
  }
}

function normalizeStatus(status: number | null | undefined): number {
  const value = Number(status ?? 0)
  if (value === 0) return 1
  return value
}

function diffDays(fromIso: string | null | undefined): number {
  if (!fromIso) return 0
  const from = new Date(fromIso)
  if (Number.isNaN(from.getTime())) return 0
  return Math.max(0, Math.floor((Date.now() - from.getTime()) / 86400000))
}

// Dias até a data-limite combinada com o cliente (negativo = já venceu). DATE não tem componente de
// hora, então comparamos sempre em meia-noite UTC dos dois lados — não sofre com o desvio de fuso do
// servidor de banco (ver comentário abaixo sobre UTC_TIMESTAMP() vs NOW()).
function diasAteLimite(dataLimite: string | null | undefined): number | null {
  if (!dataLimite) return null
  const match = String(dataLimite).match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return null
  const hoje = new Date()
  const hojeUTC = Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate())
  const limiteUTC = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return Math.round((limiteUTC - hojeUTC) / 86400000)
}

function normalizeDateFilter(value: string | null | undefined): string {
  const data = String(value || '').trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : ''
}

// IMPORTANTE: este arquivo grava DATETIME com UTC_TIMESTAMP(), nunca com NOW().
// O servidor MySQL roda em horário de Brasília e NOW() reflete essa hora local, mas o Prisma
// sempre lê colunas DATETIME como se os dígitos armazenados já fossem UTC — resultado: qualquer
// timestamp gravado com NOW() aparecia ~3h no passado ao ser exibido no front. UTC_TIMESTAMP()
// grava o instante já no formato que o Prisma espera, eliminando o deslocamento.

function getProcessoKey(clienteId: number, processoId: number | null | undefined) {
  return `${Number(clienteId)}:${Number(processoId ?? 0)}`
}

async function ensureColumnExists(table: string, column: string, ddl: string) {
  const rows = await prisma.$queryRaw<Array<{ COLUMN_NAME: string }>>`
    SELECT COLUMN_NAME
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = ${table}
      AND COLUMN_NAME = ${column}
  `
  if (rows.length === 0) {
    await prisma.$executeRawUnsafe(`ALTER TABLE ${table} ADD COLUMN ${ddl}`)
  }
}

// Alarga uma coluna VARCHAR se ela estiver menor que o tamanho mínimo desejado — idempotente,
// não perde dados. Usado para corrigir colunas 'observacao' que ficaram pequenas demais
// (ex.: VARCHAR(500) rejeitando textos mais longos com erro 1406 em modo estrito).
async function ensureColumnMinLength(table: string, column: string, minLength: number) {
  const rows = await prisma.$queryRaw<Array<{ CHARACTER_MAXIMUM_LENGTH: number | null; IS_NULLABLE: string }>>`
    SELECT CHARACTER_MAXIMUM_LENGTH, IS_NULLABLE
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = ${table}
      AND COLUMN_NAME = ${column}
  `
  const atual = rows[0]?.CHARACTER_MAXIMUM_LENGTH ?? null
  if (atual !== null && atual < minLength) {
    const nullable = rows[0]?.IS_NULLABLE === 'YES' ? 'NULL' : 'NOT NULL'
    await prisma.$executeRawUnsafe(`ALTER TABLE ${table} MODIFY COLUMN ${column} VARCHAR(${minLength}) ${nullable}`)
  }
}

async function ensureIndexExists(table: string, indexName: string, ddl: string) {
  const rows = await prisma.$queryRaw<Array<{ INDEX_NAME: string }>>`
    SELECT INDEX_NAME
    FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = ${table}
      AND INDEX_NAME = ${indexName}
  `
  if (rows.length === 0) {
    await prisma.$executeRawUnsafe(`ALTER TABLE ${table} ADD INDEX ${indexName} ${ddl}`)
  }
}

function getDataInicioEtapaByStatus(row: ClienteImplantacaoRow, status: number): Date | null {
  switch (normalizeStatus(status)) {
    case 1: return row.dtStatus1
    case 2: return row.dtStatus2
    case 3: return row.dtStatus3
    case 4: return row.dtStatus4
    case 5: return row.dtStatus5
    case 6: return row.dtStatus6
    case 7: return row.dtStatus7
    case 8: return row.dtStatus8
    case 9: return row.dtStatus9
    case 10: return row.dtStatus10
    case 11: return row.dtStatus11
    case 12: return row.dtStatus12
    case 13: return row.dtStatus13
    case 14: return row.dtStatus14
    case 15: return row.dtStatus15
    case 16: return row.dtStatus16
    default: return null
  }
}

async function getProcessoContexto(clienteId: number, processoId?: number | null) {
  await ensureImplantacaoBootstrap()
  const rows = processoId && Number(processoId) > 0
    ? await prisma.$queryRaw<ProcessoContextoRow[]>`
      SELECT
        id AS processoId,
        cliente_id AS clienteId,
        tipo,
        titulo,
        servico_nome AS servicoNome,
        servico_id AS servicoId,
        status_atual AS statusAtual,
        observacao,
        processo_principal AS processoPrincipal
      FROM implantacao_processos
      WHERE id = ${Number(processoId)}
        AND cliente_id = ${clienteId}
        AND COALESCE(ativo, 1) = 1
      LIMIT 1
    `
    : await prisma.$queryRaw<ProcessoContextoRow[]>`
      SELECT
        id AS processoId,
        cliente_id AS clienteId,
        tipo,
        titulo,
        servico_nome AS servicoNome,
        servico_id AS servicoId,
        status_atual AS statusAtual,
        observacao,
        processo_principal AS processoPrincipal
      FROM implantacao_processos
      WHERE cliente_id = ${clienteId}
        AND processo_principal = 1
        AND COALESCE(ativo, 1) = 1
      ORDER BY id ASC
      LIMIT 1
    `

  if (!rows.length) return null
  const row = rows[0]
  return {
    processoId: Number(row.processoId),
    clienteId: Number(row.clienteId),
    tipo: row.tipo || 'novo_cliente',
    titulo: row.titulo || 'Implantação inicial',
    servicoNome: row.servicoNome || null,
    servicoId: row.servicoId === null || row.servicoId === undefined ? null : Number(row.servicoId),
    statusAtual: normalizeStatus(Number(row.statusAtual ?? 1)),
    observacao: row.observacao || null,
    processoPrincipal: Number(row.processoPrincipal) === 1,
  }
}

async function getServicosChecklistMap(): Promise<Map<number, number[]>> {
  await ensureImplantacaoBootstrap()
  const rows = await prisma.$queryRaw<Array<{ id: number; checklist_ids: string | null }>>`
    SELECT id, checklist_ids FROM cadastro_servicos WHERE ativo = 1
  `
  const map = new Map<number, number[]>()
  rows.forEach((row) => {
    map.set(Number(row.id), parseJsonArray(row.checklist_ids).map(Number).filter((n) => Number.isFinite(n) && n > 0))
  })
  return map
}

export async function ensureImplantacaoBootstrap() {
  if (!bootstrapPromise) {
    bootstrapPromise = (async () => {
      await initEtapas()
      await initChecklists()
      await initServicos()

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS implantacao_processos (
          id                 INT AUTO_INCREMENT PRIMARY KEY,
          cliente_id         INT NOT NULL,
          tipo               VARCHAR(30) NOT NULL DEFAULT 'novo_cliente',
          titulo             VARCHAR(160) NOT NULL,
          servico_nome       VARCHAR(160) NULL,
          status_atual       INT NOT NULL DEFAULT 1,
          observacao         VARCHAR(2000) NULL,
          processo_principal TINYINT(1) NOT NULL DEFAULT 0,
          ativo              TINYINT(1) NOT NULL DEFAULT 1,
          criado_em          DATETIME NOT NULL DEFAULT NOW(),
          atualizado_em      DATETIME NOT NULL DEFAULT NOW(),
          criado_por         INT NULL,
          atualizado_por     INT NULL,
          INDEX idx_impl_proc_cliente (cliente_id),
          INDEX idx_impl_proc_status (status_atual),
          INDEX idx_impl_proc_tipo (tipo),
          INDEX idx_impl_proc_ativo (ativo)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `)

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS implantacao_checklist_marcacoes (
          id           INT AUTO_INCREMENT PRIMARY KEY,
          cliente_id   INT NOT NULL,
          processo_id  INT NULL,
          checklist_id INT NOT NULL,
          item_indice  INT NOT NULL,
          marcado      TINYINT(1) NOT NULL DEFAULT 0,
          marcado_em   DATETIME NULL,
          marcado_por  INT NULL,
          observacao   VARCHAR(2000) NULL,
          UNIQUE KEY uniq_cliente_item (cliente_id, checklist_id, item_indice),
          INDEX idx_implantacao_cliente (cliente_id),
          INDEX idx_implantacao_processo (processo_id),
          INDEX idx_implantacao_checklist (checklist_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `)

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS implantacao_checklist_cliente (
          id           INT AUTO_INCREMENT PRIMARY KEY,
          cliente_id   INT NOT NULL,
          processo_id  INT NULL,
          checklist_id INT NOT NULL,
          criado_em    DATETIME NOT NULL DEFAULT NOW(),
          criado_por   INT NULL,
          UNIQUE KEY uniq_implantacao_cli_checklist (cliente_id, checklist_id),
          INDEX idx_implantacao_cli_checklist_cliente (cliente_id),
          INDEX idx_implantacao_cli_checklist_processo (processo_id),
          INDEX idx_implantacao_cli_checklist_checklist (checklist_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `)

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS implantacao_responsavel (
          cliente_id     INT PRIMARY KEY,
          processo_id    INT NULL,
          responsavel_id INT NULL,
          atualizado_em  DATETIME NOT NULL DEFAULT NOW(),
          atualizado_por INT NULL,
          observacao     VARCHAR(2000) NULL,
          INDEX idx_implantacao_responsavel_processo (processo_id),
          INDEX idx_implantacao_responsavel (responsavel_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `)

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS implantacao_responsavel_processo (
          processo_id    INT PRIMARY KEY,
          cliente_id     INT NOT NULL,
          responsavel_id INT NULL,
          atualizado_em  DATETIME NOT NULL DEFAULT NOW(),
          atualizado_por INT NULL,
          observacao     VARCHAR(2000) NULL,
          INDEX idx_implantacao_resp_proc_cliente (cliente_id),
          INDEX idx_implantacao_resp_proc_resp (responsavel_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `)

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS implantacao_movimentacoes (
          id            INT AUTO_INCREMENT PRIMARY KEY,
          cliente_id    INT NOT NULL,
          processo_id   INT NULL,
          tipo          VARCHAR(30) NOT NULL,
          status_origem INT NULL,
          status_destino INT NULL,
          checklist_id  INT NULL,
          item_indice   INT NULL,
          marcado       TINYINT(1) NULL,
          responsavel_id INT NULL,
          observacao    VARCHAR(2000) NULL,
          usuario_id    INT NULL,
          data_hora     DATETIME NOT NULL DEFAULT NOW(),
          INDEX idx_implantacao_mov_cliente_data (cliente_id, data_hora),
          INDEX idx_implantacao_mov_processo_data (processo_id, data_hora),
          INDEX idx_implantacao_mov_tipo (tipo)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `)

      await ensureColumnExists('implantacao_checklist_marcacoes', 'processo_id', 'processo_id INT NULL AFTER cliente_id')
      await ensureColumnExists('implantacao_checklist_cliente', 'processo_id', 'processo_id INT NULL AFTER cliente_id')
      await ensureColumnExists('implantacao_responsavel', 'processo_id', 'processo_id INT NULL AFTER cliente_id')
      await ensureColumnExists('implantacao_movimentacoes', 'processo_id', 'processo_id INT NULL AFTER cliente_id')
      await ensureColumnExists('implantacao_processos', 'servico_id', 'servico_id INT NULL AFTER servico_nome')
      await ensureColumnExists('implantacao_processos', 'ativo', 'ativo TINYINT(1) NOT NULL DEFAULT 1 AFTER processo_principal')
      await ensureColumnExists('implantacao_processos', 'data_limite', 'data_limite DATE NULL AFTER observacao')
      await ensureColumnExists('implantacao_processos', 'notificado_vencimento', 'notificado_vencimento DATETIME NULL AFTER data_limite')
      await ensureColumnExists('cadastro_etapas', 'sla_dias', 'sla_dias INT NULL AFTER cor')

      // Alarga colunas 'observacao' que ainda estejam em VARCHAR(500) — textos de observação mais
      // longos (comuns em "Observação da Alteração") estouravam esse limite e falhavam ao salvar
      // com erro 1406 (Data too long), em modo estrito.
      await ensureColumnMinLength('implantacao_processos', 'observacao', 2000)
      await ensureColumnMinLength('implantacao_checklist_marcacoes', 'observacao', 2000)
      await ensureColumnMinLength('implantacao_responsavel', 'observacao', 2000)
      await ensureColumnMinLength('implantacao_responsavel_processo', 'observacao', 2000)
      await ensureColumnMinLength('implantacao_movimentacoes', 'observacao', 2000)

      // Sem este índice, a subquery de "última venda" do painel faz table scan completo de
      // dados_gerais_clientes para cada cliente (custava ~4,5s do carregamento do pipeline).
      await ensureIndexExists('dados_gerais_clientes', 'idx_dgc_cod_cli_data_venda', '(COD_CLI, DATA_HORA_ULT_VENDA)')

      // Nota: este bootstrap NÃO cria mais processos automáticos para clientes sem
      // processo em implantacao_processos. O backfill único de clientes legados (migração
      // de STATUS_INSTAL) já rodou; a partir de agora só entra no Pipeline quem for
      // lançado manualmente (botão "Novo processo").

      await prisma.$executeRawUnsafe(`
        UPDATE implantacao_checklist_marcacoes M
        INNER JOIN implantacao_processos P
          ON P.cliente_id = M.cliente_id
         AND P.processo_principal = 1
        SET M.processo_id = P.id
        WHERE M.processo_id IS NULL
      `)

      await prisma.$executeRawUnsafe(`
        UPDATE implantacao_checklist_cliente M
        INNER JOIN implantacao_processos P
          ON P.cliente_id = M.cliente_id
         AND P.processo_principal = 1
        SET M.processo_id = P.id
        WHERE M.processo_id IS NULL
      `)

      await prisma.$executeRawUnsafe(`
        UPDATE implantacao_movimentacoes M
        INNER JOIN implantacao_processos P
          ON P.cliente_id = M.cliente_id
         AND P.processo_principal = 1
        SET M.processo_id = P.id
        WHERE M.processo_id IS NULL
      `)

      await prisma.$executeRawUnsafe(`
        INSERT INTO implantacao_responsavel_processo
          (processo_id, cliente_id, responsavel_id, atualizado_em, atualizado_por, observacao)
        SELECT
          P.id,
          IR.cliente_id,
          IR.responsavel_id,
          IR.atualizado_em,
          IR.atualizado_por,
          IR.observacao
        FROM implantacao_responsavel IR
        INNER JOIN implantacao_processos P
          ON P.cliente_id = IR.cliente_id
         AND P.processo_principal = 1
        LEFT JOIN implantacao_responsavel_processo IRP
          ON IRP.processo_id = P.id
        WHERE IRP.processo_id IS NULL
      `)

      const idxMarcacoes = await prisma.$queryRaw<Array<{ INDEX_NAME: string }>>`
        SELECT INDEX_NAME
        FROM INFORMATION_SCHEMA.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'implantacao_checklist_marcacoes'
      `
      const nomesIdxMarcacoes = new Set(idxMarcacoes.map((row) => String(row.INDEX_NAME)))
      if (nomesIdxMarcacoes.has('uniq_cliente_item')) {
        await prisma.$executeRawUnsafe(`
          ALTER TABLE implantacao_checklist_marcacoes
          DROP INDEX uniq_cliente_item
        `)
      }
      if (!nomesIdxMarcacoes.has('uniq_cliente_processo_item')) {
        await prisma.$executeRawUnsafe(`
          ALTER TABLE implantacao_checklist_marcacoes
          ADD UNIQUE KEY uniq_cliente_processo_item (cliente_id, processo_id, checklist_id, item_indice)
        `)
      }

      const idxChecklistCliente = await prisma.$queryRaw<Array<{ INDEX_NAME: string }>>`
        SELECT INDEX_NAME
        FROM INFORMATION_SCHEMA.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'implantacao_checklist_cliente'
      `
      const nomesIdxChecklistCliente = new Set(idxChecklistCliente.map((row) => String(row.INDEX_NAME)))
      if (nomesIdxChecklistCliente.has('uniq_implantacao_cli_checklist')) {
        await prisma.$executeRawUnsafe(`
          ALTER TABLE implantacao_checklist_cliente
          DROP INDEX uniq_implantacao_cli_checklist
        `)
      }
      if (!nomesIdxChecklistCliente.has('uniq_implantacao_cli_processo_checklist')) {
        await prisma.$executeRawUnsafe(`
          ALTER TABLE implantacao_checklist_cliente
          ADD UNIQUE KEY uniq_implantacao_cli_processo_checklist (cliente_id, processo_id, checklist_id)
        `)
      }

      await ensureColumnExists('cadastro_etapas', 'status_ref', 'status_ref INT NULL AFTER ordem')

      // A partir daqui, `cadastro_etapas` é a fonte da verdade de quais etapas de implantação
      // existem, seus nomes, cores e ORDEM de exibição. `status_ref` é o único vínculo com a
      // identidade fixa (ETAPAS_PADRAO) usada para SLA/descrição e para as colunas legadas do
      // cliente. Este bloco só faz backfill de linhas sem status_ref (compatibilidade com
      // registros antigos) e insere etapas novas que ainda não têm linha correspondente —
      // nunca sobrescreve ordem/nome/cor de uma linha que já foi sincronizada uma vez, para não
      // desfazer reordenações feitas manualmente no Cadastro de Etapas.
      const etapasImplantacaoExistentes = (
        await prisma.$queryRaw<EtapaConfigRow[]>`
          SELECT nome, cor, ordem, telas, ativo, status_ref FROM cadastro_etapas
        `
      ).filter((e) => parseJsonArray(e.telas).includes('implantacao'))

      // status_ref já vinculados: linhas antigas (backfill por nome) + linhas que já tinham o vínculo.
      const statusVinculados = new Set(
        etapasImplantacaoExistentes.map((e) => e.status_ref).filter((v): v is number => v !== null && v !== undefined)
      )

      // Reativa por padrão etapas conhecidas ao vinculá-las pela primeira vez: linhas antigas
      // ficaram inativas por testes manuais no cadastro (ex.: "Aguardando Instalação" com
      // clientes reais nela), e ocultar uma identidade de status em uso esconderia clientes
      // reais do Kanban. Depois deste backfill único, o campo `ativo` volta a ser 100% do admin.
      const semStatusRef = etapasImplantacaoExistentes.filter((e) => e.status_ref === null || e.status_ref === undefined)
      for (const row of semStatusRef) {
        const match = ETAPAS_PADRAO.find((e) => e.nome.toLowerCase().trim() === String(row.nome).toLowerCase().trim())
        if (!match || statusVinculados.has(match.status)) continue
        const ordemAlvo = (ETAPAS_PADRAO.findIndex((e) => e.status === match.status) + 1) * 10
        await prisma.$executeRaw`
          UPDATE cadastro_etapas
          SET status_ref = ${match.status}, ordem = ${ordemAlvo}, ativo = 1
          WHERE nome = ${row.nome}
            AND telas = ${JSON.stringify(['implantacao'])}
        `
        statusVinculados.add(match.status)
      }

      for (const [index, etapa] of ETAPAS_PADRAO.entries()) {
        if (statusVinculados.has(etapa.status)) continue
        await prisma.$executeRaw`
          INSERT INTO cadastro_etapas (nome, cor, telas, ativo, ordem, status_ref, criado_em, atualizado_em)
          VALUES (${etapa.nome}, ${etapa.cor}, ${JSON.stringify(['implantacao'])}, 1, ${(index + 1) * 10}, ${etapa.status}, UTC_TIMESTAMP(), UTC_TIMESTAMP())
        `
        statusVinculados.add(etapa.status)
      }

      // Etapas totalmente novas, criadas direto no Cadastro de Etapas sem corresponder a
      // nenhuma identidade conhecida (ex.: "Aguardando Contador"), ganham uma identidade
      // sintética (100+) para poderem ser usadas de verdade no pipeline sem exigir alteração
      // de código a cada etapa nova. Não têm coluna de data legada (DT_*) por status.
      let proximoStatusSintetico = Math.max(100, ...Array.from(statusVinculados)) + 1
      for (const row of semStatusRef) {
        const jaTemStatusRef = ETAPAS_PADRAO.some((e) => e.nome.toLowerCase().trim() === String(row.nome).toLowerCase().trim())
        if (jaTemStatusRef) continue // já recebeu status_ref no backfill por nome acima
        const novoStatus = proximoStatusSintetico++
        await prisma.$executeRaw`
          UPDATE cadastro_etapas
          SET status_ref = ${novoStatus}
          WHERE nome = ${row.nome}
            AND telas = ${JSON.stringify(['implantacao'])}
            AND status_ref IS NULL
        `
        statusVinculados.add(novoStatus)
      }

      const checklistsExistentes = await prisma.$queryRaw<ChecklistRow[]>`
        SELECT id, nome, descricao, itens, etapas, telas, ativo, ordem FROM cadastro_checklists
      `
      const nomesImplantacao = new Set(
        checklistsExistentes
          .filter((c) => parseJsonArray(c.telas).includes('implantacao'))
          .map((c) => c.nome.toLowerCase().trim())
      )

      for (const checklist of CHECKLISTS_PADRAO) {
        if (nomesImplantacao.has(checklist.nome.toLowerCase().trim())) continue
        await prisma.$executeRaw`
          INSERT INTO cadastro_checklists (nome, descricao, itens, etapas, telas, ativo, ordem, criado_em, atualizado_em)
          VALUES (
            ${checklist.nome},
            ${checklist.descricao},
            ${JSON.stringify(checklist.itens)},
            ${JSON.stringify(checklist.etapas)},
            ${JSON.stringify(['implantacao'])},
            1,
            ${checklist.ordem},
            UTC_TIMESTAMP(),
            UTC_TIMESTAMP()
          )
        `
      }
    })().catch((err) => {
      bootstrapPromise = null
      throw err
    })
  }
  await bootstrapPromise
}

export async function registrarMovimentacao(args: {
  clienteId: number
  processoId?: number | null
  tipo: 'status' | 'checklist' | 'responsavel' | 'observacao'
  statusOrigem?: number | null
  statusDestino?: number | null
  checklistId?: number | null
  itemIndice?: number | null
  marcado?: boolean | null
  responsavelId?: number | null
  observacao?: string | null
  usuarioId?: number | null
}) {
  await prisma.$executeRaw`
    INSERT INTO implantacao_movimentacoes
      (cliente_id, processo_id, tipo, status_origem, status_destino, checklist_id, item_indice, marcado, responsavel_id, observacao, usuario_id, data_hora)
    VALUES
      (
        ${args.clienteId},
        ${args.processoId ?? null},
        ${args.tipo},
        ${args.statusOrigem ?? null},
        ${args.statusDestino ?? null},
        ${args.checklistId ?? null},
        ${args.itemIndice ?? null},
        ${args.marcado === null || args.marcado === undefined ? null : args.marcado ? 1 : 0},
        ${args.responsavelId ?? null},
        ${args.observacao ?? null},
        ${args.usuarioId ?? null},
        UTC_TIMESTAMP()
      )
  `
}

async function getResponsavelAtualProcesso(clienteId: number, processoId: number, processoPrincipal: boolean): Promise<number | null> {
  const rows = await prisma.$queryRaw<Array<{ responsavelId: number | null }>>`
    SELECT COALESCE(IRP.responsavel_id, IR.responsavel_id) AS responsavelId
    FROM (SELECT 1 AS dummy) X
    LEFT JOIN implantacao_responsavel_processo IRP ON IRP.processo_id = ${processoId}
    LEFT JOIN implantacao_responsavel IR ON ${processoPrincipal ? 1 : 0} = 1 AND IR.cliente_id = ${clienteId}
    LIMIT 1
  `
  const id = rows[0]?.responsavelId
  return id === null || id === undefined ? null : Number(id)
}

async function getClienteEProcessoResumo(clienteId: number, processoId: number): Promise<{ clienteNome: string; processoTitulo: string }> {
  const rows = await prisma.$queryRaw<Array<{ clienteNome: string | null; processoTitulo: string | null }>>`
    SELECT COALESCE(C.NOME_FANTASIA, C.NOME_CLI) AS clienteNome, P.titulo AS processoTitulo
    FROM implantacao_processos P
    INNER JOIN cliente C ON C.cod_cli = P.cliente_id
    WHERE P.id = ${processoId}
    LIMIT 1
  `
  return {
    clienteNome: rows[0]?.clienteNome || `Cliente #${clienteId}`,
    processoTitulo: rows[0]?.processoTitulo || 'Implantação',
  }
}

async function getCriadorProcesso(processoId: number): Promise<number | null> {
  const rows = await prisma.$queryRaw<Array<{ criadoPor: number | null }>>`
    SELECT criado_por AS criadoPor FROM implantacao_processos WHERE id = ${processoId} LIMIT 1
  `
  const id = rows[0]?.criadoPor
  return id === null || id === undefined ? null : Number(id)
}

async function getIdsTelegram(usuarioIds: number[]): Promise<Map<number, string | null>> {
  const map = new Map<number, string | null>()
  if (!usuarioIds.length) return map
  const rows = await prisma.$queryRawUnsafe<Array<{ id: number; idTelegram: string | null }>>(
    `SELECT COD_USU AS id, ID_TELEGRAM AS idTelegram FROM usuario WHERE COD_USU IN (${usuarioIds.map(() => '?').join(',')})`,
    ...usuarioIds,
  )
  rows.forEach((r) => map.set(Number(r.id), r.idTelegram || null))
  return map
}

// Notifica o CRIADOR e o RESPONSÁVEL atual do processo sempre que algo muda nele
// (etapa, checklist, responsável, observação, criação/vínculo). Envia em dois canais:
// plataforma (sino) e Telegram (best-effort). Não notifica quem fez a própria ação.
async function notificarProcesso(args: {
  clienteId: number
  processoId: number
  processoPrincipal: boolean
  usuarioId: number | null
  titulo: string
  mensagem: string
}) {
  const [responsavelId, criadorId] = await Promise.all([
    getResponsavelAtualProcesso(args.clienteId, args.processoId, args.processoPrincipal),
    getCriadorProcesso(args.processoId),
  ])

  const destinatarios = new Set<number>()
  if (responsavelId) destinatarios.add(responsavelId)
  if (criadorId) destinatarios.add(criadorId)
  if (args.usuarioId) destinatarios.delete(args.usuarioId) // não notifica quem fez a ação
  if (destinatarios.size === 0) return

  // Canal plataforma (sino) — cada destinatário recebe uma notificação.
  for (const uid of destinatarios) {
    await registrarNotificacao({
      usuarioId: uid,
      canal: 'plataforma',
      tipo: 'implantacao_processo',
      chaveEvento: `implantacao:${args.processoId}:${uid}:${randomUUID()}`,
      titulo: args.titulo,
      mensagem: args.mensagem,
    })
  }

  // Canal Telegram — best-effort: falhas aqui nunca quebram a operação principal.
  try {
    const telegramConfig = await prisma.configuracaoTelegram.findFirst({ where: { ativo: true } })
    if (telegramConfig) {
      const idsTelegram = await getIdsTelegram(Array.from(destinatarios))
      const envios = Array.from(destinatarios)
        .map((uid) => idsTelegram.get(uid))
        .filter((destino): destino is string => Boolean(destino))
        .map((destino) => TelegramService.enviar({ userId: destino, mensagem: `📋 ${args.titulo}\n\n${args.mensagem}` }))
      await Promise.allSettled(envios)
    }
  } catch (err) {
    console.error('[Pipeline] Falha ao enviar notificação Telegram do processo:', err)
  }
}

// Fonte da verdade da lista/ordem de etapas exibidas no pipeline: a tabela `cadastro_etapas`
// (tela = implantacao), na ordem definida pela coluna `ordem`. `ETAPAS_PADRAO` só fornece a
// descrição/SLA/identidade (`status`) de cada etapa conhecida — não controla mais quais etapas
// aparecem nem em que ordem.
async function getEtapasConfiguradas() {
  await ensureImplantacaoBootstrap()
  const rows = await prisma.$queryRaw<EtapaConfigRow[]>`
    SELECT nome, cor, ordem, telas, ativo, status_ref, sla_dias
    FROM cadastro_etapas
    WHERE ativo = 1
    ORDER BY ordem ASC, nome ASC
  `
  const metaPorStatus = new Map(ETAPAS_PADRAO.map((e) => [e.status, e]))

  return rows
    .filter((r) => parseJsonArray(r.telas).includes('implantacao') && r.status_ref !== null && r.status_ref !== undefined)
    .map((r) => {
      const status = Number(r.status_ref)
      const meta = metaPorStatus.get(status)
      // O prazo (dias na etapa) é configurável no Cadastro de Etapas; se não foi definido,
      // cai no padrão do catálogo antigo (quando existir) e por último em 0 (sem SLA).
      const slaConfigurado = r.sla_dias === null || r.sla_dias === undefined ? null : Number(r.sla_dias)
      return {
        status,
        ordem: Number(r.ordem),
        nome: r.nome,
        descricao: meta?.descricao ?? '',
        cor: r.cor || meta?.cor || '#3b82f6',
        slaDias: slaConfigurado ?? meta?.slaDias ?? 0,
      }
    })
}

async function getChecklistsImplantacaoAtivos() {
  await ensureImplantacaoBootstrap()
  const rows = await prisma.$queryRaw<ChecklistRow[]>`
    SELECT id, nome, descricao, itens, etapas, telas, ativo, ordem
    FROM cadastro_checklists
    WHERE ativo = 1
    ORDER BY ordem ASC, nome ASC
  `
  return rows
    .map((row) => ({
      id: Number(row.id),
      nome: row.nome,
      descricao: row.descricao ?? '',
      ordem: Number(row.ordem ?? 0),
      itens: parseJsonArray(row.itens),
      etapas: parseJsonArray(row.etapas),
      telas: parseJsonArray(row.telas),
    }))
    .filter((c) => c.telas.includes('implantacao'))
}

async function carregarClientesImplantacao() {
  await ensureImplantacaoBootstrap()
  const rows = await prisma.$queryRaw<ClienteImplantacaoRow[]>`
    SELECT
      C.cod_cli AS clienteId,
      C.NOME_CLI AS clienteNome,
      C.NOME_FANTASIA AS nomeFantasia,
      C.CNPJ_CLI AS cnpj,
      C.CIDRES_CLI AS cidade,
      C.ESTRES_CLI AS uf,
      C.CELULAR_CLI AS celular,
      C.TELRES_CLI AS telefone,
      C.EMAIL_CLI AS email,
      COALESCE(C.STATUS_INSTAL, 0) AS statusInstal,
      C.STATUS_PRIM_PGTO AS statusPrimPgto,
      C.dt_primeiro_pgto AS dtPrimeiroPgto,
      (
        SELECT D.DATA_HORA_ULT_VENDA
        FROM dados_gerais_clientes D
        WHERE D.COD_CLI = C.cod_cli
        ORDER BY D.DATA_HORA_ULT_VENDA DESC
        LIMIT 1
      ) AS ultimaVenda,
      C.DATACADASTRO_CLI AS dataCadastro,
      PI.obs_treinamento AS observacoes,
      IR.responsavel_id AS responsavelId,
      COALESCE(UR.NOME_USUARIO_COMPLETO, UR.NOME_USU) AS responsavelNome,
      IR.atualizado_em AS responsavelAtualizadoEm,
      C.DT_Aguard_instalacao AS dtStatus1,
      C.DT_em_instalacao AS dtStatus2,
      C.DT_agendar_treinamento AS dtStatus3,
      C.Dt_reagendar_Treinamento AS dtStatus4,
      C.Dt_treinamento_concluido AS dtStatus5,
      C.Dt_retorno_cs AS dtStatus6,
      C.Dt_concluido AS dtStatus7,
      C.DT_Teste_demo AS dtStatus8,
      C.Dt_pos_venda AS dtStatus9,
      C.Dt_desistencia AS dtStatus10,
      C.DT_Aguardandocliente_p_instal AS dtStatus11,
      C.DT_aguardando_migracao AS dtStatus12,
      C.DT_prim_treinamento AS dtStatus13,
      C.Dt_Seg_treinamento AS dtStatus14,
      C.Dt_em_migracao AS dtStatus15,
      C.Dt_em_conf_migracao AS dtStatus16
    FROM cliente C
    LEFT JOIN (
      SELECT PI1.id_cli, PI1.obs_treinamento
      FROM processo_implantacao PI1
      INNER JOIN (
        SELECT id_cli, MAX(id) AS max_id
        FROM processo_implantacao
        GROUP BY id_cli
      ) PI2 ON PI2.id_cli = PI1.id_cli AND PI2.max_id = PI1.id
    ) PI ON PI.id_cli = C.cod_cli
    LEFT JOIN implantacao_responsavel IR ON IR.cliente_id = C.cod_cli
    LEFT JOIN usuario UR ON UR.COD_USU = IR.responsavel_id
    -- COALESCE no cod_cla: sem ele, cliente sem classe preenchida some da tela.
    -- NULL <> 30 nao e falso, e NULL, e a linha inteira cai fora do WHERE. O processo continua
    -- existindo e a trava de duplicidade o encontra, entao a tela dizia "ja possui processo" para
    -- um processo que ninguem conseguia achar. Quem vem do PayCore nasce sem classe.
    WHERE C.ATIVO = 'S'
      AND ${Prisma.raw(sqlClienteVisivelNaImplantacao('C'))}
      AND COALESCE(C.cod_cla, 0) <> 30
    ORDER BY C.cod_cli DESC
  `

  const processos = await prisma.$queryRaw<ProcessoImplantacaoRow[]>`
    SELECT
      P.id AS processoId,
      P.cliente_id AS clienteId,
      P.tipo,
      P.titulo,
      P.servico_nome AS servicoNome,
      P.servico_id AS servicoId,
      CASE
        WHEN P.processo_principal = 1 THEN COALESCE(NULLIF(C.STATUS_INSTAL, 0), 1)
        ELSE COALESCE(NULLIF(P.status_atual, 0), 1)
      END AS statusAtual,
      CASE
        WHEN P.processo_principal = 1 THEN COALESCE(P.observacao, PI.obs_treinamento)
        ELSE P.observacao
      END AS observacao,
      P.data_limite AS dataLimite,
      P.processo_principal AS processoPrincipal,
      P.criado_em AS criadoEm,
      P.atualizado_em AS atualizadoEm,
      COALESCE(IRP.responsavel_id, IR.responsavel_id) AS responsavelId,
      COALESCE(UR.NOME_USUARIO_COMPLETO, UR.NOME_USU) AS responsavelNome,
      COALESCE(IRP.atualizado_em, IR.atualizado_em) AS responsavelAtualizadoEm,
      P.criado_por AS criadoPor,
      COALESCE(UC.NOME_USUARIO_COMPLETO, UC.NOME_USU) AS criadorNome
    FROM implantacao_processos P
    INNER JOIN cliente C ON C.cod_cli = P.cliente_id
    LEFT JOIN (
      SELECT PI1.id_cli, PI1.obs_treinamento
      FROM processo_implantacao PI1
      INNER JOIN (
        SELECT id_cli, MAX(id) AS max_id
        FROM processo_implantacao
        GROUP BY id_cli
      ) PI2 ON PI2.id_cli = PI1.id_cli AND PI2.max_id = PI1.id
    ) PI ON PI.id_cli = C.cod_cli
    LEFT JOIN implantacao_responsavel_processo IRP ON IRP.processo_id = P.id
    LEFT JOIN implantacao_responsavel IR
      ON P.processo_principal = 1
     AND IR.cliente_id = P.cliente_id
    LEFT JOIN usuario UR ON UR.COD_USU = COALESCE(IRP.responsavel_id, IR.responsavel_id)
    LEFT JOIN usuario UC ON UC.COD_USU = P.criado_por
    WHERE C.ATIVO = 'S'
      AND ${Prisma.raw(sqlClienteVisivelNaImplantacao('C'))}
      AND COALESCE(C.cod_cla, 0) <> 30
      AND COALESCE(P.ativo, 1) = 1
    ORDER BY C.cod_cli DESC, P.processo_principal DESC, P.id DESC
  `

  const clientesMap = new Map<number, ClienteImplantacaoRow>()
  rows.forEach((row) => {
    clientesMap.set(Number(row.clienteId), row)
  })

  return processos.map((processo) => {
    const row = clientesMap.get(Number(processo.clienteId))
    const nomeCompleto = String(row?.clienteNome || '').trim()
    const fantasia = String(row?.nomeFantasia || '').trim()
    const statusAtual = normalizeStatus(Number(processo.statusAtual ?? row?.statusInstal ?? 0))
    const dataInicioStatusAtual = Number(processo.processoPrincipal) === 1
      ? getDataInicioEtapaByStatus(row!, statusAtual)
      : (processo.atualizadoEm || processo.criadoEm)
    const dataUltimaVenda = row?.ultimaVenda ? row.ultimaVenda.toISOString() : null

    return {
      processoId: Number(processo.processoId),
      processoTipo: (processo.tipo === 'novo_servico' ? 'novo_servico' : 'novo_cliente') as 'novo_cliente' | 'novo_servico',
      processoTitulo: processo.titulo || 'Implantação inicial',
      servicoNome: processo.servicoNome || null,
      servicoId: processo.servicoId === null || processo.servicoId === undefined ? null : Number(processo.servicoId),
      processoPrincipal: Number(processo.processoPrincipal) === 1,
      processoCriadoEm: processo.criadoEm ? processo.criadoEm.toISOString() : null,
      processoAtualizadoEm: processo.atualizadoEm ? processo.atualizadoEm.toISOString() : null,
      clienteId: Number(processo.clienteId),
      clienteNome: nomeCompleto || fantasia || `Cliente #${processo.clienteId}`,
      nomeFantasia: fantasia || null,
      cnpj: row?.cnpj || null,
      cidade: row?.cidade || null,
      uf: row?.uf || null,
      celular: row?.celular || null,
      telefone: row?.telefone || null,
      email: row?.email || null,
      statusInstal: statusAtual,
      statusPrimeiroPgto: row?.statusPrimPgto || null,
      dataPrimeiroPgto: row?.dtPrimeiroPgto ? row.dtPrimeiroPgto.toISOString() : null,
      dataUltimaVenda,
      diasUltimaVenda: dataUltimaVenda ? diffDays(dataUltimaVenda) : null,
      dataCadastro: row?.dataCadastro ? row.dataCadastro.toISOString() : null,
      dataInicioStatusAtual: dataInicioStatusAtual ? dataInicioStatusAtual.toISOString() : null,
      observacoes: processo.observacao || row?.observacoes || null,
      dataLimite: processo.dataLimite ? processo.dataLimite.toISOString().slice(0, 10) : null,
      responsavelId: processo.responsavelId ? Number(processo.responsavelId) : null,
      responsavelNome: processo.responsavelNome || null,
      responsavelAtualizadoEm: processo.responsavelAtualizadoEm ? processo.responsavelAtualizadoEm.toISOString() : null,
      criadoPor: processo.criadoPor ? Number(processo.criadoPor) : null,
      criadorNome: processo.criadorNome || null,
    }
  })
}

// ── Cache curto do painel de implantação ──────────────────────
// carregarClientesImplantacao() faz múltiplos JOINs pesados (subqueries correlacionadas por cliente).
// Como o painel é consultado repetidamente em pouco tempo (filtros, paginação, telas de detalhe),
// mantemos o resultado em memória por alguns segundos e invalidamos nas rotas que alteram os dados.
const PAINEL_CACHE_TTL_MS = 20_000
let painelCache: { dados: Awaited<ReturnType<typeof carregarClientesImplantacao>>; expiraEm: number } | null = null

async function carregarClientesImplantacaoCache() {
  if (painelCache && painelCache.expiraEm > Date.now()) return painelCache.dados
  const dados = await carregarClientesImplantacao()
  painelCache = { dados, expiraEm: Date.now() + PAINEL_CACHE_TTL_MS }
  return dados
}

function invalidarPainelCache() {
  painelCache = null
}

function resolverChecklistsDoCliente(
  checklists: Array<{ id: number; nome: string; descricao: string; ordem: number; itens: string[] }>,
  checklistIdsCliente?: Set<number>,
  checklistIdsServico?: number[] | null
) {
  if (checklistIdsCliente && checklistIdsCliente.size > 0) {
    return checklists.filter((c) => checklistIdsCliente.has(c.id))
  }
  // O checklist do pipeline vem exclusivamente do serviço vinculado ao processo (não há mais vínculo por etapa).
  if (checklistIdsServico && checklistIdsServico.length > 0) {
    const servicoSet = new Set(checklistIdsServico)
    return checklists.filter((c) => servicoSet.has(c.id))
  }
  return []
}

async function carregarTimelineCliente(clienteId: number, processoId?: number | null) {
  const contexto = await getProcessoContexto(clienteId, processoId)
  if (!contexto) return []
  const rows = await prisma.$queryRaw<TimelineRow[]>`
    SELECT
      M.id,
      M.processo_id,
      M.tipo,
      M.status_origem,
      M.status_destino,
      M.checklist_id,
      M.item_indice,
      M.marcado,
      M.responsavel_id,
      COALESCE(RU.NOME_USUARIO_COMPLETO, RU.NOME_USU) AS responsavel_nome,
      M.observacao,
      M.usuario_id,
      COALESCE(U.NOME_USUARIO_COMPLETO, U.NOME_USU) AS usuario_nome,
      M.data_hora
    FROM implantacao_movimentacoes M
    LEFT JOIN usuario U ON U.COD_USU = M.usuario_id
    LEFT JOIN usuario RU ON RU.COD_USU = M.responsavel_id
    WHERE M.cliente_id = ${clienteId}
      AND (
        M.processo_id = ${contexto.processoId}
        OR (
          ${contexto.processoPrincipal ? 1 : 0} = 1
          AND M.processo_id IS NULL
        )
      )
    ORDER BY M.data_hora DESC
    LIMIT 120
  `

  return rows.map((r) => ({
    id: Number(r.id),
    processoId: r.processo_id === null ? null : Number(r.processo_id),
    tipo: r.tipo,
    statusOrigem: r.status_origem === null ? null : Number(r.status_origem),
    statusDestino: r.status_destino === null ? null : Number(r.status_destino),
    checklistId: r.checklist_id === null ? null : Number(r.checklist_id),
    itemIndice: r.item_indice === null ? null : Number(r.item_indice),
    marcado: r.marcado === null ? null : Number(r.marcado) === 1,
    responsavelId: r.responsavel_id === null ? null : Number(r.responsavel_id),
    responsavelNome: r.responsavel_nome || null,
    observacao: r.observacao || null,
    usuarioId: r.usuario_id === null ? null : Number(r.usuario_id),
    usuarioNome: r.usuario_nome || null,
    dataHora: r.data_hora instanceof Date ? r.data_hora.toISOString() : String(r.data_hora),
  }))
}

async function carregarResponsaveisAtivos() {
  const rows = await prisma.$queryRaw<UsuarioAtivoRow[]>`
    SELECT COD_USU AS id, COALESCE(NOME_USUARIO_COMPLETO, NOME_USU) AS nome
    FROM usuario
    WHERE ATIVO = 'S'
    ORDER BY nome
  `
  return rows.map((r) => ({ id: Number(r.id), nome: r.nome || `Usuário #${r.id}` }))
}

export async function pipelineRoutes(app: FastifyInstance) {
  app.get('/', { preHandler: authMiddleware, schema: { tags: ['Pipeline'] } }, async () => {
    const clientes = await carregarClientesImplantacaoCache()
    return clientes.map((c) => ({
      id: c.clienteId,
      clienteId: c.clienteId,
      clienteNome: c.clienteNome,
      etapa: c.statusInstal,
      etapaDescricao: ETAPAS_PADRAO.find((e) => e.status === c.statusInstal)?.nome ?? `Etapa ${c.statusInstal}`,
      observacoes: c.observacoes ?? '',
    }))
  })

  app.get('/implantacao/painel', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Painel operacional completo da implantação' } }, async (request) => {
    const { search, status, dataCadastroInicial, dataCadastroFinal, page, pageSize } = request.query as {
      search?: string
      status?: string
      dataCadastroInicial?: string
      dataCadastroFinal?: string
      page?: string
      pageSize?: string
    }
    const dataInicial = normalizeDateFilter(dataCadastroInicial)
    const dataFinal = normalizeDateFilter(dataCadastroFinal)
    // Paginação (usada pela view Lista, com scroll infinito). Quando ausente, retorna a lista completa (view Kanban).
    const paginaSolicitada = Number(page)
    const tamanhoPaginaSolicitado = Number(pageSize)
    const paginado = Number.isFinite(paginaSolicitada) && paginaSolicitada >= 1
    const paginaAtual = paginado ? Math.floor(paginaSolicitada) : null
    const tamanhoPagina = paginado
      ? Math.min(200, Math.max(1, Number.isFinite(tamanhoPaginaSolicitado) ? Math.floor(tamanhoPaginaSolicitado) : 30))
      : null
    const [etapas, checklists, clientes, servicosChecklistMap] = await Promise.all([
      getEtapasConfiguradas(),
      getChecklistsImplantacaoAtivos(),
      carregarClientesImplantacaoCache(),
      getServicosChecklistMap(),
    ])

    const filtered = clientes.filter((cliente) => {
      const busca = String(search ?? '').trim().toLowerCase()
      if (busca) {
        const haystack = `${cliente.clienteNome} ${cliente.nomeFantasia ?? ''} ${cliente.cnpj ?? ''}`.toLowerCase()
        if (!haystack.includes(busca)) return false
      }
      if (status && status !== 'all') {
        const stage = Number(status)
        if (!Number.isFinite(stage)) return true
        if (cliente.statusInstal !== stage) return false
      }
      const dataCadastro = String(cliente.dataCadastro || '').slice(0, 10)
      if (dataInicial) {
        if (!dataCadastro || dataCadastro < dataInicial) return false
      }
      if (dataFinal) {
        if (!dataCadastro || dataCadastro > dataFinal) return false
      }
      return true
    })

    // Com paginação (view Lista), só processamos progresso de checklist/marcações para a página pedida —
    // isso evita cláusulas IN() gigantes e recálculo de progresso para clientes que nem serão exibidos.
    const totalFiltrado = filtered.length
    const filteredPagina = paginado && paginaAtual !== null && tamanhoPagina !== null
      ? filtered.slice((paginaAtual - 1) * tamanhoPagina, (paginaAtual - 1) * tamanhoPagina + tamanhoPagina)
      : filtered

    const checklistIds = checklists.map((c) => c.id)
    const clienteIds = Array.from(new Set(filteredPagina.map((c) => c.clienteId)))
    const processoIds = Array.from(new Set(filteredPagina.map((c) => Number(c.processoId || 0)).filter((id) => id > 0)))
    const checklistClienteRows = clienteIds.length
      ? await prisma.$queryRawUnsafe<ChecklistClienteRow[]>(
        `SELECT cliente_id, processo_id, checklist_id
         FROM implantacao_checklist_cliente
         WHERE cliente_id IN (${clienteIds.map(() => '?').join(',')})
           AND (
             processo_id IS NULL
             OR processo_id IN (${processoIds.length ? processoIds.map(() => '?').join(',') : '0'})
           )`,
        ...clienteIds,
        ...processoIds
      )
      : []
    const checklistsClienteMap = new Map<string, Set<number>>()
    checklistClienteRows.forEach((row) => {
      const clienteId = Number(row.cliente_id)
      const processoId = row.processo_id === null ? null : Number(row.processo_id)
      const checklistId = Number(row.checklist_id)
      const key = processoId === null ? getProcessoKey(clienteId, 0) : getProcessoKey(clienteId, processoId)
      if (!checklistsClienteMap.has(key)) checklistsClienteMap.set(key, new Set())
      checklistsClienteMap.get(key)!.add(checklistId)
    })
    let marcacoes: MarcacaoRow[] = []
    if (checklistIds.length && clienteIds.length && processoIds.length) {
      marcacoes = await prisma.$queryRawUnsafe<MarcacaoRow[]>(
        `SELECT cliente_id, processo_id, checklist_id, item_indice, marcado
         FROM implantacao_checklist_marcacoes
         WHERE checklist_id IN (${checklistIds.map(() => '?').join(',')})
           AND cliente_id IN (${clienteIds.map(() => '?').join(',')})
           AND (
             processo_id IS NULL
             OR processo_id IN (${processoIds.map(() => '?').join(',')})
           )`,
        ...checklistIds,
        ...clienteIds,
        ...processoIds
      )
    }
    const marcadasSet = new Set(
      marcacoes
        .filter((m) => Number(m.marcado) === 1)
        .map((m) => `${getProcessoKey(Number(m.cliente_id), m.processo_id === null ? 0 : Number(m.processo_id))}:${Number(m.checklist_id)}:${Number(m.item_indice)}`)
    )

    const ultimasMudancas = clienteIds.length
      ? await prisma.$queryRawUnsafe<StatusMovRow[]>(
        `SELECT cliente_id, processo_id, MAX(data_hora) AS ultima_data
         FROM implantacao_movimentacoes
         WHERE tipo = 'status' AND cliente_id IN (${clienteIds.map(() => '?').join(',')})
           AND (
             processo_id IS NULL
             OR processo_id IN (${processoIds.length ? processoIds.map(() => '?').join(',') : '0'})
           )
         GROUP BY cliente_id, processo_id`,
        ...clienteIds,
        ...processoIds
      )
      : []
    const stageStartMap = new Map<string, string>()
    ultimasMudancas.forEach((m) => {
      if (m.ultima_data instanceof Date) {
        stageStartMap.set(
          getProcessoKey(Number(m.cliente_id), m.processo_id === null ? 0 : Number(m.processo_id)),
          m.ultima_data.toISOString(),
        )
      }
    })

    const clientesComProgresso = filteredPagina.map((cliente) => {
      const processoId = Number(cliente.processoId || 0)
      const keyProcesso = getProcessoKey(cliente.clienteId, processoId)
      const keyLegado = getProcessoKey(cliente.clienteId, 0)
      const checklistsDaEtapa = resolverChecklistsDoCliente(
        checklists,
        checklistsClienteMap.get(keyProcesso) || (((cliente as any).processoPrincipal && checklistsClienteMap.get(keyLegado)) ? checklistsClienteMap.get(keyLegado) : undefined),
        (cliente as any).servicoId ? servicosChecklistMap.get((cliente as any).servicoId) : null
      )
      let totalItens = 0
      let itensMarcados = 0

      for (const checklist of checklistsDaEtapa) {
        checklist.itens.forEach((_, itemIndex) => {
          totalItens += 1
          if (
            marcadasSet.has(`${keyProcesso}:${checklist.id}:${itemIndex}`)
            || (((cliente as any).processoPrincipal) && marcadasSet.has(`${keyLegado}:${checklist.id}:${itemIndex}`))
          ) {
            itensMarcados += 1
          }
        })
      }

      const progresso = totalItens > 0 ? Math.round((itensMarcados / totalItens) * 100) : 0
      const etapaInfo = etapas.find((e) => e.status === cliente.statusInstal)
      const slaDias = Number(etapaInfo?.slaDias ?? 0)
      const dataBase = stageStartMap.get(keyProcesso)
        ?? ((((cliente as any).processoPrincipal) ? stageStartMap.get(keyLegado) : null))
        ?? cliente.dataInicioStatusAtual
        ?? cliente.dataCadastro
        ?? null
      const diasNaEtapa = diffDays(dataBase)
      // Data-limite combinada com o cliente tem prioridade sobre o prazo padrão da etapa — só cai
      // no SLA padrão quando o técnico ainda não confirmou um prazo com o cliente.
      const diasAte = diasAteLimite((cliente as any).dataLimite)
      const emAtraso = diasAte !== null ? diasAte < 0 : (slaDias > 0 && diasNaEtapa > slaDias)

      return {
        ...cliente,
        totalItensChecklist: totalItens,
        itensChecklistMarcados: itensMarcados,
        progressoChecklist: progresso,
        slaDiasEtapa: slaDias,
        diasNaEtapa,
        diasAteLimite: diasAte,
        emAtraso,
      }
    })

    const clientesUnicos = new Map<number, typeof clientes[number]>()
    clientes.forEach((c) => {
      if (!clientesUnicos.has(c.clienteId) || (c as any).processoPrincipal) {
        clientesUnicos.set(c.clienteId, c)
      }
    })
    const clientesDistintos = Array.from(clientesUnicos.values())

    const contagem = new Map<number, number>()
    etapas.forEach((e) => contagem.set(e.status, 0))
    clientesDistintos.forEach((c) => contagem.set(c.statusInstal, (contagem.get(c.statusInstal) || 0) + 1))
    const etapasComCount = etapas.map((e) => ({ ...e, quantidade: contagem.get(e.status) || 0 }))

    // "Atrasados" é calculado sobre o conjunto filtrado (não só a página atual), sem depender das marcações
    // de checklist — usa a mesma regra de SLA por etapa, só que a partir da data de início da etapa/cadastro
    // (sem o refinamento de `stageStartMap`, que exige consultar movimentações; diferença irrelevante para um contador).
    const atrasados = filtered.reduce((acc, cliente) => {
      if (!(cliente as any).processoPrincipal) return acc
      const slaDias = Number(etapas.find((e) => e.status === cliente.statusInstal)?.slaDias ?? 0)
      if (slaDias <= 0) return acc
      const dias = diffDays(cliente.dataInicioStatusAtual ?? cliente.dataCadastro ?? null)
      return dias > slaDias ? acc + 1 : acc
    }, 0)

    const kpis = {
      totalClientes: clientesDistintos.length,
      emProcesso: clientesDistintos.filter((c) => ![7, 10].includes(c.statusInstal)).length,
      concluidos: clientesDistintos.filter((c) => c.statusInstal === 7).length,
      desistencias: clientesDistintos.filter((c) => c.statusInstal === 10).length,
      aguardandoInicio: clientesDistintos.filter((c) => c.statusInstal === 1).length,
      atrasados,
    }

    return {
      etapas: etapasComCount,
      kpis,
      clientes: clientesComProgresso,
      clientesDisponiveis: Array.from(new Set(clientes.map((c) => c.clienteId))).map((clienteId) => {
        const base = clientes.find((c) => c.clienteId === clienteId)
        return {
          clienteId,
          clienteNome: base?.clienteNome || `Cliente #${clienteId}`,
          nomeFantasia: base?.nomeFantasia || null,
          cnpj: base?.cnpj || null,
        }
      }),
      ...(paginado && paginaAtual !== null && tamanhoPagina !== null
        ? {
          paginacao: {
            page: paginaAtual,
            pageSize: tamanhoPagina,
            total: totalFiltrado,
            hasMore: paginaAtual * tamanhoPagina < totalFiltrado,
          },
        }
        : {}),
    }
  })

  app.get('/implantacao/concluidos', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Processos encerrados (concluídos/desistência) com filtro e paginação' } }, async (request) => {
    const { search, situacao, responsavelId, dataInicial, dataFinal, page, pageSize } = request.query as {
      search?: string
      situacao?: string
      responsavelId?: string
      dataInicial?: string
      dataFinal?: string
      page?: string
      pageSize?: string
    }

    const [etapas, clientes] = await Promise.all([
      getEtapasConfiguradas(),
      carregarClientesImplantacaoCache(),
    ])

    const inicio = normalizeDateFilter(dataInicial)
    const fim = normalizeDateFilter(dataFinal)
    const situacaoFiltro = String(situacao ?? 'all').trim()
    const busca = String(search ?? '').trim().toLowerCase()
    const responsavelFiltro = Number(responsavelId)

    const encerrados = clientes.filter((cliente) => {
      if (!STATUS_ENCERRAMENTO.has(Number(cliente.statusInstal))) return false

      if (situacaoFiltro === 'concluido' && Number(cliente.statusInstal) !== STATUS_CONCLUIDO) return false
      if (situacaoFiltro === 'desistencia' && Number(cliente.statusInstal) !== STATUS_DESISTENCIA) return false

      if (busca) {
        const haystack = `${cliente.clienteNome} ${cliente.nomeFantasia ?? ''} ${cliente.cnpj ?? ''} ${cliente.processoTitulo ?? ''}`.toLowerCase()
        if (!haystack.includes(busca)) return false
      }

      if (Number.isFinite(responsavelFiltro) && responsavelFiltro > 0) {
        if (Number(cliente.responsavelId ?? 0) !== responsavelFiltro) return false
      }

      // O encerramento é a última atualização do processo — é por ela que se filtra o período.
      const encerradoEm = String(cliente.processoAtualizadoEm || cliente.processoCriadoEm || '').slice(0, 10)
      if (inicio && (!encerradoEm || encerradoEm < inicio)) return false
      if (fim && (!encerradoEm || encerradoEm > fim)) return false

      return true
    })

    encerrados.sort((a, b) => {
      const da = String(a.processoAtualizadoEm || a.processoCriadoEm || '')
      const db = String(b.processoAtualizadoEm || b.processoCriadoEm || '')
      return db.localeCompare(da)
    })

    const paginaSolicitada = Number(page)
    const tamanhoSolicitado = Number(pageSize)
    const paginado = Number.isFinite(paginaSolicitada) && paginaSolicitada >= 1
    const paginaAtual = paginado ? Math.floor(paginaSolicitada) : 1
    const tamanhoPagina = paginado
      ? Math.min(200, Math.max(1, Number.isFinite(tamanhoSolicitado) ? Math.floor(tamanhoSolicitado) : 30))
      : encerrados.length

    const total = encerrados.length
    const pagina = paginado
      ? encerrados.slice((paginaAtual - 1) * tamanhoPagina, (paginaAtual - 1) * tamanhoPagina + tamanhoPagina)
      : encerrados

    return {
      etapas,
      resumo: {
        total,
        concluidos: encerrados.filter((c) => Number(c.statusInstal) === STATUS_CONCLUIDO).length,
        desistencias: encerrados.filter((c) => Number(c.statusInstal) === STATUS_DESISTENCIA).length,
      },
      processos: pagina,
      paginacao: {
        page: paginaAtual,
        pageSize: tamanhoPagina,
        total,
        hasMore: paginado ? paginaAtual * tamanhoPagina < total : false,
      },
    }
  })

  app.patch('/implantacao/:clienteId/processos/:processoId/reabrir', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Reabre um processo encerrado, movendo-o para outra etapa (auditado)' } }, async (request, reply) => {
    const { clienteId, processoId } = request.params as { clienteId: string; processoId: string }
    const { statusDestino, motivo } = request.body as { statusDestino?: number; motivo?: string }
    const id = Number(clienteId)
    const idProcesso = Number(processoId)
    const destino = Number(statusDestino)
    const usuarioId = Number((request.user as any)?.id || 0) || null

    if (!Number.isFinite(id) || id <= 0) return reply.status(400).send({ error: 'Cliente inválido.' })
    if (!Number.isFinite(idProcesso) || idProcesso <= 0) return reply.status(400).send({ error: 'Processo inválido.' })

    const permissoes = usuarioId ? await getUserPermissions(usuarioId) : []
    const podeReabrir = permissoes.includes('*') || permissoes.includes('implantacao-concluidos-reabrir')
    if (!podeReabrir) {
      return reply.status(403).send({ error: 'Você não tem permissão para reabrir processos encerrados.' })
    }

    const justificativa = String(motivo ?? '').trim()
    if (justificativa.length < 5) {
      return reply.status(400).send({ error: 'Informe o motivo da reabertura (mínimo de 5 caracteres).' })
    }

    if (!(await getStatusValidos()).has(destino)) {
      return reply.status(400).send({ error: 'Etapa de destino inválida.' })
    }

    await ensureImplantacaoBootstrap()
    const contexto = await getProcessoContexto(id, idProcesso)
    if (!contexto) return reply.status(404).send({ error: 'Processo não encontrado.' })

    const origem = contexto.statusAtual
    if (!STATUS_ENCERRAMENTO.has(Number(origem))) {
      return reply.status(400).send({ error: 'Este processo não está encerrado.' })
    }
    if (Number(destino) === Number(origem)) {
      return reply.status(400).send({ error: 'Escolha uma etapa diferente da atual.' })
    }

    const etapasAtuais = await getEtapasConfiguradas()
    const nomeEtapa = (status: number) =>
      etapasAtuais.find((e) => e.status === status)?.nome
      ?? ETAPAS_PADRAO.find((e) => e.status === status)?.nome
      ?? `Etapa ${status}`

    await prisma.$executeRaw`
      UPDATE implantacao_processos
      SET status_atual = ${destino}, atualizado_em = UTC_TIMESTAMP(), atualizado_por = ${usuarioId}
      WHERE id = ${idProcesso}
    `
    if (contexto.processoPrincipal) {
      await prisma.$executeRaw`UPDATE cliente SET STATUS_INSTAL = ${destino} WHERE cod_cli = ${id}`
      const legado = await prisma.$queryRaw<{ id: number }[]>`SELECT id FROM processo_implantacao WHERE id_cli = ${id} ORDER BY id DESC LIMIT 1`
      if (legado.length) {
        await prisma.$executeRaw`UPDATE processo_implantacao SET status = ${destino} WHERE id = ${Number(legado[0].id)}`
      }
    }

    const observacaoEvento = `Processo reaberto: "${nomeEtapa(origem)}" → "${nomeEtapa(destino)}". Motivo: ${justificativa}`
    await registrarMovimentacao({
      clienteId: id,
      processoId: idProcesso,
      tipo: 'status',
      statusOrigem: origem,
      statusDestino: destino,
      observacao: observacaoEvento,
      usuarioId,
    })

    await registrarAuditoria({
      tabela: 'implantacao_processos',
      registroId: idProcesso,
      acao: 'STATUS',
      usuarioId,
      dadosAntes: { statusAtual: origem, etapa: nomeEtapa(origem) },
      dadosDepois: { statusAtual: destino, etapa: nomeEtapa(destino), motivo: justificativa },
    })

    const resumo = await getClienteEProcessoResumo(id, idProcesso)
    await notificarProcesso({
      clienteId: id,
      processoId: idProcesso,
      processoPrincipal: contexto.processoPrincipal,
      usuarioId,
      titulo: 'Processo reaberto',
      mensagem: `O processo "${resumo.processoTitulo}" do cliente ${resumo.clienteNome} foi reaberto de "${nomeEtapa(origem)}" para "${nomeEtapa(destino)}". Motivo: ${justificativa}`,
    })

    invalidarPainelCache()
    return { ok: true }
  })

  app.get('/implantacao/responsaveis', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Lista de responsáveis ativos para vincular a um processo' } }, async () => {
    return carregarResponsaveisAtivos()
  })

  app.get('/implantacao/:clienteId/checklist', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Checklist aplicável ao cliente na etapa atual + camada executiva' } }, async (request, reply) => {
    const { clienteId } = request.params as { clienteId: string }
    const { status, processoId } = request.query as { status?: string; processoId?: string }
    const id = Number(clienteId)
    if (!Number.isFinite(id) || id <= 0) return reply.status(400).send({ error: 'Cliente inválido.' })

    const clientes = await carregarClientesImplantacaoCache()
    const processoSelecionado = processoId ? Number(processoId) : null
    const cliente = clientes.find((c) => c.clienteId === id && (processoSelecionado ? Number(c.processoId) === processoSelecionado : Boolean((c as any).processoPrincipal)))
    if (!cliente) return reply.status(404).send({ error: 'Cliente não encontrado.' })
    const contexto = await getProcessoContexto(id, processoSelecionado ?? Number(cliente.processoId || 0))
    if (!contexto) return reply.status(404).send({ error: 'Processo não encontrado.' })

    const [etapas, checklists, timeline, responsaveis, servicosChecklistMap] = await Promise.all([
      getEtapasConfiguradas(),
      getChecklistsImplantacaoAtivos(),
      carregarTimelineCliente(id, contexto.processoId),
      carregarResponsaveisAtivos(),
      getServicosChecklistMap(),
    ])

    const statusSelecionado = Number(status)
    const etapaStatus = etapas.some((e) => e.status === statusSelecionado)
      ? statusSelecionado
      : cliente.statusInstal
    const etapaAtual = etapas.find((e) => e.status === etapaStatus) || etapas[0]
    const checklistClienteRows = await prisma.$queryRaw<ChecklistClienteRow[]>`
      SELECT cliente_id, processo_id, checklist_id
      FROM implantacao_checklist_cliente
      WHERE cliente_id = ${id}
        AND (
          processo_id = ${contexto.processoId}
          OR (${contexto.processoPrincipal ? 1 : 0} = 1 AND processo_id IS NULL)
        )
    `
    const checklistIdsCliente = new Set(checklistClienteRows.map((r) => Number(r.checklist_id)))
    const checklistsDaEtapa = resolverChecklistsDoCliente(
      checklists,
      checklistIdsCliente,
      contexto.servicoId ? servicosChecklistMap.get(contexto.servicoId) : null
    )

    const marcacoes = checklistsDaEtapa.length
      ? await prisma.$queryRawUnsafe<MarcacaoRow[]>(
        `SELECT cliente_id, processo_id, checklist_id, item_indice, marcado, observacao
         FROM implantacao_checklist_marcacoes
         WHERE cliente_id = ?
           AND (
             processo_id = ?
             OR (? = 1 AND processo_id IS NULL)
           )
           AND checklist_id IN (${checklistsDaEtapa.map(() => '?').join(',')})`,
        id,
        contexto.processoId,
        contexto.processoPrincipal ? 1 : 0,
        ...checklistsDaEtapa.map((c) => c.id)
      )
      : []
    const marcadoSet = new Set(
      marcacoes
        .filter((m) => Number(m.marcado) === 1)
        .map((m) => `${Number(m.checklist_id)}:${Number(m.item_indice)}`)
    )
    const observacaoMap = new Map(
      marcacoes.map((m) => [`${Number(m.checklist_id)}:${Number(m.item_indice)}`, m.observacao || ''])
    )

    const data = checklistsDaEtapa.map((checklist) => ({
      id: checklist.id,
      nome: checklist.nome,
      descricao: checklist.descricao,
      itens: checklist.itens.map((texto, index) => ({
        index,
        texto,
        marcado: marcadoSet.has(`${checklist.id}:${index}`),
        observacao: observacaoMap.get(`${checklist.id}:${index}`) || '',
      })),
    }))

    const totalItens = data.reduce((acc, c) => acc + c.itens.length, 0)
    const itensMarcados = data.reduce((acc, c) => acc + c.itens.filter((i) => i.marcado).length, 0)
    const progresso = totalItens > 0 ? Math.round((itensMarcados / totalItens) * 100) : 0
    const ultimaMudancaStatus = timeline.find((t) => t.tipo === 'status')?.dataHora ?? cliente.dataInicioStatusAtual ?? cliente.dataCadastro
    const diasNaEtapa = diffDays(ultimaMudancaStatus ?? null)
    const slaDiasEtapa = Number(etapaAtual?.slaDias ?? 0)
    const diasAte = diasAteLimite(cliente.dataLimite)
    const emAtraso = diasAte !== null ? diasAte < 0 : (slaDiasEtapa > 0 && diasNaEtapa > slaDiasEtapa)

    return {
      cliente: {
        ...cliente,
        statusInstal: etapaStatus,
        totalItensChecklist: totalItens,
        itensChecklistMarcados: itensMarcados,
        progressoChecklist: progresso,
        slaDiasEtapa,
        diasNaEtapa,
        diasAteLimite: diasAte,
        emAtraso,
      },
      etapaAtual,
      etapas,
      resumo: { totalItens, itensMarcados, progresso },
      checklists: data,
      responsaveis,
      timeline,
    }
  })

  app.patch('/implantacao/:clienteId/status', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Atualiza etapa/status de implantação do cliente' } }, async (request, reply) => {
    const { clienteId } = request.params as { clienteId: string }
    const id = Number(clienteId)
    const { status, observacao, processoId } = request.body as { status: number; observacao?: string; processoId?: number }
    const novoStatus = Number(status)
    const usuarioId = Number((request.user as any)?.id || 0) || null

    if (!Number.isFinite(id) || id <= 0) return reply.status(400).send({ error: 'Cliente inválido.' })
    if (!(await getStatusValidos()).has(novoStatus)) {
      return reply.status(400).send({ error: 'Status inválido.' })
    }

    await ensureImplantacaoBootstrap()
    const contexto = await getProcessoContexto(id, processoId)
    if (!contexto) return reply.status(404).send({ error: 'Processo não encontrado.' })
    const statusOrigem = contexto.statusAtual

    const obs = String(observacao ?? '').trim()
    await prisma.$executeRaw`
      UPDATE implantacao_processos
      SET status_atual = ${novoStatus}, observacao = ${obs || null}, atualizado_em = UTC_TIMESTAMP(), atualizado_por = ${usuarioId}
      WHERE id = ${contexto.processoId}
    `
    if (contexto.processoPrincipal) {
      await prisma.$executeRaw`UPDATE cliente SET STATUS_INSTAL = ${novoStatus} WHERE cod_cli = ${id}`
      const existing = await prisma.$queryRaw<{ id: number }[]>`SELECT id FROM processo_implantacao WHERE id_cli = ${id} ORDER BY id DESC LIMIT 1`
      if (existing.length) {
        await prisma.$executeRaw`
          UPDATE processo_implantacao
          SET status = ${novoStatus}, obs_treinamento = ${obs || null}
          WHERE id = ${Number(existing[0].id)}
        `
      } else {
        await prisma.$executeRaw`
          INSERT INTO processo_implantacao (id_cli, status, obs_treinamento)
          VALUES (${id}, ${novoStatus}, ${obs || null})
        `
      }
    }

    await registrarMovimentacao({
      clienteId: id,
      processoId: contexto.processoId,
      tipo: 'status',
      statusOrigem,
      statusDestino: novoStatus,
      observacao: obs || null,
      usuarioId,
    })

    const resumoStatus = await getClienteEProcessoResumo(id, contexto.processoId)
    await notificarProcesso({
      clienteId: id,
      processoId: contexto.processoId,
      processoPrincipal: contexto.processoPrincipal,
      usuarioId,
      titulo: 'Etapa alterada',
      mensagem: `O processo "${resumoStatus.processoTitulo}" do cliente ${resumoStatus.clienteNome} mudou de "${ETAPAS_PADRAO.find((e) => e.status === statusOrigem)?.nome ?? statusOrigem}" para "${ETAPAS_PADRAO.find((e) => e.status === novoStatus)?.nome ?? novoStatus}".`,
    })

    invalidarPainelCache()
    return { ok: true }
  })

  app.patch('/implantacao/:clienteId/responsavel', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Define responsável atual da implantação' } }, async (request, reply) => {
    const { clienteId } = request.params as { clienteId: string }
    const id = Number(clienteId)
    const { responsavelId, observacao, processoId } = request.body as { responsavelId?: number | null; observacao?: string; processoId?: number }
    const novoResponsavelId = responsavelId === null || responsavelId === undefined ? null : Number(responsavelId)
    const usuarioId = Number((request.user as any)?.id || 0) || null

    if (!Number.isFinite(id) || id <= 0) return reply.status(400).send({ error: 'Cliente inválido.' })
    if (novoResponsavelId !== null && (!Number.isFinite(novoResponsavelId) || novoResponsavelId <= 0)) {
      return reply.status(400).send({ error: 'Responsável inválido.' })
    }

    await ensureImplantacaoBootstrap()
    const contexto = await getProcessoContexto(id, processoId)
    if (!contexto) return reply.status(404).send({ error: 'Processo não encontrado.' })

    await prisma.$executeRaw`
      INSERT INTO implantacao_responsavel_processo (processo_id, cliente_id, responsavel_id, atualizado_em, atualizado_por, observacao)
      VALUES (${contexto.processoId}, ${id}, ${novoResponsavelId}, UTC_TIMESTAMP(), ${usuarioId}, ${String(observacao ?? '').trim() || null})
      ON DUPLICATE KEY UPDATE
        responsavel_id = VALUES(responsavel_id),
        atualizado_em = UTC_TIMESTAMP(),
        atualizado_por = VALUES(atualizado_por),
        observacao = VALUES(observacao)
    `

    await registrarMovimentacao({
      clienteId: id,
      processoId: contexto.processoId,
      tipo: 'responsavel',
      responsavelId: novoResponsavelId,
      observacao: String(observacao ?? '').trim() || null,
      usuarioId,
    })

    if (novoResponsavelId) {
      const resumoResp = await getClienteEProcessoResumo(id, contexto.processoId)
      await notificarProcesso({
        clienteId: id,
        processoId: contexto.processoId,
        processoPrincipal: contexto.processoPrincipal,
        usuarioId,
        titulo: 'Você foi definido como responsável',
        mensagem: `Você agora é responsável pelo processo "${resumoResp.processoTitulo}" do cliente ${resumoResp.clienteNome}.`,
      })
    }

    invalidarPainelCache()
    return { ok: true }
  })

  app.patch('/implantacao/:clienteId/checklist', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Marca/desmarca item do checklist da implantação' } }, async (request, reply) => {
    const { clienteId } = request.params as { clienteId: string }
    const id = Number(clienteId)
    const { checklistId, itemIndex, marcado, observacao, processoId } = request.body as {
      checklistId: number
      itemIndex: number
      marcado: boolean
      observacao?: string
      processoId?: number
    }
    const checklist = Number(checklistId)
    const item = Number(itemIndex)
    const usuarioId = Number((request.user as any)?.id || 0) || null

    if (!Number.isFinite(id) || id <= 0) return reply.status(400).send({ error: 'Cliente inválido.' })
    if (!Number.isFinite(checklist) || checklist <= 0) return reply.status(400).send({ error: 'Checklist inválido.' })
    if (!Number.isFinite(item) || item < 0) return reply.status(400).send({ error: 'Item inválido.' })

    await ensureImplantacaoBootstrap()
    const contexto = await getProcessoContexto(id, processoId)
    if (!contexto) return reply.status(404).send({ error: 'Processo não encontrado.' })

    await prisma.$executeRaw`
      INSERT INTO implantacao_checklist_marcacoes
        (cliente_id, processo_id, checklist_id, item_indice, marcado, marcado_em, marcado_por, observacao)
      VALUES
        (${id}, ${contexto.processoId}, ${checklist}, ${item}, ${marcado ? 1 : 0}, ${marcado ? new Date() : null}, ${usuarioId}, ${String(observacao ?? '').trim() || null})
      ON DUPLICATE KEY UPDATE
        marcado = VALUES(marcado),
        marcado_em = VALUES(marcado_em),
        marcado_por = VALUES(marcado_por),
        observacao = VALUES(observacao)
    `

    await registrarMovimentacao({
      clienteId: id,
      processoId: contexto.processoId,
      tipo: 'checklist',
      checklistId: checklist,
      itemIndice: item,
      marcado: !!marcado,
      observacao: String(observacao ?? '').trim() || null,
      usuarioId,
    })

    const resumoChecklist = await getClienteEProcessoResumo(id, contexto.processoId)
    await notificarProcesso({
      clienteId: id,
      processoId: contexto.processoId,
      processoPrincipal: contexto.processoPrincipal,
      usuarioId,
      titulo: 'Checklist atualizado',
      mensagem: `Um item do checklist foi ${marcado ? 'marcado' : 'desmarcado'} no processo "${resumoChecklist.processoTitulo}" do cliente ${resumoChecklist.clienteNome}.`,
    })

    invalidarPainelCache()
    return { ok: true }
  })

  app.patch('/implantacao/:clienteId/transicao', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Transição de etapa com checklist e log completo' } }, async (request, reply) => {
    const { clienteId } = request.params as { clienteId: string }
    const id = Number(clienteId)
    const { statusDestino, observacao, checklist, processoId, responsavelId } = request.body as {
      statusDestino: number
      observacao?: string
      checklist?: Array<{ checklistId: number; itemIndex: number; marcado: boolean; observacao?: string }>
      processoId?: number
      responsavelId?: number | null
    }
    const destino = Number(statusDestino)
    const usuarioId = Number((request.user as any)?.id || 0) || null

    if (!Number.isFinite(id) || id <= 0) return reply.status(400).send({ error: 'Cliente inválido.' })
    if (!(await getStatusValidos()).has(destino)) {
      return reply.status(400).send({ error: 'Etapa de destino inválida.' })
    }
    const novoResponsavelId = responsavelId === undefined
      ? undefined
      : (responsavelId === null ? null : Number(responsavelId))
    if (novoResponsavelId !== undefined && novoResponsavelId !== null && (!Number.isFinite(novoResponsavelId) || novoResponsavelId <= 0)) {
      return reply.status(400).send({ error: 'Responsável inválido.' })
    }

    await ensureImplantacaoBootstrap()
    const contexto = await getProcessoContexto(id, processoId)
    if (!contexto) return reply.status(404).send({ error: 'Processo não encontrado.' })
    const origem = contexto.statusAtual

    const clientesAtuais = await carregarClientesImplantacaoCache()
    const clienteAtual = clientesAtuais.find((c) => c.clienteId === id && Number(c.processoId || 0) === contexto.processoId)
    const responsavelAtualId = clienteAtual?.responsavelId ?? null

    for (const item of checklist ?? []) {
      const checklistId = Number(item.checklistId)
      const itemIndex = Number(item.itemIndex)
      if (!Number.isFinite(checklistId) || checklistId <= 0) continue
      if (!Number.isFinite(itemIndex) || itemIndex < 0) continue

      await prisma.$executeRaw`
        INSERT INTO implantacao_checklist_marcacoes
          (cliente_id, processo_id, checklist_id, item_indice, marcado, marcado_em, marcado_por, observacao)
        VALUES
          (${id}, ${contexto.processoId}, ${checklistId}, ${itemIndex}, ${item.marcado ? 1 : 0}, ${item.marcado ? new Date() : null}, ${usuarioId}, ${String(item.observacao ?? '').trim() || null})
        ON DUPLICATE KEY UPDATE
          marcado = VALUES(marcado),
          marcado_em = VALUES(marcado_em),
          marcado_por = VALUES(marcado_por),
          observacao = VALUES(observacao)
      `

      await registrarMovimentacao({
        clienteId: id,
        processoId: contexto.processoId,
        tipo: 'checklist',
        checklistId,
        itemIndice: itemIndex,
        marcado: !!item.marcado,
        observacao: String(item.observacao ?? '').trim() || null,
        usuarioId,
      })
    }

    const obs = String(observacao ?? '').trim()
    await prisma.$executeRaw`
      UPDATE implantacao_processos
      SET status_atual = ${destino}, observacao = ${obs || null}, atualizado_em = UTC_TIMESTAMP(), atualizado_por = ${usuarioId}
      WHERE id = ${contexto.processoId}
    `
    if (contexto.processoPrincipal) {
      await prisma.$executeRaw`UPDATE cliente SET STATUS_INSTAL = ${destino} WHERE cod_cli = ${id}`
      const processo = await prisma.$queryRaw<{ id: number }[]>`SELECT id FROM processo_implantacao WHERE id_cli = ${id} ORDER BY id DESC LIMIT 1`
      if (processo.length) {
        await prisma.$executeRaw`
          UPDATE processo_implantacao
          SET status = ${destino}, obs_treinamento = ${obs || null}
          WHERE id = ${Number(processo[0].id)}
        `
      } else {
        await prisma.$executeRaw`
          INSERT INTO processo_implantacao (id_cli, status, obs_treinamento)
          VALUES (${id}, ${destino}, ${obs || null})
        `
      }
    }

    await registrarMovimentacao({
      clienteId: id,
      processoId: contexto.processoId,
      tipo: 'status',
      statusOrigem: origem,
      statusDestino: destino,
      observacao: obs || null,
      usuarioId,
    })

    // Troca de responsável junto com a transição — evita precisar abrir "Editar" logo em seguida
    // só pra reatribuir o processo pra quem for tocar a próxima etapa.
    let responsavelMudou = false
    if (novoResponsavelId !== undefined && novoResponsavelId !== responsavelAtualId) {
      responsavelMudou = true
      await prisma.$executeRaw`
        INSERT INTO implantacao_responsavel_processo (processo_id, cliente_id, responsavel_id, atualizado_em, atualizado_por, observacao)
        VALUES (${contexto.processoId}, ${id}, ${novoResponsavelId}, UTC_TIMESTAMP(), ${usuarioId}, ${obs || null})
        ON DUPLICATE KEY UPDATE
          responsavel_id = VALUES(responsavel_id),
          atualizado_em = UTC_TIMESTAMP(),
          atualizado_por = VALUES(atualizado_por),
          observacao = VALUES(observacao)
      `
      await registrarMovimentacao({
        clienteId: id,
        processoId: contexto.processoId,
        tipo: 'responsavel',
        responsavelId: novoResponsavelId,
        observacao: obs || null,
        usuarioId,
      })
    }

    const resumoTransicao = await getClienteEProcessoResumo(id, contexto.processoId)
    const itensChecklistAtualizados = (checklist ?? []).length
    await notificarProcesso({
      clienteId: id,
      processoId: contexto.processoId,
      processoPrincipal: contexto.processoPrincipal,
      usuarioId,
      titulo: 'Etapa alterada',
      mensagem: `O processo "${resumoTransicao.processoTitulo}" do cliente ${resumoTransicao.clienteNome} mudou de "${ETAPAS_PADRAO.find((e) => e.status === origem)?.nome ?? origem}" para "${ETAPAS_PADRAO.find((e) => e.status === destino)?.nome ?? destino}"`
        + (responsavelMudou ? ' e o responsável foi atualizado' : '')
        + (itensChecklistAtualizados > 0 ? ` (${itensChecklistAtualizados} item(ns) de checklist revisado(s)).` : '.'),
    })

    invalidarPainelCache()
    return { ok: true }
  })

  app.post('/implantacao/:clienteId/observacao', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Registra observação no histórico da implantação do cliente' } }, async (request, reply) => {
    const { clienteId } = request.params as { clienteId: string }
    const id = Number(clienteId)
    const { observacao, processoId } = request.body as { observacao?: string; processoId?: number }
    const texto = String(observacao ?? '').trim()
    const usuarioId = Number((request.user as any)?.id || 0) || null

    if (!Number.isFinite(id) || id <= 0) return reply.status(400).send({ error: 'Cliente inválido.' })
    if (!texto) return reply.status(400).send({ error: 'Informe a observação.' })

    await ensureImplantacaoBootstrap()
    const contexto = await getProcessoContexto(id, processoId)
    if (!contexto) return reply.status(404).send({ error: 'Processo não encontrado.' })

    await prisma.$executeRaw`
      UPDATE implantacao_processos
      SET observacao = ${texto}, atualizado_em = UTC_TIMESTAMP(), atualizado_por = ${usuarioId}
      WHERE id = ${contexto.processoId}
    `
    if (contexto.processoPrincipal) {
      const processo = await prisma.$queryRaw<{ id: number }[]>`
        SELECT id
        FROM processo_implantacao
        WHERE id_cli = ${id}
        ORDER BY id DESC
        LIMIT 1
      `
      if (processo.length) {
        await prisma.$executeRaw`
          UPDATE processo_implantacao
          SET status = ${contexto.statusAtual}, obs_treinamento = ${texto}
          WHERE id = ${Number(processo[0].id)}
        `
      } else {
        await prisma.$executeRaw`
          INSERT INTO processo_implantacao (id_cli, status, obs_treinamento)
          VALUES (${id}, ${contexto.statusAtual}, ${texto})
        `
      }
    }

    await registrarMovimentacao({
      clienteId: id,
      processoId: contexto.processoId,
      tipo: 'observacao',
      statusDestino: contexto.statusAtual,
      observacao: texto,
      usuarioId,
    })

    const resumoObs = await getClienteEProcessoResumo(id, contexto.processoId)
    await notificarProcesso({
      clienteId: id,
      processoId: contexto.processoId,
      processoPrincipal: contexto.processoPrincipal,
      usuarioId,
      titulo: 'Nova observação registrada',
      mensagem: `Nova observação no processo "${resumoObs.processoTitulo}" do cliente ${resumoObs.clienteNome}: ${texto}`,
    })

    invalidarPainelCache()
    return { ok: true }
  })

  app.get('/implantacao/:clienteId/configuracao', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Configuração da implantação por cliente (etapa, responsável e checklists)' } }, async (request, reply) => {
    const { clienteId } = request.params as { clienteId: string }
    const { processoId } = request.query as { processoId?: string }
    const id = Number(clienteId)
    if (!Number.isFinite(id) || id <= 0) return reply.status(400).send({ error: 'Cliente inválido.' })

    const processoSelecionado = processoId ? Number(processoId) : null
    const [clientes, etapas, checklists, responsaveis, checklistRows] = await Promise.all([
      carregarClientesImplantacaoCache(),
      getEtapasConfiguradas(),
      getChecklistsImplantacaoAtivos(),
      carregarResponsaveisAtivos(),
      prisma.$queryRaw<ChecklistClienteRow[]>`
        SELECT cliente_id, processo_id, checklist_id
        FROM implantacao_checklist_cliente
        WHERE cliente_id = ${id}
      `,
    ])

    const cliente = clientes.find((c) => c.clienteId === id && (processoSelecionado ? Number(c.processoId) === processoSelecionado : Boolean((c as any).processoPrincipal)))
    if (!cliente) return reply.status(404).send({ error: 'Cliente não encontrado.' })
    const contexto = await getProcessoContexto(id, processoSelecionado ?? Number(cliente.processoId || 0))
    if (!contexto) return reply.status(404).send({ error: 'Processo não encontrado.' })

    const checklistIdsSelecionados = checklistRows
      .filter((row) => {
        const rowProcessoId = row.processo_id === null ? null : Number(row.processo_id)
        return rowProcessoId === contexto.processoId || (contexto.processoPrincipal && rowProcessoId === null)
      })
      .map((row) => Number(row.checklist_id))

    // Serviços ativos para permitir a troca do serviço do processo já criado.
    const servicos = await prisma.$queryRaw<Array<{ id: number; nome: string }>>`
      SELECT id, nome, checklist_ids FROM cadastro_servicos WHERE ativo = 1 ORDER BY nome ASC
    `

    return {
      cliente,
      etapas,
      responsaveis,
      checklists: checklists.map((c) => ({
        id: c.id,
        nome: c.nome,
        descricao: c.descricao,
        ordem: c.ordem,
        itensQuantidade: c.itens.length,
      })),
      checklistIdsSelecionados,
      // checklistIds vai junto para a tela mostrar só os checklists do serviço escolhido.
      servicos: servicos.map((s: any) => ({
        id: Number(s.id),
        nome: s.nome,
        checklistIds: (() => {
          try { return (JSON.parse(s.checklist_ids || '[]') as any[]).map(Number) } catch { return [] }
        })(),
      })),
      servicoIdAtual: contexto.servicoId === null || contexto.servicoId === undefined ? null : Number(contexto.servicoId),
    }
  })

  app.put('/implantacao/:clienteId/configuracao', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Atualiza configuração da implantação por cliente' } }, async (request, reply) => {
    const { clienteId } = request.params as { clienteId: string }
    const id = Number(clienteId)
    const { statusInstal, responsavelId, checklistIds, observacao, processoId, servicoId, dataLimite } = request.body as {
      statusInstal?: number
      responsavelId?: number | null
      checklistIds?: number[]
      observacao?: string
      processoId?: number
      servicoId?: number | null
      dataLimite?: string | null
    }
    const usuarioId = Number((request.user as any)?.id || 0) || null

    if (!Number.isFinite(id) || id <= 0) return reply.status(400).send({ error: 'Cliente inválido.' })

    await ensureImplantacaoBootstrap()
    const clientes = await carregarClientesImplantacao()
    const contexto = await getProcessoContexto(id, processoId)
    if (!contexto) return reply.status(404).send({ error: 'Processo não encontrado.' })
    const cliente = clientes.find((c) => c.clienteId === id && Number(c.processoId || 0) === contexto.processoId)
    if (!cliente) return reply.status(404).send({ error: 'Cliente não encontrado.' })

    const obs = String(observacao ?? '').trim() || null

    const novoStatus = statusInstal === undefined ? undefined : Number(statusInstal)
    if (novoStatus !== undefined && !(await getStatusValidos()).has(novoStatus)) {
      return reply.status(400).send({ error: 'Etapa inválida.' })
    }

    const novoResponsavelId = responsavelId === undefined
      ? undefined
      : (responsavelId === null ? null : Number(responsavelId))
    if (novoResponsavelId !== undefined && novoResponsavelId !== null && (!Number.isFinite(novoResponsavelId) || novoResponsavelId <= 0)) {
      return reply.status(400).send({ error: 'Responsável inválido.' })
    }

    const novaDataLimite = dataLimite === undefined
      ? undefined
      : (dataLimite === null || dataLimite === '' ? null : dataLimite)
    if (novaDataLimite !== undefined && novaDataLimite !== null && !/^\d{4}-\d{2}-\d{2}$/.test(novaDataLimite)) {
      return reply.status(400).send({ error: 'Data limite inválida.' })
    }

    const idsChecklist = Array.from(new Set((checklistIds || []).map((v) => Number(v)).filter((v) => Number.isFinite(v) && v > 0)))

    let statusMudou = false
    let responsavelMudou = false
    let checklistMudou = false
    let servicoMudou = false
    let dataLimiteMudou = false

    // Troca de serviço do processo já criado — evita que o usuário precise criar um
    // processo novo (o que gerava duplicatas). Fica registrado no histórico e na auditoria.
    if (servicoId !== undefined && servicoId !== null) {
      const idServicoNovo = Number(servicoId)
      if (!Number.isFinite(idServicoNovo) || idServicoNovo <= 0) {
        return reply.status(400).send({ error: 'Serviço inválido.' })
      }
      const servicoAtualId = contexto.servicoId === null || contexto.servicoId === undefined
        ? null
        : Number(contexto.servicoId)

      if (idServicoNovo !== servicoAtualId) {
        const servicoRows = await prisma.$queryRaw<Array<{ id: number; nome: string }>>`
          SELECT id, nome FROM cadastro_servicos WHERE id = ${idServicoNovo} AND ativo = 1 LIMIT 1
        `
        if (!servicoRows.length) {
          return reply.status(400).send({ error: 'Serviço selecionado é inválido ou está inativo.' })
        }
        const nomeServicoNovo = servicoRows[0].nome

        // Não deixa a troca gerar duplicata com outro processo EM ANDAMENTO do mesmo serviço.
        // Concluído e desistência não contam — mesma razão da criação, logo abaixo: `ativo` só
        // diz que ninguém desativou o processo à mão, e quase ninguém desativa o que terminou
        // bem. Sem esta ressalva, um serviço entregue meses atrás trancava para sempre a troca
        // para aquele mesmo serviço, e o caminho que sobrava era criar um processo novo — a
        // duplicata que esta trava existe para evitar.
        const conflito = await prisma.$queryRaw<Array<{ id: number }>>`
          SELECT id FROM implantacao_processos
          WHERE cliente_id = ${id}
            AND servico_id = ${idServicoNovo}
            AND id <> ${contexto.processoId}
            AND COALESCE(ativo, 1) = 1
            AND status_atual NOT IN (${STATUS_CONCLUIDO}, ${STATUS_DESISTENCIA})
          LIMIT 1
        `
        if (conflito.length) {
          return reply.status(409).send({
            error: `Este cliente já possui um processo em andamento do serviço "${nomeServicoNovo}" (nº ${conflito[0].id}). Conclua ou desative aquele antes de trocar este.`,
          })
        }

        const nomeServicoAntigo = contexto.servicoNome || contexto.titulo || 'Sem serviço'
        servicoMudou = true

        await prisma.$executeRaw`
          UPDATE implantacao_processos
          SET servico_id = ${idServicoNovo},
              servico_nome = ${nomeServicoNovo},
              titulo = ${nomeServicoNovo},
              tipo = 'novo_servico',
              atualizado_em = UTC_TIMESTAMP(),
              atualizado_por = ${usuarioId}
          WHERE id = ${contexto.processoId}
        `

        await registrarMovimentacao({
          clienteId: id,
          processoId: contexto.processoId,
          tipo: 'observacao',
          observacao: `Serviço alterado de "${nomeServicoAntigo}" para "${nomeServicoNovo}".${obs ? ` ${obs}` : ''}`,
          usuarioId,
        })

        await registrarAuditoria({
          tabela: 'implantacao_processos',
          registroId: contexto.processoId,
          acao: 'ALTERACAO',
          usuarioId,
          dadosAntes: { servicoId: servicoAtualId, servico: nomeServicoAntigo },
          dadosDepois: { servicoId: idServicoNovo, servico: nomeServicoNovo },
        })
      }
    }

    if (novoStatus !== undefined && novoStatus !== cliente.statusInstal) {
      statusMudou = true
      await prisma.$executeRaw`
        UPDATE implantacao_processos
        SET status_atual = ${novoStatus}, observacao = ${obs}, atualizado_em = UTC_TIMESTAMP(), atualizado_por = ${usuarioId}
        WHERE id = ${contexto.processoId}
      `
      if (contexto.processoPrincipal) {
        await prisma.$executeRaw`UPDATE cliente SET STATUS_INSTAL = ${novoStatus} WHERE cod_cli = ${id}`
        const processo = await prisma.$queryRaw<{ id: number }[]>`SELECT id FROM processo_implantacao WHERE id_cli = ${id} ORDER BY id DESC LIMIT 1`
        if (processo.length) {
          await prisma.$executeRaw`
            UPDATE processo_implantacao
            SET status = ${novoStatus}, obs_treinamento = ${obs}
            WHERE id = ${Number(processo[0].id)}
          `
        } else {
          await prisma.$executeRaw`
            INSERT INTO processo_implantacao (id_cli, status, obs_treinamento)
            VALUES (${id}, ${novoStatus}, ${obs})
          `
        }
      }
      await registrarMovimentacao({
        clienteId: id,
        processoId: contexto.processoId,
        tipo: 'status',
        statusOrigem: cliente.statusInstal,
        statusDestino: novoStatus,
        observacao: obs,
        usuarioId,
      })
    }

    if (novoResponsavelId !== undefined) {
      const responsavelAtual = cliente.responsavelId ?? null
      await prisma.$executeRaw`
        INSERT INTO implantacao_responsavel_processo (processo_id, cliente_id, responsavel_id, atualizado_em, atualizado_por, observacao)
        VALUES (${contexto.processoId}, ${id}, ${novoResponsavelId}, UTC_TIMESTAMP(), ${usuarioId}, ${obs})
        ON DUPLICATE KEY UPDATE
          responsavel_id = VALUES(responsavel_id),
          atualizado_em = UTC_TIMESTAMP(),
          atualizado_por = VALUES(atualizado_por),
          observacao = VALUES(observacao)
      `
      if (responsavelAtual !== novoResponsavelId) {
        responsavelMudou = true
        await registrarMovimentacao({
          clienteId: id,
          processoId: contexto.processoId,
          tipo: 'responsavel',
          responsavelId: novoResponsavelId,
          observacao: obs,
          usuarioId,
        })
      }
    }

    if (checklistIds !== undefined) {
      const existentes = await prisma.$queryRaw<ChecklistClienteRow[]>`
        SELECT cliente_id, processo_id, checklist_id
        FROM implantacao_checklist_cliente
        WHERE cliente_id = ${id}
          AND processo_id = ${contexto.processoId}
      `
      const atuaisSet = new Set(existentes.map((row) => Number(row.checklist_id)))
      const novosSet = new Set(idsChecklist)

      await prisma.$executeRaw`DELETE FROM implantacao_checklist_cliente WHERE cliente_id = ${id} AND processo_id = ${contexto.processoId}`

      for (const checklistId of idsChecklist) {
        await prisma.$executeRaw`
          INSERT INTO implantacao_checklist_cliente (cliente_id, processo_id, checklist_id, criado_em, criado_por)
          VALUES (${id}, ${contexto.processoId}, ${checklistId}, UTC_TIMESTAMP(), ${usuarioId})
        `
      }

      for (const checklistId of idsChecklist) {
        if (!atuaisSet.has(checklistId)) {
          checklistMudou = true
          await registrarMovimentacao({
            clienteId: id,
            processoId: contexto.processoId,
            tipo: 'checklist',
            checklistId,
            marcado: true,
            observacao: 'Checklist vinculado ao processo',
            usuarioId,
          })
        }
      }
      for (const checklistId of atuaisSet) {
        if (!novosSet.has(checklistId)) {
          checklistMudou = true
          await registrarMovimentacao({
            clienteId: id,
            processoId: contexto.processoId,
            tipo: 'checklist',
            checklistId,
            marcado: false,
            observacao: 'Checklist desvinculado do processo',
            usuarioId,
          })
        }
      }
    }

    // Data-limite combinada com o cliente pelo técnico — sobrepõe o prazo padrão da etapa no
    // cálculo de atraso (ver diasAteLimite()).
    if (novaDataLimite !== undefined && novaDataLimite !== (cliente.dataLimite ?? null)) {
      dataLimiteMudou = true
      await prisma.$executeRaw`
        UPDATE implantacao_processos
        SET data_limite = ${novaDataLimite}, notificado_vencimento = NULL, atualizado_em = UTC_TIMESTAMP(), atualizado_por = ${usuarioId}
        WHERE id = ${contexto.processoId}
      `
      await registrarMovimentacao({
        clienteId: id,
        processoId: contexto.processoId,
        tipo: 'observacao',
        observacao: novaDataLimite
          ? `Data limite combinada com o cliente atualizada para ${novaDataLimite.split('-').reverse().join('/')}.${obs ? ` ${obs}` : ''}`
          : `Data limite removida.${obs ? ` ${obs}` : ''}`,
        usuarioId,
      })
      await registrarAuditoria({
        tabela: 'implantacao_processos',
        registroId: contexto.processoId,
        acao: 'ALTERACAO',
        usuarioId,
        dadosAntes: { dataLimite: cliente.dataLimite ?? null },
        dadosDepois: { dataLimite: novaDataLimite },
      })
    }

    // Se nada mudou (etapa/responsável/checklist/data-limite) mas o usuário digitou uma observação,
    // ela era descartada silenciosamente. Registra como evento avulso, igual ao endpoint dedicado de observação.
    if (obs && !statusMudou && !responsavelMudou && !checklistMudou && !servicoMudou && !dataLimiteMudou) {
      await prisma.$executeRaw`
        UPDATE implantacao_processos
        SET observacao = ${obs}, atualizado_em = UTC_TIMESTAMP(), atualizado_por = ${usuarioId}
        WHERE id = ${contexto.processoId}
      `
      await registrarMovimentacao({
        clienteId: id,
        processoId: contexto.processoId,
        tipo: 'observacao',
        statusDestino: contexto.statusAtual,
        observacao: obs,
        usuarioId,
      })
    }

    if (statusMudou || responsavelMudou || checklistMudou || servicoMudou || dataLimiteMudou || obs) {
      const resumoConfig = await getClienteEProcessoResumo(id, contexto.processoId)
      const partes: string[] = []
      if (servicoMudou) partes.push('serviço do processo alterado')
      if (statusMudou && novoStatus !== undefined) {
        partes.push(`etapa alterada para "${ETAPAS_PADRAO.find((e) => e.status === novoStatus)?.nome ?? novoStatus}"`)
      }
      if (responsavelMudou) partes.push('responsável atualizado')
      if (checklistMudou) partes.push('checklist(s) do processo atualizado(s)')
      if (dataLimiteMudou) partes.push(novaDataLimite ? `data limite: ${novaDataLimite.split('-').reverse().join('/')}` : 'data limite removida')
      if (obs) partes.push(`observação: ${obs}`)

      await notificarProcesso({
        clienteId: id,
        processoId: contexto.processoId,
        processoPrincipal: contexto.processoPrincipal,
        usuarioId,
        titulo: 'Processo atualizado',
        mensagem: `O processo "${resumoConfig.processoTitulo}" do cliente ${resumoConfig.clienteNome} foi atualizado: ${partes.join('; ')}.`,
      })
    }

    invalidarPainelCache()
    return { ok: true }
  })

  app.post('/implantacao/processos', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Cria um novo processo de implantação para cliente existente' } }, async (request, reply) => {
    const { clienteId, tipo, titulo, servicoId, statusInstal, responsavelId, observacao, checklistIds, criadoPorId } = request.body as {
      clienteId: number
      tipo: 'novo_cliente' | 'novo_servico'
      titulo: string
      servicoId?: number | null
      statusInstal?: number
      responsavelId?: number | null
      observacao?: string
      checklistIds?: number[]
      criadoPorId?: number | null
    }
    const idCliente = Number(clienteId)
    const usuarioId = Number((request.user as any)?.id || 0) || null
    const statusNovo = normalizeStatus(Number(statusInstal ?? 1))
    const tituloNormalizado = String(titulo ?? '').trim()
    const tipoNormalizado = tipo === 'novo_servico' ? 'novo_servico' : 'novo_cliente'

    if (!Number.isFinite(idCliente) || idCliente <= 0) return reply.status(400).send({ error: 'Cliente inválido.' })
    if (!tituloNormalizado) return reply.status(400).send({ error: 'Informe o nome do processo.' })

    // Permite lançar o processo "em nome de" outro usuário (ex.: supervisor que cria a pedido
    // de alguém, sem ter sido quem gerou a demanda) — só quem tem acesso a Usuários pode fazer
    // isso; senão o campo é ignorado e o criador registrado continua sendo quem está logado.
    let criadoPorFinal = usuarioId
    if (criadoPorId !== undefined && criadoPorId !== null && usuarioId) {
      const idAlvo = Number(criadoPorId)
      if (Number.isFinite(idAlvo) && idAlvo > 0) {
        const permissoesUsuario = await getUserPermissions(usuarioId)
        const podeLancarComoOutro = permissoesUsuario.includes('*') || permissoesUsuario.includes('usuarios')
        if (podeLancarComoOutro) criadoPorFinal = idAlvo
      }
    }

    await ensureImplantacaoBootstrap()

    let servicoIdNormalizado: number | null = null
    let servicoNomeResolvido: string | null = null
    if (tipoNormalizado === 'novo_servico' && servicoId) {
      const idServico = Number(servicoId)
      if (Number.isFinite(idServico) && idServico > 0) {
        const servicoRows = await prisma.$queryRaw<Array<{ id: number; nome: string }>>`
          SELECT id, nome FROM cadastro_servicos WHERE id = ${idServico} AND ativo = 1 LIMIT 1
        `
        if (!servicoRows.length) return reply.status(400).send({ error: 'Serviço selecionado é inválido ou está inativo.' })
        servicoIdNormalizado = Number(servicoRows[0].id)
        servicoNomeResolvido = servicoRows[0].nome
      }
    }
    if (tipoNormalizado === 'novo_servico' && !servicoIdNormalizado) {
      return reply.status(400).send({ error: 'Selecione um serviço cadastrado.' })
    }

    // Evita duplicata: se o cliente já tem um processo EM ANDAMENTO do mesmo serviço, não cria
    // outro. (Foi o que gerou processos repetidos por clique duplo / nova tentativa de "trocar" o
    // serviço.) Concluído e desistência não contam: a coluna `ativo` só diz que o processo não foi
    // desativado à mão, então um serviço entregue meses atrás continuava bloqueando para sempre a
    // contratação do mesmo serviço de novo.
    if (servicoIdNormalizado) {
      const jaExiste = await prisma.$queryRaw<Array<{ id: number; titulo: string | null }>>`
        SELECT id, titulo FROM implantacao_processos
        WHERE cliente_id = ${idCliente}
          AND servico_id = ${servicoIdNormalizado}
          AND COALESCE(ativo, 1) = 1
          AND status_atual NOT IN (${STATUS_CONCLUIDO}, ${STATUS_DESISTENCIA})
        LIMIT 1
      `
      if (jaExiste.length) {
        return reply.status(409).send({
          error: `Este cliente já possui um processo em andamento do serviço "${servicoNomeResolvido}". Use o processo existente (você pode alterar a etapa ou o serviço dele em Editar) em vez de criar outro.`,
        })
      }
    }

    const processoCriado = await prisma.$queryRaw<Array<{ id: number }>>`
      SELECT id FROM implantacao_processos WHERE cliente_id = ${idCliente} ORDER BY id DESC LIMIT 1
    `
    await prisma.$executeRaw`
      INSERT INTO implantacao_processos
        (cliente_id, tipo, titulo, servico_nome, servico_id, status_atual, observacao, processo_principal, criado_em, atualizado_em, criado_por, atualizado_por)
      VALUES
        (${idCliente}, ${tipoNormalizado}, ${tituloNormalizado}, ${servicoNomeResolvido}, ${servicoIdNormalizado}, ${statusNovo}, ${String(observacao ?? '').trim() || null}, 0, UTC_TIMESTAMP(), UTC_TIMESTAMP(), ${criadoPorFinal}, ${usuarioId})
    `
    const novoProcesso = await prisma.$queryRaw<Array<{ id: number }>>`
      SELECT id FROM implantacao_processos WHERE cliente_id = ${idCliente} ORDER BY id DESC LIMIT 1
    `
    const novoProcessoId = Number(novoProcesso[0]?.id || processoCriado[0]?.id || 0)
    if (novoProcessoId > 0 && responsavelId !== undefined) {
      const novoResponsavelId = responsavelId === null ? null : Number(responsavelId)
      await prisma.$executeRaw`
        INSERT INTO implantacao_responsavel_processo (processo_id, cliente_id, responsavel_id, atualizado_em, atualizado_por, observacao)
        VALUES (${novoProcessoId}, ${idCliente}, ${novoResponsavelId}, UTC_TIMESTAMP(), ${usuarioId}, ${String(observacao ?? '').trim() || null})
        ON DUPLICATE KEY UPDATE
          responsavel_id = VALUES(responsavel_id),
          atualizado_em = UTC_TIMESTAMP(),
          atualizado_por = VALUES(atualizado_por),
          observacao = VALUES(observacao)
      `
      if (novoResponsavelId !== null) {
        await registrarMovimentacao({
          clienteId: idCliente,
          processoId: novoProcessoId,
          tipo: 'responsavel',
          responsavelId: novoResponsavelId,
          observacao: String(observacao ?? '').trim() || null,
          usuarioId,
        })
      }
    }
    if (novoProcessoId > 0) {
      const idsChecklist = Array.from(new Set((checklistIds ?? []).map((v) => Number(v)).filter((v) => Number.isFinite(v) && v > 0)))
      for (const checklistId of idsChecklist) {
        await prisma.$executeRaw`
          INSERT INTO implantacao_checklist_cliente (cliente_id, processo_id, checklist_id, criado_em, criado_por)
          VALUES (${idCliente}, ${novoProcessoId}, ${checklistId}, UTC_TIMESTAMP(), ${usuarioId})
        `
        await registrarMovimentacao({
          clienteId: idCliente,
          processoId: novoProcessoId,
          tipo: 'checklist',
          checklistId,
          marcado: true,
          observacao: 'Checklist vinculado ao processo na criação',
          usuarioId,
        })
      }
    }

    await registrarMovimentacao({
      clienteId: idCliente,
      processoId: novoProcessoId,
      tipo: 'status',
      statusOrigem: null,
      statusDestino: statusNovo,
      observacao: String(observacao ?? '').trim() || null,
      usuarioId,
    })

    if (novoProcessoId > 0) {
      // Na criação, notifica criador E responsável (usuarioId: null = não pula ninguém),
      // cobrindo "quando lançar um novo processo ou ele for vinculado ao processo".
      const resumoCriacao = await getClienteEProcessoResumo(idCliente, novoProcessoId)
      await notificarProcesso({
        clienteId: idCliente,
        processoId: novoProcessoId,
        processoPrincipal: false,
        usuarioId: null,
        titulo: 'Novo processo de implantação criado',
        mensagem: `Novo processo "${tituloNormalizado}" criado para o cliente ${resumoCriacao.clienteNome}.`,
      })
    }

    invalidarPainelCache()
    return reply.status(201).send({ ok: true, processoId: novoProcessoId })
  })

  app.patch('/implantacao/:clienteId/processos/:processoId/desativar', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Desativa um processo de implantação (não exclui, apenas deixa de aparecer no pipeline)' } }, async (request, reply) => {
    const { clienteId, processoId } = request.params as { clienteId: string; processoId: string }
    const id = Number(clienteId)
    const idProcesso = Number(processoId)
    const usuarioId = Number((request.user as any)?.id || 0) || null
    if (!Number.isFinite(id) || id <= 0 || !Number.isFinite(idProcesso) || idProcesso <= 0) {
      return reply.status(400).send({ error: 'Parâmetros inválidos.' })
    }

    await ensureImplantacaoBootstrap()
    const rows = await prisma.$queryRaw<Array<{ id: number; processoPrincipal: number | boolean }>>`
      SELECT id, processo_principal AS processoPrincipal FROM implantacao_processos WHERE id = ${idProcesso} AND cliente_id = ${id} AND COALESCE(ativo, 1) = 1 LIMIT 1
    `
    if (!rows.length) return reply.status(404).send({ error: 'Processo não encontrado ou já está inativo.' })
    const eraProcessoPrincipal = Number(rows[0].processoPrincipal) === 1

    await prisma.$executeRaw`
      UPDATE implantacao_processos
      SET ativo = 0, atualizado_em = UTC_TIMESTAMP(), atualizado_por = ${usuarioId}
      WHERE id = ${idProcesso}
    `

    await registrarMovimentacao({
      clienteId: id,
      processoId: idProcesso,
      tipo: 'observacao',
      observacao: 'Processo desativado',
      usuarioId,
    })

    const resumoDesativar = await getClienteEProcessoResumo(id, idProcesso)
    await notificarProcesso({
      clienteId: id,
      processoId: idProcesso,
      processoPrincipal: eraProcessoPrincipal,
      usuarioId,
      titulo: 'Processo desativado',
      mensagem: `O processo "${resumoDesativar.processoTitulo}" do cliente ${resumoDesativar.clienteNome} foi desativado e não aparece mais no pipeline.`,
    })

    invalidarPainelCache()
    return { ok: true }
  })

  app.get('/resumo/etapas', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Resumo legado por etapa' } }, async () => {
    const painel = await getEtapasConfiguradas()
    const clientes = await carregarClientesImplantacaoCache()
    const contagem = new Map<number, number>()
    painel.forEach((e) => contagem.set(e.status, 0))
    clientes.forEach((c) => contagem.set(c.statusInstal, (contagem.get(c.statusInstal) || 0) + 1))
    return painel.map((etapa) => ({
      etapa: etapa.status,
      etapaDescricao: etapa.nome,
      count: contagem.get(etapa.status) || 0,
    }))
  })

  app.get('/:id', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Consultar item legado de pipeline por id' } }, async (request, reply) => {
    const { id } = request.params as { id: string }
    const item = await prisma.pipelineItem.findUnique({
      where: { id: Number(id) },
      include: { cliente: { select: { id: true, nome: true } } },
    })
    if (!item) return reply.status(404).send({ error: 'Item de pipeline não encontrado.' })
    return {
      id: item.id,
      clienteId: item.clienteId,
      clienteNome: item.cliente?.nome ?? '',
      etapa: Number(item.etapa ?? 1),
      observacoes: item.observacoes ?? '',
    }
  })

  app.post('/', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Criar item legado de pipeline' } }, async (request, reply) => {
    const body = request.body as Record<string, unknown>
    const item = await prisma.pipelineItem.create({
      data: body as never,
      include: { cliente: { select: { id: true, nome: true } } },
    })
    return reply.status(201).send({
      id: item.id,
      clienteId: item.clienteId,
      clienteNome: item.cliente?.nome ?? '',
      etapa: Number(item.etapa ?? 1),
      observacoes: item.observacoes ?? '',
    })
  })

  app.put('/:id', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Atualizar item legado de pipeline' } }, async (request) => {
    const { id } = request.params as { id: string }
    const body = request.body as Record<string, unknown>
    const item = await prisma.pipelineItem.update({
      where: { id: Number(id) },
      data: body as never,
      include: { cliente: { select: { id: true, nome: true } } },
    })
    return {
      id: item.id,
      clienteId: item.clienteId,
      clienteNome: item.cliente?.nome ?? '',
      etapa: Number(item.etapa ?? 1),
      observacoes: item.observacoes ?? '',
    }
  })

  app.delete('/:id', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Excluir item legado de pipeline' } }, async (request, reply) => {
    const { id } = request.params as { id: string }
    await prisma.pipelineItem.delete({ where: { id: Number(id) } })
    invalidarPainelCache()
    return reply.status(204).send()
  })

  app.patch('/:id/etapa', { preHandler: authMiddleware, schema: { tags: ['Pipeline'], summary: 'Atualizar etapa do item (compatibilidade)' } }, async (request, reply) => {
    const { id } = request.params as { id: string }
    const { etapa, observacoes } = request.body as { etapa: number; observacoes?: string }
    const itemId = Number(id)
    const stage = Number(etapa)
    if (!Number.isFinite(itemId) || !Number.isFinite(stage)) return reply.status(400).send({ error: 'Parâmetros inválidos.' })

    const item = await prisma.pipelineItem.findUnique({ where: { id: itemId } })
    if (!item?.clienteId) return reply.status(404).send({ error: 'Item de implantação não encontrado.' })
    const usuarioId = Number((request.user as any)?.id || 0) || null

    const statusRows = await prisma.$queryRaw<{ status: number | null }[]>`SELECT COALESCE(STATUS_INSTAL, 0) AS status FROM cliente WHERE cod_cli = ${item.clienteId} LIMIT 1`
    const statusOrigem = normalizeStatus(Number(statusRows[0]?.status ?? 0))
    await prisma.$executeRaw`UPDATE cliente SET STATUS_INSTAL = ${stage} WHERE cod_cli = ${item.clienteId}`
    await prisma.pipelineItem.update({
      where: { id: itemId },
      data: { etapa: stage, ...(observacoes !== undefined ? { observacoes } : {}) },
    })

    await registrarMovimentacao({
      clienteId: item.clienteId,
      tipo: 'status',
      statusOrigem,
      statusDestino: stage,
      observacao: observacoes ?? null,
      usuarioId,
    })
    invalidarPainelCache()
    return { ok: true }
  })
}
