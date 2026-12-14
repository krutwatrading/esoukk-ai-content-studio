import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import OpenAI, { toFile } from "openai";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { openAITextModel } from "@/lib/openai-models";

const directions: Record<string, string> = {
  luxury: "luxury UAE fashion editorial in refined architecture, warm champagne light",
  minimal: "minimal high-fashion studio with sculptural ivory set",
  studio: "polished commercial fashion studio, confident full-body pose",
  summer: "sunlit resort campaign, upscale summer setting",
  "uae-lifestyle": "modern Dubai lifestyle editorial, sophisticated UAE styling",
  gym: "premium fitness campaign in a modern wellness studio",
  casual: "elevated everyday street-style campaign",
  resort: "five-star UAE resort editorial, golden-hour luxury",
  "premium-black": "dramatic black fashion editorial, controlled rim lighting",
  editorial: "bold international fashion-magazine editorial",
};

export const maxDuration = 300;

async function downloadImage(url: string, name: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Unable to download ${name}.`);
  const type = response.headers.get("content-type") || "image/jpeg";
  const extension = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
  return toFile(Buffer.from(await response.arrayBuffer()), `${name}.${extension}`, { type });
}

async function uploadGeneratedImage(organizationId: string, image: string) {
  const admin = createSupabaseAdminClient();
  const path = `${organizationId}/ai/${new Date().toISOString().slice(0, 10)}/${randomUUID()}.png`;
  const { error } = await admin.storage.from("campaign-assets").upload(path, Buffer.from(image, "base64"), {
    contentType: "image/png",
    upsert: false,
  });
  if (error) throw error;
  return admin.storage.from("campaign-assets").getPublicUrl(path).data.publicUrl;
}

type RevisionJob = { index: number; instruction: string };
type ColorVariant = { name: string; referenceImage?: string };

async function planRevisions(client: OpenAI, brief: string, imageTotal: number, selectedIndex: number): Promise<RevisionJob[]> {
  const response = await client.responses.create({
    model: openAITextModel(),
    input: `You are an expert creative director converting a client's natural-language revision brief into image-editing jobs.
There are ${imageTotal} existing image options, numbered 1 to ${imageTotal}. The currently selected image is ${selectedIndex + 1}.
Client brief: ${brief.slice(0, 1600)}

Interpret intent, not keywords:
- A brief may request one revision containing several changes, or several distinct image variants.
- "warmer lighting and a road background" is normally one job with two changes.
- "one image walking on a road and one image at a zebra crossing" is two separate jobs.
- Expand every job into a complete professional production instruction. Infer essential details the client reasonably expects even when they are not written: location realism, action, pose, complete wardrobe, context-appropriate footwear, accessories, lighting, camera framing, product placement and safety.
- Mall, street, road, office and gym scenes require suitable footwear unless the client explicitly requests barefoot styling. Beach or pool scenes may be barefoot when contextually appropriate.
- If the advertised product is footwear, the referenced product itself must be worn and clearly visible. Never invent a conflicting footwear product.
- Do not carry styling details from one requested variant into another when they conflict with its environment.
- Explicit image numbers are optional. Respect them when supplied.
- When separate variants have no numbers, assign the first to the selected image and the remaining variants to other available image slots.
- Never create more than ${imageTotal} jobs and never assign the same index twice.
- Preserve every image slot that is not assigned a job.

Return only valid JSON with this exact shape:
{"jobs":[{"imageNumber":1,"instruction":"complete standalone edit instruction"}]}`,
  });
  try {
    const json = response.output_text.match(/\{[\s\S]*\}/)?.[0];
    const parsed = json ? JSON.parse(json) as { jobs?: { imageNumber?: unknown; instruction?: unknown }[] } : {};
    const seen = new Set<number>();
    const jobs = (parsed.jobs || []).flatMap(job => {
      const index = Number(job.imageNumber) - 1, instruction = String(job.instruction || "").trim();
      if (!Number.isInteger(index) || index < 0 || index >= imageTotal || !instruction || seen.has(index)) return [];
      seen.add(index);
      return [{ index, instruction }];
    });
    if (jobs.length) return jobs;
  } catch { /* fall back to the selected image below */ }
  return [{ index: selectedIndex, instruction: brief }];
}

export async function POST(req: NextRequest) {
  const access = await enforceRateLimit("lifestyle-image", 20, 3600);
  if (access.response) return access.response;
  try {
    if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is required for AI campaign generation.");
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in is required." }, { status: 401 });
    const { data: membership } = await supabase.from("organization_members").select("organization_id").eq("user_id", user.id).limit(1).maybeSingle();
    if (!membership) return NextResponse.json({ error: "Workspace membership is required." }, { status: 403 });

    const body = await req.json();
    const sourceUrls: string[] = (Array.isArray(body.productImages) ? body.productImages : [body.productImage])
      .map((value: unknown) => String(value))
      .filter(Boolean)
      .slice(0, 4);
    if (!sourceUrls.length) throw new Error("A Shopify product reference image is required.");
    const productReferences = await Promise.all(sourceUrls.map((url: string, index: number) => downloadImage(url, `shopify-product-reference-${index + 1}`)));
    const colorVariants: ColorVariant[] = (Array.isArray(body.colorVariants) ? body.colorVariants : []).flatMap((item: unknown) => {
      if (!item || typeof item !== "object") return [];
      const record = item as Record<string, unknown>, name = String(record.name || "").trim(), referenceImage = String(record.referenceImage || "").trim();
      return name ? [{ name, referenceImage: referenceImage || undefined }] : [];
    }).filter((item: ColorVariant, index: number, items: ColorVariant[]) => items.findIndex(candidate => candidate.name.toLowerCase() === item.name.toLowerCase()) === index).slice(0, 6);
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const model = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2";
    const direction = directions[body.style] || directions.luxury;
    const productContext = `Product: ${String(body.productTitle || "fashion product")}
Verified description: ${String(body.productDescription || "").slice(0, 1200)}
Creative direction: ${direction}.
AUTHORITATIVE PRODUCT LOCK: every supplied Shopify image shows the same advertised product and is factual reference, never loose inspiration. Reproduce that exact product identity without redesigning, beautifying, simplifying or substituting it.
DO NOT CHANGE: colour or colour placement; print; silhouette; proportions; neckline; cups; straps; sleeves; seams; panels; pockets; closures; buttons; zips; hooks; hardware; trim; edges; material appearance; logo placement; or construction details. Do not add, remove, resize or relocate any product feature. Do not combine it with a similar product or create a new variant. The scene, model, pose and lighting may change; the advertised product must not.`;

    const existingImages = Array.isArray(body.existingImages) ? body.existingImages.map(String) : [];
    const corrections = String(body.corrections || "").trim();
    if (existingImages.length && corrections) {
      const selectedIndex = Math.min(existingImages.length - 1, Math.max(0, Number(body.selectedIndex) || 0));
      const imageColors = Array.isArray(body.imageColors) ? body.imageColors.map(String) : [];
      const revisionPlan = await planRevisions(client, corrections, existingImages.length, selectedIndex);
      const replacements = await Promise.all(revisionPlan.map(async job => {
        const { index, instruction } = job;
        const candidate = await downloadImage(existingImages[index], `campaign-option-${index + 1}`);
        const targetColor = String(imageColors[index] || "").trim();
        const prompt = `Revise campaign option ${index + 1} according to this specific creative-director instruction: ${instruction.slice(0, 1200)}
The first supplied image is the existing campaign option to revise. Every remaining supplied image is an authoritative Shopify reference of the exact product.
${productContext}
${targetColor ? `LOCKED SHOPIFY VARIANT COLOUR: ${targetColor}. The revised product must remain exactly this colour; do not switch to another available colour.` : ""}
TARGETED REVISION: change what the creative-director instruction requests while preserving successful, non-conflicting aspects of the existing option. The product lock overrides any conflicting revision request. Make the scene logically complete: location, action, pose, full wardrobe, accessories, lighting and camera framing must all agree. A model in a mall, street, road, office or gym must wear suitable footwear unless barefoot styling is explicitly requested; beach or pool scenes may be barefoot. If the advertised product is footwear, the model must wear the exact referenced footwear and show it clearly. Show the complete advertised product with safe margin and no obstruction. Produce exactly one polished photorealistic vertical 4:5 campaign photograph in one continuous scene. Never create a grid, split screen, contact sheet, diptych, triptych or multi-panel collage unless the client explicitly requests that format. No added text, invented logo, watermark or border.`;
        const result = await client.images.edit({ model, image: [candidate, ...productReferences], prompt, size: "1024x1536", quality: "medium", n: 1 });
        const image = result.data?.[0]?.b64_json;
        if (!image) throw new Error(`No revised image was returned for option ${index + 1}.`);
        return { index, imageUrl: await uploadGeneratedImage(membership.organization_id, image) };
      }));
      return NextResponse.json({ replacements, revisionPlan, model });
    }

    const jobs: ColorVariant[] = colorVariants.length ? colorVariants : Array.from({ length: 4 }, () => ({ name: "" }));
    const generated = await Promise.all(jobs.map(async (color, index) => {
      const colorReference = color.referenceImage ? await downloadImage(color.referenceImage, `shopify-${color.name || `creative-${index + 1}`}-reference`) : null;
      const references = colorReference ? [colorReference, ...productReferences] : productReferences;
      const prompt = `Create one premium ecommerce campaign photograph. Use every supplied Shopify image only as an authoritative reference for the exact same advertised product. This individual output must contain exactly one photograph.
${productContext}
${color.name ? `REQUIRED SHOPIFY VARIANT COLOUR: ${color.name}. Generate this creative specifically for the ${color.name} variant. Match the Shopify colour accurately and do not render black or any other available colour instead.` : "Create a visually distinct campaign option while keeping the referenced product colour exact."}
NEW CREATIVE: generate one photorealistic adult fashion model, one pose, one camera composition and one continuous environment. It must look newly photographed, never like a source image pasted onto a background. Create complete, context-appropriate styling including wardrobe, footwear and accessories; never show a barefoot model in a mall, street, road, office or gym unless explicitly requested. If the advertised product is footwear, the model must wear the exact referenced footwear. Show the exact complete advertised product clearly and naturally worn or carried, with the entire product inside the frame, unobstructed and with safe margin. Premium vertical Instagram 4:5 composition. Realistic anatomy, hands, feet, fabric drape, shadows and skin. Return exactly one single scene: never a grid, split screen, contact sheet, diptych, triptych or multi-panel collage. No added text, invented logos, watermark, border, duplicated person, duplicate product or competing product.`;
      const result = await client.images.edit({ model, image: references, prompt, size: "1024x1536", quality: "medium", n: 1 });
      const image = result.data?.[0]?.b64_json;
      if (!image) throw new Error(`No AI campaign image was returned${color.name ? ` for ${color.name}` : ""}.`);
      return { image, color: color.name };
    }));
    const imageUrls = await Promise.all(generated.map(item => uploadGeneratedImage(membership.organization_id, item.image)));
    return NextResponse.json({ imageUrl: imageUrls[0], imageUrls, imageColors: generated.map(item => item.color), model });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to generate the campaign images." }, { status: 400 });
  }
}
