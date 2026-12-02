import { novaTransacao, emptySnapshot } from '@domain/types'

import { copiesToDelete, dailyName, dateOfName, KEEP_COPIES, shouldWrite } from '../auto-backup-rules'

describe('backup automático', () => {
  it('um arquivo por dia, com a data no nome', () => {
    expect(dailyName('2026-12-02')).toBe('finai-backup-2026-12-02.json')
    expect(dateOfName('finai-backup-2026-12-02.json')).toBe('2026-12-02')
    expect(dateOfName('finai-backup-2026-12-02.json.tmp')).toBeNull()
    expect(dateOfName('outro.json')).toBeNull()
  })

  it('ficam as 7 mais recentes; arquivo de outro nome não é apagado', () => {
    const names = Array.from({ length: 10 }, (_, i) => dailyName(`2026-11-${String(20 + i).padStart(2, '0')}`))
    const gone = copiesToDelete([...names, 'meu-arquivo.json'])
    expect(gone).toEqual([dailyName('2026-11-22'), dailyName('2026-11-21'), dailyName('2026-11-20')])
    expect(names.length - gone.length).toBe(KEEP_COPIES)
  })

  it('app vazio e demonstração não gravam', () => {
    const empty = emptySnapshot(0)
    expect(shouldWrite(empty, 'pessoal')).toBe(false)
    const full = emptySnapshot(0)
    full.transacoes = [novaTransacao({ id: 1, data: '2026-12-01', descricao: 'x', valorCentavos: 100, categoria: 'Outros', contaOrigem: 'Nubank', rev: 1 })]
    expect(shouldWrite(full, 'pessoal')).toBe(true)
    expect(shouldWrite(full, 'demo')).toBe(false)
  })
})
