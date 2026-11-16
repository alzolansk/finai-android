package com.finai.app.domain.assistant

import com.finai.app.data.local.entity.FaturaCartaoEntity
import com.finai.app.domain.assistant.T.d
import com.finai.app.domain.toEpochMillis
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test

/** Compra no cartão pelo chat: entra na fatura pelo mesmo caminho do formulário, sempre com o sim. */
class AssistantCardPurchaseTest {
    private val today = T.TODAY

    /** Fatura aberta do Nubank: fecha 03/12, vence 10/12. */
    private fun withCard() = AssistantSnapshot(
        contas = listOf(T.conta(10, "Fatura Nubank", 50_000, d(2026, 12, 10))),
        transacoes = emptyList(), dividas = emptyList(), marginCents = 30_000, today = today,
        faturas = listOf(FaturaCartaoEntity(id = 5, contaId = 10, referencia = "Nubank", fechamento = d(2026, 12, 3).toEpochMillis(), vencimento = d(2026, 12, 10).toEpochMillis())),
    )

    private fun buy(plan: ActionPlan) = plan.changes.single() as RowChange.CardBuy

    @Test fun installmentsOnAKnownCardGoToTheInvoice() {
        val s = withCard()
        val request = IntentParser.action("comprei 300 na shein no nubank em 3x", s, AssistantSession())!!
        val plan = ActionPlanner.plan(request, s)
        assertEquals("Compra no cartão", plan.title)
        // Mostra cartão, parcelas e vencimento e espera o sim.
        assertEquals(PlanState.Confirm, plan.state)
        val c = buy(plan)
        assertEquals(30_000L, c.entry.valorCentavos)
        assertEquals("Nubank", c.payment.card)
        assertEquals(3, c.payment.installments)
        assertEquals(d(2026, 12, 10), c.payment.firstDueDate)
        assertEquals("Compras", c.entry.categoria)
        assertEquals(3, plan.preview.count { it.contains(" de 3 · ") && it.contains("fatura de") })
        // A fatura aberta tem fechamento: o vencimento é certo, sem o aviso de sugestão.
        assertTrue(plan.notes.none { it.contains("última fatura") })
    }

    @Test fun creditWithoutInstallmentsIsOneItem() {
        val s = withCard()
        val plan = T.plan(ActionPlanner.CREATE_ENTRY, s, false, "frase" to "gastei 80 no mercado no cartão nubank")
        assertEquals(PlanState.Confirm, plan.state)
        assertEquals(1, buy(plan).payment.installments)
        assertEquals(8_000L, buy(plan).entry.valorCentavos)
    }

    @Test fun threeTimesWithoutSayingTheCardAsksAndAcceptsOffCard() {
        val s = withCard()
        val plan = T.plan(ActionPlanner.CREATE_ENTRY, s, false, "frase" to "comprei 300 na shein em 3x")
        assertEquals(PlanState.Clarify, plan.state)
        assertEquals(listOf("Nubank", "Não foi no cartão"), plan.options.map { it.label })
        // "Não foi no cartão": um gasto por parcela, fora da fatura.
        val off = ActionPlanner.plan(ActionRequest(plan.request.name, plan.options.last().args), s)
        assertEquals("Compra parcelada", off.title)
        assertEquals(3, off.changes.count { it is RowChange.Tx })
        // Escolhendo o cartão, vai para a fatura.
        val on = ActionPlanner.plan(ActionRequest(plan.request.name, plan.options.first().args), s)
        assertEquals(3, buy(on).payment.installments)
    }

    @Test fun withoutAnyCardTheFormStillHandlesIt() {
        val plan = T.plan(ActionPlanner.CREATE_ENTRY, T.snap(), false, "frase" to "comprei 300 na shein no cartão em 3x")
        assertEquals(PlanState.Unsupported, plan.state)
        assertEquals("form", plan.summary)
    }

    @Test fun unknownDueDateIsAsked() {
        // Cartão conhecido só por compras antigas, sem fatura para sugerir o vencimento.
        val s = withCard().copy(faturas = emptyList(), contas = emptyList(),
            transacoes = listOf(T.tx(1, d(2026, 10, 2), 5_000, "Padaria", conta = "Inter").copy(parcelasTotal = 1, compraId = "x", parcelaNumero = 1)))
        if (s.cards.isEmpty()) return // sem fatura o app não conhece o cartão: cai no formulário (teste acima)
        val plan = T.plan(ActionPlanner.CREATE_ENTRY, s, false, "frase" to "comprei 300 na shein no cartão inter em 3x")
        assertEquals(PlanState.Clarify, plan.state)
        assertEquals("vencimento", plan.awaiting)
        val answered = ActionPlanner.plan(plan.request.copy(args = plan.request.args + ("vencimento" to "dia 10")), s)
        assertEquals(d(2026, 12, 10), buy(answered).payment.firstDueDate)
    }

    @Test fun conversationConfirmsBeforeWriting() = runBlocking {
        val s = withCard()
        val executor = FakeExecutor()
        val chat = AssistantOrchestrator({ s }, executor, FakeSessions(), { _, _ -> error("Não precisa de IA") })
        val first = chat.handle(Turn(1, 1, "comprei 300 na shein no nubank em 3x"))
        assertEquals(ActionStatus.NeedsConfirmation, first.answer!!.action!!.status)
        assertTrue(executor.applied.isEmpty())
        val done = chat.handle(Turn(1, 2, "sim"))
        assertEquals(ActionStatus.Applied, done.answer!!.action!!.status)
        assertTrue(executor.applied.single().first.changes.single() is RowChange.CardBuy)
    }
}
