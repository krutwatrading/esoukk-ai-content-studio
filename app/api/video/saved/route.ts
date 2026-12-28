import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {savedVideoBucket} from "@/lib/saved-video-ads";

export async function GET(){
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user)return NextResponse.json({error:"Sign in is required."},{status:401});
  const {data,error}=await savedVideoBucket().list(user.id,{limit:100,sortBy:{column:"created_at",order:"desc"}});
  if(error&&!/bucket not found/i.test(error.message))return NextResponse.json({error:"Could not load saved ads."},{status:502});
  return NextResponse.json({ads:(data??[]).filter(file=>/^[0-9a-f-]{20,}\.mp4$/i.test(file.name)).map(file=>({id:file.name.slice(0,-4),createdAt:file.created_at}))});
}
