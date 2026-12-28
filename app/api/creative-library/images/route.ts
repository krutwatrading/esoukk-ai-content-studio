import {NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";

export async function GET(){
  const client=await createSupabaseServerClient();
  const {data:{user}}=await client.auth.getUser();
  if(!user)return NextResponse.json({error:"Sign in is required."},{status:401});
  const {data:membership}=await client.from("organization_members").select("organization_id").eq("user_id",user.id).limit(1).maybeSingle();
  if(!membership)return NextResponse.json({error:"Workspace membership is required."},{status:403});
  try{
    const bucket=createSupabaseAdminClient().storage.from("campaign-assets");
    const root=membership.organization_id;
    async function list(path:string,limit:number){
      const {data,error}=await bucket.list(path,{limit,sortBy:{column:"name",order:"desc"}});
      if(error)throw error;
      return data??[];
    }
    const parents=[root,`${root}/ai`];
    const groups=await Promise.all(parents.map(async parent=>(await list(parent,100)).filter(item=>/^\d{4}-\d{2}-\d{2}$/.test(item.name)).slice(0,30).map(item=>`${parent}/${item.name}`)));
    const images=(await Promise.all(groups.flat().map(async folder=>(await list(folder,100)).filter(file=>/\.(png|jpe?g|webp)$/i.test(file.name)).map(file=>{
      const path=`${folder}/${file.name}`;
      return {path,createdAt:file.created_at,url:bucket.getPublicUrl(path).data.publicUrl};
    })))).flat().sort((a,b)=>(b.createdAt??"").localeCompare(a.createdAt??"")).slice(0,150);
    return NextResponse.json({images},{headers:{"Cache-Control":"private, no-store"}});
  }catch{return NextResponse.json({error:"Could not load stored images."},{status:502})}
}
