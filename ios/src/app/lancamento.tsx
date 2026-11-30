/**
 * Detalhe de um lançamento (Fase 6): o que ele é, e as ações. Editar e Duplicar abrem o "Novo
 * lançamento" preenchido; mudar categoria pode ensinar a regra para os parecidos; excluir mostra
 * antes o efeito no livre. Série pede o alcance (só esta ou esta e as próximas).
 */
import { router, useLocalSearchParams } from 'expo-router'
import { useMemo, useState } from 'react'
import { Switch, View } from 'react-native'

import { deleteEntry, learnCategory, recategorize } from '@data/commands'
import type { Draft } from '@data/draft'
import { fullDate, ymLong, ymOf, type YM } from '@domain/civil'
import { brl } from '@domain/money'
import { isGoalContribution, isRecurringSeries, type EditScope } from '@domain/series'
import { entryKind, occurrence, purchaseItems, withoutParcel } from '@domain/transactions'
import { CATEGORIAS, DEBT_PAYMENT_ORIGIN, TIPO } from '@domain/types'

import { Badge, Button, Divider, EmptyState, HeroAmount, Panel, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { Notice } from '@/components/form'
import { Sheet } from '@/components/sheet'
import { listRow } from '@/components/transactions'
import { FreeEffect, useWrite } from '@/components/wallet'
import { useApp } from '@/state/app'
import { useColors } from '@/theme/theme'

const SCOPES = ['Só esta', 'Esta e as próximas'] as const
const PURCHASE_SCOPES = ['A compra inteira', 'Só esta parcela'] as const
const scopeOf = (s: (typeof SCOPES)[number]): EditScope => (s === 'Só esta' ? 'so_esta' : 'esta_e_proximas')
type Mode = 'ver' | 'categoria' | 'excluir'

export default function Lancamento() {
  const { id, mes } = useLocalSearchParams<{ id?: string; mes?: string }>()
  const snapshot = useApp((s) => s.snapshot)
  const stored = snapshot.transacoes.find((t) => String(t.id) === id) ?? null
  const month = (mes ?? (stored ? ymOf(stored.data) : '')) as YM
  const item = useMemo(() => (stored ? occurrence(snapshot, stored.id, month) : null), [snapshot, stored, month])
  const [mode, setMode] = useState<Mode>('ver')
  const [scope, setScope] = useState<(typeof SCOPES)[number]>('Só esta')
  const [category, setCategory] = useState(item?.categoria ?? CATEGORIAS[0])
  const [learn, setLearn] = useState(true)
  const [purchaseScope, setPurchaseScope] = useState<(typeof PURCHASE_SCOPES)[number]>('A compra inteira')
  const { busy, error, write } = useWrite()
  const c = useColors()

  if (!stored || !item) return <Sheet title="Lançamento" size="medium"><EmptyState text="Esse lançamento não existe mais" /></Sheet>

  const series = isRecurringSeries(stored)
  const goal = isGoalContribution(stored)
  const debt = stored.origem === DEBT_PAYMENT_ORIGIN
  const card = stored.faturaId != null
  const fatura = card ? snapshot.faturas.find((f) => f.id === stored.faturaId) ?? null : null
  // Compra parcelada: as parcelas andam juntas (categoria e exclusão da compra inteira).
  const items = purchaseItems(snapshot, stored.compraId)
  const purchase = items.length > 1 ? { items, total: items.reduce((a, t) => a + t.valorCentavos, 0) } : null
  const whole = !!purchase && purchaseScope === 'A compra inteira'
  const editable = !goal && !debt
  const row = listRow({ key: '', t: item, month, series, imported: !!stored.importacaoId || stored.origem === 'importado', card, cents: 0, compra: null })
  const signed = purchase ? -purchase.total : item.tipo === TIPO.Gasto || item.tipo === TIPO.Transferencia ? -item.valorCentavos : item.valorCentavos
  const deleteRun = (d: Draft) => {
    if (whole) for (const t of purchase!.items) deleteEntry(d, { id: t.id })
    else deleteEntry(d, { id: stored.id, rev: stored.rev, month, scope: series ? scopeOf(scope) : null })
  }
  const categoryRun = (d: Draft) => {
    const targets = purchase ? purchase.items : [stored]
    for (const t of targets) recategorize(d, { id: t.id, rev: t.id === stored.id ? stored.rev : undefined, month, scope: series ? scopeOf(scope) : null, categoria: category, aprender: false })
    if (learn) learnCategory(d, item.descricao, category)
  }
  const open = (param: 'editar' | 'duplicar') => router.replace({ pathname: '/lancar', params: { [param]: String(stored.id), mes: month } })

  return (
    <Sheet title="Lançamento" size="large">
      <Panel style={{ gap: 6 }}>
        <Txt t="label" color="textSecondary">{entryKind(item).toUpperCase()}</Txt>
        <Txt t="title">{purchase ? withoutParcel(item.descricao) : item.descricao}</Txt>
        <HeroAmount cents={signed} color={item.tipo === TIPO.Receita ? 'income' : 'textPrimary'} />
        {row.badges.length ? <View style={{ flexDirection: 'row', gap: 4, flexWrap: 'wrap' }}>{row.badges.map((b) => <Badge key={b} label={b} />)}</View> : null}
        <Divider />
        <Line label="Data" value={fullDate(item.data)} />
        {item.tipo === TIPO.Gasto ? <Line label="Categoria" value={item.categoria} /> : null}
        <Line label={item.tipo === TIPO.Receita ? 'Entrou em' : item.tipo === TIPO.Transferencia ? 'De → para' : card ? 'Cartão' : 'Pago com'}
          value={item.tipo === TIPO.Transferencia && item.contaDestino ? `${item.contaOrigem} → ${item.contaDestino}` : item.contaOrigem} />
        {purchase ? <Line label="Parcelas" value={`${purchase.items.length}x de cerca de ${brl(Math.trunc(purchase.total / purchase.items.length))}; esta é a ${stored.parcelaNumero}ª`} /> : null}
        {fatura ? <Line label="Fatura" value={`${purchase ? 'desta parcela ' : ''}vence ${fullDate(fatura.vencimento)}`} /> : null}
        {series ? <Line label="Repete" value={`todo mês desde ${ymLong(ymOf(stored.data))}${stored.recorrenteAte ? ` até ${ymLong(stored.recorrenteAte)}` : ''}`} /> : null}
        {stored.descricaoOriginal && stored.descricaoOriginal !== item.descricao ? <Line label="No arquivo" value={stored.descricaoOriginal} /> : null}
      </Panel>

      {purchase && mode === 'categoria' ? <Txt t="small" color="textSecondary">A nova categoria vale para as {purchase.items.length} parcelas.</Txt> : null}
      {goal ? <Notice tone="info" text="Aporte em meta: para corrigir, exclua e registre de novo em Planejar › Metas." /> : null}
      {debt ? <Notice tone="info" text="Pagamento de parcela: para corrigir, exclua e pague de novo." /> : null}

      {series && mode !== 'ver' ? (
        <Panel style={{ gap: 6 }}>
          <Txt t="smallStrong">Vale para</Txt>
          <Choices label="Alcance da mudança" options={SCOPES} selected={scope} onChange={setScope} segmented />
          <Txt t="small" color="textSecondary">
            {scope === 'Só esta' ? `Só ${ymLong(month)} muda; os outros meses ficam como estão.` : `De ${ymLong(month)} em diante; os meses anteriores ficam como foram.`}
          </Txt>
        </Panel>
      ) : null}

      {mode === 'categoria' ? (
        <Panel style={{ gap: 10 }}>
          <Txt t="smallStrong">Nova categoria</Txt>
          <Choices label="Categoria" options={CATEGORIAS} selected={category} onChange={setCategory} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Txt t="support" style={{ flex: 1 }}>Lançamentos parecidos passam a usar esta categoria</Txt>
            <Switch value={learn} onValueChange={setLearn} trackColor={{ true: c.iris }} accessibilityLabel="Lançamentos parecidos passam a usar esta categoria" />
          </View>
          {error ? <Notice text={error} /> : null}
          <Button primary label={`Mudar para ${category}`} disabled={busy || category === item.categoria} onPress={() => void write({
            tipo: 'mudar_categoria', resumo: `${item.descricao}: categoria ${category}`,
            run: categoryRun,
          })} />
          <Button label="Voltar" onPress={() => setMode('ver')} />
        </Panel>
      ) : mode === 'excluir' ? (
        <Panel style={{ gap: 10 }}>
          <Txt t="smallStrong">Excluir este lançamento?</Txt>
          {purchase ? (
            <>
              <Choices label="O que excluir" options={PURCHASE_SCOPES} selected={purchaseScope} onChange={setPurchaseScope} segmented />
              <Txt t="small" color="textSecondary">{whole ? `As ${purchase.items.length} parcelas saem das faturas.` : 'Só esta parcela sai da fatura; as outras ficam.'}</Txt>
            </>
          ) : null}
          <FreeEffect run={deleteRun} />
          {error ? <Notice text={error} /> : null}
          <Button primary label={series ? (scope === 'Só esta' ? `Excluir ${ymLong(month)}` : `Excluir de ${ymLong(month)} em diante`) : whole ? 'Excluir a compra' : 'Excluir'}
            disabled={busy} onPress={() => void write({ tipo: 'excluir_lancamento', resumo: `${item.descricao} excluído`, run: deleteRun })} />
          <Button label="Voltar" onPress={() => setMode('ver')} />
        </Panel>
      ) : (
        <View style={{ gap: 8 }}>
          {editable && !purchase ? <Button primary label="Editar" onPress={() => open('editar')} /> : null}
          {purchase ? <Txt t="small" color="textSecondary">Para mudar o valor ou o número de parcelas, exclua a compra e lance de novo (ou use Duplicar).</Txt> : null}
          {editable && item.tipo === TIPO.Gasto ? <Button label="Mudar categoria" onPress={() => { setCategory(item.categoria); setMode('categoria') }} /> : null}
          {editable && item.tipo !== TIPO.Ajuste ? <Button label="Duplicar" onPress={() => open('duplicar')} /> : null}
          <Button label="Excluir" onPress={() => setMode('excluir')} />
        </View>
      )}
    </Sheet>
  )
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Txt t="support" color="textSecondary" style={{ width: 92 }}>{label}</Txt>
      <Txt t="support" style={{ flex: 1 }}>{value}</Txt>
    </View>
  )
}

