import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { importInvoice } from '../src/data/commands'
import { Store, newId } from '../src/data/store'
import { analyzeImport, contentKey, type ImportItem } from '../src/domain/importer/analyze'
import { parseSpreadsheet, readCsv, readXlsx, type ParseResult } from '../src/domain/importer/parse'
import { novaTransacao } from '../src/domain/types'

export const SAMPLES = join(__dirname, '..', '..', 'samples')
export const REF = '2026-04-01'
export const csvText = () => readFileSync(join(SAMPLES, 'fatura-exemplo.csv'), 'utf8')
export const parseCsv = (text = csvText()) => parseSpreadsheet(readCsv(text), REF)
export const parseXlsx = () => parseSpreadsheet(readXlsx(new Uint8Array(readFileSync(join(SAMPLES, 'fatura-exemplo.xlsx')))), REF)

let n = 0
/** Cada teste num banco próprio (fake-indexeddb). */
export async function freshStore(): Promise<Store> {
  const prefix = `teste-${n++}`
  ;(Store as unknown as { dbName: (s: string) => string }).dbName = (s) => `${prefix}-${s}`
  const store = new Store()
  await store.open('pessoal')
  return store
}

export async function confirmImport(
  store: Store, parse: ParseResult, arquivo: string, formato: string, edit: (items: ImportItem[]) => ImportItem[] = (i) => i,
) {
  const s = store.snapshot
  const itens = edit(analyzeImport(parse, s.transacoes, s.regras, 'Nubank'))
  const acaoId = newId()
  const done = await store.commit({
    id: acaoId, tipo: 'importar_fatura', origem: 'importacao', resumo: `Importação de ${arquivo}`,
    run: (d) => importInvoice(d, {
      importacaoId: newId(), acaoId, arquivo, formato, conteudoChave: contentKey(parse.entries), cartao: 'Nubank', vencimento: '2026-04-10',
      fechamento: null, itens, contaPrevistaId: null,
    }),
  })
  return { itens, acaoId, saved: done.result!.saved }
}

/** Base mínima: salário recorrente no dia 5, um gasto e duas metas. */
export async function seed(store: Store) {
  await store.commit({
    id: newId(), tipo: 'seed', origem: 'tela', resumo: 'seed',
    run: (d) => {
      d.s.meta.contasBancarias = ['Nubank']
      d.put('transacoes', novaTransacao({ data: '2026-01-05', descricao: 'Salário', valorCentavos: 500_000, categoria: 'Renda', contaOrigem: 'Nubank', tipo: 'Receita', recorrente: true, rendaPrincipal: true, diaRecorrencia: 5 }))
      d.put('transacoes', novaTransacao({ data: '2026-03-10', descricao: 'Mercado Central', valorCentavos: 20_000, categoria: 'Alimentação', contaOrigem: 'Nubank' }))
      d.put('transacoes', novaTransacao({ data: '2026-03-12', descricao: 'Uber', valorCentavos: 3_000, categoria: 'Transporte', contaOrigem: 'Nubank' }))
      d.put('transacoes', novaTransacao({ data: '2026-02-10', descricao: 'Internet', valorCentavos: 10_000, categoria: 'Moradia', contaOrigem: 'Nubank', recorrente: true }))
      d.put('objetivos', { id: 0, tipo: 'meta', nome: 'Reserva', valorAlvoCentavos: 1_000_000, valorGuardadoCentavos: 0, prazo: '2027-12-01', prioridade: 1, descricao: '', concluidoEm: null, aporteMensalCentavos: 0, rev: 0 })
    },
  })
}
