"use client";
import {useEffect,useRef,useState} from "react";

const jobKey="esoukk-character-scene-job";
async function request(url:string,body?:unknown,signal?:AbortSignal){
  const response=await fetch(url,{signal,cache:"no-store",...(body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
  const data=await response.json().catch(()=>null);
  if(!response.ok||!data)throw new Error(data?.error||`Request failed (HTTP ${response.status}).`);
  return data;
}

export default function CharacterSceneStudio(){
  const [photo,setPhoto]=useState<{name:string;data:string}>();
  const [reading,setReading]=useState(false);
  const [prompt,setPrompt]=useState("");
  const [duration,setDuration]=useState(5);
  const [quality,setQuality]=useState("480p");
  const [authorized,setAuthorized]=useState(false);
  const [job,setJob]=useState("");
  const [completed,setCompleted]=useState("");
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  const controller=useRef<AbortController|null>(null);
  const credits=duration*(quality==="720p"?10:5);
  useEffect(()=>{setJob(localStorage.getItem(jobKey)||"");return()=>controller.current?.abort()},[]);

  async function attach(file:File){
    setPhoto(undefined);setStatus("");
    if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>5*1024*1024){setStatus("Choose a JPG, PNG or WebP image up to 5 MB.");return}
    setReading(true);
    const url=URL.createObjectURL(file);
    try{
      const image=new Image();image.src=url;await image.decode();
      const scale=Math.min(1,1200/Math.max(image.naturalWidth,image.naturalHeight));
      const canvas=document.createElement("canvas");
      canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
      const ctx=canvas.getContext("2d");if(!ctx)throw new Error();
      ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
      let data=canvas.toDataURL("image/jpeg",.82);
      if(data.length>1400000)data=canvas.toDataURL("image/jpeg",.62);
      if(data.length>1400000)throw new Error();
      setPhoto({name:file.name,data});
    }catch{setStatus("Could not open or resize the character sheet. Try another image.")}
    finally{URL.revokeObjectURL(url);setReading(false)}
  }
  async function run(resume=false){
    if(busy||(!resume&&(!photo||!prompt.trim()||!authorized||reading)))return;
    if(!resume&&!window.confirm(`Generate one ${duration}s ${quality} silent scene? Estimated charge: ${credits} Runway credits before tax.`))return;
    const abort=new AbortController();controller.current=abort;
    setBusy(true);setStatus(resume?"Checking saved scene…":"Submitting scene…");
    try{
      const id=resume?job:(await request("/api/video",{mode:"character-scene",script:prompt,imageUrl:photo?.data,quality,duration,authorized},abort.signal)).id;
      setJob(id);localStorage.setItem(jobKey,id);
      for(let i=0;i<120&&!abort.signal.aborted;i++){
        const data=await request(`/api/video/${encodeURIComponent(id)}`,undefined,abort.signal);
        if(data.status==="completed"){setCompleted(id);setStatus("Scene saved to Creative Library.");return}
        if(data.status==="failed"){setJob("");localStorage.removeItem(jobKey);throw new Error(data.error||"Runway could not generate this scene.")}
        setStatus(data.status==="queued"?"Scene queued…":"Generating scene…");
        await new Promise(resolve=>window.setTimeout(resolve,7000));
      }
      if(!abort.signal.aborted)setStatus("Still processing. Use Check saved scene to resume.");
    }catch(error){if(!abort.signal.aborted)setStatus(error instanceof Error?error.message:"Could not generate the scene.")}
    finally{if(!abort.signal.aborted)setBusy(false)}
  }
  return <section className="panel video-blueprint-lab" id="creative-editing-studio">
    <div className="eyebrow">CHARACTER &amp; SCENE STUDIO</div>
    <h2>Make a video from a character sheet</h2>
    <p>Upload a sheet showing one character in one or more views. Describe the new scene, action and camera. The sheet guides the character; it isn’t shown as an opening frame. Exact likeness and wardrobe details may vary.</p>
    <div className="blueprint-inputs">
      <label>Character sheet — JPG, PNG or WebP up to 5 MB<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy||reading} onChange={event=>{const file=event.target.files?.[0];event.target.value="";if(file)void attach(file)}}/></label>
      {reading&&<small role="status">Preparing character sheet…</small>}
      {photo&&<div><img src={photo.data} alt="Uploaded character sheet" style={{maxWidth:"min(100%, 280px)"}}/><p>1 file attached — {photo.name}</p><button type="button" disabled={busy} onClick={()=>setPhoto(undefined)}>Remove sheet</button></div>}
      <label>Scene prompt<textarea value={prompt} maxLength={1800} disabled={busy} onChange={event=>setPrompt(event.target.value)} placeholder="Describe the setting, what the character does, lighting and camera movement."/></label>
      <label>Duration<select value={duration} disabled={busy} onChange={event=>setDuration(Number(event.target.value))}>{[5,10,15,25].map(value=><option key={value} value={value}>{value} seconds</option>)}</select></label>
      <label>Video quality<select value={quality} disabled={busy} onChange={event=>setQuality(event.target.value)}><option>480p</option><option>720p</option></select></label>
      <p>Vertical · Silent · Estimated <strong>{credits} credits (US${(credits/100).toFixed(2)} before tax)</strong></p>
      <label className="rights-confirm"><input type="checkbox" checked={authorized} disabled={busy} onChange={event=>setAuthorized(event.target.checked)}/>I have permission to use this character sheet.</label>
      <button type="button" className="analyse-blueprint" disabled={busy||reading||!photo||!prompt.trim()||!authorized} onClick={()=>void run()}>{busy?"Working on scene…":"Review cost and generate scene"}</button>
      {job&&!busy&&job!==completed&&<button type="button" className="ghost" onClick={()=>void run(true)}>Check saved scene</button>}
      <div role="status">{status}</div>
      {completed&&<div><h3>Finished scene</h3><video key={completed} className="source-video-preview" src={`/api/video/${completed}/content`} controls playsInline/><a href={`/api/video/${completed}/content?download=1`}>Download MP4</a></div>}
    </div>
  </section>;
}
