package com.finai.app.ui.components

import android.view.HapticFeedbackConstants
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.outlined.AddComment
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.History
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import com.finai.app.R
import com.finai.app.data.fixtures.FinaiFixtures
import com.finai.app.data.local.entity.ConversaResumo
import com.finai.app.data.model.ChatMessage
import com.finai.app.data.model.ChatRole
import com.finai.app.domain.assistant.ActionStatus
import com.finai.app.domain.assistant.AnswerSource
import com.finai.app.domain.assistant.AssistantAnswer
import com.finai.app.domain.assistant.AssistantLoop
import com.finai.app.domain.assistant.Tone
import com.finai.app.ui.theme.FinaiColors
import com.finai.app.ui.theme.rememberReducedMotion
import kotlinx.coroutines.delay

/**
 * Chat do assistente em tela cheia: conversa sobre os números reais do usuário, com o
 * histórico vindo do Room ([com.finai.app.data.repository.ChatRepository]).
 *
 * Visual de conversa (como ChatGPT/Claude): fundo neutro, cabeçalho com título ao centro,
 * a pergunta num balão discreto à direita e a resposta do assistente **sem balão**, como um
 * texto só — frase, porquê, números, explicação, "a conta" e botões no mesmo bloco.
 *
 * A resposta que chega com o chat aberto é "digitada" ([Reveal]) com um toque háptico leve
 * (`CLOCK_TICK`, sem permissão de vibração; segue o ajuste de vibração ao toque do sistema).
 * Só a apresentação é gradual: o texto já está inteiro no Room. Com as animações do sistema
 * desligadas, aparece de uma vez e sem vibrar.
 *
 * Insets tratados aqui (a Activity é edge-to-edge e este overlay não passa pelo
 * [FinaiPageHeader]): `statusBarsPadding`, `imePadding` e `navigationBarsPadding`.
 */
@Composable
fun ChatOverlay(
    messages: List<ChatMessage>,
    thinking: Boolean,
    draft: String,
    conversations: List<ConversaResumo>,
    currentConversationId: Long,
    onDraftChange: (String) -> Unit,
    onSend: () -> Unit,
    onSuggestion: (String) -> Unit,
    onNewConversation: () -> Unit,
    onOpenConversation: (Long) -> Unit,
    onDeleteConversation: (Long) -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    /** Última ação do assistente que ainda pode ser desfeita (mostra "Desfazer" no cartão dela). */
    undoableActionId: Long? = null,
    onUndoAction: (Long) -> Unit = {},
    onOptionSend: (String) -> Unit = {},
    onOpenAgenda: (java.time.LocalDate) -> Unit = {},
    /** Acompanhamentos pedidos no chat: pausar, retomar e cancelar (estado nulo = cancelar). */
    watchRules: List<com.finai.app.data.local.entity.AcompanhamentoEntity> = emptyList(),
    onWatchState: (com.finai.app.data.local.entity.AcompanhamentoEntity, String?) -> Unit = { _, _ -> },
    /** Fase 9 (P2): lançamento lido de uma frase, à espera de Salvar ou Editar. */
    pendingEntry: com.finai.app.domain.quickentry.QuickDraft? = null,
    /** O lançamento do chat que acabou de ser salvo (mostra Desfazer). */
    entrySaved: Boolean = false,
    onSaveEntry: (com.finai.app.domain.quickentry.QuickDraft) -> Unit = {},
    onEditEntry: (com.finai.app.domain.quickentry.QuickDraft) -> Unit = {},
    onDiscardEntry: () -> Unit = {},
    onUndoEntry: () -> Unit = {},
    /** Fase 9 (P6): fatos confirmados que o assistente leva no prompt ("Sei sobre você"). */
    memory: List<com.finai.app.data.local.entity.MemoriaEntity> = emptyList(),
    onForget: (Long) -> Unit = {},
) {
    var showHistory by rememberSaveable { mutableStateOf(false) }
    var showMemory by rememberSaveable { mutableStateOf(false) }
    // Registrado depois do BackHandler central de FinaiApp, então tem prioridade:
    // com a lista aberta, voltar fecha só a lista.
    BackHandler(enabled = showHistory || showMemory) { showHistory = false; showMemory = false }
    val listState = rememberLazyListState()
    val reducedMotion = rememberReducedMotion()
    val view = LocalView.current

    // Digitação: só a resposta que chega depois de um envio feito com o chat aberto.
    // `known` = mensagens que já estavam na conversa (essas aparecem inteiras).
    var known by remember(currentConversationId) { mutableStateOf<Set<Long>?>(null) }
    var awaiting by remember(currentConversationId) { mutableStateOf(false) }
    var typingId by remember(currentConversationId) { mutableStateOf<Long?>(null) }
    var typed by remember { mutableIntStateOf(0) }
    LaunchedEffect(thinking, currentConversationId) { if (thinking) awaiting = true }
    val lastAi = messages.lastOrNull()?.takeIf { it.role == ChatRole.Ai }
    val knownNow = known
    // Calculado na composição (e não só no efeito) para a resposta nunca piscar inteira
    // um quadro antes de começar a ser digitada.
    val freshId = if (!reducedMotion && awaiting && knownNow != null && lastAi != null && lastAi.id !in knownNow) lastAi.id else null
    val activeTypingId = typingId ?: freshId
    LaunchedEffect(currentConversationId, messages) {
        if (freshId != null) {
            typed = 0
            typingId = freshId
            awaiting = false
        }
        known = (known ?: emptySet()) + messages.map { it.id }
    }
    LaunchedEffect(typingId) {
        val id = typingId ?: return@LaunchedEffect
        val total = messages.firstOrNull { it.id == id }?.let(::revealUnits) ?: 0
        // Resposta longa não demora mais: o passo cresce para caber em ~2,5 s.
        val step = maxOf(2, total / 150)
        var frame = 0
        while (typed < total) {
            delay(16)
            typed = minOf(total, typed + step)
            if (frame % 3 == 0) view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
            // Acompanha o fim da resposta, a menos que a pessoa esteja rolando.
            if (!listState.isScrollInProgress) listState.scrollToItem(messages.lastIndex.coerceAtLeast(0), Int.MAX_VALUE / 2)
            frame++
        }
        typingId = null
        typed = 0
    }

    LaunchedEffect(currentConversationId, messages.size, thinking, pendingEntry, entrySaved) {
        val cards = if (!thinking && (pendingEntry != null || entrySaved)) 1 else 0
        val last = messages.size + (if (thinking) 1 else 0) + cards - 1
        if (last >= 0) listState.animateScrollToItem(last)
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(FinaiColors.Background)
            .statusBarsPadding()
            .imePadding(),
    ) {
        ChatHeader(
            title = when {
                showHistory -> "Conversas"
                showMemory -> "Memória"
                else -> "FinAI"
            },
            status = when {
                showHistory -> "${conversations.size} " + if (conversations.size == 1) "conversa guardada" else "conversas guardadas"
                showMemory -> "O que sei e o que acompanho"
                thinking -> "Analisando seus números"
                activeTypingId != null -> "Respondendo"
                // O que a IA recebe é o resumo agregado (planning.md §4), não o extrato.
                else -> "Assistente financeiro"
            },
            busy = !showHistory && !showMemory && (thinking || activeTypingId != null),
            showBack = showHistory || showMemory,
            onLeading = {
                if (showHistory || showMemory) { showHistory = false; showMemory = false } else showHistory = true
            },
            onNewConversation = { onNewConversation(); showHistory = false; showMemory = false },
            onClose = onClose,
        )

        // Não sair da lambda inline de Column: retorno antecipado desbalanceava os
        // grupos do Compose ao trocar de painel (Stack.pop / ComposerImpl.exitGroup).
        if (showMemory && !showHistory) {
            MemoryPanel(memory, onForget, watchRules, onWatchState, Modifier.weight(1f).fillMaxWidth())
        } else if (showHistory) {
            Column(Modifier.weight(1f).fillMaxWidth()) {
                // A memória abre por aqui também, para não depender da conversa estar vazia.
                Box(Modifier.padding(start = 16.dp)) {
                    MemoryChip(memory.size + watchRules.size) { showHistory = false; showMemory = true }
                }
                ConversationHistory(
                    conversations = conversations,
                    currentConversationId = currentConversationId,
                    onOpen = { id -> onOpenConversation(id); showHistory = false },
                    onDelete = onDeleteConversation,
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                )
            }
        } else {
            LazyColumn(
                state = listState,
                modifier = Modifier.weight(1f).fillMaxWidth(),
                contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = 18.dp, bottom = 12.dp),
                verticalArrangement = Arrangement.spacedBy(22.dp),
            ) {
                if (messages.isEmpty() && !thinking) {
                    item { EmptyChatIntro(memory.size + watchRules.size, Modifier.fillParentMaxHeight(0.82f)) { showMemory = true } }
                }
                items(messages) { message ->
                    // Mensagem que chega com a conversa aberta entra com um fade curto.
                    val isNew = remember(message.id) { known?.let { message.id !in it } ?: false }
                    Appear(animate = isNew && !reducedMotion) {
                        ChatBubble(
                            message = message,
                            budget = if (message.id == activeTypingId) typed else Int.MAX_VALUE,
                            undoableActionId = undoableActionId,
                            onUndoAction = onUndoAction,
                            onOptionSend = onOptionSend,
                            onOpenAgenda = onOpenAgenda,
                            enabled = !thinking,
                        )
                    }
                }
                if (thinking) item { ThinkingIndicator(reducedMotion) }
                if (!thinking && (pendingEntry != null || entrySaved)) {
                    item { ReadyEntryCard(pendingEntry, entrySaved, onSaveEntry, onEditEntry, onDiscardEntry, onUndoEntry) }
                }
            }

            ChatComposer(draft, onDraftChange, onSend, onSuggestion)
        }
    }
}

/** Cabeçalho: histórico à esquerda, título e estado ao centro, nova conversa e fechar à direita. */
@Composable
private fun ChatHeader(
    title: String,
    status: String,
    busy: Boolean,
    showBack: Boolean,
    onLeading: () -> Unit,
    onNewConversation: () -> Unit,
    onClose: () -> Unit,
) {
    Column(Modifier.fillMaxWidth().background(FinaiColors.Background)) {
        Box(Modifier.fillMaxWidth().height(60.dp).padding(horizontal = 6.dp)) {
            Row(Modifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
                HeaderIcon(
                    icon = if (showBack) Icons.AutoMirrored.Filled.ArrowBack else Icons.Outlined.History,
                    description = if (showBack) "Voltar para a conversa" else "Conversas anteriores",
                    onClick = onLeading,
                )
                Spacer(Modifier.weight(1f))
                HeaderIcon(Icons.Outlined.AddComment, "Nova conversa", onNewConversation)
                HeaderIcon(Icons.Filled.Close, "Fechar", onClose)
            }
            Column(Modifier.align(Alignment.Center).padding(horizontal = 96.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    title, fontSize = 16.sp, fontWeight = FontWeight.Bold, color = FinaiColors.TextPrimary,
                    maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.semantics { heading() },
                )
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (busy) PulsingDot()
                    AnimatedContent(
                        targetState = status,
                        transitionSpec = { fadeIn(tween(180)) togetherWith fadeOut(tween(120)) },
                        label = "chatStatus",
                    ) { text ->
                        Text(text, fontSize = 12.sp, color = FinaiColors.TextTertiary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(FinaiColors.BorderHairline))
    }
}

@Composable
private fun PulsingDot() {
    val reduced = rememberReducedMotion()
    val alpha = if (reduced) 1f else {
        val transition = rememberInfiniteTransition(label = "chatBusy")
        transition.animateFloat(0.35f, 1f, infiniteRepeatable(tween(700), RepeatMode.Reverse), label = "chatBusyAlpha").value
    }
    Box(Modifier.size(6.dp).graphicsLayer { this.alpha = alpha }.clip(CircleShape).background(FinaiColors.Emerald))
}

@Composable
private fun HeaderIcon(icon: ImageVector, description: String, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .size(46.dp)
            .clip(CircleShape)
            .clickable(role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = description, tint = FinaiColors.TextSecondary, modifier = Modifier.size(21.dp))
    }
}

/** Sugestões, campo de texto que cresce até cinco linhas e o botão de enviar. */
@Composable
private fun ChatComposer(
    draft: String,
    onDraftChange: (String) -> Unit,
    onSend: () -> Unit,
    onSuggestion: (String) -> Unit,
) {
    val canSend = draft.isNotBlank()
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(FinaiColors.Background)
            .navigationBarsPadding()
            .padding(top = 6.dp, bottom = 8.dp),
    ) {
        LazyRow(
            modifier = Modifier.tipTarget("chat.suggestions"),
            contentPadding = PaddingValues(horizontal = 14.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            items(FinaiFixtures.chatSuggestions) { suggestion ->
                Box(
                    modifier = Modifier
                        .heightIn(min = 40.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .border(1.dp, FinaiColors.BorderSubtle, RoundedCornerShape(12.dp))
                        .clickable(role = Role.Button) { onSuggestion(suggestion) }
                        .padding(horizontal = 14.dp, vertical = 8.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(suggestion, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = FinaiColors.TextBody)
                }
            }
        }
        Row(
            modifier = Modifier
                .padding(start = 14.dp, end = 14.dp, top = 10.dp)
                .fillMaxWidth()
                .clip(RoundedCornerShape(26.dp))
                .background(FinaiColors.Surface)
                .border(1.dp, FinaiColors.BorderSubtle, RoundedCornerShape(26.dp))
                .padding(start = 18.dp, end = 6.dp, top = 6.dp, bottom = 6.dp),
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            BasicTextField(
                value = draft,
                onValueChange = onDraftChange,
                modifier = Modifier.weight(1f).heightIn(min = 40.dp).padding(vertical = 9.dp),
                textStyle = TextStyle(fontSize = 15.sp, lineHeight = 21.sp, color = FinaiColors.TextPrimary),
                cursorBrush = SolidColor(FinaiColors.EmeraldDark),
                maxLines = 5,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Send),
                keyboardActions = KeyboardActions(onSend = { onSend() }),
                decorationBox = { field ->
                    Box(contentAlignment = Alignment.CenterStart) {
                        if (draft.isEmpty()) Text("Pergunte ao FinAI", fontSize = 15.sp, lineHeight = 21.sp, color = FinaiColors.TextMuted)
                        field()
                    }
                },
            )
            val buttonColor by animateColorAsState(
                if (canSend) FinaiColors.InkStrong else FinaiColors.TextPrimary.copy(alpha = 0.08f), tween(160), label = "sendBg",
            )
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .background(buttonColor)
                    .clickable(enabled = canSend, role = Role.Button, onClick = onSend),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    Icons.Filled.ArrowUpward, contentDescription = "Enviar",
                    tint = if (canSend) FinaiColors.OnInkStrong else FinaiColors.TextDisabled, modifier = Modifier.size(20.dp),
                )
            }
        }
        Text(
            "Os valores são calculados pelo app. A IA só explica.",
            fontSize = 12.sp, color = FinaiColors.TextMuted, textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth().padding(top = 8.dp, start = 16.dp, end = 16.dp),
        )
    }
}

/** Entrada com fade e um pequeno deslize; sem animação o conteúdo já nasce visível. */
@Composable
private fun Appear(animate: Boolean, content: @Composable () -> Unit) {
    val progress = remember { Animatable(if (animate) 0f else 1f) }
    LaunchedEffect(Unit) { if (progress.value < 1f) progress.animateTo(1f, tween(240)) }
    Box(
        Modifier.graphicsLayer {
            alpha = progress.value
            translationY = (1f - progress.value) * 10.dp.toPx()
        },
    ) { content() }
}

/**
 * Quanto de uma resposta já apareceu. O orçamento é gasto na ordem em que o bloco é
 * desenhado: texto consome uma unidade por letra, e cada linha de número ou grupo de
 * botões custa [BLOCK_UNITS] (aparecem inteiros, com fade). [revealUnits] soma o mesmo
 * percurso, então as duas contas têm de mudar juntas.
 */
private class Reveal(private var budget: Int) {
    fun text(full: String): String {
        val n = minOf(budget, full.length)
        budget -= n
        return if (n == full.length) full else full.take(n)
    }

    fun block(): Boolean {
        val shown = budget >= BLOCK_UNITS
        budget = maxOf(0, budget - BLOCK_UNITS)
        return shown
    }
}

private const val BLOCK_UNITS = 14

private fun revealUnits(message: ChatMessage): Int {
    val answer = message.answer ?: return AssistantLoop.splitConsulted(message.text).second.length
    val blocks = answer.metrics.size +
        (if (answer.evidence.isNotEmpty()) 1 else 0) +
        (if (answer.details.isNotEmpty()) 1 else 0) +
        (if (answer.options.isNotEmpty()) 1 else 0) +
        (if (answer.action != null) 1 else 0)
    return answer.headline.length + answer.notes.sumOf { it.length } + answer.explanation.length + blocks * BLOCK_UNITS
}

/** Durante a digitação, um cartão `{{rótulo|valor}}` pela metade não aparece cru. */
private fun String.withoutOpenHighlight(): String {
    val open = lastIndexOf("{{")
    return if (open >= 0 && open > lastIndexOf("}}")) substring(0, open) else this
}

@Composable
private fun ChatBubble(
    message: ChatMessage,
    budget: Int,
    undoableActionId: Long?,
    onUndoAction: (Long) -> Unit,
    onOptionSend: (String) -> Unit,
    onOpenAgenda: (java.time.LocalDate) -> Unit,
    enabled: Boolean,
) {
    val answer = message.answer
    val typing = budget != Int.MAX_VALUE
    if (message.role == ChatRole.Me) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            Text(
                message.text, fontSize = 15.sp, lineHeight = 21.sp, color = FinaiColors.TextPrimary,
                modifier = Modifier
                    .widthIn(max = 300.dp)
                    .clip(RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp, bottomStart = 20.dp, bottomEnd = 6.dp))
                    .background(FinaiColors.SurfaceMuted)
                    .padding(horizontal = 16.dp, vertical = 11.dp),
            )
        }
    } else if (answer != null) {
        AssistantAnswerBlock(answer, Reveal(budget), typing, undoableActionId, onUndoAction, onOptionSend, onOpenAgenda, enabled)
    } else {
        // Fase 9: "consultei: …" (o que o app buscou para responder) fica numa linha à parte.
        val (consulted, body) = remember(message.text) { AssistantLoop.splitConsulted(message.text) }
        val shown = if (typing) body.take(budget).withoutOpenHighlight() else body
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            AssistantLabel(consulted?.let { "consultei: $it" }, done = false)
            AiRichText(shown, fontSize = 15.sp, lineHeight = 22.sp, showHighlights = !typing || shown.length == body.length)
        }
    }
}

/** Quem fala: a marca, "FinAI" e, ao lado, o assunto da resposta. */
@Composable
private fun AssistantLabel(detail: String?, done: Boolean) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        AssistantMark(22)
        Text("FinAI", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = FinaiColors.TextPrimary)
        if (!detail.isNullOrBlank()) {
            Text(
                detail, fontSize = 12.sp, fontWeight = FontWeight.Medium,
                color = if (done) FinaiColors.EmeraldDark else FinaiColors.TextTertiary,
                maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false),
            )
        }
    }
}

@Composable
private fun AssistantMark(sizeDp: Int) {
    Image(
        painter = painterResource(R.drawable.finai_mark),
        contentDescription = null,
        modifier = Modifier.size(sizeDp.dp).clip(RoundedCornerShape((sizeDp * 0.3f).dp)),
    )
}

/**
 * Resposta do assistente num bloco só: frase que responde, porquê e próximo passo, números,
 * registros, explicação da IA, "a conta" recolhida e botões. Valores, datas e estado da ação
 * vêm do app; a IA só explica.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AssistantAnswerBlock(
    answer: AssistantAnswer,
    reveal: Reveal,
    typing: Boolean,
    undoableActionId: Long?,
    onUndoAction: (Long) -> Unit,
    onOptionSend: (String) -> Unit,
    onOpenAgenda: (java.time.LocalDate) -> Unit,
    enabled: Boolean,
) {
    val action = answer.action
    val done = action?.status in listOf(ActionStatus.Applied, ActionStatus.AlreadyApplied, ActionStatus.Undone)
    // Mesma ordem do desenho abaixo e de [revealUnits].
    val headline = reveal.text(answer.headline)
    val notes = answer.notes.map { reveal.text(it) }.filter { it.isNotEmpty() }
    val metrics = answer.metrics.filter { reveal.block() }
    val showEvidence = answer.evidence.isNotEmpty() && reveal.block()
    val explanation = reveal.text(answer.explanation)
    val showDetails = answer.details.isNotEmpty() && reveal.block()
    val showOptions = answer.options.isNotEmpty() && reveal.block()
    val showAction = action != null && reveal.block()
    // Fonte aberta na janela ("Agenda", "Estimativa"): os registros por trás do número tocado.
    var openSource by remember { mutableStateOf<AnswerSource?>(null) }

    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        AssistantLabel(answer.title, done)
        if (headline.isNotEmpty()) {
            Text(headline, fontSize = 18.sp, lineHeight = 25.sp, fontWeight = FontWeight.SemiBold, color = FinaiColors.TextPrimary)
        }
        // O porquê e o próximo passo vêm logo depois da resposta, antes dos números.
        notes.forEach { Text(it, fontSize = 15.sp, lineHeight = 22.sp, color = FinaiColors.TextBody) }
        if (metrics.isNotEmpty()) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(FinaiColors.Surface)
                    .border(1.dp, FinaiColors.BorderSubtle, RoundedCornerShape(14.dp)),
            ) {
                metrics.forEachIndexed { index, m ->
                    if (index > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(FinaiColors.BorderHairline))
                    Appear(animate = typing) {
                        Row(
                            Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 11.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                Text(m.label, fontSize = 14.sp, lineHeight = 19.sp, color = FinaiColors.TextSecondary)
                                m.source?.let { source -> SourceChip(source) { openSource = source } }
                            }
                            Text(
                                m.value, fontSize = 15.sp, fontWeight = FontWeight.Bold,
                                color = when (m.tone) {
                                    Tone.Good -> FinaiColors.EmeraldDark
                                    Tone.Bad -> FinaiColors.RoseDark
                                    else -> FinaiColors.TextPrimary
                                },
                            )
                        }
                    }
                }
            }
        }
        if (showEvidence) {
            Appear(animate = typing) {
                Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    answer.evidence.forEach { line ->
                        Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                            Text("•", fontSize = 14.sp, lineHeight = 20.sp, color = FinaiColors.TextMuted)
                            Text(line, fontSize = 14.sp, lineHeight = 20.sp, color = FinaiColors.TextBody)
                        }
                    }
                }
            }
        }
        if (explanation.isNotEmpty()) {
            AiRichText(explanation.withoutOpenHighlight(), fontSize = 15.sp, lineHeight = 22.sp, showHighlights = false)
        }
        // A conta (método, hipóteses, limites) fica recolhida: quem quer conferir abre.
        if (showDetails) {
            var open by rememberSaveable { mutableStateOf(false) }
            Appear(animate = typing) {
                Column {
                    Text(
                        if (open) "Ocultar a conta" else "Ver a conta ›", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = FinaiColors.EmeraldDark,
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .clickable(role = Role.Button) { open = !open }
                            .heightIn(min = 44.dp)
                            .padding(vertical = 12.dp),
                    )
                    if (open) {
                        Column(
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(FinaiColors.SurfaceMuted)
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            answer.details.forEach { Text(it, fontSize = 13.sp, lineHeight = 18.sp, color = FinaiColors.TextSecondary) }
                        }
                    }
                }
            }
        }
        if (showOptions) {
            Appear(animate = typing) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    answer.options.forEach { option ->
                        val primary = option.label == "Confirmar"
                        Box(
                            modifier = Modifier
                                .heightIn(min = 44.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (primary) FinaiColors.EmeraldButton else Color.Transparent)
                                .border(1.dp, if (primary) FinaiColors.EmeraldButton else FinaiColors.BorderSubtle, RoundedCornerShape(12.dp))
                                .clickable(enabled = enabled, role = Role.Button) { onOptionSend(option.send) }
                                .padding(horizontal = 16.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(option.label, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = if (primary) Color.White else FinaiColors.TextBody)
                        }
                    }
                }
            }
        }
        if (answer.sources.isNotEmpty() && !typing) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Fonte", fontSize = 12.sp, color = FinaiColors.TextTertiary)
                answer.sources.forEach { source -> SourceChip(source) { openSource = source } }
            }
        }
        if (showAction && action != null) {
            val id = action.actionId
            val canUndo = id != null && id == undoableActionId && action.canUndo
            if (canUndo || action.agendaDate != null) {
                Appear(animate = typing) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (id != null && canUndo) ActionButton("Desfazer", onClick = { onUndoAction(id) })
                        action.agendaDate?.let { date -> ActionButton("Ver na Agenda", onClick = { onOpenAgenda(date) }) }
                    }
                }
            }
        }
    }
    openSource?.let { source ->
        SourceWindow(source, onClose = { openSource = null }, onOpenAgenda = { date -> openSource = null; onOpenAgenda(date) })
    }
}

/** Botão de fonte ao lado de um número: diz de qual tela ele veio e abre os registros. */
@Composable
private fun SourceChip(source: AnswerSource, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .heightIn(min = 30.dp)
            .clip(RoundedCornerShape(9.dp))
            .background(FinaiColors.SurfaceMuted)
            .clickable(role = Role.Button, onClickLabel = "Ver de onde vem este número", onClick = onClick)
            .padding(horizontal = 9.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Icon(
            if (source.agendaDate != null) Icons.Outlined.CalendarMonth else Icons.Outlined.Info, contentDescription = null,
            tint = FinaiColors.TextSecondary, modifier = Modifier.size(14.dp),
        )
        Text(source.label, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = FinaiColors.TextSecondary)
        Text("›", fontSize = 12.sp, color = FinaiColors.TextMuted)
    }
}

/**
 * Janela da fonte: os registros que somam no número, como aparecem na tela de origem, e o
 * atalho para abrir a Agenda no dia. É só leitura; nada aqui muda um registro.
 */
@Composable
private fun SourceWindow(source: AnswerSource, onClose: () -> Unit, onOpenAgenda: (java.time.LocalDate) -> Unit) {
    Dialog(onDismissRequest = onClose) {
        Column(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(22.dp))
                .background(FinaiColors.Surface)
                .border(1.dp, FinaiColors.BorderSubtle, RoundedCornerShape(22.dp))
                .padding(top = 16.dp, bottom = 14.dp),
        ) {
            Row(Modifier.padding(start = 18.dp, end = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("FONTE · ${source.label.uppercase()}", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = FinaiColors.EmeraldDark)
                    Text(
                        source.title, fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.Bold, color = FinaiColors.TextPrimary,
                        modifier = Modifier.padding(top = 2.dp).semantics { heading() },
                    )
                }
                HeaderIcon(Icons.Filled.Close, "Fechar", onClose)
            }
            LazyColumn(Modifier.padding(top = 8.dp).heightIn(max = 360.dp)) {
                itemsIndexed(source.rows) { index, row ->
                    // Linha sem detalhe e com valor é um saldo (de partida ou de chegada): ganha peso.
                    val total = row.detail.isBlank() && row.value.isNotBlank()
                    if (index > 0) Box(Modifier.fillMaxWidth().padding(horizontal = 18.dp).height(1.dp).background(FinaiColors.BorderHairline))
                    Row(
                        Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                row.label, fontSize = 14.sp, lineHeight = 19.sp, fontWeight = if (total) FontWeight.SemiBold else FontWeight.Normal,
                                color = if (total) FinaiColors.TextPrimary else FinaiColors.TextBody,
                            )
                            if (row.detail.isNotBlank()) Text(row.detail, fontSize = 12.sp, lineHeight = 16.sp, color = FinaiColors.TextTertiary)
                        }
                        if (row.value.isNotBlank()) Text(
                            row.value, fontSize = 14.sp, fontWeight = FontWeight.Bold,
                            color = when (row.tone) {
                                Tone.Good -> FinaiColors.EmeraldDark
                                Tone.Bad -> FinaiColors.RoseDark
                                else -> FinaiColors.TextPrimary
                            },
                        )
                    }
                }
            }
            if (source.note.isNotBlank()) {
                Text(
                    source.note, fontSize = 12.5.sp, lineHeight = 17.sp, color = FinaiColors.TextTertiary,
                    modifier = Modifier.padding(start = 18.dp, end = 18.dp, top = 10.dp),
                )
            }
            Row(Modifier.fillMaxWidth().padding(start = 14.dp, end = 14.dp, top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ActionButton("Fechar", onClick = onClose, modifier = Modifier.weight(1f))
                val date = source.agendaDate
                if (date != null) ActionButton("Abrir a Agenda", onClick = { onOpenAgenda(date) }, modifier = Modifier.weight(1f), primary = true)
            }
        }
    }
}

/** "Pensando": a marca e três pontos em onda, no lugar onde a resposta vai aparecer. */
@Composable
private fun ThinkingIndicator(reducedMotion: Boolean) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        AssistantLabel(null, done = false)
        Row(Modifier.height(22.dp).padding(start = 2.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            if (reducedMotion) {
                repeat(3) { Dot(FinaiColors.TextMuted, size = 7.dp) }
            } else {
                val transition = rememberInfiniteTransition(label = "chatThinking")
                val phase by transition.animateFloat(
                    initialValue = 0f, targetValue = 1f,
                    animationSpec = infiniteRepeatable(tween(1100, easing = LinearEasing)),
                    label = "chatThinkingPhase",
                )
                repeat(3) { index ->
                    // Cada ponto sobe e acende um terço de ciclo depois do anterior.
                    val local = ((phase - index * 0.18f) % 1f + 1f) % 1f
                    val lift = if (local < 0.4f) kotlin.math.sin(local / 0.4f * Math.PI).toFloat() else 0f
                    Dot(
                        FinaiColors.TextSecondary, size = 7.dp,
                        modifier = Modifier.graphicsLayer {
                            alpha = 0.35f + 0.65f * lift
                            translationY = -4.dp.toPx() * lift
                        },
                    )
                }
            }
        }
    }
}

/**
 * Estado inicial da conversa. É apresentação da tela, não uma mensagem: o histórico real
 * vem do Room e começa vazio, sem uma "resposta" da IA que nunca foi gerada.
 */
@Composable
private fun EmptyChatIntro(rememberedCount: Int, modifier: Modifier, onOpenMemory: () -> Unit) {
    Column(
        modifier = modifier.fillMaxWidth().padding(horizontal = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Appear(animate = !rememberReducedMotion()) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                AssistantMark(48)
                Text(
                    "Como posso ajudar?", fontSize = 24.sp, fontWeight = FontWeight.Bold, color = FinaiColors.TextPrimary,
                    textAlign = TextAlign.Center, modifier = Modifier.padding(top = 18.dp).semantics { heading() },
                )
                Text(
                    FinaiFixtures.chatPitch, fontSize = 14.sp, lineHeight = 20.sp, color = FinaiColors.TextTertiary,
                    textAlign = TextAlign.Center, modifier = Modifier.padding(top = 8.dp).widthIn(max = 320.dp),
                )
                MemoryChip(rememberedCount, onOpenMemory)
            }
        }
    }
}

/** "Sei sobre você": abre a lista do que o assistente lembra e acompanha (fase 9, P6). */
@Composable
private fun MemoryChip(count: Int, onClick: () -> Unit) {
    Box(
        Modifier
            .padding(top = 18.dp)
            .heightIn(min = 44.dp)
            .clip(RoundedCornerShape(12.dp))
            .border(1.dp, FinaiColors.BorderSubtle, RoundedCornerShape(12.dp))
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            "Memória e acompanhamentos · $count", fontSize = 13.sp, fontWeight = FontWeight.Medium, color = FinaiColors.TextBody,
        )
    }
}

@Composable
private fun ReadyEntryCard(
    draft: com.finai.app.domain.quickentry.QuickDraft?,
    saved: Boolean,
    onSave: (com.finai.app.domain.quickentry.QuickDraft) -> Unit,
    onEdit: (com.finai.app.domain.quickentry.QuickDraft) -> Unit,
    onDiscard: () -> Unit,
    onUndo: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(FinaiColors.Surface)
            .border(1.dp, if (saved) FinaiColors.EmeraldSoftBorder else FinaiColors.BorderSubtle, RoundedCornerShape(16.dp))
            .padding(14.dp),
    ) {
        if (saved || draft == null) {
            Text("SALVO NA AGENDA", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = FinaiColors.EmeraldDark)
            Row(modifier = Modifier.padding(top = 10.dp).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ActionButton("Desfazer", onClick = onUndo, modifier = Modifier.weight(1f))
                ActionButton("Ok", onClick = onDiscard, modifier = Modifier.weight(1f), primary = true)
            }
        } else {
            Text("LANÇAMENTO PRONTO · NADA FOI SALVO", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = FinaiColors.TextTertiary)
            Text(
                draft.cents?.let { com.finai.app.util.formatBrl(it / 100.0) } ?: "Sem valor",
                fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, color = FinaiColors.TextPrimary, modifier = Modifier.padding(top = 6.dp),
            )
            Text(
                listOfNotNull(draft.description.takeIf { it.isNotBlank() }, draft.category, draft.card ?: draft.account)
                    .joinToString(" · ").ifBlank { draft.type.label },
                fontSize = 13.sp, color = FinaiColors.TextSecondary,
            )
            Row(modifier = Modifier.padding(top = 10.dp).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ActionButton("Descartar", onClick = onDiscard, modifier = Modifier.weight(0.8f))
                ActionButton("Editar", onClick = { onEdit(draft) }, modifier = Modifier.weight(0.8f))
                if (draft.complete) ActionButton("Salvar", onClick = { onSave(draft) }, modifier = Modifier.weight(1f), primary = true)
            }
        }
    }
}

@Composable
private fun MemoryPanel(
    memory: List<com.finai.app.data.local.entity.MemoriaEntity>,
    onForget: (Long) -> Unit,
    watchRules: List<com.finai.app.data.local.entity.AcompanhamentoEntity>,
    onWatchState: (com.finai.app.data.local.entity.AcompanhamentoEntity, String?) -> Unit,
    modifier: Modifier,
) {
    LazyColumn(modifier, contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item { Text("ACOMPANHAMENTOS", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = FinaiColors.TextTertiary) }
        if (watchRules.isEmpty()) item {
            Text("Nenhum. Peça no chat: \"me avise quando couber quitar X\".", fontSize = 13.sp, color = FinaiColors.TextMuted)
        }
        items(watchRules, key = { "w${it.id}" }) { rule ->
            val paused = rule.estado == com.finai.app.domain.assistant.WatchRules.PAUSED
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(FinaiColors.Surface)
                    .border(1.dp, FinaiColors.BorderSubtle, RoundedCornerShape(14.dp)).padding(start = 14.dp, top = 10.dp, bottom = 4.dp, end = 4.dp),
            ) {
                Text(com.finai.app.domain.assistant.WatchRules.describe(rule), fontSize = 13.sp, lineHeight = 18.sp, color = FinaiColors.TextPrimary)
                Text(
                    when {
                        paused -> "Pausado"
                        rule.ultimoResultado == com.finai.app.domain.assistant.WatchRules.MET -> "Condição atendida: veja a Caixa"
                        else -> "Aguardando a condição"
                    },
                    fontSize = 12.sp, color = FinaiColors.TextTertiary, modifier = Modifier.padding(top = 2.dp),
                )
                Row {
                    TextAction(if (paused) "Retomar" else "Pausar", {
                        onWatchState(rule, if (paused) com.finai.app.domain.assistant.WatchRules.ACTIVE else com.finai.app.domain.assistant.WatchRules.PAUSED)
                    })
                    TextAction("Cancelar", { onWatchState(rule, null) }, color = FinaiColors.RoseDark)
                }
            }
        }
        item { Text("O QUE SEI SOBRE VOCÊ", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = FinaiColors.TextTertiary, modifier = Modifier.padding(top = 8.dp)) }
        item {
            Text(
                "Só o que você confirmou no app (\"Já sei\", \"Manter\", respostas do fechamento). Vai para a IA junto com a pergunta, no máximo 10 itens. Fica no aparelho e no backup.",
                fontSize = 12.5.sp, lineHeight = 18.sp, color = FinaiColors.TextSecondary,
            )
        }
        if (memory.isEmpty()) item { Text("Nada guardado ainda.", fontSize = 13.sp, color = FinaiColors.TextMuted, modifier = Modifier.padding(top = 8.dp)) }
        items(memory, key = { it.id }) { fact ->
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(FinaiColors.Surface)
                    .border(1.dp, FinaiColors.BorderSubtle, RoundedCornerShape(14.dp)).padding(start = 14.dp, top = 6.dp, bottom = 6.dp, end = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(fact.texto, fontSize = 13.sp, lineHeight = 18.sp, color = FinaiColors.TextPrimary, modifier = Modifier.weight(1f))
                TextAction("Apagar", { onForget(fact.id) }, color = FinaiColors.RoseDark)
            }
        }
    }
}

/** Lista de conversas guardadas, a mais recente primeiro. Título = primeira pergunta. */
@Composable
private fun ConversationHistory(
    conversations: List<ConversaResumo>,
    currentConversationId: Long,
    onOpen: (Long) -> Unit,
    onDelete: (Long) -> Unit,
    modifier: Modifier = Modifier,
) {
    var pendingDelete by remember { mutableStateOf<ConversaResumo?>(null) }
    if (conversations.isEmpty()) {
        Box(modifier = modifier.padding(32.dp), contentAlignment = Alignment.TopCenter) {
            Text(
                "Nenhuma conversa ainda. As conversas ficam guardadas aqui para você voltar a elas.",
                fontSize = 12.5.sp, lineHeight = 17.sp, color = FinaiColors.TextTertiary, textAlign = TextAlign.Center,
            )
        }
        return
    }
    LazyColumn(
        modifier = modifier,
        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        items(conversations, key = { it.conversaId }) { conversa ->
            val current = conversa.conversaId == currentConversationId
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(FinaiColors.Surface)
                    .border(
                        1.dp,
                        if (current) FinaiColors.EmeraldSoftBorder else FinaiColors.BorderHairline,
                        RoundedCornerShape(16.dp),
                    )
                    .clickable { onOpen(conversa.conversaId) }
                    .padding(start = 14.dp, top = 11.dp, bottom = 11.dp, end = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        conversa.titulo ?: "Conversa sem pergunta",
                        fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = FinaiColors.TextPrimary,
                        maxLines = 1, overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        (if (current) "Aberta · " else "") + conversationDateLabel(conversa.ultima) +
                            " · ${conversa.total} " + if (conversa.total == 1) "mensagem" else "mensagens",
                        fontSize = 12.sp, color = FinaiColors.TextTertiary, modifier = Modifier.padding(top = 2.dp),
                    )
                }
                HeaderIcon(Icons.Outlined.DeleteOutline, "Apagar conversa") { pendingDelete = conversa }
            }
        }
    }
    pendingDelete?.let { conversa ->
        AlertDialog(
            onDismissRequest = { pendingDelete = null },
            title = { Text("Apagar conversa?") },
            text = { Text("\"${conversa.titulo ?: "Conversa"}\" e todas as mensagens dela serão apagadas.") },
            confirmButton = {
                TextButton(onClick = { onDelete(conversa.conversaId); pendingDelete = null }) { Text("Apagar") }
            },
            dismissButton = { TextButton(onClick = { pendingDelete = null }) { Text("Cancelar") } },
        )
    }
}

private fun conversationDateLabel(millis: Long): String {
    val dateTime = java.time.Instant.ofEpochMilli(millis).atZone(java.time.ZoneId.systemDefault())
    val days = java.time.temporal.ChronoUnit.DAYS.between(dateTime.toLocalDate(), java.time.LocalDate.now())
    val time = dateTime.format(java.time.format.DateTimeFormatter.ofPattern("HH:mm"))
    return when (days) {
        0L -> "hoje, $time"
        1L -> "ontem, $time"
        else -> dateTime.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"))
    }
}
