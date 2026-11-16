package com.finai.app.domain.closing

import com.finai.app.data.backup.AutoBackupFiles
import com.finai.app.data.local.entity.TransacaoEntity
import com.finai.app.data.widget.FreeWidgetText
import com.finai.app.domain.toEpochMillis
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.YearMonth

/** Visão do ano (sobra mês a mês e tendência por categoria), nomes do backup automático e texto do widget. */
class YearOverviewTest {
    private val today = LocalDate.of(2026, 11, 15)

    private fun tx(id: Long, date: LocalDate, cents: Long, tipo: String = "Gasto", cat: String = "Mercado") = TransacaoEntity(
        id = id, data = date.toEpochMillis(), descricao = "x$id", valorCentavos = cents, categoria = if (tipo == "Receita") "Receita" else cat,
        contaOrigem = "Itaú", recorrente = false, tipo = tipo, origem = "manual",
    )

    @Test fun eachClosedMonthShowsItsSurplusAndTheCurrentOneIsPartial() {
        val rows = listOf(
            tx(1, LocalDate.of(2026, 9, 5), 500_000, "Receita"), tx(2, LocalDate.of(2026, 9, 10), 420_000),
            tx(3, LocalDate.of(2026, 10, 5), 500_000, "Receita"), tx(4, LocalDate.of(2026, 10, 10), 560_000),
            tx(5, LocalDate.of(2026, 11, 5), 500_000, "Receita"), tx(6, LocalDate.of(2026, 11, 10), 100_000),
        )
        val y = YearOverview.of(emptyList(), rows, emptyList(), 2026, today)
        // Começa no primeiro mês com movimento, não em janeiro.
        assertEquals(listOf(YearMonth.of(2026, 9), YearMonth.of(2026, 10), YearMonth.of(2026, 11)), y.months.map { it.month })
        assertEquals(listOf(80_000L, -60_000L, 400_000L), y.months.map { it.leftCents })
        assertTrue(y.months.last().partial)
        // O total do ano só soma os meses fechados.
        assertEquals(2, y.closedMonths)
        assertEquals(20_000L, y.leftCents)
        assertEquals(YearMonth.of(2026, 9), y.best!!.month)
        assertEquals(YearMonth.of(2026, 10), y.worst!!.month)
        assertTrue(y.headline().startsWith("Sobraram"))
    }

    @Test fun categoryThatGrewIsCalledOutAndStableOnesAreNot() {
        // Mercado: R$ 300/mês de maio a julho, R$ 600/mês de agosto a outubro. Lazer: igual.
        val rows = (5..10).flatMap { m ->
            listOf(tx(m * 10L, LocalDate.of(2026, m, 8), if (m >= 8) 60_000 else 30_000), tx(m * 10L + 1, LocalDate.of(2026, m, 9), 20_000, cat = "Lazer"))
        }
        val trends = YearOverview.trends(rows, YearMonth.from(today))
        assertEquals(listOf("Mercado"), trends.map { it.categoria })
        assertEquals(30_000L, trends.single().diffCents)
        assertTrue(trends.single().sentence().contains("a mais"))
    }

    @Test fun withoutEarlierMonthsThereIsNoTrend() {
        val rows = (8..10).map { m -> tx(m.toLong(), LocalDate.of(2026, m, 8), 60_000) }
        assertTrue(YearOverview.trends(rows, YearMonth.from(today)).isEmpty())
        assertTrue(YearOverview.of(emptyList(), emptyList(), emptyList(), 2026, today).isEmpty)
    }

    @Test fun automaticBackupKeepsTheSevenNewestAndNeverTouchesOtherFiles() {
        assertEquals("finai-backup-2026-11-15.json", AutoBackupFiles.nameFor(today))
        val names = (1..10).map { "finai-backup-2026-11-%02d.json".format(it) } + listOf("fotos.zip", "finai-backup-manual.json")
        assertEquals(listOf("finai-backup-2026-11-03.json", "finai-backup-2026-11-02.json", "finai-backup-2026-11-01.json"), AutoBackupFiles.toPrune(names))
        assertTrue(AutoBackupFiles.toPrune(names.take(5)).isEmpty())
    }

    @Test fun widgetHidesTheValueWhenTheAppLockIsOn() {
        val locked = FreeWidgetText.of(null, locked = true)
        assertEquals("Abra para ver", locked.value)
        assertEquals("—", FreeWidgetText.of(null, locked = false).value)
        assertNull(null)
    }
}
