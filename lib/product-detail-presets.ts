import { cleanCopyStyle, cleanDetailStyles, type DetailFont, type DetailCopyStyle, type DetailSection } from "./size-guide";
import { normalizeDetailConfig as normalizeBase, type ProductDetailConfig as BaseConfig, type ProductDetailOptions as BaseOptions, type ProductDetailContent as BaseContent } from "./product-detail-layout";
export { DEFAULT_DETAIL_OPTIONS, parseMeasurements } from "./product-detail-layout";

export const PDP_PRESETS = {
  ZARA: "Editorial / Zara",
  CLASSIC: "Classic / Taylor Stitch",
  REVIVE: "The Revive Club",
  RL: "RL · ảnh toàn cột",
  COMPACT: "The 1970 · Gọn",
} as const;
export type Preset = keyof typeof PDP_PRESETS;
export type ProductDetailOptions = Omit<BaseOptions,"layout"> & {
  layout: Preset;
  descriptionMode?: "INLINE" | "ACCORDION";
  compactWidth?: number;
  infoWidth?: number;
  informationFont?: DetailFont;
  sectionStyles?: Partial<Record<DetailSection,DetailCopyStyle>>;
  disabledPresets?: Preset[];
};
export type ProductDetailContent = Omit<BaseContent,"layout"> & {layout?: Preset; relatedSlugs?: string[]};
export type ProductDetailBottom = {
  relatedEnabled: boolean;
  relatedLimit: number;
  columns: number;
  recentEnabled: boolean;
  mediaType: "IMAGE"|"VIDEO";
  mediaUrl: string;
  mediaAlt: string;
  contactUrl: string;
  footerColumns: { titleVi:string; titleEn:string; links:string }[];
  socialLinks: string;
  legalLinks: string;
  copyright: string;
  footerNoteVi: string;
  footerNoteEn: string;
};
export const DEFAULT_PRODUCT_BOTTOM: ProductDetailBottom = {relatedEnabled:true,relatedLimit:8,columns:4,recentEnabled:true,mediaType:"IMAGE",mediaUrl:"",mediaAlt:"",contactUrl:"",footerColumns:[
  {titleVi:"Hỗ trợ khách hàng",titleEn:"Customer care",links:"Tài khoản | My account | /account\nLịch sử đơn hàng | Order history | /account/orders\nGiao hàng & đổi trả | Shipping & returns | #pdp-shipping"},
  {titleVi:"THE 1970",titleEn:"THE 1970",links:"Trang chủ | Home | /\nBộ sưu tập | Collections | /collections/all"},
  {titleVi:"Khám phá",titleEn:"Discover",links:"Tất cả sản phẩm | Shop all | /collections/all"}
],socialLinks:"",legalLinks:"",copyright:"© THE 1970",footerNoteVi:"Trang phục nam The 1970",footerNoteEn:"The 1970 menswear"};
export type ProductDetailConfig = Omit<BaseConfig,"options"|"products"> & {
  options: ProductDetailOptions;
  products: Record<string,ProductDetailContent>;
  bottom: ProductDetailBottom;
  presetOptions?: Partial<Record<Preset,ProductDetailOptions>>;
};
const record = (value: unknown): Record<string,unknown> =>
  value && typeof value==="object" && !Array.isArray(value) ? value as Record<string,unknown> : {};
const preset = (value: unknown): value is Preset =>
  typeof value==="string" && Object.prototype.hasOwnProperty.call(PDP_PRESETS,value);

function safeUrl(value: unknown) {
  if(typeof value!=="string")return "";
  const url=value.trim();
  return /^\/(?![/\\])[^\s\\]*$/.test(url) || /^https:\/\/[^\s\\]+$/i.test(url) ? url : "";
}
export function normalizeProductBottom(value:unknown,legacy:Record<string,unknown>={}):ProductDetailBottom {
  const row=record(value);
  const count=(value:unknown,fallback:number,min:number,max:number)=>typeof value==="number"&&Number.isFinite(value)?Math.max(min,Math.min(max,Math.round(value))):fallback;
  return {
    relatedEnabled:(row.relatedEnabled??legacy.relatedEnabled)!==false,
    relatedLimit:count(row.relatedLimit??legacy.relatedLimit,8,4,36),
    columns:count(row.columns??legacy.relatedColumns,4,2,6),
    recentEnabled:row.recentEnabled!==false,
    mediaType:row.mediaType==="VIDEO"?"VIDEO":"IMAGE",
    mediaUrl:safeUrl(row.mediaUrl),
    mediaAlt:typeof row.mediaAlt==="string"?row.mediaAlt.trim().slice(0,180):"",
    contactUrl:safeUrl(row.contactUrl),
    footerColumns:Array.isArray(row.footerColumns)?row.footerColumns.slice(0,3).map(value=>{
      const item=record(value);
      return {titleVi:String(item.titleVi??"").slice(0,100),titleEn:String(item.titleEn??"").slice(0,100),links:String(item.links??"").slice(0,10000)};
    }):DEFAULT_PRODUCT_BOTTOM.footerColumns,
    socialLinks:String(row.socialLinks??"").slice(0,5000),
    legalLinks:String(row.legalLinks??"").slice(0,5000),
    copyright:String(row.copyright??DEFAULT_PRODUCT_BOTTOM.copyright).slice(0,200),
    footerNoteVi:String(row.footerNoteVi??DEFAULT_PRODUCT_BOTTOM.footerNoteVi).slice(0,1000),
    footerNoteEn:String(row.footerNoteEn??DEFAULT_PRODUCT_BOTTOM.footerNoteEn).slice(0,1000),
  };
}

function normalizeOptions(options: Record<string,unknown>,layout: Preset,disabledPresets: Preset[]): ProductDetailOptions {
  const base=normalizeBase({options:{...options,layout}}).options;
  const compactWidth=typeof options.compactWidth==="number" && Number.isFinite(options.compactWidth)
    ? Math.max(55,Math.min(100,Math.round(options.compactWidth))) : 100;
  return {...base,layout,infoWidth:typeof options.infoWidth==="number"&&Number.isFinite(options.infoWidth)?Math.max(50,Math.min(100,options.infoWidth)):100,descriptionMode:options.descriptionMode==="ACCORDION"?"ACCORDION":"INLINE",galleryZoom:options.galleryZoom!==false,compactWidth,disabledPresets,sectionStyles:cleanDetailStyles(options.sectionStyles),informationFont:cleanCopyStyle({font:options.informationFont}).font};
}

export function optionsForPreset(config: ProductDetailConfig,layout: Preset): ProductDetailOptions {
  const disabled=config.options.disabledPresets??[];
  if(disabled.includes(layout))return config.options;
  return config.presetOptions?.[layout]??normalizeOptions({},layout,disabled);
}

export function normalizeDetailConfig(value: unknown): ProductDetailConfig {
  const base=normalizeBase(value);
  const raw=record(value);
  const options=record(raw.options);
  const disabled=Array.isArray(options.disabledPresets) ? [...new Set(options.disabledPresets.filter(preset))] : [];
  const disabledPresets=disabled.length===Object.keys(PDP_PRESETS).length ? [] : disabled;
  const preferred=preset(options.layout) ? options.layout : base.options.layout;
  const layout=disabledPresets.includes(preferred) ? (Object.keys(PDP_PRESETS) as Preset[]).find(key=>!disabledPresets.includes(key)) ?? "ZARA" : preferred;
  const saved=record(raw.presetOptions);
  const presetOptions: Partial<Record<Preset,ProductDetailOptions>>={};
  for(const key of Object.keys(PDP_PRESETS) as Preset[]){
    if(Object.prototype.hasOwnProperty.call(saved,key))presetOptions[key]=normalizeOptions(record(saved[key]),key,disabledPresets);
  }
  presetOptions[preferred]??=normalizeOptions(options,preferred,disabledPresets);
  const active=presetOptions[layout]??normalizeOptions({},layout,disabledPresets);
  const rawProducts=record(raw.products);
  const products=Object.fromEntries(Object.entries(base.products).map(([slug,item])=>{
    const selected=record(rawProducts[slug]).layout;
    const requested=record(rawProducts[slug]).relatedSlugs;
    const relatedSlugs=Array.isArray(requested) ? [...new Set(requested.filter((value):value is string=>typeof value==="string").map(value=>value.trim().toLowerCase()).filter(value=>/^[\p{L}\p{N}]+(?:[-_][\p{L}\p{N}]+)*$/u.test(value)))].slice(0,36) : undefined;
    return [slug,{...item,layout:preset(selected)?selected:item.layout,relatedSlugs}];
  }));
  return {...base,options:active,products,presetOptions,bottom:normalizeProductBottom(raw.bottom,options)};
}


export function footerLinks(text:string) {
  return text.split(/\r?\n/).map(line=>{
    const [vi,en,...parts]=line.split("|").map(value=>value.trim());
    const raw=parts.join("|");
    const href=raw==="#pdp-shipping"?raw:safeUrl(raw);
    return {vi,en,href};
  }).filter(link=>link.vi && link.href);
}
