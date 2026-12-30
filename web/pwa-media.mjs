export const MAX_PIXELS = 16_000_000;
export const VIDEO_SIZES = {'9:16':[720,1280], '16:9':[1280,720], '1:1':[720,720]};
export function privateOrigin(raw) {
  const url = new URL(raw.trim());
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash || url.pathname !== '/' ||
      !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.[a-z0-9-]+\.ts\.net$/.test(url.hostname)) throw Error('Use the exact private HTTPS Tailscale address, without a path.');
  return url.origin;
}
export function dimensions(width,height,scale) {
  const w=width*scale,h=height*scale;
  if (!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<=0||h<=0||w*h>MAX_PIXELS||w>8192||h>8192) throw Error('Output exceeds the 16 megapixel or 8192-pixel side limit. Use a smaller picture or scale.');
  return [w,h];
}
export function canvasBlob(canvas) {return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Could not encode the picture.')),'image/png'));}
export async function imageFromBlob(blob) {
  if (!blob.type.startsWith('image/')||blob.size>12_000_000) throw Error('Choose a supported picture up to 12 MB.');
  const url=URL.createObjectURL(blob),image=new Image();
  try {
    await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('This picture format could not be decoded. Choose PNG, JPEG or WebP.'));image.src=url;});
    dimensions(image.naturalWidth,image.naturalHeight,1);
    return image;
  } finally {URL.revokeObjectURL(url);}
}
export async function resizeImage(image,scale) {
  const [w,h]=dimensions(image.naturalWidth,image.naturalHeight,scale), canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(image,0,0,w,h);
  try{return await canvasBlob(canvas);} finally{canvas.width=1;canvas.height=1;}
}
export async function enginePNG(image) {
  const factor=Math.min(1,2048/Math.max(image.naturalWidth,image.naturalHeight));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*factor));canvas.height=Math.max(1,Math.round(image.naturalHeight*factor));
  const ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(image,0,0,canvas.width,canvas.height);
  try {
    let png=await canvasBlob(canvas);
    if(png.size>8_000_000){canvas.width=Math.max(1,Math.round(canvas.width*.7));canvas.height=Math.max(1,Math.round(canvas.height*.7));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);png=await canvasBlob(canvas);}
    if(png.size>8_000_000)throw Error('Converted image is too large for AI processing.');
    return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(Error('Picture conversion failed.'));reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(png);});
  }finally{canvas.width=1;canvas.height=1;}
}
export function recordingMime(Recorder=globalThis.MediaRecorder) {
  if (!Recorder) return null;
  return ['video/mp4;codecs=avc1.42001f','video/mp4','video/webm;codecs=vp8','video/webm'].find(type=>Recorder.isTypeSupported(type))??null;
}
export function cameraCrop(sw,sh,w,h,effect,t) {
  let zoom=1.18, x=.5;
  if(effect==='push-in')zoom=1+0.18*t;else if(effect==='pull-back')zoom=1.18-0.18*t;
  else if(effect==='pan-left')x=1-t;else if(effect==='pan-right')x=t;
  const cover=Math.max(w/sw,h/sh),cw=w/(cover*zoom),ch=h/(cover*zoom);
  return [(sw-cw)*x,(sh-ch)*.5,cw,ch];
}
export async function recordCamera(canvas,image,{aspect,effect,seconds,signal,onProgress}) {
  const mime=recordingMime();
  if(!mime||!canvas.captureStream)throw Error('This browser cannot encode canvas video. Choose computer FFmpeg instead.');
  const size=VIDEO_SIZES[aspect]; if(!size||!Number.isInteger(seconds)||seconds<1||seconds>15)throw Error('Choose 1–15 seconds and a valid video shape.');
  if(signal.aborted)throw new DOMException('Stopped','AbortError');
  canvas.hidden=false; [canvas.width,canvas.height]=size;const ctx=canvas.getContext('2d');
  const draw=t=>ctx.drawImage(image,...cameraCrop(image.naturalWidth,image.naturalHeight,...size,effect,t),0,0,...size);
  draw(0);let stream,recorder,raf,timeout,abort,visibility;
  try {
    stream=canvas.captureStream(24); recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:3_000_000});
    const chunks=[];
    const result=await new Promise((resolve,reject)=>{
      const stop=()=>{if(recorder.state!=='inactive')recorder.stop();};
      abort=()=>{reject(new DOMException('Stopped','AbortError'));stop();};
      visibility=()=>{if(document.hidden){reject(Error('Keep the PWA open and the screen awake while recording.'));stop();}};
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      recorder.onerror=()=>reject(Error('Browser video encoder failed. Choose computer FFmpeg instead.'));
      recorder.onstop=()=>{const blob=new Blob(chunks,{type:recorder.mimeType||mime});blob.size?resolve(blob):reject(Error('No video was recorded. Choose computer FFmpeg instead.'));};
      signal.addEventListener('abort',abort,{once:true});document.addEventListener('visibilitychange',visibility);
      recorder.start();const started=performance.now();
      const frame=now=>{const t=Math.min(1,(now-started)/(seconds*1000));draw(t);onProgress?.(Math.round(t*100));if(t<1)raf=requestAnimationFrame(frame);else stop();};
      raf=requestAnimationFrame(frame); timeout=setTimeout(()=>{reject(Error('Browser recording timed out. Keep the PWA visible.'));stop();},(seconds+10)*1000);
    });
    return result;
  }finally{cancelAnimationFrame(raf);clearTimeout(timeout);signal.removeEventListener('abort',abort);document.removeEventListener('visibilitychange',visibility);if(recorder&&recorder.state!=='inactive')recorder.stop();stream?.getTracks().forEach(track=>track.stop());canvas.hidden=true;canvas.width=1;canvas.height=1;}
}
