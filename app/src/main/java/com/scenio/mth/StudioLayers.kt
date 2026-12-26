package com.scenio.mth

import android.app.AlertDialog
import android.widget.*

internal fun MainActivity.layerControls() {
    val layers=canvas.layerList()
    AlertDialog.Builder(this).setTitle("Layers · top entry is the front layer").setItems((layers.reversed().map { "${if(it.id==canvas.activeLayer) "✓ " else ""}${it.name} · ${if(it.visible) "visible" else "hidden"}" }+"Add layer").toTypedArray()) { _,index ->
        if(index==layers.size) { runCatching { canvas.addLayer() }.onFailure { say(it.message ?: "Cannot add layer") };return@setItems }
        val layer=layers.reversed()[index];canvas.selectLayer(layer.id)
        AlertDialog.Builder(this).setTitle(layer.name).setItems(arrayOf("Select for editing","Rename","Show / hide","Opacity","Blend mode","Move forward","Move backward","Delete layer","Move, scale and rotate","Enable / disable mask","Clear mask")) { _,action ->
            when(action) {
                1 -> { val name=EditText(this).apply { setText(layer.name) };AlertDialog.Builder(this).setTitle("Layer name").setView(name).setPositiveButton("Save") { _,_ -> runCatching { canvas.updateLayer(layer.copy(name=name.text.toString())) }.onFailure { say("Use a name of 1–80 characters") } }.setNegativeButton("Cancel",null).show() }
                2 -> canvas.updateLayer(layer.copy(visible=!layer.visible))
                3 -> { val opacity=SeekBar(this).apply { max=100;progress=(layer.opacity*100).toInt();contentDescription="Layer opacity" };AlertDialog.Builder(this).setTitle("Layer opacity").setView(opacity).setPositiveButton("Apply") { _,_ -> canvas.updateLayer(layer.copy(opacity=opacity.progress/100f)) }.show() }
                4 -> AlertDialog.Builder(this).setTitle("Blend mode").setItems(arrayOf("Normal","Multiply","Screen")) { _,choice -> canvas.updateLayer(layer.copy(blend=listOf("normal","multiply","screen")[choice])) }.show()
                5 -> canvas.moveLayer(layer.id,1)
                6 -> canvas.moveLayer(layer.id,-1)
                8 -> transformLayer(layer)
                9 -> canvas.updateLayer(layer.copy(maskEnabled=!layer.maskEnabled))
                10 -> canvas.clearMask()
                7 -> AlertDialog.Builder(this).setTitle("Delete this ink layer?").setPositiveButton("Delete") { _,_ -> runCatching { canvas.deleteLayer(layer.id) }.onFailure { say("Keep at least one editable layer") } }.setNegativeButton("Cancel",null).show()
            }
        }.show()
    }.setNegativeButton("Close",null).show()
}
internal fun MainActivity.profileControls() {
    val value=generationProfile;val form=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(24,8,24,8) }
    val enabled=Switch(this).apply { text="Append visual directions to my prompt";isChecked=value.enabled };form.addView(enabled)
    val styles=com.scenio.mth.generation.GenerationProfile.STYLES
    val style=choices(styles.values.toList()).apply { setSelection(styles.keys.indexOf(value.style)) };form.addView(style)
    form.addView(text("Detail · simple to fine"));val detail=SeekBar(this).apply { max=100;progress=value.detail;contentDescription="Detail direction" };form.addView(detail)
    form.addView(text("Realism · illustrative to photographic"));val realism=SeekBar(this).apply { max=100;progress=value.realism;contentDescription="Realism direction" };form.addView(realism)
    val science=Switch(this).apply { text="Scientific intent · requires human review";isChecked=value.scientific };form.addView(science)
    form.addView(text("These settings add visible instructions to the prompt. They do not verify scientific accuracy or guarantee model adherence."))
    AlertDialog.Builder(this).setTitle("Visual directions").setView(form).setPositiveButton("Apply") { _,_ ->
        generationProfile=com.scenio.mth.generation.GenerationProfile(enabled.isChecked,styles.keys.elementAt(style.selectedItemPosition),detail.progress,realism.progress,science.isChecked)
        prefs.edit().putString("generation-profile",com.scenio.mth.generation.ProfileCodec.encode(generationProfile).toString()).apply();markEdited()
        AlertDialog.Builder(this).setTitle("Prompt sent to image model").setMessage(runCatching { generationProfile.apply(prompt.text.toString()) }.getOrElse { it.message }).setPositiveButton("Close",null).show()
    }.setNegativeButton("Cancel",null).show()
}
internal fun MainActivity.folderDialog(initial:String,apply:(String)->Unit) {
    val field=EditText(this).apply { hint="Folder name · blank means Unfiled";setText(initial);filters=arrayOf(android.text.InputFilter.LengthFilter(80));setSingleLine() }
    AlertDialog.Builder(this).setTitle("Project folder").setView(field).setPositiveButton("Apply") { _,_ ->
        val value=field.text.toString().trim();if(value.any { it.isISOControl() }) say("Use a folder name without control characters") else apply(value)
    }.setNegativeButton("Cancel",null).show()
}
private fun MainActivity.transformLayer(layer:ForgeCanvas.InkLayer) {
    val form=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(24,8,24,8) }
    fun slider(label:String,limit:Int,value:Int)=SeekBar(this).apply { max=limit;progress=value;contentDescription=label;form.addView(text(label));form.addView(this) }
    val x=slider("Horizontal shift: −100 to 100 percent",200,((layer.offsetX+1)*100).toInt())
    val y=slider("Vertical shift: −100 to 100 percent",200,((layer.offsetY+1)*100).toInt())
    val scale=slider("Scale: 10 to 400 percent",390,(layer.scale*100-10).toInt())
    val rotation=slider("Rotation: −180 to 180 degrees",360,(layer.rotation+180).toInt())
    AlertDialog.Builder(this).setTitle("Layer transform").setView(form).setPositiveButton("Apply") { _,_ -> canvas.updateLayer(layer.copy(offsetX=(x.progress-100)/100f,offsetY=(y.progress-100)/100f,scale=(scale.progress+10)/100f,rotation=(rotation.progress-180).toFloat())) }
        .setNeutralButton("Reset") { _,_ -> canvas.updateLayer(layer.copy(offsetX=0f,offsetY=0f,scale=1f,rotation=0f)) }.setNegativeButton("Cancel",null).show()
}
internal fun MainActivity.guideControls() {
    val current=canvas.guides;val form=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(24,8,24,8) }
    form.addView(text("Grid subdivisions"));val grid=choices(listOf("Off","5","10","20")).apply { setSelection(listOf(0,5,10,20).indexOf(current.grid)) };form.addView(grid)
    form.addView(text("Mirror new marks"));val symmetry=choices(listOf("None","Vertical","Horizontal","Both")).apply { setSelection(listOf("none","vertical","horizontal","both").indexOf(current.symmetry)) };form.addView(symmetry)
    val rulers=Switch(this).apply { text="Percentage ruler";isChecked=current.rulers };form.addView(rulers)
    val perspective=Switch(this).apply { text="One-point perspective guide";isChecked=current.perspective };form.addView(perspective)
    form.addView(text("Stroke stabilization · 0 to 95 percent"));val smoothing=SeekBar(this).apply { max=95;progress=(current.stabilization*100).toInt();contentDescription="Stroke stabilization" };form.addView(smoothing)
    AlertDialog.Builder(this).setTitle("Drawing guides").setView(form).setPositiveButton("Apply") { _,_ -> canvas.configureGuides(ForgeCanvas.Guides(listOf(0,5,10,20)[grid.selectedItemPosition],rulers.isChecked,listOf("none","vertical","horizontal","both")[symmetry.selectedItemPosition],perspective.isChecked,smoothing.progress/100f)) }.setNegativeButton("Cancel",null).show()
}
internal fun MainActivity.editLabels() {
    val labels=canvas.textLabels()
    if(labels.isEmpty()) { say("Add a label or open a labeled study diagram first");return }
    AlertDialog.Builder(this).setTitle("Edit labels").setItems(labels.map { it.second.text }.toTypedArray()) { _,which ->
        val (index,stroke)=labels[which];val point=stroke.points.first()
        val form=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setPadding(24,8,24,8) }
        val value=EditText(this).apply { setText(stroke.text);hint="Label text";filters=arrayOf(android.text.InputFilter.LengthFilter(200)) };form.addView(value)
        form.addView(text("Horizontal position"));val x=SeekBar(this).apply { max=100;progress=(point.x*100).toInt();contentDescription="Label horizontal position, percent of image width" };form.addView(x)
        form.addView(text("Vertical position"));val y=SeekBar(this).apply { max=100;progress=(point.y*100).toInt();contentDescription="Label vertical position, percent of image height" };form.addView(y)
        AlertDialog.Builder(this).setTitle("Label and position").setView(form).setPositiveButton("Apply") { _,_ -> runCatching { canvas.updateTextLabel(index,value.text.toString(),x.progress/100f,y.progress/100f) }.onFailure { say("Enter a nonempty label of up to 200 characters") } }.setNegativeButton("Cancel",null).show()
    }.setNegativeButton("Close",null).show()
}
