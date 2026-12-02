import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { error } = await supabase.from("operational_checks").select("check_key").limit(1);
    if (error) throw error;

    return NextResponse.json({ status: "ok", checkedAt: new Date().toISOString() });
  } catch (error) {
    console.error("Database keep-alive failed", error);
    return NextResponse.json({ error: "Database keep-alive failed" }, { status: 503 });
  }
}
