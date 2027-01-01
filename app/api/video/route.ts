import { NextRequest, NextResponse } from "next/server";
import {creativeProductName} from "@/lib/creative-product-name";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { productBrandLabel } from "@/lib/product-brand";

export const runtime = "nodejs";
export const maxDuration = 60;
const RUNWAY_API = "https://api.dev.runwayml.com/v1";
const RUNWAY_VERSION = "2024-11-06";

async function authorized() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

function runwayError(raw: string, status: number) {
  if (!raw) return `Runway returned HTTP ${status} with an empty response.`;
  try {
    const data = JSON.parse(raw) as { error?: unknown; message?: string; errors?: unknown };
    if (typeof data.error === "string") return data.error;
    if (data.error && typeof data.error === "object" && "message" in data.error && typeof data.error.message === "string") return data.error.message;
    if (data.errors) return `${data.message || "Runway validation failed"}: ${JSON.stringify(data.errors)}`;
    return data.message || `Runway returned HTTP ${status}.`;
  } catch {
    return `Runway returned unreadable data (HTTP ${status}).`;
  }
}

export async function POST(request: NextRequest) {
  const access = await enforceRateLimit("runway-video", 6, 3600);
  if (access.response) return access.response;
  if (!await authorized()) return NextResponse.json({ error: "Sign in is required." }, { status: 401 });
  const secret = process.env.RUNWAYML_API_SECRET;
  if (!secret) return NextResponse.json({ error: "RUNWAYML_API_SECRET is required for Runway video generation." }, { status: 503 });
  try {
    const body = await request.json();
    const product = body.product || {};
    const campaign = body.campaign || {};
    const script = String(body.script || "").trim();
    const creativeInstructions = String(body.creativeInstructions || "").trim().slice(0, 2000);
    const imageUrl = String(body.imageUrl || "").trim();
    const extraImageUrl=typeof body.extraImageUrl==="string"?body.extraImageUrl.trim():"";
    if(extraImageUrl&&(extraImageUrl.length>850000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(extraImageUrl)))return NextResponse.json({error:"Invalid second reference photo."},{status:400});
    const quality = body.quality === "720p" ? "720p" : "480p";
    const characterScene=body.mode==="character-scene";
    const refs:unknown[]=characterScene&&Array.isArray(body.productReferences)?body.productReferences:[];
    const duration=characterScene&&[5,10,15,25].includes(body.duration)?Number(body.duration):25;
    if(characterScene&&(body.authorized!==true||imageUrl.length>1400000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(imageUrl)||extraImageUrl||refs.length>9||refs.some(ref=>typeof ref!=="string"||ref.length>240000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(ref)))){
      return NextResponse.json({error:"Use an authorized character sheet and up to nine product photos prepared by Studio."},{status:400});
    }
    if (!script || !imageUrl) return NextResponse.json({ error: "A selected script and product image are required." }, { status: 400 });
    if (!/^https?:\/\//i.test(imageUrl) && !/^data:image\/(?:png|jpeg|webp);base64,/i.test(imageUrl)) return NextResponse.json({ error: "The selected reference image must be a public image URL or PNG, JPEG, or WebP upload." }, { status: 400 });

    const price = Number(product.price) > 0 ? `${String(product.currency || "AED")} ${Number(product.price).toFixed(2)}` : "";
    const compareAt = Number(product.compareAtPrice) > Number(product.price) ? `${String(product.currency || "AED")} ${Number(product.compareAtPrice).toFixed(2)}` : "";
    const availableVariants = Array.isArray(product.variants) ? product.variants.filter((variant: { available?: boolean }) => variant.available).map((variant: { title?: string }) => variant.title).filter(Boolean).slice(0, 8) : [];
    const brand = productBrandLabel(product);
    const promptText = characterScene
      ? `Use image 1 as the sheet for one consistent character. Do not show its layout or panels. ${refs.length?"Use the remaining images as exact product references; they take precedence over the sheet for colour, garment construction, and branding. Do not copy their backgrounds. ":"Preserve the character's wardrobe. "}No split screen or music. Scene: ${script}`
      : [
      extraImageUrl?"Use both images as references for the same product. The first determines the product and colour; the second provides another view or detail. Do not blend variants or copy the photo backgrounds.":"",
      body.useVariantPhoto === true ? "Inspect the uploaded photo and isolate the product visually. The model wears that exact variant: match its colour, pattern, shape, seams, closures, proportions and branding. Ignore the photo's background, person, props, lighting and surroundings. Create a new setting from the creative directions. Do not copy the photo as a scene or substitute the product." : "",
      "25-second vertical 9:16 direct-response product ad for Instagram Reels and TikTok with synchronized native audio.",
      `This is exclusively a ${brand} campaign. Use only the ${brand} brand name; never mention or display the other store brand.`,
      creativeInstructions ? `USER CREATIVE DIRECTIONS — follow unless they conflict with product accuracy or safety: ${creativeInstructions.slice(0, 180)}.` : "",
      `Follow this UGC scene blueprint and spoken narration naturally within 25 seconds: ${script.slice(0, 440)}.`,
      `End with the spoken CTA: ${String(campaign.cta || "Shop now")}.`,
      "Pacing: 0-3s scroll-stopping product hook; 3-8s aspirational use context; 8-15s dynamic verified-detail close-ups; 15-21s believable lifestyle desire; 21-25s clean hero reveal and CTA.",
      "Preserve the reference product's exact shape, colour, construction, proportions and branding. Premium energetic camera motion, realistic interaction, clean match cuts, mobile-first framing.",
      "No slideshow, static poster, text cards, generic montage, invented claims, testimonials, discounts, scarcity, medical or performance claims.",
      `Product: ${creativeProductName(String(product.title || ""),product.productType)}; category: ${String(product.productType || "")}; price: ${price || "not stated"}; details: ${String(product.description || "").slice(0, 240)}.`,
      compareAt ? `Verified compare-at price: ${compareAt}.` : "",
      body.useVariantPhoto !== true && availableVariants.length ? `Options: ${availableVariants.join(", ")}.` : "",
    ].filter(Boolean).join(" ").slice(0, 1000);
    if(characterScene&&promptText.length>20000)return NextResponse.json({error:"This scene plus the reference directions exceeds Runway’s 20,000-character limit. Shorten the prompt or split it into separate scenes."},{status:400});

    const response = await fetch(`${RUNWAY_API}/image_to_video`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json", "X-Runway-Version": RUNWAY_VERSION },
      body: JSON.stringify({ model: "wan3", promptImage: [imageUrl,...(characterScene?refs:extraImageUrl?[extraImageUrl]:[])].map(uri=>({uri})), promptText, ratio: quality === "720p" ? "720:1280" : "480:832", duration, audio: !characterScene }),
    });
    const raw = await response.text();
    if (!response.ok) return NextResponse.json({ error: runwayError(raw, response.status) }, { status: response.status >= 500 ? 502 : response.status });
    const data = JSON.parse(raw) as { id?: string };
    if (!data.id) return NextResponse.json({ error: "Runway accepted the request but did not return a task ID." }, { status: 502 });
    return NextResponse.json({ id: data.id, status: "queued", progress: 0 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Runway video generation failed." }, { status: 400 });
  }
}
