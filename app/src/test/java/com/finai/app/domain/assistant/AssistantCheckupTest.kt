package com.finai.app.domain.assistant

import com.finai.app.data.assistant.AssistantAnswerCodec
import com.finai.app.data.local.entity.FaturaCartaoEntity
import com.finai.app.domain.assistant.T.d
import com.finai.app.domain.assistant.T.snap
import com.finai.app.domain.assistant.T.tx
import com.finai.app.domain.projection.CashFlowProjection
import com.finai.app.domain.toEpochMillis
import com.finai.app.domain.toLocalDate
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test

/**
 * Relatos de 15/11/2026: a compra parcelada quinzenal lida como parcela de dívida (e a pergunta
 * que não aceitava "lance como gasto"), o "faltariam R$ 61,83 em 14/12" que a Agenda não mostra,
 * e as perguntas sobre o que está cadastrado que caíam na IA.
 */
class AssistantCheckupTest {
    private val today = T.TODAY
    private val shein = "preciso lancar um gasto de 274 na shein, pago em 4 parcelas quinzenais comecando hoje"

    // ── compra parcelada fora do cartão ─────────────────────────────────────

    @Test fun fortnightlyPurchaseBecomesOneExpensePerInstallment() {
        val s = snap(listOf(T.salary(start = d(2026, 8, 30))), dividas = listOf(T.debt(1, "Empréstimo Picpay")))
        val request = IntentParser.action(shein, s, AssistantSession())!!
        assertEquals(ActionPlanner.CREATE_INSTALLMENTS, request.name)
        val plan = ActionPlanner.plan(request, s)
        // Quatro registros de uma vez: mostra as datas e espera o sim.
        assertEquals(PlanState.Confirm, plan.state)
        val rows = plan.changes.map { (it as RowChange.Tx).after!! }
        assertEquals(4, rows.size)
        assertEquals(27_400L, rows.sumOf { it.valorCentavos })
        assertEquals(listOf(6_850L), rows.map { it.valorCentavos }.distinct())
        assertEquals(listOf("Gasto" to "Compras"), rows.map { it.tipo to it.categoria }.distinct())
        assertTrue(rows.none { it.recorrente })
        assertEquals(listOf(today, today.plusDays(15), today.plusDays(30), today.plusDays(45)), rows.map { it.data.toLocalDate() })
        assertEquals(listOf("Shein · parcela 1 de 4", "Shein · parcela 4 de 4"), listOf(rows.first().descricao, rows.last().descricao))
        // Nenhuma dívida é tocada.
        assertTrue(plan.changes.none { it is RowChange.Debt })
    }

    @Test fun centsThatDoNotDivideStayInTheFirstInstallments() {
        val plan = T.plan(ActionPlanner.CREATE_INSTALLMENTS, snap(), false, "frase" to "comprei 100 na shein em 3x no boleto a partir de dia 20")
        val rows = plan.changes.map { (it as RowChange.Tx).after!! }
        assertEquals(listOf(3_334L, 3_333L, 3_333L), rows.map { it.valorCentavos })
        // Sem intervalo dito, uma por mês; "dia 20" é o próximo dia 20.
        assertEquals(listOf(d(2026, 11, 20), d(2026, 12, 20), d(2027, 1, 20)), rows.map { it.data.toLocalDate() })
    }

    @Test fun valuePerInstallmentIsNotReadAsTheTotal() {
        val plan = T.plan(ActionPlanner.CREATE_INSTALLMENTS, snap(), false, "frase" to "lance a shein em 4 parcelas quinzenais de 68,50 começando hoje")
        val rows = plan.changes.map { (it as RowChange.Tx).after!! }
        assertEquals(4, rows.size)
        assertEquals(27_400L, rows.sumOf { it.valorCentavos })
    }

    @Test fun realDebtPaymentsStillGoToTheDebt() {
        val s = snap(dividas = listOf(T.debt(1, "Empréstimo Picpay")))
        assertEquals(ActionPlanner.PAY_INSTALLMENT, IntentParser.action("paguei a parcela do picpay", s, AssistantSession())!!.name)
        // "Em 3x" sem intervalo nem forma continua sendo compra no cartão (formulário), nunca parcela de dívida.
        assertEquals(ActionPlanner.CREATE_ENTRY, IntentParser.action("comprei um tenis de 300 pago em 3 parcelas", s, AssistantSession())!!.name)
    }

    @Test fun stuckQuestionAcceptsLanceComoGasto() = runBlocking {
        val s = snap(listOf(T.salary(start = d(2026, 8, 30))))
        val executor = FakeExecutor()
        val sessions = FakeSessions()
        val chat = AssistantOrchestrator({ s }, executor, sessions, { _, _ -> error("Não precisa de IA") })
        // A pergunta antiga, gravada na sessão por uma versão anterior, com a frase original.
        sessions.save(1, AssistantSession(pending = PendingAction(
            ActionRequest(ActionPlanner.PAY_INSTALLMENT, mapOf("divida" to "shein")), PendingAction.CLARIFY,
            listOf(PendingOption(AssistantOrchestrator.AWAITING, mapOf(AssistantOrchestrator.AWAITING to "divida"))), 1, s.id, shein)))
        val proposal = chat.handle(Turn(1, 2, "lance como gasto"))
        assertEquals("Compra parcelada", proposal.answer!!.title)
        assertEquals(ActionStatus.NeedsConfirmation, proposal.answer!!.action!!.status)
        assertTrue(executor.applied.isEmpty())
        val done = chat.handle(Turn(1, 3, "sim"))
        assertEquals(ActionStatus.Applied, done.answer!!.action!!.status)
        assertEquals(4, executor.applied.single().first.changes.size)
    }

    @Test fun wholeConversationFromTheScreenshot() = runBlocking {
        val s = snap(listOf(T.salary(start = d(2026, 8, 30))))
        val executor = FakeExecutor()
        val chat = AssistantOrchestrator({ s }, executor, FakeSessions(), { _, _ -> error("Não precisa de IA") })
        val first = chat.handle(Turn(1, 1, shein))
        assertEquals("Compra parcelada", first.answer!!.title)
        assertEquals(4, first.answer!!.evidence.count { it.contains(" de 4 · R$ 68,50") })
        chat.handle(Turn(1, 2, "Sim, pode aplicar"))
        assertEquals(1, executor.applied.size)
    }

    // ── a resposta não diverge da Agenda ────────────────────────────────────

    /** A Agenda fecha no azul; quem aperta é a estimativa do dia a dia. */
    private val estimateDriven = snap(listOf(
        T.salary(1, d(2026, 8, 30), 600_000),
        tx(2, d(2026, 9, 2), 350_000, "Aluguel", "Moradia", recorrente = true),
        tx(3, d(2026, 9, 12), 500_000, "Mercado e compras"), tx(4, d(2026, 10, 12), 500_000, "Mercado e compras"),
        tx(5, d(2026, 11, 5), 900_000, "Rescisão", "Receita", "Receita"), tx(6, d(2026, 11, 10), 200_000, "Mercado"),
    ))

    @Test fun everyNumberTaggedAgendaIsTheAgendaBalance() {
        val s = estimateDriven
        val call = IntentParser.query("considerando que eu quero reservar algo apos pagar minhas contas com o salario de 30/11, quanto posso gastar e quanto poderei guardar?", s, AssistantSession())!!
        assertEquals("capacidade_aporte", call.name)
        val a = AssistantTools.run(call, s).answer!!
        val agenda = CashFlowProjection.of(s.contas, s.transacoes, s.dividas, today, d(2027, 2, 28))
        val fromAgenda = a.metrics.filter { it.source?.label == "Agenda" }
        assertEquals(2, fromAgenda.size)
        assertEquals(Fmt.money(agenda.balanceOn(d(2026, 11, 30))), fromAgenda.first().value)
        // O número mostrado é o saldo com que o extrato da fonte termina, e nunca é uma falta que a Agenda não tem.
        fromAgenda.forEach { m ->
            assertEquals(m.value, m.source!!.rows.last().value)
            assertFalse(m.value, m.value.startsWith("-"))
        }
        assertTrue(agenda.lowestFrom(d(2026, 11, 30))!!.cents > s.marginCents)
        // A falta só aparece atribuída à estimativa, com a fonte dela.
        val estimate = a.metrics.single { it.source?.label == "Estimativa" }
        assertTrue(estimate.value, estimate.value.startsWith("-R$"))
        assertNull(estimate.source!!.agendaDate)
        assertEquals("R$ 0", a.metrics.first().value)
        assertTrue(a.headline, a.headline.contains("para gastar") && a.headline.contains("não conte com guardar"))
        assertTrue(a.notes.first(), a.notes.first().contains("Pela Agenda") && a.notes.first().contains("estimativa"))
        assertTrue(a.notes.none { it.contains("Depois das contas") && it.contains("faltariam") })
    }

    /**
     * Relato de 16/11: "antes disso já falta dinheiro (R$ 74,54 em 14/12)" com a Agenda mostrando
     * R$ 659 nesse dia. Aqui a Agenda tem R$ 1.300 em 14/12 e só a estimativa passa do zero.
     */
    private val squeezeOnlyInTheEstimate = snap(listOf(
        T.salary(1, d(2026, 8, 15), 300_000, "Adiantamento salarial"),
        tx(2, d(2026, 8, 30), 230_000, "Saldo do salário", "Receita", "Receita", recorrente = true),
        tx(3, d(2026, 8, 30), 400_000, "Contas de casa", "Moradia", recorrente = true),
        tx(4, d(2026, 9, 12), 90_000, "Mercado"), tx(5, d(2026, 10, 12), 90_000, "Mercado"),
        // O saldo é contínuo desde o primeiro lançamento: este gasto deixa a conta zerada em 14/11.
        tx(6, d(2026, 8, 12), 210_000, "Mudança"),
    ))

    @Test fun squeezeThatOnlyExistsInTheEstimateIsNeverCalledAShortage() {
        val s = squeezeOnlyInTheEstimate
        val agenda = CashFlowProjection.of(s.contas, s.transacoes, s.dividas, today, d(2027, 3, 31))
        assertEquals(130_000L, agenda.balanceOn(d(2026, 12, 14)))
        assertTrue(agenda.series.none { it.cents < 0 })
        val a = AssistantTools.run(ToolCall("capacidade_aporte", mapOf("data" to "2026-12-16")), s).answer!!
        // O que conta para guardar em 16/12 é dali para frente; o aperto anterior não zera a resposta.
        assertTrue(a.headline, a.headline.startsWith("Dá para guardar até"))
        assertFalse(a.plainText(), a.plainText().contains("falta dinheiro"))
        val note = a.notes.single { it.contains("14/12") }
        assertTrue(note, note.contains("a Agenda mostra R$ 1.300") && note.contains("estimativa, fora da Agenda"))
        assertTrue(a.options.any { it.label == "E só pela Agenda?" })
    }

    @Test fun askingWithoutDayToDaySpendingAnswersFromTheAgendaOnly() {
        val s = squeezeOnlyInTheEstimate
        val session = AssistantSession(lastQuery = ToolCall("capacidade_aporte", mapOf("data" to "2026-12-16")))
        val call = IntentParser.followUp("e sem considerar gastos do dia a dia?", s, session)!!
        assertEquals(mapOf("data" to "2026-12-16", "estimativa" to "nao"), call.args)
        val a = AssistantTools.run(call, s).answer!!
        assertEquals("Só pelo que está na Agenda, dá para guardar até R$ 2.300 em 16/12.", a.headline)
        assertTrue(a.title, a.title.endsWith("só a Agenda"))
        assertTrue(a.metrics.none { it.source?.label == "Estimativa" })
        assertTrue(a.notes.any { it.startsWith("Não contei seus gastos do dia a dia") })
        // Dito de uma vez só, sem pergunta anterior.
        listOf("quanto posso guardar dia 16/12 só pela agenda?", "quanto da pra guardar em 16/12 sem contar o dia a dia?", "quanto posso guardar dia 16/12 sem a estimativa?").forEach {
            assertEquals(it, "nao", IntentParser.query(it, s, AssistantSession())!!.args["estimativa"])
        }
        assertNull(IntentParser.query("quanto posso guardar dia 16/12?", s, AssistantSession())!!.args["estimativa"])
    }

    @Test fun shortageThatIsInTheAgendaStillBlocksAndPointsAtIt() {
        val s = snap(listOf(T.salary(1, d(2026, 11, 30), 300_000)), contas = listOf(T.conta(1, "IPTU", 50_000, d(2026, 11, 20))))
        val a = AssistantTools.run(ToolCall("capacidade_aporte", mapOf("data" to "2026-12-01")), s).answer!!
        assertEquals("Melhor não guardar em 01/12: pela Agenda, antes disso já falta dinheiro (R$ 500 em 20/11).", a.headline)
        val gap = a.metrics.single { it.label == "Saldo em 20/11" }
        assertEquals("-R$ 500", gap.value)
        assertEquals("Agenda", gap.source!!.label)
        assertEquals(gap.value, gap.source!!.rows.last().value)
    }

    @Test fun sourceWindowListsTheSameMovementsAndBalancesAsTheAgenda() {
        val s = estimateDriven
        val p = CashFlowProjection.of(s.contas, s.transacoes, s.dividas, today, d(2026, 12, 31))
        val source = AnswerSources.agenda(p, today, d(2026, 12, 5), "De hoje até 05/12")
        assertEquals("Em conta hoje", source.rows.first().label)
        assertEquals(Fmt.money(p.accountCents), source.rows.first().value)
        assertTrue(source.rows.any { it.label == "30/11 · Salário" && it.value == "+R$ 6.000" && it.detail == "fica ${Fmt.money(p.balanceOn(d(2026, 11, 30)))}" })
        assertTrue(source.rows.any { it.label == "02/12 · Aluguel" && it.value == "-R$ 3.500" })
        assertEquals(Fmt.money(p.balanceOn(d(2026, 12, 5))), source.rows.last().value)
        assertEquals(today, source.agendaDate)
    }

    @Test fun sourcesSurviveTheTripToTheDatabase() {
        val s = estimateDriven
        val a = AssistantTools.run(ToolCall("capacidade_aporte", mapOf("data" to "2026-11-30")), s).answer!!
            .copy(sources = listOf(AnswerSource("Planos", "Compromissos", listOf(SourceRow("Picpay", "R$ 481", "3 parcelas", Tone.Bad)), "nota")))
        assertEquals(a, AssistantAnswerCodec.decode(AssistantAnswerCodec.encode(a)))
        // Mensagem gravada antes das fontes continua abrindo.
        assertEquals(emptyList<AnswerSource>(), AssistantAnswerCodec.decode("""{"kind":"Query","title":"x","metrics":[{"l":"a","v":"b","t":"Good"}]}""")!!.sources)
    }

    @Test fun freeToSpendPointsAtTheAgendaStretchItCameFrom() {
        val s = estimateDriven
        val a = AssistantTools.run(ToolCall("situacao", emptyMap()), s).answer!!
        val source = a.sources.single()
        assertEquals("Agenda", source.label)
        assertTrue(source.note, source.note.contains("menor saldo") && source.note.contains("margem de segurança"))
    }

    // ── o que o assistente sabe do que está cadastrado ──────────────────────

    private val rich: AssistantSnapshot get() {
        val bill = T.conta(7, "Fatura Nubank", 40_208, d(2026, 12, 15))
        val other = T.conta(8, "Fatura Nubank Camylla", 47_315, d(2026, 12, 6))
        return snap(
            transacoes = listOf(
                T.salary(1, d(2026, 8, 30), 460_000), tx(2, d(2026, 9, 30), 8_500, "Internet", "Serviços", recorrente = true),
                tx(3, d(2026, 9, 30), 100_000, "Contas de casa", "Moradia", recorrente = true),
                tx(4, d(2026, 11, 8), 12_000, "Renner", "Compras").copy(faturaId = 1), tx(5, d(2026, 11, 9), 28_208, "Mercado Livre", "Compras").copy(faturaId = 1),
            ),
            contas = listOf(bill, other),
            dividas = listOf(T.debt(1, "Empréstimo Picpay", 3, 48_100, d(2026, 11, 30)), T.debt(2, "Empréstimo Nubank", 1, 84_000, d(2026, 11, 30))),
            objetivos = listOf(T.goal(1, "Viagem"), T.goal(2, "Reserva", saved = 50_000)),
        ).copy(
            faturas = listOf(FaturaCartaoEntity(1, 7, "Nubank", null, d(2026, 12, 15).toEpochMillis()), FaturaCartaoEntity(2, 8, "Nubank Camylla", null, d(2026, 12, 6).toEpochMillis())),
            orcamentos = listOf(com.finai.app.data.local.entity.OrcamentoCategoriaEntity("Compras", 30_000, "2026-11")),
        )
    }

    @Test fun questionsAboutWhatIsRegisteredAreAnsweredWithoutAi() {
        val s = rich
        mapOf(
            "quais são minhas dívidas?" to "listar_dividas", "quanto eu devo?" to "listar_dividas",
            "quanto tenho guardado?" to "listar_metas", "como estão minhas metas?" to "listar_metas",
            "como estão meus limites?" to "listar_limites", "estourei algum limite?" to "listar_limites",
            "quais são meus gastos fixos?" to "listar_fixos", "quanto pago de assinaturas?" to "listar_fixos",
            "quanto está a fatura do nubank?" to "faturas", "quais minhas faturas?" to "faturas",
            "o que tem dia 30/11?" to "agenda_do_dia", "o que vence amanhã?" to "agenda_do_dia",
            "quanto vou ter dia 15/12?" to "saldo_previsto", "como fico em 15/12?" to "saldo_previsto",
            "quando cai meu salário?" to "proximas_entradas", "quanto ainda vou receber?" to "proximas_entradas",
            // O que já era respondido continua igual.
            "O que vence esta semana?" to "listar_compromissos", "Quanto posso gastar hoje?" to "situacao",
            "quando posso quitar o picpay?" to "janela_pagamento", "como está a meta viagem?" to "revisar_meta",
        ).forEach { (text, tool) -> assertEquals(text, tool, IntentParser.query(text, s, AssistantSession())?.name) }
    }

    @Test fun listsMatchWhatIsRegistered() {
        val s = rich
        val debts = AssistantTools.run(ToolCall("listar_dividas", emptyMap()), s).answer!!
        assertEquals("Você deve ${Fmt.money(48_100L * 3 + 84_000)} em 2 dívidas.", debts.headline)
        assertEquals("Planos", debts.metrics.first().source!!.label)
        assertEquals(Fmt.money(48_100L + 84_000), debts.metrics[1].value)

        val goals = AssistantTools.run(ToolCall("listar_metas", emptyMap()), s).answer!!
        assertEquals("Você tem R$ 1.500 guardados em 2 metas.", goals.headline)

        val fixed = AssistantTools.run(ToolCall("listar_fixos", emptyMap()), s).answer!!
        assertEquals(Fmt.money(8_500L + 100_000 + 48_100 + 84_000), fixed.metrics.first().value)

        val limits = AssistantTools.run(ToolCall("listar_limites", emptyMap()), s).answer!!
        assertTrue(limits.headline, limits.headline.contains("passou do limite em Compras"))
    }

    @Test fun invoiceQuestionPicksTheExactCardAndListsItsPurchases() {
        val s = rich
        val call = IntentParser.query("quanto está a fatura do nubank?", s, AssistantSession())!!
        assertEquals("nubank", call.args["cartao"])
        val one = AssistantTools.run(call, s).answer!!
        assertTrue(one.headline, one.headline.startsWith("Fatura Nubank está em R$ 402,08 e vence em 15/12"))
        assertEquals(2, one.metrics.first().source!!.rows.size)
        val all = AssistantTools.run(ToolCall("faturas", emptyMap()), s).answer!!
        assertEquals("Você tem ${Fmt.money(40_208L + 47_315)} em 2 faturas em aberto.", all.headline)
    }

    @Test fun dayOfTheAgendaAndBalanceOnADateUseTheSameProjection() {
        val s = rich
        val p = CashFlowProjection.of(s.contas, s.transacoes, s.dividas, today, d(2026, 12, 15))
        val day = AssistantTools.run(IntentParser.query("o que tem dia 30/11?", s, AssistantSession())!!, s).answer!!
        assertTrue(day.headline, day.headline.contains("entram R$ 4.600") && day.headline.endsWith("com ${Fmt.money(p.balanceOn(d(2026, 11, 30)))}."))
        val balance = AssistantTools.run(IntentParser.query("quanto vou ter dia 15/12?", s, AssistantSession())!!, s).answer!!
        assertEquals(Fmt.money(p.balanceOn(d(2026, 12, 15))), balance.metrics.first().value)
        assertEquals(balance.metrics.first().value, balance.metrics.first().source!!.rows.last().value)
        val incomes = AssistantTools.run(ToolCall("proximas_entradas", emptyMap()), s).answer!!
        assertTrue(incomes.headline, incomes.headline.startsWith("Sua próxima entrada é Salário, R$ 4.600 em 30/11"))
    }

    @Test fun emptyAppAnswersHonestlyInsteadOfInventing() {
        val s = snap()
        listOf("listar_dividas", "listar_metas", "listar_limites", "listar_fixos", "faturas", "proximas_entradas", "agenda_do_dia").forEach { tool ->
            val a = AssistantTools.run(ToolCall(tool, emptyMap()), s).answer!!
            assertTrue(tool, a.headline.isNotBlank() && a.metrics.none { it.value.contains("R$") && it.value != "R$ 0" })
        }
    }
}
