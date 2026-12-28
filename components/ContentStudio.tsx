"use client";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Sparkles, ShoppingBag, WandSparkles } from "lucide-react";
import CreativeCanvas from "./CreativeCanvas";
import ShopifyProductPicker from "./ShopifyProductPicker";
import CreativeAgentStudio from "./CreativeAgentStudio";
import BrandProfilePanel from "./BrandProfilePanel";
import ShopifyAutomation from "./ShopifyAutomation";
import ShopifyContactLibrary from "./ShopifyContactLibrary";
import BrandLogo from "./BrandLogo";
import VisualConceptPicker from "./VisualConceptPicker";
import MetaPublishingPanel from "./MetaPublishingPanel";
import PublishingApprovalPanel from "./PublishingApprovalPanel";
import ContentReviewQueue from "./ContentReviewQueue";
import PerformanceIntelligence from "./PerformanceIntelligence";
import CampaignCalendar from "./CampaignCalendar";
import CreativeProductionPanel from "./CreativeProductionPanel";
import WhatsAppApprovalPanel from "./WhatsAppApprovalPanel";
import ProductionReadiness from "./ProductionReadiness";
import EmailAutomation from "./EmailAutomation";
import PlatformCopyCard from "./PlatformCopyCard";
import VideoBlueprintLab from "./VideoBlueprintLab";
import SavedVideoAds from "./SavedVideoAds";
import type { BrandProfile, CampaignCopy, CreativePlatform, ProductData, VisualStyle } from "@/lib/types";
import { productBrand, productBrandLabel, productBrandWebsite } from "@/lib/product-brand";

const VideoProductionStudio=dynamic(()=>import("./VideoProductionStudio"),{ssr:false,loading:()=> <div className="status">Loading video studio…</div>});

type ApiResult={product:ProductData;campaign:CampaignCopy;imageUrl:string;imageUrls?:string[];imageColors?:string[];replacements?:{index:number;imageUrl:string}[];error?:string};
type ProductColor={name:string;referenceImage?:string};

function productColors(product:ProductData):ProductColor[]{
  const colorOption=product.options?.find(option=>/^(colou?r|shade)$/i.test(option.name.trim()));
  if(!colorOption)return [];
  const seen=new Set<string>();
  return colorOption.values.flatMap(value=>{
    const name=value.trim(),key=name.toLowerCase();
    if(!name||seen.has(key))return [];
    seen.add(key);
    const variant=product.variants.find(item=>item.selectedOptions?.some(option=>/^(colou?r|shade)$/i.test(option.name.trim())&&option.value.trim().toLowerCase()===key));
    return [{name,referenceImage:variant?.image}];
  }).slice(0,6);
}
const creativeFormats:Record<CreativePlatform,{label:string;width:number;height:number}> = {
  "instagram-feed":{label:"Instagram Portrait",width:1080,height:1350},
  "instagram-story":{label:"Instagram Story",width:1080,height:1920},
  "instagram-reel":{label:"Instagram Reel Cover",width:1080,height:1920},
  "facebook-feed":{label:"Facebook Feed",width:1080,height:1350},
  "facebook-story":{label:"Facebook Story",width:1080,height:1920},
  "tiktok":{label:"TikTok Cover",width:1080,height:1920},
  "youtube-shorts":{label:"YouTube Shorts Cover",width:1080,height:1920},
  "pinterest":{label:"Pinterest Pin",width:1000,height:1500},
  "snapchat":{label:"Snapchat Creative",width:1080,height:1920},
  "whatsapp":{label:"WhatsApp Marketing",width:1080,height:1080}
};

export default function ContentStudio({initialBrandProfile}:{initialBrandProfile:BrandProfile}) {
  const [url,setUrl]=useState("https://esoukk.ae/products/madison-luxe-top-handle-handbag");
  const [product,setProduct]=useState<ProductData|null>(null),[campaign,setCampaign]=useState<CampaignCopy|null>(null);
  const [brandProfile,setBrandProfile]=useState(initialBrandProfile),[goal,setGoal]=useState("new-arrival"),[language,setLanguage]=useState("English"),[style,setStyle]=useState("luxury"),[offer,setOffer]=useState("");
  const [audience,setAudience]=useState(initialBrandProfile.audiences[0]||"Women in the UAE seeking premium, affordable fashion");
  const [creativePlatforms,setCreativePlatforms]=useState<CreativePlatform[]>(["instagram-feed","instagram-story","instagram-reel","facebook-feed","tiktok"]);
  const [status,setStatus]=useState(""),[error,setError]=useState(""),[tab,setTab]=useState("copy"),[background,setBackground]=useState<string>(),[generatedImages,setGeneratedImages]=useState<string[]>([]),[generatedColors,setGeneratedColors]=useState<string[]>([]),[revisedIndexes,setRevisedIndexes]=useState<number[]>([]),[aiPhotoApproved,setAiPhotoApproved]=useState(false),[showCorrections,setShowCorrections]=useState(false),[corrections,setCorrections]=useState(""),[publishImage,setPublishImage]=useState<string>(),[publishVideo,setPublishVideo]=useState<string>(),[whatsappPublishImage,setWhatsappPublishImage]=useState<string>(),[loading,setLoading]=useState(false),[importing,setImporting]=useState(false),[imported,setImported]=useState(false);
  const [copyRevision,setCopyRevision]=useState<Record<string,number>>({});
  const [blueprintScript,setBlueprintScript]=useState("");
  const [blueprintInstructions,setBlueprintInstructions]=useState("");
  const [videoVariant,setVideoVariant]=useState<{url:string;variant:ProductData["variants"][number]}>();
  const selectedVariant=videoVariant?.url===product?.url?videoVariant?.variant:undefined;
  const [blueprintPhoto,setBlueprintPhoto]=useState<{productUrl:string;data:string}>();
  const price=useMemo(()=>product?`${product.currency} ${product.price.toFixed(2)}`:"",[product]);
  const selectedBrand=product?productBrandLabel(product):"KAVIA";
  const campaignBrandProfile=product?{...brandProfile,storeName:selectedBrand,websiteUrl:productBrandWebsite(product)}:brandProfile;
  const post=async(path:string,body:unknown)=>{let response:Response;try{response=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})}catch{throw new Error("The generation connection ended before completion. Please retry once; if it repeats, check the Vercel function log.")}const text=await response.text();let data={} as ApiResult;try{data=text?JSON.parse(text) as ApiResult:data}catch{throw new Error(response.ok?"The server returned an unreadable response.":`Generation server error (${response.status}).`)}if(!response.ok)throw new Error(data.error||`Request failed (${response.status}).`);return data};

  async function imp(){setImporting(true);setImported(false);setError("");setStatus("Importing Shopify product...");try{const data=await post("/api/import-product",{url});setProduct(data.product);setCampaign(null);setBackground(undefined);setGeneratedImages([]);setGeneratedColors([]);setRevisedIndexes([]);setAiPhotoApproved(false);setPublishImage(undefined);setWhatsappPublishImage(undefined);setBlueprintScript("");setBlueprintInstructions("");setImported(true);setStatus(`Imported ${data.product.title}. Generate new AI product creatives for this product.`);window.setTimeout(()=>setImported(false),2200);}catch(e){setError(e instanceof Error?e.message:"Import failed");}finally{setImporting(false)}}
  async function gen(){if(!product)return;setLoading(true);setError("");setStatus(`Creating ${selectedBrand} platform-specific campaign variations...`);try{const data=await post("/api/generate-campaign",{product,goal,language,style,offer,audience,brandProfile:campaignBrandProfile});setCampaign(data.campaign);setCopyRevision({});setStatus(`${selectedBrand} Instagram, Facebook, Pinterest, X, LinkedIn, TikTok and email copy is ready.`);}catch(e){setError(e instanceof Error?e.message:"Generation failed");}finally{setLoading(false)}}
  async function lifestyle(){if(!product)return;const colors=productColors(product);const targetCount=colors.length||4;setLoading(true);setError("");setAiPhotoApproved(false);setStatus(colors.length?`Creating ${targetCount} AI product creatives—one for each available colour. This can take several minutes.`:`Creating ${targetCount} AI product creatives from the exact Shopify references. This can take several minutes.`);try{const data=await post("/api/generate-lifestyle",{productTitle:product.title,productDescription:product.description,productImage:product.images[0],productImages:product.images.slice(0,4),colorVariants:colors,style});const images=data.imageUrls?.length?data.imageUrls:[data.imageUrl];setGeneratedImages(images);setGeneratedColors(data.imageColors||colors.map(color=>color.name));setRevisedIndexes([]);setBackground(images[0]);setPublishImage(undefined);setWhatsappPublishImage(undefined);setShowCorrections(false);setCorrections("");setStatus(colors.length?`${images.length} AI creatives are ready, covering ${colors.map(color=>color.name).join(", ")}. Check every colour against its Shopify variant.`:`${images.length} AI product creatives are ready. Compare product colour, shape, construction and details with the Shopify reference, then approve one.`);window.setTimeout(()=>document.getElementById("ai-photo-review")?.scrollIntoView({behavior:"smooth",block:"center"}),100);}catch(e){setStatus("");setError(e instanceof Error?e.message:"Image generation failed");}finally{setLoading(false)}}
  async function reviseRequestedImages(){if(!product||!corrections.trim())return;const selectedIndex=Math.max(0,generatedImages.indexOf(background||""));setLoading(true);setError("");setAiPhotoApproved(false);setStatus("Analysing your revision brief and planning the requested image changes...");try{const data=await post("/api/generate-lifestyle",{productTitle:product.title,productDescription:product.description,productImage:product.images[0],productImages:product.images.slice(0,4),colorVariants:productColors(product),imageColors:generatedColors,style,corrections,existingImages:generatedImages,selectedIndex});const updated=[...generatedImages],changed=(data.replacements||[]).map(replacement=>replacement.index);for(const replacement of data.replacements||[])updated[replacement.index]=replacement.imageUrl;setGeneratedImages(updated);setRevisedIndexes(changed);setBackground(updated[changed[0]??selectedIndex]);setPublishImage(undefined);setWhatsappPublishImage(undefined);setShowCorrections(false);setCorrections("");setStatus(`${changed.length} requested image revision${changed.length===1?"":"s"} completed. Re-check product fidelity and colour before approval.`);}catch(e){setStatus("");setError(e instanceof Error?e.message:"Image revision failed");}finally{setLoading(false)}}
  async function approveAiPhoto(){if(!product||!background)return;setLoading(true);setError("");setStatus(`Building the complete ${selectedBrand} creative set from your approved AI product photograph...`);try{if(!campaign){const data=await post("/api/generate-campaign",{product,goal,language,style,offer,audience,brandProfile:campaignBrandProfile});setCampaign(data.campaign)}setAiPhotoApproved(true);setTab("creatives");setStatus(`${selectedBrand} AI product photograph approved. Your platform creatives are ready below.`);window.setTimeout(()=>document.querySelector(".workspace")?.scrollIntoView({behavior:"smooth",block:"start"}),150);}catch(e){setError(e instanceof Error?e.message:"Unable to build creatives");}finally{setLoading(false)}}
  const copyCards=campaign ? [
    ["Instagram",`${campaign.instagramCaption}\n\n${campaign.instagramHashtags.join(" ")}`],
    ["Facebook",`${campaign.facebookCaption}\n\n${campaign.facebookHashtags.join(" ")}`],
    ["Instagram Story",campaign.storyFrames.map((x,i)=>`Frame ${i+1}\n${x}`).join("\n\n")],
    ["Pinterest",`${campaign.pinterestTitle}\n\n${campaign.pinterestDescription}\n\n${campaign.pinterestHashtags.join(" ")}`],
    ["X (Twitter)",campaign.xPost],["LinkedIn",campaign.linkedinPost],
    ["TikTok",`${campaign.tiktokCaption}\n\n${campaign.tiktokHashtags.join(" ")}`],
    ["WhatsApp Marketing",`Template: ${campaign.whatsappTemplateName||`${product&&productBrand(product)==="kavia"?"kavia":"esoukk"}_${goal}_${product?.handle||"product"}`}\nHeader: ${campaign.whatsappHeader||product?.title||""}\n\n${campaign.whatsappBody||`Hi {{1}}, discover ${product?.title||"our latest edit"} at ${selectedBrand}.`}\n\nCTA: ${campaign.whatsappCta||"VIEW PRODUCT"}\n\nCompliance: ${campaign.whatsappOptInNote||"Send only to contacts with explicit WhatsApp marketing opt-in and honour opt-outs."}`],
    ["Email",`${campaign.emailSubject}\n${campaign.emailPreview}\n\n${campaign.emailBody}`]
  ] : [];
  const revisedCopy=(label:string,text:string)=>{
    const revision=copyRevision[label]||0;
    if(!revision||!product||!campaign)return text;
    const offerLine=offer.trim()?`\n\n${offer.trim()}`:"";
    const variants:Record<string,string[]>={
      Instagram:[`${product.title} is now available. ✨\n\n${campaign.subheadline}${offerLine}\n\n${campaign.cta} at ${selectedBrand}.\n\n${campaign.instagramHashtags.join(" ")}`,`${product.title}, available from ${selectedBrand}. View the details, options and current price.${offerLine}\n\n${campaign.cta}.\n\n${campaign.instagramHashtags.join(" ")}`],
      Facebook:[`Now available from ${selectedBrand}: ${product.title}. Explore its verified details, available options and current price.${offerLine}\n\n${campaign.cta}.\n\n${campaign.facebookHashtags.join(" ")}`],
      "Instagram Story":[`Frame 1\nNEW AT ${selectedBrand.toUpperCase()}\n${product.title}\n\nFrame 2\nEXPLORE THE DETAILS\nSee available options\n\nFrame 3\n${campaign.cta.toUpperCase()}\nAvailable now`],
      Pinterest:[`${product.title} | ${selectedBrand} Style Selection\n\nSave this product for later and view verified details, available options and current pricing at ${selectedBrand}.\n\n${campaign.pinterestHashtags.join(" ")}`],
      "X (Twitter)":[`${product.title} is now available at ${selectedBrand}. Explore the details and current options → ${product.url}`],
      LinkedIn:[`${selectedBrand} presents ${product.title}: a new product launch supported by clear positioning, channel-specific creative and a consistent customer journey.`],
      TikTok:[`Wait—take a closer look at ${product.title}. ✨ Now available from ${selectedBrand}. ${campaign.cta}.\n\n${campaign.tiktokHashtags.join(" ")}`],
      Email:[`${product.title} is now at ${selectedBrand}\nA fresh product discovery is waiting.\n\nExplore the verified details, available options and current price.${offerLine}\n\n${campaign.cta} → ${product.url}`]
    };
    const options=variants[label];
    return options?.[(revision-1)%options.length]||text;
  };

  return <div className="shell"><header className="topbar"><BrandLogo className="header-logo"/><div className="badge">eSoukk AI Content Studio · Approval Mode</div></header><main>
    <section className="hero"><h1>One product.<br/>A full campaign.</h1><p>Choose an eSoukk Shopify product. The agent applies your saved brand rules and writes native copy for each platform—not duplicated captions.</p></section>
    <BrandProfilePanel initial={brandProfile} onSaved={setBrandProfile}/>
    <ProductionReadiness/>
    <ShopifyAutomation/>
    <ShopifyContactLibrary/>
    <EmailAutomation product={product} campaign={campaign}/>
    <CreativeProductionPanel/>
    <MetaPublishingPanel/>
    <ContentReviewQueue/>
    <PerformanceIntelligence/>
    <CampaignCalendar/>
    <ShopifyProductPicker selectedHandle={product?.handle} onSelect={(selected,variant)=>{setVideoVariant(variant?{url:selected.url,variant}:undefined);setBlueprintPhoto(undefined);if(variant)setTab("video");setProduct(selected);setUrl(selected.url);setCampaign(null);setBackground(undefined);setGeneratedImages([]);setGeneratedColors([]);setRevisedIndexes([]);setAiPhotoApproved(false);setPublishImage(undefined);setWhatsappPublishImage(undefined);setBlueprintScript("");setBlueprintInstructions("");setStatus(`Selected ${selected.title}. Generate new AI product creatives for every available colour below.`);setError("");window.setTimeout(()=>document.getElementById("campaign-settings")?.scrollIntoView({behavior:"smooth",block:"start"}),100);}}/>
    <CreativeAgentStudio product={product} onPlatformsChange={setCreativePlatforms}/>
    <SavedVideoAds/>
    <VideoBlueprintLab product={product} onUseBlueprint={(script,instructions,photo)=>{setBlueprintPhoto(photo&&product?{productUrl:product.url,data:photo}:undefined);setBlueprintScript(script);setBlueprintInstructions(instructions);setTab("video");setStatus("Complete UGC blueprint and AI instructions loaded. Review both in the Video tab, then generate when ready.");window.setTimeout(()=>document.querySelector(".workspace")?.scrollIntoView({behavior:"smooth",block:"start"}),100)}}/>
    <section className="panel form-panel" id="campaign-settings"><div className="field"><label>SHOPIFY PRODUCT LINK</label><input value={url} onChange={e=>{setUrl(e.target.value);setImported(false)}}/></div><div className="actions"><button type="button" className={`primary ${imported?"action-confirmed":""}`} onClick={imp} disabled={loading||importing} aria-busy={importing}><ShoppingBag size={17}/>{importing?"Importing…":imported?"Imported ✓":"Import Product"}</button></div>
      {product&&<><div className="grid grid-2 settings"><div className="field"><label>CAMPAIGN GOAL</label><select value={goal} onChange={e=>setGoal(e.target.value)}><option value="new-arrival">New arrival</option><option value="sales">Sales conversion</option><option value="awareness">Brand awareness</option><option value="engagement">Engagement</option></select></div><div className="field"><label>LANGUAGE</label><select value={language} onChange={e=>setLanguage(e.target.value)}><option>English</option><option>Arabic</option><option>Bilingual</option></select></div><div className="field"><label>VISUAL STYLE</label><select value={style} onChange={e=>setStyle(e.target.value)}><option value="minimal-luxury">Minimal luxury</option><option value="editorial">Editorial</option><option value="resort">UAE resort</option><option value="performance">Performance</option></select></div><div className="field"><label>OFFER — OPTIONAL</label><input value={offer} onChange={e=>setOffer(e.target.value)} placeholder="10% OFF with code WELCOME10"/></div><div className="field full"><label>TARGET AUDIENCE</label><input value={audience} onChange={e=>setAudience(e.target.value)}/></div></div><div className="actions"><button type="button" className="secondary" onClick={gen} disabled={loading}><Sparkles size={17}/>{loading?" Working...":" Generate Full Campaign"}</button><button type="button" className="ghost" onClick={lifestyle} disabled={loading}><WandSparkles size={17}/> Generate 4 AI Product Creatives</button></div></>}
      {product&&<VisualConceptPicker value={style as VisualStyle} onChange={setStyle} brand={selectedBrand}/>}
      {status&&<div className={`status ${loading?"working-status":""}`}>{loading&&<span className="working-spinner" aria-hidden="true"/>}<span>{status}</span>{loading&&<div className="working-progress" aria-hidden="true"><i/></div>}</div>}{error&&<div className="status error">{error}</div>}
      {product&&background&&<section className="ai-photo-review" id="ai-photo-review"><div className="review-heading"><span>MANDATORY AI PRODUCT REVIEW</span><h3>Review every available product colour</h3><p>The Shopify variants are authoritative. Confirm each AI creative has the labelled colour plus the same silhouette, neckline, construction, closures, seams, pattern, material appearance and proportions before approval.</p></div><div className="review-layout"><figure className="reference-photo"><figcaption>AUTHORITATIVE SHOPIFY PRODUCT</figcaption><img src={product.images[0]} alt={`${product.title} Shopify reference`}/></figure><div className="candidate-gallery"><div className="candidate-label">SELECTED AI-GENERATED CREATIVE{generatedColors[generatedImages.indexOf(background)]?` · ${generatedColors[generatedImages.indexOf(background)]}`:""}</div><img className="candidate-main" src={background} alt={`${product.title} selected AI campaign`}/><div className="candidate-thumbnails">{generatedImages.map((image,index)=><button type="button" key={image} className={background===image?"active":""} onClick={()=>{setBackground(image);setAiPhotoApproved(false);setPublishImage(undefined);setWhatsappPublishImage(undefined)}} aria-label={`View ${generatedColors[index]||`AI option ${index+1}`}`}><img src={image} alt={`${generatedColors[index]||`AI campaign option ${index+1}`}`}/><span>{index+1}</span>{generatedColors[index]&&<b className="color-label">{generatedColors[index]}</b>}{revisedIndexes.includes(index)&&<em>REVISED</em>}</button>)}</div></div></div><div className="review-actions"><button type="button" className="approve-photo" onClick={approveAiPhoto} disabled={loading}>Product &amp; Colour Match — Approve</button><button type="button" className="regenerate-photo" onClick={()=>setShowCorrections(true)} disabled={loading}>Product or Colour Changed — Correct</button></div>{showCorrections&&<div className="correction-request"><label htmlFor="photo-corrections">REVISION BRIEF</label><div className="correction-row"><input id="photo-corrections" name={`new-revision-${product.handle}`} autoComplete="off" autoCorrect="off" spellCheck={false} value={corrections} onChange={event=>setCorrections(event.target.value)} placeholder="Describe the mismatch and the exact colour or product details that must be restored." autoFocus/><button type="button" onClick={reviseRequestedImages} disabled={loading||!corrections.trim()}>Apply Revision Brief</button><button type="button" className="cancel-corrections" onClick={()=>{setShowCorrections(false);setCorrections("");setError("")}} disabled={loading}>Cancel</button></div><small>The Shopify product and its labelled colour remain authoritative for every correction.</small></div>}</section>}
    </section>
    {product&&<section className="workspace"><aside className="panel product-card">{product.images[0]&&<img src={product.images[0]} alt={product.title}/>}<h2>{product.title}</h2><div className="price">{price}</div><p>{product.description.slice(0,260)}{product.description.length>260?"…":""}</p><a href={product.url} target="_blank" rel="noreferrer">Open product ↗</a></aside><div className="panel output-panel">{!campaign&&tab==="video"&&(blueprintScript||selectedVariant)?<><VideoProductionStudio variant={selectedVariant} product={product} campaign={undefined} background={background} blueprintScript={blueprintScript} blueprintPhoto={blueprintPhoto?.productUrl===product.url?blueprintPhoto:undefined} blueprintInstructions={blueprintInstructions} onVideoReady={url=>{setPublishVideo(url);setStatus("Video ready for Instagram Reel, Facebook video and TikTok approval.")}}/><button type="button" className="ghost" disabled={loading} onClick={gen}>Generate campaign copy for publishing</button></>:!campaign?<div className="empty">Generate the campaign to see platform variations, creatives, video guidance and SEO.</div>:<><div className="tabs">{["copy","creatives","video","seo"].map(item=><button type="button" key={item} className={`tab ${tab===item?"active":""}`} onClick={()=>setTab(item)}>{item.toUpperCase()}</button>)}</div>
      {tab==="copy"&&<div className="copy-grid">{copyCards.map(([label,text])=><PlatformCopyCard key={label} label={label} text={revisedCopy(label,text)} revision={copyRevision[label]||0} onCreateNew={()=>{setCopyRevision(current=>({...current,[label]:(current[label]||0)+1}));setStatus(`${label} rejected. A new ${selectedBrand} version has been created; other channels were not changed.`)}}/>)}</div>}
      {tab==="copy"&&<PublishingApprovalPanel product={product} campaign={campaign} publishImage={publishImage} publishVideo={publishVideo}/>}
      {tab==="copy"&&creativePlatforms.includes("whatsapp")&&<WhatsAppApprovalPanel product={product} campaign={campaign} publishImage={whatsappPublishImage}/>}
      {tab==="creatives"&&!aiPhotoApproved&&<div className="ai-creative-required"><WandSparkles size={28}/><div><strong>AI product creative required</strong><p>Website images are reference-only and cannot be used as finished creatives. Generate AI product creatives, compare them with the Shopify reference, and approve a product-faithful option first.</p></div><button type="button" onClick={lifestyle} disabled={loading}>{loading?"Generating AI creatives…":"Generate AI Product Creatives"}</button></div>}
      {tab==="creatives"&&aiPhotoApproved&&background&&<><div className="creative-image-source ai-only"><div><strong>Approved AI-generated product creative</strong><small>The original Shopify image is used only as the locked product reference.</small></div><button type="button" onClick={()=>document.getElementById("ai-photo-review")?.scrollIntoView({behavior:"smooth",block:"center"})}>Review product match</button></div><div className="creative-grid">{creativePlatforms.map(platform=>{const format=creativeFormats[platform],select=platform==="instagram-feed"?(dataUrl:string)=>{setPublishImage(dataUrl);setStatus("Instagram Portrait selected for approval and publishing.");setTab("copy")}:platform==="pinterest"?(dataUrl:string)=>{setPublishImage(dataUrl);setStatus("Pinterest Pin creative selected for approval and publishing.");setTab("copy")}:platform==="whatsapp"?(dataUrl:string)=>{setWhatsappPublishImage(dataUrl);setStatus("WhatsApp creative selected for approval and scheduling.");setTab("copy")}:undefined;return <CreativeCanvas key={platform} label={format.label} width={format.width} height={format.height} product={product} campaign={campaign} background={background} style={style as VisualStyle} onSelectForPublishing={select} publishingLabel={platform==="whatsapp"?"Use for WhatsApp":platform==="pinterest"?"Use for Pinterest":platform==="instagram-feed"?"Use for Instagram":undefined}/>})}</div></>}
      {tab==="video"&&<VideoProductionStudio variant={selectedVariant} product={product} campaign={campaign} background={background} blueprintScript={blueprintScript} blueprintPhoto={blueprintPhoto?.productUrl===product.url?blueprintPhoto:undefined} blueprintInstructions={blueprintInstructions} onVideoReady={url=>{setPublishVideo(url);setStatus("Video ready for Instagram Reel, Facebook video and TikTok approval.")}}/>}
      {tab==="seo"&&<div className="copy-grid"><div className="copy-card"><h3>SEO Title</h3><p>{campaign.seoTitle}</p></div><div className="copy-card"><h3>Meta Description</h3><p>{campaign.metaDescription}</p></div><div className="copy-card full"><h3>Compliance Check</h3><p>{campaign.complianceNotes.map(x=>`• ${x}`).join("\n")}</p></div></div>}
    </>}</div></section>}
    <p className="footer-note">Approval mode is intentional: content is reviewed before publishing. · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></p>
  </main></div>;
}
