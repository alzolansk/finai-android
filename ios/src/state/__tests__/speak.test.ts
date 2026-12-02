import { speakMoney } from '../../speak'

describe('valores para o VoiceOver', () => {
  it('lê os reais por extenso dentro de uma frase', () => {
    expect(speakMoney('Livre: R$ 1.234,56 até 6/12')).toBe('Livre: mil duzentos e trinta e quatro reais e cinquenta e seis centavos até 6/12')
    expect(speakMoney('− R$ 300,00')).toBe('menos trezentos reais')
    expect(speakMoney('R$ 1.220')).toBe('mil duzentos e vinte reais')
  })
  it('com valores ocultos diz "valor oculto"', () => {
    expect(speakMoney('Saldo R$ 50,00', true)).toBe('Saldo valor oculto')
  })
})
