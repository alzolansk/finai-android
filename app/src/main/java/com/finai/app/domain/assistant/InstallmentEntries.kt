package com.finai.app.domain.assistant

import com.finai.app.data.local.entity.TransacaoEntity
import com.finai.app.data.model.Categorias
import com.finai.app.domain.EntryOptions
import com.finai.app.domain.TransactionType
import com.finai.app.domain.importer.MerchantClassifier
import com.finai.app.domain.quickentry.QuickEntryParser
import com.finai.app.domain.toEpochMillis
import java.time.LocalDate

/**
 * Compra parcelada **fora do cartão** (boleto, Pix parcelado, carnê): "274 na Shein em 4 parcelas
 * quinzenais começando hoje". Cada parcela vira um gasto na data dela, então aparece na Agenda e
 * entra no saldo previsto. Parcelado no cartão continua pelo formulário, que sabe a fatura.
 */
internal object InstallmentEntries {
    private const val COUNT = """\b(?:em\s+)?(\d{1,2})\s*(?:x\b|vezes\b|parcelas\b|prestacoes\b)"""
    private const val FORTNIGHT = """\bquinzen\w+|\b(a\s+cada|de)\s+(15|quinze)\s+(em\s+(15|quinze)\s+)?dias\b|\ba\s+cada\s+duas\s+semanas\b"""
    private const val WEEK = """\bseman(al|ais)\b|\b(a\s+cada|de)\s+(7|sete)\s+(em\s+(7|sete)\s+)?dias\b|\b(toda|por|a\s+cada)\s+semana\b"""
    private const val EVERY = """\ba\s+cada\s+(\d{1,2})\s+dias\b"""
    private const val MONTH = """\bmensa(l|is)\b|\b(todo|por|a\s+cada)\s+mes\b"""
    private const val OFF_CARD = """\b(boleto|boletos|carne|crediario|pix|debito|dinheiro)\b"""
    private const val START = """\b(comecando|comeca|comecam|iniciando|a\s+partir\s+de|a\s+primeira(\s+parcela)?(\s+(e|vence|cai|sera|foi))?)\s+(em\s+|no\s+)?(depois\s+de\s+amanha|hoje|amanha|ontem|dia\s+\d{1,2}|\d{1,2}/\d{1,2}(/\d{2,4})?)"""
    private const val CUE = """\b(lanc\w+|registr\w+|anot\w+|adicion\w+|cadastr\w+|gastei|comprei|parcelei|gasto|compra|despesa|pago|paga|paguei)\b"""

    private fun has(f: String, pattern: String) = Regex(pattern).containsMatchIn(f)

    private fun count(f: String): Int? = Regex(COUNT).find(f)?.groupValues?.get(1)?.toIntOrNull()?.takeIf { it in 2..48 }

    /** Dias entre as parcelas; nulo = uma por mês. */
    private fun stepDays(f: String): Int? = when {
        has(f, FORTNIGHT) -> 15
        has(f, WEEK) -> 7
        else -> Regex(EVERY).find(f)?.groupValues?.get(1)?.toIntOrNull()?.takeIf { it in 2..180 }
    }

    /**
     * A frase descreve um parcelado que o chat lança sozinho? Precisa do número de parcelas, de um
     * valor e de um sinal de que não é cartão: o intervalo dito ("quinzenais", "a cada 10 dias")
     * ou a forma ("no boleto", "no Pix"). "Em 3x" sem mais nada continua indo para o formulário.
     */
    fun looksLike(text: String): Boolean {
        val f = Fmt.fold(text)
        if (count(f) == null || !has(f, CUE) || has(f, """\b(cartao|credito|fatura)\b""")) return false
        if (!Regex("""\d""").containsMatchIn(f.replace(Regex(COUNT), " "))) return false
        return stepDays(f) != null || has(f, OFF_CARD)
    }

    fun plan(request: ActionRequest, s: AssistantSnapshot): ActionPlan {
        val today = s.today
        val title = "Compra parcelada"
        val f = Fmt.fold(request.args["frase"].orEmpty())
        val n = request.args["parcelas"]?.toIntOrNull()?.takeIf { it in 2..48 } ?: count(f)
            ?: return ActionPlan(request, PlanState.Clarify, title, question = "Em quantas parcelas?", awaiting = "parcelas")
        val step = stepDays(f)
        val first = Regex(START).find(f)?.let { IntentParser.futureDate(it.value, today) ?: ActionPlanner.parseDate(it.value, today) } ?: today

        // "4 parcelas de 68,50": o valor dito é o de cada uma.
        val eachMatch = Regex("""$COUNT(?:\s+\w+)?\s+de\s+((?:r\$\s*)?\d[\d.,]*)""").find(f)
        val each = eachMatch?.groupValues?.get(2)?.let { QuickEntryParser.parse("x $it", today).cents }
        // O que sobra da frase, sem as parcelas, o intervalo e o início, é um lançamento comum.
        val plain = f.replace(eachMatch?.value ?: "\u0000", " ").replace(Regex(START), " ").replace(Regex(COUNT), " ")
            .replace(Regex("$FORTNIGHT|$WEEK|$EVERY|$MONTH"), " ")
            .replace(Regex("""\b(boleto|boletos|carne|crediario|parcelad[oa]s?|parcelei|dividid[oa]s?|prestacoes|parcelas?)\b"""), " ")
            .replace(Regex("""[,;.]+(\s|$)"""), " ").replace(Regex("""\s+"""), " ").trim()
        val draft = QuickEntryParser.parse(plain, today, s.quick)
        val total = request.args["valor"]?.let { QuickEntryParser.parse("x $it", today).cents } ?: each?.let { it * n } ?: draft.cents
            ?: return ActionPlan(request, PlanState.Clarify, title, question = "Qual é o valor total da compra?", awaiting = "valor")
        if (total < n) return ActionPlan(request, PlanState.Unsupported, title, summary = "O valor é pequeno demais para dividir em $n parcelas.")
        val name = draft.description.ifBlank { "Compra parcelada" }
        val category = request.args["categoria"]?.let { MerchantClassifier.normalizeCategoryName(it) } ?: draft.category
            ?: return ActionPlan(request, PlanState.Clarify, title, question = "Em qual categoria entra \"$name\"?",
                options = Categorias.all.map { PendingOption(it, request.args + ("categoria" to it)) })
        val account = draft.account ?: s.accounts.firstOrNull() ?: EntryOptions.FALLBACK_ACCOUNT

        // Centavos que não dividem certo ficam nas primeiras parcelas: a soma é sempre o total.
        val baseCents = total / n
        val rest = (total % n).toInt()
        val dates = (0 until n).map { i -> if (step != null) first.plusDays(step.toLong() * i) else first.plusMonths(i.toLong()) }
        val entries = dates.mapIndexed { i, date ->
            TransacaoEntity(
                data = date.toEpochMillis(), descricao = "$name · parcela ${i + 1} de $n", valorCentavos = baseCents + if (i < rest) 1 else 0,
                categoria = category, contaOrigem = account, recorrente = false, origem = "manual", tipo = TransactionType.Gasto.name,
            )
        }
        val every = when (step) {
            null -> "uma por mês"
            15 -> "a cada 15 dias"
            7 -> "uma por semana"
            else -> "a cada $step dias"
        }
        val same = entries.all { it.valorCentavos == entries.first().valorCentavos }
        val value = if (same) "$n parcelas de ${Fmt.money(baseCents)}" else "$n parcelas (a primeira de ${Fmt.money(entries.first().valorCentavos)})"
        val list = dates.map { Fmt.dm(it) }.let { if (it.size <= 6) it.dropLast(1).joinToString(", ") + " e " + it.last() else "de ${it.first()} a ${it.last()}" }
        return ActionPlan(
            request.copy(args = request.args + ("categoria" to category)), PlanState.Confirm, title,
            summary = "Lancei \"$name\" (${Fmt.money(total)}) em $value, $every: $list. Cada parcela já aparece na Agenda no dia dela.",
            preview = entries.mapIndexed { i, e -> "${i + 1} de $n · ${Fmt.money(e.valorCentavos)} · ${Fmt.day(dates[i], today)}" } +
                "$category · sai de \"$account\"",
            changes = entries.map { RowChange.Tx(null, it) },
            question = "Lanço \"$name\" em $value, $every?",
            notes = listOfNotNull("As parcelas futuras entram como gastos previstos: já contam no saldo dos próximos dias.".takeIf { dates.any { it.isAfter(today) } }),
            agendaDate = dates.first(),
        )
    }
}
