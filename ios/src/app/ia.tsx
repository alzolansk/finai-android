/**
 * Perfil › Intelligence (Fases 9 e 12): o modelo da Apple no aparelho, primeiro e sem rede, e as
 * chaves dos cinco provedores gratuitos, no Keychain. Cada
 * provedor usa o modelo gratuito fixado no Android e nunca troca para um pago; o roteador tenta na
 * ordem abaixo, pula o que falhou ou esgotou a cota de hoje e espera 50 s por provedor.
 */
import { useEffect, useState } from 'react'
import { StyleSheet, TextInput, View } from 'react-native'

import { PROVIDER_ORDER, PROVIDERS } from '@agent/provider'

import { Badge, Button, Divider, Icon, icons, Panel, Txt } from '@/components/base'
import { Notice } from '@/components/form'
import { MotionPressable } from '@/components/motion'
import { Sheet } from '@/components/sheet'
import { loadKeys, maskKey, saveKey, testKey, type AiKeys, type CloudProvider } from '@/data/ai-keys'
import { APPLE_NAME, applePreferred, appleStatus, setApplePreferred, STATUS_TEXT } from '@/data/apple-ai'
import type { AppleAiStatus } from '@/native/finai'
import { useColors } from '@/theme/theme'
import { maxFontSizeMultiplier, radius, type } from '@/theme/type'

export default function Ia() {
  const c = useColors()
  const [keys, setKeys] = useState<AiKeys>({})
  const [open, setOpen] = useState<CloudProvider | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ id: CloudProvider; text: string; ok: boolean } | null>(null)
  const [typing, setTyping] = useState(false)

  const [apple, setApple] = useState<{ status: AppleAiStatus; on: boolean } | null>(null)

  useEffect(() => { void loadKeys().then(setKeys) }, [])
  useEffect(() => { void Promise.all([appleStatus(), applePreferred()]).then(([status, on]) => setApple({ status, on })) }, [])

  const toggle = (id: CloudProvider) => {
    setOpen(open === id ? null : id)
    setDraft('')
    setMessage(null)
  }
  const run = async (id: CloudProvider, task: () => Promise<{ text: string; ok: boolean }>) => {
    setBusy(true)
    try {
      setMessage({ id, ...(await task()) })
      setKeys({ ...(await loadKeys()) })
    } finally {
      setBusy(false)
    }
  }
  const save = (id: CloudProvider) => run(id, async () => {
    await saveKey(id, draft)
    setDraft('')
    return { text: 'Chave salva no Keychain do iPhone.', ok: true }
  })
  const test = (id: CloudProvider) => run(id, async () => {
    const text = await testKey(id, draft.trim() || keys[id] || '')
    return { text, ok: text === 'A chave funciona.' }
  })
  const remove = (id: CloudProvider) => run(id, async () => {
    await saveKey(id, null)
    return { text: 'Chave removida.', ok: true }
  })

  return (
    <Sheet title="Intelligence" size="large" keyboardFocused={typing}>
      <Panel style={{ gap: 6 }}>
        <Txt t="support">Sem chave, o Intelligence entende pedidos diretos aqui no iPhone, sem rede. Com uma chave gratuita, ele entende frases mais soltas.</Txt>
        <Txt t="small" color="textSecondary">
          O provedor só escolhe a ferramenta: recebe a sua mensagem, a data e os nomes de categorias, contas, cartões e metas. Nunca recebe valores,
          lançamentos, arquivos nem backup. Toda conta é feita no iPhone, e nada é gravado sem o seu sim.
        </Txt>
      </Panel>

      <Panel style={{ gap: 8 }}>
        <View style={styles.row}>
          <Icon name={icons.chip} size={20} color={c.iris} />
          <View style={{ flex: 1 }}>
            <Txt t="bodyStrong">{APPLE_NAME}</Txt>
            <Txt t="small" color="textSecondary">Apple Intelligence, no aparelho e sem internet</Txt>
          </View>
          <Badge label={apple?.status === 'available' ? (apple.on ? 'Primeiro' : 'Desligado') : 'Indisponível'} tone={apple?.status === 'available' && apple.on ? 'accent' : 'neutral'} />
        </View>
        <Txt t="small" color="textSecondary">{apple ? STATUS_TEXT[apple.status] : 'Verificando…'}</Txt>
        {apple?.status === 'available' ? (
          <Button label={apple.on ? 'Não usar o modelo do iPhone' : 'Usar o modelo do iPhone primeiro'} onPress={() => {
            const on = !apple.on
            setApple({ ...apple, on })
            void setApplePreferred(on)
          }} />
        ) : null}
        <Txt t="small" color="textMuted">Ele recebe o mesmo que os provedores abaixo: a mensagem, a data e os nomes. Pedidos longos e falhas do aparelho vão para a primeira chave da lista.</Txt>
      </Panel>

      <Panel style={{ paddingVertical: 2 }}>
        {PROVIDER_ORDER.map((id, index) => {
          const p = PROVIDERS[id]
          const has = !!keys[id]
          const expanded = open === id
          return (
            <View key={id}>
              {index > 0 ? <Divider /> : null}
              <MotionPressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => toggle(id)} feedback="selection" style={styles.row}>
                <Txt t="small" color="textMuted" style={{ width: 16 }}>{index + 1}</Txt>
                <View style={{ flex: 1 }}>
                  <Txt t="bodyStrong">{p.nome}</Txt>
                  <Txt t="small" color="textSecondary">Modelo gratuito: {p.modelo}</Txt>
                </View>
                <Badge label={has ? 'Com chave' : 'Sem chave'} tone={has ? 'accent' : 'neutral'} />
                <Icon name={expanded ? icons.up : icons.down} size={12} color={c.textMuted} />
              </MotionPressable>
              {expanded ? (
                <View style={{ gap: 8, paddingBottom: 12 }}>
                  {has ? <Txt t="small" color="textSecondary">Salva: {maskKey(keys[id]!)}</Txt> : null}
                  <Txt t="small" color="textSecondary">Crie a chave grátis em {p.ondeCriarChave}.</Txt>
                  <TextInput value={draft} onChangeText={setDraft} placeholder={has ? 'Colar uma chave nova' : 'Colar a chave'} secureTextEntry
                    autoCapitalize="none" autoCorrect={false} textContentType="password" accessibilityLabel={`Chave do ${p.nome}`}
                    onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} maxFontSizeMultiplier={maxFontSizeMultiplier}
                    placeholderTextColor={c.textDisabled} style={[type.body, styles.input, { backgroundColor: c.surfaceMuted, color: c.textPrimary }]} />
                  {message?.id === id ? <Notice text={message.text} tone={message.ok ? 'info' : 'bad'} /> : null}
                  <View style={styles.buttons}>
                    <View style={{ flex: 1 }}><Button primary label="Salvar" disabled={busy || !draft.trim()} onPress={() => void save(id)} /></View>
                    <View style={{ flex: 1 }}><Button label={busy ? 'Testando…' : 'Testar'} disabled={busy || (!draft.trim() && !has)} onPress={() => void test(id)} /></View>
                  </View>
                  {has ? <Button label="Remover a chave" disabled={busy} onPress={() => void remove(id)} /> : null}
                </View>
              ) : null}
            </View>
          )
        })}
      </Panel>
      <Txt t="small" color="textMuted">
        A ordem é a do Android. Um provedor que recusa a chave ou esgota a cota é pulado; sem resposta em 50 segundos, o Intelligence
        usa a interpretação local. Nunca troca para um modelo pago.
      </Txt>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  input: { minHeight: 46, borderRadius: radius.md, paddingHorizontal: 12 },
  buttons: { flexDirection: 'row', gap: 8 },
})
