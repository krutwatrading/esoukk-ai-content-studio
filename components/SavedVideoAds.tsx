"use client";
import {useState} from "react";

type SavedAd={id:string;createdAt:string};
export default function SavedVideoAds(){
  const [ads,setAds]=useState<SavedAd[]>([]);
  const [active,setActive]=useState("");
  const [message,setMessage]=useState("");
  async function refresh(){
    setMessage("Loading saved ads…");
    try{
      const response=await fetch("/api/video/saved",{cache:"no-store"});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error);
      setAds(data.ads);setMessage(data.ads.length?"":"No saved ads yet.");
    }catch{setMessage("Could not load saved ads. Try again.")}
  }
  return <details className="panel form-panel" onToggle={event=>{if(event.currentTarget.open)void refresh()}}>
    <summary>Saved video ads</summary>
    <button type="button" className="ghost" onClick={refresh}>Refresh saved ads</button>
    <p role="status">{message}</p>
    {ads.map(ad=><div key={ad.id}>
      <button type="button" className="ghost" onClick={()=>setActive(ad.id)}>Preview ad · {new Date(ad.createdAt).toLocaleString("en-AE",{timeZone:"Asia/Dubai"})}</button>{" "}
      <a href={`/api/video/${ad.id}/content?download=1`}>Download MP4</a>
    </div>)}
    {active&&<video key={active} src={`/api/video/${active}/content`} controls playsInline style={{width:"min(100%, 360px)"}}/>}
  </details>;
}
