package com.scenio.mth

import androidx.work.WorkManager
import androidx.work.WorkInfo
import com.scenio.mth.inference.ModelStore
import com.scenio.mth.inference.NativeEngine
import com.scenio.mth.inference.LocalGenerationWorker
import androidx.activity.ComponentActivity
import androidx.activity.viewModels
import androidx.core.widget.addTextChangedListener
import kotlinx.coroutines.flow.collect
import com.scenio.mth.features.data.ThemeMode
import android.content.res.ColorStateList
import android.view.ViewGroup as AndroidViewGroup
import com.scenio.mth.editor.EditorSession
import com.scenio.mth.editor.ProjectStore
import com.scenio.mth.editor.PhotoDecoder
import android.view.View
import android.view.WindowInsets
import java.io.IOException
import androidx.lifecycle.lifecycleScope
import com.scenio.mth.features.FeatureRuntime
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.ViewGroup
import android.widget.*
import org.json.JSONObject
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors

class MainActivity : ComponentActivity() {
    external fun nativeStatus(): String
    companion object { init { System.loadLibrary("native-lib") } }
    private val session: EditorSession by viewModels()
    internal val projects by lazy { ProjectStore(applicationContext) }
    internal var pendingExport: File? = null
    internal var dirty = false
    internal var projectFolder = ""
    internal var generationProfile=com.scenio.mth.generation.GenerationProfile()
    internal lateinit var controlMode:Spinner
    internal lateinit var controlStrength:SeekBar
    internal var editRevision = 0L
    private var darkPalette = true
    internal lateinit var canvas: ForgeCanvas
    internal lateinit var prompt: EditText
    internal lateinit var negative: EditText
    internal lateinit var status: TextView
    internal lateinit var token: EditText
    internal lateinit var mode: Spinner
    internal lateinit var level: Spinner
    internal lateinit var seed: EditText
    internal lateinit var nativeResolution: Spinner
    internal lateinit var strength: SeekBar
    internal lateinit var steps: SeekBar
    private val worker = Executors.newSingleThreadExecutor()
    internal val prefs by lazy { getSharedPreferences("forge",MODE_PRIVATE) }
    internal var latestJob: String? = null
    @Volatile internal var remixTransferCancel:java.util.concurrent.atomic.AtomicBoolean?=null
    internal var busy = false
    internal var modelImportCancel:java.util.concurrent.atomic.AtomicBoolean?=null
    internal var modelImportDialog:AlertDialog?=null
    private var localDialog:AlertDialog? = null
    internal var localActive = false
    private var loadedLocalResult:String? = null
    internal fun text(s:String) = TextView(this).apply { text=s;setTextColor(Color.WHITE);textSize=16f;setPadding(8,12,8,8) }
    private fun button(s:String, block:()->Unit) = Button(this).apply { text=s;setOnClickListener { block() } }
    internal fun choices(items:List<String>) = Spinner(this).apply {
        adapter=object:ArrayAdapter<String>(this@MainActivity,android.R.layout.simple_spinner_dropdown_item,items) {
            private fun colors(view:View)=view.apply {
                (this as? TextView)?.setTextColor(if(darkPalette) Color.WHITE else 0xff102033.toInt())
                setBackgroundColor(if(darkPalette) 0xff0f172a.toInt() else 0xfff7f8fc.toInt())
            }
            override fun getView(position:Int,convertView:View?,parent:ViewGroup):View = colors(super.getView(position,convertView,parent))
            override fun getDropDownView(position:Int,convertView:View?,parent:ViewGroup):View = colors(super.getDropDownView(position,convertView,parent))
        }
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if(com.scenio.mth.family.FamilyPolicy.restricted(this)) { com.scenio.mth.family.FamilyControlsActivity.openHome(this);finish();return }
        latestJob=prefs.getString("latestJob",null)
        projectFolder=session.folder
        generationProfile=if(session.snapshot!=null || session.prompt.isNotEmpty()) session.profile else runCatching { com.scenio.mth.generation.ProfileCodec.decode(JSONObject(prefs.getString("generation-profile","{}")!!)) }.getOrDefault(com.scenio.mth.generation.GenerationProfile())
        runCatching { com.scenio.mth.video.PhoneRenderRecords.shared(this).recover() }
        pendingExport=savedInstanceState?.getString("pendingExport")?.let { path ->
            File(path).takeIf { it.isFile && it.canonicalFile.parentFile==cacheDir.canonicalFile }
        }
        val root=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(24,24,24,32);setBackgroundColor(Color.rgb(15,23,42)) }
        val scroll=ScrollView(this).apply { addView(root) };setContentView(scroll)
        scroll.setOnApplyWindowInsetsListener { view,insets ->
            if(android.os.Build.VERSION.SDK_INT>=30) {
                val bars=insets.getInsets(WindowInsets.Type.systemBars())
                view.setPadding(bars.left,bars.top,bars.right,bars.bottom)
            } else view.setPadding(insets.systemWindowInsetLeft,insets.systemWindowInsetTop,insets.systemWindowInsetRight,insets.systemWindowInsetBottom)
            insets
        }
        root.addView(ImageView(this).apply { setImageResource(R.drawable.ic_xxhdpi);contentDescription="StudyFrog app icon";scaleType=ImageView.ScaleType.FIT_CENTER },LinearLayout.LayoutParams((64*resources.displayMetrics.density).toInt(),(64*resources.displayMetrics.density).toInt()))
        root.addView(text("StudyForge  /  create • learn • refine").apply { textSize=25f })
        root.addView(text(nativeStatus()))
        root.addView(button("Open-source licenses") { val license=resources.openRawResource(R.raw.third_party_licenses).bufferedReader().use { it.readText() };AlertDialog.Builder(this).setTitle("Open-source licenses").setMessage(license).setPositiveButton("Close",null).show() })
        mode=choices(listOf("Free Generate","Science Lab","Art Studio","Medical Explorer","Photo Converter","Video Creator"));root.addView(mode)
        prompt=EditText(this).apply { hint="Describe your idea or photo transformation…";minLines=3;setText(session.prompt.ifBlank { prefs.getString("prompt","Show mitosis step by step") });setTextColor(Color.WHITE) };root.addView(prompt)
        negative=EditText(this).apply { hint="Negative prompt";setText(session.negative);setTextColor(Color.WHITE) };root.addView(negative)
        root.addView(button("Visual directions · style, detail and realism") { profileControls() })
        seed=EditText(this).apply { hint="Seed (blank gives a new variation)";inputType=android.text.InputType.TYPE_CLASS_NUMBER;setTextColor(Color.WHITE);setText(session.seed) };root.addView(seed)
        root.addView(text("Photo transformation strength"))
        strength=SeekBar(this).apply { max=90;progress=55;contentDescription="Photo transformation strength from 10 to 100 percent" };root.addView(strength)
        level=choices(listOf("Whole body","System","Organ","Tissue","Cellular"));root.addView(level)
        root.addView(text("Model inference steps (10–40)"));steps=SeekBar(this).apply { max=30;progress=session.steps };root.addView(steps)
        canvas=ForgeCanvas(this).apply { onEdited={ markEdited() } };root.addView(canvas,LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,(260*resources.displayMetrics.density).toInt()))
        session.snapshot?.let { canvas.restore(it);dirty=false }
        mode.setSelection(session.mode);level.setSelection(session.level)
        root.addView(button("Import on-device image model (GGUF)") {
            if(localActive || busy) say("Finish the current operation first") else AlertDialog.Builder(this).setTitle("Set up offline generation")
                .setMessage("Optional: photo editing and bundled science work now without a model. For local AI choose an SD 1.x GGUF v2/v3 converted for this runtime, 32 MB–4 GB. LLM, SDXL and FLUX GGUF files are incompatible. Keep its license/source and publisher SHA-256. 256px inference needs 6 GB device RAM; 512px needs 8 GB. No download or account is required.")
                .setPositiveButton("Choose local GGUF") { _,_ -> startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply { type="*/*";addCategory(Intent.CATEGORY_OPENABLE) },13) }.setNegativeButton("Use without a model",null).show()
        })
        root.addView(button("Cancel model import") { val active=modelImportCancel;if(active==null) say("No model import is running") else { active.set(true);say("Import cancellation requested; the old model stays until replacement is verified") } })
        root.addView(button("On-device model information / remove") {
            AlertDialog.Builder(this).setTitle("Offline SD 1.x model").setMessage(ModelStore(applicationContext).description()+"\nImport a complete SD 1.x GGUF. Keep its license. Models are not bundled and may require several GB of memory.")
                .setPositiveButton("Close",null).setNegativeButton("Remove model") { _,_ -> if(localActive) say("Cancel generation first") else background { ModelStore(applicationContext).remove();ui { say("Local model removed") } } }.show()
        })
        root.addView(button("Export device generation benchmark") {
            val report=File(filesDir,"generated/benchmark-latest.json")
            if(!report.isFile) say("Generate on this device once to record a real benchmark") else background { val copy=File(cacheDir,"studyforge-benchmark.json");report.copyTo(copy,overwrite=true);ui { export(copy,"application/json","studyforge-benchmark.json") } }
        })
        nativeResolution=choices(listOf("256px preview · 6 GB RAM","512px standard · 8 GB RAM"));root.addView(nativeResolution)
        root.addView(button("Generate on this device") { localGenerate() })
        root.addView(button("Cancel on-device generation") { NativeEngine.cancel();WorkManager.getInstance(this).cancelUniqueWork(LocalGenerationWorker.NAME) })
        root.addView(button("Explore science · linked levels and labeled diagrams") { if(!localActive && !busy) startActivityForResult(Intent(this,com.scenio.mth.science.StudyExplorerActivity::class.java),14) else say("Wait for generation to finish") })
        root.addView(button("Create offline schematic") { canvas.image=canvas.diagram(prompt.text.toString(),level.selectedItem.toString());say("Template generated on this device. This is not AI inference.") })
        root.addView(button("Import photo") { startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply { type="image/*";addCategory(Intent.CATEGORY_OPENABLE) },10) })
        root.addView(Switch(this).apply { text="Draw / annotate on ink layer";setTextColor(Color.WHITE);setOnCheckedChangeListener { _,on -> canvas.drawing=on } })
        root.addView(button("Undo edit") { canvas.undo() })
        root.addView(button("Redo edit") { canvas.redo() })
        root.addView(text("Brush size"))
        root.addView(SeekBar(this).apply { max=19;progress=3;contentDescription="Brush size";setOnSeekBarChangeListener(object:SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(bar:SeekBar?,value:Int,fromUser:Boolean) { canvas.inkSize=(value+1)/1000f }
            override fun onStartTrackingTouch(bar:SeekBar?) {}
            override fun onStopTrackingTouch(bar:SeekBar?) {}
        }) })
        val tools=choices(listOf("Brush","Erase prior marks","Mask: hide","Mask: restore","Line","Rectangle","Ellipse","Perspective ray"));root.addView(tools)
        tools.onItemSelectedListener=object:AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent:AdapterView<*>?,view:View?,position:Int,id:Long) { canvas.tool=listOf("brush","erase","mask-hide","mask-show","line","rectangle","ellipse","perspective")[position] }
            override fun onNothingSelected(parent:AdapterView<*>?) {}
        }
        root.addView(button("Import photo as editable layer") { if(canvas.image==null) say("Create or import a base image first") else startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply { type="image/*";addCategory(Intent.CATEGORY_OPENABLE) },15) })
        root.addView(button("Guides, symmetry and stabilization") { guideControls() })
        root.addView(Switch(this).apply { text="Stylus tilt affects brush width";setOnCheckedChangeListener { _,on -> canvas.pencilTilt=on } })
        val fonts=choices(listOf("Sans serif","Serif","Monospace"));root.addView(text("Font for new text labels"));root.addView(fonts)
        fonts.onItemSelectedListener=object:AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent:AdapterView<*>?,view:View?,position:Int,id:Long) { canvas.font=listOf("sans-serif","serif","monospace")[position] }
            override fun onNothingSelected(parent:AdapterView<*>?) {}
        }
        root.addView(button("Combine last two closed shapes") { AlertDialog.Builder(this).setTitle("Filled vector result · active layer").setItems(arrayOf("Union","Intersect","Subtract second shape","Exclusive difference")) { _,which -> runCatching { canvas.combineShapes(listOf(android.graphics.Path.Op.UNION,android.graphics.Path.Op.INTERSECT,android.graphics.Path.Op.DIFFERENCE,android.graphics.Path.Op.XOR)[which]) }.onFailure { say(it.message ?: "Cannot combine these shapes") } }.setNegativeButton("Cancel",null).show() })
        root.addView(button("Current project folder") { folderDialog(projectFolder) { projectFolder=it;markEdited();say("New saves use ${it.ifBlank { "Unfiled" }}") } })
        root.addView(button("Layers · visibility, opacity, blend and order") { layerControls() })
        root.addView(button("Edit text labels / positions") { editLabels() })
        root.addView(button("Add editable text label") { val field=EditText(this).apply { hint="Label text" };AlertDialog.Builder(this).setTitle("Text label").setView(field).setPositiveButton("Add") { _,_ -> runCatching { canvas.label(field.text.toString()) }.onFailure { say(it.message ?: "Cannot add label") } }.setNegativeButton("Cancel",null).show() })
        root.addView(button("Ink color") { AlertDialog.Builder(this).setTitle("Ink color").setItems(arrayOf("Mint","White","Gold","Blue","Red","Black")) { _,index ->
            canvas.inkColor=intArrayOf(0xff5eead4.toInt(),Color.WHITE,0xffffcc55.toInt(),0xff55aaff.toInt(),0xffff5555.toInt(),Color.BLACK)[index]
        }.show() })
        root.addView(button("Save project locally") { saveProject() })
        root.addView(button("Open local library") { library() })
        root.addView(button("Create 30-second video on this phone") { localVideo() })
        root.addView(button("Export SVG · editable shapes and text") {
            if(canvas.image==null) say("Import or generate an image first") else {
                val snapshot=canvas.snapshot();background { val file=File(cacheDir,"vector-${UUID.randomUUID()}.svg");file.bufferedWriter().use { com.scenio.mth.editor.VectorExporter.write(snapshot,it) };ui { export(file,"image/svg+xml","studyforge.svg") } }
            }
        })
        root.addView(button("Export PNG") { exportPng() })
        root.addView(button("Export portable layers · Android / iOS") {
            if(canvas.image==null) say("Create an image first") else AlertDialog.Builder(this).setTitle("Export layered raster copy?")
                .setMessage("Ink, text, shapes and enabled masks become pixels inside separate layers. Layer order, visibility, opacity, blend and transforms are preserved. Portable files are limited to 16 MB, with layers up to 1024px and 8 million pixels total. Native projects keep their original editable ink; save one first.")
                .setPositiveButton("Export copy") { _,_ ->
                    val snapshot=canvas.snapshot();val meta=metadata()
                    background { val file=File(cacheDir,"portable-${UUID.randomUUID()}.json");try { file.writeText(com.scenio.mth.editor.PortableProject.encode(snapshot,meta));ui { export(file,"application/json","StudyForge.sfgx.json") } } catch(e:Exception) { file.delete();throw e } }
                }.setNegativeButton("Cancel",null).show()
        })
        root.addView(button("Import portable layers · Android / iOS") {
            AlertDialog.Builder(this).setTitle("Open portable layered project?").setMessage("Save your current work first. Import opens a separate local project and replaces the current canvas. Portable files contain raster layers, not editable ink or text nodes.")
                .setPositiveButton("Choose file") { _,_ -> startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply { type="application/json";addCategory(Intent.CATEGORY_OPENABLE) },16) }.setNegativeButton("Cancel",null).show()
        })
        root.addView(button("Import project backup") { startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply { type="application/zip";addCategory(Intent.CATEGORY_OPENABLE) },12) })
        root.addView(text("Optional local computer engine • USB connection • no cloud"))
        token=EditText(this).apply { hint="Engine token (kept in memory only)";inputType=129;setTextColor(Color.WHITE) };root.addView(token)
        root.addView(text("Computer image guidance · imported local model required"))
        controlMode=choices(listOf("No extra guidance","ControlNet Canny edges from photo","ControlNet prepared depth map","ControlNet prepared OpenPose map","IP-Adapter reference photo","ControlNet estimate depth from photo","ControlNet detect body pose from photo"));root.addView(controlMode)
        root.addView(text("Image guidance strength · 0 to 100 percent"));controlStrength=SeekBar(this).apply { max=100;progress=70;contentDescription="Computer image guidance strength" };root.addView(controlStrength)
        root.addView(button("Extract photo text · local computer") {
            AlertDialog.Builder(this).setTitle("Send canvas photo to your computer for OCR?").setMessage("Text recognition uses free Tesseract on your own computer. Your image is transient and is not saved by OCR. Review every label before study use. Choose an installed language.").setItems(arrayOf("English · eng","Urdu · urd","Arabic · ara")) { _,index -> extractStudyText(listOf("eng","urd","ara")[index]) }.setNegativeButton("Cancel",null).show()
        })
        root.addView(button("Generate with local model") { submit("image") })
        root.addView(button("Generate 30-second AI motion video (local computer)") { submit("motion") })
        root.addView(button("Import phone person-removal ONNX · 6.16 MB") {
            startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply { type="*/*";addCategory(Intent.CATEGORY_OPENABLE) },18)
        })
        root.addView(button("Replace video background on this phone · offline") {
            if(canvas.image==null) say("Prepare the new background on the canvas first")
            else startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply { type="video/*";addCategory(Intent.CATEGORY_OPENABLE) },19)
        })
        root.addView(button("Recover / export last completed phone video") {
            background {
                val stored=com.scenio.mth.video.PhoneRenderRecords.shared(this).latest()
                if(stored==null) ui { say("No completed saved phone video. Check the latest-attempt report for an interrupted or failed run.") }
                else { val copy=File(cacheDir,"phone-export-${UUID.randomUUID()}.mp4");stored.copyTo(copy,overwrite=true);ui { export(copy,"video/mp4","studyfrog-phone-remix.mp4") } }
            }
        })
        root.addView(button("Export latest phone-render attempt report") {
            background {
                val records=com.scenio.mth.video.PhoneRenderRecords.shared(this);records.recover()
                val report=records.reportFile
                if(!report.isFile) ui { say("Render a phone video first to record timing and memory snapshots") }
                else { val copy=File(cacheDir,"phone-report-${UUID.randomUUID()}.json");report.copyTo(copy,overwrite=true);ui { export(copy,"application/json","studyfrog-phone-render-report.json") } }
            }
        })
        root.addView(button("Clear saved phone video and render reports") {
            AlertDialog.Builder(this).setTitle("Clear phone-video history?").setMessage("Deletes the retained phone result and diagnostic reports in this app. Your original video, model and already exported copies remain. Only the latest completed phone result is retained after a successful replacement.")
                .setPositiveButton("Clear history") { _,_ -> background { com.scenio.mth.video.PhoneRenderRecords.shared(this).clear();ui { say("Saved phone video and reports cleared") } } }.setNegativeButton("Cancel",null).show()
        })
        root.addView(button("Cancel phone remix / video upload") { remixTransferCancel?.set(true);say("Cancellation requested") })
        root.addView(button("Replace uploaded video background · keep faces and sound") {
            if(canvas.image==null) say("Import or generate the new background on the canvas first")
            else startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply { type="video/*";addCategory(Intent.CATEGORY_OPENABLE) },17)
        })
        root.addView(button("Cancel video upload") { remixTransferCancel?.set(true);say("Video upload cancellation requested") })
        root.addView(button("30-second 1080p reveal video") { submit("video") })
        root.addView(button("Refine to 4K / 8K on local computer") { AlertDialog.Builder(this).setTitle("Tiled model refinement · may take a long time").setItems(arrayOf("4K · 3840×2160","8K · 7680×4320")) { _,choice -> if(choice==0) submit("refine",3840,2160) else submit("refine",7680,4320) }.show() })
        root.addView(button("Export last unmodified generation at full resolution") {
            val name=prefs.getString("original-result",null);val source=name?.let { File(filesDir,"generated/$it") }
            if(source?.isFile!=true) say("Download or generate a result first") else background { val copy=File(cacheDir,"original-${UUID.randomUUID()}.png");source.copyTo(copy,overwrite=true);ui { export(copy,"image/png","studyforge-original.png") } }
        })
        root.addView(button("Check current engine job / download result") { poll() })
        root.addView(button("Manage engine jobs") { engineHistory() })
        root.addView(button("Check engine connection") { val auth=token.text.toString();background {
            val health=JSONObject(String(api("/health",auth)))
            ui { say(if(health.optBoolean("model_configured")) "Connected • local model folder configured" else "Connected • no local AI model configured") }
        } })
        root.addView(text("On-device image generation uses an imported SD 1.x GGUF. Still-reveal video runs on this phone; AI motion video uses the optional local computer engine."))
        status=text("Ready • all projects stay local").apply { accessibilityLiveRegion=View.ACCESSIBILITY_LIVE_REGION_POLITE };root.addView(status)
        prompt.addTextChangedListener { markEdited() };negative.addTextChangedListener { markEdited() };seed.addTextChangedListener { markEdited() }
        lifecycleScope.launch { FeatureRuntime.graph(this@MainActivity).settings.data.collect { settings ->
            darkPalette=when(settings.theme) { ThemeMode.DARK -> true;ThemeMode.LIGHT -> false;ThemeMode.SYSTEM -> resources.configuration.uiMode and 0x30 == 0x20 }
            val bg=if(darkPalette) 0xff0f172a.toInt() else 0xfff7f8fc.toInt()
            val fg=if(darkPalette) Color.WHITE else 0xff102033.toInt()
            val accent=if(settings.dynamicColor && android.os.Build.VERSION.SDK_INT>=31) getColor(android.R.color.system_accent1_200) else 0xff5eead4.toInt()
            root.setBackgroundColor(bg)
            fun recolor(view:View) {
                if(view is Switch) { view.setTextColor(fg);view.thumbTintList=ColorStateList.valueOf(accent) }
                else if(view is Button) { view.setTextColor(0xff102033.toInt());view.backgroundTintList=ColorStateList.valueOf(accent) }
                else if(view is TextView) { view.setTextColor(fg);if(view.parent is Spinner) view.setBackgroundColor(bg);if(view is EditText) { view.setHintTextColor(if(darkPalette) Color.LTGRAY else Color.DKGRAY);view.backgroundTintList=ColorStateList.valueOf(accent) } }
                if(view is AndroidViewGroup) for(i in 0 until view.childCount) recolor(view.getChildAt(i))
            }
            recolor(root)
        } }
        lifecycleScope.launch {
            WorkManager.getInstance(this@MainActivity).getWorkInfosForUniqueWorkFlow(LocalGenerationWorker.NAME).collect { jobs ->
                val job=jobs.firstOrNull() ?: return@collect
                localActive=!job.state.isFinished
                if(localActive && localDialog==null) localDialog=AlertDialog.Builder(this@MainActivity).setTitle("Generating on this device").setMessage("Loading your model…").setCancelable(false).setNegativeButton("Cancel") { _,_ -> NativeEngine.cancel();WorkManager.getInstance(this@MainActivity).cancelUniqueWork(LocalGenerationWorker.NAME) }.show()
                if(localActive) localDialog?.setMessage("${job.progress.getInt("percent",0)}% · You can leave the app; Android manages this local job.")
                else { localDialog?.dismiss();localDialog=null }
                if(localActive) say("On-device generation: ${job.progress.getInt("percent",0)}% · loading the model can take time")
                else if(job.state==WorkInfo.State.SUCCEEDED) {
                    val path=job.outputData.getString("path")
                    if(path!=null && path!=loadedLocalResult) {
                        while(busy || pendingExport!=null) kotlinx.coroutines.delay(100)
                        background { val image=PhotoDecoder.read(contentResolver,android.net.Uri.fromFile(File(path)));ui { loadedLocalResult=path;prefs.edit().putString("original-result",File(path).name).apply();canvas.image=image;say("Generated on this device · result saved privately") } }
                    }
                } else if(job.state==WorkInfo.State.FAILED) say(job.outputData.getString("error") ?: "Local generation failed")
            }
        }
        if(session.snapshot==null) background {
            val draft=projects.loadDraft()
            if(draft!=null) ui { if(canvas.image==null) { applyProject(draft);say("Recovered editable draft from this device") } }
        }
        if (!prefs.getBoolean("age-ack-18-v1",false)) AlertDialog.Builder(this).setTitle("Educational creative tools").setMessage("Generated visuals may contain scientific errors. The creative workspace is for adults. Family controls can lock access to bundled educational diagrams with a parent PIN; this is not a certified child-safe content filter. Medical anatomy remains available.").setCancelable(false).setNegativeButton("Study-only setup") { _,_ -> startActivity(Intent(this,com.scenio.mth.family.FamilyControlsActivity::class.java));finish() }.setPositiveButton("I am 18 or older") { _,_ -> prefs.edit().putBoolean("age-ack-18-v1",true).apply() }.show()
    }
    internal fun say(s:String) { if(!isFinishing && !isDestroyed) status.text=s }
    internal fun progress(id: String, step: Int, total: Int) {
        lifecycleScope.launch {
            try { FeatureRuntime.graph(this@MainActivity).progress.recordStep(id,step,total) }
            catch(e:CancellationException) { throw e }
            catch(_:Exception) { say("The result is available, but its progress could not be saved") }
        }
    }
    internal fun metadata() = JSONObject().put("prompt",prompt.text.toString()).put("negative",negative.text.toString())
        .put("profile",com.scenio.mth.generation.ProfileCodec.encode(generationProfile)).put("folder",projectFolder).put("seed",seed.text.toString()).put("strength",strength.progress+10).put("mode",mode.selectedItem.toString()).put("level",level.selectedItem.toString()).put("steps",steps.progress+10)
    internal fun ui(block:()->Unit) { runOnUiThread { if(!isFinishing && !isDestroyed && !com.scenio.mth.family.FamilyPolicy.restricted(this)) block() } }
    internal fun markEdited() { dirty=true;editRevision++ }
    override fun onActivityResult(requestCode:Int,resultCode:Int,data:Intent?) {
        super.onActivityResult(requestCode,resultCode,data)
        if(com.scenio.mth.family.FamilyPolicy.restricted(this)) return
        if(resultCode!=RESULT_OK) { if(requestCode==11) { pendingExport?.delete();pendingExport=null };return }
        if(requestCode==14) {
            val id=data?.getStringExtra("study-id") ?: return
            val catalog=com.scenio.mth.science.StudyCatalog(this)
            val apply={
                val extra=data.getStringExtra("study-notes").orEmpty().take(500)
                prompt.setText(catalog.generationPrompt(id)+(if(extra.isBlank()) "" else " Additional instructions: $extra"))
                if(data.getStringExtra("study-action")=="diagram") { canvas.restore(catalog.snapshot(id,data.getBooleanExtra("study-labels",true)));say("Offline study diagram opened; its labels are editable on the Study labels layer") }
                else say("Study path added to the prompt. Choose on-device or computer generation.")
            }
            if(canvas.image!=null) AlertDialog.Builder(this).setTitle("Replace the current study view?").setMessage("Save the current project first if you want to keep its unsaved edits and prompt.").setPositiveButton("Continue") { _,_ -> apply() }.setNegativeButton("Cancel",null).show() else apply()
            return
        }
        val uri=data?.data ?: return
        when(requestCode) {
            18 -> background {
                contentResolver.openInputStream(uri)?.use { input -> com.scenio.mth.video.PersonModel.install(this,input) { checkCreativeAccess();check(!Thread.currentThread().isInterrupted) } } ?: throw IOException("Cannot read ONNX file")
                ui { say("Phone person-removal model verified and installed locally. It is separate from your SD GGUF model.") }
            }
            19 -> phoneVideoDialog(uri)
            17 -> videoRemixDialog(uri)
            16 -> background {
                val document=contentResolver.openInputStream(uri)?.use { com.scenio.mth.editor.PortableProject.decode(it) } ?: throw IOException("Cannot open portable project")
                try {
                    val id=projects.save(document.snapshot,document.metadata)
                    ui { applyProject(com.scenio.mth.editor.LoadedProject(com.scenio.mth.editor.ProjectInfo(id,document.metadata.optString("title"),document.metadata),document.snapshot));say("Portable raster layers imported and saved locally") }
                } catch(e:Exception) { document.snapshot.base?.recycle();document.snapshot.layers.forEach { it.raster?.recycle() };throw e }
            }
            15 -> background { val bitmap=PhotoDecoder.read(contentResolver,uri,1024);ui { runCatching { canvas.addRaster(bitmap) }.onSuccess { say("Photo added as an editable layer") }.onFailure { bitmap.recycle();say(it.message ?: "Cannot add photo layer") } } }
            10 -> background { val bitmap=PhotoDecoder.read(contentResolver,uri);ui { canvas.image=bitmap;say("Photo imported with its original orientation and aspect ratio") } }
            11 -> { val file=pendingExport;pendingExport=null
                if(file==null) { say("Export data is no longer available; export again");return }
                background { try {
                    contentResolver.openOutputStream(uri)?.use { out -> file.inputStream().use { it.copyTo(out) } } ?: throw IOException("Cannot open export destination")
                    ui { say("Export saved") }
                } finally { file.delete() } }
            }
            13 -> confirmModelImport(uri)
            12 -> background { val id=contentResolver.openInputStream(uri)?.use { projects.importArchive(it) } ?: throw IOException("Cannot open backup")
                val loaded=projects.load(id);ui { applyProject(loaded);say("Editable backup imported") }
            }
        }
    }
    internal fun background(block:()->Unit) {
        if(busy || pendingExport!=null) { say("Please finish the current operation");return };busy=true
        worker.execute { try { block() } catch(e:Exception) { ui { say(e.message ?: "Operation failed") } } finally { ui { busy=false } } }
    }
    internal fun checkCreativeAccess() { check(!com.scenio.mth.family.FamilyPolicy.restricted(this)) { "Creative workspace is locked by family controls" } }
    override fun onResume() {
        super.onResume()
        if(com.scenio.mth.family.FamilyPolicy.restricted(this)) { com.scenio.mth.family.FamilyControlsActivity.openHome(this);finish() }
    }
    private fun rememberEditor() {
        if(!::canvas.isInitialized) return
        session.profile=generationProfile;session.folder=projectFolder;session.snapshot=canvas.snapshot();session.prompt=prompt.text.toString();session.negative=negative.text.toString()
        session.mode=mode.selectedItemPosition;session.level=level.selectedItemPosition;session.steps=steps.progress;session.seed=seed.text.toString()
        prefs.edit().putString("prompt",session.prompt).apply()
    }
    override fun onSaveInstanceState(outState:Bundle) {
        rememberEditor();outState.putString("pendingExport",pendingExport?.path);super.onSaveInstanceState(outState)
    }
    override fun onStop() {
        rememberEditor()
        if(::canvas.isInitialized && dirty && canvas.image!=null) { projects.autosave(canvas.snapshot(),metadata());dirty=false }
        super.onStop()
    }
    override fun onDestroy() { remixTransferCancel?.set(true);modelImportCancel?.set(true);modelImportDialog?.dismiss();localDialog?.dismiss();worker.shutdownNow();super.onDestroy() }
}
