/**
 * Nova dívida ou editar uma (Fase 8), como aparece no contrato: "24x de R$ 550, já paguei 5, vence
 * dia 10". Restantes e saldo saem do contrato (`saveDebt`, porta do `DebtEntry` do Android); o
 * saldo pode ser informado à mão. Sem parcelas, é só o saldo e os juros. O fim previsto aparece
 * antes de salvar.
 */
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import { dateIn } from '@agent/interpret'
import { deleteDebt, saveDebt, type DebtInput } from '@data/commands'
import { clone, Draft } from '@data/draft'
import { dm, dmy } from '@domain/civil'
import { debtEnd } from '@domain/goals'
import { brl, moneyInput, parseMoney } from '@domain/money'

import { Button, Panel, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { Field, Notice } from '@/components/form'
import { Sheet } from '@/components/sheet'
import { useWrite } from '@/components/wallet'
import { useApp } from '@/state/app'
import { useToday } from '@/state/finance'

const KINDS = ['Parcelada', 'Sem parcelas'] as const
const SUGGESTIONS = ['Empréstimo', 'Financiamento', 'Cartão de crédito', 'Cheque especial', 'Consignado']

const parseRate = (text: string): number | null => {
  const t = text.replace('%', '').replace(',', '.').trim()
  if (!t) return 0
  const v = Number(t)
  return Number.isFinite(v) && v >= 0 && v <= 100 ? Math.round(v * 100) : null
}

export default function Divida() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  const snapshot = useApp((s) => s.snapshot)
  const today = useToday()
  const debt = snapshot.dividas.find((d) => String(d.id) === id) ?? null
  const contrato = debt ? debt.parcelasTotais > 0 : true
  const [nome, setNome] = useState(debt?.nome ?? '')
  const [kind, setKind] = useState<(typeof KINDS)[number]>(contrato ? KINDS[0] : KINDS[1])
  const [valor, setValor] = useState(debt ? moneyInput(contrato ? debt.valorParcelaCentavos : debt.valorAbertoCentavos) : '')
  const [total, setTotal] = useState(debt?.parcelasTotais ? String(debt.parcelasTotais) : '')
  const [pagas, setPagas] = useState(debt?.parcelasTotais ? String(debt.parcelasTotais - debt.parcelasRestantes) : '0')
  const [venc, setVenc] = useState(debt?.proximoVencimento ? dmy(debt.proximoVencimento) : '')
  const [taxa, setTaxa] = useState(debt?.taxaJurosMensalBasisPoints ? (debt.taxaJurosMensalBasisPoints / 100).toLocaleString('pt-BR') : '')
  const [saldo, setSaldo] = useState(debt && contrato ? moneyInput(debt.valorAbertoCentavos) : '')
  const [typing, setTyping] = useState(false)
  const { busy, error, write } = useWrite()
  const focus = { onFocus: () => setTyping(true), onBlur: () => setTyping(false) }
  const parcelada = kind === KINDS[0]

  const proximo = dateIn(venc, today)
  const rate = parseRate(taxa)
  const input: DebtInput | null = (() => {
    const v = parseMoney(valor)
    if (!nome.trim() || v == null || v <= 0 || rate == null) return null
    const saldoCents = saldo.trim() ? parseMoney(saldo) : null
    return {
      id: debt?.id, rev: debt?.rev, nome, parcelada, valorCentavos: v, total: Number(total), pagas: Number(pagas || '0'),
      proximoVencimento: proximo, taxaBasisPoints: rate, saldoCentavos: saldoCents,
    }
  })()
  // A prévia do fim: o comando roda numa cópia, nada é gravado.
  const previewed = (() => {
    if (!input) return null
    try {
      const d = new Draft(clone(snapshot), 0)
      const saved = saveDebt(d, input)
      return { end: debtEnd(saved, today), saved, error: null }
    } catch (e) {
      return { end: null, saved: null, error: e instanceof Error ? e.message : String(e) }
    }
  })()

  return (
    <Sheet title={debt ? 'Editar dívida' : 'Nova dívida'} size="large" keyboardFocused={typing}>
      <Panel style={{ gap: 10 }}>
        <Field label="Nome" value={nome} onChangeText={setNome} placeholder={`Ex.: ${SUGGESTIONS[0]}`} maxLength={40} returnKeyType="done" {...focus} />
        {!debt ? <Choices label="Sugestões de nome" options={SUGGESTIONS} selected={nome as never} onChange={setNome} /> : null}
        <Choices label="Tipo de dívida" options={KINDS} selected={kind} onChange={setKind} segmented />
        {parcelada ? (
          <>
            <Field label="Valor da parcela" value={valor} onChangeText={setValor} placeholder="R$ 0,00" keyboardType="decimal-pad" {...focus} />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}><Field label="Parcelas no total" value={total} onChangeText={setTotal} placeholder="24" keyboardType="number-pad" maxLength={3} {...focus} /></View>
              <View style={{ flex: 1 }}><Field label="Já pagas" value={pagas} onChangeText={setPagas} placeholder="0" keyboardType="number-pad" maxLength={3} {...focus} /></View>
            </View>
            <Field label="Próximo vencimento (dd/mm ou dd/mm/aaaa)" value={venc} onChangeText={setVenc} placeholder="Ex.: 10/12" keyboardType="numbers-and-punctuation" {...focus}
              hint={proximo ? `Vence em ${dm(proximo)}; as próximas, no mesmo dia de cada mês.` : undefined} />
            <Field label="Saldo devedor (opcional)" value={saldo} onChangeText={setSaldo} placeholder="Parcelas que faltam × valor" keyboardType="decimal-pad" {...focus}
              hint="Em branco, o saldo é o que falta pagar em parcelas." />
          </>
        ) : (
          <Field label="Saldo em aberto" value={valor} onChangeText={setValor} placeholder="R$ 0,00" keyboardType="decimal-pad" {...focus} />
        )}
        <Field label="Juros ao mês (%)" value={taxa} onChangeText={setTaxa} placeholder="Ex.: 2,5 (em branco se não souber)" keyboardType="decimal-pad" {...focus}
          hint="Com os juros, o app ordena da mais cara para a mais barata e sugere antecipar a cara." />
      </Panel>

      {previewed?.saved && previewed.end ? (
        <Panel style={{ gap: 4 }}>
          <Txt t="support" financial>
            {previewed.saved.parcelasRestantes > 0 ? `${previewed.saved.parcelasRestantes} parcelas de ${brl(previewed.saved.valorParcelaCentavos)}, saldo de ${brl(previewed.saved.valorAbertoCentavos)}.` : `Saldo de ${brl(previewed.saved.valorAbertoCentavos)}.`}
          </Txt>
          <Txt t="small" color={previewed.end.kind === 'sem_fim' ? 'warning' : 'textSecondary'}>
            {previewed.end.kind === 'sem_fim' ? 'Sem parcela, ou com parcela menor que os juros, a dívida não tem fim previsto.'
              : previewed.end.date ? `${previewed.end.kind === 'contrato' ? 'Última parcela em' : 'Fim previsto em'} ${dmy(previewed.end.date)}.` : ''}
          </Txt>
        </Panel>
      ) : null}
      {previewed?.error ? <Notice tone="warn" text={previewed.error} /> : null}
      {error ? <Notice text={error} /> : null}
      <Button primary disabled={busy || !input || !!previewed?.error} label={debt ? 'Salvar dívida' : 'Cadastrar dívida'} onPress={() => input && void write({
        tipo: debt ? 'editar_divida' : 'nova_divida', resumo: debt ? `Dívida ${nome.trim()} atualizada` : `Dívida cadastrada: ${nome.trim()}`,
        run: (d) => saveDebt(d, input),
      }, () => router.back())} />
      {debt ? (
        <>
          <Button label="Excluir dívida" disabled={busy} onPress={() => void write({
            tipo: 'excluir_divida', resumo: `Dívida ${debt.nome} excluída`, run: (d) => deleteDebt(d, debt.id, debt.rev),
          }, () => router.back())} />
          <Txt t="small" color="textMuted">Excluir tira as parcelas futuras da Agenda. Os pagamentos já registrados ficam como gastos.</Txt>
        </>
      ) : null}
    </Sheet>
  )
}
