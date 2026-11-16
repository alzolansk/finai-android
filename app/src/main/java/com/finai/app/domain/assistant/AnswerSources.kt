package com.finai.app.domain.assistant

import com.finai.app.domain.MONTH_NAMES_PT
import com.finai.app.domain.MonthCashFlow
import com.finai.app.domain.projection.CashFlowProjection
import com.finai.app.domain.projection.VariableProvision
import java.time.LocalDate
import java.time.YearMonth

/**
 * As fontes que o chat mostra ao lado de um número ("Agenda", "Estimativa"): os mesmos registros
 * que a tela de origem mostra, para a pessoa conferir. Um valor que **não** está na Agenda (a
 * estimativa do gasto do dia a dia) nunca aparece com a fonte "Agenda".
 */
internal object AnswerSources {
    const val AGENDA = "Agenda"
    const val ESTIMATE = "Estimativa"
    const val PLANS = "Planos"
    const val SPENDING = "Gastos"
    private const val MAX_ROWS = 14

    fun signed(cents: Long) = if (cents < 0) Fmt.money(cents) else "+" + Fmt.money(cents)

    /**
     * O extrato da Agenda de [from] a [to]: o saldo de partida, cada movimento e o saldo depois
     * dele (o "fica" da Agenda). [p] tem de ser a projeção **sem** estimativa e cobrir até [to].
     */
    fun agenda(p: CashFlowProjection, from: LocalDate, to: LocalDate, title: String, mark: LocalDate? = null): AnswerSource {
        val today = p.today
        val start = maxOf(from, today)
        val end = minOf(maxOf(to, start), p.end)
        val opening = if (start == today) p.accountCents else p.balanceOn(start.minusDays(1))
        val moves = p.movements.filter { !it.date.isBefore(start) && !it.date.isAfter(end) }
        val shown = moves.take(MAX_ROWS)
        val rows = buildList {
            add(SourceRow(if (start == today) "Em conta hoje" else "Saldo ao começar ${Fmt.date(start, today)}", Fmt.money(opening)))
            shown.forEach { m ->
                val late = m.movedFrom?.let { " · venceu ${Fmt.dm(it)}" }.orEmpty()
                add(SourceRow("${Fmt.dm(m.date)} · ${Fmt.clean(m.descricao)}", signed(m.cents), m.balanceAfterCents?.let { "fica ${Fmt.money(it)}" }.orEmpty() + late,
                    if (m.cents > 0) Tone.Good else Tone.Neutral))
            }
            if (moves.size > shown.size) add(SourceRow("e mais ${Fmt.count(moves.size - shown.size, "movimento")} na Agenda"))
            if (moves.isEmpty()) add(SourceRow("Nada lançado nesse período"))
            val closing = p.balanceOn(end)
            add(SourceRow("Saldo no fim de ${Fmt.date(end, today)}", Fmt.money(closing), tone = if (closing < 0) Tone.Bad else Tone.Neutral))
        }
        return AnswerSource(AGENDA, title, rows,
            "É o que está lançado na Agenda (renda, contas, faturas e parcelas), com o mesmo saldo que ela mostra em \"fica\".", mark ?: start)
    }

    /** De onde vem a estimativa do gasto do dia a dia: os meses da média e quanto dela ainda não foi lançado. */
    fun estimate(s: AssistantSnapshot, provision: VariableProvision, from: LocalDate, until: LocalDate, spentCents: Long): AnswerSource {
        val today = s.today
        val current = YearMonth.from(today)
        fun name(m: YearMonth) = MONTH_NAMES_PT[m.monthValue - 1]
        val past = (1L..VariableProvision.LOOKBACK).map { current.minusMonths(it) }
            .map { it to VariableProvision.variable(MonthCashFlow.of(s.contas, s.transacoes, s.dividas, it, today)) }.filter { it.second > 0 }
        val rows = past.map { (m, cents) -> SourceRow("Gastos de ${name(m).lowercase()} que não eram fixos", Fmt.money(cents)) } + listOf(
            SourceRow("Média por mês", Fmt.money(provision.monthlyAverageCents)),
            SourceRow("Estimado de ${Fmt.date(from, today)} a ${Fmt.date(until, today)}", Fmt.money(-spentCents), "já descontado o que está lançado", Tone.Warn),
        )
        return AnswerSource(ESTIMATE, "Gastos do dia a dia até ${Fmt.date(until, today)}", rows,
            "Não está na Agenda. É o que você costuma gastar sem lançar antes (mercado, transporte, compras no cartão), pela média dos últimos meses. " +
                "Conforme você lança esses gastos, a estimativa diminui.")
    }
}
