import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { decryptToken } from "@/lib/token-crypto";

export const maxDuration = 60;

type Context = { organizationId?: string; actorId?: string };
const wait=(milliseconds:number)=>new Promise(resolve=>setTimeout(resolve,milliseconds));
async function authorize(request: NextRequest): Promise<Context | null> {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && request.headers.get("authorization") === `Bearer ${cronSecret}`) return {};
  const supabase = await createSupabaseServerClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: membership } = await supabase.from("organization_members").select("organization_id,role").eq("user_id", user.id).limit(1).maybeSingle();
  if (!membership || !["owner","admin","approver"].includes(membership.role)) return null;
  return { organizationId: membership.organization_id, actorId: user.id };
}

async function run(request: NextRequest) {
  const context = await authorize(request);
  if (!context) return NextResponse.json({ error: "Publishing authorization failed." }, { status: 401 });
  const admin = createSupabaseAdminClient(), now = new Date().toISOString();
  let query = admin.from("campaigns").select("id,organization_id,name,settings,scheduled_for,publish_attempts").eq("status","scheduled").lte("scheduled_for",now).is("external_post_id",null).order("scheduled_for").limit(5);
  if (context.organizationId) query = query.eq("organization_id", context.organizationId);
  const selectedCampaign=request.nextUrl.searchParams.get("campaignId");if(selectedCampaign)query=query.eq("id",selectedCampaign);
  const { data: campaigns, error: campaignError } = await query;
  if (campaignError) return NextResponse.json({ error: campaignError.message }, { status: 500 });
  const results: Array<{campaignId:string;status:string;postUrl?:string;error?:string}> = [];
  for (const campaign of campaigns || []) {
    const claimed = await admin.from("campaigns").update({ status:"publishing",publish_attempts:(campaign.publish_attempts||0)+1,publishing_error:null }).eq("id",campaign.id).eq("status","scheduled").select("id").maybeSingle();
    if (!claimed.data) continue;
    try {
      const { data: approval } = await admin.from("approvals").select("variation_id").eq("campaign_id",campaign.id).eq("decision","approved").order("created_at",{ascending:false}).limit(1).maybeSingle();
      if (!approval) throw new Error("No recorded approval was found.");
      const { data: variation } = await admin.from("campaign_variations").select("content,platform").eq("id",approval.variation_id).single();
      const requestedPlatform=String(campaign.settings?.platform||variation?.platform||"instagram");
      const platform=["whatsapp","facebook","tiktok","pinterest"].includes(requestedPlatform)?requestedPlatform:"instagram";
      const { data: connection } = await admin.from("social_connections").select("provider_account_id,encrypted_access_token").eq("organization_id",campaign.organization_id).eq("provider",platform).eq("status","active").limit(1).single();
      if(platform==="whatsapp"){
        const templateName=String(variation?.content?.template_name||""),language=String(variation?.content?.template_language||"en"),imageUrl=String(variation?.content?.image_url||campaign.settings?.image_url||"");
        if(!templateName||!connection)throw new Error("Approved WhatsApp template or active WhatsApp connection is missing.");
        const {data:contacts,error:contactsError}=await admin.from("whatsapp_contacts").select("id,phone_e164,display_name").eq("organization_id",campaign.organization_id).eq("marketing_opt_in",true).is("opted_out_at",null);
        if(contactsError)throw new Error(contactsError.message);
        if(!contacts?.length)throw new Error("No contacts with explicit WhatsApp marketing opt-in are available.");
        const accessToken=decryptToken(connection.encrypted_access_token),phoneId=connection.provider_account_id;
        const successes:Array<{contactId:string;messageId:string}>=[],failures:Array<{contactId:string;error:string}>=[];
        for(const contact of contacts){
          const components:Array<Record<string,unknown>>=[];
          if(imageUrl)components.push({type:"header",parameters:[{type:"image",image:{link:imageUrl}}]});
          components.push({type:"body",parameters:[{type:"text",text:contact.display_name||"there"}]});
          const response=await fetch(`https://graph.facebook.com/v25.0/${phoneId}/messages`,{method:"POST",headers:{Authorization:`Bearer ${accessToken}`,"Content-Type":"application/json"},body:JSON.stringify({messaging_product:"whatsapp",to:contact.phone_e164,type:"template",template:{name:templateName,language:{code:language},components}})});
          const data=await response.json();
          if(response.ok&&data.messages?.[0]?.id)successes.push({contactId:contact.id,messageId:data.messages[0].id});
          else failures.push({contactId:contact.id,error:data.error?.message||"WhatsApp send failed."});
        }
        if(!successes.length)throw new Error(failures[0]?.error||"WhatsApp campaign failed for every opted-in contact.");
        const status=failures.length?"partially_failed":"published",firstMessage=successes[0].messageId,errorMessage=failures.length?`${failures.length} of ${contacts.length} opted-in recipients failed.`:null;
        await admin.from("campaigns").update({status,published_at:new Date().toISOString(),external_post_id:firstMessage,external_post_url:null,publishing_error:errorMessage}).eq("id",campaign.id);
        await admin.from("audit_logs").insert({organization_id:campaign.organization_id,actor_id:context.actorId||null,action:"whatsapp.published",object_type:"campaign",object_id:campaign.id,metadata:{template_name:templateName,recipient_count:contacts.length,successful:successes.length,failed:failures.length}});
        results.push({campaignId:campaign.id,status,error:errorMessage||undefined});
        continue;
      }
      const caption=String(variation?.content?.caption||""),mediaType=String(variation?.content?.media_type||campaign.settings?.media_type||"image"),imageUrl=String(variation?.content?.image_url||campaign.settings?.image_url||""),videoUrl=String(variation?.content?.video_url||campaign.settings?.video_url||""),assetUrl=mediaType==="video"?videoUrl:imageUrl;
      if(!caption||!assetUrl||!connection)throw new Error(`Approved content, public ${mediaType} or ${platform === "facebook" ? "Facebook" : platform === "tiktok" ? "TikTok" : platform === "pinterest" ? "Pinterest" : "Instagram"} connection is missing.`);
      const decryptedToken=decryptToken(connection.encrypted_access_token),accountId=connection.provider_account_id;
      if(platform==="tiktok"){
        if(mediaType!=="video")throw new Error("TikTok Direct Post requires an approved video.");
        let accessToken="";try{accessToken=String(JSON.parse(decryptedToken).accessToken||"")}catch{accessToken=decryptedToken}
        if(!accessToken)throw new Error("TikTok access token is missing. Reconnect TikTok with video publishing permission.");
        const privacyLevel=String(variation?.content?.privacy_level||campaign.settings?.privacy_level||"SELF_ONLY");
        const initResponse=await fetch("https://open.tiktokapis.com/v2/post/publish/video/init/",{method:"POST",headers:{Authorization:`Bearer ${accessToken}`,"Content-Type":"application/json; charset=UTF-8"},body:JSON.stringify({post_info:{title:caption.slice(0,2200),privacy_level:privacyLevel,disable_duet:false,disable_comment:false,disable_stitch:false,video_cover_timestamp_ms:1000,brand_organic_toggle:true,is_aigc:true},source_info:{source:"PULL_FROM_URL",video_url:videoUrl}})}),init=await initResponse.json(),publishId=String(init.data?.publish_id||"");
        if(!initResponse.ok||!publishId||init.error?.code!=="ok")throw new Error(init.error?.message||"TikTok video publishing could not start.");
        let finalStatus="PROCESSING_UPLOAD";
        for(let attempt=0;attempt<15;attempt++){await wait(2000);const statusResponse=await fetch("https://open.tiktokapis.com/v2/post/publish/status/fetch/",{method:"POST",headers:{Authorization:`Bearer ${accessToken}`,"Content-Type":"application/json; charset=UTF-8"},body:JSON.stringify({publish_id:publishId})}),status=await statusResponse.json();if(!statusResponse.ok||status.error?.code!=="ok")throw new Error(status.error?.message||"TikTok post status could not be checked.");finalStatus=String(status.data?.status||finalStatus);if(finalStatus==="PUBLISH_COMPLETE")break;if(finalStatus==="FAILED")throw new Error(String(status.data?.fail_reason||"TikTok rejected the video post."))}
        const completed=finalStatus==="PUBLISH_COMPLETE",status=completed?"published":"publishing",note=completed?null:`TikTok accepted the video and is still processing it (${finalStatus}).`;
        await admin.from("campaigns").update({status,published_at:completed?new Date().toISOString():null,external_post_id:publishId,external_post_url:null,publishing_error:note}).eq("id",campaign.id);
        await admin.from("audit_logs").insert({organization_id:campaign.organization_id,actor_id:context.actorId||null,action:completed?"tiktok.published":"tiktok.submitted",object_type:"campaign",object_id:campaign.id,metadata:{publish_id:publishId,status:finalStatus,privacy_level:privacyLevel,ai_generated:true}});
        results.push({campaignId:campaign.id,status,error:note||undefined});continue;
      }
      const accessToken=decryptedToken;
      if(platform==="pinterest"){
        const boardId=String(process.env.PINTEREST_BOARD_ID||"").trim(),title=String(variation?.content?.title||campaign.name),description=String(variation?.content?.description||caption),link=String(variation?.content?.product_url||"");
        if(!boardId)throw new Error("PINTEREST_BOARD_ID is not configured.");
        const publishResponse=await fetch("https://api.pinterest.com/v5/pins",{method:"POST",headers:{Authorization:`Bearer ${accessToken}`,"Content-Type":"application/json"},body:JSON.stringify({board_id:boardId,title:title.slice(0,100),description:description.slice(0,500),link:link||undefined,media_source:{source_type:"image_url",url:imageUrl}})});
        const published=await publishResponse.json();
        if(!publishResponse.ok||!published.id)throw new Error(published.message||published.error?.message||"Pinterest publishing failed.");
        const pinId=String(published.id),postUrl=`https://www.pinterest.com/pin/${pinId}/`;
        await admin.from("campaigns").update({status:"published",published_at:new Date().toISOString(),external_post_id:pinId,external_post_url:postUrl,publishing_error:null}).eq("id",campaign.id);
        await admin.from("audit_logs").insert({organization_id:campaign.organization_id,actor_id:context.actorId||null,action:"pinterest.published",object_type:"campaign",object_id:campaign.id,metadata:{pinterest_pin_id:pinId,board_id:boardId,post_url:postUrl}});
        results.push({campaignId:campaign.id,status:"published",postUrl});
        continue;
      }
      if(platform==="facebook"){
        const endpoint=mediaType==="video"?"videos":"photos",parameters:Record<string,string>=mediaType==="video"?{file_url:videoUrl,description:caption,published:"true",access_token:accessToken}:{url:imageUrl,message:caption,published:"true",access_token:accessToken};
        const publishResponse=await fetch(`https://graph.facebook.com/v25.0/${encodeURIComponent(accountId)}/${endpoint}`,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(parameters)});
        const published=await publishResponse.json();
        if(!publishResponse.ok||(!published.post_id&&!published.id))throw new Error(published.error?.message||"Facebook publishing failed.");
        const postId=String(published.post_id||published.id),postUrl=`https://www.facebook.com/${postId}`;
        await admin.from("campaigns").update({status:"published",published_at:new Date().toISOString(),external_post_id:postId,external_post_url:postUrl,publishing_error:null}).eq("id",campaign.id);
        await admin.from("audit_logs").insert({organization_id:campaign.organization_id,actor_id:context.actorId||null,action:"facebook.published",object_type:"campaign",object_id:campaign.id,metadata:{facebook_post_id:postId,post_url:postUrl}});
        results.push({campaignId:campaign.id,status:"published",postUrl});
        continue;
      }
      const instagramParameters:Record<string,string>=mediaType==="video"?{media_type:"REELS",video_url:videoUrl,caption,share_to_feed:"true",access_token:accessToken}:{image_url:imageUrl,caption,access_token:accessToken};
      const createResponse=await fetch(`https://graph.instagram.com/v25.0/${accountId}/media`,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(instagramParameters)});
      const container=await createResponse.json();if(!createResponse.ok||!container.id)throw new Error(container.error?.message||"Instagram media container creation failed.");
      let ready=false;
      for(let attempt=0;attempt<(mediaType==="video"?25:12);attempt++){
        const statusResponse=await fetch(`https://graph.instagram.com/v25.0/${container.id}?fields=status_code,status&access_token=${encodeURIComponent(accessToken)}`),statusData=await statusResponse.json();
        if(!statusResponse.ok)throw new Error(statusData.error?.message||"Instagram media processing status could not be checked.");
        if(statusData.status_code==="FINISHED"){ready=true;break}
        if(statusData.status_code==="ERROR"||statusData.status_code==="EXPIRED")throw new Error(statusData.status||`Instagram media processing ${String(statusData.status_code).toLowerCase()}.`);
        await wait(mediaType==="video"?2000:1500);
      }
      if(!ready)throw new Error(`Instagram is still processing this ${mediaType}. Use Retry publishing in a moment.`);
      const publishResponse=await fetch(`https://graph.instagram.com/v25.0/${accountId}/media_publish`,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({creation_id:container.id,access_token:accessToken})});
      const published=await publishResponse.json();if(!publishResponse.ok||!published.id)throw new Error(published.error?.message||"Instagram publishing failed.");
      const permalinkResponse=await fetch(`https://graph.instagram.com/v25.0/${published.id}?fields=permalink&access_token=${encodeURIComponent(accessToken)}`),permalinkData=await permalinkResponse.json(),postUrl=permalinkData.permalink||null;
      await admin.from("campaigns").update({status:"published",published_at:new Date().toISOString(),external_post_id:String(published.id),external_post_url:postUrl,publishing_error:null}).eq("id",campaign.id);
      await admin.from("audit_logs").insert({organization_id:campaign.organization_id,actor_id:context.actorId||null,action:"instagram.published",object_type:"campaign",object_id:campaign.id,metadata:{instagram_media_id:published.id,permalink:postUrl}});
      results.push({campaignId:campaign.id,status:"published",postUrl:postUrl||undefined});
    } catch(error) {
      const message=error instanceof Error?error.message:"Campaign publishing failed.";
      await admin.from("campaigns").update({status:"partially_failed",publishing_error:message}).eq("id",campaign.id);
      results.push({campaignId:campaign.id,status:"failed",error:message});
    }
  }
  return NextResponse.json({processed:results.length,results});
}
export async function POST(request:NextRequest){return run(request)}
export async function GET(request:NextRequest){return run(request)}
