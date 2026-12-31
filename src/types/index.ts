// ============================================================
// USUÁRIO / AUTH
// ============================================================
export interface Usuario {
  id: number
  nome: string
  nomeUsu?: string
  email: string
  cargo: string
  departamento: Departamento
  avatar?: string
  idTelegram?: string
  ativo: boolean
  permissoes: string[]
}

// ============================================================
// ENUMS / TIPOS BASE
// ============================================================
export type Departamento =
  | 'Suporte'
  | 'Fiscal'
  | 'Financeiro'
  | 'Comercial'
  | 'Certificado'
  | 'CS'
  | 'Instalação'
  | 'Treinamento'
  | 'Técnico'

export type TipoContato = 'WhatsApp' | 'Telefone' | 'E-mail' | 'Presencial' | 'Outras Mídias'

export type StatusAtendimento =
  | 0  // Atrasado
  | 1  // Na fila
  | 2  // Em Atendimento
  | 3  // Aguardando Cliente
  | 4  // Aguardando Dev
  | 5  // Em Análise Dev
  | 6  // Aguardando Procedimento
  | 7  // Concluído
  | 8  // Cancelado
  | 9  // Aguardando Testes
  | 10 // Em Testes
  | 11 // Testado OK
  | 12 // Aprovado Dev
  | 13 // Em Desenvolvimento
  | 14 // Arquivados
  | 16 // Corrigido pelo Desenvolvimento
  | 17 // Testado com Erro

/** Card do Mapa de Solicitações — atendimento visto pela ótica do setor de desenvolvimento. */
export type TipoProjeto = 'WEB' | 'DESKTOP' | 'MOBILE'

/** Projeto ao qual uma solicitação pode pertencer — cadastro em Configurações → Projetos. */
export type SistemaVersaoProjeto = 'RETAGUARDA' | 'PDV' | 'CONNECTION'

export interface SolicitacaoPendenteAtualizacao extends Solicitacao {
  sistema: SistemaVersaoProjeto
  sistemaLabel: string
  versaoInstalada: string
  versaoEntrega: string
  dataEntrega: string | null
  clienteCnpj: string | null
  /** Pasta de onde veio a versão comparada (a de versão mais nova do cliente). */
  pastaCliente: string | null
}

export interface DashboardDevLinha {
  desenvolvedorId: number | null
  desenvolvedorNome: string
  lancadas: number
  finalizadas: number
  atrasadas30: number
  emTeste: number
  testadoComErro: number
  diasMedioConclusao: number | null
  taxaConclusao: number
}

export interface DashboardDev {
  periodo: { dataInicio: string; dataFim: string }
  totais: {
    lancadas: number
    finalizadas: number
    atrasadas30: number
    emTeste: number
    testadoComErro: number
    taxaConclusao: number
  }
  desenvolvedores: DashboardDevLinha[]
  porStatusPeriodo: Array<{ status: number; total: number }>
  porStatusGeral: Array<{ status: number; total: number }>
  porProjeto: Array<{ projeto: string; total: number }>
}

export interface Projeto {
  id: number
  nome: string
  cor: string | null
  tipo: TipoProjeto
  /** Qual versão instalada no cliente esse projeto acompanha; null = não acompanha. */
  sistemaVersao: SistemaVersaoProjeto | null
  ativo: boolean
  criadoEm: string | null
  atualizadoEm: string | null
}

export interface Solicitacao {
  id: number
  // Data em que a solicitação entrou numa nota de atualização (null = ainda não saiu em nota).
  notaGeradaEm?: string | null
  // Só vêm preenchidos na aba Arquivadas.
  motivoArquivamento?: string | null
  arquivadoEm?: string | null
  arquivadoPor?: string | null
  clienteId: number | null
  clienteNome: string
  clienteCurva: string | null
  clienteTelefone: string | null
  projetoId: number | null
  projetoNome: string | null
  projetoCor: string | null
  tecnicoId: number | null
  tecnicoNome: string | null
  desenvolvedorId: number | null
  desenvolvedorNome: string | null
  status: StatusAtendimento
  observacoes: string | null
  solucao: string | null
  prioritario: string | null
  somenteOrientacao: string | null
  dataAbertura: string | null
  dataAtendimento: string | null
  dataFechamento: string | null
  dataUltAlteracao: string | null
  /** Dias desde o início do atendimento — base do destaque de atraso. */
  diasParado: number
  /** Mais de 3 dias parado nos status 1, 4 ou 6 (mesma regra do Delphi). */
  atrasado: boolean
  /** Quantos arquivos estão anexados à solicitação. */
  anexos?: number
  /** 'S' quando foi lançada como bug do sistema (entra como prioridade A). */
  bugSistema?: string | null
  /** Preenchidos quando a solicitação foi cancelada (achada pela busca do nº do protocolo). */
  motivoCancelamento?: string | null
  dataCancelamento?: string | null
  canceladoPorNome?: string | null
}

export type StatusPipeline =
  | 1  // Aguardando Instalação
  | 2  // Em Instalação
  | 3  // Agendar Treinamento
  | 4  // Reagendar Treinamento
  | 5  // Treinamento Concluído
  | 6  // Retorno CS
  | 7  // Concluído
  | 8  // Teste Demo
  | 9  // Pós-venda
  | 10 // Desistência
  | 11 // Aguardando Cliente p/ Instalação
  | 12 // Aguardando Migração
  | 13 // Primeiro Treinamento
  | 14 // Segundo Treinamento
  | 15 // Em Migração
  | 16 // Em Conferência de Migração

export type CurvaABC = 'A' | 'B' | 'C'
export type StatusCliente = 'Ativo' | 'Bloqueado' | 'Cancelado' | 'Inativo'
export type Segmento = 'Varejo' | 'Atacado' | 'Serviços' | 'Indústria' | 'Farmácia' | 'Posto'
export type Regime = 'Simples Nacional' | 'Lucro Presumido' | 'Lucro Real' | 'MEI'
export type Prioridade = 'Baixa' | 'Normal' | 'Alta' | 'Urgente'

// ============================================================
// CLIENTE
// ============================================================
export interface Cliente {
  id: number
  nome: string | null
  nomeRazao?: string | null
  cnpj?: string | null
  cidade?: string | null
  uf?: string | null
  endereco?: string | null
  telefoneResidencial?: string | null
  cep?: string | null
  classificacaoNome?: string | null
  telefone?: string | null
  email?: string | null
  ativo?: string | null          // 'S'/'N'
  bloqueado?: string | null      // 'S'/'N'
  curvaABC?: string | null
  mensalidade?: number | null
  dataContrato?: string | null
  responsavel?: string | null
  idSegmento?: number | null
  idRegime?: number | null
  idPlano?: number | null
  contadorId?: number | null
  observacoes?: string | null
  obsVenda?: string | null
  usarVersaoBeta?: boolean | null
  ultimoFTP?: string | null
  ultimoBackup?: string | null
  certificadoVencimento?: string | null
  versaoSistema?: string | null
  conexoes?: number | null
  caixas?: number | null
  legado?: ClienteLegado | null
  // Legacy optional fields for compatibility
  status?: string
  segmento?: string
  planoNome?: string
  codigo?: string
}

// ============================================================
// DASHBOARD DE MENSALIDADES
// ============================================================
export type DashboardMensalidadesClasseAbc = 'A' | 'B' | 'C'

export interface DashboardMensalidadesFiltros {
  status?: string
  faixaMensalidade?: string
  classeAbc?: DashboardMensalidadesClasseAbc | ''
  plano?: string
  cidade?: string
  uf?: string
  segmento?: string
  tipoContrato?: string
  vendedor?: string
  dataEntradaInicial?: string
  dataEntradaFinal?: string
}

export interface DashboardMensalidadesResumo {
  totalClientesAtivos: number
  totalClientesPagantes: number
  totalMensalidadeZerada: number
  mrr: number
  arr: number
  ticketMedio: number
  mediana: number
  menorMensalidade: number
  maiorMensalidade: number
  clientesAbaixoTicketMedio: number
  clientesAcimaTicketMedio: number
  percentualAbaixoTicketMedio: number
  percentualAcimaTicketMedio: number
}

export interface DashboardMensalidadesFaixa {
  faixa: string
  valorInicial: number
  valorFinal: number | null
  quantidadeClientes: number
  percentualClientes: number
  receitaTotal: number
  percentualReceita: number
  ticketMedioFaixa: number
  menorValor: number
  maiorValor: number
}

export interface DashboardMensalidadesCliente {
  id: number
  nome: string
  mensalidade: number
  plano: string | null
  cidade: string | null
  uf: string | null
  segmento: string | null
  status: string
  classeAbc: DashboardMensalidadesClasseAbc
  faixaMensalidade: string
  percentualReceita: number
  percentualAcumulado: number
}

export interface DashboardMensalidadesResumoClasse {
  classe: DashboardMensalidadesClasseAbc
  quantidadeClientes: number
  percentualClientes: number
  receitaTotal: number
  percentualReceita: number
  ticketMedio: number
}

export interface DashboardMensalidadesAbc {
  resumoPorClasse: DashboardMensalidadesResumoClasse[]
  clientesClassificados: DashboardMensalidadesCliente[]
  curvaReceitaAcumulada: Array<{ posicao: number; cliente: string; receitaAcumulada: number; percentualAcumulado: number }>
}

export interface DashboardMensalidadesConcentracao {
  clientesPara50Receita: number
  clientesPara70Receita: number
  clientesPara80Receita: number
  clientesPara90Receita: number
  participacaoTop10: number
  participacaoTop20: number
  participacaoTop50: number
  participacaoTop100: number
  curvaAcumulada: Array<{ posicao: number; percentualClientes: number; percentualReceita: number }>
}

export interface DashboardMensalidadesEstatisticas {
  media: number
  mediana: number
  moda: number | null
  desvioPadrao: number
  percentil25: number
  percentil50: number
  percentil75: number
  percentil90: number
  percentil95: number
  minimo: number
  maximo: number
  leitura: string
}

export interface DashboardMensalidadesRanking {
  total: number
  page: number
  limit: number
  pages: number
  data: DashboardMensalidadesCliente[]
}

export interface DashboardMensalidadesAgrupamento {
  grupo: string
  quantidadeClientes: number
  receitaMensalTotal: number
  ticketMedio: number
  percentualCarteira: number
  percentualReceitaTotal: number
}

export interface DashboardMensalidadesOpcoesFiltros {
  status: string[]
  faixas: string[]
  classesAbc: DashboardMensalidadesClasseAbc[]
  planos: string[]
  cidades: string[]
  ufs: string[]
  segmentos: string[]
  tiposContrato: string[]
  vendedores: string[]
}

export interface ClienteLegadoContato {
  descricao: string
  numero: string
  setor?: string | null
}

export interface ClienteLegadoVendaCampo {
  label: string
  value: string
}

export interface ClienteNuvemInfo {
  idGrupo?: number | null
  descricaoNuvemCliente?: string | null
  descPlanoNuvem?: string | null
  portaPrincipal?: string | null
  portaArquivos?: string | null
  portaAplicativos?: string | null
  idServerNuvem?: number | null
  nomeServidor?: string | null
  descricaoNuvem?: string | null
  numeroServidor?: string | null
  portaApiServidor?: string | null
  online?: boolean | null
  cpuPercent?: number | null
  ramPercent?: number | null
  conexoesTotal?: number | null
  conexoesAberto?: number | null
  conexoesTravado?: number | null
  conexoesFechado?: number | null
  ultimaVerificacao?: string | null
  /** false quando o vínculo está marcado como inativo no cadastro de nuvens. */
  ativa?: boolean
}

export interface ClienteLegadoAgenda {
  id: number
  origem?: 'agenda' | 'agendamento_programado'
  tipo?: string | null
  status?: number | null
  data?: string | null
  dataFim?: string | null
  horarioIni?: string | null
  horarioFim?: string | null
  observacoes?: string | null
  tecnicoNome?: string | null
}

export interface ClienteHistoricoDesenvolvimento {
  id: number
  clienteId?: number | null
  clienteNome: string
  solicitacao: string
  dataSolicitacao?: string | null
  dataReferencia?: string | null
  tecnicoNome?: string | null
  desenvolvedorNome?: string | null
}

export interface ClienteLegado {
  observacaoPlataforma?: string | null
  contatos?: ClienteLegadoContato[]
  vendaCampos?: ClienteLegadoVendaCampo[]
  agendaObservacoes?: ClienteLegadoAgenda[]
}

export interface ClienteAnexo {
  id: number
  tabela: 'agenda' | 'agendamento_programado' | 'cliente_prontuario'
  registroId: number
  originalName: string
  mimeType: string
  sizeBytes: number
  createdAt: string
}

// ============================================================
// ATENDIMENTO
// ============================================================
export interface Atendimento {
  id: number
  clienteId: number | null
  clienteNome: string
  tecnicoId: number | null
  tecnicoNome: string
  departamento: number | null    // int FK, not string
  tipoContato: number | null     // int
  status: number | null          // int
  prioridade: string | null      // char(1): 'A'=Alta, 'B'=Baixa, ''=Normal
  bugSistema: string | null      // char(1) 'S'/''
  foraHorario: string | null     // char(1)
  observacoes: string | null
  solucao?: string | null
  dataAbertura: string | null    // DateTime
  dataFechamento?: string | null
  nota?: number | null
  procedimentos?: string | null
  departamentoLabel?: string | null
  tempoAtendimento?: number | null
  protocolo?: string | null
}

export interface ClienteResumoAtendimentos {
  totalChamados: number
  tempoMedioMinutos: number | null
  mediaChamadosPorDia: number | null
}

// ============================================================
// AGENDA
// ============================================================
export type TipoAgenda = 'Instalação' | 'Treinamento' | 'Visita' | 'Retorno'
export type StatusAgenda = 'Aguardando' | 'Finalizado' | 'Não Finalizado'

export interface AgendaItem {
  id: number
  clienteId: number | null
  clienteNome: string
  tecnicoId: number | null
  tecnicoNome: string
  tipo: string | null
  procedimentoId?: number | null
  procedimentoNome?: string | null
  duracao?: number | null
  status: number | null          // int: 1=Aguardando, 2=Realizado, etc.
  data: string | null            // date string
  dataFim?: string | null        // date string
  horarioIni: string | null      // time (may come as DateTime)
  horarioFim?: string | null
  observacoes?: string | null
  nota?: string | null
  notaUsuarioId?: number | null
  notaUsuarioNome?: string | null
  notaAtualizadaEm?: string | null
  /** Quando o agendamento foi lançado para mais de um técnico, as cópias irmãs. */
  equipe?: Array<{ agendaId: number; tecnicoId: number | null; nome: string | null }> | null
  temAnexos?: boolean
  origem?: string
  // Legacy field for compatibility
  horario?: string
}

export interface ConfiguracaoNotificacaoAgendamento {
  ativoPlataforma: boolean
  ativoTelegram: boolean
  horarioResumoDia: string
  antecedenciaMin: number
}

export interface NotificacaoPlataforma {
  id: number
  titulo: string
  mensagem: string
  tipo: 'agenda_dia' | 'agenda_lembrete' | 'agenda_inicio' | 'implantacao_processo' | 'solicitacao_atualizacao'
  lida: boolean
  criadoEm: string
  agendaOrigem?: 'agenda' | 'programado' | null
  agendaId?: number | null
  agendamentoData?: string | null
  agendamentoHora?: string | null
}

export interface StatusProcessamentoNotificacaoAgendamento {
  executando: boolean
  ultimaExecucaoEm: string | null
  ultimoSucessoEm: string | null
  ultimaFalhaEm: string | null
  ultimaMensagemErro: string | null
  ultimoResumo: {
    agendamentosHoje: number
    agendamentosJanela: number
    resumosGerados: number
    lembretesGerados: number
    telegramEnviados: number
    plataformaGeradas: number
  }
}

// ============================================================
// PLANO / ASSINATURA
// ============================================================
export interface Plano {
  id: number
  nome: string
  descricao: string
  preco: number
  periodicidade: 'Mensal' | 'Trimestral' | 'Anual'
  funcionalidades: string[]
  destaque?: boolean
}

export interface PlanoCatalogo {
  id: number
  descricao: string
  ativo: boolean
  valor: string | number
  valorAntigo?: string | number | null
  detalhes?: string | null
  sistemaId?: number | null
  sistemaNome?: string | null
  tipo?: number | null
  percComissao?: string | number | null
  temImagem?: boolean
}

export interface ItemPendenteTecnico {
  id: number
  status: number
  clienteId: number | null
  clienteNome: string | null
  desenvolvedorNome: string | null
  abertaEm: string | null
  diasEmAberto: number
  prioritaria: boolean
  resumo: string | null
}

export interface TecnicoPendencias {
  tecnicoId: number | null
  nome: string
  total: number
  porStatus: Record<number, number>
  maisAntigaDias: number
  prioritarias: number
  itens: ItemPendenteTecnico[]
}

export interface PendentesPorTecnico {
  total: number
  semTecnico: number
  tecnicos: TecnicoPendencias[]
}

export interface TerminalSmartPos {
  id: number
  adquirente: string
  modelo: string
  fabricante: string | null
  observacao: string | null
  fonte: string | null
  /** Aparelho que integra direto com o Command, sem passar pelo Smart TEF. */
  integracaoPropria: boolean
  integracaoNome: string | null
  temImagem: boolean
  ativo: boolean
  ordem: number
  atualizadoEm: string
}

export interface GrupoSmartPos {
  adquirente: string
  terminais: TerminalSmartPos[]
}

export interface SistemaPlanos {
  id: number
  nome: string
  categoria: string | null
  planos: number
}

export type FormaPagamento = 'Boleto' | 'PIX' | 'Cartão de Crédito' | 'Cartão de Débito'

export interface Assinatura {
  id: number
  clienteId: number
  clienteNome: string
  planoId: number
  planoNome: string
  formaPagamento: FormaPagamento
  valor: number
  vencimento: number
  dataInicio: string
  status: 'Ativa' | 'Suspensa' | 'Cancelada'
}

// ============================================================
// IMPLANTAÇÃO / PIPELINE
// ============================================================
export interface PipelineItem {
  id: number
  clienteId: number
  clienteNome: string
  etapa: StatusPipeline
  responsavelId: number
  responsavelNome: string
  dataEntrada: string
  observacoes?: string
}

export interface ImplantacaoEtapa {
  status: number
  ordem?: number
  nome: string
  descricao: string
  cor: string
  slaDias?: number
  quantidade?: number
}

export interface ImplantacaoCliente {
  processoId?: number
  processoTipo?: 'novo_cliente' | 'novo_servico'
  processoTitulo?: string | null
  processoPrincipal?: boolean
  processoCriadoEm?: string | null
  processoAtualizadoEm?: string | null
  servicoNome?: string | null
  servicoId?: number | null
  clienteId: number
  clienteNome: string
  nomeFantasia?: string | null
  cnpj?: string | null
  cidade?: string | null
  uf?: string | null
  celular?: string | null
  telefone?: string | null
  email?: string | null
  statusInstal: number
  statusPrimeiroPgto?: string | null
  dataPrimeiroPgto?: string | null
  dataUltimaVenda?: string | null
  diasUltimaVenda?: number | null
  dataCadastro?: string | null
  dataInicioStatusAtual?: string | null
  observacoes?: string | null
  responsavelId?: number | null
  responsavelNome?: string | null
  responsavelAtualizadoEm?: string | null
  criadoPor?: number | null
  criadorNome?: string | null
  totalItensChecklist?: number
  itensChecklistMarcados?: number
  progressoChecklist?: number
  slaDiasEtapa?: number
  diasNaEtapa?: number
  dataLimite?: string | null
  diasAteLimite?: number | null
  emAtraso?: boolean
}

export interface DesempenhoEquipe {
  periodo: { meses: number; inicio: string }
  totalAtendimentos: number
  rankingTecnicos: Array<{ tecnicoId: number | null; tecnicoNome: string; total: number }>
  porSetor: Array<{ departamento: number | null; nome: string; total: number }>
  evolucaoMensal: Array<{ mes: string; label: string; total: number }>
  notasTreinamento: Array<{ tecnicoId: number; tecnicoNome: string; media: number; avaliacoes: number }>
}

// ============================================================
// MAQUININHAS DE CARTÃO
// ============================================================
export type TipoMaquininha = 'TEF' | 'SMARTPOS'
export type StatusMaquininha = 'NAO_INTEGRADO' | 'EM_IMPLANTACAO' | 'INTEGRADO'

export interface Operadora {
  id: number
  nome: string
}

export interface ClienteSemMaquininha {
  id: number
  nome: string
  nomeFantasia: string | null
  razaoSocial: string | null
  cnpj: string | null
  cidade: string | null
  uf: string | null
}

export interface ClientesSemMaquininhaResposta {
  clientes: ClienteSemMaquininha[]
  paginacao: { page: number; pageSize: number; total: number; hasMore: boolean }
}

export type TipoRecorrenciaLembrete = 'DIARIO' | 'A_CADA_N_DIAS' | 'DIA_MES' | 'DIA_SEMANA'

export interface LembreteFixoRegra {
  id: number
  usuarioId: number
  usuarioNome: string
  titulo: string
  mensagem: string
  tipoRecorrencia: TipoRecorrenciaLembrete
  intervaloDias: number | null
  diaMes: number | null
  diaSemana: number | null
  hora: string | null
  somenteUsuarioVisualizar: string
  ativo: boolean
  descricaoRecorrencia: string
  criadoEm: string
}

export interface LembreteFixoLegado {
  usuarioId: number
  usuarioNome: string
  titulo: string
  mensagem: string
  ids: number[]
  totalDias: number
}

export interface LembretesFixosResposta {
  regras: LembreteFixoRegra[]
  legado: LembreteFixoLegado[]
}

export interface ClienteMaquininha {
  id: number
  clienteId: number
  operadoraId: number
  operadoraNome: string
  tipo: TipoMaquininha
  quantidade: number
  statusIntegracao: StatusMaquininha
  observacao: string | null
}

export interface MaquininhasRelatorio {
  resumoCobertura: { totalAtivos: number; comCadastro: number; semCadastro: number }
  totais: { clientes: number; registros: number; maquininhas: number; integradas: number }
  porOperadora: Array<{ operadora: string; registros: number; maquininhas: number; integradas: number }>
  porTipo: Array<{ tipo: string; registros: number; maquininhas: number }>
  porStatus: Array<{ status: string; registros: number; maquininhas: number }>
  detalhado: Array<{
    id: number
    clienteId: number
    clienteNome: string
    cnpj: string | null
    operadoraNome: string
    tipo: TipoMaquininha
    quantidade: number
    statusIntegracao: StatusMaquininha
    observacao: string | null
  }>
}

export interface ImplantacaoConcluidosResposta {
  etapas: ImplantacaoEtapa[]
  resumo: {
    total: number
    concluidos: number
    desistencias: number
  }
  processos: ImplantacaoCliente[]
  paginacao: {
    page: number
    pageSize: number
    total: number
    hasMore: boolean
  }
}

export interface ImplantacaoPainel {
  etapas: ImplantacaoEtapa[]
  kpis: {
    totalClientes: number
    emProcesso: number
    concluidos: number
    desistencias: number
    aguardandoInicio: number
    atrasados?: number
  }
  clientes: ImplantacaoCliente[]
  clientesDisponiveis?: Array<{
    clienteId: number
    clienteNome: string
    nomeFantasia?: string | null
    cnpj?: string | null
  }>
  paginacao?: {
    page: number
    pageSize: number
    total: number
    hasMore: boolean
  }
}

export interface ImplantacaoChecklistDetalhe {
  cliente: ImplantacaoCliente
  etapaAtual: ImplantacaoEtapa
  etapas: ImplantacaoEtapa[]
  resumo: {
    totalItens: number
    itensMarcados: number
    progresso: number
  }
  checklists: Array<{
    id: number
    nome: string
    descricao?: string
    itens: Array<{
      index: number
      texto: string
      marcado: boolean
      observacao?: string
    }>
  }>
  responsaveis?: Array<{ id: number; nome: string }>
  timeline?: Array<{
    id: number
    tipo: string
    statusOrigem?: number | null
    statusDestino?: number | null
    checklistId?: number | null
    itemIndice?: number | null
    marcado?: boolean | null
    responsavelId?: number | null
    responsavelNome?: string | null
    observacao?: string | null
    usuarioId?: number | null
    usuarioNome?: string | null
    dataHora: string
  }>
}

export interface ImplantacaoChecklistOpcao {
  id: number
  nome: string
  descricao?: string
  ordem: number
  itensQuantidade: number
}

export interface ImplantacaoConfiguracaoCliente {
  cliente: ImplantacaoCliente
  etapas: ImplantacaoEtapa[]
  responsaveis: Array<{ id: number; nome: string }>
  checklists: ImplantacaoChecklistOpcao[]
  checklistIdsSelecionados: number[]
  servicos?: Array<{ id: number; nome: string }>
  servicoIdAtual?: number | null
}

// ============================================================
// CRM / NEGÓCIOS
// ============================================================
export type StatusNegocio = 'Prospecção' | 'Qualificação' | 'Proposta' | 'Negociação' | 'Fechado Ganho' | 'Fechado Perdido'

export interface Negocio {
  id: number
  nome: string
  empresa: string
  responsavelId: number
  responsavelNome: string
  valor: number
  status: StatusNegocio
  dataCriacao: string
  dataFechamento?: string
  telefone?: string
  email?: string
  observacoes?: string
}

export interface Lead {
  id: number
  nome: string
  empresa: string
  telefone: string
  email?: string
  cidade: string
  uf: string
  segmento: Segmento
  origem: string
  responsavelId: number
  responsavelNome: string
  dataCadastro: string
  contador?: string | null
  observacoes?: string
}

// ============================================================
// FINANCEIRO
// ============================================================
export interface AnaliseFinanceira {
  clienteId: number
  clienteNome: string
  mensalidade: number
  custoSuporte: number
  custoDev: number
  custoFixo: number
  margemValor: number
  margemPercent: number
}

export interface AnaliseFaturamento {
  periodo: { mesInicio: number; anoInicio: number; mesFim: number; anoFim: number; meses: number }
  geral: {
    faturamentoTotal: number
    clientesComFaturamento: number
    faturamentoMedioMensalPorCliente: number
    faturamentoMedioPorClienteNoPeriodo: number
    evolucaoMensal: Array<{ mes: string; total: number }>
  }
  porFormaPagamento: Array<{ forma: string; total: number; clientes: number; faturamentoMedioPorCliente: number; quantidade: number }>
  porMaquininha: Array<{ operadora: string; total: number; clientes: number; faturamentoMedioPorCliente: number }>
}

export type TipoMovimentoBancoHoras =
  | 'Hora Extra'
  | 'Horas por Km'
  | 'Falta c/ Atestado'
  | 'Falta s/ Atestado'
  | 'Home Office'
  | 'Desconto de Horas Padrão'

export interface LancamentoBancoHoras {
  id: number
  funcionarioId: number
  funcionario: string
  tipo: TipoMovimentoBancoHoras
  tipoMov: 'C' | 'D'
  tipoFalta: number | null
  horas: number
  afetaSaldo: boolean
  dataInicio: string | null
  dataFim: string | null
  dataLancamento: string | null
  observacao: string | null
  lancadoPor: string | null
  saldoAcumulado: number
  qtdAnexos: number
}

export interface Comissao {
  id: number
  vendedorId: number
  vendedorNome: string
  clienteId: number
  clienteNome: string
  tipo: 'Venda' | 'Renovação' | 'Upsell'
  valor: number
  percentual: number
  dataVenda: string
  dataPagamento?: string
  status: 'Pendente' | 'Aprovada' | 'Paga'
}

// ============================================================
// DESENVOLVIMENTO
// ============================================================
export type PrioridadeTarefa = 'A' | 'B' | 'C' | 'D'
export type StatusTarefa = 'Pendente' | 'Em Desenvolvimento' | 'Em Teste' | 'Concluída' | 'Cancelada'

export interface Tarefa {
  id: number
  descricao: string
  clienteId?: number
  clienteNome?: string
  prioridade: PrioridadeTarefa
  status: StatusTarefa
  percentualConclusao: number
  software: string
  segmento?: Segmento
  desenvolvedores: string[]
  dataCriacao: string
  dataPrevisao?: string
  isBug: boolean
}

// ============================================================
// VÍDEOS
// ============================================================
export interface Video {
  id: number
  titulo: string
  categoria: string
  segmento?: Segmento
  colaborador: string
  dataCadastro: string
  url: string
  descricao?: string
  visualizacoes: number
}

// ============================================================
// METAS / NPS
// ============================================================
export interface Meta {
  id: number
  descricao: string
  responsavel: string
  departamento: Departamento
  metaValor: number
  realizado: number
  unidade: string
  periodo: string
  status: 'Em andamento' | 'Concluída' | 'Atrasada'
}

export interface TipoMetaCadastro {
  id: number
  nome: string
  descricao: string
  ativo: boolean
  ordem: number
  criadoEm?: string | null
  atualizadoEm?: string | null
}

export interface MetaCadastroVisualizacao {
  usuarioId: number
  usuarioNome: string
}

export interface MetaCadastroItem {
  id: number
  nome: string
  descricao: string
  tipoMetaId: number | null
  tipoMetaNome: string | null
  setorResponsavel: Departamento
  valorMeta: number
  competencia: string
  /** Período da meta. A competência em texto fica só para o que foi cadastrado antes. */
  dataInicio?: string
  dataFim?: string
  ativo: boolean
  usuariosVisualizacao: MetaCadastroVisualizacao[]
  criadoEm?: string | null
  atualizadoEm?: string | null
}

export interface CertificadoDigitalItem {
  id: number
  /** sincronizado = veio do sistema do cliente; lancamento = lançado na tela de comissões */
  origem?: 'sincronizado' | 'lancamento'
  /** Lançamento sem validade gravada: estimada em data da indicação + 365 dias. */
  validadeEstimada?: boolean
  razaoEmpresa: string
  nomeFantasia: string
  cidade: string
  telefone: string
  celular: string
  email: string
  cnpj: string
  tipo: string
  validade: string | null
  ultimaSincronizacao: string | null
  tipoCliente: string
  contadorNome: string
  contadorTelefone: string
  contadorEmail: string
  diasParaVencimento: number | null
  situacao: string
}

export interface CertificadoDigitalGraficoItem {
  referencia: string
  mesLabel: string
  total: number
}

export interface AvaliacaoNPS {
  id: number
  clienteId: number
  clienteNome: string
  nota: number
  comentario?: string
  departamento: Departamento
  data: string
  categoria: 'Promotor' | 'Neutro' | 'Detrator'
}

// ============================================================
// MONITOR ATENDIMENTOS
// ============================================================
export interface MonitorAtendimento {
  id: number
  clienteNome: string
  numero: string
  atendente: string
  departamento: Departamento
  status: 'Aguardando' | 'Em Atendimento' | 'Resolvido'
  inicioAtendimento: string
  tempoEspera: number
  mensagens: number
}

// ============================================================
// CAMPANHAS
// ============================================================
export interface Campanha {
  id: number
  ativa: boolean
  titulo: string
  descricao: string
  dataInicial: string | null
  dataFinal: string | null
  nomeArquivo: string
  /** 0 sem ação · 1 clique no botão · 2 vídeo (clique no botão) */
  tipoAcao: number
  acao: string
  textoBotaoAcao: string
  totalClientes: number
}

export type CampanhaPayload = Omit<Campanha, 'id' | 'totalClientes'>

/** Lançamento de certificado digital com a comissão do contador que indicou. */
export interface IndicacaoCertificado {
  id: number
  dataIndicacao: string | null
  dataLancamento: string | null
  tipo: number | null
  valor: number
  comissao: number
  percentual: number
  tipoCliente: string | null
  validadeCertificado: string | null
  contadorId: number | null
  escritorio: string | null
  contador: string | null
  chavePix: string | null
  clienteId: number | null
  cliente: string
  clienteFantasia: string | null
  usuarioId: number | null
  usuario: string
  certificadoraId: number | null
  certificadora: string | null
}

export interface ListaIndicacoesCertificado {
  inicio: string
  fim: string
  total: number
  valorOperacao: number
  valorComissao: number
  itens: IndicacaoCertificado[]
}

export interface ContadorComissaoCertificado {
  contadorId: number
  escritorio: string | null
  responsavel: string | null
  comercial: string | null
  cidade: string | null
  chavePix: string | null
  indicacoes: number
  valor: number
  comissao: number
  percentual: number
}

export interface AgenteCertificado {
  usuarioId: number
  usuario: string
  certificadoraId: number
  certificadora: string | null
  qtdIndividual: number
  qtdEquipe: number
  valorIndividual: number
  valorEquipe: number
  percentualAplicado: number
  participacaoInicial: number
  participacaoFinal: number
  baseCalculo: number
  comissao: number
}

/** Pedido de cancelamento de integração de pagamento. */
export interface Cancelamento {
  id: number
  clienteId: number | null
  clienteNome: string
  cnpj: string | null
  dataSolicitacao: string | null
  operadora: string | null
  observacao: string | null
  enviadoOperadora: boolean
  enviadoOperadoraEm: string | null
  enviadoOperadoraPor: string | null
  canceladoFinanceiro: boolean
  canceladoFinanceiroEm: string | null
  canceladoFinanceiroPor: string | null
  situacao: 'aberto' | 'aguardando_financeiro' | 'concluido'
  criadoEm: string | null
  criadoPor: string | null
}

export interface ListaCancelamentos {
  total: number
  abertos: number
  aguardandoFinanceiro: number
  concluidos: number
  itens: Cancelamento[]
}

/** Lancamento de comissao ja gravado (comissoes_funcionario). */
export interface LancamentoComissao {
  id: number
  colaboradorId: number | null
  colaboradorNome: string
  clienteId: number | null
  clienteNome: string
  descricao: string | null
  valor: number
  valorOperacao: number
  dataVenda: string | null
}

export interface ListaLancamentosComissao {
  inicio: string
  fim: string
  total: number
  totalOperacao: number
  itens: LancamentoComissao[]
}

/** Movimentacao de plano ainda sem comissao vinculada (cliente_log_plano). */
export interface PendenteComissao {
  id: number
  acao: string
  tipo: number | null
  descTipo: string | null
  clienteId: number
  clienteNome: string
  razaoSocial: string | null
  cnpj: string | null
  planoAtual: string | null
  planoAnterior: string | null
  assinaturaAnterior: number
  assinaturaAtual: number
  valorBase: number
  percentual: number
  valorComissao: number
  dataHora: string | null
  lancadoPor: string | null
  comissionavel: boolean
}

export interface ListaPendentesComissao {
  inicio: string
  fim: string
  total: number
  comissionaveis: number
  valorBaseTotal: number
  itens: PendenteComissao[]
}

export interface RegraUpgrade {
  id: number
  /** Texto procurado na descrição do plano. Null é a regra padrão. */
  termo: string | null
  percentual: number
  ordem: number
  ativo: boolean
  padrao: boolean
}

export interface RankingAtendimento {
  posicao: number
  tecnicoId: number
  tecnico: string
  atendimentos: number
  avaliados: number
  notaMedia: number
  tmaMinutos: number | null
  elegivel: boolean
}

export interface RankingComissao {
  posicao: number
  colaboradorId: number
  colaboradorNome: string
  /** Soma de tudo que a pessoa recebe no período: vendas + certificados. */
  total: number
  totalOperacao: number
  /** Quantidade de lançamentos de venda. */
  vendas: number
  comissaoVendas: number
  comissaoCertificados: number
  certificados: number
}

export interface RankingTreinamento {
  colaboradorId: number | null
  colaborador: string
  mediaNota: number
  quantidade: number
}

/** Recorte de quem entra na campanha. O mesmo objeto filtra a listagem e o "adicionar todos". */
export interface FiltroClientesCampanha {
  search?: string
  estado?: string
  cidade?: string
  planoId?: number | string
  classificacaoId?: number | string
  incluirInativos?: boolean
}

export interface CampanhaCliente {
  clienteId: number
  nome: string
  razaoSocial: string | null
  cnpj: string | null
  ativo: boolean
  visualizada: boolean
}

// ============================================================
// CONTADORES
// ============================================================
export interface Contador {
  id: number
  nome: string
  empresa: string
  telefone: string
  email: string
  cidade: string
  uf: string
  totalClientes: number
  totalIndicacoes: number
  dataCadastro: string
  ativo: boolean
}

// ============================================================
// VERSÕES
// ============================================================
export interface Versao {
  id: number
  software: string
  versao: string
  dataLancamento: string
  obrigatoria: boolean
  beta: boolean
  notas: string
  segmentos: Segmento[]
}

// ============================================================
// SERVIDORES
// ============================================================
export interface ServidorHistoricoEntry {
  id: number
  cpuPercent?: number | null
  ramPercent?: number | null
  discoLivre?: number | null
  online?: number | null
  latencia?: number | null
  conexoesTotal?: number | null
  conexoesAberto?: number | null
  conexoesTravado?: number | null
  conexoesFechado?: number | null
  dataConsulta?: string | null
}

export interface Servidor {
  id: number
  nome?: string | null
  descricao?: string | null
  dns?: string | null
  numeroServidor?: number | null
  portaApi?: number | null
  online?: boolean | null
  cpuPercent?: number | null
  ramPercent?: number | null
  discoTotal?: number | null
  discoLivre?: number | null
  driveDisco?: string | null
  anydesk?: string | null
  desativado?: boolean | null
  somenteAdmin?: boolean | null
  conexoes?: {
    total: number | null
    aberto: number | null
    travado: number | null
    fechado: number | null
  } | null
  ultimaVerificacao?: string | null
  historico?: ServidorHistoricoEntry[]
}

export interface Conexao {
  id: string
  name: string
  status: string
  restPort: number | string | null
  processId: number | string | null
  processActive: boolean
  ports: string | null
  servidorId: number
  servidorNome: string | null
  servidorAnydesk: string | null
  somenteAdmin?: boolean
}

export interface ConexoesResposta {
  total: number
  servidoresConsultados: number
  data: Conexao[]
}

// ============================================================
// GENÉRICO
// ============================================================
export interface PaginationMeta {
  page: number
  pageSize: number
  total: number
}

export interface ApiResponse<T> {
  data: T
  meta?: PaginationMeta
}

// ============================================================
// CADASTRO DE ETAPAS
// ============================================================
export interface EtapaCadastro {
  id: number
  nome: string
  cor: string
  telas: string[]
  ativo: boolean
  ordem: number
  slaDias?: number | null
  criadoEm?: string | null
  atualizadoEm?: string | null
}

// ============================================================
// CADASTRO DE CHECKLISTS
// ============================================================
export interface ChecklistCadastro {
  id: number
  nome: string
  descricao: string
  itens: string[]
  etapas?: string[]
  telas: string[]
  ativo: boolean
  ordem: number
  criadoEm?: string | null
  atualizadoEm?: string | null
}

// ============================================================
// CADASTRO DE SERVIÇOS
// ============================================================
export interface ServicoCadastro {
  id: number
  nome: string
  descricao: string
  checklistIds: number[]
  ativo: boolean
  ordem: number
  criadoEm?: string | null
  atualizadoEm?: string | null
}

// ============================================================
// CADASTRO DE PROCEDIMENTOS
// ============================================================
export interface ProcedimentoCadastro {
  id: number
  nome: string
  descricao: string
  duracaoMin: number
  ativo: boolean
  ordem: number
  tecnicoIds?: number[]
  tecnicos?: Array<{ id: number; nome: string }>
  criadoEm?: string | null
  atualizadoEm?: string | null
}

/** Meta de período do desenvolvimento — item de checklist com prazo, dono e projeto. */
export interface MetaDev {
  id: number
  titulo: string
  detalhe: string | null
  desenvolvedorId: number | null
  desenvolvedorNome: string | null
  projetoId: number | null
  projetoNome: string | null
  periodoInicio: string
  periodoFim: string
  concluida: boolean
  concluidaEm: string | null
  concluidaPorNome: string | null
}

/** Proposta comercial gerada na tela de Orçamento (gravada no servidor). */
export interface PropostaOrcamento {
  id: number
  clienteId: number | null
  clienteNome: string | null
  clienteEmail: string | null
  valorPlano: number
  subtotal: number
  descontoPerc: number
  total: number
  parcelas: number
  validadeDias: number
  observacoes: string | null
  emailEnviado: boolean
  criadoEm: string
  itens: Array<{ descricao: string; detalhe?: string; valor: number }>
  // Precificação interna: custo apurado, preço fechado e margem resultante.
  custoImplantacao?: number
  custoMensal?: number
  precoImplantacao?: number
  lucroImplantacao?: number
  lucroMensal?: number
  margemPerc?: number
  paybackMeses?: number | null
  /** Formulário completo, para reabrir a precificação exatamente como foi salva. */
  dados?: Record<string, any> | null
}

/** Custos padrão da empresa, usados como ponto de partida na precificação. */
export interface ParametrosPrecificacao {
  custoKm: number
  custoHoraTecnica: number
  custoHoraMigracao: number
  custoHoraSuporte: number
  custoHospedagem: number
  custoAlimentacao: number
  refeicoesDia: number
  horasTreinamento: number
  horasSuporteMes: number
  custoInfraMes: number
  custoLicencasMes: number
  margemAlvo: number
  impostosPerc: number
  comissaoPerc: number
  /** Percentual do valor da migração repassado ao parceiro que executa — é o custo da empresa. */
  migracaoRepassePerc: number
}

export type TipoMigracao = 'basica' | 'media' | 'avancada'

/** Linha da tabela de migração: valor cobrado por sistema de origem e nível. */
export interface MigracaoTabelada {
  id: number
  sistema: string
  tipo: TipoMigracao | string
  descricao: string | null
  valor: number
  ativo: boolean
}

/** Cliente vindo de um servidor PayCore (base separada, ligada pelo documento). */
export interface ClientePaycore {
  servidorId: number
  servidorNome: string | null
  customerId: string
  documento: string | null
  razaoSocial: string | null
  nomeFantasia: string | null
  email: string | null
  segmento: string | null
  status: string | null
  codCli: number | null
  vendedorId: number | null
  vendedorNome: string | null
  vendedorOrigem: string | null
  /** Produtos (aplicações do PayCore) que esse cliente assina, separados por vírgula. */
  produtos: string | null
  assinaturas: number
  faturado: number
}

/** Um servidor PayCore — Command System e Cilos são instalações distintas. */
export interface ServidorPaycore {
  id: number
  nome: string
  baseUrl: string
  temChave: boolean
  ativo: boolean
  ultimaSync: string | null
  ultimoErro: string | null
  clientes: number
  aplicacoes: number
}

export interface ResultadoSyncPaycore {
  servidor: string
  aplicacoes: number
  clientes: number
  assinaturas: number
  pagamentos: number
  erro?: string
}

export interface FaturamentoPaycore {
  porProduto: Array<{ servidor: string | null; produto: string; pagamentos: number; bruto: number; liquido: number }>
  porVendedor: Array<{ vendedor: string; pagamentos: number; bruto: number }>
  total: number
}

/** Configuração e totais da integração com o CRM Cilos. */
export interface ConfigCrm {
  baseUrl: string
  email: string
  /** A senha nunca volta do backend; isso só diz se existe uma gravada. */
  temSenha: boolean
  companyId: number | null
  ativo: boolean
  ultimaSync: string | null
  ultimoErro: string | null
  totais: { clientes: number; negocios: number; ganhos: number; vendedores: number }
}

/** Negócio importado do CRM — é por aqui que descobrimos de quem é o cliente. */
export interface NegocioCrm {
  id: number
  titulo: string
  valor: number
  data: string | null
  status: string | null
  finalizadoEm: string | null
  leadNome: string | null
  documento: string | null
  vendedorNome: string | null
  /** Canal de aquisição, vindo do lead no CRM. */
  canal: string | null
  etapa: string | null
  motivoGanho: string | null
  motivoPerda: string | null
  itens: number
  codCli: number | null
}

export interface VendedorCrm {
  vendedor: string
  negocios: number
  ganhos: number
  perdidos: number
  valorGanho: number
}

export interface ResultadoSyncCrm {
  clientes: number
  negocios: number
  itens: number
  erro?: string
}

/** Painel gerencial do funil de vendas (tabela `negocios`). */
export interface PainelCrm {
  resumo: { total: number; abertos: number; ganhos: number; perdidos: number; taxaConversao: number | null }
  etapas: Array<{ etapa: string; quantidade: number; ordem: number }>
  vendedores: Array<{ vendedor: string; negocios: number; abertos: number; ganhos: number; perdidos: number }>
  evolucao: Array<{ mes: string; ganhos: number; perdidos: number }>
  motivosPerda: Array<{ motivo: string; quantidade: number }>
  opcoes: { funis: Array<{ funil: string; quantidade: number }>; vendedores: string[]; etapas: string[] }
}

/** Um negócio do funil. `status`: 0 em aberto, 1 ganho, 2 perdido. */
export interface NegocioFunil {
  id: number
  titulo: string
  vendedor: string | null
  etapa: string | null
  funil: string | null
  status: number
  descricao: string | null
  motivoPerda: string | null
  clienteId: number | null
  criadoEm: string | null
  ganhoEm: string | null
  perdidoEm: string | null
}

export interface ListaNegociosFunil {
  total: number
  pagina: number
  limite: number
  itens: NegocioFunil[]
}

export interface FiltrosFunil {
  busca?: string
  funil?: string
  vendedor?: string
  etapa?: string
  situacao?: 'aberto' | 'ganho' | 'perdido' | ''
  inicio?: string
  fim?: string
  pagina?: number
  limite?: number
}

/** Conexão com o banco externo das revendas (MySQL separado, somente leitura). */
export interface ConfigRevendas {
  host: string
  porta: number
  usuario: string
  /** A senha nunca volta do backend; isso só diz se existe uma gravada. */
  temSenha: boolean
  banco: string
  ativo: boolean
  horaSync: string
  ultimaSync: string | null
  ultimoErro: string | null
}

export interface TesteRevendas {
  ok: boolean
  versao?: string
  banco?: string
  tabelas?: number
  erro?: string
}

/** Esquema do banco das revendas, usado para mapear onde estão os dados. */
export interface MapaRevendas {
  banco: string | null
  tabelas: Array<{ tabela: string; linhas: number; colunas: string[] }>
}

/** Uma revenda (ponto_revenda) com os números dos clientes ligados a ela. */
export interface RevendaLinha {
  codPonto: number
  nome: string
  razaoSocial: string | null
  cnpj: string | null
  cidade: string | null
  estado: string | null
  responsavel: string | null
  telefone: string | null
  email: string | null
  ativa: boolean
  percentual: number | null
  clientes: number
  ativos: number
  inativos: number
  novos: number
  perdidos: number
  mrr: number
  ticketMedio: number
  participacao: number
  /** Mensalidade somada dos clientes que entraram no período. */
  receitaGanha: number
  /** Mensalidade somada dos clientes que saíram no período. */
  receitaPerdida: number
  saldoReceita: number
  /** Clientes ativos com mensalidade zerada — receita que não está sendo cobrada. */
  semMensalidade: number
  /** Perdidos sobre a base do início do período; null quando não havia base. */
  churn: number | null
  /** Variação da receita reconstruída entre o primeiro e o último mês. */
  crescimento: number | null
  serie: Array<{ mes: string; mrr: number; ativos: number }>
}

export interface DashboardRevendas {
  periodo: { inicio: string; fim: string }
  externa: { configurada: boolean; ultimaSync: string | null; revendas: number }
  resumo: {
    revendas: number; revendasAtivas: number; clientes: number
    ativos: number; mrr: number; novos: number; perdidos: number
    receitaGanha: number; receitaPerdida: number; saldoReceita: number
    /** Fatia da receita que vem da maior revenda. */
    concentracao: number | null
    maiorRevenda: string | null
    semMensalidade: number
  }
  revendas: RevendaLinha[]
  /** Clientes sem revenda informada — ficam de fora dos totais por revenda. */
  semRevenda: { clientes: number; ativos: number; mrr: number }
  meses: string[]
  movimento: Array<{
    mes: string; ganha: number; perdida: number; saldo: number; novos: number; perdidos: number
  }>
  evolucao: Array<{ mes: string; novos: number; perdidos: number }>
}

/** Plano de remuneração: fixo por fase + escada de comissão sobre a implantação. */
export interface PlanoComissao {
  id: number
  nome: string
  descricao: string | null
  /** 'escada' (progressiva sobre o que a pessoa vendeu) ou 'proporcional' (bônus × % da meta da empresa). */
  tipo: string
  valorBonus: number
  /** 'todos' | 'command' | 'cilos' — quais produtos contam na base. */
  escopoProduto: string
  /** 'vencimento' = parcelas que vencem no mês; 'processo' = processos abertos no mês. */
  baseCalculo: string
  fixoInicial: number
  fixoEfetivo: number
  mesesFaseInicial: number
  metaReferencia: number
  ativo: boolean
  faixas: Array<{ id: number; valorDe: number; percentual: number }>
}

export interface VendedorComissao {
  id: number
  usuarioId: number
  nome: string
  planoId: number
  planoNome: string | null
  dataAdmissao: string | null
  /** Quando preenchidos, sobrepõem o plano só para esta pessoa. */
  fixoPersonalizado: number | null
  metaIndividual: number | null
  /** Valor cheio do bônus por meta batida. Null = esta pessoa não recebe por meta. */
  bonusMeta: number | null
  /** Participa do bônus por treinamento bem avaliado. */
  bonusTreinamento: boolean
  ativo: boolean
}

/** Natureza do lançamento avulso. Lançamentos antigos, sem tipo, contam como 'premio'. */
export type TipoAvulsa = 'premio' | 'treinamento' | 'pagamento-cliente' | 'migracao'

export interface ComissaoAvulsa {
  id: number
  usuarioId: number
  usuario: string | null
  competencia: string
  /** Data da premiação (AAAA-MM-DD). Nula nos lançamentos feitos antes do campo existir. */
  data: string | null
  tipo: TipoAvulsa
  descricao: string
  observacao: string | null
  valor: number
  criadoEm: string | null
  criadoPor: string | null
}

export interface ChaveApi {
  id: number
  nome: string
  escopo: 'agenda' | 'solicitacoes'
  usuarioId: number | null
  usuarioNome: string | null
  podeLancar: boolean
  ativo: boolean
  criadoEm: string | null
  ultimoUsoEm: string | null
  chamadas: number
}

export interface RateioVenda {
  idProcesso: number
  cliente: string | null
  data: string | null
  valorTotal: number
  vendedorOriginal: string | null
  participantes: Array<{ usuarioId: number; usuario: string | null; percentual: number }>
}

export interface RegraCanalComissao {
  id: number
  usuarioId: number
  usuario: string | null
  canal: string
  blocoValor: number
  valorPorBloco: number
  ativo: boolean
  /** Presentes só na prévia de apuração. */
  faturamento?: number
  negocios?: number
  blocos?: number
  valor?: number
}

export interface CandidatoComissao { id: number; nome: string; processos: number }

/** De onde veio cada parte da base — o vendedor precisa poder conferir a conta. */
export interface ComposicaoBaseComissao {
  /** Avulsos que são produção (treinamento, pagamento do cliente), não prêmio. */
  avulsos: number
  implantacao: number
  migracao: number
  mensalidadeVenda: number
  mensalidadeNova: number
  upgrades: number
  paycore: number
  /** Implantação cobrada pelo PayCore e já paga. Ausente enquanto o backend não for atualizado. */
  paycoreImplantacao?: number
}

export interface LinhaComissao {
  usuarioId: number
  nome: string
  tipo: string
  /** No plano proporcional a base é o resultado da empresa, não o individual. */
  baseEmpresa: boolean
  escopoProduto: string
  composicao: ComposicaoBaseComissao
  planoId: number
  planoNome: string
  dataAdmissao: string | null
  mesesDeCasa: number | null
  emFaseInicial: boolean
  base: number
  processos: number
  /** Processos comerciais + clientes novos atribuídos no mês. */
  sistemasFechados: number
  /** Falso quando a pessoa não vendeu sistema no mês: fica fora da escada de 1% a 30%. */
  naEscada: boolean
  meta: number
  percMeta: number | null
  faixaDe: number | null
  percentual: number
  variavel: number
  fixo: number
  total: number
  /** O degrau seguinte vale sobre tudo, então o ganho extra não é só sobre a diferença. */
  proximaFaixa: { valorDe: number; percentual: number; falta: number; ganhoExtra: number } | null
  /** Bônus por meta batida: % da meta geral aplicado ao valor cadastrado da pessoa. */
  bonusMeta: { valorCheio: number; percMetaGeral: number; valor: number } | null
  /** Bônus por treinamento bem avaliado no período. */
  bonusTreinamento: {
    notaMinima: number; quantidade: number; valorBase: number; valorUnitario: number; valor: number
    itens: Array<{
      id: number; origem: 'agenda' | 'programado'; clienteId: number | null
      clienteNome: string; data: string | null; nota: number
    }>
  } | null
  /** Comissão dos upgrades já lançados na tela Comissões, no período. */
  comissaoUpgrades: { quantidade: number; valorOperacao: number; valor: number }
  /** Prêmio de quem liderou a comissão de upgrades no mês; zero para os demais. */
  premioCampeaoUpgrade: number
  /** Prêmio do melhor atendente do mês; zero quando desligado ou não é o caso. */
  premioMelhorAtendente: number
  /** Prêmios lançados à mão para a competência. */
  avulsas: {
    total: number
    itens: ComissaoAvulsa[]
  } | null
  /** Avulsos que entraram na base em vez de cair direto no total. */
  avulsosBase: {
    total: number
    itens: ComissaoAvulsa[]
  } | null
  /** Comissão por canal de aquisição: a cada bloco fechado no canal, um valor fixo. */
  comissaoCanais: {
    total: number
    itens: Array<{
      canal: string; faturamento: number; negocios: number
      blocoValor: number; valorPorBloco: number; blocos: number; valor: number
      faltaProximoBloco: number
    }>
  } | null
  /** Comissão de agente sobre os certificados digitais emitidos no período. */
  comissaoCertificado: {
    quantidade: number
    valorEmitido: number
    comissao: number
    itens: Array<{
      id: number; data: string | null; cliente: string
      certificadora: string | null; valor: number; comissaoContador: number
    }>
  } | null
  /** Falso para quem só recebe bônus: não tem meta em R$ nem escada de comissão. */
  usaMetaValor: boolean
  fechado: boolean
  fechadoEm: string | null
}

export interface ApuracaoComissao {
  competencia: string
  linhas: LinhaComissao[]
  totais: { base: number; variavel: number; fixo: number; total: number }
}

/** O que o próprio vendedor vê em "Meu Desempenho". */
export interface MeuDesempenhoComissao {
  competencia: string
  /** Quem administra a remuneração pode abrir o desempenho de outra pessoa. */
  gestor: boolean
  usuarioId: number
  /** Só vem preenchida para o gestor. */
  equipe: Array<{ usuarioId: number; nome: string }>
  vendedor: LinhaComissao | null
  /** Sem vínculo com plano não há comissão a mostrar. */
  semPlano: boolean
  escada: Array<{ id: number; valorDe: number; percentual: number }>
  /** O que entrou na base, item a item, para o vendedor conferir sem pedir relatório. */
  detalhe: {
    implantacoes: Array<{
      processo: number; cliente: string; cidade: string | null; plano: string | null
      implantacao: number; migracao: number; mensalidade: number; data: string | null
    }>
    clientesNovos: Array<{
      codigo: number; cliente: string; cidade: string | null; segmento: string | null
      valor: number; data: string | null
    }>
    upgrades: Array<{
      cliente: string; descricao: string; valor: number
      /** Comissão já decidida no lançamento, e o percentual que ela representa. */
      comissao: number; percentual: number
      data: string | null
    }>
    assinaturas: Array<{
      cliente: string; produto: string | null; plano: string | null
      periodicidade: string | null; servidor: string | null; valor: number; data: string | null
    }>
    /** Ausente enquanto o backend não for atualizado. */
    implantacoesPaycore?: Array<{
      cliente: string; produto: string | null; servidor: string | null; valor: number; data: string | null
    }>
  }
  /** Posição no mês, sem expor o número dos colegas. */
  historico: Array<{ competencia: string; base: number; percentual: number; variavel: number; total: number }>
}

/** Faturamento por canal de aquisição, do CRM. */
export interface CanalCrm {
  canal: string
  negocios: number
  ganhos: number
  perdidos: number
  faturamento: number
  ticketMedio: number
  /** Dos negócios já decididos, quantos viraram venda. */
  conversao: number | null
  participacao: number
}

/** Sistema externo autorizado a usar a IA do Analytics (hoje o ERP Delphi). */
export interface ChaveIaExterna {
  id: number
  nome: string
  /** Últimos caracteres, só para reconhecer qual chave é qual. */
  chaveFinal: string
  cnpj: string | null
  /** Identificador da máquina, quando a chave veio de provisionamento automático. */
  instalacao: string | null
  /** 'manual' (gerada na tela) ou 'erp' (provisionada pelo sistema externo). */
  origem: string
  ativo: boolean
  limiteDia: number
  usoHoje: number
  ultimoUso: string | null
  criadoEm: string
}

/** Consumo da IA pelos sistemas externos, para medir custo e ver o que mais perguntam. */
export interface ConsumoIaExterna {
  dias: number
  resumo: { perguntas: number; tokens: number; clientes: number; erros: number }
  porCliente: Array<{
    cnpj: string | null; nome: string | null; sistema: string | null
    perguntas: number; tokens: number; erros: number; mediaMs: number; ultima: string | null
  }>
  porRelatorio: Array<{ relatorio: string; perguntas: number; tokens: number; clientes: number }>
  perguntas: Array<{
    pergunta: string; relatorio: string | null; cnpj: string | null
    cliente: string | null; quando: string
  }>
  porDia: Array<{ dia: string; perguntas: number; tokens: number }>
}

/** Usuário elegível a receber comunicado: tem o Telegram vinculado. */
export interface DestinatarioComunicado {
  id: number
  nome: string
  login: string | null
  ativo: boolean
}

export interface ComunicadoHistorico {
  id: number
  titulo: string | null
  mensagem: string
  autor: string | null
  destinatarios: number
  entregues: number
  falhas: number
  criadoEm: string
}

export interface EntregaComunicado {
  usuarioId: number
  nome: string
  entregue: boolean
  erro: string | null
}

/** Saúde da cobrança no PayCore: separa inadimplência de falha de configuração. */
export interface SaudeCobrancaPaycore {
  resumo: {
    cobrancas: number; pagas: number; vencidas: number; pendentes: number; canceladas: number
    valorVencido: number
    /** Assinaturas que nunca geraram cobrança — problema de gateway, não de cliente. */
    assinaturasSemCobranca: number
    mensalSemCobranca: number
  }
  porStatus: Array<{
    servidor: string; produto: string; status: string; quantidade: number; valor: number
  }>
  semCobranca: Array<{
    servidor: string; produto: string; status: string; assinaturas: number; mensal: number
  }>
  emAberto: Array<{
    id: string; servidor: string; cliente: string | null; produto: string | null
    descricao: string | null; valor: number; valorComEncargos: number | null
    status: string; metodo: string | null; vencimento: string | null
    link: string | null; diasVencida: number
  }>
}

/** Instalação de sistema externo que tentou ativar a IA e foi recusada. */
export interface InstalacaoPendenteIa {
  cnpj: string
  cliente: string | null
  instalacao: string
  sistema: string | null
  motivo: string | null
  tentativas: number
  ultima: string
  autorizada: boolean
  bloqueada: boolean
  /** 'manual' ou 'automatico', quando já houve decisão para esta instalação. */
  origemDecisao: string | null
}

/** Política de liberação automática do provisionamento. */
export interface PoliticaProvisionamentoIa {
  autoClientes: boolean
  exigirClienteAtivo: boolean
  liberadas: number
  bloqueadas: number
}

/** Resposta do link público de precificação: parâmetros de cálculo, sem dado de cliente. */
export interface PrecificacaoPublicaResposta {
  revenda: string
  parametros: ParametrosPrecificacao
  migracoes: MigracaoTabelada[]
}

/** Link aberto de precificação, entregue a uma revenda. */
export interface LinkPrecificacao {
  id: number
  nome: string
  token: string
  ativo: boolean
  acessos: number
  ultimoUso: string | null
  criadoEm: string
}

// ─── Triagem guiada ──────────────────────────────────────────
// O questionário e os cenários são cadastro, não código: estes tipos descrevem a forma
// genérica que o motor devolve, qualquer que seja a triagem.

export interface CondicaoTriagem {
  chave: string
  operador: string
  valor?: string | number
}

export interface PerguntaTriagem {
  id: number
  chave: string
  texto: string
  ajuda: string | null
  tipo: string
  opcoes: string[]
  obrigatoria: boolean
  publico: string
  condicao: CondicaoTriagem | null
  grupo: string | null
  ordem: number
  /** Preenchida pelo cadastro do cliente ou pelos dados do contato. */
  origem: string | null
}

export interface CenarioTriagem {
  id: number
  nome: string
  descricao: string | null
  condicoes: CondicaoTriagem[]
  passos: string[]
  alerta: string | null
  prioridade: string
  etapaDestino: number | null
  checklistId: number | null
}

export interface ModeloTriagem {
  id: number
  nome: string
  slug: string
  descricao: string | null
  tipoProcesso: string
  etapaInicial: number | null
  permiteLink: boolean
  perguntas?: number | PerguntaTriagem[]
  cenarios?: number | CenarioTriagem[]
  atendimentos?: number
}

export interface ModeloTriagemCompleto extends Omit<ModeloTriagem, 'perguntas' | 'cenarios'> {
  perguntas: PerguntaTriagem[]
  cenarios: CenarioTriagem[]
}

export interface AnexoTriagem {
  id: number
  chave: string
  nome: string
  mimeType: string
  tamanho: number
  enviadoPor: string
  criadoEm: string
  /** Montada no cliente: a rota autenticada precisa do token na própria URL. */
  url?: string
}

export interface ChecklistTriagem {
  id: number
  nome: string
  descricao: string | null
  itens: string[]
}

export interface AtendimentoTriagem {
  id: number
  modelo: string | null
  modeloSlug: string | null
  processoId: number | null
  clienteId: number | null
  cnpj: string | null
  clienteNome: string | null
  contato: string | null
  telefone: string | null
  cenarioId: number | null
  cenario: string | null
  prioridade: string
  respostas: Record<string, any>
  situacao: string
  token: string | null
  tokenExpira: string | null
  respondidoPor: string | null
  atendente: string | null
  criadoEm: string
  atualizadoEm: string
  /** Só na listagem: calculados na hora pelo servidor. */
  fotos?: number
  pendentes?: number
  prontoParaProcesso?: boolean
  /** Etapa atual do processo no Pipeline, espelhada na listagem. */
  processoEtapa?: string | null
  processoEtapaCor?: string | null
  processoEtapaOrdem?: number | null
  processoEncerrado?: boolean
}

export interface AtendimentoTriagemDetalhe extends AtendimentoTriagem {
  modeloCompleto: ModeloTriagemCompleto
  cenarioAtual: CenarioTriagem | null
  checklist: ChecklistTriagem | null
  perguntas: PerguntaTriagem[]
  pendencias: string[]
  anexos: AnexoTriagem[]
}

export interface TriagemPublica {
  titulo: string
  descricao: string | null
  cliente: string | null
  respostas: Record<string, any>
  perguntas: PerguntaTriagem[]
  anexos: AnexoTriagem[]
}

export interface RespostaProntaTriagem {
  id: number
  categoria: string | null
  pergunta: string
  respostaCliente: string | null
  orientacao: string | null
  proximaAcao: string | null
  setor: string | null
  fonte: string | null
  impactoFiscal: boolean
  aprovada: boolean
  revisadoEm: string | null
  modeloSlug: string | null
}

/**
 * O que vale em UMA data, por cima da regra semanal do técnico: uma apresentação que passa do
 * fim do expediente, um plantão, uma folga. `disponivel: false` é a folga — o dia inteiro fora.
 */
export interface ExcecaoDisponibilidade {
  id: number
  tecnicoId: number
  tecnicoNome: string | null
  data: string
  disponivel: boolean
  horaInicio: string | null
  horaFim: string | null
  intervaloMin: number
  intervaloIni: string | null
  intervaloFim: string | null
  motivo: string | null
}

/**
 * Monitor de backup: uma linha por INSTALAÇÃO (cliente + pasta no FTP da Command),
 * não por cliente — um mesmo cliente pode ter matriz, filiais e pastas antigas.
 */
export type SituacaoBackup = 'ok' | 'atrasado' | 'erro' | 'nunca'

export interface MonitorBackupItem {
  clienteId: number
  cliente: string
  cidade: string | null
  uf: string | null
  telefone: string | null
  codEmp: number | null
  pasta: string | null
  ultimaVenda: string | null
  ultimoFtp: string | null
  ultimoBackup: string | null
  ultimaSincronizacao: string | null
  erroBackup: string | null
  tamanhoBancoMb: number | null
  versaoRetaguarda: string | null
  caixas: number | null
  diasSemBackup: number | null
  situacao: SituacaoBackup
}

export interface MonitorBackup {
  parametros: { diasVenda: number; diasBackup: number; situacao: string; limite: number }
  resumo: {
    instalacoes: number
    clientes: number
    nunca: number
    atrasadas: number
    comErro: number
    comProblema: number
    clientesComProblema: number
    ignorados: number
  }
  itens: MonitorBackupItem[]
}
