package com.finai.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.drawable.ColorDrawable
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import com.finai.app.data.capture.AppVisibility
import com.finai.app.data.capture.CaptureLinks
import com.finai.app.data.capture.CaptureNotifications
import com.finai.app.data.prefs.FinaiPreferences
import com.finai.app.data.prefs.ThemeMode
import com.finai.app.ui.theme.FinaiTheme
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking

class MainActivity : ComponentActivity() {

    // Resultado ignorado de propósito: se negada, o app segue funcionando por completo
    // (planning.md §4) — FinaiNotifier só deixa de postar a notificação em si.
    private val requestNotificationPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    // ── bloqueio do app (Configurações → Privacidade) ──
    private var locked by androidx.compose.runtime.mutableStateOf(false)
    private var lockEnabled = false
    private var prompting = false
    private val confirmCredential = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        prompting = false
        if (result.resultCode == RESULT_OK) unlock()
    }

    private fun unlock() { unlocked = true; locked = false }

    private fun promptUnlock() {
        if (prompting || !locked) return
        // Aparelho sem senha nem biometria: não há com o que bloquear.
        if (!com.finai.app.ui.components.AppLock.deviceSecure(this)) { unlock(); return }
        prompting = true
        // Nenhuma falha ao pedir a identificação pode fechar o app: o diálogo de biometria cai para
        // a tela de senha do aparelho, e só se nem ela existir o app abre sem pedir.
        val asked = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && runCatching {
            com.finai.app.ui.components.AppLock.prompt(this) { ok -> prompting = false; if (ok) unlock() }
        }.onFailure { com.finai.app.util.FinaiLog.e("AppLock", "Falha ao abrir o diálogo de biometria", it) }.isSuccess
        if (asked) return
        val launched = runCatching {
            com.finai.app.ui.components.AppLock.credentialIntent(this)?.let { confirmCredential.launch(it); true } ?: false
        }.onFailure { com.finai.app.util.FinaiLog.e("AppLock", "Falha ao abrir a confirmação de senha", it) }.getOrDefault(false)
        if (!launched) { prompting = false; unlock() }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val prefs = FinaiPreferences(this)
        lockEnabled = runCatching { runBlocking { prefs.appLock.first() } }.getOrDefault(false)
        locked = lockEnabled && !unlocked
        // Lido antes do primeiro quadro (arquivo pequeno do DataStore): sem isso, quem escolheu
        // o tema escuro via um quadro claro piscar a cada abertura.
        val initialMode = runCatching { runBlocking { prefs.themeMode.first() } }.getOrDefault(ThemeMode.LIGHT)
        applySystemBars(dark = isDark(initialMode, systemDark = isSystemNightMode()))
        requestNotificationPermissionIfNeeded()
        // Toque em "Movimentação encontrada" com o app fechado. Recriação (rotação, processo
        // restaurado) traz o mesmo intent de volta: só vale na primeira criação.
        if (savedInstanceState == null) handleSuggestionIntent(intent)
        setContent {
            val mode by prefs.themeMode.collectAsState(initial = initialMode)
            val dark = isDark(mode, systemDark = isSystemInDarkTheme())
            LaunchedEffect(dark) { applySystemBars(dark) }
            // Ligar o bloqueio nas Configurações não tranca a sessão em que a pessoa já está.
            LaunchedEffect(Unit) { prefs.appLock.collect { on -> if (on && !lockEnabled) unlocked = true; lockEnabled = on; if (!on) locked = false } }
            FinaiTheme(darkTheme = dark) {
                androidx.compose.foundation.layout.Box {
                    FinaiApp()
                    if (locked) com.finai.app.ui.components.LockScreen(onUnlock = ::promptUnlock)
                }
            }
        }
    }

    /** Toque na notificação com o app já aberto (FLAG_ACTIVITY_SINGLE_TOP). */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleSuggestionIntent(intent)
    }

    override fun onStart() {
        super.onStart()
        AppVisibility.onStart()
        // Voltou depois de um tempo fora: pede de novo.
        if (lockEnabled && unlocked && leftAt != 0L && android.os.SystemClock.elapsedRealtime() - leftAt > com.finai.app.ui.components.AppLock.GRACE_MS) {
            unlocked = false
            locked = true
        }
        if (locked) promptUnlock()
    }

    override fun onStop() {
        AppVisibility.onStop()
        if (!isChangingConfigurations) leftAt = android.os.SystemClock.elapsedRealtime()
        // Um lançamento feito agora aparece no widget sem esperar a atualização do sistema.
        com.finai.app.data.widget.FreeWidget.refresh(this)
        super.onStop()
    }

    companion object {
        /** Vale enquanto o processo vive: girar a tela não pede a biometria de novo; reabrir o app, sim. */
        private var unlocked = false
        private var leftAt = 0L
    }

    private fun handleSuggestionIntent(intent: Intent?) {
        if (intent?.action == com.finai.app.data.notifications.InboxLinks.ACTION_OPEN) {
            com.finai.app.data.notifications.InboxLinks.request()
            intent.action = null
        }
        if (intent?.action == com.finai.app.data.notifications.AppLinks.ACTION_OPEN) {
            intent.getStringExtra(com.finai.app.data.notifications.AppLinks.EXTRA_ROUTE)?.let(com.finai.app.data.notifications.AppLinks::request)
            // O botão abriu o app: a notificação já cumpriu o papel dela.
            intent.getIntExtra(com.finai.app.data.notifications.NotificationActionReceiver.EXTRA_NOTIFICATION_ID, 0).takeIf { it != 0 }
                ?.let { androidx.core.app.NotificationManagerCompat.from(this).cancel(it) }
            intent.action = null
        }
        if (intent?.action != CaptureNotifications.ACTION_OPEN_SUGGESTION) return
        intent.getIntExtra(com.finai.app.data.notifications.NotificationActionReceiver.EXTRA_NOTIFICATION_ID, 0).takeIf { it != 0 }
            ?.let { androidx.core.app.NotificationManagerCompat.from(this).cancel(it) }
        val id = intent.getLongExtra(CaptureNotifications.EXTRA_SUGGESTION_ID, -1L)
        if (id >= 0) CaptureLinks.request(id)
        intent.removeExtra(CaptureNotifications.EXTRA_SUGGESTION_ID)
    }

    private fun isDark(mode: ThemeMode, systemDark: Boolean): Boolean = when (mode) {
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
        ThemeMode.SYSTEM -> systemDark
    }

    private fun isSystemNightMode(): Boolean =
        (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

    /**
     * Ícones da barra de status/navegação seguem o tema *do app*, não o do sistema. O padrão
     * (SystemBarStyle.auto) seguia o modo escuro do Android e pintava relógio/bateria de branco
     * sobre o fundo claro — ficavam invisíveis. O fundo da janela acompanha para a abertura e a
     * troca de tela não piscarem branco no tema escuro.
     */
    private fun applySystemBars(dark: Boolean) {
        val style = if (dark) SystemBarStyle.dark(Color.TRANSPARENT)
        else SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
        window.setBackgroundDrawable(ColorDrawable(if (dark) 0xFF0E0E10.toInt() else 0xFFFAFAFA.toInt()))
    }

    /** POST_NOTIFICATIONS só existe (e só precisa de permissão em runtime) a partir do Android 13. */
    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        val granted = ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
        if (!granted) requestNotificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
}
