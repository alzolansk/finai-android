package com.finai.app.domain.assistant

import com.finai.app.domain.balance.DayBalance
import com.finai.app.domain.projection.CashFlowProjection
import com.finai.app.domain.projection.VariableProvision
import java.time.LocalDate
import java.time.YearMonth

/**
 * "Quanto posso guardar em tal dia?": tira o valor na data pedida e protege os dias seguintes e a
 * margem de segurança. A resposta é uma frase, o porquê em uma linha e a próxima data com folga;
 * o método fica em "Ver a conta".
 */
internal object SavingsAnswer {
    /** Abaixo disto não vale chamar de "data com folga". */
    private const val MIN_WORTH_CENTS = 5_000L

    fun run(s: AssistantSnapshot, args: Map<String, String>): ToolResult {
        val today = s.today
        val requested = args["data"]
        val date = if (requested.isNullOrBlank()) today else ActionPlanner.parseFutureDate(requested, today)
        val limit = today.plusMonths(CashFlowProjection.MAX_MONTHS)
        if (date == null || date < today || date > limit) {
            val answer = AssistantAnswer(AnswerKind.Question, "Guardar em qual dia?", headline = "Para qual dia você quer saber? Pode ser de hoje até ${Fmt.date(limit, today)}.",
                options = listOf(AnswerOption("Hoje", "Quanto posso guardar hoje?"), AnswerOption("Fim do mês", "Quanto posso guardar no fim do mês?")))
            return ToolResult("data para guardar", answer.plainText(), answer)
        }
        val wanted = args["valor"]?.let { com.finai.app.domain.quickentry.QuickEntryParser.parse("x $it", today).cents }?.takeIf { it > 0 }
        val end = minOf(YearMonth.from(date).plusMonths(3).atEndOfMonth(), limit)
        // "Sem considerar os gastos do dia a dia" / "só pela Agenda": a conta fica só com o que está lançado.
        val agendaOnly = Fmt.fold(args["estimativa"].orEmpty()).startsWith("n")
        val history = VariableProvision.of(s.contas, s.transacoes, s.dividas, today)
        val provision = history.takeIf { !agendaOnly }
        // Duas contas lado a lado: a da Agenda (só o que está lançado) e a que soma a estimativa do
        // dia a dia. A recomendação usa a segunda; os números da primeira são os que a pessoa vê na Agenda.
        val base = CashFlowProjection.of(s.contas, s.transacoes, s.dividas, today, end)
        val est = provision?.let { CashFlowProjection.of(s.contas, s.transacoes, s.dividas, today, end, provision = it) }
        val p = est ?: base
        val floor = p.lowestFrom(date)!!
        val agendaFloor = base.lowestFrom(date)!!
        // Só uma falta que está na Agenda impede a resposta. A estimativa já está descontada do saldo
        // dos dias seguintes; se ela aperta um dia anterior, isso é dito como estimativa, nunca como falta.
        val priorGap = base.series.filter { it.date < date }.minByOrNull { it.cents }?.takeIf { it.cents < 0 }
        val estimateGap = if (priorGap != null) null else est?.series?.filter { it.date < date }?.minByOrNull { it.cents }?.takeIf { it.cents < 0 }
        val available = if (priorGap == null) (floor.cents - s.marginCents).coerceAtLeast(0) else 0
        val agendaAvailable = (agendaFloor.cents - s.marginCents).coerceAtLeast(0)
        // O dia que a resposta mostra: quando não dá para guardar por causa da estimativa, é o primeiro
        // aperto (a véspera da próxima renda), não o fim da janela de três meses.
        val shown = if (available == 0L && priorGap == null && est != null) firstSqueeze(est, base, date, s.marginCents) ?: floor else floor
        val agendaOnTight = base.balanceOn(shown.date)
        // Quanto a estimativa tira do saldo da Agenda até esse dia.
        val estimated = if (est != null) (agendaOnTight - shown.cents).coerceAtLeast(0) else 0L
        val byEstimate = priorGap == null && available == 0L && agendaAvailable > 0 && estimated > 0
        val day = Fmt.date(date, today)
        val on = if (date == today) "hoje" else "em $day"
        val tight = Fmt.date(shown.date, today)
        val agendaTight = Fmt.date(agendaFloor.date, today)
        val enough = wanted != null && available >= wanted

        // Primeira data depois da pedida em que sobra algo que valha a pena (ou o valor pedido).
        val need = maxOf(wanted ?: 0L, MIN_WORTH_CENTS)
        val later = if (enough || (wanted == null && available >= MIN_WORTH_CENTS)) null else firstWithSlack(p, date, s.marginCents, need, end.minusMonths(1))

        val headline = when {
            priorGap != null -> "Melhor não guardar $on: pela Agenda, antes disso já falta dinheiro (${Fmt.money(-priorGap.cents)} em ${Fmt.date(priorGap.date, today)})."
            agendaOnly && wanted == null && available > 0 -> "Só pelo que está na Agenda, dá para guardar até ${Fmt.money(available)} $on."
            wanted != null && enough -> "Sim, dá para guardar ${Fmt.money(wanted)} $on."
            wanted != null -> "Não dá para guardar ${Fmt.money(wanted)} $on." + if (available > 0) " Cabem até ${Fmt.money(available)}." else ""
            available > 0 -> "Dá para guardar até ${Fmt.money(available)} $on."
            byEstimate -> "${on.replaceFirstChar { it.uppercase() }} sobram ${Fmt.money(agendaAvailable)} para gastar, mas não conte com guardar."
            else -> "${on.replaceFirstChar { it.uppercase() }} não vai dar para guardar."
        }
        val why = when {
            priorGap != null -> null
            available > 0 -> "Guardando isso, ainda sobra sua margem de segurança de ${Fmt.money(s.marginCents)} no dia mais apertado ($tight)."
            byEstimate -> "Pela Agenda, o dia mais apertado depois é $agendaTight, com ${Fmt.money(agendaFloor.cents)}; fora a margem de segurança, ${Fmt.money(agendaAvailable)} ficam livres. " +
                "Seu dia a dia costuma levar uns ${Fmt.money((estimated + 50) / 100 * 100)} até $tight (estimativa, fora da Agenda), então esse valor é para gastar."
            agendaFloor.cents < 0 -> "Pela Agenda, falta dinheiro em $agendaTight: ${Fmt.money(-agendaFloor.cents)}."
            else -> "Pela Agenda, o dia mais apertado depois é $agendaTight, com ${Fmt.money(agendaFloor.cents)}: menos que sua margem de segurança de ${Fmt.money(s.marginCents)}."
        }
        val next = later?.let { (d, cents) -> "A primeira data com folga é ${Fmt.date(d, today)}: até ${Fmt.money(cents)}." }
        val showEstimate = priorGap == null && est != null && provision != null && estimated > 0
        // Aperto anterior que só existe na estimativa: mostra o saldo da Agenda nesse dia ao lado.
        val estimateNote = estimateGap?.let {
            "Em ${Fmt.date(it.date, today)} a Agenda mostra ${Fmt.money(base.balanceOn(it.date))}. Se o dia a dia vier como de costume, esse dinheiro acaba antes da próxima entrada (estimativa, fora da Agenda)."
        }
        val agendaOnlyNote = "Não contei seus gastos do dia a dia. Se eles vierem como de costume, sobra menos.".takeIf { agendaOnly && history != null }
        val answer = AssistantAnswer(AnswerKind.Decision, "Guardar ${if (date == today) "hoje" else "em $day"}" + if (agendaOnly) " · só a Agenda" else "", headline = headline,
            metrics = listOfNotNull(
                AnswerMetric("Dá para guardar", Fmt.money(available), if (available > 0) Tone.Good else Tone.Warn),
                if (date == today) AnswerMetric("Em conta hoje", Fmt.money(base.accountCents))
                else AnswerMetric("Saldo $on", Fmt.money(base.balanceOn(date)), source = AnswerSources.agenda(base, today, date, "De hoje até $day", mark = date)),
                if (priorGap != null) AnswerMetric("Saldo em ${Fmt.date(priorGap.date, today)}", Fmt.money(priorGap.cents), Tone.Bad,
                    AnswerSources.agenda(base, today, priorGap.date, "De hoje até ${Fmt.date(priorGap.date, today)}", mark = priorGap.date))
                else if (showEstimate) AnswerMetric("Saldo em $tight", Fmt.money(agendaOnTight), if (agendaOnTight < 0) Tone.Bad else Tone.Neutral,
                    AnswerSources.agenda(base, date, shown.date, "De $day a $tight", mark = shown.date))
                else AnswerMetric("Dia mais apertado depois", "${Fmt.money(agendaFloor.cents)} em $agendaTight",
                    if (agendaFloor.cents < 0) Tone.Bad else if (agendaFloor.cents < s.marginCents) Tone.Warn else Tone.Neutral,
                    AnswerSources.agenda(base, date, agendaFloor.date, "De $day a $agendaTight", mark = agendaFloor.date)),
                if (showEstimate) AnswerMetric("Gastos do dia a dia até $tight", Fmt.money(-estimated), Tone.Warn,
                    AnswerSources.estimate(s, provision!!, today.plusDays(1), shown.date, estimated)) else null,
            ),
            notes = listOfNotNull(why, next, agendaOnlyNote, estimateNote,
                "Ainda não conheço seus gastos do dia a dia, então esse valor pode ser menor.".takeIf { history == null && available > 0 }).take(2),
            options = listOfNotNull(
                later?.let { (d, _) -> AnswerOption("E em ${Fmt.dm(d)}?", "Quanto posso guardar dia ${Fmt.date(d, today)}?" + if (agendaOnly) " Só pela Agenda." else "") },
                if (agendaOnly) AnswerOption("E com o dia a dia?", "Quanto posso guardar dia $day?").takeIf { history != null }
                else AnswerOption("E só pela Agenda?", "Quanto posso guardar dia $day só pela Agenda?").takeIf { provision != null && priorGap == null },
                AnswerOption("O que vence até lá?", "O que vence nos próximos ${java.time.temporal.ChronoUnit.DAYS.between(today, shown.date).coerceIn(7, 120)} dias?").takeIf { available == 0L },
            ),
            details = listOfNotNull(
                "Conta: menor saldo de $day a ${Fmt.date(p.end, today)} (${Fmt.money(floor.cents)} em ${Fmt.date(floor.date, today)}) menos a margem de segurança de ${Fmt.money(s.marginCents)}.",
                "A Agenda mostra ${Fmt.money(agendaOnTight)} em $tight. Com a estimativa do dia a dia (${Fmt.money(estimated)} até lá), ficariam ${Fmt.money(shown.cents)}.".takeIf { showEstimate },
                "A seu pedido, a conta usa só o que está lançado na Agenda, sem a estimativa dos gastos do dia a dia.".takeIf { agendaOnly && history != null },
                provision?.let { "A estimativa é de cerca de ${Fmt.money(it.monthlyAverageCents)} por mês, pela sua média de ${it.sampleMonths} meses, menos o que já está lançado. Ela não aparece na Agenda." }
                    ?: "Sem dois meses de histórico, não estimei seus gastos do dia a dia: o valor é um teto, não é uma recomendação.".takeIf { history == null },
                "Entram contas, faturas, parcelas e receitas previstas. Entradas futuras precisam se confirmar.",
                "Dinheiro já guardado em metas ou reserva não conta como disponível.",
            ))
        return ToolResult("quanto guardar $on", answer.fullText(), answer)
    }

    /**
     * O primeiro aperto a partir de [from]: o dia em que o saldo com a estimativa fica abaixo da
     * margem e, dali, o ponto mais baixo até a véspera da próxima entrada de peso (um salário, não
     * um reembolso pequeno).
     */
    private fun firstSqueeze(est: CashFlowProjection, base: CashFlowProjection, from: LocalDate, margin: Long): DayBalance? {
        val days = est.series.filter { !it.date.isBefore(from) }
        val start = days.firstOrNull { it.cents < margin }?.date ?: return null
        val biggest = base.movements.maxOfOrNull { it.cents } ?: 0L
        val nextIncome = base.movements.firstOrNull { it.date.isAfter(start) && it.cents > 0 && it.cents * 2 >= biggest }?.date
        val last = nextIncome?.minusDays(1) ?: days.last().date
        return days.filter { !it.date.isBefore(start) && !it.date.isAfter(last) }.minByOrNull { it.cents }
    }

    /** Primeiro dia depois de [from] em que tirar [need] ainda deixa a margem em todos os dias seguintes. */
    private fun firstWithSlack(p: CashFlowProjection, from: LocalDate, margin: Long, need: Long, until: LocalDate): Pair<LocalDate, Long>? {
        val days = p.series
        val suffix = LongArray(days.size)
        for (i in days.indices.reversed()) suffix[i] = if (i == days.lastIndex) days[i].cents else minOf(days[i].cents, suffix[i + 1])
        val i = days.indices.firstOrNull { days[it].date > from && days[it].date <= until && suffix[it] - margin >= need } ?: return null
        return days[i].date to (suffix[i] - margin)
    }
}
