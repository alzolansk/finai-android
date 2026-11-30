import type { ISODate, YM } from './civil'

/**
 * Registros de origem. Espelham as entidades do Room do Android (schema 22), com duas
 * diferenças deliberadas: datas civis em vez de milissegundos, e `rev`, a versão do registro
 * usada para autorizar propostas e para o desfazer (uma mudança depois da proposta a invalida).
 */
export interface Versioned {
  /** Sequência global da última gravação deste registro. */
  rev: number
}

export interface Transacao extends Versioned {
  id: number
  data: ISODate
  descricao: string
  /** Sempre positivo, exceto estorno em fatura e ajuste de conciliação (com sinal). */
  valorCentavos: number
  categoria: string
  /** A conta bancária (ou o cartão, em item de fatura) de onde saiu. */
  contaOrigem: string
  recorrente: boolean
  /** "Gasto" | "Receita" | "Transferencia" | "Ajuste" */
  tipo: string
  origem: string
  faturaId: number | null
  extra: boolean
  rendaPrincipal: boolean
  compraId: string | null
  parcelaNumero: number | null
  parcelasTotal: number | null
  objetivoId: number | null
  contaDestino: string | null
  recorrenteAte: YM | null
  diaRecorrencia: number | null
  excecoes: string
  serieId: number | null
  competenciaDeslocamento: number
  rendaGrupo: string | null
  rendaParte: string | null
  rendaDivisao: string | null
  /** Web: a importação que criou a linha e a impressão digital dela no arquivo. */
  importacaoId?: string | null
  linhaChave?: string | null
  /** Web: descrição exatamente como veio no arquivo. */
  descricaoOriginal?: string | null
}

export interface Conta extends Versioned {
  id: number
  nome: string
  valorCentavos: number
  vencimento: ISODate
  /** "pago" | "pendente" */
  status: string
  /** "a_pagar" | "a_receber" */
  tipo: string
  recorrente: boolean
  /** Evento: quando foi marcada paga (ms). `pagoDia` é a data civil correspondente. */
  pagoEm: number | null
  pagoDia: ISODate | null
}

export interface Fatura extends Versioned {
  id: number
  contaId: number
  /** O cartão. */
  referencia: string
  fechamento: ISODate | null
  vencimento: ISODate
}

export interface Objetivo extends Versioned {
  id: number
  tipo: string
  nome: string
  valorAlvoCentavos: number
  valorGuardadoCentavos: number
  prazo: ISODate
  prioridade: number
  descricao: string
  concluidoEm: number | null
  aporteMensalCentavos: number
}

export interface Divida extends Versioned {
  id: number
  nome: string
  valorOriginalCentavos: number
  valorAbertoCentavos: number
  taxaJurosMensalBasisPoints: number
  parcelasRestantes: number
  valorParcelaCentavos: number
  parcelasTotais: number
  proximoVencimento: ISODate | null
  diaVencimento: number | null
  quitadaEm: number | null
  ajustesVencimento: string
}

export interface Orcamento extends Versioned {
  /** `${categoria}|${mesReferencia}` */
  id: string
  categoria: string
  limiteMensalCentavos: number
  mesReferencia: YM
}

export interface Assinatura extends Versioned {
  id: number
  nome: string
  valorCentavos: number
  ultimoUso: number | null
  status: string
}

export interface Memoria extends Versioned {
  id: number
  texto: string
  tipo: string
  criadoEm: number
  origem: string
}

export interface RegraCategoria extends Versioned {
  /** Estabelecimento normalizado. */
  id: string
  categoria: string
}

export interface Acompanhamento extends Versioned {
  id: number
  tipo: string
  alvo: string
  alvoId: number | null
  valorCentavos: number
  descricao: string
  estado: string
  criadoEm: number
  ultimaAvaliacao: string | null
  ultimoResultado: string | null
}

/** Origem de uma importação de fatura: identidade estável do arquivo e do que ele criou. */
export interface Importacao extends Versioned {
  id: string
  arquivo: string
  formato: string
  /** Impressão digital do conteúdo normalizado (independe do formato do arquivo). */
  conteudoChave: string
  cartao: string
  vencimento: ISODate
  faturaId: number
  contaId: number
  criadoEm: number
  linhas: number
  liquidoCentavos: number
  /** A ação que gravou esta importação (para desfazer). */
  acaoId: string
}

export type StoreName =
  | 'transacoes' | 'contas' | 'faturas' | 'objetivos' | 'dividas' | 'orcamentos'
  | 'assinaturas' | 'memoria' | 'regras' | 'acompanhamentos' | 'importacoes'

export interface Change {
  store: StoreName
  key: number | string
  before: unknown | null
  after: unknown | null
}

/** Registro de uma ação gravada: o que mudou, para desfazer tudo ou nada. */
export interface Acao {
  /** Chave de idempotência: a mesma ação reenviada não grava duas vezes. */
  id: string
  tipo: string
  resumo: string
  criadoEm: number
  /** Sequência global no momento da gravação: a ordem do histórico. */
  seq: number
  origem: 'tela' | 'agente' | 'importacao' | 'backup'
  changes: Change[]
  desfeitaEm: number | null
}

export interface Meta {
  /** Sequência global de gravações. */
  seq: number
  /** Margem de segurança em centavos. */
  margemCentavos: number
  /** Contas bancárias conhecidas, na ordem de uso. */
  contasBancarias: string[]
  /** De onde vieram os dados: backup Android importado, com a data de exportação. */
  origemBackup: { exportedAt: number; schemaVersion: number; arquivo: string; importadoEm: number; fuso: string } | null
  /**
   * Partes do backup Android sem tela na web (mensagens, sugestões de notificação, avisos,
   * fechamentos, planos, apps de captura): guardadas como vieram para voltar na exportação.
   */
  preservado: Record<string, unknown> | null
  /** Referências do livre por dia, para "O que mudou no meu dinheiro?". */
  criadoEm: number
}

export interface Snapshot {
  transacoes: Transacao[]
  contas: Conta[]
  faturas: Fatura[]
  objetivos: Objetivo[]
  dividas: Divida[]
  orcamentos: Orcamento[]
  assinaturas: Assinatura[]
  memoria: Memoria[]
  regras: RegraCategoria[]
  acompanhamentos: Acompanhamento[]
  importacoes: Importacao[]
  acoes: Acao[]
  meta: Meta
}

export const TIPO = { Gasto: 'Gasto', Receita: 'Receita', Transferencia: 'Transferencia', Ajuste: 'Ajuste' } as const
export const ADJUSTMENT_LABEL = 'Ajuste de saldo'
export const ADJUSTMENT_ORIGIN = 'conciliacao'
export const DEBT_PAYMENT_ORIGIN = 'divida'
export const DEBT_PAYMENT_CATEGORY = 'Dívidas'
export const DEFAULT_MARGIN_CENTS = 30_000

export const CATEGORIAS = [
  'Alimentação', 'Moradia', 'Transporte', 'Saúde', 'Lazer',
  'Compras', 'Educação', 'Serviços', 'Assinaturas', 'Outros',
]

export function emptyMeta(now: number): Meta {
  return { seq: 0, margemCentavos: DEFAULT_MARGIN_CENTS, contasBancarias: [], origemBackup: null, preservado: null, criadoEm: now }
}

export function emptySnapshot(now: number): Snapshot {
  return {
    transacoes: [], contas: [], faturas: [], objetivos: [], dividas: [], orcamentos: [], assinaturas: [],
    memoria: [], regras: [], acompanhamentos: [], importacoes: [], acoes: [], meta: emptyMeta(now),
  }
}

/** Um lançamento novo com os padrões do Room. */
export function novaTransacao(p: Partial<Transacao> & Pick<Transacao, 'data' | 'descricao' | 'valorCentavos' | 'categoria' | 'contaOrigem'>): Transacao {
  return {
    id: 0, recorrente: false, tipo: TIPO.Gasto, origem: 'manual', faturaId: null, extra: false, rendaPrincipal: false,
    compraId: null, parcelaNumero: null, parcelasTotal: null, objetivoId: null, contaDestino: null, recorrenteAte: null,
    diaRecorrencia: null, excecoes: '', serieId: null, competenciaDeslocamento: 0, rendaGrupo: null, rendaParte: null,
    rendaDivisao: null, importacaoId: null, linhaChave: null, descricaoOriginal: null, rev: 0, ...p,
  }
}
