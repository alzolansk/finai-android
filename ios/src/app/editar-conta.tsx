/**
 * Nova conta ou editar uma: nome, tipo (corrente, dinheiro, vale-refeição, investimento),
 * categorias e recarga do vale, rendimento informativo do investimento. Os textos digitados ficam
 * como estão e só viram número ao salvar (nunca reescritos a cada tecla).
 */
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import { deleteAccount, saveAccount } from '@data/commands'
import { dm } from '@domain/civil'
import { moneyInput, parseMoney } from '@domain/money'
import { CATEGORIAS, type TipoContaBancaria } from '@domain/types'
import { ACCOUNT_TYPES, findAccount, nextRecharge, VR_DEFAULT_CATEGORIES } from '@domain/wallet'

import { Button, Panel, Txt } from '@/components/base'
import { Choices, MultiChoices } from '@/components/controls'
import { Field, Notice } from '@/components/form'
import { Sheet } from '@/components/sheet'
import { closeSheet, useWrite } from '@/components/wallet'
import { useApp } from '@/state/app'
import { useToday } from '@/state/finance'

const LABELS = ACCOUNT_TYPES.map((t) => t.rotulo)
const HINT: Record<TipoContaBancaria, string> = {
  corrente: 'Entra no saldo em conta e no livre.',
  dinheiro: 'Dinheiro na carteira: entra no saldo em conta e no livre.',
  vale_refeicao: 'Fica fora do livre e só paga as categorias marcadas. A recarga entra todo mês na própria conta.',
  investimento: 'Reserva: fica fora do saldo em conta e do livre. Aporte e resgate são transferências.',
}

const parsePercent = (text: string): number | null => {
  const n = Number(text.replace('%', '').replace(',', '.').trim())
  return text.trim() && Number.isFinite(n) ? Math.round(n * 100) : null
}

export default function EditarConta() {
  const { nome: param } = useLocalSearchParams<{ nome?: string }>()
  const snapshot = useApp((s) => s.snapshot)
  const today = useToday()
  const existing = param ? findAccount(snapshot, param) : null
  const [nome, setNome] = useState(existing?.nome ?? '')
  const [tipo, setTipo] = useState<TipoContaBancaria>(existing?.tipo ?? 'corrente')
  const [categorias, setCategorias] = useState<string[]>(existing?.categoriasPermitidas.length ? existing.categoriasPermitidas : VR_DEFAULT_CATEGORIES)
  const [dia, setDia] = useState(existing?.diaRecarga ? String(existing.diaRecarga) : '')
  const [valor, setValor] = useState(existing?.valorRecargaCentavos ? moneyInput(existing.valorRecargaCentavos) : '')
  const [taxa, setTaxa] = useState(existing?.rendimentoAnualBasisPoints != null ? (existing.rendimentoAnualBasisPoints / 100).toLocaleString('pt-BR') : '')
  const [typing, setTyping] = useState(false)
  const { busy, error, write, setError } = useWrite()
  const focus = { onFocus: () => setTyping(true), onBlur: () => setTyping(false) }
  const renamed = existing != null && existing.nome !== nome.trim()

  const save = () => {
    const diaN = dia.trim() ? Number(dia) : null
    const valorN = valor.trim() ? parseMoney(valor) : null
    if (valor.trim() && valorN == null) return setError('O valor da recarga não é um valor válido.')
    const bp = parsePercent(taxa)
    if (taxa.trim() && bp == null) return setError('O rendimento não é um número válido (ex.: 10,5).')
    void write({
      tipo: existing ? 'editar_conta' : 'nova_conta', resumo: existing ? `Conta ${nome.trim()} atualizada` : `Conta ${nome.trim()} criada`,
      run: (d) => saveAccount(d, {
        nomeAtual: existing?.nome ?? null, rev: existing?.id ? existing.rev : null, nome, tipo, categoriasPermitidas: categorias,
        diaRecarga: diaN, valorRecargaCentavos: valorN, rendimentoAnualBasisPoints: bp,
      }, today),
    }, renamed ? () => router.dismissTo('/carteira') : closeSheet)
  }

  return (
    <Sheet title={existing ? 'Editar conta' : 'Nova conta'} size="large" keyboardFocused={typing}>
      <Panel style={{ gap: 10 }}>
        <Field label="Nome" value={nome} onChangeText={setNome} placeholder="Ex.: Nubank" maxLength={40} returnKeyType="done" {...focus}
          hint={existing && renamed ? 'O nome novo vale também para os lançamentos que já usam esta conta.' : undefined} />
        <Txt t="smallStrong" color="textSecondary">Tipo</Txt>
        <Choices label="Tipo da conta" options={LABELS} selected={ACCOUNT_TYPES.find((t) => t.tipo === tipo)!.rotulo}
          onChange={(label) => setTipo(ACCOUNT_TYPES.find((t) => t.rotulo === label)!.tipo)} />
        <Txt t="small" color="textSecondary">{HINT[tipo]}</Txt>
      </Panel>

      {tipo === 'vale_refeicao' ? (
        <Panel style={{ gap: 10 }}>
          <Txt t="smallStrong" color="textSecondary">Pode pagar</Txt>
          <MultiChoices label="Categorias que o vale paga" options={CATEGORIAS} selected={categorias} onChange={setCategorias} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Field label="Dia da recarga" value={dia} onChangeText={setDia} placeholder="1" keyboardType="number-pad" maxLength={2} {...focus} />
            </View>
            <View style={{ flex: 2 }}>
              <Field label="Valor da recarga" value={valor} onChangeText={setValor} placeholder="R$ 0,00" keyboardType="decimal-pad" {...focus} />
            </View>
          </View>
          <Txt t="small" color="textMuted">
            {Number(dia) >= 1 && Number(dia) <= 31 ? `A primeira recarga entra em ${dm(nextRecharge(Number(dia), today))}. ` : ''}
            Em branco, o vale fica sem recarga automática.
          </Txt>
        </Panel>
      ) : null}

      {tipo === 'investimento' ? (
        <Panel style={{ gap: 10 }}>
          <Field label="Rendimento ao ano (%)" value={taxa} onChangeText={setTaxa} placeholder="Ex.: 10,5" keyboardType="decimal-pad" {...focus}
            hint="Só para estimar quanto rende por mês. O app não consulta taxa na internet." />
        </Panel>
      ) : null}

      {error ? <Notice text={error} /> : null}
      <Button primary disabled={busy || !nome.trim()} label={existing ? 'Salvar conta' : 'Criar conta'} onPress={save} />
      {existing ? (
        <Button label="Tirar da Carteira" disabled={busy} onPress={() => void write({
          tipo: 'apagar_conta', resumo: `Conta ${existing.nome} removida`, run: (d) => deleteAccount(d, existing.nome),
        }, () => router.dismissTo('/carteira'))} />
      ) : null}
    </Sheet>
  )
}
