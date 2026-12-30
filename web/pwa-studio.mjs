import {privateOrigin,imageFromBlob,resizeImage,enginePNG,recordCamera,recordingMime} from './pwa-media.mjs';
const $=id=>document.getElementById(id);
const modes=['create','transform','animate','enhance'];let mode='create',source=null,sourceUrl='',lastPicture=null,lastBlob=null,lastUrl='',filename='',connection=null,ready=null,controller=null,connecting=false;
const status=message=>{$('pwaJobStatus').textContent=message;};
const connectionStatus=message=>{$('pwaConnectionStatus').textContent=message;};
const videoMode=()=> $('pwaVideoEngine').value;
const enhanceMode=()=> $('pwaEnhanceEngine').value;
function sync(){
  $('pwaInputRow').hidden=mode==='create';$('pwaPromptRow').hidden=mode==='enhance'||(mode==='animate'&&videoMode()!=='ai');$('pwaImageOptions').hidden=!['create','transform'].includes(mode);$('pwaStrengthRow').hidden=mode!=='transform';$('pwaVideoOptions').hidden=mode!=='animate';$('pwaEnhanceOptions').hidden=mode!=='enhance';
  $('pwaCameraOptions').hidden=videoMode()==='ai';if(videoMode()==='ai')$('pwaVideoAspect').value='16:9';$('pwaSeconds').max=videoMode()==='camera'?30:15;if(Number($('pwaSeconds').value)>Number($('pwaSeconds').max))$('pwaSeconds').value=$('pwaSeconds').max;
  $('pwaVideoNote').textContent=videoMode()==='ai'?'AI subject motion requires the connected CUDA LTX engine; 30-second landscape MP4.':videoMode()==='device'?'Records silent camera movement on this device. MP4 or WebM according to browser support. Keep the PWA open.':'Creates silent H.264 MP4 on the connected computer.';
  const engine=mode==='create'||mode==='transform'?'image':mode==='enhance'?(enhanceMode()==='device'?'device':'upscale'):videoMode()==='device'?'device':videoMode()==='camera'?'camera':'ltx';
  const offline=engine==='device'; const supports=mode!=='animate'||videoMode()!=='device'||(recordingMime()&&typeof HTMLCanvasElement.prototype.captureStream==='function');
  for(const control of $('pwaJobForm').querySelectorAll('input,select,textarea'))control.disabled=Boolean(controller)||Boolean(control.closest('[hidden]'))||(control.id==='pwaVideoAspect'&&videoMode()==='ai');
  $('pwaGenerate').disabled=Boolean(controller)||(!offline&&!ready?.[engine])||!supports;
  $('pwaCancel').disabled=!controller;
  $('pwaConnect').disabled=connecting||Boolean(controller);$('pwaDisconnect').disabled=!connection||Boolean(controller)||connecting;
  $('pwaUseResult').disabled=!lastPicture||Boolean(controller);
  for(const button of document.querySelectorAll('[data-pwa-mode]')){button.setAttribute('aria-pressed',String(button.dataset.pwaMode===mode));button.disabled=Boolean(controller);}
  if(!controller){ if(!supports)status('Browser video recording is unavailable. Select computer FFmpeg.');else if(!offline&&!ready?.[engine])status('Connect a computer with the required engine using Private AI engines.');else status(''); }
}
async function gateway(path,body,signal,config=connection){
  if(!config)throw Error('Connect your private engine first.');
  const response=await fetch(config.origin+'/studio/'+path,{method:'POST',mode:'cors',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json',Authorization:'Bearer '+config.code},body:JSON.stringify(body),signal});
  if(!response.ok){let message='Private engine request failed ('+response.status+').';try{message=(await response.json()).error||message;}catch{}throw Error(message);}
  return response;
}
$('pwaConnect').addEventListener('click',async()=>{
  if(connecting||controller)return;connecting=true;connection=null;ready=null;$('pwaEngineState').textContent='Connecting…';sync();
  try {
    const origin=privateOrigin($('pwaHost').value),code=$('pwaCode').value.trim();if(!/^[A-Za-z0-9_-]{43,128}$/.test(code))throw Error('Enter the pairing code generated on your computer.');
    const config={origin,code},response=await gateway('status',{}, AbortSignal.timeout(10000),config),state=await response.json();
    if(!state||typeof state.camera!=='boolean'||typeof state.upscale!=='boolean'||typeof state.ltx!=='boolean'||![null,'sd15','flux'].includes(state.image))throw Error('The private gateway did not return engine status.');
    connection=config;ready=state;$('pwaCode').value='';$('pwaEngineState').textContent='Connected';
    connectionStatus(`Image: ${state.image||'not ready'} · AI enhancement: ${state.upscale?'ready':'not ready'} · FFmpeg: ${state.camera?'ready':'not ready'} · AI video: ${state.ltx?'ready':'not ready'}. Pairing is in memory only.`);
  }catch(error){$('pwaEngineState').textContent='Not connected';connectionStatus(error.name==='TypeError'?'Could not reach the private gateway. Confirm Tailscale is connected, HTTPS hostname, Serve port 8767 and the computer launcher.':error.message);}
  finally{connecting=false;sync();}
});
$('pwaDisconnect').addEventListener('click',()=>{connection=null;ready=null;$('pwaCode').value='';$('pwaEngineState').textContent='Not connected';connectionStatus('Disconnected. Pairing code removed from app memory.');sync();});
async function loadSource(blob){
  const image=await imageFromBlob(blob);if(sourceUrl)URL.revokeObjectURL(sourceUrl);source=image;sourceUrl=URL.createObjectURL(blob);$('pwaSourcePreview').src=sourceUrl;$('pwaSourcePreview').hidden=false;
}
$('pwaInput').addEventListener('change',async()=>{if(controller)return;const file=$('pwaInput').files?.[0];if(!file)return;try{await loadSource(file);status('Picture ready.');}catch(error){status(error.message);}});
$('pwaUseResult').addEventListener('click',async()=>{if(!lastPicture)return;try{await loadSource(lastPicture);status('Previous result is the new source.');}catch(error){status(error.message);}});
for(const button of document.querySelectorAll('[data-pwa-mode]'))button.addEventListener('click',()=>{if(!controller&&modes.includes(button.dataset.pwaMode)){mode=button.dataset.pwaMode;sync();}});
$('pwaVideoEngine').addEventListener('change',sync);$('pwaEnhanceEngine').addEventListener('change',sync);
function showResult(blob,label){
  if(lastUrl)URL.revokeObjectURL(lastUrl);lastBlob=blob;lastUrl=URL.createObjectURL(blob);const picture=blob.type==='image/png';
  $('pwaResultImage').hidden=!picture;$('pwaResultVideo').hidden=picture;$('pwaResultEmpty').hidden=true;
  if(picture){lastPicture=blob;$('pwaResultVideo').removeAttribute('src');$('pwaResultImage').src=lastUrl;}
  else{$('pwaResultImage').removeAttribute('src');$('pwaResultVideo').src=lastUrl;}
  filename=`studyfrog-${mode}.${picture?'png':blob.type.includes('webm')?'webm':'mp4'}`;$('pwaDownload').href=lastUrl;$('pwaDownload').download=filename;$('pwaDownload').hidden=false;
  let share=false;try{share=Boolean(navigator.canShare?.({files:[new File([blob],filename,{type:blob.type})]}));}catch{}
  $('pwaShare').hidden=!share;$('pwaResultInfo').textContent=label;
}
$('pwaShare').addEventListener('click',async()=>{if(!lastBlob)return;try{await navigator.share({files:[new File([lastBlob],filename,{type:lastBlob.type})]});}catch(error){if(error.name!=='AbortError')status('Share was unavailable. Use Download instead.');}});
$('pwaCancel').addEventListener('click',()=>controller?.abort());
$('pwaJobForm').addEventListener('submit',async event=>{
  event.preventDefault();if(controller||$('pwaGenerate').disabled)return;
  if(mode!=='create'&&!source){status('Choose a source picture.');return;}
  const prompt=$('pwaPrompt').value.trim(),useVideo=mode==='animate',useEnhance=mode==='enhance';
  if((mode==='create'||mode==='transform')&&!prompt){status('Describe the picture you want.');return;}
  controller=new AbortController();const signal=controller.signal;sync();status('Processing…');
  let success=false;
  try{
    if(useEnhance&&enhanceMode()==='device'){
      const scale=Number($('pwaScale').value);const result=await resizeImage(source,scale);if(signal.aborted)throw new DOMException('Stopped','AbortError');showResult(result,`${source.naturalWidth*scale} × ${source.naturalHeight*scale} PNG · on-device resizing, not AI`);
    }else if(useVideo&&videoMode()==='device'){
      const seconds=Number($('pwaSeconds').value);const result=await recordCamera($('pwaRecordCanvas'),source,{aspect:$('pwaVideoAspect').value,effect:$('pwaEffect').value,seconds,signal,onProgress:p=>status(`Recording ${p}% — keep the PWA visible.`)});showResult(result,`${seconds}s camera animation · ${result.type.includes('webm')?'WebM':'MP4'} · not AI`);
    }else{
      const job={mode};
      if(mode!=='create')job.image=await enginePNG(source);
      if(mode==='create'||mode==='transform'){job.prompt=prompt;job.aspect=$('pwaAspect').value;job.steps=Number($('pwaSteps').value);if($('pwaSeed').value!=='')job.seed=Number($('pwaSeed').value);if(mode==='transform')job.strength=Number($('pwaStrength').value);}
      if(useEnhance){job.engine='ai';job.scale=Number($('pwaScale').value);}
      if(useVideo){job.engine=videoMode();job.aspectRatio=$('pwaVideoAspect').value;if(job.engine==='ai'){job.prompt=prompt;job.durationSeconds=30;}else{job.effect=$('pwaEffect').value;job.durationSeconds=Number($('pwaSeconds').value);}}
      status('Processing privately on your computer. Keep this PWA open. AI jobs may take minutes.');
      const response=await gateway('jobs',job,signal);const blob=await response.blob();if(signal.aborted)throw new DOMException('Stopped','AbortError');
      if(!blob.size||blob.type!==(useVideo?'video/mp4':'image/png'))throw Error('The local engine did not return the expected media.');
      showResult(blob,useVideo?(videoMode()==='ai'?'AI subject motion · LTX MP4':'Camera motion · FFmpeg MP4'):(useEnhance?'Real-ESRGAN AI enhancement · PNG':'Stable Diffusion · PNG'));
    }
    success=true;
  }catch(error){status(error.name==='AbortError'?'Stopped waiting. A job already sent to the computer may still finish.':error.message);}
  finally{const message=$('pwaJobStatus').textContent;controller=null;sync();status(success?'Result ready.':message);}
});
sync();
