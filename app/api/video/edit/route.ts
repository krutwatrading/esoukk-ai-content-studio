import {randomUUID} from "node:crypto";
import {NextResponse} from "next/server";
import {enforceRateLimit} from "@/lib/rate-limit";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {cutSection,replaceSection} from "@/lib/video-section";
import {savedVideoBucket} from "@/lib/saved-video-ads";

export const maxDuration=120;

const bucketName="creative-edit-inputs";
const manifestBucketName="creative-edit-jobs";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export async function POST(request:Request){
  const body=await request.json().catch(()=>null);
  const upload=body?.action==="upload";
  const finish=body?.action==="finish";
  const replace=body?.action==="replace";
  const access=await enforceRateLimit(upload?"video-edit-upload":finish?"video-edit-status":"video-edit",upload?20:finish?240:6,3600);
  if(access.response)return access.response;
  if(body?.authorized!==true)return NextResponse.json({error:"Confirm you have permission to edit this video."},{status:400});
  const secret=process.env.RUNWAYML_API_SECRET;
  if(!secret&&!replace&&!upload)return NextResponse.json({error:"Runway is not configured."},{status:503});
  const storage=createSupabaseAdminClient().storage;
  const bucket=storage.from(bucketName);
  const manifests=storage.from(manifestBucketName);
  const owner=access.user.id;
  const base="https://api.dev.runwayml.com/v1";
  const headers={Authorization:`Bearer ${secret}`,"X-Runway-Version":"2024-11-06","Content-Type":"application/json"};
  try{
    if(replace){
      const {uploadId,replacementId,start,end}=body;
      if(!uuid.test(String(uploadId))||!uuid.test(String(replacementId))||typeof start!=="number"||typeof end!=="number"||!(start>=0&&end<=30&&end-start>=1)){
        return NextResponse.json({error:"Choose a valid section and upload both MP4 files."},{status:400});
      }
      const sign=async(id:string)=>{
        const {data,error}=await bucket.createSignedUrl(`${owner}/${id}.mp4`,600);
        if(error)throw error;
        return data.signedUrl;
      };
      const output=await replaceSection(await sign(uploadId),await sign(replacementId),start,end);
      const name="saved-video-ads";
      if(!(await storage.getBucket(name)).data){
        const created=await storage.createBucket(name,{public:false,allowedMimeTypes:["video/mp4"]});
        if(created.error&&!(await storage.getBucket(name)).data)throw created.error;
      }
      const id=randomUUID();
      const saved=await savedVideoBucket().upload(`${owner}/${id}.mp4`,output,{contentType:"video/mp4"});
      if(saved.error)throw saved.error;
      return NextResponse.json({id});
    }
    if(finish){
      const id=String(body.id);
      if(!uuid.test(id))return NextResponse.json({error:"Invalid edit ID."},{status:400});
      const path=`${owner}/${id}.mp4`;
      const saved=savedVideoBucket();
      if((await saved.createSignedUrl(path,60)).data?.signedUrl)return NextResponse.json({status:"completed"});
      const manifest=await manifests.download(`${owner}/${id}.json`);
      if(!manifest.data)return NextResponse.json({error:"Saved edit details were not found."},{status:404});
      const {uploadId,start,end}=JSON.parse(await manifest.data.text());
      const response=await fetch(`${base}/tasks/${id}`,{headers,cache:"no-store"});
      const task=await response.json();
      if(!response.ok)throw new Error("Runway status lookup failed.");
      if(task.status==="FAILED"||task.status==="CANCELED")return NextResponse.json({status:"failed",error:task.failure});
      if(task.status!=="SUCCEEDED")return NextResponse.json({status:"processing"});
      if(!task.output?.[0])throw new Error("Runway returned no output.");
      const {data}=await bucket.createSignedUrl(`${owner}/${uploadId}.mp4`,600);
      if(!data)throw new Error("Original clip not found.");
      const output=await replaceSection(data.signedUrl,task.output[0],start,end);
      const name="saved-video-ads";
      if(!(await storage.getBucket(name)).data){
        const created=await storage.createBucket(name,{public:false,allowedMimeTypes:["video/mp4"]});
        if(created.error&&!(await storage.getBucket(name)).data)throw created.error;
      }
      const result=await saved.upload(path,output,{contentType:"video/mp4",upsert:false});
      if(result.error&&!(await saved.createSignedUrl(path,60)).data?.signedUrl)throw result.error;
      return NextResponse.json({status:"completed"});
    }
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
    const section=body.section===true;
    const {start,end}=body;
    let videoUri=data.signedUrl;
    if(section){
      if(typeof start!=="number"||typeof end!=="number"||!(start>=0&&end<=30&&end-start>=3&&end-start<=9)){
        return NextResponse.json({error:"Choose a section between 3 and 9 seconds."},{status:400});
      }
      if(!(await storage.getBucket(manifestBucketName)).data){
        const created=await storage.createBucket(manifestBucketName,{public:false,allowedMimeTypes:["application/json"]});
        if(created.error&&!(await storage.getBucket(manifestBucketName)).data)throw created.error;
      }
      const path=`${owner}/${randomUUID()}.mp4`;
      const cut=await cutSection(videoUri,start,end);
      const result=await bucket.upload(path,cut,{contentType:"video/mp4"});
      if(result.error)throw result.error;
      const signed=await bucket.createSignedUrl(path,3600);
      if(!signed.data)throw signed.error;
      videoUri=signed.data.signedUrl;
    }
    const promptText=`Apply only this correction to the source video. Keep the original framing, timing, camera and setting. Do not add music. ${image?"Replace only the visible target garment with the exact garment in the supplied KAVIA product photo. Match its colour, cut, seams, closures, and visible branding. Keep the same person, pose, movement, and other clothing. Ignore the reference photo background. ":""}Correction: ${instructions}`;
    const response=await fetch(`${base}/video_to_video`,{
      method:"POST",headers,
      body:JSON.stringify(section?{model:"gemini_omni_flash_1.2",videoUri,promptText,mode:"edit",duration:"auto",resolution:"720p",...(image?{references:[{uri:image}]}:{})}:{model:"aleph2",videoUri,promptText,...(image?{keyframes:[{uri:image,seconds}]}:{})})
    });
    const task=await response.json().catch(()=>null);
    if(!response.ok||typeof task?.id!=="string")return NextResponse.json({error:typeof task?.error==="string"?task.error:"Runway could not start the edit."},{status:response.ok?502:response.status});
    if(section){
      const manifest=await manifests.upload(`${owner}/${task.id}.json`,Buffer.from(JSON.stringify({uploadId:body.uploadId,start,end})),{contentType:"application/json"});
      if(manifest.error)throw manifest.error;
    }
    return NextResponse.json({id:task.id});
  }catch(error){
    console.error("Creative edit error",error);
    return NextResponse.json({error:"Could not prepare the edit. Check the input and try again."},{status:502});
  }
}
