package com.scenio.mth

import com.scenio.mth.editor.PhotoDecoder
import android.app.AlertDialog
import android.graphics.Bitmap
import android.util.Base64
import android.widget.*
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

internal fun MainActivity.api(path:String,auth:String,body:JSONObject?=null,method:String=if(body==null) "GET" else "POST"):ByteArray {
    checkCreativeAccess()
    val c=URL("http://127.0.0.1:8765$path").openConnection() as HttpURLConnection
    try {
        c.instanceFollowRedirects=false;c.connectTimeout=10000;c.readTimeout=30000;c.requestMethod=method;c.setRequestProperty("Authorization","Bearer $auth")
        if(body!=null) { c.requestMethod="POST";c.doOutput=true;c.setRequestProperty("Content-Type","application/json");c.outputStream.use { it.write(body.toString().toByteArray()) } }
        if(c.responseCode !in 200..299) throw IllegalStateException(c.errorStream?.bufferedReader()?.readText()?.take(300) ?: "Engine error")
        return c.inputStream.use { input -> val out=java.io.ByteArrayOutputStream();val buffer=ByteArray(8192);while(true) { val n=input.read(buffer);if(n<0) break;require(out.size()+n<=1_000_000) { "Unexpected engine response size" };out.write(buffer,0,n) };out.toByteArray() }
    } finally { c.disconnect() }
}
internal fun MainActivity.engineHistory() {
    val auth=token.text.toString();if(auth.isBlank()) { say("Enter the local engine token first");return }
    background {
        val jobs=JSONObject(String(api("/jobs",auth))).getJSONArray("jobs")
        val items=(0 until jobs.length()).map { jobs.getJSONObject(it) }
        ui {
            if(items.isEmpty()) { say("No engine jobs on this computer");return@ui }
            AlertDialog.Builder(this).setTitle("Local engine jobs").setItems(items.map { "${it.getString("kind")} · ${it.getString("status")} · ${it.getString("id").take(8)}" }.toTypedArray()) { _,index ->
                val job=items[index];val id=job.getString("id");val active=job.getString("status") in listOf("queued","running","cancelling")
                AlertDialog.Builder(this).setTitle(if(active) "Cancel this engine job?" else "Delete this engine job?")
                    .setMessage(if(active) "Generation stops at the next safe processing step." else "This removes its result and prompt history from your local computer. Saved phone projects remain available.")
                    .setPositiveButton(if(active) "Cancel job" else "Delete") { _,_ -> background {
                        val result=if(active) api("/jobs/$id/cancel",auth,JSONObject()) else api("/jobs/$id",auth,method="DELETE")
                        ui { say("Engine job: ${JSONObject(String(result)).getString("status")}") }
                    } }.setNegativeButton("Back",null).show()
            }.show()
        }
    }
}
internal fun MainActivity.encodeCanvas(snapshot:ForgeCanvas.Snapshot,maxSide:Int):String {
    val bitmap=ForgeCanvas.render(snapshot)
    val ratio=minOf(1f,maxSide.toFloat()/maxOf(bitmap.width,bitmap.height))
    val upload=if(ratio<1f) Bitmap.createScaledBitmap(bitmap,maxOf(1,(bitmap.width*ratio).toInt()),maxOf(1,(bitmap.height*ratio).toInt()),true) else bitmap
    return try {
        val bytes=java.io.ByteArrayOutputStream().use { out -> check(upload.compress(Bitmap.CompressFormat.PNG,100,out));out.toByteArray() }
        Base64.encodeToString(bytes,Base64.NO_WRAP)
    } finally { if(upload!==bitmap) upload.recycle();bitmap.recycle() }
}
internal fun MainActivity.extractStudyText(language:String) {
    if(com.scenio.mth.family.FamilyPolicy.restricted(this)) return
    val auth=token.text.toString();if(auth.isBlank()) { say("Enter your local engine token first");return }
    val snapshot=canvas.snapshot();if(snapshot.base==null) { say("Import a clear photo of your notes first");return }
    say("Reading photo text on your computer…")
    background {
        val body=JSONObject().put("image",encodeCanvas(snapshot,2400)).put("language",language)
        val value=JSONObject(String(api("/ocr",auth,body))).getString("text")
        ui {
            if(value.isBlank()) { say("No text found. Try a clearer cropped photo.");return@ui }
            val editor=EditText(this).apply { setText(value);minLines=5;maxLines=12;inputType=android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE;contentDescription="Review and correct extracted study notes" }
            val dialog=AlertDialog.Builder(this).setTitle("Review extracted notes").setMessage("OCR can misread scientific terms. Correct the text and shorten it to fit a 2000-character prompt. Your current prompt changes only when you apply these notes.").setView(editor).setPositiveButton("Use reviewed notes",null).setNegativeButton("Cancel",null).create()
            dialog.setOnShowListener { dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val notes=editor.text.toString().trim();val combined="Create a clearly labeled educational illustration from these reviewed notes:\n$notes"
                if(notes.isBlank()) editor.error="Enter reviewed notes"
                else if(combined.length>2000) editor.error="Shorten notes; combined prompt is ${combined.length} characters (maximum 2000)"
                else { prompt.setText(combined);dialog.dismiss();say("Reviewed notes added to prompt; choose a generation engine when ready") }
            } };dialog.show()
        }
    }
}
internal fun MainActivity.submit(kind:String,width:Int=768,height:Int=432) {
    if(com.scenio.mth.family.FamilyPolicy.restricted(this)) return
    val auth=token.text.toString();if(auth.isBlank()) { say("Start the local engine and enter its token first");return }
    val value=if(seed.text.isBlank()) java.security.SecureRandom().nextInt(Int.MAX_VALUE) else seed.text.toString().toIntOrNull()
    if(value==null || value<0) { say("Seed must be between 0 and 2147483647");return }
    if(prompt.text.isBlank() || prompt.length()>2000 || negative.length()>2000) { say("Write a prompt of 1–2000 characters; negative prompt maximum 2000");return }
    val effective=runCatching { generationProfile.apply(prompt.text.toString()) }.getOrElse { say(it.message ?: "Invalid visual directions");return }
    val control=if(kind=="image") listOf("none","canny","depth","pose","reference","depth_photo","pose_photo")[controlMode.selectedItemPosition] else "none"
    val body=JSONObject().put("control",control).put("control_scale",controlStrength.progress/100.0).put("kind",kind).put("prompt",effective).put("negative",negative.text.toString())
        .put("steps",steps.progress+10).put("seed",value).put("strength",(strength.progress+10)/100.0).put("width",width).put("height",height)
    val photo=control!="none" || kind in listOf("video","motion","refine") || mode.selectedItem.toString()=="Photo Converter"
    val snapshot=if(photo) canvas.snapshot() else null
    if(photo && snapshot?.base==null) { say("Import or generate an image first");return }
    say("Submitting to your local engine…")
    background {
        if(snapshot!=null) body.put("image",encodeCanvas(snapshot,1024))
        val job=JSONObject(String(api("/jobs",auth,body)))
        ui { latestJob=job.getString("id");progress("generation:${job.getString("id")}",1,2);prefs.edit().putString("latestJob",latestJob).apply();say("Job queued • seed $value. Check the job to see progress.") }
    }
}
internal fun MainActivity.poll() {
    val id=latestJob ?: run { say("Submit a job first");return };val auth=token.text.toString()
    if(!id.matches(Regex("[0-9a-f]{32}"))) { say("Invalid engine job identifier");return }
    background {
        val job=JSONObject(String(api("/jobs/$id",auth)))
        if(job.getString("status")=="done") {
            val video=job.getString("kind") in listOf("video","motion","remix")
            val file=if(video) File(cacheDir,"result-$id.mp4") else File(filesDir,"generated/result-$id.png").apply { parentFile?.mkdirs() }
            download("/results/$id",auth,file)
            if(video) ui { progress("generation:$id",2,2);export(file,"video/mp4",if(job.getString("kind")=="remix") "studyfrog-remix.mp4" else "studyforge-30s.mp4") }
            else {
                val bitmap=PhotoDecoder.read(contentResolver,android.net.Uri.fromFile(file))
                prefs.edit().putString("original-result",file.name).apply()
                ui { progress("generation:$id",2,2);canvas.image=bitmap;say("Generation complete • review before academic use") }
            }
        } else ui { say(job.optString("error",job.getString("status"))) }
    }
}
internal fun MainActivity.download(path:String,auth:String,file:File) {
    checkCreativeAccess()
    val c=URL("http://127.0.0.1:8765$path").openConnection() as HttpURLConnection
    try {
        c.instanceFollowRedirects=false;c.connectTimeout=10000;c.readTimeout=30000;c.setRequestProperty("Authorization","Bearer $auth")
        check(c.responseCode in 200..299) { "Result download failed" }
        var total=0L
        file.outputStream().use { out -> c.inputStream.use { input ->
            val buffer=ByteArray(8192)
            while(true) { val n=input.read(buffer);if(n<0) break;total+=n;require(total<=256_000_000) { "Result exceeds 256 MB" };out.write(buffer,0,n) }
        } }
    } catch(e:Exception) { file.delete();throw e } finally { c.disconnect() }
}
