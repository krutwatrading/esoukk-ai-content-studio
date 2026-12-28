"use client";
import {useState} from "react";

type SavedAd={id:string;createdAt:string};
type SavedImage={path:string;createdAt:string;url:string};
export default function SavedVideoAds(){
  const [ads,setAds]=useState<SavedAd[]>([]);
  const [active,setActive]=useState("");
  const [message,setMessage]=useState("");
  const [images,setImages]=useState<SavedImage[]>([]);
  const [imageMessage,setImageMessage]=useState("");
  const [tab,setTab]=useState<"video"|"image">("video");
  async function refreshImages(){
    setImageMessage("Loading saved images…");
    try{
      const response=await fetch("/api/creative-library/images",{cache:"no-store"});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error);
      setImages(data.images);setImageMessage(data.images.length?"":"No stored images yet.");
    }catch{setImageMessage("Could not load images. Try again.")}
  }
  async function refresh(){
    setMessage("Loading saved ads…");
    try{
      const response=await fetch("/api/video/saved",{cache:"no-store"});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error);
      setAds(data.ads);setMessage(data.ads.length?"":"No saved ads yet.");
    }catch{setMessage("Could not load saved ads. Try again.")}
  }
  return <section className="panel form-panel" id="creative-library">
    <div className="eyebrow">CREATIVE LIBRARY</div>
    <h2>Creative Library</h2>
    <p>Find, preview and download your saved video ads and image creatives.</p>
    <div className="actions"><button type="button" className="ghost" aria-pressed={tab==="video"} onClick={()=>{setTab("video");void refresh()}}>Videos</button><button type="button" className="ghost" aria-pressed={tab==="image"} onClick={()=>{setTab("image");void refreshImages()}}>Images</button></div>
    {tab==="video"?<>
    <button type="button" className="ghost" onClick={refresh}>Refresh saved ads</button>
    <p role="status">{message}</p>
    {ads.map(ad=><div key={ad.id}>
      <button type="button" className="ghost" onClick={()=>setActive(ad.id)}>Preview ad · {new Date(ad.createdAt).toLocaleString("en-AE",{timeZone:"Asia/Dubai"})}</button>{" "}
      <a href={`/api/video/${ad.id}/content?download=1`}>Download MP4</a>
    </div>)}
    {active&&<video key={active} src={`/api/video/${active}/content`} controls playsInline style={{width:"min(100%, 360px)"}}/>}
    </>:<><button type="button" className="ghost" onClick={refreshImages}>Refresh images</button><p role="status">{imageMessage}</p><div className="shopify-grid">{images.map(image=><a key={image.path} href={image.url} target="_blank" rel="noreferrer"><img loading="lazy" src={image.url} alt="Open saved creative" style={{width:"100%",height:180,objectFit:"contain"}}/></a>)}</div></>}
  </section>;
}
