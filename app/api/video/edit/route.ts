import {randomUUID} from "node:crypto";
import {NextResponse} from "next/server";
import {enforceRateLimit} from "@/lib/rate-limit";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";

const bucketName="creative-edit-inputs";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export async function POST(request:Request){
  const body=await request.json().catch(()=>null);
  const upload=body?.action==="upload";
  const access=await enforceRateLimit(upload?"video-edit-upload":"video-edit",upload?20:6,3600);
  if(access.response)return access.response;
  if(body?.authorized!==true)return NextResponse.json({error:"Confirm you have permission to edit this video."},{status:400});
  const secret=process.env.RUNWAYML_API_SECRET;
  if(!secret)return NextResponse.json({error:"Runway is not configured."},{status:503});
  const storage=createSupabaseAdminClient().storage;
  const bucket=storage.from(bucketName);
  try{
    if(upload){
      if(!(await storage.getBucket(bucketName)).data){
        const created=await storage.createBucket(bucketName,{public:false,fileSizeLimit:32*1024*1024,allowedMimeTypes:["video/mp4"]});
        if(created.error&&!(await storage.getBucket(bucketName)).data)throw created.error;
      }
      const uploadId=randomUUID();
      const {data,error}=await bucket.createSignedUploadUrl(`${access.user.id}/${uploadId}.mp4`);
      if(error)throw error;
      return NextResponse.json({uploadId,path:data.path,token:data.token,bucket:bucketName});
    }
    const instructions=typeof body?.instructions==="string"?body.instructions.trim():"";
    const image=body?.image;
    const seconds=body?.keyframeSeconds;
    if(body?.action!=="edit"||!uuid.test(String(body.uploadId))||!instructions||instructions.length>2000||
      (image&&(typeof image!=="string"||image.length>2800000||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)||typeof seconds!=="number"||!Number.isFinite(seconds)||seconds<0||seconds>30))){
      return NextResponse.json({error:"Upload a source clip and enter valid edit instructions."},{status:400});
    }
    const {data,error}=await bucket.createSignedUrl(`${access.user.id}/${body.uploadId}.mp4`,3600);
    if(error)throw error;
    const response=await fetch("https://api.dev.runwayml.com/v1/video_to_video",{
      method:"POST",headers:{Authorization:`Bearer ${secret}`,"X-Runway-Version":"2024-11-06","Content-Type":"application/json"},
      body:JSON.stringify({model:"aleph2",videoUri:data.signedUrl,promptText:`Apply only the requested correction to this source video. Preserve its original duration, aspect ratio, framing, cut timing, camera motion, lighting, setting, and other subjects wherever unaffected. Do not add music. ${image?"Use the guidance image for the replacement product only; do not copy its background or people. ":""}Correction: ${instructions}`,...(image?{keyframes:[{uri:image,seconds}]}:{})})
    });
    const task=await response.json().catch(()=>null);
    if(!response.ok||typeof task?.id!=="string")return NextResponse.json({error:typeof task?.error==="string"?task.error:"Runway could not start the edit."},{status:response.ok?502:response.status});
    return NextResponse.json({id:task.id});
  }catch(error){
    console.error("Creative edit error",error);
    return NextResponse.json({error:"Could not prepare the edit. Check the input and try again."},{status:502});
  }
}
