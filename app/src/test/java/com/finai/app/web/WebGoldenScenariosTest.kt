package com.finai.app.web

import com.finai.app.data.backup.BackupCodec
import com.finai.app.data.backup.FinaiBackup
import com.finai.app.data.local.entity.ContaEntity
import com.finai.app.data.local.entity.DividaEntity
import com.finai.app.data.local.entity.FaturaCartaoEntity
import com.finai.app.data.local.entity.ObjetivoEntity
import com.finai.app.data.local.entity.TransacaoEntity
import com.finai.app.domain.balance.AccountBalance
import com.finai.app.domain.balance.FreeToSpend
import com.finai.app.domain.balance.NextIncomeFinder
import com.finai.app.domain.closing.YearOverview
import com.finai.app.domain.projection.CashFlowProjection
import com.finai.app.domain.projection.PaymentWindow
import com.finai.app.domain.projection.VariableProvision
import com.finai.app.domain.toEpochMillis
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.LocalDate

/**
 * Cenários de referência para o FinAI Web (`web/tests/golden/`). Cada cenário grava o backup no
 * formato real ([BackupCodec]) e os números que ESTE motor calcula; os testes da web importam o
 * mesmo backup e comparam saldo, livre e projeção até o centavo. Rodar de novo regrava os
 * arquivos: `./gradlew testDebugUnitTest --tests "*WebGoldenScenariosTest*"`.
 */
class WebGoldenScenariosTest {
    private var nextId = 1L
    private fun d(text: String) = LocalDate.parse(text)

    private fun tx(
        date: String, desc: String, cents: Long, tipo: String = "Gasto", conta: String = "Nubank", categoria: String = "Outros",
        recorrente: Boolean = false, principal: Boolean = false, faturaId: Long? = null, extra: Boolean = false, objetivoId: Long? = null,
        destino: String? = null, ate: String? = null, dia: Int? = null, excecoes: String = "", parte: String? = null, grupo: String? = null,
        deslocamento: Int = 0, origem: String = "manual",
    ) = TransacaoEntity(
        id = nextId++, data = d(date).toEpochMillis(), descricao = desc, valorCentavos = cents, categoria = categoria, contaOrigem = conta,
        recorrente = recorrente, tipo = tipo, origem = origem, faturaId = faturaId, extra = extra, rendaPrincipal = principal, objetivoId = objetivoId,
        contaDestino = destino, recorrenteAte = ate, diaRecorrencia = dia, excecoes = excecoes, rendaParte = parte, rendaGrupo = grupo,
        rendaDivisao = if (grupo != null) "pct:40" else null, competenciaDeslocamento = deslocamento,
    )

    private fun conta(id: Long, nome: String, cents: Long, venc: String, tipo: String = "a_pagar", pagoEm: String? = null, recorrente: Boolean = false) =
        ContaEntity(
            id = id, nome = nome, valorCentavos = cents, vencimento = d(venc).toEpochMillis(), status = if (pagoEm != null) "pago" else "pendente",
            tipo = tipo, recorrente = recorrente, pagoEm = pagoEm?.let { d(it).toEpochMillis() + 10 * 3_600_000L },
        )

    private data class Scenario(
        val name: String, val today: String, val margin: Long, val accounts: List<String>,
        val contas: List<ContaEntity>, val transacoes: List<TransacaoEntity>, val dividas: List<DividaEntity> = emptyList(),
        val faturas: List<FaturaCartaoEntity> = emptyList(), val objetivos: List<ObjetivoEntity> = emptyList(), val buy: Long = 30_000,
    )

    private fun scenarios(): List<Scenario> = listOf(
        run {
            nextId = 1
            Scenario(
                "multiplas_contas", "2026-11-16", 30_000, listOf("Nubank", "Itaú"),
                contas = listOf(
                    conta(1, "Aluguel", 180_000, "2026-11-20"),
                    conta(2, "Luz", 21_490, "2026-11-10", pagoEm = "2026-11-09"),
                    conta(3, "Freela", 60_000, "2026-11-25", tipo = "a_receber"),
                ),
                transacoes = listOf(
                    tx("2026-08-05", "Salário", 520_000, tipo = "Receita", recorrente = true, principal = true, dia = 5, categoria = "Renda"),
                    tx("2026-08-01", "Saldo inicial", 150_000, tipo = "Receita", extra = true, categoria = "Renda"),
                    tx("2026-08-10", "Internet", 11_990, recorrente = true, categoria = "Moradia"),
                    tx("2026-09-03", "Para o Itaú", 80_000, tipo = "Transferencia", destino = "Itaú"),
                    tx("2026-09-12", "Mercado", 43_217, categoria = "Alimentação"),
                    tx("2026-10-02", "Farmácia", 8_950, conta = "Itaú", categoria = "Saúde"),
                    tx("2026-10-18", "Mercado", 51_003, categoria = "Alimentação"),
                    tx("2026-11-03", "Uber", 2_345, conta = "Itaú", categoria = "Transporte"),
                    tx("2026-11-14", "Restaurante", 12_780, categoria = "Alimentação"),
                    tx("2026-11-28", "Presente", 15_000, categoria = "Compras"),
                ),
            )
        },
        run {
            nextId = 1
            Scenario(
                "virada_de_mes", "2026-12-30", 30_000, listOf("Conta"),
                contas = listOf(conta(1, "Condomínio", 65_000, "2027-01-03"), conta(2, "IPVA", 142_000, "2027-01-20")),
                transacoes = listOf(
                    tx("2026-09-05", "Salário", 400_000, tipo = "Receita", conta = "Conta", recorrente = true, principal = true, dia = 5, categoria = "Renda"),
                    tx("2026-09-30", "Academia", 9_990, conta = "Conta", recorrente = true, categoria = "Saúde"),
                    tx("2026-09-15", "Streaming", 5_590, conta = "Conta", recorrente = true, categoria = "Assinaturas", excecoes = "2026-12;v=6590\n2027-01;x=1"),
                    tx("2026-10-11", "Mercado", 61_240, conta = "Conta", categoria = "Alimentação"),
                    tx("2026-11-09", "Mercado", 58_800, conta = "Conta", categoria = "Alimentação"),
                    tx("2026-12-20", "Ceia", 73_415, conta = "Conta", categoria = "Alimentação"),
                    tx("2026-12-31", "Réveillon", 20_000, conta = "Conta", categoria = "Lazer"),
                ),
                buy = 90_000,
            )
        },
        run {
            nextId = 1
            Scenario(
                "renda_atrasada", "2026-11-16", 30_000, listOf("Conta"),
                contas = listOf(
                    conta(1, "Cliente A", 250_000, "2026-11-05", tipo = "a_receber"),
                    conta(2, "Boleto vencido", 34_000, "2026-10-28"),
                    conta(3, "Água", 9_870, "2026-11-22"),
                ),
                transacoes = listOf(
                    tx("2026-10-20", "Salário", 310_000, tipo = "Receita", conta = "Conta", principal = true, categoria = "Renda"),
                    tx("2026-10-25", "Mercado", 40_010, conta = "Conta", categoria = "Alimentação"),
                    tx("2026-11-12", "Gasolina", 22_000, conta = "Conta", categoria = "Transporte"),
                ),
                buy = 50_000,
            )
        },
        run {
            nextId = 1
            Scenario(
                "fatura_paga", "2026-11-16", 30_000, listOf("Nubank"),
                contas = listOf(
                    conta(1, "Fatura Nubank Crédito", 38_355, "2026-12-10", pagoEm = "2026-11-15"),
                    conta(2, "Fatura Nubank Crédito", 61_990, "2027-01-10"),
                    conta(3, "Fatura Nubank Crédito", 45_000, "2026-11-10", pagoEm = "2026-11-10"),
                ),
                faturas = listOf(
                    FaturaCartaoEntity(1, 1, "Nubank Crédito", null, d("2026-12-10").toEpochMillis()),
                    FaturaCartaoEntity(2, 2, "Nubank Crédito", null, d("2027-01-10").toEpochMillis()),
                    FaturaCartaoEntity(3, 3, "Nubank Crédito", null, d("2026-11-10").toEpochMillis()),
                ),
                transacoes = listOf(
                    tx("2026-07-05", "Salário", 480_000, tipo = "Receita", recorrente = true, principal = true, dia = 5, categoria = "Renda"),
                    tx("2026-11-02", "SUPERMERCADO EXTRA", 18_990, conta = "Nubank Crédito", faturaId = 1, categoria = "Alimentação", origem = "importado"),
                    tx("2026-11-04", "UBER *TRIP", 2_345, conta = "Nubank Crédito", faturaId = 1, categoria = "Transporte", origem = "importado"),
                    tx("2026-11-06", "ESTORNO", -8_990, conta = "Nubank Crédito", faturaId = 1, categoria = "Outros", origem = "importado"),
                    tx("2026-11-08", "LOJA", 26_010, conta = "Nubank Crédito", faturaId = 1, categoria = "Compras", origem = "importado"),
                    tx("2026-11-20", "Notebook 1/2", 61_990, conta = "Nubank Crédito", faturaId = 2, categoria = "Compras"),
                    tx("2026-10-09", "Roupas", 45_000, conta = "Nubank Crédito", faturaId = 3, categoria = "Compras"),
                    tx("2026-08-14", "Mercado", 39_900, categoria = "Alimentação"),
                    tx("2026-09-14", "Mercado", 44_100, categoria = "Alimentação"),
                    tx("2026-10-14", "Mercado", 41_350, categoria = "Alimentação"),
                ),
                dividas = listOf(
                    DividaEntity(
                        id = 1, nome = "Empréstimo", valorOriginalCentavos = 600_000, valorAbertoCentavos = 150_500, taxaJurosMensalBasisPoints = 250,
                        parcelasRestantes = 3, valorParcelaCentavos = 52_000, parcelasTotais = 12, proximoVencimento = d("2026-11-30").toEpochMillis(), diaVencimento = 31,
                    ),
                ),
                buy = 120_000,
            )
        },
        run {
            nextId = 1
            Scenario(
                "margem_e_falta", "2026-11-16", 50_000, listOf("Conta"),
                contas = listOf(conta(1, "Aluguel", 210_000, "2026-11-25"), conta(2, "Cartão antigo", 95_000, "2026-11-18")),
                transacoes = listOf(
                    tx("2026-10-05", "Salário", 300_000, tipo = "Receita", conta = "Conta", recorrente = true, principal = true, dia = 5, categoria = "Renda"),
                    tx("2026-10-20", "Mercado", 70_000, conta = "Conta", categoria = "Alimentação"),
                    tx("2026-11-08", "Oficina", 130_000, conta = "Conta", categoria = "Transporte"),
                ),
                buy = 10_000,
            )
        },
        run {
            nextId = 1
            Scenario(
                "aporte_ajuste_e_salario_dividido", "2026-11-16", 30_000, listOf("Banco A", "Banco B"),
                contas = listOf(conta(1, "Escola", 87_000, "2026-11-19"), conta(2, "Seguro", 132_000, "2026-12-15")),
                objetivos = listOf(ObjetivoEntity(1, "meta", "Reserva", 1_000_000, 120_000, d("2027-12-01").toEpochMillis(), 1)),
                transacoes = listOf(
                    tx("2026-08-20", "Adiantamento salarial", 200_000, tipo = "Receita", conta = "Banco A", recorrente = true, principal = true, dia = 20, parte = "adiantamento", grupo = "renda-1", categoria = "Renda"),
                    tx("2026-09-05", "Saldo do salário", 300_000, tipo = "Receita", conta = "Banco A", recorrente = true, dia = 5, parte = "saldo", grupo = "renda-1", deslocamento = -1, categoria = "Renda"),
                    tx("2026-09-10", "Aporte · Reserva", 60_000, tipo = "Transferencia", conta = "Banco A", objetivoId = 1, destino = "Reserva", categoria = "Metas"),
                    tx("2026-10-10", "Aporte · Reserva", 60_000, tipo = "Transferencia", conta = "Banco A", objetivoId = 1, destino = "Reserva", categoria = "Metas"),
                    tx("2026-10-01", "Para o Banco B", 50_000, tipo = "Transferencia", conta = "Banco A", destino = "Banco B"),
                    tx("2026-10-15", "Ajuste de saldo", -3_275, tipo = "Ajuste", conta = "Banco B", categoria = "Ajuste de saldo", origem = "conciliacao"),
                    tx("2026-09-18", "Mercado", 52_300, conta = "Banco B", categoria = "Alimentação"),
                    tx("2026-10-22", "Mercado", 48_120, conta = "Banco A", categoria = "Alimentação"),
                    tx("2026-11-11", "13º", 150_000, tipo = "Receita", conta = "Banco A", extra = true, categoria = "Renda"),
                    tx("2026-12-01", "Viagem", 90_000, conta = "Banco A", categoria = "Lazer"),
                ),
                buy = 200_000,
            )
        },
    )

    @Test
    fun writeGoldenScenarios() {
        val dir = File("../web/tests/golden").apply { mkdirs() }
        val all = scenarios()
        all.forEach { s ->
            val today = d(s.today)
            val backup = FinaiBackup(
                schemaVersion = 22, exportedAt = today.toEpochMillis() + 12 * 3_600_000L, transacoes = s.transacoes, faturas = s.faturas, contas = s.contas,
                objetivos = s.objetivos, dividas = s.dividas, orcamentos = emptyList(), assinaturas = emptyList(), mensagens = emptyList(),
            )
            val account = AccountBalance.todayCents(s.contas, s.transacoes, s.dividas, today)
            val split = AccountBalance.byAccount(s.contas, s.transacoes, s.dividas, today, s.accounts)
            val next = NextIncomeFinder.find(s.contas, s.transacoes, s.dividas, today)
            val free = FreeToSpend.of(s.contas, s.transacoes, s.dividas, today, s.margin)
            val end = today.plusDays(120)
            val projection = CashFlowProjection.of(s.contas, s.transacoes, s.dividas, today, end)
            val provision = VariableProvision.of(s.contas, s.transacoes, s.dividas, today)
            val withProvision = CashFlowProjection.of(s.contas, s.transacoes, s.dividas, today, end, provision = provision)
            val window = PaymentWindow.of(projection, s.buy, s.margin)
            // Fase 5 do iOS: a visão do ano do Início (gráfico "Ano") tem de bater com a do Android.
            val year = YearOverview.of(s.contas, s.transacoes, s.dividas, today.year, today)

            val expected = JSONObject()
                .put("accountCents", account)
                .put("mainAccount", split.main)
                .put("byAccount", JSONArray(split.shares.map { JSONObject().put("account", it.account).put("cents", it.cents) }))
                .put("nextIncome", next?.let { JSONObject().put("date", it.date.toString()).put("cents", it.cents).put("estimated", it.estimated).put("part", it.part?.key ?: JSONObject.NULL) } ?: JSONObject.NULL)
                .put("free", free?.let { f ->
                    JSONObject().put("freeCents", f.freeCents).put("perDayCents", f.perDayCents).put("days", f.days).put("windowEnd", f.windowEnd.toString())
                        .put("lowestDate", f.lowest.date.toString()).put("lowestCents", f.lowest.cents).put("insideMargin", f.insideMargin)
                        .put("shortfallCents", f.shortfall?.cents ?: JSONObject.NULL).put("shortfallDate", f.shortfall?.date?.toString() ?: JSONObject.NULL)
                        .put("series", JSONArray(f.series.map { JSONArray().put(it.date.toString()).put(it.cents) }))
                        .put("movements", JSONArray(f.movements.map { JSONArray().put(it.date.toString()).put(it.cents).put(it.descricao).put(it.balanceAfterCents ?: 0L) }))
                } ?: JSONObject.NULL)
                .put("projection", JSONObject().put("end", projection.end.toString())
                    .put("lowestDate", projection.lowest.date.toString()).put("lowestCents", projection.lowest.cents)
                    .put("series", JSONArray(projection.series.map { JSONArray().put(it.date.toString()).put(it.cents) }))
                    .put("monthLows", JSONArray(projection.monthLows().map { JSONArray().put(it.first.toString()).put(it.second.date.toString()).put(it.second.cents) })))
                .put("provision", provision?.let { JSONObject().put("monthlyAverageCents", it.monthlyAverageCents).put("sampleMonths", it.sampleMonths) } ?: JSONObject.NULL)
                .put("projectionWithProvision", JSONObject().put("lowestDate", withProvision.lowest.date.toString()).put("lowestCents", withProvision.lowest.cents)
                    .put("lastCents", withProvision.series.last().cents))
                .put("paymentWindow", JSONObject().put("amountCents", s.buy).put("firstViable", window.firstViable?.toString() ?: JSONObject.NULL)
                    .put("firstWithMargin", window.firstWithMargin?.toString() ?: JSONObject.NULL)
                    .put("lowestAfterCents", window.lowestAfter?.cents ?: JSONObject.NULL))
                .put("yearOverview", JSONObject()
                    .put("months", JSONArray(year.months.map { JSONArray().put(it.month.toString()).put(it.inCents).put(it.outCents).put(it.partial) }))
                    .put("trends", JSONArray(year.trends.map { JSONArray().put(it.categoria).put(it.recentMonthlyCents).put(it.previousMonthlyCents) }))
                    .put("headline", year.headline()))

            val out = JSONObject().put("name", s.name).put("today", s.today).put("marginCents", s.margin)
                .put("accounts", JSONArray(s.accounts)).put("projectionEnd", end.toString()).put("backup", BackupCodec.encode(backup)).put("expected", expected)
            File(dir, "${s.name}.json").writeText(out.toString(2))
        }
        assertTrue(File(dir, "${all.first().name}.json").exists())
    }
}
