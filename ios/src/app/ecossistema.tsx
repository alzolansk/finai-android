/**
 * Perfil › Widgets, Siri e relógio (Fase 13): o que o FinAI faz fora do app e como ligar cada
 * coisa. Widgets e Siri leem o resumo que o app grava ao abrir e ao salvar; nada é gravado sem
 * abrir o FinAI e tocar em Salvar (exceto o "Lançar" do relógio, que é o sim dado lá).
 */
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Badge, Button, Divider, Icon, icons, Panel, Txt, type IconName } from '@/components/base'
import { Notice } from '@/components/form'
import { MotionPressable } from '@/components/motion'
import { Sheet } from '@/components/sheet'
import { publishGlance } from '@/data/ecosystem'
import { native } from '@/native/finai'
import { useApp, errorMessage } from '@/state/app'
import { useDevice } from '@/state/device'
import { useColors, useTheme } from '@/theme/theme'

const PHRASES = [
  ['“E aí, Siri, quanto posso gastar no FinAI?”', 'Responde o livre até o salário, sem abrir o app.'],
  ['“Lançar gasto no FinAI”', 'Abre o lançamento; com valor e descrição do Atalhos, já preenchido.'],
  ['“Posso comprar no FinAI?”', 'Abre o simulador com o valor.'],
  ['“Guardar dinheiro no FinAI”', 'Abre o aporte da meta (por exemplo, R$ 500 para a Reserva).'],
  ['“Próximas contas no FinAI”', 'Lê as próximas contas e faturas.'],
] as const

const WALLET_STEPS = [
  'Abra o app Atalhos › Automação › Nova automação.',
  'Escolha "Transação" (Carteira) e marque os seus cartões. Deixe "Executar imediatamente".',
  'Ação: "Lançar gasto" do FinAI. Em Valor, toque e escolha "Valor"; em Descrição, "Comerciante"; em Cartão ou conta, "Cartão".',
  'Ao pagar com o iPhone, o FinAI abre com a compra preenchida. Confira e toque em Salvar.',
]

export default function Ecossistema() {
  const c = useColors()
  const { valuesHidden } = useTheme()
  const device = useDevice()
  const [status] = useState(readStatus)
  const [info, setInfo] = useState(readInfo)
  const [refresh, setRefresh] = useState<{ ok: boolean; text: string } | null>(null)
  const space = useApp((s) => s.space)
  const updateNow = async () => {
    try {
      const { snapshot, space: sp } = useApp.getState()
      await publishGlance(sp === 'pessoal' ? snapshot : null, { hidden: valuesHidden || device.bloqueio, aoVivo: device.aoVivo })
      setInfo(readInfo())
      setRefresh({ ok: true, text: sp === 'pessoal' ? 'Resumo gravado agora. Pergunte de novo à Siri.' : 'Na demonstração o resumo fica vazio: abra a base pessoal.' })
    } catch (e) {
      setRefresh({ ok: false, text: `Não gravou: ${errorMessage(e)}` })
    }
  }

  return (
    <Sheet title="Widgets, Siri e relógio" size="large">
      {!native ? <Notice tone="info" text="Widgets, Siri, Atividades ao Vivo e relógio funcionam no FinAI instalado pelo .ipa. O Expo Go e a prévia no navegador não têm essas partes." /> : null}

      {native ? (
        <Section icon={icons.check} title="Resumo para Siri e widgets" badge={info?.temResumo ? 'Gravado' : 'Ainda não'}>
          <Txt t="support" color="textSecondary">
            {info?.gravadoEm ? `Gravado em ${new Date(info.gravadoEm).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}.` : 'O app ainda não gravou o resumo que a Siri e os widgets leem.'}
            {space === 'demo' ? ' Você está na demonstração: o resumo só sai da base pessoal.' : ''}
          </Txt>
          <Txt t="small" color="textMuted">
            {info?.grupo ? `App Group em uso: ${info.grupo}.` : info?.assinados.length ? `App Groups assinados (${info.assinados.join(', ')}) sem contêiner: os widgets não recebem.` : 'Esta instalação não tem App Group: a Siri funciona, os widgets não.'}
          </Txt>
          <Button label="Atualizar agora" onPress={() => void updateNow()} />
          {refresh ? <Notice tone={refresh.ok ? 'info' : 'bad'} text={refresh.text} /> : null}
        </Section>
      ) : null}

      <Section icon={icons.widget} title="Widgets" badge={status ? (status.group ? 'Prontos' : 'Sem App Group') : undefined}>
        <Txt t="support" color="textSecondary">Toque e segure na Tela de Início › Editar › Adicionar widget › FinAI. Há o Livre até o salário (pequeno e médio, com o atalho “+ Gasto”), o Objetivo, o Resumo do mês (grande) e os da tela bloqueada: livre, dias até o salário e o próximo compromisso.</Txt>
        <Txt t="small" color="textMuted">{valuesHidden || device.bloqueio ? 'Com o bloqueio ou os valores ocultos ligados, os widgets mostram •••• no lugar dos valores.' : 'Os widgets mostram os valores. Ligue o bloqueio ou “Abrir com valores ocultos” para escondê-los.'}</Txt>
        {status && !status.group ? <Notice tone="warn" text="A assinatura desta instalação não trouxe o App Group: os widgets ficam pedindo para abrir o app (a Siri e o resto do app não dependem dele). Reinstale pelo Sideloadly; se continuar assim, esta assinatura não dá App Group e os widgets ficam indisponíveis." /> : null}
      </Section>

      <Section icon={icons.voice} title="Siri e Atalhos">
        {PHRASES.map(([phrase, detail], i) => (
          <View key={phrase} style={{ gap: 2 }}>
            {i > 0 ? <Divider /> : null}
            <Txt t="smallStrong">{phrase}</Txt>
            <Txt t="small" color="textSecondary">{detail}</Txt>
          </View>
        ))}
        <Txt t="small" color="textMuted">No app Atalhos eles não ficam em “Todos os Atalhos” (lá só aparecem os que você cria): procure em Atalhos de Apps › FinAI, ou digite “FinAI” na busca. Abra o FinAI uma vez depois de instalar para o iPhone registrar as frases.</Txt>
        <Txt t="small" color="textMuted">Nenhum atalho grava sozinho: lançar, guardar e simular abrem a tela do FinAI preenchida, e o sim é o Salvar de lá.</Txt>
      </Section>

      <Section icon={icons.card} title="Pagou com o iPhone? A compra vem preenchida">
        {WALLET_STEPS.map((step, i) => (
          <View key={step} style={styles.step}>
            <View style={[styles.num, { backgroundColor: c.irisSoft }]}><Txt t="label" color="iris">{String(i + 1)}</Txt></View>
            <Txt t="small" style={{ flex: 1 }}>{step}</Txt>
          </View>
        ))}
      </Section>

      <Section icon={icons.live} title="Atividades ao Vivo" badge={status ? (status.live ? undefined : 'Desligadas nos Ajustes') : undefined}>
        <Txt t="support" color="textSecondary">Nos 5 dias antes do salário, quando o livre por dia fica abaixo de R$ 400, a contagem “Até o salário” aparece na tela bloqueada e na Dynamic Island. A fatura que vence hoje também. Elas só se atualizam com o app aberto.</Txt>
        <MotionPressable accessibilityRole="switch" aria-checked={device.aoVivo} onPress={() => device.setAoVivo(!device.aoVivo)} style={styles.switchRow}>
          <Txt style={{ flex: 1 }}>Mostrar Atividades ao Vivo</Txt>
          <View style={[styles.switch, { backgroundColor: device.aoVivo ? c.iris : c.surfaceMuted }]}>
            <View style={[styles.knob, { alignSelf: device.aoVivo ? 'flex-end' : 'flex-start', backgroundColor: c.surface }]} />
          </View>
        </MotionPressable>
      </Section>

      <Section icon={icons.watch} title="Apple Watch" badge={status ? (status.watch.instalado ? 'Instalado' : status.watch.pareado ? 'Não instalado' : 'Sem relógio') : undefined}>
        <Txt t="support" color="textSecondary">O livre até o salário no pulso, a complicação com os dias até o salário e o lançamento em 3 toques: valor, categoria e Lançar. O que você lança no relógio entra aqui quando o FinAI abrir, com Desfazer.</Txt>
        <Txt t="small" color="textMuted">O app do relógio vem só no .ipa gerado com a opção “relogio”. Com o Apple ID grátis a instalação no relógio é incerta: se o Sideloadly não instalar, o resto do app segue igual.</Txt>
      </Section>
    </Sheet>
  )
}

function readStatus(): { group: boolean; live: boolean; watch: { pareado: boolean; instalado: boolean } } | null {
  if (!native) return null
  try {
    const w = native.watchStatus()
    return { group: native.appGroupAvailable(), live: native.liveActivitiesEnabled(), watch: { pareado: w.pareado, instalado: w.instalado } }
  } catch {
    return null
  }
}

function readInfo() {
  if (!native) return null
  try {
    return native.sharedStateInfo()
  } catch {
    return null
  }
}

function Section({ icon, title, badge, children }: { icon: IconName; title: string; badge?: string; children: React.ReactNode }) {
  const c = useColors()
  return (
    <Panel style={{ gap: 10 }}>
      <View style={styles.head}>
        <View style={[styles.icon, { backgroundColor: c.irisSoft }]}><Icon name={icon} size={18} color={c.iris} /></View>
        <Txt t="titleSmall" style={{ flex: 1 }} accessibilityRole="header">{title}</Txt>
        {badge ? <Badge label={badge} /> : null}
      </View>
      {children}
    </Panel>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  step: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  num: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 10 },
  switch: { width: 50, height: 30, borderRadius: 15, padding: 3, justifyContent: 'center' },
  knob: { width: 24, height: 24, borderRadius: 12 },
})
