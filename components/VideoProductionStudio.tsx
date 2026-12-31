"use client";
import { useEffect,useMemo,useRef,useState } from "react";
import {creativeProductName} from "@/lib/creative-product-name";
import { Download,Film,Mic2,Play,RefreshCw,Sparkles } from "lucide-react";
import type { CampaignCopy,ProductData } from "@/lib/types";
type Props={product:ProductData;variant?:ProductData['variants'][number];campaign?:CampaignCopy;background?:string;blueprintScript?:string;blueprintInstructions?:string;blueprintPhoto?:{productUrl:string;data:string};onVideoReady?:(url:string)=>void};
type ScriptOption={name:string;hook:string;script:string};
const wait=(ms:number)=>new Promise(resolve=>window.setTimeout(resolve,ms));
async function jsonResponse(response:Response){const text=await response.text();if(!text)return{error:`The server returned an empty response (HTTP ${response.status}). Please retry.`};try{return JSON.parse(text)}catch{return{error:`The server returned an unreadable response (HTTP ${response.status}). Please retry.`}}}
function lines(value:unknown){if(Array.isArray(value))return value.map(String).filter(Boolean);return String(value||"").split(/\n+|\. /).map(item=>item.trim()).filter(Boolean)}
function fallbacks(product:ProductData,campaign:CampaignCopy|undefined):ScriptOption[]{const detail=lines(campaign?.reelScript).join(". "),cta=campaign?.cta||"Shop now";return[{name:"Product Reveal",hook:campaign?.reelHook||`${creativeProductName(product.title,product.productType)} is now available.`,script:[campaign?.reelHook||`${creativeProductName(product.title,product.productType)} is now available.`,detail,campaign?.subheadline,`${cta} to view it today.`].filter(Boolean).join(" ")},{name:"Problem to Desire",hook:"Looking for another option?",script:`Looking for another option? ${creativeProductName(product.title,product.productType)} is now available. ${campaign?.subheadline} ${cta} to see every verified detail.`},{name:"Lifestyle Story",hook:"One product, a different direction.",script:`One product can change an everyday combination. View ${creativeProductName(product.title,product.productType)}. ${campaign?.subheadline} ${cta} when you are ready.`},{name:"Direct Response",hook:`Stop scrolling—look closer at ${creativeProductName(product.title,product.productType)}.`,script:`Stop scrolling and take a closer look at ${creativeProductName(product.title,product.productType)}. ${detail||campaign?.subheadline} View the current details and available options now. ${cta}.`}]}

export default function VideoProductionStudio({product,variant,campaign,background,blueprintScript,blueprintInstructions,blueprintPhoto,onVideoReady}:Props){
 const initial=useMemo(()=>{const standard=fallbacks(product,campaign);return blueprintScript?.trim()?[{name:"Blueprint Lab",hook:"Original reference-led remake",script:blueprintScript.trim()},...standard]:standard},[product,campaign,blueprintScript]);
 const[options,setOptions]=useState(initial),[selected,setSelected]=useState(0),[script,setScript]=useState(initial[0].script),[loadingScripts,setLoadingScripts]=useState(true);
 const[quality,setQuality]=useState<"480p"|"720p">("480p"),[videoUrl,setVideoUrl]=useState(""),[previewUrl,setPreviewUrl]=useState(""),[jobId,setJobId]=useState(()=>typeof window==="undefined"?"":window.localStorage.getItem(`esoukk-video-job:${product.handle}`)||"");
 const[creativeInstructions,setCreativeInstructions]=useState(blueprintInstructions||""),[message,setMessage]=useState(""),[previewError,setPreviewError]=useState(""),[loadingPreview,setLoadingPreview]=useState(false),[generatingVoice,setGeneratingVoice]=useState(false),[generatingVideo,setGeneratingVideo]=useState(false),[progress,setProgress]=useState(0),[elapsed,setElapsed]=useState(0);
 const videoRef=useRef<HTMLVideoElement>(null);
 const [reference,setReference]=useState<{productUrl:string;data:string}|null>(null);
 const [readingReference,setReadingReference]=useState(false);
 const [referenceError,setReferenceError]=useState("");
 const [extra,setExtra]=useState<{url:string;data:string;name:string}>();
 const [readingExtra,setReadingExtra]=useState(false);
 const [extraError,setExtraError]=useState("");
 const extraPhoto=extra?.url===product.url?extra:undefined;
 async function attachExtra(file:File){
   setExtraError("");
   if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>5*1024*1024){setExtraError("Choose a JPG, PNG or WebP up to 5 MB.");return}
   setReadingExtra(true);
   const url=URL.createObjectURL(file);
   try{
     const image=new Image();image.src=url;await image.decode();
     const scale=Math.min(1,1000/Math.max(image.naturalWidth,image.naturalHeight));
     const canvas=document.createElement("canvas");
     canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
     const ctx=canvas.getContext("2d");
     if(!ctx)throw new Error();
     ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
     const data=canvas.toDataURL("image/jpeg",.82);
     if(data.length>850000)throw new Error();
     setExtra({url:product.url,data,name:file.name});
   }catch{setExtraError("Could not prepare the photo. Try a smaller image.")}
   finally{URL.revokeObjectURL(url);setReadingExtra(false)}
 }
 const variantPhoto=variant?.image||(reference?.productUrl===product.url?reference.data:undefined);
 useEffect(()=>{setReference(blueprintPhoto??null)},[blueprintPhoto]);
 async function uploadReference(file:File){
   setReferenceError("");
   if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>2*1024*1024){
     setReferenceError("Choose a JPG, PNG or WebP photo up to 2 MB.");return;
   }
   setReadingReference(true);
   try{
     const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(file)});
     const img=new Image();img.src=data;await img.decode();
     setReference({productUrl:product.url,data});
   }catch{setReferenceError("Could not open this photo. Choose another image.")}
   finally{setReadingReference(false)}
 }
 useEffect(()=>{if(!campaign||blueprintScript?.trim()){setLoadingScripts(false);return}let active=true;(async()=>{try{const response=await fetch("/api/video-scripts",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({product,campaign})}),data=await jsonResponse(response);if(active&&response.ok&&Array.isArray(data.scripts)&&data.scripts.length){const next=blueprintScript?.trim()?[{name:"Blueprint Lab",hook:"Original reference-led remake",script:blueprintScript.trim()},...data.scripts]:data.scripts;setOptions(next);setSelected(0);setScript(next[0].script)}}finally{if(active)setLoadingScripts(false)}})();return()=>{active=false}},[product,campaign,blueprintScript]);
 useEffect(()=>{setCreativeInstructions(blueprintInstructions||"")},[blueprintInstructions]);
 useEffect(()=>{
   if(!blueprintScript?.trim())return;
   setOptions(initial);
   setSelected(0);
   setScript(initial[0].script);
 },[blueprintScript,initial]);
 useEffect(()=>()=>{if(previewUrl)URL.revokeObjectURL(previewUrl)},[previewUrl]);
 function clearAssets(){stopNarration();if(previewUrl)URL.revokeObjectURL(previewUrl);setVideoUrl("");setPreviewUrl("");setPreviewError("");setJobId("");setProgress(0);setElapsed(0);window.localStorage.removeItem(`esoukk-video-job:${product.handle}`)}
 async function loadPreview(url:string){setLoadingPreview(true);setPreviewError("");setMessage("Loading the finished ad for browser preview…");try{const response=await fetch(url,{cache:"no-store"});if(!response.ok)throw new Error(`Preview file could not be loaded (HTTP ${response.status}).`);const blob=await response.blob();if(!blob.size)throw new Error("The generated video file is empty.");if(previewUrl)URL.revokeObjectURL(previewUrl);const localUrl=URL.createObjectURL(blob);setPreviewUrl(localUrl);setMessage("Preview ready. Play, pause, scrub and review the complete ad before downloading.")}catch(error){setPreviewError(error instanceof Error?error.message:"Preview could not be loaded.");setMessage("")}finally{setLoadingPreview(false)}}
 const narration=useRef<SpeechSynthesisUtterance|null>(null);
 useEffect(()=>()=>{if(narration.current)window.speechSynthesis?.cancel()},[]);
 function stopNarration(){if(narration.current){narration.current=null;window.speechSynthesis.cancel()}setGeneratingVoice(false)}
 function generateVoice(){
   if(!window.speechSynthesis||!window.SpeechSynthesisUtterance){setMessage("Speech preview is unavailable in this browser. Try Chrome or Edge.");return}
   stopNarration();
   const text=script.split(/COMPLETE SPOKEN SCRIPT:\s*/i).at(-1)?.trim()||"";
   if(!text){setMessage("Add spoken lines to preview.");return}
   const utterance=new SpeechSynthesisUtterance(text);
   const localVoice=window.speechSynthesis.getVoices().find(v=>v.localService&&v.lang.startsWith(navigator.language.split("-")[0]));
   if(localVoice)utterance.voice=localVoice;
   let started=0;
   narration.current=utterance;
   utterance.onstart=()=>{if(narration.current===utterance){started=performance.now();setMessage("Playing the script timing preview…")}};
   utterance.onend=()=>{if(narration.current!==utterance)return;narration.current=null;setGeneratingVoice(false);setMessage(started?`Preview finished in about ${Math.round((performance.now()-started)/1000)} seconds. Target: 25 seconds.`:"Preview finished.")};
   utterance.onerror=()=>{if(narration.current!==utterance)return;narration.current=null;setGeneratingVoice(false);setMessage("The browser could not play narration. Check your sound output and installed speech voices, then try again.")};
   setGeneratingVoice(true);setMessage("Starting speech preview…");window.speechSynthesis.speak(utterance);
 }
 async function pollJob(id:string){setGeneratingVideo(true);const started=Date.now();try{for(let attempt=0;attempt<120;attempt++){if(attempt)await wait(10000);const seconds=Math.round((Date.now()-started)/1000);setElapsed(seconds);const statusResponse=await fetch(`/api/video/${encodeURIComponent(id)}`,{cache:"no-store"}),status=await statusResponse.json();if(!statusResponse.ok)throw new Error(status.error||"Video status check failed.");setProgress(Number(status.progress||0));setMessage(status.status==="queued"?`Runway accepted the 25-second ad job and it is queued (${Math.floor(seconds/60)}m ${seconds%60}s). You may leave this tab and check again later.`:`Runway is generating the 25-second sales ad… ${Number(status.progress||0)}%`);if(status.status==="completed"){const completedUrl=`/api/video/${encodeURIComponent(id)}/content`;setVideoUrl(completedUrl);onVideoReady?.(completedUrl);setProgress(100);await loadPreview(completedUrl);return}if(status.status==="failed")throw new Error(status.error||"Runway video generation failed.")}throw new Error("The job is still queued after 20 minutes. Its ID is saved—use Check job again later.")}catch(error){setMessage(error instanceof Error?error.message:"Runway video generation failed.")}finally{setGeneratingVideo(false)}}
 async function generateVideo(){if(readingReference||referenceError||readingExtra||extraError)return;if(variant&&!variantPhoto){setMessage('This variant has no Shopify photo. Upload the exact variant photo first.');return;}const credits=quality==="720p"?250:125,cost=quality==="720p"?"2.50":"1.25";if(!window.confirm(`Generate one 25-second ${quality} Runway WAN 3.0 ad with native audio? Estimated charge: ${credits} credits (about US$${cost}), before tax.`))return;setGeneratingVideo(true);setVideoUrl("");setProgress(0);setElapsed(0);setMessage("Submitting the complete UGC blueprint, your instructions, product facts and reference image to Runway WAN 3.0…");try{const response=await fetch("/api/video",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({product,campaign,script,creativeInstructions,imageUrl:variantPhoto||background||product.images[0],extraImageUrl:extraPhoto?.data,useVariantPhoto:!!variantPhoto,quality})}),data=await jsonResponse(response);if(!response.ok)throw new Error(data.error||`Runway video generation could not start (HTTP ${response.status}).`);setJobId(data.id);window.localStorage.setItem(`esoukk-video-job:${product.handle}`,data.id);await pollJob(data.id)}catch(error){setGeneratingVideo(false);setMessage(error instanceof Error?error.message:"Runway video generation failed.")}}
 function download(){if(!videoUrl)return;const link=document.createElement("a");link.href=videoUrl;link.download=`${product.handle}-ai-video.mp4`;link.click()}
 return <section className="video-production">
  <div className="video-studio-instructions"><label>SECOND REFERENCE PHOTO — OPTIONAL<input type="file" accept="image/jpeg,image/png,image/webp" disabled={readingExtra||generatingVideo} onChange={event=>{const file=event.target.files?.[0];event.target.value="";if(file)void attachExtra(file)}}/></label><small>Add a second angle or detail of the same product. JPG, PNG or WebP up to 5 MB.</small>{readingExtra&&<small role="status">Preparing second photo…</small>}{extraPhoto&&<div><img src={extraPhoto.data} width={140} alt="Second product reference"/><p>Second photo attached — {extraPhoto.name}</p></div>}{extraError&&<small role="alert">{extraError}</small>}{(extraPhoto||extraError)&&<button type="button" disabled={readingExtra||generatingVideo} onClick={()=>{setExtra(undefined);setExtraError("")}}>Clear second photo</button>}</div>
  {variant&&<div className="status">Shopify video variant: {variant.title}{variant.image?"":" — upload its exact photo before generating."}</div>}
  <div className="video-studio-instructions"><label>AI VIDEO INSTRUCTIONS — EDIT BEFORE GENERATING<textarea value={creativeInstructions} maxLength={2000} onChange={event=>{setCreativeInstructions(event.target.value);clearAssets()}} placeholder="Add casting, setting, lighting, camera, pacing, dialogue delivery, product handling or exclusions for AI to follow."/></label><small>Instructions transferred from Video Blueprint Lab remain editable here and are sent with the complete UGC blueprint to the final video generator.</small><label>PRODUCT PHOTO TO USE IN THIS VIDEO<input type="file" accept="image/jpeg,image/png,image/webp" disabled={readingReference||generatingVideo} onChange={event=>{const file=event.target.files?.[0];event.target.value="";if(file)void uploadReference(file)}}/></label><small>Upload one actual variant photo (JPG, PNG or WebP, up to 2 MB). It replaces the default reference and tells AI which colour and design the model should wear.</small>{readingReference&&<small role="status">Checking photo…</small>}{referenceError&&<small role="alert">{referenceError}</small>}{variantPhoto&&<img src={variantPhoto} width={140} alt="Selected product variant reference"/>}{(variantPhoto||referenceError)&&<button type="button" disabled={readingReference||generatingVideo} onClick={()=>{setReference(null);setReferenceError("")}}>Use default product photo</button>}</div>
  <div className="video-production-heading"><div><div className="eyebrow">PHASE 9 · GENERATIVE VIDEO</div><h3><Film size={21}/> Generate a 25-second sales ad</h3><p>Runway WAN 3.0 turns the Shopify product facts, reference image and campaign strategy into a 9:16 direct-response ad with synchronized native audio for Instagram Reels and TikTok.</p></div><span className="ai-voice-label"><Sparkles size={14}/> 25s video + native audio</span></div>
  <div className="video-script-options"><div className="script-options-heading"><strong>AI SALES SCRIPT OPTIONS</strong><span>{loadingScripts?"Improving scripts with AI…":"Choose a direction—the strongest option is selected by default."}</span></div>{options.map((option,index)=><button type="button" key={`${option.name}-${index}`} className={selected===index?"selected":""} onClick={()=>{setSelected(index);setScript(option.script);clearAssets()}}><b>{index+1}</b><span><strong>{option.name}</strong><small>{option.hook}</small></span></button>)}</div>
  <div className="video-production-grid"><div className="voiceover-editor"><label>SELECTED VIDEO SCRIPT<textarea value={script} onChange={event=>{setScript(event.target.value);setSelected(-1);clearAssets()}}/></label><div className="voice-actions"><button type="button" onClick={generatingVoice?()=>{stopNarration();setMessage("Script preview stopped.")}:generateVoice} disabled={!script.trim()}><Mic2 size={16}/>{generatingVoice?"Stop script preview":"Preview script timing"}</button></div><label>VIDEO QUALITY<select value={quality} onChange={event=>{setQuality(event.target.value as "480p"|"720p");clearAssets()}}><option value="480p">Economy 480p · about $1.25</option><option value="720p">HD 720p · about $2.50</option></select></label><button type="button" className="generate-real-video" onClick={generateVideo} disabled={generatingVideo||!script.trim()}><Sparkles size={17}/>{generatingVideo?(progress?`Generating 25s ad ${progress}%`:`Queued ${Math.floor(elapsed/60)}m ${elapsed%60}s`):"Generate 25s Runway sales ad"}</button>{jobId&&!generatingVideo&&!videoUrl&&<button type="button" className="check-video-job" onClick={()=>pollJob(jobId)}><Play size={15}/>Check saved job again</button>}<small>WAN 3.0 generates synchronized native audio inside the 25-second video. The optional preview only checks script timing and is not the final soundtrack. Estimated cost: 125 credits ($1.25) at 480p or 250 credits ($2.50) at 720p, before tax.</small></div><div className="video-renderer">{previewUrl?<video ref={videoRef} src={previewUrl} controls playsInline preload="metadata" onError={()=>setPreviewError("Chrome could not play this generated video format.")}/>:<div className="video-placeholder"><Play size={28}/><strong>{loadingPreview?"Loading finished ad preview…":generatingVideo?"Runway ad job accepted…":"25s · 9:16 sales ad preview"}</strong><span>{videoUrl&&!previewUrl?"The generated file is being prepared for review.":jobId?`Saved job ${jobId}`:"Select a script and generate the finished ad."}</span></div>}<div className="video-render-actions">{previewUrl&&<button type="button" onClick={()=>videoRef.current?.play()}><Play size={16}/>Play preview</button>}{videoUrl&&!previewUrl&&<button type="button" onClick={()=>loadPreview(videoUrl)} disabled={loadingPreview}><RefreshCw size={16}/>{loadingPreview?"Loading preview…":"Retry preview"}</button>}<button type="button" className="secondary" onClick={download} disabled={!videoUrl||!previewUrl}><Download size={16}/>Download approved MP4</button></div>{previewError&&<div className="status error">{previewError}</div>}{generatingVideo&&<progress max="100" value={progress}/>}</div></div>{message&&<div className="status">{message}</div>}
 </section>
}
