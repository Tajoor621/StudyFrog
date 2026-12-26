package com.scenio.mth

import androidx.work.WorkManager
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.ExistingWorkPolicy
import com.scenio.mth.inference.ModelStore
import com.scenio.mth.inference.NativeEngine
import com.scenio.mth.inference.LocalGenerationWorker
import kotlinx.coroutines.CancellationException
import android.app.AlertDialog
import android.graphics.Bitmap
import android.widget.*
import org.json.JSONObject
import java.io.File
import java.util.UUID

internal fun MainActivity.confirmModelImport(uri:android.net.Uri) {
    if(localActive || busy) { say("Finish the current operation first");return }
    val checksum=EditText(this).apply { hint="Optional publisher SHA-256 · 64 hex characters";contentDescription=hint;maxLines=3 }
    AlertDialog.Builder(this).setTitle("Verify and import model").setView(checksum)
        .setMessage("The existing model remains until this copy is complete and verified. Reserve space for the whole file plus 64 MB. GGUF signature verification does not prove SD 1.x compatibility or model safety. Import only a source/license you trust.")
        .setPositiveButton("Import") { _,_ -> beginModelImport(uri,checksum.text.toString()) }.setNegativeButton("Cancel",null).show()
}
private fun MainActivity.beginModelImport(uri:android.net.Uri,expected:String) {
    if(localActive || busy || pendingExport!=null) { say("Finish the current operation first");return }
    val cancel=java.util.concurrent.atomic.AtomicBoolean(false);modelImportCancel=cancel
    val label=text("Opening local model…")
    val bar=ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal).apply { isIndeterminate=true;max=100;contentDescription="Model import progress" }
    val form=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(32,24,32,24);addView(label);addView(bar) }
    val dialog=AlertDialog.Builder(this).setTitle("Importing local model").setView(form).setCancelable(false)
        .setNegativeButton("Cancel import") { _,_ -> cancel.set(true) }.show()
    modelImportDialog=dialog
    background {
        var last=0L
        try {
            val description=ModelStore(applicationContext).import(uri,expected,{ cancel.get() || com.scenio.mth.family.FamilyPolicy.restricted(applicationContext) }) { copied,total ->
                val now=android.os.SystemClock.elapsedRealtime()
                if(now-last>=1000 || copied==total) {
                    last=now;ui {
                        val message="${copied/1_048_576} MiB"+(total?.let { " / ${it/1_048_576} MiB" } ?: " · size unknown")
                        label.text=message;bar.isIndeterminate=total==null
                        if(total!=null) bar.progress=(copied*100/total.coerceAtLeast(1)).toInt().coerceIn(0,100)
                        say("Importing model: $message")
                    }
                }
            }
            ui { modelImportResult(dialog,"Model imported",description+"\nChoose Generate on this device for a 256px preview to check model compatibility.") }
        } catch(error:Exception) {
            ui { modelImportResult(dialog,if(error is java.util.concurrent.CancellationException) "Import cancelled" else "Model import failed",error.message ?: "Cannot import this file. Check model status before retrying.") }
        } finally { modelImportCancel=null;ui { dialog.dismiss();if(modelImportDialog===dialog) modelImportDialog=null } }
    }
}
private fun MainActivity.modelImportResult(progress:AlertDialog,title:String,message:String) {
    progress.dismiss();say(message)
    val result=AlertDialog.Builder(this).setTitle(title).setMessage(message).setPositiveButton("Close",null).create()
    modelImportDialog=result
    result.setOnDismissListener { if(modelImportDialog===result) modelImportDialog=null };result.show()
}
internal fun MainActivity.localGenerate() {
    if(com.scenio.mth.family.FamilyPolicy.restricted(this)) return
    if(localActive || busy) { say("Wait for the current request or cancel generation");return }
    if(!NativeEngine.available()) { say("This build was compiled without local inference");return }
    val model=ModelStore(applicationContext).model
    if(!model.isFile) { say("Import an SD 1.x GGUF model first");return }
    val memory=android.app.ActivityManager.MemoryInfo()
    (getSystemService(android.content.Context.ACTIVITY_SERVICE) as android.app.ActivityManager).getMemoryInfo(memory)
    val dimension=if(nativeResolution.selectedItemPosition==0) 256 else 512
    if(memory.totalMem<(if(dimension==512) 7_500_000_000L else 5_500_000_000L) || memory.availMem<(if(dimension==512) 4_000_000_000L else 2_000_000_000L) || memory.lowMemory) { say("Local inference needs a device with 6 GB RAM / 2 GB available for 256px, or 8 GB RAM / 4 GB available for 512px. Close other apps or use your local computer engine.");return }
    val text=runCatching { generationProfile.apply(prompt.text.toString()) }.getOrElse { say(it.message ?: "Invalid visual directions");return };val excluded=negative.text.toString()
    if(text.isBlank() || text.length>2000 || excluded.length>2000) { say("Enter a prompt of 1–2000 characters");return }
    val number=if(seed.text.isBlank()) java.security.SecureRandom().nextInt(Int.MAX_VALUE).toLong() else seed.text.toString().toLongOrNull()
    if(number==null || number !in 0L..2147483647L) { say("Invalid seed");return }
    val id=UUID.randomUUID();val input=JSONObject().put("prompt",text).put("negative",excluded).put("size",dimension).put("steps",steps.progress+10).put("seed",number).put("strength",(strength.progress+10)/100.0)
    val snapshot=if(mode.selectedItem.toString()=="Photo Converter") canvas.snapshot() else null
    if(snapshot!=null && snapshot.base==null) { say("Import a photo first");return }
    background {
        if(snapshot!=null) {
            val bitmap=ForgeCanvas.render(snapshot);val file=File(cacheDir,"$id-input.png")
            try { file.outputStream().use { check(bitmap.compress(Bitmap.CompressFormat.PNG,100,it)) } } finally { bitmap.recycle() }
            input.put("initial",file.name)
        }
        val requestFile=File(noBackupFilesDir,"local-jobs/$id.json").apply { parentFile?.mkdirs();writeText(input.toString()) }
        val request=OneTimeWorkRequestBuilder<LocalGenerationWorker>().setId(id).build()
        WorkManager.getInstance(applicationContext).enqueueUniqueWork(LocalGenerationWorker.NAME,ExistingWorkPolicy.KEEP,request)
        ui { localActive=true;say("Queued local generation · seed $number · $dimension px on-device image") }
    }
}
internal fun MainActivity.localVideo() {
    if(busy || pendingExport!=null) { say("Please finish the current operation");return }
    if(canvas.image==null) { say("Import or generate an image first");return }
    val snapshot=canvas.snapshot();say("Rendering 30-second reveal on this device. Keep StudyForge open…")
    background {
        val bitmap=ForgeCanvas.render(snapshot)
        val file=File(cacheDir,"reveal-${UUID.randomUUID()}.mp4")
        try { RevealVideo.render(bitmap,file) { percent -> ui { say("Rendering video: $percent% • keep the app open") } };ui { export(file,"video/mp4","studyforge-30s.mp4") } }
        catch(e:Exception) { file.delete();throw e }
        finally { bitmap.recycle() }
    }
}
