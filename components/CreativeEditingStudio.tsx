"use client";
import {useEffect,useState} from "react";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";

const jobKey="esoukk-creative-edit";
async function json(url:string,body?:unknown){
  const response=await fetch(url,body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{cache:"no-store"});
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||"Request failed.");
  return data;
}
export default function CreativeEditingStudio(){
  const [file,setFile]=useState<File>();
  const [source,setSource]=useState("");
  const [duration,setDuration]=useState(0);
  const [image,setImage]=useState<File>();
  const [seconds,setSeconds]=useState(0);
  const [instructions,setInstructions]=useState("");
  const [authorized,setAuthorized]=useState(false);
  const [busy,setBusy]=useState(false);
  const [job,setJob]=useState("");
  const [edited,setEdited]=useState("");
  const [message,setMessage]=useState("");
  useEffect(()=>{setJob(localStorage.getItem(jobKey)||"")},[]);
  useEffect(()=>{
    if(!file){setSource("");return}
    const url=URL.createObjectURL(file);setSource(url);
    return()=>URL.revokeObjectURL(url);
  },[file]);
  async function poll(id:string){
    for(let attempt=0;attempt<120;attempt++){
      const data=await json(`/api/video/${encodeURIComponent(id)}`);
      if(data.status==="completed"){
        setEdited(id);setMessage("Edit saved to Creative Library. Preview it here before downloading.");return;
      }
      if(data.status==="failed")throw new Error(data.error||"Runway could not complete the edit.");
      setMessage(`Runway edit: ${data.status}…`);
      await new Promise(resolve=>window.setTimeout(resolve,6500));
    }
    setMessage("The edit is still running. Use Check saved edit to resume.");
  }
  async function start(){
    if(!file||busy||!authorized||!instructions.trim()||duration<2||duration>30)return;
    if(image&&(seconds<0||seconds>=duration)){setMessage("Choose a product timestamp within the clip.");return}
    if(!window.confirm(`Submit one paid Runway Aleph 2.0 edit? Estimated up to ${Math.ceil(duration)*28} credits before tax. The original stays unchanged.`))return;
    setBusy(true);setEdited("");setMessage("Uploading the source clip…");
    try{
      const slot=await json("/api/video/edit",{action:"upload",authorized});
      const {error}=await createSupabaseBrowserClient().storage.from(slot.bucket).uploadToSignedUrl(slot.path,slot.token,file,{contentType:"video/mp4"});
      if(error)throw error;
      let imageData=image?await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(image);
      }):undefined;
      if(imageData&&imageData.length>1400000){
        const photo=new Image();photo.src=imageData;await photo.decode();
        const canvas=document.createElement("canvas");
        const scale=Math.min(1,1200/Math.max(photo.naturalWidth,photo.naturalHeight));
        canvas.width=Math.max(1,Math.round(photo.naturalWidth*scale));
        canvas.height=Math.max(1,Math.round(photo.naturalHeight*scale));
        const ctx=canvas.getContext("2d");
        if(!ctx)throw new Error("Could not resize the product photo.");
        ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(photo,0,0,canvas.width,canvas.height);
        imageData=canvas.toDataURL("image/jpeg",.82);
      }
      const data=await json("/api/video/edit",{action:"edit",uploadId:slot.uploadId,authorized,instructions,image:imageData,keyframeSeconds:seconds});
      localStorage.setItem(jobKey,data.id);setJob(data.id);await poll(data.id);
    }catch(error){setMessage(error instanceof Error?error.message:"Could not edit the clip.")}
    finally{setBusy(false)}
  }
  return <section className="panel video-blueprint-lab" id="creative-editing-studio">
    <div className="eyebrow">CREATIVE EDITING STUDIO</div>
    <h2>Edit an existing video</h2>
    <p>Upload a clip you own or are authorized to edit. Runway edits that clip directly, aiming to keep the framing, timing, and untouched scenes. AI edits may still alter details; an exact match and unchanged audio are not guaranteed.</p>
    <div className="blueprint-inputs">
      <label>Source video — MP4, 2–30 seconds, up to 32 MB<input type="file" accept="video/mp4,.mp4" disabled={busy} onChange={event=>{const next=event.target.files?.[0];setDuration(0);setEdited("");if(next&&(!/\.mp4$/i.test(next.name)||next.size>32*1024*1024)){setFile(undefined);setMessage("Choose an MP4 up to 32 MB.");return}setFile(next);setMessage("")}}/></label>
      {source&&<video key={source} className="source-video-preview" src={source} controls playsInline preload="metadata" onLoadedMetadata={event=>{const length=event.currentTarget.duration;setDuration(Number.isFinite(length)?length:0);if(length<2||length>30)setMessage("Runway requires a clip between 2 and 30 seconds.")}} onError={()=>setMessage("This MP4 could not be previewed.")}/>}
      <label>AI VIDEO INSTRUCTIONS<textarea maxLength={2000} disabled={busy} value={instructions} onChange={event=>setInstructions(event.target.value)} placeholder="Describe only what should change, and where in the clip."/></label>
      <label>Optional product guidance image — JPG, PNG or WebP up to 5 MB<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event=>{const next=event.target.files?.[0];if(next&&(!/^image\/(jpeg|png|webp)$/.test(next.type)||next.size>5*1024*1024)){event.target.value="";setImage(undefined);setMessage("Pick a supported photo up to 5 MB.");return}setImage(next)}}/></label>
      {image&&<label>Time where the replacement product appears (seconds)<input type="number" min={0} step={0.1} value={seconds} disabled={busy} onChange={event=>setSeconds(Number(event.target.value))}/></label>}
      <label className="rights-confirm"><input type="checkbox" checked={authorized} disabled={busy} onChange={event=>setAuthorized(event.target.checked)}/>I own this clip or have permission to edit it.</label>
      <button type="button" className="analyse-blueprint" disabled={busy||!authorized||!instructions.trim()||duration<2||duration>30} onClick={start}>{busy?"Working on edit…":"Apply corrections with Runway"}</button>
      {job&&!busy&&!edited&&<button type="button" className="ghost" onClick={async()=>{setBusy(true);try{await poll(job)}catch(error){setMessage(error instanceof Error?error.message:"Could not check edit.")}finally{setBusy(false)}}}>Check saved edit</button>}
      <div role="status">{message}</div>
      {edited&&<div><h3>Edited video</h3><video key={edited} className="source-video-preview" src={`/api/video/${edited}/content`} controls playsInline/><a href={`/api/video/${edited}/content?download=1`}>Download edited MP4</a></div>}
    </div>
  </section>;
}
