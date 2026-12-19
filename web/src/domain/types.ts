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
  /**
   * iOS/web (Fase 10): a série cai no N-ésimo dia útil do mês (`workdays.ts`) em vez do dia fixo.
   * O Android não conhece: vai no backup em `web.linhas` e lá a série segue no `diaRecorrencia`.
   */
  diaUtil?: number | null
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
  /** iOS/web: a conta bancária de onde saiu o pagamento. O Android não guarda (cai na principal). */
  pagoCom?: string | null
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
  /**
   * iOS/web (Fase 8): o que a meta junta (passagens, hotel…). O Android não conhece: vai no backup
   * em `web.metas` e volta na importação.
   */
  itens?: ItemMeta[] | null
}

/** Um item dentro da meta. `feito`: já comprado ou pago. */
export interface ItemMeta {
  id: string
  nome: string
  valorCentavos: number
  feito: boolean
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
  /**
   * iOS/web (Fase 11): `extrato` quando as linhas entraram como movimentos de uma conta (OFX de
   * conta corrente, por exemplo). Aí `cartao` guarda a conta, `vencimento` o último dia do extrato
   * e `faturaId`/`contaId` ficam 0. Sem o campo, é fatura.
   */
  destino?: 'fatura' | 'extrato'
}

/**
 * Tipo da conta onde o dinheiro está. `corrente` e `dinheiro` entram no saldo e no livre;
 * `vale_refeicao` só paga as categorias permitidas e `investimento` é reserva: os dois ficam
 * fora do saldo em conta e do livre (D5 e D7 do planning-ios.md).
 */
export type TipoContaBancaria = 'corrente' | 'dinheiro' | 'vale_refeicao' | 'investimento'

/**
 * iOS/web (Fase 4): uma conta como registro próprio. O nome é a identidade usada nos lançamentos
 * (`contaOrigem`, `contaDestino`), como no Android. Conta sem registro (vinda do backup do Android
 * ou digitada num lançamento) aparece como `corrente` derivada (`wallet.ts`).
 */
export interface ContaBancaria extends Versioned {
  id: number
  nome: string
  tipo: TipoContaBancaria
  /** Vale-refeição: as categorias em que o saldo pode ser usado. */
  categoriasPermitidas: string[]
  /** Vale-refeição: a recarga mensal, como uma entrada recorrente na própria conta. */
  diaRecarga: number | null
  valorRecargaCentavos: number | null
  /** Id do lançamento recorrente da recarga. */
  recargaId: number | null
  /** Investimento: rendimento informado pela pessoa, em pontos-base ao ano (só informativo). */
  rendimentoAnualBasisPoints: number | null
}

/**
 * iOS/web (Fase 4): um cartão como registro próprio, sem limite (D1). O nome é o mesmo de
 * `Fatura.referencia` e do `contaOrigem` dos itens. Os dias decidem a fatura de cada compra.
 */
export interface Cartao extends Versioned {
  id: number
  nome: string
  /** Dia do mês em que a fatura fecha: compra até esse dia entra nela, depois dele na seguinte. */
  diaFechamento: number | null
  diaVencimento: number | null
  /** Os últimos 4 dígitos, só para reconhecer o cartão. */
  final: string | null
}

export type StoreName =
  | 'transacoes' | 'contas' | 'faturas' | 'objetivos' | 'dividas' | 'orcamentos'
  | 'assinaturas' | 'memoria' | 'regras' | 'acompanhamentos' | 'importacoes'
  | 'contasBancarias' | 'cartoes'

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
  /** Nomes das contas bancárias conhecidas, na ordem de uso (os detalhes ficam em `contasBancarias`). */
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
  /**
   * iOS/web: como os aportes das metas se dividem entre os recebimentos e quanto as metas pesam no
   * "Posso comprar?". Ausente = o padrão (`planningOf`). Vai no backup em `web.planejamento`.
   */
  planejamento?: Planejamento | null
}

/**
 * Como o valor mensal das metas se divide entre os recebimentos da renda principal de cada mês:
 * `automatico`, na proporção do valor de cada recebimento; `unico`, tudo no recebimento de ordem
 * `recebimento` (0 = o primeiro do mês); `personalizado`, os percentuais de `partes`, na ordem dos
 * recebimentos do mês.
 */
export type AporteModo = 'automatico' | 'unico' | 'personalizado'

export interface Planejamento {
  aportes: { modo: AporteModo; recebimento: number; partes: number[] }
  /**
   * Compra que tira do que as metas pedem: `proteger` (padrão) dá "Não recomendado"; `flexivel`,
   * "Apertado" (as metas podem esperar).
   */
  metasNaCompra: 'proteger' | 'flexivel'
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
  contasBancarias: ContaBancaria[]
  cartoes: Cartao[]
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
    memoria: [], regras: [], acompanhamentos: [], importacoes: [], contasBancarias: [], cartoes: [], acoes: [], meta: emptyMeta(now),
  }
}

/** Um lançamento novo com os padrões do Room. */
export function novaTransacao(p: Partial<Transacao> & Pick<Transacao, 'data' | 'descricao' | 'valorCentavos' | 'categoria' | 'contaOrigem'>): Transacao {
  return {
    id: 0, recorrente: false, tipo: TIPO.Gasto, origem: 'manual', faturaId: null, extra: false, rendaPrincipal: false,
    compraId: null, parcelaNumero: null, parcelasTotal: null, objetivoId: null, contaDestino: null, recorrenteAte: null,
    diaRecorrencia: null, excecoes: '', serieId: null, competenciaDeslocamento: 0, rendaGrupo: null, rendaParte: null,
    rendaDivisao: null, importacaoId: null, linhaChave: null, descricaoOriginal: null, diaUtil: null, rev: 0, ...p,
  }
}
