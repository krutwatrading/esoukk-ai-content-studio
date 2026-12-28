import {NextRequest,NextResponse} from "next/server";
import OpenAI from "openai";
import {z} from "zod";
import {enforceRateLimit} from "@/lib/rate-limit";
import {openAITextModel} from "@/lib/openai-models";
import {productBrandLabel} from "@/lib/product-brand";
import type {ProductData,VideoBlueprint} from "@/lib/types";

export const runtime="nodejs";
export const maxDuration=60;
const requestSchema=z.object({sourceUrl:z.string().url().optional().or(z.literal("")),transcript:z.string().max(12000).optional().default(""),sceneNotes:z.string().max(8000).optional().default(""),creativeInstructions:z.string().max(2000).optional().default(""),frames:z.array(z.string().regex(/^data:image\/(?:jpeg|png|webp);base64,/)).max(8).optional().default([]),durationSeconds:z.number().min(3).max(300).optional().default(25),productPhoto:z.string().max(2800000).regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/).optional(),product:z.custom<ProductData>()});

function fallback(product:ProductData,duration:number,transcript:string,hasFrames:boolean,creativeInstructions:string):VideoBlueprint{
  const brand=productBrandLabel(product),segment=Math.max(3,Math.round(duration/5));
  const dialogue=transcript.trim()?"Use the supplied transcript only as a pacing reference; rewrite every line for the selected product.":`Show why ${product.title} belongs in the customer's day.`;
  return {title:`${product.title} · original product-video blueprint`,sourceSummary:`A ${duration}-second reference-led structure${hasFrames?" based on sampled scene frames":""}. The source is treated as inspiration, not copied.`,hookStrategy:"Open with a clear product-led tension or visual interruption, then answer it immediately.",originalHook:`This is the detail that changes how ${product.title} fits into your day.`,scenes:[
    {time:`0–${segment}s`,purpose:"Hook",visual:"Start on a close product detail, then reveal the full item with fast, clean movement.",dialogue:`Look closely—${product.title} has a detail worth seeing.`,overlay:product.title,productDirection:"Keep the exact product colour, shape, construction and branding visible."},
    {time:`${segment}–${segment*2}s`,purpose:"Context",visual:"Move into a believable everyday use setting that fits the product category.",dialogue,overlay:"SEE THE DETAILS",productDirection:"Do not redesign, recolour or add features to the product."},
    {time:`${segment*2}–${segment*3}s`,purpose:"Proof",visual:"Use two close-ups of verified product details from the Shopify listing.",dialogue:"Here is what you can verify before choosing.",overlay:"VERIFIED PRODUCT DETAILS",productDirection:"Only show details supported by the Shopify product data."},
    {time:`${segment*3}–${segment*4}s`,purpose:"Desire",visual:"Show a natural interaction with the product and a clean transition back to the hero angle.",dialogue:`See ${product.title} in a real styling moment.`,overlay:"AVAILABLE NOW",productDirection:"Product remains the visual focus; no competing logos."},
    {time:`${segment*4}–${duration}s`,purpose:"CTA",visual:"End on a stable product hero shot with the correct store identity.",dialogue:`View ${product.title} from ${brand}.`,overlay:`SHOP ${brand.toUpperCase()}`,productDirection:`Show only ${brand} branding and the selected product.`}
  ],soundtrackDirection:"Create an original, properly licensed rhythm bed. Do not copy music or identifiable audio from the reference.",productionNotes:["Match the reference's broad pacing and marketing function, not its protected dialogue, music, creator identity or distinctive scene expression.","Use uploaded frames only to understand sequence and camera rhythm.",creativeInstructions.trim()?`User direction: ${creativeInstructions.trim()}`:"Follow the approved brand and product direction.","Confirm product fidelity before publishing."],finalScript:`Look closely—${product.title} has a detail worth seeing. Here is what you can verify before choosing. See it in a real styling moment. View ${product.title} from ${brand}.`,complianceNotes:["Built-in blueprint used because paid visual analysis was unavailable.","The remake must be original and must not impersonate the source creator."]};
}

export async function POST(request:NextRequest){
  const access=await enforceRateLimit("video-blueprint",10,3600);if(access.response)return access.response;
  try{
    const parsed=requestSchema.parse(await request.json()),{product,durationSeconds,transcript,sceneNotes,creativeInstructions,frames}=parsed;
    if(!product?.title||!product?.url)return NextResponse.json({error:"Select a Shopify product first."},{status:400,headers:access.headers});
    if(!transcript.trim()&&!sceneNotes.trim()&&!frames.length)return NextResponse.json({error:"Upload a source MP4, paste its transcript, or add scene notes before analysis."},{status:400,headers:access.headers});
    const builtIn=fallback(product,durationSeconds,transcript,frames.length>0,creativeInstructions);
    if(!process.env.OPENAI_API_KEY)return NextResponse.json({blueprint:builtIn,mode:"built-in"},{headers:access.headers});
    const brand=productBrandLabel(product),client=new OpenAI({apiKey:process.env.OPENAI_API_KEY});
    const prompt=`You are a senior short-form video strategist. Analyse the supplied sampled frames, transcript and notes as a reference, then create a NEW, ORIGINAL ${durationSeconds}-second product video blueprint for ${brand}.

Copyright and identity rules: preserve only abstract marketing structure, pacing, camera-function and hook mechanics. Do not reproduce exact dialogue, music, creator identity, signature gestures, distinctive scene expression, watermarks or third-party branding. Do not impersonate the source creator. Rewrite all dialogue. Use only verified product facts; never invent benefits or claims. Keep the selected product's exact shape, colour, construction and branding unchanged.

Return valid JSON only with: title, sourceSummary, hookStrategy, originalHook, scenes (array of time, purpose, visual, dialogue, overlay, productDirection), soundtrackDirection, productionNotes (array), finalScript, complianceNotes (array).

Selected product: ${JSON.stringify(product)}
Source URL for attribution only: ${parsed.sourceUrl||"not supplied"}
Transcript: ${transcript||"not supplied"}
Scene notes: ${sceneNotes||"not supplied"}
User's creative instructions: ${creativeInstructions||"not supplied"}`;
    try{
      const content:Array<{type:"input_text";text:string}|{type:"input_image";image_url:string;detail:"low"}>=[{type:"input_text",text:prompt},...frames.map(image_url=>({type:"input_image" as const,image_url,detail:"low" as const}))];
      if(parsed.productPhoto) content.push(
        {type:"input_text",text:"The next image is the actual replacement product, not a source-video frame. Inspect its colour, pattern, shape and construction. Write the new blueprint for that exact product. Ignore the photo's people, props and background."},
        {type:"input_image",image_url:parsed.productPhoto,detail:"low"}
      );
      const result=await client.responses.create({model:openAITextModel(),input:[{role:"user",content}]});
      const cleaned=result.output_text.trim().replace(/^```json\s*/i,"").replace(/\s*```$/,"");
      const blueprint=JSON.parse(cleaned) as VideoBlueprint;
      if(!Array.isArray(blueprint.scenes)||!blueprint.finalScript)throw new Error("Incomplete blueprint response.");
      return NextResponse.json({blueprint,mode:"ai"},{headers:access.headers});
    }catch(error){console.warn("Visual blueprint analysis unavailable; using built-in planner.",error);return NextResponse.json({blueprint:builtIn,mode:"built-in",warning:"Paid visual analysis was unavailable, so an original product-safe blueprint was created from the supplied text and timing."},{headers:access.headers});}
  }catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Unable to analyse the video reference."},{status:400,headers:access.headers})}
}
