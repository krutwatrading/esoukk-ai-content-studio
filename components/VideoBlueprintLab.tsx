"use client";
import {useEffect,useMemo,useState} from "react";
import {Film,Link2,Upload,Video,WandSparkles} from "lucide-react";
import type {ProductData,VideoBlueprint} from "@/lib/types";
import {productBrandLabel} from "@/lib/product-brand";

type Props={product:ProductData|null;onUseBlueprint:(script:string,instructions:string,photo?:string)=>void};
type AnalysisResponse={blueprint?:VideoBlueprint;mode?:"ai"|"built-in";warning?:string;error?:string};
function tiktokId(url:string){return url.match(/tiktok\.com\/.+\/video\/(\d+)/i)?.[1]||""}
function safeDuration(video:HTMLVideoElement){return Number.isFinite(video.duration)?Math.round(video.duration):25}
function workableScript(blueprint:VideoBlueprint){
  const scenes=blueprint.scenes.map((scene,index)=>[`SCENE ${index+1} · ${scene.time} · ${scene.purpose}`,`Visual: ${scene.visual}`,`Dialogue: ${scene.dialogue}`,`Text overlay: ${scene.overlay}`,`Product direction: ${scene.productDirection}`].join("\n")).join("\n\n");
  return [`UGC VIDEO CREATIVE · ${blueprint.title}`,`HOOK STRATEGY: ${blueprint.hookStrategy}`,`OPENING HOOK: ${blueprint.originalHook}`,scenes,`SOUNDTRACK: ${blueprint.soundtrackDirection}`,`PRODUCTION NOTES:\n${blueprint.productionNotes.map(note=>`- ${note}`).join("\n")}`,`COMPLETE SPOKEN SCRIPT:\n${blueprint.finalScript}`].join("\n\n");
}

async function sampleFrames(file:File,setProgress:(value:string)=>void){
  const objectUrl=URL.createObjectURL(file),video=document.createElement("video");video.src=objectUrl;video.muted=true;video.playsInline=true;video.preload="metadata";
  await new Promise<void>((resolve,reject)=>{video.onloadedmetadata=()=>resolve();video.onerror=()=>reject(new Error("This video could not be read. Upload an MP4, WebM or MOV file supported by your browser."))});
  const total=safeDuration(video),count=Math.min(8,Math.max(4,Math.ceil(total/6))),frames:string[]=[];
  const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");if(!ctx)throw new Error("Video frame extraction is unavailable in this browser.");
  const scale=Math.min(1,540/Math.max(video.videoWidth,video.videoHeight));canvas.width=Math.max(1,Math.round(video.videoWidth*scale));canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
  for(let index=0;index<count;index++){
    setProgress(`Sampling scene ${index+1} of ${count}…`);video.currentTime=Math.min(Math.max(.1,total*((index+.5)/count)),Math.max(.1,total-.1));
    await new Promise<void>((resolve,reject)=>{video.onseeked=()=>resolve();video.onerror=()=>reject(new Error("A video frame could not be read."))});
    ctx.drawImage(video,0,0,canvas.width,canvas.height);frames.push(canvas.toDataURL("image/jpeg",.7));
  }
  URL.revokeObjectURL(objectUrl);return{frames,durationSeconds:total};
}

export default function VideoBlueprintLab({product,onUseBlueprint}:Props){
  const [photo,setPhoto]=useState<{url:string;data:string;name:string}>();
  const [photoError,setPhotoError]=useState("");
  const [readingPhoto,setReadingPhoto]=useState(false);
  const productPhoto=photo?.url===product?.url?photo?.data:undefined;
  async function attachPhoto(file:File){
    if(!product)return;
    setPhotoError("");
    if(file.size>5*1024*1024){setPhotoError("This photo is over 5 MB. Choose a smaller photo.");return}
    if(!["image/jpeg","image/png","image/webp"].includes(file.type)){setPhotoError("Choose a JPG, PNG or WebP photo.");return}
    setReadingPhoto(true);
    try{
      let data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(file)});
      const image=new Image();image.src=data;await image.decode();
      if(data.length>1400000){
        const canvas=document.createElement("canvas");
        const scale=Math.min(1,1400/Math.max(image.naturalWidth,image.naturalHeight));
        canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
        canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
        const ctx=canvas.getContext("2d");
        if(!ctx)throw new Error("Resize unavailable");
        ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
        data=canvas.toDataURL("image/jpeg",.85);
        if(data.length>1400000)data=canvas.toDataURL("image/jpeg",.65);
        if(data.length>1400000)throw new Error("Photo still too large");
      }
      setPhoto({url:product.url,data,name:file.name});
    }catch{setPhotoError("This photo could not be opened.")}
    finally{setReadingPhoto(false)}
  }
  const[sourceUrl,setSourceUrl]=useState(""),[file,setFile]=useState<File|null>(null),[preview,setPreview]=useState(""),[transcript,setTranscript]=useState(""),[sceneNotes,setSceneNotes]=useState(""),[creativeInstructions,setCreativeInstructions]=useState(""),[rights,setRights]=useState(false),[loading,setLoading]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState(""),[blueprint,setBlueprint]=useState<VideoBlueprint|null>(null),[mode,setMode]=useState("");
  const postId=useMemo(()=>tiktokId(sourceUrl),[sourceUrl]);
  useEffect(()=>{if(!file){setPreview("");return}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url)},[file]);
  async function analyse(){
    if(!product){setError("Select a KAVIA or eSoukk product first.");return}if(!rights){setError("Confirm that you have permission to use the source as a reference.");return}if(!file&&!transcript.trim()&&!sceneNotes.trim()){setError("A public link can be previewed, but analysis needs an uploaded video, transcript or scene notes.");return}
    setLoading(true);setError("");setMessage(file?"Preparing safe scene samples…":"Creating an original product blueprint…");setBlueprint(null);
    try{let frames:string[]=[],durationSeconds=25;if(file){const sampled=await sampleFrames(file,setMessage);frames=sampled.frames;durationSeconds=sampled.durationSeconds}
      const response=await fetch("/api/video-blueprint/analyze",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sourceUrl,transcript,sceneNotes,creativeInstructions,frames,durationSeconds,product,productPhoto})}),data=await response.json() as AnalysisResponse;
      if(!response.ok||!data.blueprint)throw new Error(data.error||"Blueprint analysis failed.");setBlueprint(data.blueprint);setMode(data.mode||"");setMessage(data.warning||`${data.mode==="ai"?"Visual analysis":"Original planning"} complete. Review every scene before generation.`)
    }catch(reason){setError(reason instanceof Error?reason.message:"Blueprint analysis failed.");setMessage("")}finally{setLoading(false)}
  }
  return <section className="panel video-blueprint-lab" id="video-blueprint-lab">
    <div className="blueprint-heading"><div><div className="eyebrow">VIDEO BLUEPRINT LAB</div><h2><Film size={25}/> Rebuild the marketing structure for your product</h2><p>Paste a public reference link, then upload the video or provide its transcript. AI maps the hook, pacing and scene purpose into a new, original video for your selected product.</p></div><span><WandSparkles size={15}/> Original remake workflow</span></div>
    <div className="blueprint-guardrail"><strong>What “same” means here</strong><p>The lab can follow timing, shot purpose and persuasion structure. It will not copy exact dialogue, music, creator identity, branding, watermark or distinctive creative expression.</p></div>
    <div className="blueprint-grid"><div className="blueprint-inputs">
      <label>PUBLIC REFERENCE VIDEO LINK<div className="input-with-icon"><Link2 size={16}/><input value={sourceUrl} onChange={event=>setSourceUrl(event.target.value)} placeholder="https://www.tiktok.com/@creator/video/…"/></div><small>The link creates a preview and records attribution. TikTok does not provide the raw public video to this app.</small></label>
      {postId&&<iframe className="tiktok-reference" src={`https://www.tiktok.com/player/v1/${postId}?controls=1&description=1`} title="TikTok reference video" allow="fullscreen; autoplay; encrypted-media"/>}
      <label className="video-upload"><Upload size={18}/><span><strong>{file?file.name:"Upload source video for scene analysis"}</strong><small>MP4, WebM or browser-readable MOV. The browser sends only up to eight compressed scene frames.</small></span><input type="file" accept="video/mp4,video/webm,video/quicktime" onChange={event=>setFile(event.target.files?.[0]||null)}/></label>
      {preview&&<video className="source-video-preview" src={preview} controls playsInline/>}
      <label>TRANSCRIPT OR DIALOGUE — RECOMMENDED<textarea value={transcript} onChange={event=>setTranscript(event.target.value)} placeholder="Paste the spoken dialogue here. It will be analysed for timing and intent, then fully rewritten for your product."/></label>
      <label>OPTIONAL SCENE NOTES<textarea value={sceneNotes} onChange={event=>setSceneNotes(event.target.value)} placeholder="Example: 0–3s close-up hook; 3–8s creator speaks to camera; 8–14s product demo…"/></label>
      <label>AI VIDEO INSTRUCTIONS — OPTIONAL<textarea value={creativeInstructions} maxLength={2000} onChange={event=>setCreativeInstructions(event.target.value)} placeholder="Example: Use a female UAE creator, warm indoor lighting, conversational delivery, no price on screen, finish with the product in hand."/><small>These directions are considered during blueprint creation and are transferred into Video Studio for final generation.</small></label>
      <label>REPLACEMENT PRODUCT PHOTO<input type="file" accept="image/jpeg,image/png,image/webp" disabled={!product||loading||readingPhoto} onChange={event=>{const file=event.target.files?.[0];event.target.value="";if(file)void attachPhoto(file)}}/><small>Upload the real variant to use in the new video. Its background is not part of the brief.</small></label>
      {productPhoto&&<div><img src={productPhoto} width={140} alt="Replacement product reference"/><button type="button" disabled={loading||readingPhoto} onClick={()=>{setPhoto(undefined);setPhotoError("")}}>Remove product photo</button></div>}
      <small>JPG, PNG or WebP · up to 5 MB.</small>
      {readingPhoto?<small role="status">Preparing photo…</small>:productPhoto&&<small role="status">1 file attached — {photo?.name}</small>}
      {photoError&&<small role="alert">{photoError} <button type="button" onClick={()=>setPhotoError("")}>Dismiss</button></small>}
      <label className="rights-confirm"><input type="checkbox" checked={rights} onChange={event=>setRights(event.target.checked)}/><span>I own this video or have permission to use it as a creative reference. I understand the remake will be original.</span></label>
      <button type="button" className="analyse-blueprint" onClick={analyse} disabled={loading||!product}><Video size={17}/>{loading?message||"Analysing…":"Analyse and create blueprint"}</button>
      {!product&&<div className="status">Select a product from the KAVIA or eSoukk catalogue above first.</div>}{message&&!loading&&<div className="status success">{message}</div>}{error&&<div className="status error">{error}</div>}
    </div><aside className="blueprint-product">{product?<><span>SELECTED PRODUCT · {productBrandLabel(product)}</span>{product.images[0]&&<img src={product.images[0]} alt={product.title}/>}<h3>{product.title}</h3><p>The Shopify listing remains authoritative. AI must preserve the product and brand exactly.</p></>:<div className="empty">No product selected</div>}</aside></div>
    {blueprint&&<div className="blueprint-result"><header><div><span>{mode==="ai"?"AI VISUAL ANALYSIS":"BUILT-IN ORIGINAL PLAN"}</span><h3>{blueprint.title}</h3><p>{blueprint.sourceSummary}</p></div><button type="button" disabled={readingPhoto||!!photoError} onClick={()=>onUseBlueprint(workableScript(blueprint),creativeInstructions,productPhoto)}><WandSparkles size={16}/>Use in Video Studio</button></header><div className="blueprint-hook"><strong>ORIGINAL HOOK</strong><p>{blueprint.originalHook}</p><small>{blueprint.hookStrategy}</small></div><div className="blueprint-scenes">{blueprint.scenes.map((scene,index)=><article key={`${scene.time}-${index}`}><b>{scene.time}</b><div><span>{scene.purpose}</span><h4>{scene.visual}</h4><p><strong>Dialogue:</strong> {scene.dialogue}</p><p><strong>On-screen:</strong> {scene.overlay}</p><small>{scene.productDirection}</small></div></article>)}</div><div className="blueprint-script"><strong>FINAL ORIGINAL SCRIPT</strong><p>{blueprint.finalScript}</p></div></div>}
  </section>
}
