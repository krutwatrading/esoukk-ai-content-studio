import type { CampaignCopy } from "./types";

const replacements: Array<[RegExp, string]> = [
  [/\bmeet\b/gi, "See"],
  [/\bintroducing\b/gi, "Now available:"],
  [/\bdiscover\b/gi, "View"],
  [/\bcurated\s+edit\b/gi, "selected collection"],
  [/\blatest\s+edit\b/gi, "latest product"],
  [/\bthe\s+edit\b/gi, "the collection"],
  [/\bour\s+edit\b/gi, "our collection"],
  [/\bstyle\s+edit\b/gi, "style selection"],
  [/\bedit\b/gi, "selection"],
  [/\beffortless(?:ly)?\b/gi, "easy"],
  [/\belevate(?:d|s| your)?\b/gi, "update"],
  [/\bstep into\b/gi, "Choose"],
  [/\bunlock\b/gi, "Access"],
  [/\bembrace\b/gi, "Choose"],
  [/\bredefine\b/gi, "Update"],
  [/\btimeless\b/gi, "classic"],
  [/\bmust[- ]have\b/gi, "option"],
  [/\bgame[- ]changer\b/gi, "practical choice"],
  [/\bperfect blend\b/gi, "combination"],
  [/\bnew favourite\b/gi, "new option"],
  [/\bjust landed\b/gi, "now available"],
  [/\bfresh style discovery\b/gi, "product details"],
];

export function naturalCopy(value: string): string {
  return replacements.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), value)
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/ {2,}/g, " ")
    .trim();
}

export function naturalCampaign(campaign: CampaignCopy): CampaignCopy {
  return Object.fromEntries(Object.entries(campaign).map(([key, value]) => [
    key,
    typeof value === "string" ? naturalCopy(value) : Array.isArray(value) ? value.map(item => typeof item === "string" ? naturalCopy(item) : item) : value,
  ])) as CampaignCopy;
}
