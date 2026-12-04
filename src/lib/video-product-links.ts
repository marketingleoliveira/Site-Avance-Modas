import type {ShopifyProduct} from "@/lib/shopify-api";

export type VideoStore = "VAREJO" | "ATACADO";

export interface VideoProductLink {
 product_handle?:string;
 product_title?:string;
 product_price?:string;
 product_original_price?:string;
 product_image?:string;
}

export interface VideoProductBindings
 extends VideoProductLink {

 product_varejo?:VideoProductLink|null;
 product_atacado?:VideoProductLink|null;
}

export function belongsToStore(
 title:string,
 store:VideoStore
){

 const value=String(title||"").toUpperCase();

 const other=store==="ATACADO"
  ?"VAREJO":"ATACADO";

 return value.includes(store)
  && !value.includes(other);
}

export function normalizeProductTitle(title:string){

 return String(title||"")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g,"")
  .toUpperCase()
  .replace(/\b(VAREJO|ATACADO)\b/g,"")
  .replace(/\bCOM\b/g,"C")
  .replace(/[^A-Z0-9]+/g," ")
  .trim();
}

function money(amount:string,currency:string){

 return Number(amount).toLocaleString("pt-BR",{
  style:"currency",
  currency:currency||"BRL"
 });
}

export function productBinding(
 product:ShopifyProduct["node"]
):VideoProductLink{

 const price=product.priceRange.minVariantPrice;

 const compare=product.compareAtPriceRange
  ?.minVariantPrice;

 return {
  product_handle:product.handle,
  product_title:product.title,
  product_price:money(
   price.amount,price.currencyCode
  ),
  product_original_price:
   compare&&Number(compare.amount)>Number(price.amount)
    ?money(compare.amount,compare.currencyCode)
    :"",
  product_image:
   product.images?.edges?.[0]?.node?.url||""
 };
}

export function getVideoBinding(
 video:VideoProductBindings,
 store:VideoStore
):VideoProductLink|null|undefined{

 const field=store==="ATACADO"
  ?"product_atacado":"product_varejo";

 // null representa um vinculo removido manualmente.
 // undefined permite a associacao automatica.

 if(Object.prototype.hasOwnProperty.call(video,field)){

  const binding=video[field];

  if(
   binding?.product_handle &&
   belongsToStore(binding.product_title||"",store)
  )return binding;

  return null;
 }

 // Compatibilidade com os vinculos antigos.

 if(
  video.product_handle &&
  belongsToStore(video.product_title||"",store)
 ){

  return {
   product_handle:video.product_handle,
   product_title:video.product_title,
   product_price:video.product_price,
   product_original_price:video.product_original_price,
   product_image:video.product_image
  };
 }

 return undefined;
}

export function findEquivalentProduct(
 video:VideoProductBindings,
 products:ShopifyProduct[],
 store:VideoStore
){

 const original=
  video.product_varejo?.product_title||
  video.product_atacado?.product_title||
  video.product_title||"";

 const normalized=normalizeProductTitle(original);

 if(!normalized)return null;

 const matches=products.filter(p=>
  belongsToStore(p.node.title,store)&&
  normalizeProductTitle(p.node.title)===normalized
 );

 // Nao escolhe automaticamente entre produtos ambiguos.

 return matches.length===1
  ?productBinding(matches[0].node)
  :null;
}
