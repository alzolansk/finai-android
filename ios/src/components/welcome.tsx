/**
 * Primeiro uso (base pessoal vazia): importar o backup do Android, começar do zero (renda
 * principal, conta, margem) ou ver a demonstração, que fica num espaço separado.
 */
import { useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { initialSetup } from '@data/commands'
import { BackupError, type DecodedBackup } from '@domain/backup'
import { ymAdd, ymAtDay, ymOf, type ISODate } from '@domain/civil'
import { brl, parseMoney } from '@domain/money'
import { DEFAULT_MARGIN_CENTS } from '@domain/types'

import { Button, Icon, icons, Panel, Txt, type IconName } from '@/components/base'
import { BackupPreview } from '@/components/backup'
import { Field, Notice } from '@/components/form'
import { MotionPressable } from '@/components/motion'
import { pickBackup } from '@/data/backup-files'
import { errorMessage, useApp } from '@/state/app'
import { useToday } from '@/state/finance'
import { useColors, useTheme } from '@/theme/theme'
import { radius, space } from '@/theme/type'

type Step = 'choose' | 'setup'

export function Welcome() {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const [step, setStep] = useState<Step>('choose')
  const [decoded, setDecoded] = useState<DecodedBackup | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { restorePersonal, openSpace } = useApp.getState()

  const pick = async () => {
    setError(null)
    try {
      const d = await pickBackup()
      if (d) setDecoded(d)
    } catch (e) {
      setError(e instanceof BackupError ? e.message : `Não foi possível ler o arquivo: ${errorMessage(e)}`)
    }
  }

  const apply = async () => {
    if (!decoded) return
    setBusy(true)
    try {
      await restorePersonal(decoded.snapshot)
    } catch (e) {
      setError(`Não foi possível gravar a cópia: ${errorMessage(e)}. Nada foi alterado.`)
      setBusy(false)
    }
  }

  const demo = async () => {
    setBusy(true)
    try {
      await openSpace('demo')
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.screen, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 32, gap: space.gap }}>
        <View style={{ gap: 6 }}>
          <View style={{ backgroundColor: c.irisSoft, width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, marginBottom: 10 }}>
            <Icon name={icons.wallet} color={c.iris} size={24} />
          </View>
          <Txt t="headline" accessibilityRole="header">{step === 'setup' ? 'Comece pela sua renda' : 'Como você quer começar?'}</Txt>
          <Txt t="support" color="textMuted">Seus dados ficam neste iPhone. Nada é enviado a um servidor.</Txt>
        </View>
        {error ? <Notice text={error} /> : null}
        {step === 'setup' ? (
          <Setup onBack={() => setStep('choose')} />
        ) : decoded ? (
          <BackupPreview decoded={decoded} busy={busy} onApply={() => void apply()} onCancel={() => setDecoded(null)} />
        ) : (
          <View style={{ gap: 12 }}>
            <Option icon={icons.import} title="Importar meu backup do Android" disabled={busy} onPress={() => void pick()}
              text="O arquivo .json gerado no celular em Configurações › Privacidade e dados, salvo em Arquivos ou no iCloud Drive. Você confere uma prévia antes de aplicar." />
            <Option icon={icons.plus} title="Começar do zero" disabled={busy} onPress={() => setStep('setup')}
              text="Configure sua conta, renda principal e margem de segurança." />
            <Option icon={icons.sparkles} title="Ver demonstração" disabled={busy} onPress={() => void demo()}
              text="Explore com dados fictícios. Para sair, abra Perfil › Seus dados." />
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

function Option({ icon, title, text, onPress, disabled }: { icon: IconName; title: string; text: string; onPress: () => void; disabled?: boolean }) {
  const c = useColors()
  return (
    <MotionPressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={text} disabled={disabled} onPress={onPress}
      style={[styles.option, { backgroundColor: c.surface, borderColor: c.borderHairline }]}>
      <Icon name={icon} color={c.iris} />
      <View style={{ gap: 6, flex: 1 }}>
        <Txt t="titleSmall">{title}</Txt>
        <Txt t="support" color="textSecondary">{text}</Txt>
      </View>
      <Icon name={icons.chevron} color={c.iris} size={14} />
    </MotionPressable>
  )
}

/** Próxima data com esse dia do mês depois de hoje (dia limitado a 28, como no Android). */
export function nextDayOfMonth(today: ISODate, day: number): ISODate {
  const d = Math.min(28, Math.max(1, Math.trunc(day)))
  const here = ymAtDay(ymOf(today), d)
  return here > today ? here : ymAtDay(ymAdd(ymOf(today), 1), d)
}

function Setup({ onBack }: { onBack: () => void }) {
  const { valuesHidden } = useTheme()
  const today = useToday()
  const commit = useApp((s) => s.commit)
  const [conta, setConta] = useState('')
  const [saldo, setSaldo] = useState('')
  const [renda, setRenda] = useState('')
  const [dia, setDia] = useState('')
  const [margem, setMargem] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setError(null)
    const rendaCents = parseMoney(renda)
    const day = Number(dia)
    if (rendaCents && (!Number.isInteger(day) || day < 1 || day > 31)) return setError('Diga o dia do mês em que a renda cai (1 a 31).')
    const margemCents = margem.trim() ? parseMoney(margem) : null
    if (margem.trim() && margemCents == null) return setError('A margem de segurança não é um valor válido.')
    setBusy(true)
    try {
      await commit({
        tipo: 'cadastro_inicial', resumo: 'Cadastro inicial',
        run: (d) => initialSetup(d, {
          conta, saldoCentavos: parseMoney(saldo), rendaCentavos: rendaCents,
          proximoRecebimento: rendaCents ? nextDayOfMonth(today, day) : null, margemCentavos: margemCents ?? DEFAULT_MARGIN_CENTS, today,
        }),
      })
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <Panel style={{ gap: 14 }}>
      <Field label="Nome da conta principal" value={conta} onChangeText={setConta} placeholder="Ex.: Nubank" hint="Onde a renda cai. Em branco fica “Conta principal”." />
      <Field label="Saldo em conta hoje" value={saldo} onChangeText={setSaldo} placeholder="R$ 0,00" keyboardType="numbers-and-punctuation" />
      <Field label="Renda principal (valor)" value={renda} onChangeText={setRenda} placeholder="R$ 0,00" keyboardType="decimal-pad" />
      <Field label="Dia do mês em que ela cai" value={dia} onChangeText={setDia} placeholder="5" keyboardType="number-pad" maxLength={2}
        hint={Number(dia) > 28 ? 'Dias 29 a 31 contam como dia 28, como no Android.' : undefined} />
      <Field label="Margem de segurança" value={margem} onChangeText={setMargem} placeholder={valuesHidden ? undefined : brl(DEFAULT_MARGIN_CENTS)}
        keyboardType="decimal-pad" hint="O livre deixa esse valor de lado até a próxima renda. Em branco fica o padrão." />
      {error ? <Notice text={error} /> : null}
      <Button primary label={busy ? 'Salvando…' : 'Salvar e calcular o livre'} disabled={busy} onPress={busy ? undefined : () => void save()} />
      <Button label="Voltar" disabled={busy} onPress={busy ? undefined : onBack} />
    </Panel>
  )
}

const styles = StyleSheet.create({
  option: { borderRadius: radius.panel, borderWidth: StyleSheet.hairlineWidth, padding: space.panel, gap: space.row, flexDirection: 'row', alignItems: 'center' },
})
