package com.finai.app.domain.balance

import com.finai.app.data.local.entity.ContaEntity
import com.finai.app.data.local.entity.DividaEntity
import com.finai.app.data.local.entity.TransacaoEntity
import com.finai.app.domain.CashFlowTimeline
import com.finai.app.domain.CycleSource
import com.finai.app.domain.TimelineMovement
import com.finai.app.domain.paidOn
import com.finai.app.domain.toLocalDate
import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit

/**
 * Regra 1 do planning-v2: o **saldo em conta hoje** é a soma de tudo o que já foi efetivado (receita
 * recebida, gasto feito, conta paga, aporte, ajuste de conciliação), sem recomeçar no 1º dia do
 * mês nem no dia do salário. A sobra de outubro aparece em novembro.
 *
 * O ajuste de conciliação ([com.finai.app.domain.ADJUSTMENT_TYPE]) já é um lançamento com sinal
 * dentro dessa soma: ele reancora o saldo no valor do banco sem que a conta precise saber qual
 * foi a conciliação mais recente. Excluir o ajuste volta ao saldo de antes.
 *
 * Sem regra própria de movimento: tudo vem de [CashFlowTimeline.monthMovements], as mesmas regras
 * do mês ([com.finai.app.domain.MonthCashFlow]) que a Agenda usa. Aqui só se decide o que conta
 * como efetivado e desde quando.
 */
object AccountBalance {
    /** Quanto o saldo olha para trás: o histórico mais antigo que isso não é somado. */
    const val MAX_LOOKBACK_MONTHS = 24L

    /**
     * O primeiro mês somado: o do lançamento ou conta mais antigo (limitado a [MAX_LOOKBACK_MONTHS]).
     * Conta em aberto também conta: é ela que mostra um pagamento atrasado de meses atrás.
     * Sem nenhum registro, o mês de hoje.
     */
    fun startMonthFor(transacoes: List<TransacaoEntity>, contas: List<ContaEntity>, today: LocalDate): YearMonth {
        val current = YearMonth.from(today)
        val oldest = (transacoes.map { YearMonth.from(it.data.toLocalDate()) } +
            contas.map { YearMonth.from(it.vencimento.toLocalDate()) } +
            contas.mapNotNull { c -> c.paidOn(today)?.let(YearMonth::from) })
            .filter { it <= current }
            .minOrNull() ?: return current
        return maxOf(oldest, current.minusMonths(MAX_LOOKBACK_MONTHS))
    }

    /**
     * Já efetivado: lançamento com data até hoje, ou conta paga/recebida (que entra no dia do
     * pagamento, ver [CashFlowTimeline.monthMovements]). Parcela em aberto nunca.
     */
    fun settled(m: TimelineMovement, today: LocalDate): Boolean = when (val s = m.source) {
        is CycleSource.Conta -> s.conta.status == "pago"
        is CycleSource.Parcela -> false
        else -> !m.date.isAfter(today)
    }

    /** Saldo em conta no fim de hoje. */
    fun todayCents(
        contas: List<ContaEntity>,
        transacoes: List<TransacaoEntity>,
        dividas: List<DividaEntity>,
        today: LocalDate,
    ): Long {
        val current = YearMonth.from(today)
        val start = startMonthFor(transacoes, contas, today)
        val months = ChronoUnit.MONTHS.between(start, current).toInt() + 1
        return CashFlowTimeline.monthMovements(contas, transacoes, dividas, today, months, from = start, paidOnPaymentDay = true)
            .filter { settled(it, today) }
            .sumOf { it.cents }
    }

    /**
     * O saldo de hoje repartido por conta, para conferir com o banco uma conta de cada vez. A soma
     * das partes é sempre [todayCents].
     *
     * Cada lançamento vai para a conta dele ([TransacaoEntity.contaOrigem]); transferência entre
     * contas sai de uma e entra na outra. O que não diz a conta (conta a pagar, fatura, parcela
     * paga, receita lançada com o nome de quem pagou) fica na **conta principal**: a da renda
     * principal quando ela é uma das [accounts], senão a primeira da lista (a usada por último).
     */
    fun byAccount(
        contas: List<ContaEntity>,
        transacoes: List<TransacaoEntity>,
        dividas: List<DividaEntity>,
        today: LocalDate,
        accounts: List<String>,
    ): AccountSplit {
        fun key(name: String?) = name.orEmpty().trim().lowercase()
        val known = accounts.filter { it.isNotBlank() }.distinctBy(::key)
        val main = transacoes.filter { it.rendaPrincipal }.maxByOrNull { it.data }?.contaOrigem?.let { said -> known.firstOrNull { key(it) == key(said) } }
            ?: known.firstOrNull() ?: return AccountSplit("", emptyList())
        val totals = LinkedHashMap<String, Long>().apply { known.forEach { put(key(it), 0L) } }
        fun add(account: String?, cents: Long) {
            val k = key(account).takeIf { it in totals } ?: key(main)
            totals[k] = totals.getValue(k) + cents
        }
        val current = YearMonth.from(today)
        val start = startMonthFor(transacoes, contas, today)
        val months = ChronoUnit.MONTHS.between(start, current).toInt() + 1
        CashFlowTimeline.monthMovements(contas, transacoes, dividas, today, months, from = start, paidOnPaymentDay = true)
            .filter { settled(it, today) }
            .forEach { m -> add((m.source as? CycleSource.Lancamento)?.transacao?.contaOrigem, m.cents) }
        // Transferência entre contas não mexe no saldo geral, mas muda o de cada conta.
        transacoes.filter {
            it.tipo == com.finai.app.domain.TransactionType.Transferencia.name && it.objetivoId == null && !it.recorrente &&
                !it.contaDestino.isNullOrBlank() && !it.data.toLocalDate().isAfter(today) && YearMonth.from(it.data.toLocalDate()) >= start
        }.forEach { t -> add(t.contaOrigem, -t.valorCentavos); add(t.contaDestino, t.valorCentavos) }
        return AccountSplit(main, known.map { AccountShare(it, totals.getValue(key(it))) })
    }
}

/** O saldo de uma conta dentro do saldo geral ([AccountBalance.byAccount]). */
data class AccountShare(val account: String, val cents: Long)

data class AccountSplit(
    /** A conta que recebe o que não diz de onde saiu (contas pagas, faturas, parcelas). */
    val main: String,
    val shares: List<AccountShare>,
) {
    fun of(account: String): Long? = shares.firstOrNull { it.account.trim().equals(account.trim(), ignoreCase = true) }?.cents
}
