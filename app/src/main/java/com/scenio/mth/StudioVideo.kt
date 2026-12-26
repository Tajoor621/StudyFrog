package com.scenio.mth

import java.io.IOException
import android.app.AlertDialog
import android.graphics.Bitmap
import android.widget.*
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

internal fun MainActivity.phoneVideoDialog(uri:android.net.Uri) {
    if(localActive) { say("Finish on-device image generation before starting phone video remix");return }
    if(busy) { say("Please finish the current operation");return }
    val content=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(24,12,24,12) }
    val removal=choices(listOf("Person · imported PPHumanSeg ONNX","Green screen · no model")).apply { contentDescription="On-device background removal mode" }
    val start=EditText(this).apply { setText("0");hint="Clip start in seconds";contentDescription="Phone clip start in seconds";inputType=8194 }
    val seconds=EditText(this).apply { setText("15");hint="Duration · 0.5 to 15 seconds";contentDescription="Phone clip duration in seconds";inputType=8194 }
    val rights=CheckBox(this).apply { text="I have permission to edit the video, people and soundtrack" }
    content.addView(TextView(this).apply { text="Everything stays on this phone. Current canvas becomes the background. Up to 15 seconds, 480p/15fps; 64 MB, SDR source up to 1080p. Original AAC sound is preserved; other audio formats need the computer engine. Keep the app open. Slower devices may need a shorter clip." })
    content.addView(removal);content.addView(start);content.addView(seconds);content.addView(rights)
    val dialog=AlertDialog.Builder(this).setTitle("Offline phone video remix").setView(ScrollView(this).apply { addView(content) }).setPositiveButton("Render on phone",null).setNegativeButton("Cancel",null).create()
    dialog.setOnShowListener { dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
        val from=start.text.toString().toDoubleOrNull();val duration=seconds.text.toString().toDoubleOrNull()
        if(!rights.isChecked || from==null || !from.isFinite() || from !in 0.0..3600.0 || duration==null || !duration.isFinite() || duration !in 0.5..15.0) { say("Confirm permission and valid clip times (0.5–15 seconds)");return@setOnClickListener }
        val snapshot=canvas.snapshot();val base=snapshot.base
        if(base==null || base.width.toLong()*base.height>8_000_000) { say("Use a background of at most eight million pixels for phone remix");return@setOnClickListener }
        val person=removal.selectedItemPosition==0
        val cancellation=java.util.concurrent.atomic.AtomicBoolean(false);remixTransferCancel=cancellation
        dialog.dismiss();say("Preparing offline phone remix…")
        background {
            val records=com.scenio.mth.video.PhoneRenderRecords.shared(this)
            val run=try { records.begin(if(person) "person" else "green",from,duration) } catch(error:Throwable) { remixTransferCancel=null;throw error }
            val source=run.source;val output=run.output
            var picture:Bitmap?=null;var complete=false
            try {
                fun guard() { checkCreativeAccess();check(!cancellation.get() && !Thread.currentThread().isInterrupted) { "Phone remix cancelled" } }
                var size=0L
                source.outputStream().use { out -> contentResolver.openInputStream(uri)?.use { input ->
                    val buffer=ByteArray(65536)
                    while(true) { guard();val n=input.read(buffer);if(n<0) break;size+=n;require(size<=64_000_000) { "Phone source limit is 64 MB" };out.write(buffer,0,n) }
                } ?: throw IOException("Cannot read selected video") }
                guard();picture=ForgeCanvas.render(snapshot)
                com.scenio.mth.video.LocalVideoRemix.render(this,source,picture!!,output,person,from,duration,::guard) { value -> ui { say("Offline phone video remix · $value%") } }
                guard();records.complete(run);complete=true
                val copy=File(cacheDir,"phone-export-${UUID.randomUUID()}.mp4");output.copyTo(copy,overwrite=true)
                ui { export(copy,"video/mp4","studyfrog-phone-remix.mp4") }
            } catch(error:Throwable) {
                if(!complete) runCatching { records.fail(run,cancellation.get() || Thread.currentThread().isInterrupted,error.javaClass.simpleName) }
                throw error
            } finally { source.delete();picture?.recycle();remixTransferCancel=null }
        }
    } };dialog.show()
}
internal fun MainActivity.videoRemixDialog(uri:android.net.Uri) {
    if(busy) { say("Please finish the current operation");return }
    val content=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(24,12,24,12) }
    val profiles=choices(listOf("Mobile · 15s / 480p / 15fps / 64 MB","Laptop · 30s / 720p / 24fps / 128 MB","Desktop · 60s / 1080p / 30fps / 128 MB"))
    val removal=choices(listOf("Person · trusted local PPHumanSeg ONNX","Green screen · no model"))
    val start=EditText(this).apply { hint="Source start in seconds";setText("0");inputType=8194;contentDescription="Video clip start in seconds" }
    val seconds=EditText(this).apply { hint="Clip duration in seconds";setText("15");inputType=8194;contentDescription="Video clip duration in seconds" }
    content.addView(TextView(this).apply { text="The current canvas becomes the background. Original people, faces and first audio track stay in the video. Your own computer processes it over the existing USB engine connection. Profile limits are caps, not measured speed guarantees; portrait framing is kept. Use SDR MP4, MOV or WebM." })
    profiles.contentDescription="Video output device budget";removal.contentDescription="Video background removal mode"
    content.addView(profiles);content.addView(removal);content.addView(start);content.addView(seconds)
    val rights=CheckBox(this).apply { text="I have permission to edit the video, people and soundtrack" };content.addView(rights)
    val dialog=AlertDialog.Builder(this).setTitle("Local video background remix").setView(ScrollView(this).apply { addView(content) }).setPositiveButton("Send to my computer",null).setNegativeButton("Cancel",null).create()
    dialog.setOnShowListener { dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
        val index=profiles.selectedItemPosition;val cap=listOf(15.0,30.0,60.0)[index]
        val from=start.text.toString().toDoubleOrNull();val duration=seconds.text.toString().toDoubleOrNull()
        if(!rights.isChecked || from==null || !from.isFinite() || from<0 || from>3600 || duration==null || !duration.isFinite() || duration<0.5 || duration>cap) { say("Confirm permission and use a valid start and duration within this profile");return@setOnClickListener }
        val auth=token.text.toString();if(auth.isBlank()) { say("Enter your local engine token first");return@setOnClickListener }
        val snapshot=canvas.snapshot();if(snapshot.base==null) { say("Prepare a background on the canvas first");return@setOnClickListener }
        val profile=listOf("mobile","laptop","desktop")[index];val removalMode=if(removal.selectedItemPosition==0) "person" else "green"
        val cancellation=java.util.concurrent.atomic.AtomicBoolean(false);remixTransferCancel=cancellation;dialog.dismiss()
        background {
            val file=File(cacheDir,"video-input-${UUID.randomUUID()}.bin")
            var inputId:String?=null
            try {
                fun checkTransfer() { checkCreativeAccess();check(!cancellation.get() && !Thread.currentThread().isInterrupted) { "Video transfer cancelled" } }
                val health=JSONObject(String(api("/health",auth))).getJSONObject("video_remix")
                require(health.optBoolean("ffmpeg") && health.optBoolean("opencv")) { "Install FFmpeg, ffprobe and engine/requirements-remix.txt on your computer" }
                if(removalMode=="person") require(health.optBoolean("person_model")) { "Configure the trusted PPHumanSeg ONNX and SHA-256 on your computer, or choose green screen" }
                require(listOf("mobile","laptop","desktop").indexOf(profile)<=listOf("mobile","laptop","desktop").indexOf(health.optString("ceiling","laptop"))) { "Processing computer ceiling is ${health.optString("ceiling")}; choose a lower profile" }
                val limit=if(profile=="mobile") 64_000_000L else 128_000_000L
                var size=0L
                file.outputStream().use { out -> contentResolver.openInputStream(uri)?.use { source ->
                    val buffer=ByteArray(65536)
                    while(true) { checkTransfer();val n=source.read(buffer);if(n<0) break;size+=n;require(size<=limit) { "Video exceeds this profile's input limit" };out.write(buffer,0,n) }
                } ?: throw IOException("Cannot read selected video") }
                require(size>0) { "Video is empty" };checkTransfer()
                val c=URL("http://127.0.0.1:8765/video-inputs").openConnection() as HttpURLConnection
                val uploaded=try {
                    c.instanceFollowRedirects=false;c.connectTimeout=10000;c.readTimeout=120000;c.requestMethod="POST";c.doOutput=true;c.setFixedLengthStreamingMode(size)
                    c.setRequestProperty("Authorization","Bearer $auth");c.setRequestProperty("Content-Type","application/octet-stream")
                    var sent=0L
                    c.outputStream.use { out -> file.inputStream().use { source ->
                        val buffer=ByteArray(65536)
                        while(true) { checkTransfer();val n=source.read(buffer);if(n<0) break;out.write(buffer,0,n);sent+=n
                            if(sent%1_048_576<65536) ui { say("Uploading video to your computer · ${sent*100/size}%") }
                        }
                    } }
                    require(c.responseCode in 200..299) { c.errorStream?.bufferedReader()?.use { it.readText().take(300) } ?: "Video upload failed" }
                    JSONObject(c.inputStream.use { input ->
                        val out=java.io.ByteArrayOutputStream();val bytes=ByteArray(8192)
                        while(true) { val n=input.read(bytes);if(n<0) break;require(out.size()+n<=65536) { "Unexpected video upload response" };out.write(bytes,0,n) }
                        out.toString("UTF-8")
                    })
                } finally { c.disconnect() }
                inputId=uploaded.getString("id");require(inputId!!.matches(Regex("[0-9a-f]{32}"))) { "Invalid input identifier" };checkTransfer()
                val body=JSONObject().put("kind","remix").put("prompt","Replace background; retain source people and sound").put("image",encodeCanvas(snapshot,1920)).put("video_input",inputId)
                    .put("profile",profile).put("remix_mode",removalMode).put("start",from).put("seconds",duration).put("rights_confirmed",true)
                val result=JSONObject(String(api("/jobs",auth,body)));val id=result.getString("id")
                require(id.matches(Regex("[0-9a-f]{32}"))) { "Invalid job identifier" };inputId=null
                ui { latestJob=id;prefs.edit().putString("latestJob",id).apply();say("Video remix queued on your computer. Check the engine job for progress and download. Review edges and audio sync before sharing.") }
            } finally {
                file.delete();inputId?.let { runCatching { api("/video-inputs/$it",auth,method="DELETE") } };remixTransferCancel=null
            }
        }
    } };dialog.show()
}
