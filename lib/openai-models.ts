import "server-only";

const RETIRED_TEXT_MODELS = new Set(["gpt-5-mini"]);

export function openAITextModel(): string {
  const configured = process.env.OPENAI_TEXT_MODEL?.trim();
  if (!configured || RETIRED_TEXT_MODELS.has(configured.toLowerCase())) return "gpt-6-luna";
  return configured;
}
