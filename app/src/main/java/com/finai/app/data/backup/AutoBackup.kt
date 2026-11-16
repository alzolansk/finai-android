package com.finai.app.data.backup

import android.content.ContentResolver
import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.finai.app.data.local.FINAI_DB_VERSION
import com.finai.app.data.local.FinaiDatabase
import com.finai.app.data.prefs.FinaiPreferences
import com.finai.app.data.repository.FinanceRepository
import com.finai.app.util.FinaiLog
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import java.time.LocalDate
import java.util.concurrent.TimeUnit

/** Quais arquivos da pasta são backups automáticos, qual é o de hoje e quais saem. Kotlin puro. */
object AutoBackupFiles {
    const val KEEP = 7
    private val NAME = Regex("""finai-backup-(\d{4}-\d{2}-\d{2})\.json""")

    fun nameFor(day: LocalDate) = "finai-backup-$day.json"

    /** Backups automáticos mais antigos que os [KEEP] mais recentes. Arquivo com outro nome nunca é tocado. */
    fun toPrune(names: List<String>): List<String> =
        names.filter { NAME.matches(it) }.sortedDescending().drop(KEEP)
}

/**
 * Backup automático: uma cópia por dia na pasta que o usuário escolheu (seletor do sistema, sem
 * permissão nova), com os [AutoBackupFiles.KEEP] dias mais recentes. O backup do Android está
 * desligado ([PRIVACY.md]); sem isto, perder o aparelho era perder tudo.
 *
 * O arquivo é o mesmo JSON de "Exportar dados": sem criptografia, sem chaves de IA. Se a pasta
 * sincroniza com a nuvem, a cópia vai junto — a escolha da pasta é do usuário.
 */
object AutoBackup {
    private const val TAG = "AutoBackup"

    sealed interface Outcome {
        data class Saved(val summary: String) : Outcome
        data object NoFolder : Outcome
        /** Nada para guardar: um app vazio não sobrescreve os backups que existem. */
        data object Empty : Outcome
        data class Failed(val reason: String) : Outcome
    }

    suspend fun run(context: Context, today: LocalDate = LocalDate.now()): Outcome {
        val prefs = FinaiPreferences(context)
        val folder = prefs.autoBackupFolder.first() ?: return Outcome.NoFolder
        val outcome = try {
            write(context, prefs, Uri.parse(folder), today)
        } catch (e: CancellationException) {
            throw e
        } catch (t: Throwable) {
            FinaiLog.e(TAG, "Falha no backup automático", t)
            Outcome.Failed("Não consegui gravar na pasta escolhida.")
        }
        when (outcome) {
            is Outcome.Saved -> prefs.setAutoBackupResult(today.toString(), null)
            is Outcome.Failed -> prefs.setAutoBackupResult(null, outcome.reason)
            else -> Unit
        }
        return outcome
    }

    private suspend fun write(context: Context, prefs: FinaiPreferences, tree: Uri, today: LocalDate): Outcome = withContext(Dispatchers.IO) {
        val resolver = context.contentResolver
        if (resolver.persistedUriPermissions.none { it.uri == tree && it.isWritePermission }) {
            return@withContext Outcome.Failed("Perdi o acesso à pasta. Escolha a pasta de novo.")
        }
        val backup = FinanceRepository(FinaiDatabase.get(context)).exportar(FINAI_DB_VERSION, System.currentTimeMillis())
            .copy(capturaApps = prefs.capturePackages.first())
        if (backup.transacoes.isEmpty() && backup.contas.isEmpty() && backup.objetivos.isEmpty() && backup.dividas.isEmpty()) {
            return@withContext Outcome.Empty
        }
        val json = BackupCodec.encode(backup)
        val rootId = DocumentsContract.getTreeDocumentId(tree)
        val files = list(resolver, tree, rootId)
        val name = AutoBackupFiles.nameFor(today)
        // O backup de hoje substitui o que já foi feito hoje.
        files.filter { it.second == name }.forEach { (id, _) -> delete(resolver, tree, id) }
        val doc = DocumentsContract.createDocument(resolver, DocumentsContract.buildDocumentUriUsingTree(tree, rootId), "application/json", name)
            ?: return@withContext Outcome.Failed("A pasta não aceitou o arquivo. Escolha outra pasta.")
        resolver.openOutputStream(doc, "wt")?.use { it.write(json.toByteArray()) }
            ?: return@withContext Outcome.Failed("A pasta não aceitou o arquivo. Escolha outra pasta.")
        val old = AutoBackupFiles.toPrune(files.map { it.second }.filter { it != name } + name).toSet()
        files.filter { it.second in old }.forEach { (id, _) -> delete(resolver, tree, id) }
        Outcome.Saved(backup.summary())
    }

    /** (id do documento, nome) de cada arquivo da pasta. */
    private fun list(resolver: ContentResolver, tree: Uri, rootId: String): List<Pair<String, String>> {
        val children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, rootId)
        val out = ArrayList<Pair<String, String>>()
        resolver.query(children, arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME), null, null, null)?.use { c ->
            while (c.moveToNext()) out += c.getString(0) to c.getString(1).orEmpty()
        }
        return out
    }

    private fun delete(resolver: ContentResolver, tree: Uri, documentId: String) {
        runCatching { DocumentsContract.deleteDocument(resolver, DocumentsContract.buildDocumentUriUsingTree(tree, documentId)) }
    }
}

/** A rotina diária do backup automático. Sem pasta escolhida, não faz nada. Não precisa de rede. */
class AutoBackupWorker(appContext: Context, params: WorkerParameters) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        AutoBackup.run(applicationContext)
        return Result.success()
    }

    companion object {
        private const val WORK = "finai_auto_backup"

        fun schedule(context: Context) {
            val request = PeriodicWorkRequestBuilder<AutoBackupWorker>(24, TimeUnit.HOURS, 6, TimeUnit.HOURS).build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, request)
        }

        fun runOnce(context: Context) {
            WorkManager.getInstance(context).enqueue(OneTimeWorkRequestBuilder<AutoBackupWorker>().build())
        }
    }
}
