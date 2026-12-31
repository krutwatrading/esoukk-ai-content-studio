// Display name for creative copy only. Never mutate the Shopify title or handle.
export function creativeProductName(title:string,productType?:string):string{
  const clean=(value:string)=>value.replace(/(?:&#x20;|&#32;|&nbsp;)/gi," ").replace(/&amp;/gi,"&").replace(/\s+/g," ").trim();
  const name=clean(title).split(/\s+[-–—|]\s+|\s*\|\s*/)[0]
    .replace(/^(?:KAVIA|eSoukk)\s+/i,"")
    .replace(/^(?:women|men|girl|boy|kid)(?:s|['’]s)?\s+/i,"").trim();
  const signature=name.match(/\b(?:tummy control shaping shorts|tummy control shorts|shaping shorts|wireless jelly support bra|wireless dual-closure lift & support bra|seamless striped activewear set|ribbed high-waist pocket leggings)\b/i);
  if(signature)return signature[0];
  const noun=/\b(?:shorts|leggings|bras?|shapewear|bodysuits?|corsets?|tanks?|tops?|shirts?|tees?|dresses|dress|skirts?|jeans|trousers|pants|hoodies|hoodie|jackets?|sets?|backpacks?|handbags?|totes?|bags?|shoes|sneakers|sandals|bottles?|cases?|chargers?|organizers?)\b/gi;
  const matches=[...name.matchAll(noun)];
  if(name.split(" ").length>5&&matches.length){
    const last=matches[matches.length-1];
    const core=name.slice(0,last.index!+last[0].length).split(/\s+(?:with|for|featuring|including)\s+/i)[0];
    if([...core.matchAll(noun)].length)return core.split(" ").slice(-5).join(" ");
  }
  return name||clean(productType||"")||"Featured product";
}
