/**
 * Orquestração do agente: mensagem + contexto da tela → interpretação (provedor ou local) →
 * ferramenta com argumentos validados → consulta ou comando de domínio → resposta com
 * referências. A conversa é contexto transitório: "Novo chat" a limpa; o que o usuário pediu
 * para lembrar fica em "Sei sobre você".
 */
import type { ISODate } from '../domain/civil'
import { ConflictError, newId } from '../data/draft'
import { accountsOf, cardsOf } from '../domain/queries'
import { CATEGORIAS } from '../domain/types'
import { classifyAuthorization, interpretLocal, type Interpretation, type ScreenContext, type Vocabulary } from './interpret'
import { interpretWithProvider, type ChatProvider } from './provider'
import { applyProposal, runTool, type AgentStore, type Env, type Proposal, type Reply } from './tools'

export interface ChatMessage {
  id: string
  papel: 'usuario' | 'agente'
  texto: string
  em: number
  reply?: Reply
  /** Quem interpretou o pedido desta resposta. */
  via?: 'local' | 'provedor' | 'direto'
  aviso?: string
}

interface Persisted { messages: ChatMessage[]; acoes: string[] }

export interface AgentOptions {
  /** Lançamento pedido no chat vira proposta com Confirmar (o iPhone); desligado, grava direto (o web). */
  confirmarLancamentos?: boolean
  /** Quanto esperar pelo provedor antes de usar a interpretação local. */
  providerTimeoutMs?: number
}

export class Agent {
  messages: ChatMessage[] = []
  /** Ações gravadas nesta conversa, da mais nova para a mais antiga. */
  acoes: string[] = []
  private listeners = new Set<() => void>()
  version = 0
  busy = false

  constructor(private store: AgentStore, private provider: () => Promise<ChatProvider | null>, private options: AgentOptions = {}) {}

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  getVersion = () => this.version

  private emit() {
    this.version++
    for (const fn of this.listeners) fn()
    void this.store.kvSet('chat', { messages: this.messages, acoes: this.acoes } satisfies Persisted).catch(() => undefined)
  }

  async load() {
    const saved = await this.store.kvGet<Persisted>('chat').catch(() => undefined)
    this.messages = saved?.messages ?? []
    this.acoes = saved?.acoes ?? []
    this.version++
    for (const fn of this.listeners) fn()
  }

  novoChat() {
    this.messages = []
    this.acoes = []
    this.emit()
  }

  private vocab(): Vocabulary {
    const s = this.store.snapshot
    return { categorias: CATEGORIAS, contas: accountsOf(s), cartoes: cardsOf(s), metas: s.objetivos.filter((o) => o.concluidoEm == null).map((o) => o.nome) }
  }

  private pending(): { message: ChatMessage; proposal: Proposal } | null {
    // Só a proposta que está na tela por último: um "sim" não alcança propostas antigas.
    const last = [...this.messages].reverse().find((m) => m.papel === 'agente')
    const p = last?.reply?.proposal
    return last && p && p.estado === 'pendente' ? { message: last, proposal: p } : null
  }

  private push(m: ChatMessage) {
    this.messages = [...this.messages, m]
  }

  private say(reply: Reply, via: ChatMessage['via'], aviso?: string): ChatMessage {
    const m: ChatMessage = { id: newId(), papel: 'agente', texto: reply.text, em: Date.now(), reply, via, aviso }
    if (reply.acaoId && !this.acoes.includes(reply.acaoId)) this.acoes = [reply.acaoId, ...this.acoes]
    this.push(m)
    return m
  }

  private setProposal(id: string, estado: Proposal['estado']) {
    this.messages = this.messages.map((m) => (m.reply?.proposal?.id === id ? { ...m, reply: { ...m.reply, proposal: { ...m.reply.proposal!, estado } } } : m))
  }

  private env(ctx: ScreenContext, today: ISODate, turnId: string): Env {
    return { store: this.store, today, ctx, turnId, now: Date.now(), acoesDaConversa: this.acoes, confirmarLancamentos: this.options.confirmarLancamentos }
  }

  /** Envia uma mensagem do usuário. `turnId` identifica o envio: o mesmo id reenviado não grava duas vezes. */
  async send(text: string, ctx: ScreenContext, today: ISODate, turnId: string = newId(), rotulo?: string): Promise<ChatMessage> {
    const message = text.trim()
    if (!message) throw new Error('Mensagem vazia.')
    this.busy = true
    this.push({ id: turnId, papel: 'usuario', texto: rotulo ?? message, em: Date.now() })
    this.emit()
    try {
      const out = await this.handle(message, ctx, today, turnId)
      return out
    } catch (e) {
      return this.say({ text: (e as Error).message || 'Não consegui concluir.', tool: null, sources: [] }, 'local')
    } finally {
      this.busy = false
      this.emit()
    }
  }

  private async handle(message: string, ctx: ScreenContext, today: ISODate, turnId: string): Promise<ChatMessage> {
    const env = this.env(ctx, today, turnId)
    const open = this.pending()

    // Continuação estruturada de uma pergunta do próprio agente (botão de opção).
    const direct = /^#ferramenta\s+([a-z_]+)\s+(\{.*\})$/s.exec(message)
    if (direct) {
      if (open) this.setProposal(open.proposal.id, 'cancelada')
      let args: Record<string, unknown> = {}
      try {
        args = JSON.parse(direct[2])
      } catch { /* argumentos inválidos: a ferramenta pede de novo */ }
      return this.say(await runTool(direct[1], { ...args, __explicito: true }, env), 'direto')
    }

    const auth = classifyAuthorization(message)
    if (auth === 'sim') {
      if (!open) return this.say({ text: 'Sim para quê? Não há nenhuma proposta aberta agora. Diga o que você quer que eu faça.', tool: null, sources: [] }, 'local')
      if (open.proposal.variantes.length) {
        return this.say({ text: 'Esse lançamento se repete: escolha "Só esta ocorrência" ou "Esta e as próximas" na proposta acima.', tool: null, sources: [] }, 'local')
      }
      return this.confirm(open.proposal.id, null, ctx, today)
    }
    if (auth === 'nao' && open) {
      this.setProposal(open.proposal.id, 'cancelada')
      return this.say({ text: 'Cancelado: nada foi alterado.', tool: null, sources: [] }, 'local')
    }
    // Qualquer outro assunto encerra a proposta aberta: um "sim" depois não a aplica.
    if (open) this.setProposal(open.proposal.id, 'cancelada')

    const vocab = this.vocab()
    let interpretation: Interpretation | null = null
    let via: ChatMessage['via'] = 'local'
    let aviso: string | undefined
    const provider = await this.provider().catch(() => null)
    if (provider) {
      try {
        const memoria = this.store.snapshot.memoria.map((m) => m.texto)
        interpretation = await interpretWithProvider(provider, message, ctx, vocab, memoria, today, this.options.providerTimeoutMs)
        if (interpretation) via = 'provedor'
        else aviso = `${provider.nome} não devolveu uma ferramenta válida; usei a interpretação local.`
      } catch (e) {
        aviso = `${(e as Error).message} Usei a interpretação local.`
      }
    }
    if (!interpretation) interpretation = interpretLocal(message, ctx, vocab, today)

    let { tool, args } = interpretation
    let prefix = ''
    // Pergunta ou hipótese nunca grava: vira simulação, seja quem for que interpretou.
    if (auth === 'hipotetico') {
      if ((tool === 'lancar' || tool === 'comprar_cartao') && typeof args.valorCentavos === 'number') {
        args = { valorCentavos: args.valorCentavos, descricao: args.descricao, parcelas: tool === 'comprar_cartao' ? args.parcelas ?? null : null, cartao: args.cartao ?? null }
        tool = 'quando_posso_comprar'
        prefix = 'Isso foi uma pergunta, então só simulei: nada foi registrado.\n\n'
      } else if (tool === 'guardar_meta') {
        tool = 'quanto_posso_guardar'
        args = {}
        prefix = 'Isso foi uma pergunta, então não guardei nada.\n\n'
      } else if (tool === 'avisar_categoria' && typeof args.categoria === 'string') {
        // O aviso é uma gravação: a pergunta vira a oferta, e o toque no botão é o pedido.
        return this.say({
          text: `Posso criar o aviso de ${args.categoria}. Quer que eu crie?`, tool: null, sources: [],
          opcoes: [{ rotulo: 'Criar o aviso', enviar: `#ferramenta avisar_categoria ${JSON.stringify(args)}` }],
        }, via, aviso)
      } else if (tool === 'lancar' || tool === 'comprar_cartao' || tool === 'desfazer' || tool === 'lembrar') {
        return this.say({ text: 'Isso parece uma pergunta, então não alterei nada. Se quiser que eu faça, peça diretamente (por exemplo: "gastei 35,90 na farmácia").', tool: null, sources: [] }, via, aviso)
      }
    }
    const reply = await runTool(tool, { ...args, __explicito: auth === 'explicito' }, env)
    return this.say({ ...reply, text: prefix + reply.text }, via, aviso)
  }

  /** Confirma a proposta (botão ou "sim"). Reenvio e duplo clique caem na mesma ação. */
  async confirm(proposalId: string, variante: string | null, ctx: ScreenContext, today: ISODate): Promise<ChatMessage> {
    const found = this.messages.find((m) => m.reply?.proposal?.id === proposalId)?.reply?.proposal
    if (!found) return this.say({ text: 'Essa proposta não está mais na conversa.', tool: null, sources: [] }, 'local')
    if (found.estado === 'aplicada') return this.say({ text: 'Essa proposta já foi aplicada: não repeti.', tool: null, sources: [] }, 'local')
    if (found.estado !== 'pendente') return this.say({ text: 'Essa proposta não vale mais. Peça de novo para eu olhar os dados atuais.', tool: null, sources: [] }, 'local')
    if (found.variantes.length && !found.variantes.some((v) => v.valor === variante)) {
      return this.say({ text: 'Escolha o alcance: só esta ocorrência ou esta e as próximas.', tool: null, sources: [] }, 'local')
    }
    this.busy = true
    this.setProposal(proposalId, 'aplicada')
    this.emit()
    try {
      const reply = await applyProposal(found, variante, this.env(ctx, today, proposalId))
      return this.say(reply, 'direto')
    } catch (e) {
      this.setProposal(proposalId, 'invalida')
      const text = e instanceof ConflictError ? `Não apliquei: ${e.message}` : `Não apliquei: ${(e as Error).message}`
      return this.say({ text, tool: null, sources: [] }, 'local')
    } finally {
      this.busy = false
      this.emit()
    }
  }

  /** Cancela a proposta. `quieto`: sem a mensagem "Cancelado" (o "Editar" leva ao formulário). */
  cancel(proposalId: string, quieto = false) {
    this.setProposal(proposalId, 'cancelada')
    if (!quieto) this.say({ text: 'Cancelado: nada foi alterado.', tool: null, sources: [] }, 'local')
    this.emit()
  }

  /** Desfaz uma ação gravada por esta conversa (botão Desfazer da resposta). */
  async undo(acaoId: string, ctx: ScreenContext, today: ISODate): Promise<ChatMessage> {
    this.busy = true
    try {
      const only = this.env(ctx, today, newId())
      const reply = await runTool('desfazer', {}, { ...only, acoesDaConversa: [acaoId] })
      return this.say(reply, 'direto')
    } finally {
      this.busy = false
      this.emit()
    }
  }
}
