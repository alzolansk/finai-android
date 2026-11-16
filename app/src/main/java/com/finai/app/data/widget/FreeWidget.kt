package com.finai.app.data.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import com.finai.app.MainActivity
import com.finai.app.R
import com.finai.app.data.local.FinaiDatabase
import com.finai.app.data.notifications.AppLinks
import com.finai.app.data.prefs.FinaiPreferences
import com.finai.app.data.repository.FinanceRepository
import com.finai.app.domain.balance.FreeToSpend
import com.finai.app.util.FinaiLog
import com.finai.app.util.formatBrl0
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import java.time.LocalDate

/** O que o widget escreve. Separado do Android para ser testado: o número é sempre o da tela Hoje. */
data class FreeWidgetText(val label: String, val value: String, val sub: String) {
    companion object {
        private fun dm(d: LocalDate) = "%02d/%02d".format(d.dayOfMonth, d.monthValue)

        fun of(free: FreeToSpend?, locked: Boolean): FreeWidgetText = when {
            // Com o bloqueio do app ligado, o valor não fica exposto na tela inicial.
            locked -> FreeWidgetText("FinAI", "Abra para ver", "O bloqueio do app está ligado")
            free == null -> FreeWidgetText("Livre", "—", "Cadastre sua renda no app")
            free.shortfall != null -> FreeWidgetText("Falta até ${dm(free.nextIncome.date)}", formatBrl0(free.shortfall.cents / 100.0),
                "Aperta em ${dm(free.shortfall.date)}")
            else -> FreeWidgetText("Livre até ${dm(free.nextIncome.date)}", formatBrl0(free.freeCents / 100.0),
                "cerca de ${formatBrl0(free.perDayCents / 100.0)} por dia")
        }
    }
}

/**
 * Widget "Livre até o salário": o número principal da Hoje na tela inicial, com o atalho para
 * lançar. Calcula com [FreeToSpend], a mesma conta do app; nada é guardado no widget.
 *
 * O sistema atualiza a cada 30 minutos (o mínimo que ele permite); o app também atualiza quando
 * vai para o segundo plano e depois da rotina diária, para um lançamento novo aparecer logo.
 */
class FreeWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        val pending = goAsync()
        scope.launch {
            try { render(context.applicationContext, manager, ids) }
            catch (t: Throwable) { FinaiLog.e(TAG, "Falha ao atualizar o widget", t) }
            finally { pending.finish() }
        }
    }

    companion object {
        private const val TAG = "FreeWidget"
        private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

        /** Atualiza todos os widgets colocados na tela inicial; sem widget, não faz nada. */
        fun refresh(context: Context) {
            val app = context.applicationContext
            val manager = AppWidgetManager.getInstance(app) ?: return
            val ids = manager.getAppWidgetIds(ComponentName(app, FreeWidget::class.java))
            if (ids.isEmpty()) return
            scope.launch {
                try { render(app, manager, ids) } catch (t: Throwable) { FinaiLog.e(TAG, "Falha ao atualizar o widget", t) }
            }
        }

        private suspend fun render(context: Context, manager: AppWidgetManager, ids: IntArray) {
            val prefs = FinaiPreferences(context)
            val locked = prefs.appLock.first()
            val free = if (locked) null else {
                val repository = FinanceRepository(FinaiDatabase.get(context))
                FreeToSpend.of(repository.contas.first(), repository.transacoes.first(), repository.dividas.first(), LocalDate.now(), prefs.safetyMarginCents.first())
            }
            val text = FreeWidgetText.of(free, locked)
            val views = RemoteViews(context.packageName, R.layout.widget_free).apply {
                setTextViewText(R.id.widget_label, text.label)
                setTextViewText(R.id.widget_value, text.value)
                setTextViewText(R.id.widget_sub, text.sub)
                setOnClickPendingIntent(R.id.widget_root, open(context, null, 1))
                setOnClickPendingIntent(R.id.widget_add, open(context, AppLinks.ENTRY, 2))
            }
            ids.forEach { manager.updateAppWidget(it, views) }
        }

        private fun open(context: Context, route: String?, code: Int): PendingIntent {
            val intent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                if (route != null) { action = AppLinks.ACTION_OPEN; putExtra(AppLinks.EXTRA_ROUTE, route) }
            }
            return PendingIntent.getActivity(context, 9100 + code, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }
    }
}
