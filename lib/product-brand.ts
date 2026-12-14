import type { ProductData } from "./types";

export type ProductBrand = "kavia" | "esoukk";

export function productBrand(product: Pick<ProductData, "url" | "vendor">): ProductBrand {
  const vendor = String(product.vendor || "").toLowerCase();
  const url = String(product.url || "").toLowerCase();
  if (vendor.includes("kavia") || url.includes("shopkavia.com")) return "kavia";
  return "esoukk";
}

export function productBrandLabel(product: Pick<ProductData, "url" | "vendor">): "KAVIA" | "eSoukk" {
  return productBrand(product) === "kavia" ? "KAVIA" : "eSoukk";
}

export function productBrandWebsite(product: Pick<ProductData, "url" | "vendor">): string {
  return productBrand(product) === "kavia" ? "https://www.shopkavia.com" : "https://esoukk.ae";
}
