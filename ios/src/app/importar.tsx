/**
 * Importar (Fase 11): fatura de cartão ou extrato de conta, de Arquivos, de uma foto ou vindo de
 * outro app. Fonte → lendo → revisão ("3 novos, 15 já estavam no app") → gravado, com desfazer.
 * Só as linhas marcadas entram; o livre antes e depois aparece antes do sim.
 */
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { newId } from '@data/draft'
import { dm } from '@domain/civil'
import type { ImportItem } from '@domain/importer/analyze'
import type { ColumnMapping } from '@domain/importer/parse'
import { FileError, type Destino } from '@domain/importer/read'
import { brl, count } from '@domain/money'
import { cardsOf } from '@domain/queries'
import { CATEGORIAS } from '@domain/types'
import { wallet } from '@domain/wallet'

import { Badge, Button, Divider, Icon, icons, Panel, TextAction, Txt, type IconName } from '@/components/base'
import { Choices } from '@/components/controls'
import { Field, Notice } from '@/components/form'
import { MotionPressable } from '@/components/motion'
import { Sheet } from '@/components/sheet'
import { FreeEffect } from '@/components/wallet'
import { incoming, pickDocuments, pickPhoto, readPicked, SUPPORTED, type PickedFile } from '@/data/import-files'
import { useApp, errorMessage } from '@/state/app'
import { useFinance, useToday } from '@/state/finance'
import {
  blocker, changeCard, importCommand, readDue, remap, resumoAcao, setCategory, startReview, summarize, switchDestino, toggleItem, type ImportReview,
} from '@/state/import-model'
import { categoryStyle } from '@/theme/categories'
import { useColors, useTheme } from '@/theme/theme'
import { radius } from '@/theme/type'

type Phase =
  | { kind: 'fonte' }
  | { kind: 'lendo'; arquivo: string; etapa: string }
  | { kind: 'mapear'; arquivo: string; rows: string[][]; mapping: Partial<ColumnMapping>; formato: string; erro: string | null }
  | { kind: 'revisar' }
  | { kind: 'pronto'; arquivo: string; linhas: number; texto: string; acaoId: string; cartao: string | null }
  | { kind: 'erro'; arquivo: string; texto: string }

const DESTINOS = ['Fatura de cartão', 'Extrato de conta'] as const
const destinoLabel = (d: Destino) => (d === 'fatura' ? DESTINOS[0] : DESTINOS[1])

export default function Importar() {
  const { arquivo } = useLocalSearchParams<{ arquivo?: string }>()
  const { snapshot, today } = useFinance()
  const c = useColors()
  const [phase, setPhase] = useState<Phase>({ kind: 'fonte' })
  const [review, setReview] = useState<ImportReview | null>(null)
  const [busy, setBusy] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [ids, setIds] = useState(() => ({ importacaoId: newId(), acaoId: newId() }))
  const handled = useRef<string | null>(null)

  const read = async (file: PickedFile) => {
    setErro(null)
    setPhase({ kind: 'lendo', arquivo: file.name, etapa: 'Abrindo o arquivo no aparelho' })
    try {
      const r = await readPicked(file, today, (p) => setPhase({ kind: 'lendo', arquivo: file.name, etapa: p.etapa }))
      if (r.kind === 'backup') {
        setPhase({ kind: 'erro', arquivo: file.name, texto: 'Este arquivo é um backup do FinAI. Para restaurar, use Perfil › Seus dados › Importar backup.' })
        return
      }
      if (!r.parse.entries.length && r.rows) {
        setPhase({ kind: 'mapear', arquivo: file.name, rows: r.rows, mapping: {}, formato: r.format, erro: null })
        return
      }
      setIds({ importacaoId: newId(), acaoId: newId() })
      setReview(startReview(r, file.name, useApp.getState().snapshot, today))
      setPhase({ kind: 'revisar' })
    } catch (e) {
      const texto = e instanceof FileError ? e.message : `Não foi possível ler este arquivo. Formatos aceitos: ${SUPPORTED}.`
      setPhase({ kind: 'erro', arquivo: file.name, texto })
    }
  }

  // Arquivo que chegou de outro app ("Abrir com o FinAI").
  useEffect(() => {
    if (!arquivo || handled.current === arquivo) return
    handled.current = arquivo
    void incoming(arquivo).then(read, (e) => setPhase({ kind: 'erro', arquivo: 'arquivo', texto: errorMessage(e) }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arquivo])

  const choose = async (source: 'arquivos' | 'fotos' | 'camera') => {
    setErro(null)
    try {
      const files = source === 'arquivos' ? await pickDocuments() : [await pickPhoto(source === 'camera')].filter((f): f is PickedFile => !!f)
      if (files[0]) await read(files[0])
    } catch (e) {
      setErro(e instanceof FileError ? e.message : errorMessage(e))
    }
  }

  const confirm = async () => {
    if (!review) return
    const stop = blocker(review, today)
    if (stop) {
      setErro(stop)
      return
    }
    setBusy(true)
    setErro(null)
    try {
      const sum = summarize(review)
      await useApp.getState().commit({
        id: ids.acaoId, tipo: review.destino === 'fatura' ? 'importar_fatura' : 'importar_extrato', origem: 'importacao',
        resumo: resumoAcao(review), run: importCommand(review, ids, today),
      })
      const alvo = review.destino === 'fatura' ? `na fatura ${review.cartao.trim()} de ${review.vencimento.slice(0, 5)}` : `no extrato de ${review.conta.trim()}`
      setPhase({
        kind: 'pronto', arquivo: review.arquivo, linhas: sum.marcadas, acaoId: ids.acaoId, cartao: review.destino === 'fatura' ? review.cartao.trim() : null,
        texto: `${count(sum.marcadas, 'linha entrou', 'linhas entraram')} ${alvo}${review.destino === 'fatura' ? `: ${brl(sum.liquido)}` : ''}.`,
      })
      setReview(null)
    } catch (e) {
      setErro(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const undo = async (acaoId: string) => {
    setBusy(true)
    try {
      await useApp.getState().undo(acaoId)
      setPhase({ kind: 'fonte' })
    } catch (e) {
      setErro(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const footer = phase.kind === 'revisar' && review ? (
    <View style={{ gap: 8 }}>
      {erro ? <Notice text={erro} /> : null}
      <Button primary disabled={busy || !review.itens.some((i) => i.selected)} label={`Importar ${count(review.itens.filter((i) => i.selected).length, 'linha', 'linhas')}`} onPress={() => void confirm()} />
    </View>
  ) : undefined

  return (
    <Sheet title="Importar" size="large" footer={footer}>
      {phase.kind === 'fonte' ? (
        <>
          <Txt t="support" color="textSecondary">Fatura do cartão ou extrato da conta, do jeito que o banco exporta. O arquivo é lido aqui no iPhone e não vai para lugar nenhum; só as linhas que você confirmar entram.</Txt>
          <Source icon={icons.doc} title="Arquivo do banco" detail="CSV, XLSX, OFX ou PDF, de Arquivos ou do iCloud Drive" onPress={() => void choose('arquivos')} />
          <Source icon={icons.photo} title="Foto da fatura" detail="Uma foto já tirada, lida no aparelho" onPress={() => void choose('fotos')} />
          <Source icon={icons.camera} title="Fotografar agora" detail="Fatura impressa ou na tela de outro aparelho" onPress={() => void choose('camera')} />
          <Source icon={icons.bank} title="Backup do Android" detail="Restaurar tudo a partir do arquivo do FinAI Android" onPress={() => router.push('/backups')} />
          {erro ? <Notice text={erro} /> : null}
          <Txt t="small" color="textMuted">Também dá para abrir um arquivo em outro app (Mail, WhatsApp, Arquivos) e escolher Compartilhar › FinAI.</Txt>
          {snapshot.importacoes.length > 0 ? <History /> : null}
        </>
      ) : null}

      {phase.kind === 'lendo' ? (
        <Panel style={{ gap: 10, alignItems: 'center', paddingVertical: 28 }}>
          <View accessible accessibilityRole="progressbar" accessibilityLabel={phase.etapa} style={styles.dots}>
            <Pulse />
          </View>
          <Txt t="titleSmall">{phase.arquivo}</Txt>
          <Txt t="support" color="textSecondary">{phase.etapa}</Txt>
        </Panel>
      ) : null}

      {phase.kind === 'erro' ? (
        <>
          <Notice text={`${phase.arquivo}: ${phase.texto}`} />
          <Button label="Escolher outro arquivo" onPress={() => setPhase({ kind: 'fonte' })} />
        </>
      ) : null}

      {phase.kind === 'mapear' ? (
        <Mapping phase={phase} onChange={setPhase} onApply={(mapping) => {
          const parse = remap(phase.rows, mapping, today)
          if (!parse.entries.length) {
            setPhase({ ...phase, erro: 'Com essas colunas não achei nenhuma linha com data e valor. Confira a escolha.' })
            return
          }
          setIds({ importacaoId: newId(), acaoId: newId() })
          setReview(startReview({ kind: 'fatura', format: phase.formato, usedOcr: false, parse, metadata: { reference: null, closingDate: null, dueDate: null }, rows: phase.rows, note: null, destino: 'fatura', origem: null }, phase.arquivo, snapshot, today))
          setPhase({ kind: 'revisar' })
        }} />
      ) : null}

      {phase.kind === 'revisar' && review ? <Review review={review} onChange={setReview} preview={importCommand(review, ids, today)} /> : null}

      {phase.kind === 'pronto' ? (
        <>
          <Panel style={{ gap: 6 }}>
            <View style={styles.rowCenter}>
              <Icon name={icons.check} color={c.income} />
              <Txt t="titleSmall">Importação gravada</Txt>
            </View>
            <Txt t="support">{phase.texto}</Txt>
            <Txt t="small" color="textMuted">{phase.arquivo}</Txt>
          </Panel>
          {phase.cartao ? <Button primary label="Ver a fatura" onPress={() => router.replace({ pathname: '/cartao', params: { nome: phase.cartao! } })} /> : (
            <Button primary label="Ver as transações" onPress={() => router.dismissTo('/transacoes')} />
          )}
          <Button label="Importar outro arquivo" onPress={() => setPhase({ kind: 'fonte' })} />
          <TextAction label="Desfazer esta importação" onPress={() => void undo(phase.acaoId)} />
          {erro ? <Notice text={erro} /> : null}
        </>
      ) : null}
    </Sheet>
  )
}

function Pulse() {
  const c = useColors()
  return (
    <>
      {[0.35, 0.6, 1].map((o) => <View key={o} style={[styles.dot, { backgroundColor: c.iris, opacity: o }]} />)}
    </>
  )
}

function Source({ icon, title, detail, onPress }: { icon: IconName; title: string; detail: string; onPress: () => void }) {
  const c = useColors()
  return (
    <MotionPressable accessibilityRole="button" accessibilityLabel={`${title}. ${detail}`} onPress={onPress}
      style={[styles.source, { backgroundColor: c.surface }]}>
      <View style={[styles.sourceIcon, { backgroundColor: c.irisSoft }]}><Icon name={icon} color={c.iris} size={20} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt t="titleSmall">{title}</Txt>
        <Txt t="small" color="textSecondary">{detail}</Txt>
      </View>
      <Icon name={icons.chevron} size={13} color={c.textMuted} />
    </MotionPressable>
  )
}

function History() {
  const snapshot = useApp((s) => s.snapshot)
  const list = [...snapshot.importacoes].sort((a, b) => b.criadoEm - a.criadoEm).slice(0, 5)
  return (
    <Panel style={{ gap: 8 }}>
      <Txt t="label" color="textSecondary">IMPORTAÇÕES RECENTES</Txt>
      {list.map((x, i) => (
        <View key={x.id} style={{ gap: 2 }}>
          {i > 0 ? <Divider /> : null}
          <Txt t="smallStrong">{x.arquivo}</Txt>
          <Txt t="small" color="textMuted">
            {new Date(x.criadoEm).toLocaleDateString('pt-BR')} · {count(x.linhas, 'linha', 'linhas')} · {x.destino === 'extrato' ? `extrato ${x.cartao}` : `fatura ${x.cartao} de ${dm(x.vencimento)}`}
          </Txt>
        </View>
      ))}
    </Panel>
  )
}

function Mapping({ phase, onChange, onApply }: {
  phase: Extract<Phase, { kind: 'mapear' }>
  onChange: (p: Phase) => void
  onApply: (m: ColumnMapping) => void
}) {
  const sample = phase.rows[Math.min(1, phase.rows.length - 1)]
  const set = (field: keyof ColumnMapping, col: number) => {
    const mapping: Partial<ColumnMapping> = { ...phase.mapping }
    for (const k of ['date', 'description', 'amount'] as const) if (mapping[k] === col) delete mapping[k]
    mapping[field] = col
    onChange({ ...phase, mapping, erro: null })
  }
  const ready = phase.mapping.date != null && phase.mapping.description != null && phase.mapping.amount != null
  return (
    <>
      <Notice tone="warn" text={`Não reconheci as colunas de ${phase.arquivo}. Diga o que é cada coluna (exemplo da primeira linha).`} />
      {sample.map((cell, i) => {
        const label = phase.rows[0][i] || `Coluna ${i + 1}`
        const sel = phase.mapping.date === i ? 'Data' : phase.mapping.description === i ? 'Descrição' : phase.mapping.amount === i ? 'Valor' : 'Ignorar'
        return (
          <Panel key={i} style={{ gap: 6 }}>
            <Txt t="smallStrong">{label}: “{cell}”</Txt>
            <Choices label={label} options={['Ignorar', 'Data', 'Descrição', 'Valor'] as const} selected={sel} segmented onChange={(v) => {
              if (v === 'Data') set('date', i)
              else if (v === 'Descrição') set('description', i)
              else if (v === 'Valor') set('amount', i)
              else {
                const mapping = { ...phase.mapping }
                for (const k of ['date', 'description', 'amount'] as const) if (mapping[k] === i) delete mapping[k]
                onChange({ ...phase, mapping })
              }
            }} />
          </Panel>
        )
      })}
      {phase.erro ? <Notice text={phase.erro} /> : null}
      <Button primary disabled={!ready} label="Ler com estas colunas" onPress={() => onApply(phase.mapping as ColumnMapping)} />
    </>
  )
}

function Review({ review, onChange, preview }: { review: ImportReview; onChange: (r: ImportReview) => void; preview: Parameters<typeof FreeEffect>[0]['run'] }) {
  const snapshot = useApp((s) => s.snapshot)
  const { valuesHidden } = useTheme()
  const [open, setOpen] = useState<string | null>(null)
  const sum = summarize(review)
  const cards = useMemo(() => cardsOf(snapshot), [snapshot])
  const contas = useMemo(() => wallet(snapshot).contas.filter((c) => c.tipo !== 'investimento').map((c) => c.nome), [snapshot])
  const fatura = review.destino === 'fatura'
  const today = useToday()
  const due = readDue(review.vencimento, today)
  const pastDue = fatura && due != null && due < today
  return (
    <>
      <Panel style={{ gap: 6 }}>
        <Txt t="label" color="textSecondary">{`${review.arquivo} · ${review.formato}`.toUpperCase()}</Txt>
        <Txt t="title" accessibilityRole="header">{sum.frase}</Txt>
        <Txt t="support" color="textSecondary">
          {count(sum.marcadas, 'linha marcada', 'linhas marcadas')}{valuesHidden ? '' : fatura ? ` · ${brl(sum.liquido)} na fatura` : ` · ${brl(-sum.liquido)} no saldo da conta`}
          {review.parse.ignoredLines ? ` · ${count(review.parse.ignoredLines, 'linha ignorada', 'linhas ignoradas')} (totais, pagamentos, cabeçalhos)` : ''}
        </Txt>
      </Panel>
      {review.note ? <Notice tone={review.usedOcr ? 'warn' : 'info'} text={review.note} /> : null}

      <Panel style={{ gap: 10 }}>
        <Choices label="O que é este arquivo" options={DESTINOS} selected={destinoLabel(review.destino)} segmented
          onChange={(v) => onChange(switchDestino(review, v === DESTINOS[0] ? 'fatura' : 'extrato', snapshot))} />
        {fatura ? (
          <>
            {cards.length ? (
              <>
                <Txt t="smallStrong" color="textSecondary">Cartão</Txt>
                <Choices label="Cartão" options={cards} selected={cards.includes(review.cartao) ? review.cartao : ''} onChange={(v) => onChange(changeCard(review, v, snapshot))} />
              </>
            ) : null}
            {!cards.includes(review.cartao) ? (
              <Field label={cards.length ? 'Ou outro cartão' : 'Cartão'} value={review.cartao} placeholder="Ex.: Nubank" onChangeText={(t) => onChange({ ...review, cartao: t })} />
            ) : null}
            {pastDue ? <Notice tone="warn" text="Esse vencimento já passou: a fatura entra como atrasada na Agenda. Se você já pagou, marque como paga em Carteira depois de importar." /> : null}
            <Field label="Vencimento da fatura" value={review.vencimento} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" maxLength={10}
              hint={review.vencimentoDoDocumento ? 'Lido do documento.' : 'Sugerido pelo cartão ou pela última compra; confira.'}
              onChangeText={(t) => onChange({ ...review, vencimento: t })} />
          </>
        ) : (
          <>
            <Txt t="smallStrong" color="textSecondary">Conta</Txt>
            {contas.length ? <Choices label="Conta" options={contas} selected={contas.includes(review.conta) ? review.conta : ''} onChange={(v) => onChange({ ...review, conta: v })} /> : null}
            {!contas.includes(review.conta) ? <Field label={contas.length ? 'Ou outra conta' : 'Conta'} value={review.conta} placeholder="Ex.: Inter" onChangeText={(t) => onChange({ ...review, conta: t })} /> : null}
            <Txt t="small" color="textMuted">Saídas entram como gastos e entradas como recebimentos avulsos, já acontecidos. O pagamento da fatura do cartão vem desmarcado: ele entra ao pagar a fatura na Carteira.</Txt>
          </>
        )}
      </Panel>

      <FreeEffect run={review.itens.some((i) => i.selected) ? preview : null} />

      <Panel style={{ gap: 0, paddingVertical: 4 }}>
        {review.itens.map((item, i) => (
          <View key={item.id}>
            {i > 0 ? <Divider /> : null}
            <Line item={item} fatura={fatura} open={open === item.id} onToggle={() => onChange(toggleItem(review, item.id))}
              onOpen={() => setOpen(open === item.id ? null : item.id)}
              onCategory={(cat, remember) => onChange(setCategory(review, item.id, cat, remember))} />
          </View>
        ))}
      </Panel>
    </>
  )
}

function Line({ item, fatura, open, onToggle, onOpen, onCategory }: {
  item: ImportItem; fatura: boolean; open: boolean; onToggle: () => void; onOpen: () => void; onCategory: (c: string, remember: boolean) => void
}) {
  const c = useColors()
  const { valuesHidden } = useTheme()
  const entrada = !fatura && item.entry.amountCents < 0
  const cat = categoryStyle(entrada ? 'Receita' : item.categoria)
  const amount = fatura ? brl(item.entry.amountCents) : `${entrada ? '+ ' : ''}${brl(Math.abs(item.entry.amountCents))}`
  const badges: { label: string; tone: 'neutral' | 'accent' | 'warn' | 'bad' }[] = []
  if (item.alreadyImported) badges.push({ label: 'Já importada', tone: 'neutral' })
  else if (item.duplicate === 'provavel') badges.push({ label: 'Já está no app', tone: 'neutral' })
  else if (item.duplicate === 'possivel') badges.push({ label: 'Parecida', tone: 'warn' })
  if (item.categorySource === 'revisar') badges.push({ label: 'Categoria a revisar', tone: 'warn' })
  if (item.entry.installment) badges.push({ label: `Parcela ${item.entry.installment.current}/${item.entry.installment.total}`, tone: 'accent' })
  const [remember, setRemember] = useState(item.remember)
  return (
    <View style={{ paddingVertical: 8, gap: 8 }}>
      <View style={styles.rowCenter}>
        <MotionPressable accessibilityRole="checkbox" aria-checked={item.selected} disabled={!item.entry.date}
          accessibilityLabel={`${item.selected ? 'Marcada' : 'Desmarcada'}: ${item.entry.description}`} onPress={onToggle}
          style={[styles.check, { borderColor: item.selected ? c.iris : c.textDisabled, backgroundColor: item.selected ? c.iris : 'transparent' }]}>
          {item.selected ? <Icon name={icons.check} size={14} color={c.onIris} /> : null}
        </MotionPressable>
        <MotionPressable accessibilityRole="button" accessibilityLabel={`${item.entry.description}, ${entrada ? 'Entrada' : item.categoria}, ${valuesHidden ? 'valor oculto' : amount}. Mudar categoria`}
          onPress={onOpen} style={styles.lineBody}>
          <View style={[styles.catIcon, { backgroundColor: cat.background }]}><Icon name={cat.icon} size={15} color={cat.color} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt t="smallStrong" numberOfLines={2} color={item.selected ? 'textPrimary' : 'textMuted'}>{item.entry.description}</Txt>
            <Txt t="small" color="textMuted">{item.entry.date ? dm(item.entry.date) : 'sem data'} · {entrada ? 'Entrada' : item.categoria}</Txt>
            {badges.length ? <View style={styles.badges}>{badges.map((b) => <Badge key={b.label} label={b.label} tone={b.tone} />)}</View> : null}
          </View>
          <Txt t="smallStrong" financial color={entrada || item.entry.amountCents < 0 ? 'income' : item.selected ? 'textPrimary' : 'textMuted'}>{amount}</Txt>
        </MotionPressable>
      </View>
      {open ? (
        <View style={{ gap: 8, paddingLeft: 36 }}>
          {item.motivo ? <Txt t="small" color="textSecondary">{item.motivo}</Txt> : null}
          {!entrada && item.entry.amountCents > 0 ? (
            <>
              <Choices label="Categoria" options={CATEGORIAS} selected={item.categoria} onChange={(v) => onCategory(v, remember)} />
              <MotionPressable accessibilityRole="switch" aria-checked={remember} onPress={() => {
                setRemember(!remember)
                onCategory(item.categoria, !remember)
              }} style={styles.rowCenter}>
                <View style={[styles.check, { borderColor: remember ? c.iris : c.textDisabled, backgroundColor: remember ? c.iris : 'transparent' }]}>
                  {remember ? <Icon name={icons.check} size={14} color={c.onIris} /> : null}
                </View>
                <Txt t="small">Usar esta categoria sempre para este estabelecimento</Txt>
              </MotionPressable>
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  source: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.md, minHeight: 64 },
  sourceIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lineBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  catIcon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 2 },
  dots: { flexDirection: 'row', gap: 8, height: 20, alignItems: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6 },
})
