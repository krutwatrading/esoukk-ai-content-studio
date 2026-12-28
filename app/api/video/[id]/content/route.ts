import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { savedVideoBucket } from "@/lib/saved-video-ads";

export const runtime = "nodejs";
export const maxDuration = 60;
const RUNWAY_API = "https://api.dev.runwayml.com/v1";
type RunwayTask = { status?: string; output?: string[]; failure?: string };

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in is required." }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{20,}$/i.test(id)) return NextResponse.json({ error: "Invalid Runway video task." }, { status: 400 });
  const archived=await savedVideoBucket().createSignedUrl(`${user.id}/${id}.mp4`,300,request.nextUrl.searchParams.has("download")?{download:`${id}.mp4`}:undefined);
  return streamVideo(request,id,archived.data?.signedUrl);
}

async function streamVideo(request:NextRequest,id:string,savedUrl?:string){
  let url=savedUrl;
  if(!url){
  const secret = process.env.RUNWAYML_API_SECRET;
  if (!secret) return NextResponse.json({ error: "RUNWAYML_API_SECRET is required." }, { status: 503 });
  const taskResponse = await fetch(`${RUNWAY_API}/tasks/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${secret}`, "X-Runway-Version": "2024-11-06" }, cache: "no-store" });
  const task = await taskResponse.json().catch(() => ({})) as RunwayTask;
  if (!taskResponse.ok) return NextResponse.json({ error: task.failure || "Runway video lookup failed." }, { status: taskResponse.status >= 500 ? 502 : taskResponse.status });
  if (task.status !== "SUCCEEDED" || !task.output?.[0]) return NextResponse.json({ error: "The Runway video is not ready for download." }, { status: 409 });
  url=task.output[0];
  }
  const range = request.headers.get("range");
  const videoResponse = await fetch(url, { headers: range ? { Range: range } : undefined, cache: "no-store" });
  if (!videoResponse.ok || !videoResponse.body) return NextResponse.json({ error: "The generated Runway video could not be downloaded." }, { status: 502 });
  const headers = new Headers({ "Content-Type": videoResponse.headers.get("content-type") || "video/mp4", "Cache-Control": "private, no-store", "Content-Disposition": `inline; filename="${id}.mp4"`, "Accept-Ranges": videoResponse.headers.get("accept-ranges") || "bytes" });
  for (const name of ["content-length", "content-range", "etag", "last-modified"]) {
    const value = videoResponse.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new NextResponse(videoResponse.body, { status: videoResponse.status, headers });
}
