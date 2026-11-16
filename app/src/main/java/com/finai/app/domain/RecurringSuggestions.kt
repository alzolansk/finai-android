package com.finai.app.domain

import com.finai.app.data.local.entity.ContaEntity
import com.finai.app.data.local.entity.TransacaoEntity
import com.finai.app.domain.importer.MerchantClassifier
import java.time.LocalDate
import java.time.YearMonth

/**
 * Um gasto lançado à mão (ou vindo de notificação) que tem cara de conta fixa: mesmo lugar, uma vez
 * por mês, valor e dia parecidos. [latest] é o lançamento mais recente, o que vira "todo mês" se o
 * usuário aceitar.
 */
data class FixedCandidate(
    /** Estabelecimento normalizado: identifica a sugestão (e a dispensa dela) entre um mês e outro. */
    val key: String,
    val name: String,
    /** Valor típico (mediana dos meses vistos). */
    val cents: Long,
    val day: Int,
    val monthsSeen: Int,
    val latest: TransacaoEntity,
)

/**
 * Sugere contas fixas a partir do histórico, sem IA. Enquanto um gasto que se repete não está
 * marcado como "todo mês", ele não entra na previsão dos meses seguintes: o saldo previsto e o
 * "quanto cabe guardar" ficam otimistas. Aqui só se detecta; quem decide é o usuário, na Caixa.
 *
 * Regra, de propósito conservadora (um falso "parece fixo" incomoda mais do que um não visto):
 * - gasto avulso fora de fatura, sem ser parcela, pagamento de dívida ou ajuste;
 * - o mesmo estabelecimento em pelo menos [MIN_MONTHS] dos últimos [WINDOW_MONTHS] meses,
 *   **uma vez só em cada mês** (padaria e mercado aparecem várias vezes: são hábito, não conta fixa);
 * - valores a até [VALUE_TOLERANCE_PERCENT]% da mediana e dias a até [DAY_SPREAD] dias um do outro;
 * - nada já marcado como recorrente (lançamento ou conta) com o mesmo nome.
 */
object RecurringSuggestions {
    const val WINDOW_MONTHS = 4L
    const val MIN_MONTHS = 3
    const val VALUE_TOLERANCE_PERCENT = 15
    const val DAY_SPREAD = 7
    private const val MIN_CENTS = 1_000L

    fun find(transacoes: List<TransacaoEntity>, contas: List<ContaEntity>, today: LocalDate): List<FixedCandidate> {
        val current = YearMonth.from(today)
        val first = current.minusMonths(WINDOW_MONTHS - 1)
        fun key(text: String) = MerchantClassifier.normalizeMerchant(text).trim()

        val covered = (transacoes.filter { it.recorrente }.map { key(it.descricao) } + contas.filter { it.recorrente }.map { key(it.nome) })
            .filter { it.isNotEmpty() }.toSet()

        val candidates = transacoes.filter { t ->
            t.tipo == TransactionType.Gasto.name && !t.recorrente && t.faturaId == null && t.compraId == null && t.parcelaNumero == null &&
                t.origem != DebtSchedule.PAYMENT_ORIGIN && !t.descricao.contains(" · parcela ") && t.valorCentavos >= MIN_CENTS &&
                !t.data.toLocalDate().isAfter(today) && YearMonth.from(t.data.toLocalDate()) >= first
        }
        return candidates.groupBy { key(it.descricao) }.mapNotNull { (k, list) ->
            if (k.length < 3 || k in covered || covered.any { it.contains(k) || k.contains(it) }) return@mapNotNull null
            val byMonth = list.groupBy { YearMonth.from(it.data.toLocalDate()) }
            if (byMonth.size < MIN_MONTHS || byMonth.values.any { it.size != 1 }) return@mapNotNull null
            val values = list.map { it.valorCentavos }.sorted()
            val median = values[values.size / 2]
            if (values.any { kotlin.math.abs(it - median) * 100 > median * VALUE_TOLERANCE_PERCENT }) return@mapNotNull null
            val days = list.map { it.data.toLocalDate().dayOfMonth }
            if (days.max() - days.min() > DAY_SPREAD) return@mapNotNull null
            val latest = list.maxBy { it.data }
            FixedCandidate(k, latest.descricao.trim(), median, latest.data.toLocalDate().dayOfMonth, byMonth.size, latest)
        }.sortedByDescending { it.cents }
    }
}
