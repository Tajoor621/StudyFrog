package com.scenio.mth

import android.app.AlertDialog
import android.content.Intent
import android.graphics.Bitmap
import android.widget.*
import java.io.File
import java.util.UUID

internal fun MainActivity.saveProject() {
    if(canvas.image==null) { say("Import or generate an image first");return }
    val snapshot=canvas.snapshot();val meta=metadata();val savedRevision=editRevision
    background { val id=projects.save(snapshot,meta);ui { progress("project:$id",1,1);if(editRevision==savedRevision) dirty=false;say("Saved editable image, ink layer and prompt") } }
}
internal fun MainActivity.applyProject(loaded:com.scenio.mth.editor.LoadedProject) {
    canvas.restore(loaded.snapshot);val meta=loaded.info.meta;projectFolder=loaded.info.folder;generationProfile=runCatching { com.scenio.mth.generation.ProfileCodec.decode(meta.optJSONObject("profile")) }.getOrDefault(com.scenio.mth.generation.GenerationProfile())
    prompt.setText(meta.optString("prompt"));negative.setText(meta.optString("negative"))
    (0 until mode.adapter.count).firstOrNull { mode.adapter.getItem(it).toString()==meta.optString("mode") }?.let { mode.setSelection(it) }
    (0 until level.adapter.count).firstOrNull { level.adapter.getItem(it).toString()==meta.optString("level") }?.let { level.setSelection(it) }
    steps.progress=(meta.optInt("steps",20)-10).coerceIn(0,30);seed.setText(meta.optString("seed"));strength.progress=(meta.optInt("strength",65)-10).coerceIn(0,90);dirty=false
}
internal fun MainActivity.library() { background {
    val items=projects.list();ui {
        if(items.isEmpty()) { say("No saved projects yet");return@ui }
        val form=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL }
        val search=EditText(this).apply { hint="Search project titles or prompts";setSingleLine() };form.addView(search)
        val folderNames=items.map { it.folder }.filter { it.isNotBlank() }.distinct().sorted()
        val folder=choices(listOf("All folders","Unfiled")+folderNames);form.addView(folder)
        AlertDialog.Builder(this).setTitle("Local projects").setView(form).setPositiveButton("Search") { _,_ ->
            val query=search.text.toString();val found=items.filter { item ->
                (folder.selectedItemPosition==0 || item.folder==if(folder.selectedItemPosition==1) "" else folderNames[folder.selectedItemPosition-2]) && (item.title.contains(query,true) || item.meta.optString("prompt").contains(query,true))
            }
            if(found.isEmpty()) say("No matching projects") else AlertDialog.Builder(this).setTitle("Projects").setItems(found.map { it.title }.toTypedArray()) { _,index ->
                val item=found[index]
                AlertDialog.Builder(this).setTitle(item.title).setItems(arrayOf("Open","Rename","Export editable backup","Delete","Move to folder")) { _,action ->
                    when(action) {
                        0 -> background { val loaded=projects.load(item.id);ui { applyProject(loaded);say("Editable project loaded") } }
                        1 -> { val title=EditText(this).apply { setText(item.title) };AlertDialog.Builder(this).setTitle("Rename project").setView(title).setPositiveButton("Save") { _,_ ->
                            val name=title.text.toString();background { projects.rename(item.id,name);ui { say("Project renamed") } }
                        }.setNegativeButton("Cancel",null).show() }
                        2 -> background { val file=File(cacheDir,"project-${item.id}.zip");projects.archive(item.id,file);ui { export(file,"application/zip","studyforge-project.zip") } }
                        4 -> folderDialog(item.folder) { value -> background { projects.setFolder(item.id,value);ui { say("Project moved to ${value.ifBlank { "Unfiled" }}") } } }
                        3 -> AlertDialog.Builder(this).setTitle("Delete this project?").setMessage("The saved project will be removed from this device.").setPositiveButton("Delete") { _,_ ->
                            background { projects.delete(item.id);ui { say("Project deleted") } }
                        }.setNegativeButton("Cancel",null).show()
                    }
                }.show()
            }.show()
        }.setNegativeButton("Cancel",null).show()
    }
} }
internal fun MainActivity.exportPng() {
    if(canvas.image==null) { say("Import or generate an image first");return }
    val snapshot=canvas.snapshot()
    background {
        val bitmap=ForgeCanvas.render(snapshot);val file=File(cacheDir,"image-${UUID.randomUUID()}.png")
        try { file.outputStream().use { check(bitmap.compress(Bitmap.CompressFormat.PNG,100,it)) } } finally { bitmap.recycle() }
        ui { export(file,"image/png","studyforge.png") }
    }
}
internal fun MainActivity.export(file:File,mime:String,name:String) {
    pendingExport=file
    startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply { type=mime;addCategory(Intent.CATEGORY_OPENABLE);putExtra(Intent.EXTRA_TITLE,name) },11)
}
