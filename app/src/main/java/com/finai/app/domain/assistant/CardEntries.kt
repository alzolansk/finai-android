package com.finai.app.domain.assistant

import com.finai.app.data.local.entity.TransacaoEntity
import com.finai.app.data.model.Categorias
import com.finai.app.domain.CardPayment
import com.finai.app.domain.CardPurchase
import com.finai.app.domain.EntryOptions
import com.finai.app.domain.TransactionType
import com.finai.app.domain.importer.MerchantClassifier
import com.finai.app.domain.quickentry.QuickEntryParser
import com.finai.app.domain.toEpochMillis

/**
 * Compra no cartão pelo chat: "comprei um tênis de 300 no nubank em 3x". Grava pelo mesmo caminho
 * do formulário ([com.finai.app.data.repository.FinanceRepository.salvarCompraCartao]): cada
 * parcela entra na fatura do mês dela, e a fatura aparece na Agenda pelo vencimento.
 *
 * Sempre mostra o cartão, as parcelas e o vencimento da primeira fatura e pede o sim: o vencimento
 * só é certo quando há uma fatura aberta desse cartão com fechamento informado
 * ([EntryOptions.resolveCardDue]); fora disso é sugestão.
 */
internal object CardEntries {
    private const val SAYS_CARD = """\b(cartao|cartoes|credito|fatura)\b"""

    /** O cartão dito, casado com um conhecido (nome exato, depois por trecho); um nome novo vale como está. */
    private fun cardOf(said: String?, cards: List<String>): String? {
        val key = Fmt.fold(said.orEmpty()).trim()
        if (key.isEmpty()) return null
        return cards.firstOrNull { Fmt.fold(it) == key } ?: cards.firstOrNull { Fmt.fold(it).contains(key) || key.contains(Fmt.fold(it)) } ?: said!!.trim()
    }

    fun plan(request: ActionRequest, s: AssistantSnapshot): ActionPlan {
        val today = s.today
        val title = "Compra no cartão"
        val phrase = request.args["frase"].orEmpty()
        // "Não foi no cartão": o mesmo pedido vira um gasto por parcela, fora da fatura.
        val offCard = Regex("""\b(boleto|boletos|carne|crediario|pix|debito|dinheiro)\b""").containsMatchIn(Fmt.fold(phrase))
        if (request.args["fora"] == "sim" || offCard) {
            return InstallmentEntries.plan(ActionRequest(ActionPlanner.CREATE_INSTALLMENTS, request.args - "fora" - "cartao" - "vencimento"), s)
        }
        val draft = QuickEntryParser.parse(phrase, today, s.quick)
        // Sem cartão cadastrado ou compra com data futura: o formulário cria o cartão e confere a fatura.
        if (s.cards.isEmpty() || draft.date.isAfter(today)) return ActionPlan(request, PlanState.Unsupported, title, summary = "form")
        val total = request.args["valor"]?.let { QuickEntryParser.parse("x $it", today).cents } ?: draft.cents
            ?: return ActionPlan(request, PlanState.Clarify, title, question = "Qual é o valor da compra?", awaiting = "valor")
        val n = (request.args["parcelas"]?.toIntOrNull() ?: draft.installments ?: 1).coerceIn(1, 48)
        if (total < n) return ActionPlan(request, PlanState.Unsupported, title, summary = "O valor é pequeno demais para dividir em $n parcelas.")

        val explicit = draft.card != null || Regex(SAYS_CARD).containsMatchIn(Fmt.fold(phrase))
        val card = cardOf(request.args["cartao"] ?: draft.card, s.cards) ?: s.cards.singleOrNull()?.takeIf { explicit }
            ?: return ActionPlan(
                request, PlanState.Clarify, title, question = if (explicit) "Em qual cartão?" else "Foi em qual cartão?",
                options = s.cards.take(5).map { PendingOption(it, request.args + ("cartao" to it)) } +
                    // "Em 3x" sem dizer cartão também pode ser boleto ou carnê.
                    listOfNotNull(PendingOption("Não foi no cartão", request.args + ("fora" to "sim")).takeIf { !explicit && n > 1 }),
            )
        val name = draft.description.ifBlank { draft.category ?: "Compra" }
        val category = request.args["categoria"]?.let { MerchantClassifier.normalizeCategoryName(it) } ?: draft.category
            ?: return ActionPlan(request.copy(args = request.args + ("cartao" to card)), PlanState.Clarify, title, question = "Em qual categoria entra \"$name\"?",
                options = Categorias.all.map { PendingOption(it, request.args + ("cartao" to card) + ("categoria" to it)) })

        val resolved = EntryOptions.resolveCardDue(card, draft.date, s.faturas, s.contas)
        // "dia 10" é o próximo dia 10, nunca um que já passou.
        val said = request.args["vencimento"]?.let { IntentParser.futureDate(it, today) ?: ActionPlanner.parseFutureDate(it, today) }
        val due = (said ?: resolved.date)?.takeIf { !it.isBefore(draft.date) }
            ?: return ActionPlan(request.copy(args = request.args + ("cartao" to card) + ("categoria" to category) - "vencimento"), PlanState.Clarify, title,
                question = "Quando vence a fatura do $card em que essa compra entra?", awaiting = "vencimento")

        val entry = TransacaoEntity(
            data = draft.date.toEpochMillis(), descricao = name, valorCentavos = total, categoria = category, contaOrigem = card,
            recorrente = false, origem = "manual", tipo = TransactionType.Gasto.name,
        )
        val payment = CardPayment(card, due, n)
        val parts = CardPurchase.schedule(entry, payment)
        val first = parts.first().second.valorCentavos
        val same = parts.all { it.second.valorCentavos == first }
        val value = when {
            n == 1 -> "em 1×"
            same -> "em $n× de ${Fmt.money(first)}"
            else -> "em $n× (a primeira de ${Fmt.money(first)})"
        }
        val firstDue = Fmt.date(due, today)
        return ActionPlan(
            request.copy(args = request.args + ("cartao" to card) + ("categoria" to category)), PlanState.Confirm, title,
            summary = "Lancei \"$name\" (${Fmt.money(total)}) no $card $value. " +
                (if (n == 1) "Entra na fatura que vence em $firstDue." else "A primeira parcela entra na fatura que vence em $firstDue; as outras, nas faturas dos meses seguintes."),
            preview = parts.map { (d, item) -> (if (n > 1) "${item.parcelaNumero} de $n · " else "") + "${Fmt.money(item.valorCentavos)} · fatura de ${Fmt.dm(d)}" }.take(8) +
                listOfNotNull("… até a fatura de ${Fmt.date(parts.last().first, today)}".takeIf { parts.size > 8 }, "$category · cartão \"$card\""),
            changes = listOf(RowChange.CardBuy(entry, payment)),
            question = "Lanço \"$name\" no $card $value, com a primeira fatura em $firstDue?",
            notes = listOfNotNull(
                "O vencimento veio da última fatura que conheço desse cartão. Se for outro, me diga a data antes de confirmar.".takeIf { said == null && !resolved.confident },
                "A compra não sai do saldo agora: sai quando a fatura for paga.",
            ),
            agendaDate = due,
        )
    }
}
