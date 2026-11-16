package com.finai.app.ui.components

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.CancellationSignal
import androidx.annotation.RequiresApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.finai.app.R
import com.finai.app.ui.theme.FinaiColors

/**
 * Bloqueio do app: pede a biometria ou a senha do aparelho ao abrir. Usa só o que o Android já
 * tem (sem biblioteca nova): no Android 11+ o diálogo de biometria com a senha do aparelho como
 * alternativa; antes disso, a tela de confirmação da senha do aparelho.
 *
 * Não cifra nada: quem tem o aparelho desbloqueado e acesso de depuração ainda chega ao banco.
 * O que ele evita é alguém com o celular na mão abrir o app e ver os números.
 */
object AppLock {
    /** Quanto tempo o app pode ficar fora da tela sem pedir de novo. */
    const val GRACE_MS = 60_000L

    /** O aparelho tem senha, PIN, padrão ou biometria? Sem isso não há com o que bloquear. */
    fun deviceSecure(context: Context): Boolean =
        (context.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager)?.isDeviceSecure == true

    /** Android 11+: o diálogo do sistema. [onResult] recebe true se a pessoa se identificou. */
    @RequiresApi(Build.VERSION_CODES.R)
    fun prompt(activity: Activity, onResult: (Boolean) -> Unit) {
        val prompt = android.hardware.biometrics.BiometricPrompt.Builder(activity)
            .setTitle("Desbloquear o FinAI")
            .setSubtitle("Use a biometria ou a senha do aparelho")
            .setAllowedAuthenticators(
                android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_WEAK or
                    android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL,
            )
            .build()
        prompt.authenticate(CancellationSignal(), activity.mainExecutor, object : android.hardware.biometrics.BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: android.hardware.biometrics.BiometricPrompt.AuthenticationResult?) = onResult(true)
            override fun onAuthenticationError(errorCode: Int, errString: CharSequence?) = onResult(false)
        })
    }

    /** Antes do Android 11: a tela de confirmação da senha do aparelho. Nulo se o aparelho não tem senha. */
    @Suppress("DEPRECATION")
    fun credentialIntent(context: Context): Intent? =
        (context.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager)
            ?.createConfirmDeviceCredentialIntent("Desbloquear o FinAI", "Confirme a senha do aparelho")
}

/** Cobre o app inteiro enquanto está bloqueado: nada de trás aparece nem recebe toque. */
@Composable
fun LockScreen(onUnlock: () -> Unit) {
    Column(
        Modifier.fillMaxSize().background(FinaiColors.Background)
            // Engole os toques: a tela de trás continua montada, mas não reage.
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = {})
            .padding(32.dp),
        verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Image(painterResource(R.drawable.finai_mark), contentDescription = null, modifier = Modifier.size(56.dp).clip(RoundedCornerShape(16.dp)))
        Text("FinAI bloqueado", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = FinaiColors.TextPrimary, modifier = Modifier.padding(top = 20.dp))
        Text("Use a biometria ou a senha do aparelho para ver seus números.", fontSize = 14.sp, color = FinaiColors.TextSecondary,
            textAlign = TextAlign.Center, modifier = Modifier.padding(top = 6.dp, bottom = 24.dp))
        ActionButton("Desbloquear", onUnlock, primary = true)
    }
}
