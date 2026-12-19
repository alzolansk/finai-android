/**
 * Backup do Android (`data/backup/FinaiBackup.kt`, `BackupCodec`): leitura validada, conversão
 * explícita de milissegundos para data civil e escrita no mesmo formato, para o arquivo exportado
 * daqui voltar a abrir no celular. Nada é gravado aqui: `decodeBackup` só devolve a cópia pronta
 * e o resumo que a prévia mostra antes de aplicar.
 */
import { type ISODate, iso, isValidDate, isValidYm, parts } from './civil'
import {
  DEFAULT_MARGIN_CENTS, emptyMeta, type Acompanhamento, type Assinatura, type Cartao, type Conta, type ContaBancaria, type Divida, type Fatura,
  type Importacao, type ItemMeta, type Memoria, type Objetivo, type Orcamento, type RegraCategoria, type Snapshot, type TipoContaBancaria, type Transacao,
} from './types'
import { readPlanning } from './split'

export const BACKUP_FORMAT = 'finai-backup'
/** A versão do schema do Room que esta web conhece (FINAI_DB_VERSION no Android). */
export const SCHEMA_VERSION = 22

export class BackupError extends Error {}

const DAY = 86_400_000
const HOUR = 3_600_000

// ── fuso ────────────────────────────────────────────────────────────────

export type ZoneRule = { kind: 'local' } | { kind: 'offset'; ms: number }

const mod = (n: number, m: number) => ((n % m) + m) % m
const ownOffset = (ms: number) => {
  const r = mod(ms, DAY)
  return r <= 12 * HOUR ? -r : DAY - r
}

/**
 * O Android grava datas como o início do dia no fuso do aparelho. Se todas caem à meia-noite
 * no fuso deste navegador, a conversão usa o fuso local (com horário de verão histórico). Senão,
 * o deslocamento mais comum entre as datas do próprio arquivo.
 */
export function inferZone(dateSamples: number[]): ZoneRule {
  if (!dateSamples.length) return { kind: 'local' }
  const localMidnight = (ms: number) => {
    const d = new Date(ms)
    return d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0
  }
  if (dateSamples.every(localMidnight)) return { kind: 'local' }
  const tally = new Map<number, number>()
  for (const ms of dateSamples) tally.set(ownOffset(ms), (tally.get(ownOffset(ms)) ?? 0) + 1)
  let best = 0, bestN = -1
  for (const [off, n] of tally) if (n > bestN) [best, bestN] = [off, n]
  return { kind: 'offset', ms: best }
}

/** `dateOnly`: o valor é uma data gravada como início do dia (não um evento com hora). */
export function msToCivil(ms: number, zone: ZoneRule, dateOnly = true): ISODate {
  if (zone.kind === 'local') {
    const d = new Date(ms)
    return iso(d.getFullYear(), d.getMonth() + 1, d.getDate())
  }
  // Uma data gravada com horário de verão fica a uma hora do deslocamento comum: vale a dela.
  const own = ownOffset(ms)
  const aligned = dateOnly && mod(ms, 15 * 60_000) === 0 && Math.abs(own - zone.ms) <= HOUR
  const d = new Date(ms + (aligned ? own : zone.ms))
  return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
}

/** Início do dia no fuso deste navegador, como `LocalDate.toEpochMillis()` no aparelho. */
export function civilToMs(date: ISODate): number {
  const { y, m, d } = parts(date)
  return new Date(y, m - 1, d).getTime()
}

export function zoneLabel(zone: ZoneRule): string {
  if (zone.kind === 'local') return 'fuso deste navegador'
  const total = Math.round(zone.ms / 60_000)
  const sign = total < 0 ? '−' : '+'
  const abs = Math.abs(total)
  return `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`
}

// ── leitura ─────────────────────────────────────────────────────────────

type Obj = Record<string, unknown>

class Reader {
  constructor(private o: Obj, private where: string) {}
  private fail(key: string, what: string): never {
    throw new BackupError(`O arquivo de backup está corrompido ou incompleto (${this.where}: ${key} ${what}).`)
  }
  has(key: string) { return this.o[key] !== undefined && this.o[key] !== null }
  int(key: string): number {
    const v = this.o[key]
    if (typeof v !== 'number' || !Number.isSafeInteger(v)) this.fail(key, 'não é um número inteiro')
    return v
  }
  intOr(key: string, def: number): number { return this.has(key) ? this.int(key) : def }
  intOrNull(key: string): number | null { return this.has(key) ? this.int(key) : null }
  str(key: string): string {
    const v = this.o[key]
    if (typeof v !== 'string') this.fail(key, 'não é um texto')
    return v
  }
  strOr(key: string, def = ''): string {
    const v = this.o[key]
    return v === undefined || v === null ? def : typeof v === 'string' ? v : String(v)
  }
  strOrNull(key: string): string | null { return this.has(key) ? this.strOr(key) : null }
  /** `optString(k).takeIf { isNotBlank() }` */
  blankToNull(key: string): string | null {
    const s = this.strOr(key)
    return s.trim() ? s : null
  }
  bool(key: string): boolean {
    const v = this.o[key]
    return v === true || v === 'true'
  }
}

function list<T>(root: Obj, key: string, map: (r: Reader, raw: Obj) => T): T[] {
  const arr = root[key]
  if (arr === undefined || arr === null) return []
  if (!Array.isArray(arr)) throw new BackupError(`O arquivo de backup está corrompido ou incompleto (${key} não é uma lista).`)
  return arr.map((item, i) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new BackupError(`O arquivo de backup está corrompido ou incompleto (${key}[${i}]).`)
    }
    return map(new Reader(item as Obj, `${key}[${i}]`), item as Obj)
  })
}

export interface BackupSummary {
  arquivo: string
  exportedAt: number
  schemaVersion: number
  zone: ZoneRule
  /** Tipos encontrados, com contagem, na ordem da prévia. */
  counts: { rotulo: string; n: number }[]
  /** Lidos e guardados sem tela na web (voltam na exportação). */
  preservados: { rotulo: string; n: number }[]
  avisos: string[]
  primeiraData: ISODate | null
  ultimaData: ISODate | null
  /** O arquivo veio da própria web (traz as origens de importação e as regras). */
  deWeb: boolean
}

export interface DecodedBackup {
  snapshot: Snapshot
  summary: BackupSummary
}

function uniqueIds(name: string, rows: { id: number | string }[]) {
  const seen = new Set<number | string>()
  for (const r of rows) {
    if (seen.has(r.id)) throw new BackupError(`O arquivo de backup está corrompido (${name}: o id ${r.id} aparece duas vezes).`)
    seen.add(r.id)
  }
}

/**
 * Lê e valida a cópia inteira antes de qualquer gravação. Recusa arquivo de versão mais nova
 * (pode ter dado que esta web não sabe guardar), lista malformada, id repetido e número que não
 * é inteiro. Relação quebrada (item apontando para fatura que não existe) vira aviso na prévia.
 */
export function decodeBackup(text: string, arquivo: string, now: number): DecodedBackup {
  let root: Obj
  try {
    root = JSON.parse(text)
  } catch {
    throw new BackupError('O arquivo não é um backup do FinAI.')
  }
  if (typeof root !== 'object' || root === null || root.format !== BACKUP_FORMAT) throw new BackupError('O arquivo não é um backup do FinAI.')
  const version = typeof root.schemaVersion === 'number' ? root.schemaVersion : -1
  if (version < 1) throw new BackupError('O arquivo de backup está incompleto.')
  if (version > SCHEMA_VERSION) {
    throw new BackupError(`Este backup foi feito numa versão mais nova do app (schema ${version}; esta web lê até ${SCHEMA_VERSION}). Atualize o FinAI Web antes de abrir.`)
  }
  const exportedAt = typeof root.exportedAt === 'number' ? root.exportedAt : 0

  // Primeiro as datas cruas, para decidir o fuso com o arquivo inteiro.
  const samples: number[] = []
  const collect = (key: string, field: string) => {
    const arr = root[key]
    if (Array.isArray(arr)) for (const o of arr) if (o && typeof o[field] === 'number') samples.push(o[field])
  }
  collect('transacoes', 'data'); collect('contas', 'vencimento'); collect('faturas', 'vencimento')
  collect('objetivos', 'prazo'); collect('dividas', 'proximoVencimento')
  const zone = inferZone(samples)
  const day = (ms: number) => msToCivil(ms, zone)
  const dayOrNull = (ms: number | null) => (ms == null ? null : day(ms))
  const web = (typeof root.web === 'object' && root.web !== null ? root.web : {}) as Obj
  const linhas = (typeof web.linhas === 'object' && web.linhas !== null ? web.linhas : {}) as Record<string, Obj>
  const metasWeb = (typeof web.metas === 'object' && web.metas !== null ? web.metas : {}) as Record<string, unknown>
  const pagamentos: Record<string, string> = {}
  if (typeof web.pagamentos === 'object' && web.pagamentos !== null) {
    for (const [k, v] of Object.entries(web.pagamentos as Obj)) if (typeof v === 'string' && v.trim()) pagamentos[k] = v
  }

  const transacoes: Transacao[] = list(root, 'transacoes', (r) => {
    const id = r.int('id')
    const extra = linhas[String(id)]
    return {
      id, data: day(r.int('data')), descricao: r.str('descricao'), valorCentavos: r.int('valorCentavos'), categoria: r.str('categoria'),
      contaOrigem: r.strOr('contaOrigem'), recorrente: r.bool('recorrente'), tipo: r.strOr('tipo', 'Gasto'), origem: r.strOr('origem', 'manual'),
      faturaId: r.intOrNull('faturaId'), extra: r.bool('extra'), rendaPrincipal: r.bool('rendaPrincipal'), compraId: r.blankToNull('compraId'),
      parcelaNumero: r.intOrNull('parcelaNumero'), parcelasTotal: r.intOrNull('parcelasTotal'), objetivoId: r.intOrNull('objetivoId'),
      contaDestino: r.blankToNull('contaDestino'), recorrenteAte: r.blankToNull('recorrenteAte'), diaRecorrencia: r.intOrNull('diaRecorrencia'),
      excecoes: r.strOr('excecoes'), serieId: r.intOrNull('serieId'), competenciaDeslocamento: r.intOr('competenciaDeslocamento', 0),
      rendaGrupo: r.blankToNull('rendaGrupo'), rendaParte: r.blankToNull('rendaParte'), rendaDivisao: r.blankToNull('rendaDivisao'),
      importacaoId: typeof extra?.importacaoId === 'string' ? extra.importacaoId : null,
      linhaChave: typeof extra?.linhaChave === 'string' ? extra.linhaChave : null,
      descricaoOriginal: typeof extra?.descricaoOriginal === 'string' ? extra.descricaoOriginal : null,
      diaUtil: typeof extra?.diaUtil === 'number' && Number.isInteger(extra.diaUtil) && extra.diaUtil >= 1 && extra.diaUtil <= 23 ? extra.diaUtil : null,
      rev: 1,
    }
  })
  const faturas: Fatura[] = list(root, 'faturas', (r) => ({
    id: r.int('id'), contaId: r.int('contaId'), referencia: r.strOr('referencia'), fechamento: dayOrNull(r.intOrNull('fechamento')),
    vencimento: day(r.int('vencimento')), rev: 1,
  }))
  const contas: Conta[] = list(root, 'contas', (r) => {
    const pagoEm = r.intOrNull('pagoEm')
    return {
      id: r.int('id'), nome: r.str('nome'), valorCentavos: r.int('valorCentavos'), vencimento: day(r.int('vencimento')),
      status: r.strOr('status', 'pendente'), tipo: r.strOr('tipo', 'a_pagar'), recorrente: r.bool('recorrente'),
      pagoEm, pagoDia: pagoEm == null ? null : msToCivil(pagoEm, zone, false), rev: 1,
      ...(pagamentos[String(r.int('id'))] ? { pagoCom: pagamentos[String(r.int('id'))] } : {}),
    }
  })
  const objetivos: Objetivo[] = list(root, 'objetivos', (r) => ({
    id: r.int('id'), tipo: r.strOr('tipo'), nome: r.str('nome'), valorAlvoCentavos: r.int('valorAlvoCentavos'),
    valorGuardadoCentavos: r.intOr('valorGuardadoCentavos', 0), prazo: day(r.int('prazo')), prioridade: r.intOr('prioridade', 0),
    descricao: r.strOr('descricao'), concluidoEm: r.intOrNull('concluidoEm'), aporteMensalCentavos: r.intOr('aporteMensalCentavos', 0),
    ...goalItemsOf(metasWeb[String(r.int('id'))]), rev: 1,
  }))
  const dividas: Divida[] = list(root, 'dividas', (r) => ({
    id: r.int('id'), nome: r.str('nome'), valorOriginalCentavos: r.intOr('valorOriginalCentavos', 0), valorAbertoCentavos: r.int('valorAbertoCentavos'),
    taxaJurosMensalBasisPoints: r.intOr('taxaJurosMensalBasisPoints', 0), parcelasRestantes: r.intOr('parcelasRestantes', 0),
    valorParcelaCentavos: r.intOr('valorParcelaCentavos', 0), parcelasTotais: r.intOr('parcelasTotais', 0),
    proximoVencimento: dayOrNull(r.intOrNull('proximoVencimento')), diaVencimento: r.intOrNull('diaVencimento'),
    quitadaEm: r.intOrNull('quitadaEm'), ajustesVencimento: r.strOr('ajustesVencimento'), rev: 1,
  }))
  const orcamentos: Orcamento[] = list(root, 'orcamentos', (r) => {
    const categoria = r.str('categoria'), mesReferencia = r.str('mesReferencia')
    return { id: `${categoria}|${mesReferencia}`, categoria, limiteMensalCentavos: r.int('limiteMensalCentavos'), mesReferencia, rev: 1 }
  })
  const assinaturas: Assinatura[] = list(root, 'assinaturas', (r) => ({
    id: r.int('id'), nome: r.str('nome'), valorCentavos: r.int('valorCentavos'), ultimoUso: r.intOrNull('ultimoUso'), status: r.strOr('status', 'ativa'), rev: 1,
  }))
  const memoria: Memoria[] = list(root, 'memoria', (r) => ({
    id: r.intOr('id', 0), texto: r.str('texto'), tipo: r.strOr('tipo', 'nota'), criadoEm: r.intOr('criadoEm', 0), origem: r.strOr('origem'), rev: 1,
  })).map((m, i) => (m.id ? m : { ...m, id: i + 1 }))
  const regras: RegraCategoria[] = list(root, 'regrasCategoria', (r) => ({ id: r.str('estabelecimento'), categoria: r.str('categoria'), rev: 1 }))
  const acompanhamentos: Acompanhamento[] = list(root, 'acompanhamentos', (r) => ({
    id: r.intOr('id', 0), tipo: r.str('tipo'), alvo: r.strOr('alvo'), alvoId: r.intOrNull('alvoId'), valorCentavos: r.intOr('valorCentavos', 0),
    descricao: r.strOr('descricao'), estado: r.strOr('estado', 'ativo'), criadoEm: r.intOr('criadoEm', 0),
    ultimaAvaliacao: r.strOrNull('ultimaAvaliacao'), ultimoResultado: r.strOrNull('ultimoResultado'), rev: 1,
  })).map((a, i) => (a.id ? a : { ...a, id: i + 1 }))

  // Sem tela na web: validados como listas e guardados como vieram.
  const preservado: Record<string, unknown> = {}
  const preservados: { rotulo: string; n: number }[] = []
  const keep = (key: string, rotulo: string) => {
    const v = root[key]
    if (v === undefined || v === null) return
    if (!Array.isArray(v)) throw new BackupError(`O arquivo de backup está corrompido ou incompleto (${key} não é uma lista).`)
    preservado[key] = v
    if (v.length) preservados.push({ rotulo, n: v.length })
  }
  keep('mensagens', 'mensagens do chat do celular')
  keep('sugestoes', 'sugestões de lançamento por notificação')
  keep('capturaApps', 'apps escolhidos para captura')
  keep('avisos', 'avisos da Caixa')
  keep('fechamentos', 'respostas de fechamento do mês')
  keep('planos', 'planos aceitos')

  for (const [name, rows] of Object.entries({ transacoes, faturas, contas, objetivos, dividas, assinaturas, orcamentos, regras })) uniqueIds(name, rows)
  for (const t of transacoes) {
    if (t.recorrenteAte != null && !isValidYm(t.recorrenteAte)) throw new BackupError(`O arquivo de backup está corrompido (transacoes: fim de série inválido em ${t.id}).`)
  }
  for (const row of [...transacoes.map((t) => t.data), ...contas.map((c) => c.vencimento)]) {
    if (!isValidDate(row)) throw new BackupError('O arquivo de backup está corrompido (data inválida).')
  }

  const avisos: string[] = []
  const contaIds = new Set(contas.map((c) => c.id)), faturaIds = new Set(faturas.map((f) => f.id)), objetivoIds = new Set(objetivos.map((o) => o.id))
  const orfas = faturas.filter((f) => !contaIds.has(f.contaId)).length
  if (orfas) avisos.push(`${orfas} fatura(s) sem a conta correspondente na Agenda: os itens ficam guardados, mas não entram no saldo.`)
  const itensOrfaos = transacoes.filter((t) => t.faturaId != null && !faturaIds.has(t.faturaId)).length
  if (itensOrfaos) avisos.push(`${itensOrfaos} item(ns) de fatura apontam para uma fatura que não está no arquivo.`)
  const aportesOrfaos = transacoes.filter((t) => t.objetivoId != null && !objetivoIds.has(t.objetivoId)).length
  if (aportesOrfaos) avisos.push(`${aportesOrfaos} aporte(s) de uma meta que não está no arquivo: continuam contando como saída.`)
  if (zone.kind === 'offset') avisos.push(`As datas foram convertidas com ${zoneLabel(zone)}, o fuso em que o aparelho gravou. Este navegador está em outro fuso.`)

  const { contasBancarias, cartoes } = readWallet(web.carteira)
  const importacoes: Importacao[] = Array.isArray(web.importacoes) ? (web.importacoes as Importacao[]).map((i) => ({ ...i, rev: 1 })) : []
  const meta = emptyMeta(now)
  meta.seq = 1
  meta.margemCentavos = typeof web.margemCentavos === 'number' && Number.isSafeInteger(web.margemCentavos) ? web.margemCentavos : DEFAULT_MARGIN_CENTS
  meta.contasBancarias = Array.isArray(web.contasBancarias) ? (web.contasBancarias as unknown[]).filter((x): x is string => typeof x === 'string') : bankAccountsOf(transacoes)
  meta.origemBackup = { exportedAt, schemaVersion: version, arquivo, importadoEm: now, fuso: zoneLabel(zone) }
  meta.preservado = Object.keys(preservado).length ? preservado : null
  const planejamento = readPlanning(web.planejamento)
  if (planejamento) meta.planejamento = planejamento

  const datas = transacoes.map((t) => t.data).sort()
  const rendas = transacoes.filter((t) => t.tipo === 'Receita' && t.recorrente && t.faturaId == null).length
  const counts = [
    { rotulo: 'lançamentos', n: transacoes.filter((t) => t.faturaId == null).length },
    { rotulo: 'rendas recorrentes', n: rendas },
    { rotulo: 'itens de fatura', n: transacoes.filter((t) => t.faturaId != null).length },
    { rotulo: 'faturas de cartão', n: faturas.length },
    { rotulo: 'contas a pagar e a receber', n: contas.length - faturas.filter((f) => contaIds.has(f.contaId)).length },
    { rotulo: 'metas', n: objetivos.length },
    { rotulo: 'dívidas', n: dividas.length },
    { rotulo: 'limites por categoria', n: orcamentos.length },
    { rotulo: 'assinaturas', n: assinaturas.length },
    { rotulo: 'fatos em "Sei sobre você"', n: memoria.length },
    { rotulo: 'regras de categoria', n: regras.length },
    { rotulo: 'acompanhamentos', n: acompanhamentos.length },
    { rotulo: 'contas com tipo', n: contasBancarias.length },
    { rotulo: 'cartões com fechamento e vencimento', n: cartoes.length },
  ].filter((c) => c.n > 0)

  return {
    snapshot: { transacoes, contas, faturas, objetivos, dividas, orcamentos, assinaturas, memoria, regras, acompanhamentos, importacoes, contasBancarias, cartoes, acoes: [], meta },
    summary: {
      arquivo, exportedAt, schemaVersion: version, zone, counts, preservados, avisos,
      primeiraData: datas[0] ?? null, ultimaData: datas[datas.length - 1] ?? null, deWeb: root.web !== undefined,
    },
  }
}

const ACCOUNT_TYPES: TipoContaBancaria[] = ['corrente', 'dinheiro', 'vale_refeicao', 'investimento']
const dayOrNull = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 31 ? v : null)
const intOrNull = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) ? v : null)

/**
 * Contas com tipo e cartões com os dias (só iOS/web, chave `web.carteira`). O Android ignora a
 * chave; ao voltar de lá sem ela, as contas e os cartões reaparecem derivados (`wallet.ts`).
 * Entrada malformada é ignorada, nunca inventada.
 */
function readWallet(raw: unknown): { contasBancarias: ContaBancaria[]; cartoes: Cartao[] } {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Obj
  const arr = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is Obj => typeof x === 'object' && x !== null) : [])
  const contasBancarias: ContaBancaria[] = []
  for (const c of arr(o.contas)) {
    const id = intOrNull(c.id), nome = typeof c.nome === 'string' ? c.nome.trim() : ''
    if (!id || !nome || contasBancarias.some((x) => x.id === id || x.nome.toLowerCase() === nome.toLowerCase())) continue
    contasBancarias.push({
      id, nome, tipo: ACCOUNT_TYPES.includes(c.tipo as TipoContaBancaria) ? (c.tipo as TipoContaBancaria) : 'corrente',
      categoriasPermitidas: Array.isArray(c.categoriasPermitidas) ? c.categoriasPermitidas.filter((x): x is string => typeof x === 'string') : [],
      diaRecarga: dayOrNull(c.diaRecarga), valorRecargaCentavos: intOrNull(c.valorRecargaCentavos), recargaId: intOrNull(c.recargaId),
      rendimentoAnualBasisPoints: intOrNull(c.rendimentoAnualBasisPoints), rev: 1,
    })
  }
  const cartoes: Cartao[] = []
  for (const c of arr(o.cartoes)) {
    const id = intOrNull(c.id), nome = typeof c.nome === 'string' ? c.nome.trim() : ''
    if (!id || !nome || cartoes.some((x) => x.id === id || x.nome.toLowerCase() === nome.toLowerCase())) continue
    const final = typeof c.final === 'string' && /^\d{4}$/.test(c.final) ? c.final : null
    cartoes.push({ id, nome, diaFechamento: dayOrNull(c.diaFechamento), diaVencimento: dayOrNull(c.diaVencimento), final, rev: 1 })
  }
  return { contasBancarias, cartoes }
}

/** Contas bancárias citadas nos lançamentos, da usada por último para a mais antiga. Cartão (item de fatura) não entra. */
export function bankAccountsOf(transacoes: Transacao[]): string[] {
  const last = new Map<string, { name: string; date: ISODate }>()
  const touch = (name: string | null, date: ISODate) => {
    const n = (name ?? '').trim()
    if (!n) return
    const k = n.toLowerCase()
    const cur = last.get(k)
    if (!cur || date > cur.date) last.set(k, { name: n, date })
  }
  for (const t of transacoes) {
    if (t.faturaId != null || t.compraId != null) continue
    touch(t.contaOrigem, t.data)
    if (t.tipo === 'Transferencia' && t.objetivoId == null) touch(t.contaDestino, t.data)
  }
  return [...last.values()].sort((a, b) => (a.date > b.date ? -1 : a.date < b.date ? 1 : 0)).map((x) => x.name)
}

// ── escrita ─────────────────────────────────────────────────────────────

const opt = <T,>(o: Obj, key: string, v: T | null | undefined) => {
  if (v !== null && v !== undefined) o[key] = v
}

/**
 * O estado no formato do Android (schema 22), mais a chave `web` com o que só existe aqui
 * (origens de importação, impressões digitais de linha, margem e contas bancárias). O Android
 * ignora chaves que não conhece. Chaves de IA nunca entram.
 */
export function encodeBackup(s: Snapshot, now: number): string {
  const ms = civilToMs
  const linhas: Record<string, Obj> = {}
  const root: Obj = {
    format: BACKUP_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now,
    transacoes: s.transacoes.map((t) => {
      const o: Obj = {
        id: t.id, data: ms(t.data), descricao: t.descricao, valorCentavos: t.valorCentavos, categoria: t.categoria, contaOrigem: t.contaOrigem,
        recorrente: t.recorrente, tipo: t.tipo, origem: t.origem,
      }
      opt(o, 'faturaId', t.faturaId)
      o.extra = t.extra
      o.rendaPrincipal = t.rendaPrincipal
      opt(o, 'compraId', t.compraId); opt(o, 'parcelaNumero', t.parcelaNumero); opt(o, 'parcelasTotal', t.parcelasTotal)
      opt(o, 'objetivoId', t.objetivoId); opt(o, 'contaDestino', t.contaDestino); opt(o, 'recorrenteAte', t.recorrenteAte)
      opt(o, 'diaRecorrencia', t.diaRecorrencia)
      o.excecoes = t.excecoes
      opt(o, 'serieId', t.serieId)
      o.competenciaDeslocamento = t.competenciaDeslocamento
      opt(o, 'rendaGrupo', t.rendaGrupo); opt(o, 'rendaParte', t.rendaParte); opt(o, 'rendaDivisao', t.rendaDivisao)
      if (t.linhaChave || t.importacaoId || t.descricaoOriginal || t.diaUtil) {
        linhas[String(t.id)] = {
          linhaChave: t.linhaChave ?? null, importacaoId: t.importacaoId ?? null, descricaoOriginal: t.descricaoOriginal ?? null,
          ...(t.diaUtil ? { diaUtil: t.diaUtil } : {}),
        }
      }
      return o
    }),
    faturas: s.faturas.map((f) => {
      const o: Obj = { id: f.id, contaId: f.contaId, referencia: f.referencia }
      opt(o, 'fechamento', f.fechamento ? ms(f.fechamento) : null)
      o.vencimento = ms(f.vencimento)
      return o
    }),
    contas: s.contas.map((c) => {
      const o: Obj = { id: c.id, nome: c.nome, valorCentavos: c.valorCentavos, vencimento: ms(c.vencimento), status: c.status, tipo: c.tipo, recorrente: c.recorrente }
      opt(o, 'pagoEm', c.pagoEm ?? (c.pagoDia ? ms(c.pagoDia) : null))
      return o
    }),
    objetivos: s.objetivos.map((g) => {
      const o: Obj = {
        id: g.id, tipo: g.tipo, nome: g.nome, valorAlvoCentavos: g.valorAlvoCentavos, valorGuardadoCentavos: g.valorGuardadoCentavos,
        prazo: ms(g.prazo), prioridade: g.prioridade, descricao: g.descricao,
      }
      opt(o, 'concluidoEm', g.concluidoEm)
      o.aporteMensalCentavos = g.aporteMensalCentavos
      return o
    }),
    dividas: s.dividas.map((d) => {
      const o: Obj = {
        id: d.id, nome: d.nome, valorOriginalCentavos: d.valorOriginalCentavos, valorAbertoCentavos: d.valorAbertoCentavos,
        taxaJurosMensalBasisPoints: d.taxaJurosMensalBasisPoints, parcelasRestantes: d.parcelasRestantes,
        valorParcelaCentavos: d.valorParcelaCentavos, parcelasTotais: d.parcelasTotais,
      }
      opt(o, 'proximoVencimento', d.proximoVencimento ? ms(d.proximoVencimento) : null)
      opt(o, 'diaVencimento', d.diaVencimento); opt(o, 'quitadaEm', d.quitadaEm)
      o.ajustesVencimento = d.ajustesVencimento
      return o
    }),
    orcamentos: s.orcamentos.map((o) => ({ categoria: o.categoria, limiteMensalCentavos: o.limiteMensalCentavos, mesReferencia: o.mesReferencia })),
    assinaturas: s.assinaturas.map((a) => {
      const o: Obj = { id: a.id, nome: a.nome, valorCentavos: a.valorCentavos }
      opt(o, 'ultimoUso', a.ultimoUso)
      o.status = a.status
      return o
    }),
    mensagens: [], sugestoes: [], capturaApps: [], avisos: [],
    memoria: s.memoria.map((m) => ({ id: m.id, texto: m.texto, tipo: m.tipo, criadoEm: m.criadoEm, origem: m.origem })),
    regrasCategoria: s.regras.map((r) => ({ estabelecimento: r.id, categoria: r.categoria })),
    fechamentos: [],
    acompanhamentos: s.acompanhamentos.map((a) => {
      const o: Obj = { id: a.id, tipo: a.tipo, alvo: a.alvo }
      opt(o, 'alvoId', a.alvoId)
      Object.assign(o, { valorCentavos: a.valorCentavos, descricao: a.descricao, estado: a.estado, criadoEm: a.criadoEm })
      opt(o, 'ultimaAvaliacao', a.ultimaAvaliacao); opt(o, 'ultimoResultado', a.ultimoResultado)
      return o
    }),
    planos: [],
  }
  // O que veio do celular e não tem tela aqui volta como veio.
  for (const [key, value] of Object.entries(s.meta.preservado ?? {})) root[key] = value
  root.web = {
    versao: 1,
    margemCentavos: s.meta.margemCentavos,
    contasBancarias: s.meta.contasBancarias,
    importacoes: s.importacoes.map(({ rev: _rev, ...rest }) => rest),
    linhas,
    carteira: {
      contas: s.contasBancarias.map(({ rev: _rev, ...rest }) => rest),
      cartoes: s.cartoes.map(({ rev: _rev, ...rest }) => rest),
    },
    pagamentos: Object.fromEntries(s.contas.filter((c) => c.pagoCom).map((c) => [String(c.id), c.pagoCom])),
    metas: Object.fromEntries(s.objetivos.filter((g) => g.itens?.length).map((g) => [String(g.id), { itens: g.itens }])),
  }
  // Só quem mudou a divisão dos aportes leva a chave: os backups de antes não mudam.
  if (s.meta.planejamento) (root.web as Record<string, unknown>).planejamento = s.meta.planejamento
  return JSON.stringify(root, null, 2)
}

/** Itens de uma meta (só iOS/web, chave `web.metas`): o que não for um item válido fica de fora. */
function goalItemsOf(raw: unknown): { itens?: ItemMeta[] } {
  const itens = readGoalItems(raw)
  return itens ? { itens } : {}
}

function readGoalItems(raw: unknown): ItemMeta[] | null {
  const list = raw && typeof raw === 'object' ? (raw as { itens?: unknown }).itens : null
  if (!Array.isArray(list)) return null
  const itens = list.filter((i): i is ItemMeta => !!i && typeof i === 'object' && typeof (i as ItemMeta).nome === 'string'
    && Number.isSafeInteger((i as ItemMeta).valorCentavos))
    .map((i, n) => ({ id: typeof i.id === 'string' && i.id ? i.id : `item-${n + 1}`, nome: i.nome, valorCentavos: i.valorCentavos, feito: i.feito === true }))
  return itens.length ? itens : null
}
