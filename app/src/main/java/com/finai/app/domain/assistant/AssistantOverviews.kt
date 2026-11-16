package com.finai.app.domain.assistant

import com.finai.app.domain.BudgetTone
import com.finai.app.domain.DebtSchedule
import com.finai.app.domain.MONTH_NAMES_PT
import com.finai.app.domain.TransactionType
import com.finai.app.domain.isOpenReserve
import com.finai.app.domain.isRecurringSeries
import com.finai.app.domain.occurrenceFor
import com.finai.app.domain.plans.GoalConflictResolver
import com.finai.app.domain.projection.CashFlowProjection
import com.finai.app.domain.toLocalDate
import java.time.LocalDate
import java.time.YearMonth

/**
 * Consultas de "o que eu tenho cadastrado": dívidas, metas, limites, gastos fixos, faturas, o
 * dia da Agenda e as próximas entradas. São listas do que já está no app, sem estimativa, com a
 * fonte ao lado para a pessoa conferir na tela de origem.
 */
internal object Overviews {
    private fun brl(c: Long) = Fmt.money(c)
    private fun month(m: YearMonth, today: LocalDate) = MONTH_NAMES_PT[m.monthValue - 1].lowercase() + if (m.year != today.year) " de ${m.year}" else ""

    fun debts(s: AssistantSnapshot): ToolResult {
        val today = s.today
        val debts = s.openDebts.sortedByDescending { it.valorAbertoCentavos }
        if (debts.isEmpty()) {
            val answer = AssistantAnswer(AnswerKind.Query, "Suas dívidas", headline = "Você não tem dívida em aberto cadastrada em Planos.")
            return ToolResult("dívidas", answer.plainText(), answer)
        }
        val total = debts.sumOf { it.valorAbertoCentavos }
        val monthly = debts.filter { it.parcelasRestantes > 0 }.sumOf { minOf(it.valorParcelaCentavos, it.valorAbertoCentavos) }
        val last = debts.mapNotNull { DebtSchedule.lastInstallmentMonth(it, today) }.maxOrNull()
        fun line(d: com.finai.app.data.local.entity.DividaEntity) = buildString {
            append("${Fmt.clean(d.nome)}: ${brl(d.valorAbertoCentavos)} em aberto")
            if (d.parcelasRestantes > 0) append(" · ${Fmt.count(d.parcelasRestantes, "parcela")} de ${brl(d.valorParcelaCentavos)}")
            DebtSchedule.nextDue(d)?.let { append(" · próxima ${Fmt.date(it, today)}" + if (it.isBefore(today)) " (atrasada)" else "") }
            DebtSchedule.lastInstallmentMonth(d, today)?.let { append(" · termina em ${month(it, today)}") }
        }
        val rows = debts.map { d ->
            SourceRow(Fmt.clean(d.nome), brl(d.valorAbertoCentavos), listOfNotNull(
                "${Fmt.count(d.parcelasRestantes, "parcela")} de ${brl(d.valorParcelaCentavos)}".takeIf { d.parcelasRestantes > 0 },
                DebtSchedule.nextDue(d)?.let { "próxima ${Fmt.date(it, today)}" },
            ).joinToString(" · "))
        }
        val source = AnswerSource(AnswerSources.PLANS, "Compromissos em aberto", rows, "É o que está em Planos › Compromissos. O valor em aberto é o cadastrado, não a cotação do credor.")
        val answer = AssistantAnswer(
            AnswerKind.Query, "Suas dívidas", headline = "Você deve ${brl(total)} em ${Fmt.count(debts.size, "dívida")}.",
            metrics = listOfNotNull(
                AnswerMetric("Total em aberto", brl(total), source = source),
                AnswerMetric("Parcelas por mês", brl(monthly)).takeIf { monthly > 0 },
                last?.let { AnswerMetric("Livre das parcelas em", month(it, today)) },
            ),
            evidence = debts.take(6).map(::line) + listOfNotNull("e mais ${debts.size - 6} em Planos".takeIf { debts.size > 6 }),
            options = debts.take(2).map { AnswerOption("Quando quito ${Fmt.clean(it.nome)}?", "Quando posso quitar ${it.nome}?") },
        )
        return ToolResult("dívidas em aberto", answer.fullText(), answer, debts.singleOrNull()?.let { listOf(EntityRef(EntityRef.DEBT, it.id, it.nome)) }.orEmpty())
    }

    fun goals(s: AssistantSnapshot): ToolResult {
        val today = s.today
        val goals = s.openGoals.sortedBy { it.prioridade }
        if (goals.isEmpty()) {
            val answer = AssistantAnswer(AnswerKind.Query, "Suas metas", headline = "Você ainda não tem meta nem reserva cadastrada em Planos.",
                options = listOf(AnswerOption("Criar uma meta", "Crie a meta Reserva de R$ 3.000 para dezembro de 2027")))
            return ToolResult("metas", answer.plainText(), answer)
        }
        val saved = goals.sumOf { it.valorGuardadoCentavos }
        val asks = GoalConflictResolver.asks(s.objetivos, today)
        val asked = asks.sumOf { it.monthlyCents }
        val fits = s.capacity.cabeGuardarCents
        fun line(g: com.finai.app.data.local.entity.ObjetivoEntity): String =
            if (g.isOpenReserve) "${Fmt.clean(g.nome)}: ${brl(g.valorGuardadoCentavos)} guardados (reserva sem valor-alvo)"
            else {
                val pct = if (g.valorAlvoCentavos > 0) (g.valorGuardadoCentavos * 100 / g.valorAlvoCentavos).coerceIn(0, 100) else 0
                val ask = asks.firstOrNull { it.id == g.id }?.monthlyCents
                "${Fmt.clean(g.nome)}: ${brl(g.valorGuardadoCentavos)} de ${brl(g.valorAlvoCentavos)} ($pct%) · até ${month(YearMonth.from(g.prazo.toLocalDate()), today)}" +
                    (ask?.takeIf { it > 0 }?.let { " · pede ${brl(it)} por mês" } ?: "")
            }
        val source = AnswerSource(AnswerSources.PLANS, "Metas e reservas", goals.map { g ->
            SourceRow(Fmt.clean(g.nome), brl(g.valorGuardadoCentavos), if (g.isOpenReserve) "reserva contínua" else "de ${brl(g.valorAlvoCentavos)}")
        }, "É o que está em Planos › Metas. Dinheiro guardado em meta não conta como livre para gastar.")
        val answer = AssistantAnswer(
            AnswerKind.Query, "Suas metas", headline = "Você tem ${brl(saved)} guardados em ${Fmt.count(goals.size, "meta")}.",
            metrics = listOfNotNull(
                AnswerMetric("Guardado ao todo", brl(saved), source = source),
                AnswerMetric("As metas pedem por mês", brl(asked)).takeIf { asked > 0 },
                AnswerMetric("Cabe guardar por mês", brl(fits), if (fits >= asked) Tone.Good else Tone.Warn).takeIf { asked > 0 },
            ),
            evidence = goals.take(6).map(::line),
            notes = listOfNotNull("Juntas, as metas pedem mais do que cabe guardar por mês.".takeIf { asked > fits && asked > 0 }),
            details = listOf("\"Cabe guardar\" é a média do que sobra nos próximos 6 meses, com o que está lançado."),
            options = goals.take(2).map { AnswerOption("Como está ${Fmt.clean(it.nome)}?", "Como está a meta ${it.nome}?") },
        )
        return ToolResult("metas e reservas", answer.fullText(), answer, goals.singleOrNull()?.let { listOf(EntityRef(EntityRef.GOAL, it.id, it.nome)) }.orEmpty())
    }

    fun budgets(s: AssistantSnapshot): ToolResult {
        val list = AssistantTools.budgets(s).sortedByDescending { it.progress }
        if (list.isEmpty()) {
            val answer = AssistantAnswer(AnswerKind.Query, "Limites do mês", headline = "Você não definiu limite de gasto para este mês.",
                notes = listOf("Para criar um, diga por exemplo: \"defina o limite de Lazer em R$ 400\"."))
            return ToolResult("limites do mês", answer.plainText(), answer)
        }
        val over = list.filter { it.spentCents > it.limitCents }
        val warn = list.filter { it.spentCents <= it.limitCents && it.tone != BudgetTone.Ok }
        fun line(b: com.finai.app.domain.BudgetProgress) = "${b.categoria}: ${brl(b.spentCents)} de ${brl(b.limitCents)}" + when {
            b.spentCents > b.limitCents -> " · passou ${brl(b.spentCents - b.limitCents)}"
            else -> " · restam ${brl(b.limitCents - b.spentCents)}"
        }
        val source = AnswerSource(AnswerSources.SPENDING, "Limites de ${month(YearMonth.from(s.today), s.today)}", list.map { b ->
            SourceRow(b.categoria, brl(b.spentCents), "limite ${brl(b.limitCents)}", if (b.spentCents > b.limitCents) Tone.Bad else Tone.Neutral)
        }, "É o que a tela Gastos mostra: o gasto do mês até hoje em cada categoria com limite. Compra no cartão conta pela data da compra.")
        val answer = AssistantAnswer(
            AnswerKind.Query, "Limites do mês",
            headline = when {
                over.isNotEmpty() -> "Você passou do limite em ${over.joinToString(", ") { it.categoria }}."
                warn.isNotEmpty() -> "Nenhum limite estourado, mas ${warn.joinToString(", ") { it.categoria }} ${if (warn.size == 1) "está" else "estão"} perto do teto."
                else -> "Todos os seus limites estão dentro do combinado."
            },
            evidence = list.take(8).map(::line),
            sources = listOf(source),
        )
        return ToolResult("limites do mês", answer.fullText(), answer)
    }

    /** O que se repete todo mês: gastos recorrentes, parcelas de dívida e a renda fixa. */
    fun fixed(s: AssistantSnapshot): ToolResult {
        val today = s.today
        val current = YearMonth.from(today)
        val series = s.transacoes.filter { it.isRecurringSeries }.mapNotNull { it.occurrenceFor(current) }
        val spend = series.filter { it.tipo == TransactionType.Gasto.name }.sortedByDescending { it.valorCentavos }
        val income = series.filter { it.tipo == TransactionType.Receita.name }
        val debts = s.openDebts.filter { it.parcelasRestantes > 0 }
        val bills = s.contas.filter { it.recorrente && it.tipo != "a_receber" && YearMonth.from(it.vencimento.toLocalDate()) == current }
        val rows = spend.map { Triple(Fmt.clean(it.descricao.ifBlank { it.categoria }), it.valorCentavos, "dia ${it.data.toLocalDate().dayOfMonth}") } +
            bills.map { Triple(Fmt.clean(it.nome), it.valorCentavos, "dia ${it.vencimento.toLocalDate().dayOfMonth}") } +
            debts.map { Triple(Fmt.clean(it.nome), minOf(it.valorParcelaCentavos, it.valorAbertoCentavos), "parcela, faltam ${it.parcelasRestantes}") }
        val total = rows.sumOf { it.second }
        val incomeTotal = income.sumOf { it.valorCentavos }
        if (rows.isEmpty()) {
            val answer = AssistantAnswer(AnswerKind.Query, "Gastos fixos", headline = "Você não tem gasto marcado como \"todo mês\" nem parcela de dívida.",
                notes = listOf("Para criar um, lance o gasto no \"+\" e ligue \"Todo mês\"."))
            return ToolResult("gastos fixos", answer.plainText(), answer)
        }
        val sorted = rows.sortedByDescending { it.second }
        val source = AnswerSource(AnswerSources.AGENDA, "O que se repete em ${month(current, today)}", sorted.map { SourceRow(it.first, brl(it.second), it.third) },
            "São os lançamentos marcados como \"todo mês\" e as parcelas de dívida. Fatura de cartão e gasto avulso não entram.", today)
        val answer = AssistantAnswer(
            AnswerKind.Query, "Gastos fixos", headline = "Seus gastos fixos somam ${brl(total)} por mês, em ${Fmt.count(rows.size, "item", "itens")}.",
            metrics = listOfNotNull(
                AnswerMetric("Fixos por mês", brl(total), source = source),
                AnswerMetric("Renda fixa por mês", brl(incomeTotal), Tone.Good).takeIf { incomeTotal > 0 },
                AnswerMetric("Sobra depois dos fixos", brl(incomeTotal - total), if (incomeTotal - total < 0) Tone.Bad else Tone.Neutral).takeIf { incomeTotal > 0 },
            ),
            evidence = sorted.take(8).map { "${it.first}: ${brl(it.second)} · ${it.third}" } + listOfNotNull("e mais ${sorted.size - 8} na Agenda".takeIf { sorted.size > 8 }),
            details = listOf("A sobra depois dos fixos ainda paga as faturas de cartão e os gastos do dia a dia."),
        )
        return ToolResult("gastos fixos do mês", answer.fullText(), answer)
    }

    /** Faturas de cartão em aberto; com [card], os itens da fatura desse cartão. */
    fun invoices(s: AssistantSnapshot, card: String): ToolResult {
        val today = s.today
        val bills = s.contas.associateBy { it.id }
        val open = s.faturas.mapNotNull { f -> bills[f.contaId]?.takeIf { it.status != "pago" }?.let { f to it } }.sortedBy { it.second.vencimento }
        if (open.isEmpty()) {
            val answer = AssistantAnswer(AnswerKind.Query, "Faturas", headline = "Você não tem fatura de cartão em aberto.")
            return ToolResult("faturas em aberto", answer.plainText(), answer)
        }
        fun items(id: Long) = s.transacoes.filter { it.faturaId == id }
        val q = Fmt.fold(card)
        val picked = if (q.isBlank()) open.singleOrNull() else {
            // O nome exato do cartão vence ("nubank" não é "nubank camylla"); cartões diferentes = lista para escolher.
            val found = open.filter { Fmt.fold(it.first.referencia) == q || Fmt.fold(it.second.nome).removePrefix("fatura").trim() == q }
                .ifEmpty { NameMatch.find(q, open) { it.first.referencia + " " + it.second.nome } }
            // Mais de uma fatura do mesmo cartão: a que vence primeiro é a que a pessoa quer ver.
            if (found.map { Fmt.fold(it.first.referencia) }.distinct().size == 1) found.minByOrNull { it.second.vencimento } else null
        }
        if (picked != null) {
            val (f, bill) = picked
            val list = items(f.id).sortedByDescending { it.valorCentavos }
            val due = bill.vencimento.toLocalDate()
            val byCategory = list.filter { it.valorCentavos > 0 }.groupBy { it.categoria }.mapValues { e -> e.value.sumOf { it.valorCentavos } }.entries.sortedByDescending { it.value }
            val source = AnswerSource(AnswerSources.AGENDA, Fmt.clean(bill.nome), list.take(14).map {
                SourceRow("${Fmt.dm(it.data.toLocalDate())} · ${Fmt.clean(it.descricao.ifBlank { it.categoria })}", brl(it.valorCentavos), it.categoria)
            } + listOfNotNull(SourceRow("e mais ${Fmt.count(list.size - 14, "compra")} na fatura").takeIf { list.size > 14 }),
                "São as compras dentro da fatura, como aparecem ao tocar nela na Agenda. A fatura sai do saldo no vencimento.", due)
            val answer = AssistantAnswer(
                AnswerKind.Query, Fmt.clean(bill.nome),
                headline = "${Fmt.clean(bill.nome)} está em ${brl(bill.valorCentavos)} e vence em ${Fmt.date(due, today)}" + if (due.isBefore(today)) " (atrasada)." else ".",
                metrics = listOfNotNull(
                    AnswerMetric("Total da fatura", brl(bill.valorCentavos), source = source),
                    AnswerMetric("Compras", list.size.toString()).takeIf { list.isNotEmpty() },
                    byCategory.firstOrNull()?.let { AnswerMetric("Onde mais pesou", "${it.key} · ${brl(it.value)}") },
                ),
                evidence = list.take(5).map { "${Fmt.dm(it.data.toLocalDate())}: ${Fmt.clean(it.descricao.ifBlank { it.categoria })}, ${brl(it.valorCentavos)}" },
                details = listOf("As compras contam nos seus gastos pela data da compra; no saldo, o que sai é a fatura inteira no vencimento."),
            )
            return ToolResult("fatura ${Fmt.clean(bill.nome)}", answer.fullText(), answer, listOf(EntityRef(EntityRef.BILL, bill.id, bill.nome)))
        }
        val total = open.sumOf { it.second.valorCentavos }
        val source = AnswerSource(AnswerSources.AGENDA, "Faturas em aberto", open.map { (f, bill) ->
            SourceRow("${Fmt.dm(bill.vencimento.toLocalDate())} · ${Fmt.clean(bill.nome)}", brl(bill.valorCentavos), Fmt.count(items(f.id).size, "compra"))
        }, "São as faturas que aparecem na Agenda, cada uma no dia do vencimento.", open.first().second.vencimento.toLocalDate())
        val answer = AssistantAnswer(
            AnswerKind.Query, "Faturas em aberto", headline = "Você tem ${brl(total)} em ${Fmt.count(open.size, "fatura")} em aberto.",
            metrics = listOf(AnswerMetric("Total das faturas", brl(total), source = source)),
            evidence = open.take(6).map { (f, bill) -> "${Fmt.clean(bill.nome)}: ${brl(bill.valorCentavos)} · vence ${Fmt.date(bill.vencimento.toLocalDate(), today)} · ${Fmt.count(items(f.id).size, "compra")}" },
            options = open.take(3).map { (_, bill) -> AnswerOption(Fmt.clean(bill.nome), "O que tem na ${bill.nome}?") },
        )
        return ToolResult("faturas em aberto", answer.fullText(), answer)
    }

    /** "O que tem dia 30/11?": o que entra e o que sai nesse dia, e com quanto a pessoa termina. */
    fun day(s: AssistantSnapshot, args: Map<String, String>): ToolResult {
        val today = s.today
        val date = (ActionPlanner.parseFutureDate(args["data"], today) ?: today).coerceIn(today, today.plusMonths(CashFlowProjection.MAX_MONTHS))
        val p = CashFlowProjection.of(s.contas, s.transacoes, s.dividas, today, date)
        val moves = p.movements.filter { it.date == date }
        val inCents = moves.filter { it.cents > 0 }.sumOf { it.cents }
        val outCents = moves.filter { it.cents < 0 }.sumOf { -it.cents }
        val end = p.balanceOn(date)
        val on = Fmt.day(date, today)
        val source = AnswerSources.agenda(p, date, date, "Dia ${Fmt.date(date, today)}", mark = date)
        val answer = AssistantAnswer(
            AnswerKind.Query, "Agenda de ${Fmt.date(date, today)}",
            headline = when {
                moves.isEmpty() -> "Não há nada lançado para $on. Você termina o dia com ${brl(end)}."
                inCents > 0 && outCents > 0 -> "Em ${Fmt.date(date, today)} entram ${brl(inCents)} e saem ${brl(outCents)}. Você termina o dia com ${brl(end)}."
                inCents > 0 -> "Em ${Fmt.date(date, today)} entram ${brl(inCents)}. Você termina o dia com ${brl(end)}."
                else -> "Em ${Fmt.date(date, today)} saem ${brl(outCents)}. Você termina o dia com ${brl(end)}."
            },
            metrics = listOf(AnswerMetric("Saldo no fim do dia", brl(end), if (end < 0) Tone.Bad else if (end < s.marginCents) Tone.Warn else Tone.Neutral, source)),
            evidence = moves.take(8).map { "${Fmt.clean(it.descricao)}: ${AnswerSources.signed(it.cents)}" + (it.balanceAfterCents?.let { b -> " · fica ${brl(b)}" } ?: "") } +
                listOfNotNull("e mais ${moves.size - 8} na Agenda".takeIf { moves.size > 8 }),
            details = listOf("É o que está lançado na Agenda. Gasto do dia a dia que ainda não foi lançado não entra."),
        )
        return ToolResult("agenda de ${Fmt.date(date, today)}", answer.fullText(), answer)
    }

    /** Próximas entradas de dinheiro: salário, partes do salário, extras e contas a receber. */
    fun incomes(s: AssistantSnapshot, args: Map<String, String>): ToolResult {
        val today = s.today
        val days = (args["dias"]?.toLongOrNull() ?: 45).coerceIn(7, 180)
        val end = today.plusDays(days)
        val p = CashFlowProjection.of(s.contas, s.transacoes, s.dividas, today, end)
        val inflows = p.movements.filter { it.cents > 0 }
        if (inflows.isEmpty()) {
            val answer = AssistantAnswer(AnswerKind.Query, "Próximas entradas", headline = "Não há entrada lançada até ${Fmt.date(end, today)}.",
                notes = listOf("Cadastre sua renda em Configurações › Minha renda para o app prever os próximos recebimentos."))
            return ToolResult("próximas entradas", answer.plainText(), answer)
        }
        val first = inflows.first()
        val total = inflows.sumOf { it.cents }
        val source = AnswerSource(AnswerSources.AGENDA, "Entradas até ${Fmt.date(end, today)}", inflows.take(14).map {
            SourceRow("${Fmt.dm(it.date)} · ${Fmt.clean(it.descricao)}", AnswerSources.signed(it.cents), it.balanceAfterCents?.let { b -> "fica ${brl(b)}" }.orEmpty(), Tone.Good)
        }, "São as receitas e contas a receber que estão na Agenda. Entrada futura só vale quando se confirmar.", first.date)
        val answer = AssistantAnswer(
            AnswerKind.Query, "Próximas entradas",
            headline = "Sua próxima entrada é ${Fmt.clean(first.descricao)}, ${brl(first.cents)} em ${Fmt.day(first.date, today)}.",
            metrics = listOf(AnswerMetric("Entra até ${Fmt.date(end, today)}", brl(total), Tone.Good, source)),
            evidence = inflows.take(6).map { "${Fmt.dm(it.date)}: ${Fmt.clean(it.descricao)}, ${brl(it.cents)}" } + listOfNotNull("e mais ${inflows.size - 6} na Agenda".takeIf { inflows.size > 6 }),
        )
        return ToolResult("próximas entradas", answer.fullText(), answer)
    }
}
