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
  const [section,setSection]=useState(true);
  const [inputMode,setInputMode]=useState<"photo"|"footage">("photo");
  const [replacement,setReplacement]=useState<File>();
  const [startTime,setStartTime]=useState(0);
  const [endTime,setEndTime]=useState(5);
  const [sectionJob,setSectionJob]=useState(false);
  const validSection=startTime>=0&&endTime<=duration&&endTime-startTime>=3&&endTime-startTime<=9;
  const credits=section?Math.ceil(8*(endTime-startTime)+(image?1:0)):Math.ceil(duration)*28;
  const [instructions,setInstructions]=useState("");
  const [authorized,setAuthorized]=useState(false);
  const [busy,setBusy]=useState(false);
  const [job,setJob]=useState("");
  const [edited,setEdited]=useState("");
  const [message,setMessage]=useState("");
  useEffect(()=>{setJob(localStorage.getItem(jobKey)||"");setSectionJob(localStorage.getItem(jobKey+":section")==="true")},[]);
  useEffect(()=>{
    if(!file){setSource("");return}
    const url=URL.createObjectURL(file);setSource(url);
    return()=>URL.revokeObjectURL(url);
  },[file]);
  async function poll(id:string,partial:boolean){
    for(let attempt=0;attempt<120;attempt++){
      const data=partial?await json("/api/video/edit",{action:"finish",authorized:true,id}):await json(`/api/video/${encodeURIComponent(id)}`);
      if(data.status==="completed"){
        setEdited(id);setMessage("Edit saved to Creative Library. Preview it here before downloading.");return;
      }
      if(data.status==="failed"){
        localStorage.removeItem(jobKey);
        localStorage.removeItem(jobKey+":section");
        setJob("");
        const reason=typeof data.error==="string"?data.error:"";
        setMessage(/moderat|blocked|safety/i.test(reason)
          ?"Blocked by Runway moderation. No edited video was created. Studio will not retry. To keep the rest of the ad, replace this shot with footage of the correct product."
          :`Edit failed. No edited video was created. ${reason}`.trim());
        return;
      }
      setMessage(`Runway edit: ${data.status}…`);
      await new Promise(resolve=>window.setTimeout(resolve,6500));
    }
    setMessage("The edit is still running. Use Check saved edit to resume.");
  }
  async function start(){
    if(!file||busy||!authorized||!instructions.trim()||duration<2||duration>30)return;
    if(section&&!validSection){setMessage("Select 3–9 seconds within the source video.");return}
    if(!section&&image&&(seconds<0||seconds>=duration)){setMessage("Choose a product timestamp within the clip.");return}
    if(!window.confirm(`Submit one paid ${section?"Gemini Omni 1.2 Flash section":"Runway Aleph 2.0 full-video"} edit? Estimated ${credits} credits before tax. The original file stays unchanged.`))return;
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
      const data=await json("/api/video/edit",{action:"edit",uploadId:slot.uploadId,authorized,instructions,image:imageData,keyframeSeconds:seconds,section,start:startTime,end:endTime});
      localStorage.setItem(jobKey,data.id);localStorage.setItem(jobKey+":section",String(section));setJob(data.id);setSectionJob(section);await poll(data.id,section);
    }catch(error){setMessage(error instanceof Error?error.message:"Could not edit the clip.")}
    finally{setBusy(false)}
  }
  async function replaceShot(){
    if(!file||!replacement||busy||!authorized||!(startTime>=0&&endTime<=duration&&endTime<=30&&endTime-startTime>=1))return;
    setBusy(true);setEdited("");setMessage("Uploading your source and replacement shot…");
    try{
      async function upload(clip:File){
        const slot=await json("/api/video/edit",{action:"upload",authorized});
        const {error}=await createSupabaseBrowserClient().storage.from(slot.bucket).uploadToSignedUrl(slot.path,slot.token,clip,{contentType:"video/mp4"});
        if(error)throw error;
        return slot.uploadId;
      }
      const [uploadId,replacementId]=await Promise.all([upload(file),upload(replacement)]);
      setMessage("Replacing the selected shot without AI…");
      const data=await json("/api/video/edit",{action:"replace",authorized,uploadId,replacementId,start:startTime,end:endTime});
      setEdited(data.id);setMessage("Replacement saved to Creative Library. No Runway credits used.");
    }catch(error){setMessage(error instanceof Error?error.message:"Could not replace the shot.")}
    finally{setBusy(false)}
  }
  return <section className="panel video-blueprint-lab" id="creative-editing-studio">
    <div className="eyebrow">CREATIVE EDITING STUDIO</div>
    <h2>Edit an existing video</h2>
    <p>Upload a clip you own or are authorized to edit. Runway edits that clip directly, aiming to keep the framing, timing, and untouched scenes. AI edits may still alter details; an exact match and unchanged audio are not guaranteed.</p>
    <div className="blueprint-inputs">
      <label>Source video — MP4, 2–30 seconds, up to 32 MB<input type="file" accept="video/mp4,.mp4" disabled={busy} onChange={event=>{const next=event.target.files?.[0];setDuration(0);setEdited("");if(next&&(!/\.mp4$/i.test(next.name)||next.size>32*1024*1024)){setFile(undefined);setMessage("Choose an MP4 up to 32 MB.");return}setFile(next);setMessage("")}}/></label>
      {source&&<video key={source} className="source-video-preview" src={source} controls playsInline preload="metadata" onLoadedMetadata={event=>{const length=event.currentTarget.duration;setDuration(Number.isFinite(length)?length:0);if(length<2||length>30)setMessage("Runway requires a clip between 2 and 30 seconds.")}} onError={()=>setMessage("This MP4 could not be previewed.")}/>}
      <label>Edit type<select value={inputMode} disabled={busy} onChange={event=>{const mode=event.target.value==="footage"?"footage":"photo";setInputMode(mode);if(mode==="footage"){setSection(true);setImage(undefined)}else{setReplacement(undefined)}setMessage("")}}>
        <option value="photo">AI product swap — attach a photo</option>
        <option value="footage">Replace a shot — attach an MP4 (no Runway credits)</option>
      </select></label>
      {inputMode==="photo"&&<label>AI VIDEO INSTRUCTIONS<textarea maxLength={2000} disabled={busy} value={instructions} onChange={event=>setInstructions(event.target.value)} placeholder="Describe only what should change, and where in the clip."/></label>}
      {inputMode==="photo"&&<label>Replacement product photo — JPG, PNG or WebP up to 5 MB<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event=>{const next=event.target.files?.[0];if(next&&(!/^image\/(jpeg|png|webp)$/.test(next.type)||next.size>5*1024*1024)){event.target.value="";setImage(undefined);setMessage("Pick a supported photo up to 5 MB.");return}setImage(next)}}/></label>}
      {inputMode==="photo"&&<label className="rights-confirm"><input type="checkbox" checked={section} disabled={busy} onChange={event=>setSection(event.target.checked)}/>Edit only this section · Gemini Omni 1.2 Flash (720p)</label>}
      {section&&<><label>Start time (seconds)<input type="number" min={0} step={0.1} value={startTime} disabled={busy} onChange={event=>setStartTime(Number(event.target.value))}/></label><label>End time (seconds)<input type="number" min={0} max={duration||30} step={0.1} value={endTime} disabled={busy} onChange={event=>setEndTime(Number(event.target.value))}/></label>{inputMode==="photo"&&<small>Choose 3–9 seconds. Only that section is sent to Gemini. The final export keeps the original audio and re-encodes the video without regenerating the other footage.</small>}</>}
      {!section&&image&&<label>Time where the replacement product appears (seconds)<input type="number" min={0} step={0.1} value={seconds} disabled={busy} onChange={event=>setSeconds(Number(event.target.value))}/></label>}
      {inputMode==="photo"&&duration>0&&(!section||validSection)&&<p><strong>Estimated cost: {credits} credits (US${"$"}{(credits/100).toFixed(2)} before tax)</strong></p>}
      <label className="rights-confirm"><input type="checkbox" checked={authorized} disabled={busy} onChange={event=>setAuthorized(event.target.checked)}/>I own this clip or have permission to edit it.</label>
      {inputMode==="footage"&&<div className="field">
        <label>Replacement footage — MP4 only, up to 32 MB<input type="file" accept="video/mp4,.mp4" disabled={busy} onChange={event=>{
          const clip=event.target.files?.[0];
          if(clip&&(!/\.mp4$/i.test(clip.name)||clip.size>32*1024*1024)){event.target.value="";setReplacement(undefined);setMessage("Choose a replacement MP4 up to 32 MB.");return}
          setReplacement(clip);setMessage("");
        }}/></label>
        <small>Uses the Start and End times above. Use footage of the exact product, ideally the same length and orientation. Studio keeps the original audio.</small>
        <button type="button" className="ghost" disabled={busy||!file||!replacement||!authorized||!(startTime>=0&&endTime<=duration&&endTime<=30&&endTime-startTime>=1)} onClick={replaceShot}>Replace selected shot without AI</button>
      </div>}
      {inputMode==="photo"&&<button type="button" className="analyse-blueprint" disabled={busy||!authorized||!instructions.trim()||duration<2||duration>30||(section&&!validSection)} onClick={start}>{busy?"Working on edit…":section?"Review and apply section edit":"Apply full-video corrections"}</button>}
      {job&&!busy&&!edited&&<button type="button" className="ghost" onClick={async()=>{setBusy(true);try{await poll(job,sectionJob)}catch(error){setMessage(error instanceof Error?error.message:"Could not check edit.")}finally{setBusy(false)}}}>Check saved edit</button>}
      <div role="status">{message}</div>
      {edited&&<div><h3>Edited video</h3><video key={edited} className="source-video-preview" src={`/api/video/${edited}/content`} controls playsInline/><a href={`/api/video/${edited}/content?download=1`}>Download edited MP4</a></div>}
    </div>
  </section>;
}
