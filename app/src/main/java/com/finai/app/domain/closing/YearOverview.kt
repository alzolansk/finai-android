package com.finai.app.domain.closing

import com.finai.app.data.local.entity.ContaEntity
import com.finai.app.data.local.entity.DividaEntity
import com.finai.app.data.local.entity.TransacaoEntity
import com.finai.app.domain.MONTH_NAMES_PT
import com.finai.app.domain.MonthCashFlow
import com.finai.app.domain.spending.SpendingAnalysis
import com.finai.app.util.formatBrl0
import java.time.LocalDate
import java.time.YearMonth

/** Um mês do ano em caixa. [partial] = o mês de hoje: entra e sai contam o mês inteiro previsto. */
data class YearMonthFlow(val month: YearMonth, val inCents: Long, val outCents: Long, val partial: Boolean) {
    val leftCents: Long get() = inCents - outCents
}

/** Gasto mensal médio de uma categoria nos três últimos meses fechados contra os três anteriores. */
data class CategoryTrend(val categoria: String, val recentMonthlyCents: Long, val previousMonthlyCents: Long) {
    val diffCents: Long get() = recentMonthlyCents - previousMonthlyCents

    fun sentence(): String = "$categoria: ${formatBrl0(recentMonthlyCents / 100.0)} por mês nos últimos três meses, " +
        "${formatBrl0(kotlin.math.abs(diffCents) / 100.0)} ${if (diffCents > 0) "a mais" else "a menos"} que nos três anteriores."
}

/**
 * A visão do ano: a sobra de cada mês e o que mudou no gasto. A tela Gastos já mostrava quanto se
 * gastou por mês; faltava ver se o ano está fechando no azul e quais categorias estão subindo.
 *
 * Sem conta própria: entra, sai e sobra de cada mês vêm de [MonthCashFlow] (os mesmos números da
 * Agenda › mês e do fechamento); o gasto por categoria vem de [SpendingAnalysis.monthEntries]
 * (consumo, pela data da compra).
 */
data class YearOverview(val year: Int, val months: List<YearMonthFlow>, val trends: List<CategoryTrend>) {
    /** Só meses fechados: o mês de hoje ainda vai mudar. */
    private val closed get() = months.filter { !it.partial }
    val closedMonths: Int get() = closed.size
    val inCents: Long get() = closed.sumOf { it.inCents }
    val outCents: Long get() = closed.sumOf { it.outCents }
    val leftCents: Long get() = inCents - outCents
    val best: YearMonthFlow? get() = closed.maxByOrNull { it.leftCents }
    val worst: YearMonthFlow? get() = closed.minByOrNull { it.leftCents }?.takeIf { closed.size > 1 }

    /** Sem nenhum mês com movimento, não há o que mostrar. */
    val isEmpty: Boolean get() = months.none { it.inCents != 0L || it.outCents != 0L }

    fun headline(): String = when {
        closedMonths == 0 -> "O primeiro mês de $year ainda está em andamento."
        leftCents >= 0 -> "Sobraram ${formatBrl0(leftCents / 100.0)} em $closedMonths ${if (closedMonths == 1) "mês fechado" else "meses fechados"}."
        else -> "Faltaram ${formatBrl0(-leftCents / 100.0)} em $closedMonths ${if (closedMonths == 1) "mês fechado" else "meses fechados"}."
    }

    fun extremes(): String? {
        val b = best ?: return null
        val w = worst ?: return null
        if (b.month == w.month) return null
        fun name(m: YearMonth) = MONTH_NAMES_PT[m.monthValue - 1].lowercase()
        fun signed(c: Long) = if (c < 0) "−" + formatBrl0(-c / 100.0) else formatBrl0(c / 100.0)
        return "Melhor mês: ${name(b.month)} (${signed(b.leftCents)}). Mais apertado: ${name(w.month)} (${signed(w.leftCents)})."
    }

    companion object {
        /** Mudança que vale mencionar: pelo menos R$ 50 por mês e 20% do valor anterior. */
        private const val MIN_DIFF_CENTS = 5_000L
        private const val MIN_DIFF_PERCENT = 20
        private const val MAX_TRENDS = 3

        fun of(contas: List<ContaEntity>, transacoes: List<TransacaoEntity>, dividas: List<DividaEntity>, year: Int, today: LocalDate): YearOverview {
            val current = YearMonth.from(today)
            val months = (1..12).map { YearMonth.of(year, it) }.filter { it <= current }.map { m ->
                val flow = MonthCashFlow.of(contas, transacoes, dividas, m, today)
                YearMonthFlow(m, flow.entraCents, flow.saiCents, partial = m == current)
            }
            // Só o que começou a ser registrado: meses vazios antes do primeiro movimento não entram.
            val firstUsed = months.indexOfFirst { it.inCents != 0L || it.outCents != 0L }
            return YearOverview(year, if (firstUsed < 0) emptyList() else months.drop(firstUsed), trends(transacoes, current))
        }

        fun trends(transacoes: List<TransacaoEntity>, current: YearMonth): List<CategoryTrend> {
            fun monthly(from: Long, to: Long): Map<String, Long> {
                val entries = (from..to).flatMap { SpendingAnalysis.monthEntries(transacoes, current.minusMonths(it)) }
                return entries.groupBy { it.categoria }.mapValues { (_, list) -> list.sumOf { it.valorCentavos } / (to - from + 1) }
            }
            val recent = monthly(1, 3)
            val previous = monthly(4, 6)
            // Sem os três meses anteriores não há com o que comparar.
            if (previous.values.sum() == 0L) return emptyList()
            return (recent.keys + previous.keys).map { CategoryTrend(it, recent[it] ?: 0, previous[it] ?: 0) }
                .filter { t ->
                    val diff = kotlin.math.abs(t.diffCents)
                    diff >= MIN_DIFF_CENTS && diff * 100 >= maxOf(t.previousMonthlyCents, 1) * MIN_DIFF_PERCENT
                }
                .sortedByDescending { kotlin.math.abs(it.diffCents) }.take(MAX_TRENDS)
        }
    }
}
