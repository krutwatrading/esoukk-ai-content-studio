import {createSupabaseAdminClient} from "@/lib/supabase/admin";

const bucketName="saved-video-ads";
export function savedVideoBucket(){return createSupabaseAdminClient().storage.from(bucketName)}
export async function archiveVideoAd(userId:string,id:string,output:string){
  const storage=createSupabaseAdminClient().storage;
  const bucket=storage.from(bucketName);
  const path=`${userId}/${id}.mp4`;
  if((await bucket.createSignedUrl(path,60)).data?.signedUrl)return;
  const existing=await storage.getBucket(bucketName);
  if(!existing.data){
    const created=await storage.createBucket(bucketName,{public:false,allowedMimeTypes:["video/mp4"]});
    if(created.error&&!(await storage.getBucket(bucketName)).data)throw created.error;
  }
  const response=await fetch(output,{cache:"no-store"});
  if(!response.ok)throw new Error("Could not copy the completed video from Runway.");
  const blob=await response.blob();
  if(!blob.size)throw new Error("Runway returned an empty video.");
  const saved=await bucket.upload(path,blob,{contentType:"video/mp4",upsert:false});
  if(saved.error&&!(await bucket.createSignedUrl(path,60)).data?.signedUrl)throw saved.error;
}
