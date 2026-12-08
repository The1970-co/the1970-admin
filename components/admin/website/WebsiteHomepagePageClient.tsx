"use client";
import WebsiteWorkspaceNav from "./WebsiteWorkspaceNav";
import CampaignSettings from "./CampaignSettings";
import {getLandingPage,saveLandingPage,publishLandingPage,saveProductDetailSettings} from "@/lib/website-homepage-api";
import NumberStepper from "./NumberStepper";
import {fontOptions,fontFamily} from "@/lib/font-library";
import FontLoader from "@/lib/FontLoader";

import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type CSSProperties } from "react";
import {
  getHomepageAdmin, publishHomepage, saveHomepageDraft, uploadHomepageVideo,
  type HomepageBlock, type HomepageBlockType, type HomepageConfig,
  type HomepageImage, type HomepageItem,
} from "@/lib/website-homepage-api";
import { uploadWebsiteImage } from "@/lib/website-products-api";
import { useAuth } from "@/components/admin/auth/AuthProvider";
import "./homepage-editor-compact.css";
import "./homepage-live-style.css";
import ProductDetailLayoutSettings from "./ProductDetailLayoutSettings";
import {normalizeDetailConfig, type ProductDetailConfig} from "@/lib/product-detail-presets";
type HeroVideoFields = { enabled?: boolean;  videoLayout?: "wide" | "portrait1" | "portrait2" | "portrait3"; videoUrls?: string[]; videoMobile?: "first" | "all"; videoGap?: number; videoFit?: "cover" | "contain"; videoGroupWidth?: number; videoAlign?: "left" | "center" | "right"; videoSizing?: "natural" | "equal"; videoBackground?: "theme" | "transparent" | "custom"; videoBackgroundColor?: string; videoSoundDefault?: boolean; videoSoundControl?: boolean; videoAudioIndex?: number; videoVolume?: number; videoShowMute?: boolean; videoShowPause?: boolean; videoSoundOnce?: boolean; videoPauseOffscreen?: boolean; videoClickReplay?: boolean };
type HeroVideoItem = HomepageItem & HeroVideoFields;
function heroVideoConfig(item: HomepageItem) {
  const v = item as HeroVideoItem;
  const layout = v.videoLayout === "portrait1" || v.videoLayout === "portrait2" || v.videoLayout === "portrait3" ? v.videoLayout : "wide";
  const count = layout === "portrait3" ? 3 : layout === "portrait2" ? 2 : 1;
  const urls = Array.from({ length: 3 }, (_, i) => typeof v.videoUrls?.[i] === "string" ? v.videoUrls[i] : i === 0 ? item.videoUrl || "" : "");
  return {layout, count, urls, mobile: v.videoMobile === "all" ? "all" : "first", gap: Math.max(0, Math.min(24, Number(v.videoGap) || 0)), fit: v.videoFit === "contain" ? "contain" : "cover",
    width: Math.max(25,Math.min(100,Number(v.videoGroupWidth)||100)),
    align: v.videoAlign === "left" || v.videoAlign === "right" ? v.videoAlign : "center",
    sizing: v.videoSizing === "equal" ? "equal" : v.videoSizing === "natural" || v.videoFit === "contain" || layout === "portrait1" ? "natural" : "equal",
    background: v.videoBackground === "custom" || v.videoBackground === "transparent" ? v.videoBackground : "theme",
    backgroundColor: /^#[0-9a-f]{6}$/i.test(v.videoBackgroundColor||"") ? v.videoBackgroundColor! : "#111111",
    soundDefault: v.videoSoundDefault === true, soundControl: v.videoSoundControl !== false,
    showMute: v.videoShowMute !== false, showPause: v.videoShowPause !== false, soundOnce: v.videoSoundOnce !== false, pauseOffscreen: v.videoPauseOffscreen !== false, clickReplay: v.videoClickReplay !== false,
    audioIndex: Math.max(0,Math.min(2,Math.round(Number(v.videoAudioIndex)||0))),
    volume: typeof v.videoVolume === "number" && Number.isFinite(v.videoVolume) ? Math.max(1,Math.min(100,v.videoVolume)) : 100};
}

type HomepageWithDetail = HomepageConfig & { productDetailConfig?: ProductDetailConfig; pageTitle?:string; campaign?:Record<string,any> };


// Decorative Unicode letters are characters, not CSS fonts.
function plainCardText(value: string) {
  return value.replace(/[\u{1D400}-\u{1D7FF}\u2102\u210A-\u2113\u2115\u2119-\u211D\u2124\u2128\u212C-\u212D\u212F-\u2131\u2133-\u2134\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A]/gu, ch => {
    const normalized = ch.normalize("NFKC");
    return /^[A-Za-z0-9]$/.test(normalized) ? normalized : ch;
  });
}
function cardCaptionHeight(value: unknown): number {
  if (value == null || value === "") return 96;
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(48, Math.min(200, Math.round(n))) : 96;
}
function safeCardFont(value: unknown): string {
  // Only a local font name, never CSS declarations, URL or markup.
  const name = String(value ?? "").trim().replace(/^["']|["']$/g, "");
  return /^[A-Za-z][A-Za-z0-9 ._-]{0,59}$/.test(name) ? name : "";
}

type CardTextKey = "titleVi" | "titleEn" | "subtitleVi" | "subtitleEn";
function cardStyle(item: HomepageItem) {
  return (item as HomepageItem & {style?: Record<string, any>}).style || {};
}
function pastedCardFont(html: string): string {
  if (!html) return "";
  // Inspect clipboard markup in an inert template; never insert it into the page.
  const template = document.createElement("template");
  template.innerHTML = html;
  for (const element of Array.from(template.content.querySelectorAll<HTMLElement>("[style],font[face]"))) {
    if (!element.textContent?.trim()) continue;
    const value = element.style.fontFamily || element.getAttribute("face") || "";
    const first = safeCardFont(value.split(",")[0]);
    if (first) return first;
  }
  return "";
}
function cardFieldValue(item: HomepageItem, key: CardTextKey, isMini: boolean) {
  return isMini && cardStyle(item).pasteFontMode === "CMS" ? plainCardText(item[key] || "") : item[key] || "";
}

const TYPES: {value:HomepageBlockType;label:string}[] = [
  {value:"FULL_BLEED_HERO",label:"Hero tràn viền ảnh / video"},
  {value:"HERO_SPLIT",label:"Hero chia 2 cột"},
  {value:"CARD_ROW",label:"Hàng thẻ ảnh"},
  {value:"STORY_WIDE",label:"Bài ảnh lớn ngang"},
  {value:"STORY_SPLIT",label:"Hai bài ảnh song song"},
  {value:"PRODUCT_GRID",label:"Lưới sản phẩm"},
];

type SlidePlayback = "AUTO" | "MANUAL" | "OFF";
type SlideItem = HomepageItem & { slidePlayback?: SlidePlayback };

function slidePlaybackOf(item: HomepageItem | null | undefined): SlidePlayback {
  const mode = (item as SlideItem | null | undefined)?.slidePlayback;
  return mode === "MANUAL" || mode === "OFF" ? mode : "AUTO";
}

function slideDelayMs(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.max(1500, Math.min(60000, Math.round(n))) : 5000;
}

const uid=(p:string)=>`${p}-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
const blankItem=():HomepageItem=>({
  id:uid("item"),titleVi:"",titleEn:"",subtitleVi:"",subtitleEn:"",
  bodyVi:"",bodyEn:"",ctaVi:"",ctaEn:"",link:"",mediaMode:"single",autoplayMs:5000,images:[],
  mediaType:"image",videoUrl:""
});
function blankBlock(type:HomepageBlockType):HomepageBlock{
  const count=
    type==="FULL_BLEED_HERO"?1:
    type==="HERO_SPLIT"?6:
    type==="CARD_ROW"?3:
    type==="STORY_SPLIT"?2:
    type==="PRODUCT_GRID"?0:1;

  const settings=
    type==="PRODUCT_GRID"
      ? {limit:8,onlyFeatured:false}
      : type==="FULL_BLEED_HERO"
        ? {heightVh:82,contentAlign:"LEFT",overlayOpacity:0.24}
        : {};

  return {
    id:uid("block"),type,enabled:true,
    titleVi:TYPES.find(x=>x.value===type)?.label||"Block mới",titleEn:"",
    layout:type.toLowerCase(),settings,
    items:Array.from({length:count},()=>blankItem())
  };
}

export default function WebsiteHomepagePageClient({landingSlug,detailOnly=false}:{landingSlug?:string;detailOnly?:boolean}={}){
  const { can } = useAuth();
  const canEdit = can("website.edit");
  const canDelete = can("website.delete");
  const canPublish = canEdit && can("website.publish");
  const canUpload = can("website.image.upload");
  const [config,setConfig]=useState<HomepageWithDetail>({version:1,blocks:[]});
  const [selectedId,setSelectedId]=useState("");
  const revealBlockRef=useRef<string | null>(null);
  useEffect(()=>{
    if(revealBlockRef.current!==selectedId)return;
    revealBlockRef.current=null;
    document.getElementById(`homepage-block-${selectedId}`)?.scrollIntoView({block:"start",behavior:"auto"});
  },[selectedId]);
  const detailSettingsOpen=detailOnly;
  const pageLabel=landingSlug?"Landing Page":detailOnly?"Chi tiết sản phẩm":"Trang chủ";
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [publishing,setPublishing]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [previewOpen,setPreviewOpen]=useState(false);
  const [sidePreview,setSidePreview]=useState(false);
  const [styleItemId,setStyleItemId]=useState("");
  const [previewReady,setPreviewReady]=useState(false);
  const [previewApplied,setPreviewApplied]=useState(false);
  const [liveMobile,setLiveMobile]=useState(false);
  const [selectedItemId,setSelectedItemId]=useState("");
  const previewFrameRef=useRef<HTMLIFrameElement|null>(null);
  const previewViewportRef=useRef<HTMLDivElement|null>(null);
  const [previewSize,setPreviewSize]=useState({w:0,h:0});
  useEffect(()=>{const el=previewViewportRef.current;if(!el)return;const observer=new ResizeObserver(()=>setPreviewSize({w:el.clientWidth-24,h:el.clientHeight-24}));observer.observe(el);return()=>observer.disconnect();},[previewOpen,sidePreview]);
  const previewScale=sidePreview&&!previewOpen&&!liveMobile?Math.min(1,Math.max(.1,previewSize.w/1440)):1;

  const previewUrl=useMemo(()=>{
    if(typeof window==="undefined")return "";
    const configured=(process.env.NEXT_PUBLIC_STOREFRONT_URL||"").trim().replace(/\/$/,"");
    const path=landingSlug?`/pages/${encodeURIComponent(landingSlug)}`:"/";
    if(configured)return `${configured}${path}?cmsPreview=1`;
    const host=window.location.hostname;
    if(host==="localhost"||host==="127.0.0.1")return `http://localhost:3002${path}?cmsPreview=1`;
    return `https://web.the1970.co${path}?cmsPreview=1`;
  },[landingSlug]);

  useEffect(()=>{
    function onMessage(event:MessageEvent){
      if(!previewUrl || event.source!==previewFrameRef.current?.contentWindow || event.origin!==new URL(previewUrl).origin)return;
      const data=event.data;
      if(!data||typeof data!=="object")return;

      if(data.type==="THE1970_HOMEPAGE_PREVIEW_APPLIED"){
        setPreviewApplied(true);
        return;
      }
      if(data.type==="THE1970_HOMEPAGE_PREVIEW_READY"){
        setPreviewReady(true);
        return;
      }

      if(data.type==="THE1970_HOMEPAGE_PREVIEW_SELECT"){
        const blockId=String(data.blockId||"");
        const itemId=String(data.itemId||"");
        if(blockId)setSelectedId(blockId);
        setSelectedItemId(itemId);
        setPreviewOpen(false);

        window.setTimeout(()=>{
          const target=itemId
            ? document.getElementById(`homepage-item-${itemId}`)
            : document.getElementById(`homepage-block-${blockId}`);
          target?.scrollIntoView({behavior:"smooth",block:"start"});
        },120);
      }
    }

    window.addEventListener("message",onMessage);
    return()=>window.removeEventListener("message",onMessage);
  },[previewUrl]);

  useEffect(()=>{
    if((!previewOpen&&!sidePreview)||!previewReady)return;
    previewFrameRef.current?.contentWindow?.postMessage({
      type:"THE1970_HOMEPAGE_PREVIEW_CONFIG",
      config,
      selectedBlockId:selectedId,
      selectedItemId,
    },new URL(previewUrl).origin);
  },[config,previewOpen,sidePreview,previewReady,selectedId,selectedItemId,previewUrl]);

  useEffect(()=>{ void load(); },[]);
  async function load(){
    try{
      setLoading(true);setError("");
      const row=landingSlug?await getLandingPage(landingSlug):await getHomepageAdmin("VN");
      const next=(row?.draftConfig||row?.publishedConfig||{version:1,blocks:[]}) as HomepageWithDetail;
      const clean={...next,blocks:(next.blocks||[]).map(b=>({...b,settings:{...b.settings,...(b.items?.some(i=>i.images?.some(img=>Boolean(img.url))||Boolean(i.videoUrl)||heroVideoConfig(i).urls.some(Boolean))?{textOnly:false}:{}),...(landingSlug&&b.type==="FULL_BLEED_HERO"?{showAllHeroCards:true}:{})}}))};
      setConfig(clean);setSelectedId(clean.blocks?.[0]?.id||"");
    }catch(e){setError(e instanceof Error?e.message:"Không tải được homepage.");}
    finally{setLoading(false);}
  }

  const selected=useMemo(()=>config.blocks.find(b=>b.id===selectedId)||null,[config.blocks,selectedId]);
  const setBlocks=(blocks:HomepageBlock[])=>setConfig(old=>({...old,blocks}));
  const patchBlock=(id:string,patch:Partial<HomepageBlock>)=>setConfig(old=>({...old,blocks:old.blocks.map(b=>b.id===id?{...b,...patch}:b)}));
  const patchItem=(blockId:string,itemId:string,patch:Partial<HomepageItem>)=>setConfig(old=>({
    ...old,blocks:old.blocks.map(b=>b.id===blockId?{...b,items:b.items.map(i=>i.id===itemId?{...i,...patch}:i)}:b)
  }));

  function patchItemStyle(blockId:string,itemId:string,patch:Record<string,any>){
    setConfig(old=>({...old,blocks:old.blocks.map(b=>b.id!==blockId?b:{...b,items:b.items.map(i=>i.id!==itemId?i:{...i,style:{...cardStyle(i),...patch}})})}));
  }
  function patchBlockSettings(blockId:string,patch:Record<string,any>){
    setConfig(old=>({...old,blocks:old.blocks.map(b=>b.id!==blockId?b:{...b,settings:{...b.settings,...patch}})}));
  }
  function setHeroCardEnabled(blockId:string,itemId:string,enabled:boolean,exclusive=false){
    if(!canEdit||saving||publishing)return;
    setConfig(old=>({...old,blocks:old.blocks.map(block=>block.id!==blockId?block:{...block,items:block.items.map(item=>item.id===itemId?{...item,enabled}:exclusive?{...item,enabled:false}:item)})}));
  }

  function pasteCardText(event: ClipboardEvent<HTMLInputElement>, blockId: string, item: HomepageItem, key: CardTextKey) {
    if (!canEdit) return;
    event.preventDefault();
    const input = event.currentTarget;
    const style = cardStyle(item);
    const locked = style.pasteFontMode === "CMS";
    const raw = event.clipboardData.getData("text/plain").replace(/[\r\n]+/g, " ");
    const insert = locked ? plainCardText(raw) : raw;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    const next = input.value.slice(0, start) + insert + input.value.slice(end);
    const fonts = {...(style.pastedCardFonts || {})};
    const font = locked ? "" : pastedCardFont(event.clipboardData.getData("text/html"));
    // A single field uses a single family. A plain-text paste replaces the override
    // only when replacing the whole field; partial text keeps its existing family.
    if (font) fonts[key] = font;
    else if (locked || (start === 0 && end === input.value.length)) delete fonts[key];
    patchItem(blockId, item.id, {[key]:next, style:{...style,pastedCardFonts:fonts}} as Partial<HomepageItem>);
    requestAnimationFrame(()=>{if(document.activeElement===input)input.setSelectionRange(start+insert.length,start+insert.length);});
  }

  function applyMiniCaptionHeight(blockId: string, value: number) {
    if (!canEdit) return;
    const height = cardCaptionHeight(value);
    setConfig(old=>({...old,blocks:old.blocks.map(block=>block.id!==blockId?block:{...block,items:block.items.map((item,index)=>index>=2&&index<=5?{...item,style:{...cardStyle(item),captionHeightPx:height}}:item)})}));
  }

  function moveBlock(id:string,dir:-1|1){
    const i=config.blocks.findIndex(b=>b.id===id),to=i+dir;if(i<0||to<0||to>=config.blocks.length)return;
    const next=[...config.blocks];[next[i],next[to]]=[next[to],next[i]];setBlocks(next);
  }
  function addFlexible(){
    if(!canEdit||saving||publishing)return;
    const b=blankBlock("CARD_ROW");
    b.titleVi="Block linh hoạt mới";
    b.items=[blankItem()];
    b.settings={flexLayout:true,flexColumns:1,flexMobileColumns:1,flexGap:12,flexMobileGap:8};
    // Append with a functional update; never replace the selected block.
    setConfig(old=>({...old,blocks:[...old.blocks,b]}));
    revealBlockRef.current=b.id;
    setSelectedId(b.id);setSelectedItemId(b.items[0].id);setError("");
    showNotice("Đã thêm block mới vào cuối danh sách (chưa lưu)");
  }
  function addBlock(type:HomepageBlockType){if(!canEdit||saving||publishing)return;const b=blankBlock(type);if(landingSlug&&type==="FULL_BLEED_HERO")b.settings={...b.settings,showAllHeroCards:true};setConfig(old=>({...old,blocks:[...old.blocks,b]}));revealBlockRef.current=b.id;setSelectedId(b.id);setSelectedItemId(b.items[0]?.id||"");showNotice("Đã thêm block mới (chưa lưu)");}
  function duplicateBlock(b:HomepageBlock){
    const copy:HomepageBlock={...structuredClone(b),id:uid("block"),titleVi:`${b.titleVi} — bản sao`,
      items:b.items.map(i=>({...i,id:uid("item"),images:i.images.map(img=>({...img,id:uid("image")}))}))};
    setBlocks([...config.blocks,copy]);setSelectedId(copy.id);
  }
  function deleteBlock(id:string){
    if(!canDelete||saving||publishing)return;
    const index=config.blocks.findIndex(b=>b.id===id);
    if(index<0||!confirm(`Xóa block “${config.blocks[index].titleVi||config.blocks[index].type}”? Các block khác giữ nguyên. Thay đổi chưa xuất bản.`))return;
    const next=config.blocks.filter(b=>b.id!==id);
    setConfig(old=>({...old,blocks:old.blocks.filter(b=>b.id!==id)}));
    if(selectedId===id){const nextId=next[Math.min(index,next.length-1)]?.id||"";revealBlockRef.current=nextId||null;setSelectedId(nextId);setSelectedItemId("");}
  }
  function addItem(blockId:string){const b=config.blocks.find(x=>x.id===blockId);if(b){if(!b.settings?.flexLayout&&((b.type==="STORY_WIDE"&&b.items.length>=1)||(b.type==="STORY_SPLIT"&&b.items.length>=2)||(b.type==="HERO_SPLIT"&&b.items.length>=6))){setError("Mẫu cố định đã đủ vị trí. Bật Block linh hoạt để thêm thẻ hiển thị.");return;}const item=blankItem();setConfig(old=>({...old,blocks:old.blocks.map(block=>block.id!==blockId?block:{...block,settings:{...block.settings,textOnly:false},items:[...block.items,item]})}));setSelectedItemId(item.id);setError("");showNotice("Đã thêm thẻ. Tải ảnh hoặc video trong thẻ mới bên dưới.");requestAnimationFrame(()=>document.getElementById(`homepage-item-${item.id}`)?.scrollIntoView({behavior:"smooth",block:"center"}));}}
  function removeItem(blockId:string,itemId:string){const b=config.blocks.find(x=>x.id===blockId);if(b)patchBlock(blockId,{items:b.items.filter(i=>i.id!==itemId)});}
  function moveItem(blockId:string,itemId:string,dir:-1|1){
    const b=config.blocks.find(x=>x.id===blockId);if(!b)return;
    const i=b.items.findIndex(x=>x.id===itemId),to=i+dir;if(i<0||to<0||to>=b.items.length)return;
    const items=[...b.items];[items[i],items[to]]=[items[to],items[i]];patchBlock(blockId,{items});
  }

  async function upload(blockId:string,item:HomepageItem,files:FileList|null){
    if(!canEdit||!canUpload||!files?.length)return;
    try{
      setSaving(true);setError("");
      const images:HomepageImage[]=[];
      for(const file of Array.from(files)){
        const url=await uploadWebsiteImage(file);
        images.push({id:uid("image"),url,altVi:item.titleVi,altEn:item.titleEn,link:item.link});
      }
      setConfig(old=>({...old,blocks:old.blocks.map(b=>b.id!==blockId?b:{...b,settings:{...b.settings,textOnly:false},items:b.items.map(i=>i.id!==item.id?i:{...i,mediaType:"image",images:[...i.images,...images]})})}));showNotice("Đã tải ảnh. Xem trước trực tiếp để kiểm tra.");
    }catch(e){setError(e instanceof Error?e.message:"Upload ảnh thất bại.");}
    finally{setSaving(false);}
  }
  async function uploadHeroVideo(blockId:string,itemId:string,index:number,file:File) {
    if (!canEdit || !canUpload || saving || publishing) return;
    setSaving(true); setError("");
    try {
      const url=await uploadHomepageVideo(file);
      setConfig(old=>({...old,blocks:old.blocks.map(b=>b.id!==blockId?b:{...b,settings:{...b.settings,textOnly:false},items:b.items.map(i=>{
        if(i.id!==itemId)return i;
        const urls=heroVideoConfig(i).urls; urls[index]=url;
        return {...i,mediaType:"video",videoUrls:urls,videoUrl:urls[0]};
      })})}));
      showNotice("Đã tải video lên. Bấm Xuất bản để áp dụng.");
    } catch(e) { setError(e instanceof Error?e.message:"Upload video thất bại."); }
    finally {setSaving(false);}
  }
  function moveImage(blockId:string,item:HomepageItem,imageId:string,dir:-1|1){
    const i=item.images.findIndex(x=>x.id===imageId),to=i+dir;if(i<0||to<0||to>=item.images.length)return;
    const images=[...item.images];[images[i],images[to]]=[images[to],images[i]];patchItem(blockId,item.id,{images});
  }
  function removeImage(blockId:string,item:HomepageItem,imageId:string){
    patchItem(blockId,item.id,{images:item.images.filter(x=>x.id!==imageId)});
  }

  function showNotice(message:string){
    setNotice(message);
    window.setTimeout(()=>{
      setNotice(current=>current===message?"":current);
    },2600);
  }

  async function save(){
    try{
      setSaving(true);
      setError("");
      if(detailOnly)await saveProductDetailSettings(normalizeDetailConfig(config.productDetailConfig),false);else if(landingSlug)await saveLandingPage(landingSlug,config);else await saveHomepageDraft(config,"VN");
      showNotice("Đã lưu nháp "+pageLabel);
    }
    catch(e){setError(e instanceof Error?e.message:"Không lưu được.");}
    finally{setSaving(false);}
  }

  async function publish(){
    try{
      setPublishing(true);
      setError("");
      if(detailOnly)await saveProductDetailSettings(normalizeDetailConfig(config.productDetailConfig),true);else if(landingSlug){await saveLandingPage(landingSlug,config);await publishLandingPage(landingSlug);}else{await saveHomepageDraft(config,"VN");await publishHomepage("VN");}
      showNotice("Đã xuất bản "+pageLabel);
    }catch(e){setError(e instanceof Error?e.message:"Không xuất bản được.");}
    finally{setPublishing(false);}
  }

  if(loading)return <div className="p-8 text-sm text-neutral-500">Đang tải...</div>;

  return <div className="homepage-editor min-h-screen bg-neutral-100"><WebsiteWorkspaceNav/>
    {notice?(
      <div className="fixed right-6 top-6 z-[100] w-[340px] max-w-[calc(100vw-32px)] rounded-2xl border border-neutral-200 bg-white p-4 shadow-[0_18px_55px_rgba(0,0,0,.16)]">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black text-sm font-bold text-white">
            ✓
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-neutral-900">{notice}</div>
            <div className="mt-1 text-xs leading-5 text-neutral-500">
              {notice.includes("chưa lưu")?"Block cũ vẫn giữ nguyên. Bấm Lưu nháp hoặc Xuất bản khi chỉnh xong.":"Thay đổi đã được ghi nhận trên hệ thống."}
            </div>
          </div>
          <button
            type="button"
            onClick={()=>setNotice("")}
            className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-400 transition hover:bg-neutral-100 hover:text-black"
            aria-label="Đóng thông báo"
          >
            ×
          </button>
        </div>
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-neutral-100">
          <div className="h-full w-full origin-left animate-[homepageNotice_2.6s_linear_forwards] bg-black" />
        </div>
        <style jsx>{`
          @keyframes homepageNotice {
            from { transform: scaleX(1); }
            to { transform: scaleX(0); }
          }
        `}</style>
      </div>
    ):null}

    {(previewOpen||sidePreview)?(
      <div className={previewOpen?"fixed inset-0 z-[90] bg-black/55 p-4 md:p-6":"editor-live-dock"}>
        <div className="mx-auto flex h-full max-w-[1800px] flex-col overflow-hidden rounded-2xl border border-neutral-300 bg-white shadow-[0_28px_90px_rgba(0,0,0,.35)]">
          <div className="flex h-14 shrink-0 items-center justify-between border-b px-4">
            <div>
              <div className="text-sm font-semibold">Xem trước trực tiếp {landingSlug?"Landing Page":"homepage"}</div>
              <div className="text-xs text-neutral-500">Bấm đúng vùng trên website để nhảy về block / thẻ cần sửa. Thay đổi hiện tại chưa cần lưu.</div>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" className="rounded border px-2 py-1 text-xs" onClick={()=>setLiveMobile(false)}>Desktop</button><button type="button" className="rounded border px-2 py-1 text-xs" onClick={()=>setLiveMobile(true)}>Mobile</button><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${previewApplied?"bg-emerald-50 text-emerald-700":"bg-neutral-100 text-neutral-500"}`}>
                {previewApplied?"LIVE":"CHỜ WEBSITE NHẬN CẤU HÌNH"}
              </span>
              <button
                type="button"
                onClick={()=>{setPreviewOpen(false);setSidePreview(false);}}
                className="rounded-xl border px-3 py-2 text-sm font-semibold"
              >
                Đóng
              </button>
            </div>
          </div>

          <div ref={previewViewportRef} className="min-h-0 flex-1 overflow-hidden bg-neutral-200 p-3">
            <iframe
              ref={previewFrameRef}
              src={previewUrl}
              title={landingSlug?"Landing Page preview":"Homepage visual preview"}
              allow="autoplay; fullscreen"
              className="mx-auto block h-full w-full rounded-xl border bg-white" style={sidePreview&&!previewOpen&&!liveMobile?{width:1440,height:Math.max(1,previewSize.h/previewScale),transform:`scale(${previewScale})`,transformOrigin:"top left",maxWidth:"none"}:{maxWidth:liveMobile?390:undefined}}
              onLoad={()=>{
                window.setTimeout(()=>{
                  previewFrameRef.current?.contentWindow?.postMessage({
                    type:"THE1970_HOMEPAGE_PREVIEW_CONFIG",
                    config,
                    selectedBlockId:selectedId,
                    selectedItemId,
                  },new URL(previewUrl).origin);
                },50);
              }}
            />
          </div>
        </div>
      </div>
    ):null}

    <div className="sticky top-0 z-30 flex items-center justify-between border-b bg-white px-6 py-4">
      <div><div className="text-xs font-semibold uppercase tracking-[.18em] text-neutral-400">Website / {pageLabel}</div><h1 className="mt-1 text-xl font-semibold">{landingSlug?config.pageTitle||landingSlug:detailOnly?"Giao diện chi tiết sản phẩm":"Bố cục homepage"}</h1></div>
      <div className="flex gap-2">
        {landingSlug&&<a href={`${(process.env.NEXT_PUBLIC_STOREFRONT_URL||"https://web.the1970.co").replace(/\/$/,"")}/pages/${encodeURIComponent(landingSlug)}`} target="_blank" rel="noreferrer" className="rounded-xl border px-3 py-2.5 text-sm">Mở trang đã xuất bản ↗</a>}
        {!detailOnly&&<button type="button" className="rounded-xl border px-3 py-2 text-sm" onClick={()=>{if(!sidePreview&&!previewOpen){setPreviewReady(false);setPreviewApplied(false);}setSidePreview(v=>!v);}}>{sidePreview?"Ẩn live bên cạnh":"Live bên cạnh"}</button>}
        {!detailOnly&&<button
          type="button"
          onClick={()=>{if(!sidePreview){setPreviewReady(false);setPreviewApplied(false);}setPreviewOpen(true);}}
          className="rounded-xl border border-black bg-white px-4 py-2.5 text-sm font-semibold text-black"
        >
          Xem trước trực tiếp
        </button>}
        {canEdit ? <button onClick={()=>void save()} disabled={saving||publishing} className="rounded-xl border px-4 py-2.5 text-sm font-semibold">{saving?"Đang lưu...":"Lưu nháp"}</button> : null}
        {canPublish ? <button onClick={()=>void publish()} disabled={saving||publishing} className="rounded-xl bg-black px-4 py-2.5 text-sm font-semibold text-white">{publishing?"Đang xuất bản...":"Xuất bản"}</button> : null}
      </div>
    </div>

    {error?<div className="m-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>:null}

    {detailSettingsOpen?<div className="p-6"><ProductDetailLayoutSettings value={config.productDetailConfig} disabled={!canEdit||saving||publishing} onChange={value=>setConfig(old=>({...old,productDetailConfig:value}))}/></div>:null}
    {!detailOnly&&<CampaignSettings title={config.pageTitle||""} value={config.campaign||{}} landing={!!landingSlug} canUpload={canUpload} onUploadBusy={setSaving} disabled={!canEdit||saving||publishing} onChange={(campaign,pageTitle)=>setConfig(old=>({...old,campaign,pageTitle:landingSlug?pageTitle:old.pageTitle}))}/>}
    <div hidden={detailSettingsOpen} className={`grid min-h-[calc(100vh-78px)] grid-cols-[250px_minmax(0,1fr)] ${sidePreview&&!previewOpen?"editor-with-dock":""}`} style={detailSettingsOpen?{display:"none"}:undefined}>
      <aside className="border-r bg-white p-4">
        <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-neutral-400">Các block · {config.blocks.length}</div>
        <div className="space-y-2">
          {config.blocks.map((b,index)=><div key={b.id} className={`rounded-2xl border p-3 ${selectedId===b.id?"border-black bg-neutral-50":"border-neutral-200"}`}>
            <button className="w-full text-left" onClick={()=>{setSelectedId(b.id);setSelectedItemId("");}}>
              <BlockThumbnail block={b} landing={!!landingSlug}/>
              <div className="flex items-center justify-between gap-2">
                <div><div className="text-sm font-semibold">{index+1}. {b.titleVi||b.type}</div><div className="mt-1 text-xs text-neutral-400">{b.settings?.flexLayout===true?"LINH HOẠT":b.type}</div></div>
                <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${b.enabled?"bg-emerald-50 text-emerald-700":"bg-neutral-100 text-neutral-500"}`}>{b.enabled?"BẬT":"TẮT"}</span>
              </div>
            </button>
            <div className="mt-3 flex gap-1">
              {canEdit ? <button onClick={()=>moveBlock(b.id,-1)} className="rounded-lg border px-2 py-1 text-xs">↑</button> : null}
              {canEdit ? <button onClick={()=>moveBlock(b.id,1)} className="rounded-lg border px-2 py-1 text-xs">↓</button> : null}
              {canEdit ? <button onClick={()=>duplicateBlock(b)} className="rounded-lg border px-2 py-1 text-xs">Nhân bản</button> : null}
              {canDelete ? <button onClick={()=>deleteBlock(b.id)} className="ml-auto rounded-lg px-2 py-1 text-xs text-red-600">Xóa</button> : null}
            </div>
          </div>)}
        </div>
        {canEdit ? <div className="mt-5 border-t pt-4">
          <div className="mb-2 text-xs font-semibold text-neutral-500">Thêm block</div>
          <div className="grid gap-2"><button type="button" onClick={addFlexible} disabled={saving||publishing} className="rounded-lg bg-black px-3 py-2 text-left text-white disabled:opacity-50">+ Thêm block linh hoạt mới</button>{TYPES.map(t=><button key={t.value} type="button" disabled={saving||publishing} onClick={()=>addBlock(t.value)} className="rounded-xl border px-3 py-2 text-left text-sm">+ {t.label}</button>)}</div>
        </div> : null}
      </aside>

      <main className="homepage-editor-main p-3">
        {!selected?<div className="rounded-2xl border border-dashed bg-white p-10 text-center text-sm text-neutral-500">Chọn một block để sửa.</div>:
        <div key={selected.id} className="space-y-2">
          <section key={selected.id} id={`homepage-block-${selected.id}`} className="scroll-mt-28 rounded-xl border bg-white p-3"><fieldset disabled={!canEdit||saving||publishing} className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-2"><div className="text-sm font-semibold">Block {config.blocks.findIndex(b=>b.id===selected.id)+1} / {config.blocks.length} · {selected.settings?.flexLayout===true?"Linh hoạt":"Mẫu cố định"}</div>{canDelete&&<button type="button" disabled={saving||publishing} onClick={()=>deleteBlock(selected.id)} className="rounded border border-red-200 px-3 py-1.5 text-xs text-red-700 hover:bg-red-50">Xóa block đang chọn</button>}</div>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Tên block trong admin" value={selected.titleVi} onChange={v=>patchBlock(selected.id,{titleVi:v})}/>
              <div><div className="mb-1 text-xs font-semibold text-neutral-500">Loại block (đã chọn khi tạo)</div><div className="rounded-xl border bg-neutral-50 px-3 py-2 text-sm">{selected.settings?.flexLayout===true?"Block linh hoạt":TYPES.find(t=>t.value===selected.type)?.label||selected.type}</div><p className="mt-1 text-xs text-neutral-500">Muốn dùng mẫu khác, thêm block mới ở danh sách bên trái.</p></div>
            </div>
            <label className="mt-4 flex items-center justify-between rounded-xl bg-neutral-50 p-4">
              <div><div className="text-sm font-semibold">Hiển thị block</div><div className="text-xs text-neutral-500">Tắt là block biến mất sau khi xuất bản.</div></div>
              <input disabled={!canEdit} type="checkbox" checked={selected.enabled} onChange={e=>patchBlock(selected.id,{enabled:e.target.checked})} className="h-4 w-4"/>
            </label>

            {selected.settings?.textOnly===true&&<div className="editor-mode-notice"><span>Block này đang ẩn toàn bộ ảnh theo chế độ chữ cũ. Bấm khôi phục để hiện lại các ảnh đã tải.</span><button type="button" onClick={()=>patchBlock(selected.id,{settings:{...selected.settings,textOnly:false}})}>Khôi phục ảnh / video</button></div>}
            {selected.type!=="PRODUCT_GRID"&&<FlexibleLayoutEditor key={`layout-${selected.id}`} block={selected} disabled={!canEdit||saving||publishing} onChange={patch=>patchBlockSettings(selected.id,patch)} selectedItemId={selectedItemId} onSelectItem={setSelectedItemId} onAddItem={()=>addItem(selected.id)} onItemChange={(item,v)=>patchItemStyle(selected.id,item.id,v)}/>}
            <BlockHeadingEditor key={`heading-${selected.id}`} block={selected} settings={selected.settings||{}} disabled={!canEdit||saving||publishing} onChange={heading=>patchBlockSettings(selected.id,{heading})}/>
            <BlockDimensionsEditor key={`dimensions-${selected.id}`} block={selected} type={selected.type} settings={selected.settings||{}} onChange={patch=>patchBlockSettings(selected.id,patch)}/>
            <CampaignSettings block={selected} value={selected.settings||{}} canUpload={canUpload} onUploadBusy={setSaving} disabled={!canEdit||saving||publishing} onChange={settings=>patchBlock(selected.id,{settings})}/>
            <details className="mt-2 rounded-xl border bg-neutral-50 p-3">
              <summary className="cursor-pointer font-semibold"><span className="editor-group-icon" aria-hidden="true">✧</span>Hiệu ứng & trang trí nâng cao <span className="editor-section-hint">Viền, độ mờ, bóng và hiệu ứng cuộn</span></summary>
              <div className="mt-3">

              <div className="mt-4 grid gap-4 md:grid-cols-4">
                <Field numeric label="Bo góc (%)" value={String(selected.settings?.radiusPct ?? 0)} onChange={v=>patchBlock(selected.id,{settings:{...selected.settings,radiusPct:Math.max(0,Math.min(50,Number(v||0)))}})}/>
                <Field numeric label="Độ mờ (%)" value={String(selected.settings?.opacityPct ?? 100)} onChange={v=>patchBlock(selected.id,{settings:{...selected.settings,opacityPct:Math.max(0,Math.min(100,Number(v||100)))}})}/>
                <Field numeric label="Viền (px)" value={String(selected.settings?.borderWidthPx ?? 0)} onChange={v=>patchBlock(selected.id,{settings:{...selected.settings,borderWidthPx:Math.max(0,Math.min(12,Number(v||0)))}})}/>

              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-4">

                <Field label="Màu viền" value={String(selected.settings?.borderColor ?? "")} onChange={v=>patchBlock(selected.id,{settings:{...selected.settings,borderColor:v}})} placeholder="#d9d2c8"/>
                <label><div className="mb-1 text-xs font-semibold text-neutral-500">Shadow</div>
                  <select disabled={!canEdit} value={selected.settings?.shadow||"NONE"} onChange={e=>patchBlock(selected.id,{settings:{...selected.settings,shadow:e.target.value}})} className="h-11 w-full rounded-xl border px-3 text-sm">
                    <option value="NONE">Không</option><option value="SOFT">Nhẹ</option><option value="MEDIUM">Vừa</option><option value="STRONG">Đậm</option>
                  </select>
                </label>
                <label><div className="mb-1 text-xs font-semibold text-neutral-500">Overflow</div>
                  <select disabled={!canEdit} value={selected.settings?.overflow||"CLIP"} onChange={e=>patchBlock(selected.id,{settings:{...selected.settings,overflow:e.target.value}})} className="h-11 w-full rounded-xl border px-3 text-sm">
                    <option value="CLIP">Ẩn phần tràn</option><option value="VISIBLE">Cho phép tràn</option>
                  </select>
                </label>
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-3">

                <label><div className="mb-1 text-xs font-semibold text-neutral-500">Hiệu ứng khi cuộn tới</div>
                  <select disabled={!canEdit} value={selected.settings?.enterAnimation||"NONE"} onChange={e=>patchBlock(selected.id,{settings:{...selected.settings,enterAnimation:e.target.value}})} className="h-11 w-full rounded-xl border px-3 text-sm">
                    <option value="NONE">Không</option><option value="FADE">Fade</option><option value="FADE_UP">Fade + đi lên</option><option value="ZOOM_IN">Zoom in</option>
                  </select>
                </label>
                <label><div className="mb-1 text-xs font-semibold text-neutral-500">Hover block</div>
                  <select disabled={!canEdit} value={selected.settings?.hoverEffect||"NONE"} onChange={e=>patchBlock(selected.id,{settings:{...selected.settings,hoverEffect:e.target.value}})} className="h-11 w-full rounded-xl border px-3 text-sm">
                    <option value="NONE">Không</option><option value="LIFT">Nhấc nhẹ</option><option value="ZOOM">Zoom nhẹ</option><option value="BRIGHTEN">Sáng hơn</option>
                  </select>
                </label>
              </div>
              </div>
            </details>

            {selected.type==="FULL_BLEED_HERO"?<details className="mt-2 rounded-xl border p-3">
              <summary className="cursor-pointer font-semibold"><span className="editor-group-icon" aria-hidden="true">▣</span>Cài đặt Hero tràn viền</summary>
              <div className="mt-3 grid gap-4 md:grid-cols-3">
                <Field
                  label="Chiều cao hero (vh)"
                  value={String(selected.settings?.heightVh ?? 82)}
                  onChange={v=>patchBlock(selected.id,{settings:{
                    ...selected.settings,
                    heightVh:Math.max(45,Math.min(100,Number(v||82))),
                  }})}
                />
                <label>
                  <div className="mb-1 text-xs font-semibold text-neutral-500">Vị trí nội dung</div>
                  <select
                    disabled={!canEdit}
                    value={selected.settings?.contentAlign || "LEFT"}
                    onChange={e=>patchBlock(selected.id,{settings:{
                      ...selected.settings,
                      contentAlign:e.target.value,
                    }})}
                    className="h-11 w-full rounded-xl border px-3 text-sm disabled:bg-neutral-100"
                  >
                    <option value="LEFT">Trái</option>
                    <option value="CENTER">Giữa</option>
                    <option value="RIGHT">Phải</option>
                  </select>
                </label>
                <Field
                  label="Độ tối overlay (%)"
                  value={String(Math.round(Number(selected.settings?.overlayOpacity ?? 0.24)*100))}
                  onChange={v=>patchBlock(selected.id,{settings:{
                    ...selected.settings,
                    overlayOpacity:Math.max(0,Math.min(.7,Number(v||0)/100)),
                  }})}
                />
              </div>
            </details>:null}

            {selected.type==="HERO_SPLIT"?<details className="mt-2 rounded-xl border p-3">
              <summary className="cursor-pointer font-semibold"><span className="editor-group-icon" aria-hidden="true">◫</span>Bố cục Hero chia 2 cột</summary>
              <div className="mt-3 grid gap-4 md:grid-cols-4">
                <Field numeric label="Cột trái (%)" value={String(selected.settings?.leftColumnPct ?? 57)} onChange={v=>patchBlock(selected.id,{settings:{...selected.settings,leftColumnPct:Math.max(35,Math.min(75,Number(v||57)))}})}/>
                <Field numeric label="Gap 2 cột (px)" value={String(selected.settings?.columnGapPx ?? 0)} onChange={v=>patchBlock(selected.id,{settings:{...selected.settings,columnGapPx:Math.max(0,Math.min(120,Number(v||0)))}})}/>
                <Field numeric label="Gap 4 thẻ (px)" value={String(selected.settings?.cardGapPx ?? 0)} onChange={v=>patchBlock(selected.id,{settings:{...selected.settings,cardGapPx:Math.max(0,Math.min(80,Number(v||0)))}})}/>
                <Field numeric label="Intro phải cao (%)" value={String(selected.settings?.introHeightPct ?? 22)} onChange={v=>patchBlock(selected.id,{settings:{...selected.settings,introHeightPct:Math.max(10,Math.min(55,Number(v||22)))}})}/>
              </div>
            </details>:null}

            {selected.type==="PRODUCT_GRID"?<div className="mt-4 grid gap-4 md:grid-cols-2">
              <Field numeric label="Số sản phẩm" value={String(selected.settings?.limit||8)} onChange={v=>patchBlock(selected.id,{settings:{...selected.settings,limit:Number(v||8)}})}/>
              <label className="flex items-center gap-3 rounded-xl border p-3"><input disabled={!canEdit} type="checkbox" checked={selected.settings?.onlyFeatured===true} onChange={e=>patchBlock(selected.id,{settings:{...selected.settings,onlyFeatured:e.target.checked}})}/><span className="text-sm">Chỉ sản phẩm nổi bật</span></label>
            </div>:null}
          </fieldset></section>

          {selected.type!=="PRODUCT_GRID"?<>
            <div className="flex items-center justify-between px-1 pt-2"><strong>Danh sách thẻ · {selected.items.length}</strong><span className="text-neutral-500">Chọn một thẻ để chỉnh sửa</span></div>
            {selected.items.map((item,index)=><section
              id={`homepage-item-${item.id}`}
              key={item.id}
              className={`scroll-mt-28 rounded-xl border bg-white p-2 transition ${selectedItemId===item.id?"border-black ring-2 ring-black/10":"border-neutral-200"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <button type="button" aria-expanded={selectedItemId===item.id} onClick={()=>setSelectedItemId(old=>old===item.id?"":item.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                  {item.images?.[0]?.url?<img src={item.images[0].url} alt="" className="h-9 w-9 shrink-0 rounded-md object-cover"/>:<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-neutral-100 text-neutral-400">{index+1}</span>}
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{index+1}. {item.titleVi||item.titleEn||item.subtitleVi|| (selected.type==="HERO_SPLIT"?(index===0?"Hero trái":index===1?"Intro phải":`Thẻ nhỏ ${index-1}`):"Thẻ chưa đặt tên")}</span><span className="block text-xs text-neutral-400">{item.mediaType==="video"?(heroVideoConfig(item).urls.some(Boolean)?"Video đã thiết lập":"Chưa có video"):item.images.length?`${item.images.length} ảnh`:"Chưa tải ảnh"}{(selected.type==="HERO_SPLIT"||selected.type==="FULL_BLEED_HERO")&&item.images.length>1?` · ${slidePlaybackOf(item)==="AUTO"?"Tự động":slidePlaybackOf(item)==="MANUAL"?"Thủ công":"Tắt slide"}`:""}</span></span><span aria-hidden="true" className="text-neutral-500">{selectedItemId===item.id?"⌄":"›"}</span></button>
                <div className="flex flex-wrap items-center gap-2">
                  {selected.type==="FULL_BLEED_HERO" && <>
                    <label className="flex items-center gap-2 rounded border px-2 py-1 text-xs"><input type="checkbox" checked={(item as HeroVideoItem).enabled!==false} disabled={!canEdit||saving||publishing} onChange={e=>setHeroCardEnabled(selected.id,item.id,e.target.checked)}/> Hiển thị thẻ</label>
                    <span className="text-xs text-neutral-500">{(item as HeroVideoItem).enabled===false?"Đang tắt":landingSlug?"Hiển thị theo thứ tự":selected.enabled&&selected.items.find(i=>(i as HeroVideoItem).enabled!==false)?.id===item.id?"Thẻ đang chọn hiển thị":"Chờ ưu tiên"}</span>
                    {!landingSlug&&<button type="button" disabled={!canEdit||saving||publishing} onClick={()=>setHeroCardEnabled(selected.id,item.id,true,true)} className="rounded border bg-black px-2 py-1 text-xs text-white disabled:opacity-50">Dùng thẻ này</button>}
                  </>}
                  <button type="button" aria-expanded={styleItemId===item.id} onClick={()=>{setStyleItemId(v=>v===item.id?"":item.id);setSelectedItemId(item.id);}} className="rounded border px-3 py-1.5 text-xs font-semibold">◉ Kiểu chữ & style</button>
                  {canEdit ? <><button onClick={()=>moveItem(selected.id,item.id,-1)} className="rounded border px-2 py-1 text-xs">↑</button><button onClick={()=>moveItem(selected.id,item.id,1)} className="rounded border px-2 py-1 text-xs">↓</button></> : null}
                  {canDelete ? <button onClick={()=>removeItem(selected.id,item.id)} className="rounded px-2 py-1 text-xs text-red-600">Xóa thẻ</button> : null}
                </div>
              </div>
              {selectedItemId===item.id&&<fieldset disabled={!canEdit||saving||publishing} className="mt-3 grid min-w-0 gap-3 border-t pt-3 lg:grid-cols-2">
                <div className="space-y-2"><div className="space-y-2">
                  {selected.settings?.flexLayout===true&&<FlexibleItemEditor item={item} onChange={v=>patchItem(selected.id,item.id,{style:{...cardStyle(item),...v}})}/>}
                  <div className="grid gap-2 sm:grid-cols-2">
                  <Field label="Tiêu đề VI" value={cardFieldValue(item,"titleVi",selected.type==="HERO_SPLIT"&&index>=2&&index<=5)} onChange={v=>patchItem(selected.id,item.id,{titleVi:(selected.type==="HERO_SPLIT"&&index>=2&&index<=5)&&cardStyle(item).pasteFontMode==="CMS"?plainCardText(v):v})} onPaste={(selected.type==="HERO_SPLIT"&&index>=2&&index<=5)?e=>pasteCardText(e,selected.id,item,"titleVi"):undefined} disabled={!canEdit}/>
                  <Field label="Tiêu đề EN" value={cardFieldValue(item,"titleEn",selected.type==="HERO_SPLIT"&&index>=2&&index<=5)} onChange={v=>patchItem(selected.id,item.id,{titleEn:(selected.type==="HERO_SPLIT"&&index>=2&&index<=5)&&cardStyle(item).pasteFontMode==="CMS"?plainCardText(v):v})} onPaste={(selected.type==="HERO_SPLIT"&&index>=2&&index<=5)?e=>pasteCardText(e,selected.id,item,"titleEn"):undefined} disabled={!canEdit}/>
                  <Field label="Dòng nhỏ VI" value={cardFieldValue(item,"subtitleVi",selected.type==="HERO_SPLIT"&&index>=2&&index<=5)} onChange={v=>patchItem(selected.id,item.id,{subtitleVi:(selected.type==="HERO_SPLIT"&&index>=2&&index<=5)&&cardStyle(item).pasteFontMode==="CMS"?plainCardText(v):v})} onPaste={(selected.type==="HERO_SPLIT"&&index>=2&&index<=5)?e=>pasteCardText(e,selected.id,item,"subtitleVi"):undefined} disabled={!canEdit}/>
                  <Field label="Dòng nhỏ EN" value={cardFieldValue(item,"subtitleEn",selected.type==="HERO_SPLIT"&&index>=2&&index<=5)} onChange={v=>patchItem(selected.id,item.id,{subtitleEn:(selected.type==="HERO_SPLIT"&&index>=2&&index<=5)&&cardStyle(item).pasteFontMode==="CMS"?plainCardText(v):v})} onPaste={(selected.type==="HERO_SPLIT"&&index>=2&&index<=5)?e=>pasteCardText(e,selected.id,item,"subtitleEn"):undefined} disabled={!canEdit}/>
                  <Area label="Nội dung VI" value={item.bodyVi} onChange={v=>patchItem(selected.id,item.id,{bodyVi:v})}/>
                  <Area label="Nội dung EN" value={item.bodyEn} onChange={v=>patchItem(selected.id,item.id,{bodyEn:v})}/>
                  </div>
                  <div className="grid gap-3 md:grid-cols-2"><Field label="Nút VI" value={item.ctaVi} onChange={v=>patchItem(selected.id,item.id,{ctaVi:v})}/><Field label="Nút EN" value={item.ctaEn} onChange={v=>patchItem(selected.id,item.id,{ctaEn:v})}/></div>
                  <Field label="Link khi bấm" value={item.link} onChange={v=>patchItem(selected.id,item.id,{link:v})} placeholder="/collections/all"/>



                  {(selected.type==="FULL_BLEED_HERO"||selected.settings?.flexLayout===true)?<>
                    <label>
                      <div className="mb-1 text-xs font-semibold text-neutral-500">Media chính</div>
                      <select
                        disabled={!canEdit}
                        value={item.mediaType||"image"}
                        onChange={e=>patchItem(selected.id,item.id,{mediaType:e.target.value as "image"|"video"})}
                        className="h-11 w-full rounded-xl border px-3 text-sm"
                      >
                        <option value="image">Ảnh / slideshow</option>
                        <option value="video">Video</option>
                      </select>
                    </label>
                    {(item.mediaType||"image")==="video"?(
                      <HeroVideoEditor item={item} disabled={!canEdit||saving||publishing} canUpload={canUpload}
                        onChange={patch=>{patchItem(selected.id,item.id,patch);if(patch.videoUrl||patch.videoUrls?.some(Boolean))patchBlockSettings(selected.id,{textOnly:false});}}
                        onUpload={(index,file)=>void uploadHeroVideo(selected.id,item.id,index,file)}/>
                    ):null}
                  </>:null}

                  {((selected.type!=="FULL_BLEED_HERO"&&selected.settings?.flexLayout!==true) || (item.mediaType||"image")==="image")?(
                    selected.type==="HERO_SPLIT" || selected.type==="FULL_BLEED_HERO" || selected.settings?.flexLayout===true ? (
                      <div className="rounded-xl border bg-neutral-50 p-3">
                        <div className="mb-3 text-sm font-semibold">Chuyển ảnh slideshow</div>
                        <div className="grid gap-3 md:grid-cols-2">
                          <label>
                            <div className="mb-1 text-xs font-semibold text-neutral-500">Chế độ chuyển ảnh</div>
                            <select disabled={!canEdit} value={slidePlaybackOf(item)}
                              onChange={e=>{
                                const mode=e.target.value as SlidePlayback;
                                const patch: Partial<SlideItem>={slidePlayback:mode,mediaMode:mode==="OFF"?"single":"slider"};
                                patchItem(selected.id,item.id,patch);
                              }} className="h-11 w-full rounded-xl border bg-white px-3 text-sm disabled:opacity-60">
                              <option value="AUTO">Tự động + bấm thủ công</option>
                              <option value="MANUAL">Chỉ bấm thủ công</option>
                              <option value="OFF">Tắt slideshow — chỉ ảnh đầu</option>
                            </select>
                          </label>
                          <SlideDelayField key={item.id} value={slideDelayMs(item.autoplayMs)}
                            disabled={!canEdit||slidePlaybackOf(item)!=="AUTO"}
                            onChange={ms=>patchItem(selected.id,item.id,{autoplayMs:ms})}/>
                        </div>
                        <div className="mt-2 text-xs leading-5 text-neutral-500">
                          {slidePlaybackOf(item)==="AUTO"?"Ảnh tự chuyển theo thời gian; vẫn có thể bấm ảnh hoặc dấu chấm.":slidePlaybackOf(item)==="MANUAL"?"Không tự chuyển. Bấm ảnh hoặc dấu chấm để đổi ảnh.":"Chỉ hiện ảnh đầu tiên, không tự chuyển và không hiện dấu chấm. Các ảnh khác vẫn được lưu."}
                          {item.images.length<2?" Thêm ít nhất 2 ảnh để chạy slideshow.":""}
                        </div>
                      </div>
                    ) : <div className="grid gap-3 md:grid-cols-2">
                    <label><div className="mb-1 text-xs font-semibold text-neutral-500">Kiểu ảnh</div>
                      <select disabled={!canEdit} value={item.mediaMode} onChange={e=>patchItem(selected.id,item.id,{mediaMode:e.target.value as "single"|"slider"})} className="h-11 w-full rounded-xl border px-3 text-sm">
                        <option value="single">1 ảnh</option><option value="slider">Slider nhiều ảnh</option>
                      </select>
                    </label>
                    <Field numeric label="Đổi ảnh mỗi (ms)" value={String(item.autoplayMs)} onChange={v=>patchItem(selected.id,item.id,{autoplayMs:Math.max(1500,Number(v||5000))})}/>
                  </div>
                  ):null}
                </div>
                <div>
                  {selected.type==="FULL_BLEED_HERO" && (item.mediaType||"image")==="video" ? (
                    <div className="rounded-xl border bg-neutral-50 p-5 text-sm text-neutral-600">
                      Tải video trực tiếp hoặc nhập URL MP4/WebM ở cột bên trái. Video tự phát, tắt tiếng và lặp lại. Panel danh mục bên phải vẫn dùng cài đặt Hero hiện có.
                    </div>
                  ) : (
                    <label className="flex cursor-pointer items-center justify-center rounded-xl border-2 border-dashed bg-neutral-50 px-4 py-7 text-center">
                      <input type="file" accept="image/*" multiple disabled={!canUpload} className="hidden" onChange={e=>void upload(selected.id,item,e.target.files)}/>
                      <div><div className="text-sm font-semibold">+ Upload ảnh</div><div className="mt-1 text-xs text-neutral-400">{selected.type==="HERO_SPLIT"||selected.type==="FULL_BLEED_HERO"?"Từ 2 ảnh: slideshow theo chế độ chuyển ảnh đã chọn.":"Có thể tải nhiều ảnh cho thẻ này."}</div></div>
                    </label>
                  )}
                  <div className="mt-3 grid grid-cols-2 gap-3">{item.images.map((img,i)=><div key={img.id} className="overflow-hidden rounded-xl border">
                    {/* eslint-disable-next-line @next/next/no-img-element */}<img src={img.url} alt="" className="aspect-[4/3] w-full object-cover"/>
                    <div className="p-2"><div className="mb-2 text-[11px] text-neutral-400">Ảnh {i+1}</div><div className="grid grid-cols-3 gap-1">
                      {canEdit ? <button onClick={()=>moveImage(selected.id,item,img.id,-1)} className="rounded border py-1 text-xs">←</button> : <span />}
                      {canEdit ? <button onClick={()=>moveImage(selected.id,item,img.id,1)} className="rounded border py-1 text-xs">→</button> : <span />}
                      {canDelete ? <button onClick={()=>removeImage(selected.id,item,img.id)} className="rounded py-1 text-xs text-red-600">Xóa</button> : <span />}
                    </div></div>
                  </div>)}</div>
                </div>
                </div>
                  <div className="editor-style-column min-w-0 space-y-2"><CardStylePreview item={item}/><details open={styleItemId===item.id} onToggle={e=>{if(e.currentTarget.open)setStyleItemId(item.id);else setStyleItemId(v=>v===item.id?"":v);}} className="rounded-xl border bg-neutral-50 p-3">
                    <summary className="cursor-pointer text-sm font-semibold">Kiểu chữ, vị trí & hiệu ứng</summary>
                    <div className="mt-5 border-t pt-4">
                      <div className="mb-3 text-sm font-semibold">Chữ & vị trí nội dung</div>
                      {selected.type==="HERO_SPLIT" && index>=2 && index<=5 ? (
                        <div className="mb-4 space-y-3 rounded-xl border bg-white p-3">
                          <label className="block">
                            <div className="mb-1 text-xs font-semibold text-neutral-500">Font khi dán chữ</div>
                            <select disabled={!canEdit} value={cardStyle(item).pasteFontMode==="CMS"?"CMS":"KEEP"}
                              onChange={e=>patchItem(selected.id,item.id,{style:{...cardStyle(item),pasteFontMode:e.target.value}} as Partial<HomepageItem>)}
                              className="h-11 w-full rounded-xl border px-3 text-sm disabled:opacity-50">
                              <option value="KEEP">Cho phép font dán đè font cài đặt</option>
                              <option value="CMS">Khóa font theo cài đặt của thẻ</option>
                            </select>
                          </label>
                          <p className="text-xs leading-5 text-neutral-500">{cardStyle(item).pasteFontMode==="CMS"?"Chữ Unicode cách điệu được hiển thị thành chữ thường (không đổi hoa/thường), dùng font bên dưới. Font HTML từ clipboard bị bỏ qua.":"Giữ ký tự Unicode cách điệu và font nguồn nếu clipboard có thông tin font. Font nguồn cần có trên thiết bị khách; không tự tải font bên ngoài."}</p>
                          <div className="flex flex-wrap items-end gap-2">
                            <div className="min-w-[160px] flex-1">
                              <CaptionHeightField key={item.id} value={cardCaptionHeight(cardStyle(item).captionHeightPx)} disabled={!canEdit}
                                onChange={height=>patchItem(selected.id,item.id,{style:{...cardStyle(item),captionHeightPx:height}} as Partial<HomepageItem>)}/>
                            </div>
                            <button type="button" disabled={!canEdit} onClick={()=>applyMiniCaptionHeight(selected.id,cardCaptionHeight(cardStyle(item).captionHeightPx))}
                              className="h-11 rounded-xl border border-black px-3 text-xs font-semibold disabled:opacity-40">Áp dụng cho cả 4 thẻ</button>
                          </div>
                          <p className="text-xs leading-5 text-neutral-500">Mặc định 96 px. Cùng chiều cao sẽ giúp đường mép ảnh của 4 thẻ cân nhau. Nếu chữ dài, tăng chiều cao nền; chữ vượt khung có thể cuộn đọc.</p>
                        </div>
                      ) : null}


                      <div className="grid gap-3 md:grid-cols-3">
                        <div><span className="mb-1 block text-xs text-neutral-500">Vị trí chữ trong ảnh (trên / giữa / dưới)</span><div className="editor-segment" role="group" aria-label="Vị trí chữ trong ảnh">{([['TOP','Trên'],['CENTER','Giữa'],['BOTTOM','Dưới']] as const).map(([v,l])=><button type="button" key={v} aria-pressed={(cardStyle(item).textPositionY||"BOTTOM")===v} onClick={()=>patchItemStyle(selected.id,item.id,{textPositionY:v})}>{l}</button>)}</div></div>
                        <PositionPicker label="Căn chữ ngang" value={cardStyle(item).textAlign||"LEFT"} onChange={v=>patchItemStyle(selected.id,item.id,{textAlign:v})}/>
                        <label>
                          <div className="mb-1 text-xs font-semibold text-neutral-500">Font tiêu đề</div>
                          <select
                            disabled={!canEdit}
                            value={(item as any).style?.titleFont || "SANS"}
                            onChange={e=>patchItemStyle(selected.id,item.id,{titleFont:e.target.value})}
                            className="h-11 w-full rounded-xl border px-3 text-sm disabled:bg-neutral-100"
                          >
                            {fontOptions.map(([id,name])=><option key={id} value={id}>{name}</option>)}
                          </select>
                        </label>
                      </div>

                      <div className="mt-3 grid gap-3 md:grid-cols-4">
                        <label>
                          <div className="mb-1 text-xs font-semibold text-neutral-500">Font dòng nhỏ</div>
                          <select
                            disabled={!canEdit}
                            value={(item as any).style?.subtitleFont || "SANS"}
                            onChange={e=>patchItemStyle(selected.id,item.id,{subtitleFont:e.target.value})}
                            className="h-11 w-full rounded-xl border px-3 text-sm disabled:bg-neutral-100"
                          >
                            {fontOptions.map(([id,name])=><option key={id} value={id}>{name}</option>)}
                          </select>
                        </label>

                        <label>
                          <div className="mb-1 text-xs font-semibold text-neutral-500">Font nội dung</div>
                          <select
                            disabled={!canEdit}
                            value={(item as any).style?.bodyFont || "SANS"}
                            onChange={e=>patchItemStyle(selected.id,item.id,{bodyFont:e.target.value})}
                            className="h-11 w-full rounded-xl border px-3 text-sm disabled:bg-neutral-100"
                          >
                            {fontOptions.map(([id,name])=><option key={id} value={id}>{name}</option>)}
                          </select>
                        </label>

                        <Field numeric label="Cỡ dòng nhỏ (px)" value={String((item as any).style?.subtitleFontSizePx ?? (selected.type==="HERO_SPLIT"&&index>=2&&index<=5?10:11))} onChange={v=>patchItemStyle(selected.id,item.id,{subtitleFontSizePx:Math.max(8,Math.min(40,Number(v||11)))})}/>
                        <Field numeric label="Cỡ tiêu đề (px)" value={String((item as any).style?.titleFontSizePx ?? (selected.type==="HERO_SPLIT"&&index>=2&&index<=5?20:index===0?56:24))} onChange={v=>patchItemStyle(selected.id,item.id,{titleFontSizePx:Math.max(12,Math.min(120,Number(v||24)))})}/>
                      </div>

                      <div className="mt-3 grid gap-3 md:grid-cols-4">
                        <Field numeric label="Cỡ nội dung (px)" value={String((item as any).style?.bodyFontSizePx ?? 15)} onChange={v=>patchItemStyle(selected.id,item.id,{bodyFontSizePx:Math.max(10,Math.min(60,Number(v||15)))})}/>
                        <Field numeric label="Độ đậm tiêu đề" value={String((item as any).style?.titleFontWeight ?? (selected.type==="HERO_SPLIT"&&index>=2&&index<=5?300:600))} onChange={v=>patchItemStyle(selected.id,item.id,{titleFontWeight:Math.max(100,Math.min(900,Number(v||600)))})}/>
                        <Field numeric label="Line-height tiêu đề" value={String((item as any).style?.titleLineHeight ?? (selected.type==="HERO_SPLIT"&&index>=2&&index<=5?1.05:1.08))} onChange={v=>patchItemStyle(selected.id,item.id,{titleLineHeight:Math.max(.8,Math.min(2,Number(v||1.08)))})}/>
                        <Field numeric label="Độ rộng khối chữ (px)" value={String((item as any).style?.textMaxWidthPx ?? 500)} onChange={v=>patchItemStyle(selected.id,item.id,{textMaxWidthPx:Math.max(120,Math.min(1400,Number(v||500)))})}/>
                      </div>

                      <div className="mt-3 grid gap-3 md:grid-cols-2">
                        <Field numeric label="Lề ngang chữ (px)" value={String((item as any).style?.textInsetXPx ?? 28)} onChange={v=>patchItemStyle(selected.id,item.id,{textInsetXPx:Math.max(0,Math.min(240,Number(v||28)))})}/>
                        <Field numeric label="Lề dọc chữ (px)" value={String((item as any).style?.textInsetYPx ?? 28)} onChange={v=>patchItemStyle(selected.id,item.id,{textInsetYPx:Math.max(0,Math.min(240,Number(v||28)))})}/>
                      </div>
                    </div>
                    <div className="mt-3 border-t pt-2"><TextAppearanceEditor value={cardStyle(item)} onChange={patch=>patchItemStyle(selected.id,item.id,patch)} /></div>
<details className="mt-3 rounded-lg border p-2"><summary>Trang trí ảnh & khoảng trống (nâng cao)</summary>                    <div className="mt-4 grid gap-3 md:grid-cols-4">
                      <Field numeric label="Lề ngoài trên" value={String((item as any).style?.marginTopPx ?? 0)} onChange={v=>patchItemStyle(selected.id,item.id,{marginTopPx:Math.max(0,Math.min(160,Number(v||0)))})}/>
                      <Field numeric label="Lề ngoài phải" value={String((item as any).style?.marginRightPx ?? 0)} onChange={v=>patchItemStyle(selected.id,item.id,{marginRightPx:Math.max(0,Math.min(160,Number(v||0)))})}/>
                      <Field numeric label="Lề ngoài dưới" value={String((item as any).style?.marginBottomPx ?? 0)} onChange={v=>patchItemStyle(selected.id,item.id,{marginBottomPx:Math.max(0,Math.min(160,Number(v||0)))})}/>
                      <Field numeric label="Lề ngoài trái" value={String((item as any).style?.marginLeftPx ?? 0)} onChange={v=>patchItemStyle(selected.id,item.id,{marginLeftPx:Math.max(0,Math.min(160,Number(v||0)))})}/>
                    </div>
                    <div className="mt-3 grid gap-3 md:grid-cols-4">
                      <Field numeric label="Lề trong trên" value={String((item as any).style?.paddingTopPx ?? 0)} onChange={v=>patchItemStyle(selected.id,item.id,{paddingTopPx:Math.max(0,Math.min(160,Number(v||0)))})}/>
                      <Field numeric label="Lề trong phải" value={String((item as any).style?.paddingRightPx ?? 0)} onChange={v=>patchItemStyle(selected.id,item.id,{paddingRightPx:Math.max(0,Math.min(160,Number(v||0)))})}/>
                      <Field numeric label="Lề trong dưới" value={String((item as any).style?.paddingBottomPx ?? 0)} onChange={v=>patchItemStyle(selected.id,item.id,{paddingBottomPx:Math.max(0,Math.min(160,Number(v||0)))})}/>
                      <Field numeric label="Lề trong trái" value={String((item as any).style?.paddingLeftPx ?? 0)} onChange={v=>patchItemStyle(selected.id,item.id,{paddingLeftPx:Math.max(0,Math.min(160,Number(v||0)))})}/>
                    </div>
                    <div className="mt-3 grid gap-3 md:grid-cols-4">
                      <Field numeric label="Bo góc (%)" value={String((item as any).style?.radiusPct ?? 0)} onChange={v=>patchItemStyle(selected.id,item.id,{radiusPct:Math.max(0,Math.min(50,Number(v||0)))})}/>
                      <Field numeric label="Opacity (%)" value={String((item as any).style?.opacityPct ?? 100)} onChange={v=>patchItemStyle(selected.id,item.id,{opacityPct:Math.max(0,Math.min(100,Number(v||100)))})}/>
                      <Field numeric label="Viền (px)" value={String((item as any).style?.borderWidthPx ?? 0)} onChange={v=>patchItemStyle(selected.id,item.id,{borderWidthPx:Math.max(0,Math.min(8,Number(v||0)))})}/>
                      <Field label="Màu nền" value={String((item as any).style?.backgroundColor ?? "")} onChange={v=>patchItemStyle(selected.id,item.id,{backgroundColor:v})} placeholder="#ffffff"/>
                    </div>
                    <div className="mt-3 grid gap-3 md:grid-cols-4">
                      <Field label="Màu viền" value={String((item as any).style?.borderColor ?? "")} onChange={v=>patchItemStyle(selected.id,item.id,{borderColor:v})} placeholder="#ddd"/>
                      <label><div className="mb-1 text-xs font-semibold text-neutral-500">Shadow</div>
                        <select value={(item as any).style?.shadow||"NONE"} onChange={e=>patchItemStyle(selected.id,item.id,{shadow:e.target.value})} className="h-11 w-full rounded-xl border px-3 text-sm">
                          <option value="NONE">Không</option><option value="SOFT">Nhẹ</option><option value="MEDIUM">Vừa</option><option value="STRONG">Đậm</option>
                        </select>
                      </label>
                      <label><div className="mb-1 text-xs font-semibold text-neutral-500">Ảnh hiển thị</div>
                        <select value={(item as any).style?.imageFit||"COVER"} onChange={e=>patchItemStyle(selected.id,item.id,{imageFit:e.target.value})} className="h-11 w-full rounded-xl border px-3 text-sm">
                          <option value="COVER">Cover</option><option value="CONTAIN">Contain</option>
                        </select>
                      </label>
                      <label><div className="mb-1 text-xs font-semibold text-neutral-500">Vị trí ảnh</div>
                        <select value={(item as any).style?.imagePosition||"CENTER"} onChange={e=>patchItemStyle(selected.id,item.id,{imagePosition:e.target.value})} className="h-11 w-full rounded-xl border px-3 text-sm">
                          <option value="CENTER">Giữa</option><option value="TOP">Trên</option><option value="BOTTOM">Dưới</option><option value="LEFT">Trái</option><option value="RIGHT">Phải</option>
                        </select>
                      </label>
                    </div>
                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      <label><div className="mb-1 text-xs font-semibold text-neutral-500">Hiệu ứng vào màn hình</div>
                        <select value={(item as any).style?.enterAnimation||"NONE"} onChange={e=>patchItemStyle(selected.id,item.id,{enterAnimation:e.target.value})} className="h-11 w-full rounded-xl border px-3 text-sm">
                          <option value="NONE">Không</option><option value="FADE">Fade</option><option value="FADE_UP">Fade + đi lên</option><option value="ZOOM_IN">Zoom in</option>
                        </select>
                      </label>
                      <label><div className="mb-1 text-xs font-semibold text-neutral-500">Hover</div>
                        <select value={(item as any).style?.hoverEffect||"NONE"} onChange={e=>patchItemStyle(selected.id,item.id,{hoverEffect:e.target.value})} className="h-11 w-full rounded-xl border px-3 text-sm">
                          <option value="NONE">Không</option><option value="LIFT">Nhấc nhẹ</option><option value="ZOOM">Zoom ảnh</option><option value="BRIGHTEN">Sáng hơn</option>
                        </select>
                      </label>
                    </div>

</details>                  </details></div>
              </fieldset>}
            </section>)}
            {canEdit ? <button onClick={()=>addItem(selected.id)} className="w-full rounded-lg border border-dashed bg-white py-2 text-xs font-semibold text-neutral-600">+ Thêm thẻ vào block này</button> : null}
          </>:null}
        </div>}
      </main>
    </div>
  </div>
}

function Field({label,value,onChange,placeholder="",onPaste,disabled=false,numeric=false}:{label:string;value:string;onChange:(v:string)=>void;placeholder?:string;onPaste?:(event:ClipboardEvent<HTMLInputElement>)=>void;disabled?:boolean;numeric?:boolean}){
  return <label><div className="mb-1 text-xs font-semibold text-neutral-500">{label}</div>{numeric?<NumberStepper value={Number(value)||0} min={numericBounds(label)[0]} max={numericBounds(label)[1]} step={numericBounds(label)[2]} disabled={disabled} onChange={v=>onChange(String(v))}/>:<input value={value} placeholder={placeholder} disabled={disabled} onPaste={onPaste} onChange={e=>onChange(e.target.value)} className="h-11 w-full rounded-xl border px-3 text-sm disabled:opacity-60"/>}</label>
}
function BlockDimensionField({label,value,min,max,onChange}:{label:string;value:number;min:number;max:number;onChange:(n:number)=>void}) {return <label className="min-w-0"><span className="mb-1 block text-xs text-neutral-500">{label}</span><NumberStepper value={value} min={min} max={max} autoHeight={min===0&&label.startsWith("Cao")} onChange={onChange}/></label>;}
function BlockDimensionsEditor({block,type,settings,onChange}:{block:HomepageBlock;type:HomepageBlockType;settings:Record<string,any>;onChange:(patch:Record<string,any>)=>void}) {
  const n=(key:string,fallback:number,min:number,max:number,label:string)=><BlockDimensionField key={key} label={label} value={Number.isFinite(Number(settings[key]))&&settings[key]!=null&&settings[key]!==""?Math.max(min,Math.min(max,Number(settings[key]))):fallback} min={min} max={max} onChange={v=>onChange({[key]:v})}/>;
  const mode=settings.blockBackgroundMode==="SITE"?"SITE":settings.blockBackgroundMode==="CUSTOM"||/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(String(settings.backgroundColor||""))?"CUSTOM":"SITE";
  const grid=type==="CARD_ROW"||type==="PRODUCT_GRID"||settings.flexLayout===true;
  const heightLabel=settings.flexLayout===true?"Cao mặc định mỗi ảnh":grid?"Cao mỗi ảnh":"Cao vùng ảnh / hero";
  return <details className="mt-2 rounded-xl border bg-neutral-50 p-3"><summary className="cursor-pointer font-semibold"><span className="editor-group-icon" aria-hidden="true">↔</span>Kích thước & vị trí block <span className="editor-section-hint">Chiều rộng toàn block, nền và khoảng cách trên dưới</span></summary>
    <div className="mt-2 grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"><div className="xl:order-2"><BlockSettingsPreview block={block} kind="dimensions"/></div><div className="min-w-0 xl:order-1">
    <div className="grid grid-cols-2 gap-2">
      {n("blockWidthPct",100,20,100,"Rộng desktop (%)")}
      {n("blockHeightPx",0,0,1600,`${heightLabel} desktop (px)`)}
      {n("blockMobileWidthPct",100,20,100,"Rộng mobile (%)")}
      {n("blockMobileHeightPx",0,0,1200,`${heightLabel} mobile (px)`)}
      {n("maxWidthPx",0,0,2400,"Rộng tối đa (px, 0 = không giới hạn)")}
      <PositionPicker label="Căn block" value={settings.containerAlign||"CENTER"} onChange={v=>onChange({containerAlign:v})}/>
      <CompactSelect label="Nền block" value={mode} options={[["SITE","Theo nền website"],["CUSTOM","Màu riêng"]]} onChange={v=>onChange(v==="SITE"?{blockBackgroundMode:"SITE"}:{blockBackgroundMode:"CUSTOM",backgroundColor:settings.backgroundColor||"#ffffff"})}/>
      {mode==="CUSTOM"&&<ColorField label="Màu nền riêng" value={String(settings.backgroundColor||"")} onChange={v=>onChange({backgroundColor:v,blockBackgroundMode:"CUSTOM"})}/>}
    </div>
    <div className="mt-3 border-t pt-3 space-y-2"><div className="text-xs font-semibold">Khoảng cách với các block khác</div><div className="grid grid-cols-2 gap-2">{n("marginTopPx",0,0,240,"Cách block phía trên (px)")}{n("marginBottomPx",0,0,240,"Cách block phía dưới (px)")}</div><p className="text-xs text-neutral-500">Khoảng trống bên ngoài nền block. Nếu muốn chỉnh khoảng cách từ tiêu đề đến ảnh, mở Tiêu đề đầu block.</p><details className="rounded border bg-white p-2"><summary className="cursor-pointer text-xs font-medium">Lề ngang & khoảng trống bên trong nền (nâng cao)</summary><div className="mt-2 grid grid-cols-2 gap-2">{n("marginLeftPx",0,0,240,"Lề ngoài trái")}{n("marginRightPx",0,0,240,"Lề ngoài phải")}{n("paddingTopPx",0,0,240,"Lề trong trên")}{n("paddingBottomPx",0,0,240,"Lề trong dưới")}{n("paddingLeftPx",0,0,240,"Lề trong trái")}{n("paddingRightPx",0,0,240,"Lề trong phải")}</div><p className="mt-2 text-xs text-neutral-500">Lề trong giữ màu nền của block; lề ngoài nằm bên ngoài nền.</p><SpacingDiagram settings={settings}/></details></div>
    <p className="mt-2 text-xs leading-relaxed text-neutral-500">100% = toàn bộ chiều ngang khả dụng. Cao 0 = bố cục tự động như cũ; nhập 120px trở lên để thay đổi vùng ảnh, không thu phóng chữ. {grid?"Chiều cao áp dụng mỗi ảnh, phần chữ và số hàng tự giãn.":type==="HERO_SPLIT"?"Desktop chỉnh hai cột; mobile chỉnh ảnh Hero chính, các thẻ phụ tự giãn.":type==="FULL_BLEED_HERO"?"Giá trị desktop khác 0 ưu tiên hơn chiều cao Hero (vh); mobile giữ phần danh mục tự giãn.":"Trên mobile, nội dung dài có thể làm thẻ cao hơn giá trị đã chọn."} Khoảng cách tiêu đề đến ảnh chỉnh ở mục Tiêu đề đầu block.</p>
    <button type="button" className="mt-2 rounded-md border bg-white px-2 py-1 text-xs" onClick={()=>onChange({blockWidthPct:100,blockMobileWidthPct:100,blockHeightPx:0,blockMobileHeightPx:0,maxWidthPx:0,containerAlign:"CENTER"})}>Đặt lại kích thước</button>
    </div></div>
  </details>;
}
function CaptionHeightField({value,disabled,onChange}:{value:number;disabled:boolean;onChange:(value:number)=>void}) {
  return <label className="block"><div className="mb-1 text-xs font-semibold text-neutral-500">Chiều cao nền chữ (px)</div><NumberStepper value={value} min={48} max={200} disabled={disabled} onChange={v=>onChange(cardCaptionHeight(v))}/></label>;
}
function Area({label,value,onChange}:{label:string;value:string;onChange:(v:string)=>void}){
  return <label><div className="mb-1 text-xs font-semibold text-neutral-500">{label}</div><textarea value={value} onChange={e=>onChange(e.target.value)} rows={4} className="w-full rounded-xl border px-3 py-2 text-sm"/></label>
}

function SlideDelayField({value,disabled,onChange}:{value:number;disabled:boolean;onChange:(ms:number)=>void}) {
  return <label><div className="mb-1 text-xs font-semibold text-neutral-500">Đổi ảnh mỗi (giây)</div><NumberStepper value={value/1000} min={1.5} max={60} step={.5} disabled={disabled} onChange={v=>onChange(slideDelayMs(v*1000))}/></label>;
}

function HeroVideoEditor({item,disabled,canUpload,onChange,onUpload}:{item:HomepageItem;disabled:boolean;canUpload:boolean;onChange:(p:Partial<HeroVideoItem>)=>void;onUpload:(index:number,file:File)=>void}) {
  const c=heroVideoConfig(item);
  const [failedUrls,setFailedUrls]=useState<Record<string,boolean>>({});
  function setUrl(i:number,url:string){const urls=c.urls.slice();urls[i]=url;onChange({videoUrls:urls,videoUrl:urls[0]});}
  return <fieldset disabled={disabled} className="space-y-3 rounded-xl border bg-neutral-50 p-3">
    <div className="text-sm font-semibold">Bố cục video Hero</div>
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{([['wide','1 ngang'],['portrait1','1 đứng'],['portrait2','2 đứng'],['portrait3','3 đứng']] as const).map(([value,label])=><button type="button" key={value} onClick={()=>onChange({videoLayout:value})} className={`rounded-lg border bg-white p-2 text-xs ${c.layout===value?'ring-2 ring-black':''}`}>
      <div className="mb-2 flex h-14 justify-center gap-1 bg-neutral-100 p-1">{Array.from({length:value==='portrait3'?3:value==='portrait2'?2:1},(_,i)=><div key={i} className={`bg-neutral-400 ${value==='wide'?'w-full':value==='portrait1'?'w-8':'flex-1'}`}/>)}</div>{label}</button>)}</div>
    <div className="grid gap-2 md:grid-cols-2"><label className="text-xs">Hiển thị điện thoại<select className="mt-1 w-full rounded-lg border bg-white p-2" value={c.mobile} onChange={e=>onChange({videoMobile:e.target.value as HeroVideoFields['videoMobile']})}><option value="first">Chỉ video đầu (to, dễ xem)</option><option value="all">Tất cả video song song</option></select></label>
    <label className="text-xs">Cách lấp khung<select className="mt-1 w-full rounded-lg border bg-white p-2" value={c.fit} onChange={e=>onChange({videoFit:e.target.value as HeroVideoFields['videoFit']})}><option value="cover">Lấp đầy khung</option><option value="contain">Giữ trọn video</option></select></label></div>
    <label className="block text-xs">Khoảng cách video: {c.gap}px<input className="block w-full" type="range" min={0} max={24} value={c.gap} onChange={e=>onChange({videoGap:Number(e.target.value)})}/></label>
    <div className="space-y-3 rounded-lg border bg-white p-3">
      <div className="text-sm font-semibold">Kích thước & căn video</div>
      <label className="block text-xs">Chiều rộng nhóm video: {c.width}%<input type="range" min={25} max={100} value={c.width} onChange={e=>onChange({videoGroupWidth:Number(e.target.value)})} className="block w-full"/></label>
      <div className="grid gap-2 md:grid-cols-2">
        <label className="text-xs">Căn nhóm video<select className="mt-1 w-full rounded-lg border p-2" value={c.align} onChange={e=>onChange({videoAlign:e.target.value as HeroVideoFields['videoAlign']})}><option value="left">Trái</option><option value="center">Giữa</option><option value="right">Phải</option></select></label>
        <label className="text-xs">Chia khung<select className="mt-1 w-full rounded-lg border p-2" value={c.sizing} onChange={e=>onChange({videoSizing:e.target.value as HeroVideoFields['videoSizing']})}><option value="natural">Theo tỷ lệ gốc · sát nhau</option><option value="equal">Chia đều chiều rộng</option></select></label>
        <label className="text-xs">Nền khoảng trống<select className="mt-1 w-full rounded-lg border p-2" value={c.background} onChange={e=>onChange({videoBackground:e.target.value as HeroVideoFields['videoBackground']})}><option value="theme">Nền chung website</option><option value="transparent">Trong suốt</option><option value="custom">Màu tùy chọn</option></select></label>
        {c.background==="custom"&&<label className="text-xs">Màu nền<input type="color" value={c.backgroundColor} onChange={e=>onChange({videoBackgroundColor:e.target.value})} className="block h-9 w-full"/></label>}
      </div>
      <div className="flex h-24 items-center bg-neutral-200" style={{justifyContent:c.align==="left"?"flex-start":c.align==="right"?"flex-end":"center",background:c.background==="custom"?c.backgroundColor:undefined}}><div className="flex h-full items-center" style={{width:`${c.width}%`,gap:c.gap/4,justifyContent:"center"}}>{Array.from({length:c.count},(_,i)=><div key={i} className="grid h-full place-items-center bg-neutral-500 text-white text-xs" style={c.sizing==="natural"&&c.layout!=="wide"?{aspectRatio:"9/16",maxWidth:`${100/c.count}%`}:{flex:1}}>V{i+1}</div>)}</div></div>
      <p className="text-xs text-neutral-500">Theo tỷ lệ gốc giữ nguyên toàn bộ hình, video nằm sát nhau; chiều rộng thực tế có thể nhỏ hơn mức tối đa để không kéo méo hình.</p>
    </div>
    <div className="space-y-3 rounded-lg border bg-white p-3">
      <div className="text-sm font-semibold">Âm thanh video Hero</div>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={c.soundDefault} disabled={disabled} onChange={e=>onChange({videoSoundDefault:e.target.checked})}/> Bật âm thanh Hero</label>
      <label className="block text-xs">Video phát âm thanh mặc định<select className="mt-1 w-full rounded-lg border p-2" value={Math.min(c.audioIndex,c.count-1)} onChange={e=>onChange({videoAudioIndex:Number(e.target.value)})}>{Array.from({length:c.count},(_,i)=><option key={i} value={i}>Video {i+1}</option>)}</select></label>
      <label className="block text-xs">Âm lượng: {c.volume}%<input type="range" min={1} max={100} value={c.volume} onChange={e=>onChange({videoVolume:Number(e.target.value)})} className="block w-full"/></label>
      <div className="grid gap-3 md:grid-cols-2">
        {([
          ["videoShowMute",c.showMute,"Hiện nút bật / tắt tiếng"],
          ["videoShowPause",c.showPause,"Hiện nút phát / tạm dừng"],
          ["videoSoundOnce",c.soundOnce,"Âm thanh chỉ phát một lượt"],
          ["videoPauseOffscreen",c.pauseOffscreen,"Tạm dừng khi cuộn khỏi video (50%)"],
          ["videoClickReplay",c.clickReplay,"Bấm video để phát lại âm thanh"],
        ] as const).map(([key,checked,label])=><label key={key} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={checked} onChange={e=>onChange({[key]:e.target.checked})}/>{label}</label>)}
      </div>
      <button type="button" className="rounded-lg border px-3 py-2 text-xs" onClick={()=>onChange({videoShowMute:true,videoShowPause:true,videoSoundOnce:true,videoPauseOffscreen:true,videoClickReplay:true,videoSoundDefault:false,videoAudioIndex:0,videoVolume:100})}>Khôi phục cài đặt phát video mặc định</button>
      <p className="text-xs text-neutral-500">Mặc định: tự chạy không tiếng, hiện hai nút điều khiển, âm thanh một lượt, dừng khi cuộn khỏi video và bấm để phát lại. Chỉ một video phát tiếng; trình duyệt có thể chặn tự phát có tiếng. Khôi phục không xóa video hoặc thay đổi bố cục.</p>
    </div>
    {Array.from({length:c.count},(_,i)=><div key={i} className="space-y-2 rounded-lg border bg-white p-3"><div className="text-sm font-medium">Video {i+1}</div>
      <Field label="URL MP4 / WebM (hoặc tải file)" value={c.urls[i]} onChange={v=>setUrl(i,v)} placeholder="https://.../hero.mp4" disabled={disabled}/>
      {canUpload&&<label className="block cursor-pointer rounded-lg border border-dashed p-3 text-center text-sm">+ Tải video từ máy<input type="file" accept="video/mp4,video/webm,.mp4,.webm" className="hidden" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)onUpload(i,file);}}/></label>}
      {c.urls[i]&&<><video key={c.urls[i]} src={c.urls[i]} controls playsInline preload="metadata" onError={()=>setFailedUrls(old=>({...old,[c.urls[i]]:true}))} onLoadedMetadata={()=>setFailedUrls(old=>({...old,[c.urls[i]]:false}))} className="max-h-44 w-full bg-black object-contain"/>{(/\.m3u8(?:[?#]|$)/i.test(c.urls[i])||failedUrls[c.urls[i]])&&<p role="alert" className="text-xs text-red-700">{ /\.m3u8(?:[?#]|$)/i.test(c.urls[i])?"Link HLS (.m3u8) không được hỗ trợ ổn định trên Chrome. Hãy tải MP4/WebM lên hoặc dùng URL video trực tiếp.":"Không phát được video. Kiểm tra URL hoặc tải file MP4/WebM lên."}</p>}<button type="button" className="text-xs text-red-600" onClick={()=>setUrl(i,"")}>Gỡ video</button></>}
    </div>)}
    <p className="text-xs text-neutral-500">MP4/WebM tối đa 50 MB mỗi file; nên dùng MP4 H.264, 10–20 giây. Video đứng 9:16. Có thể dùng URL trực tiếp, không dùng link trang Pinterest. Video đã tải không bị xóa khi đổi bố cục.</p>
  </fieldset>;
}


const FONT_OPTIONS = fontOptions;
function CompactSelect({label,value,options,onChange}:{label:string;value:string;options:readonly (readonly [string,string])[];onChange:(v:string)=>void}){
  return <label><span className="mb-1 block text-xs text-neutral-500">{label}</span><select className="h-8 w-full rounded-md border bg-white px-2" value={value} onChange={e=>onChange(e.target.value)}>{options.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>;
}
function ColorField({label,value,onChange}:{label:string;value:string;onChange:(v:string)=>void}){
 const valid=/^#[0-9a-f]{6}$/i.test(value);return <div><span className="mb-1 block text-xs text-neutral-500">{label}</span><div className="flex items-center gap-2"><input aria-label={label+" bảng màu"} type="color" value={valid?value:"#111111"} onChange={e=>onChange(e.target.value)} className="h-8 w-10 cursor-pointer"/><span className="text-xs">{valid?value:"Theo mặc định"}</span><button type="button" className="text-xs underline" onClick={()=>onChange("")}>Mặc định</button></div></div>;
}
const HOVER_OPTIONS = [["NONE","Không"],["COLOR","Đổi màu"],["UNDERLINE","Gạch chân"],["FADE","Mờ nhẹ"],["LIFT","Nhấc nhẹ"]] as const;
function TextAppearanceEditor({value,onChange}:{value:Record<string,any>;onChange:(patch:Record<string,any>)=>void}){
  return <div className="space-y-2"><div className="font-semibold">Màu chữ (chọn ô màu) & hiệu ứng khi rê chuột</div><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{([["titleColor","Màu tiêu đề"],["subtitleColor","Màu dòng nhỏ"],["bodyColor","Màu nội dung"],["ctaColor","Màu nút / link"],["textHoverColor","Màu hover"]] as const).map(([key,label])=><ColorField key={key} label={label} value={String(value[key]??"")} onChange={v=>onChange({[key]:v})}/>)}<CompactSelect label="Hover chữ" value={value.textHoverEffect||"NONE"} options={HOVER_OPTIONS} onChange={v=>onChange({textHoverEffect:v})}/><CompactSelect label="Font nút / link" value={value.ctaFont||"SANS"} options={FONT_OPTIONS} onChange={v=>onChange({ctaFont:v})}/><Field numeric label="Cỡ nút (px)" value={String(value.ctaFontSizePx??13)} onChange={v=>onChange({ctaFontSizePx:Math.max(8,Math.min(40,Number(v)||13))})}/><Field numeric label="Giãn chữ tiêu đề (px)" value={String(value.titleLetterSpacingPx??0)} onChange={v=>onChange({titleLetterSpacingPx:Math.max(-2,Math.min(12,Number(v)||0))})}/></div></div>;
}
// Local, read-only illustration: no changes to the stored CMS schema.
const previewFonts:Record<string,string>={SERIF:'Georgia, "Times New Roman", serif',SANS:'Arial, sans-serif',TIMES:'"Times New Roman", Times, serif',BASKERVILLE:'Baskerville, Georgia, serif',SYSTEM:'-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',VERDANA:'Verdana, sans-serif'};
function previewNumber(value:unknown,fallback:number,min:number,max:number){const n=value==null||value===""?fallback:Number(value);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):fallback;}
function previewColor(value:unknown,fallback:string){return typeof value==="string"&&/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value.trim())?value.trim():fallback;}
function BlockSettingsPreview({block,kind}:{block:HomepageBlock;kind:"heading"|"dimensions"}){
  const [device,setDevice]=useState<"desktop"|"mobile">("desktop");
  const [language,setLanguage]=useState<"VI"|"EN">("VI");
  const [hoverPart,setHoverPart]=useState<"title"|"subtitle"|null>(null);
  const [guides,setGuides]=useState(true);
  const [available,setAvailable]=useState(640);
  const frame=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{const node=frame.current;if(!node)return;const update=()=>{if(node.clientWidth>0)setAvailable(node.clientWidth);};update();if(typeof ResizeObserver==="undefined")return;const observer=new ResizeObserver(update);observer.observe(node);return()=>observer.disconnect();},[]);
  const s=block.settings||{},h=s.heading||{};
  const mobile=device==="mobile",viewport=mobile?390:1440;
  const scale=Math.min(1,Math.max(.01,available/viewport));
  const n=(v:unknown,f:number,min:number,max:number)=>previewNumber(v,f,min,max);
  const width=n(mobile?s.blockMobileWidthPct:s.blockWidthPct,100,20,100);
  const height=n(mobile?s.blockMobileHeightPx:s.blockHeightPx,0,0,mobile?1200:1600);
  const limit=n(s.maxWidthPx,0,0,2400);
  const marginL=n(s.marginLeftPx,0,0,240),marginR=n(s.marginRightPx,0,0,240);
  const pageWidth=Math.max(0,viewport-marginL-marginR);
  const blockWidth=Math.min(pageWidth*width/100,limit||pageWidth);
  const left=s.containerAlign==="LEFT"?0:s.containerAlign==="RIGHT"?pageWidth-blockWidth:(pageWidth-blockWidth)/2;
  const blockBg=s.blockBackgroundMode==="SITE"?"transparent":previewColor(s.backgroundColor,"transparent");
  const title=language==="EN"?(h.titleEn||h.titleVi||""):(h.titleVi||h.titleEn||"");
  const subtitle=language==="EN"?(h.subtitleEn||h.subtitleVi||""):(h.subtitleVi||h.subtitleEn||"");
  const titleSize=n(mobile?h.titleMobileSizePx:h.titleFontSizePx,mobile?30:48,12,mobile?80:120);
  const subtitleSize=n(mobile?h.subtitleMobileSizePx:h.subtitleFontSizePx,mobile?15:20,8,mobile?40:60);
  const headingX=mobile?Math.min(24,n(h.paddingXPx,32,0,240)):n(h.paddingXPx,32,0,240);
  const headingTop=n(h.paddingTopPx,24,0,240),headingBottom=n(h.paddingBottomPx,24,0,240),lineGap=n(h.lineGapPx,6,0,80);
  const headingWidth=n(h.maxWidthPx,0,0,2400);
  const headingVisible=h.enabled===true&&Boolean(title||subtitle);
  const items=block.items.filter(i=>(i as HeroVideoItem).enabled!==false);
  const grid=block.type==="CARD_ROW"||block.type==="PRODUCT_GRID";
  const split=block.type==="STORY_SPLIT"||block.type==="HERO_SPLIT";
  const count=block.type==="PRODUCT_GRID"?(mobile?2:4):block.type==="CARD_ROW"?Math.max(1,Math.min(items.length,mobile?2:4)):split&&!mobile?2:1;
  const innerWidth=Math.max(0,blockWidth-n(s.paddingLeftPx,0,0,240)-n(s.paddingRightPx,0,0,240));
  const photoHeight=height>0?Math.max(120,height):grid?Math.max(100,innerWidth/count*1.15):mobile?Math.max(120,innerWidth*1.1):Math.max(150,innerWidth*.44);
  const effectiveHeight=kind==="heading"?Math.min(80,photoHeight*scale):Math.min(300,Math.max(5,photoHeight*scale));
  const hoverStyle=(part:"title"|"subtitle"):CSSProperties=>hoverPart===part?{color:h.textHoverEffect==="COLOR"?previewColor(h.textHoverColor,"#777777"):undefined,textDecoration:h.textHoverEffect==="UNDERLINE"?"underline":undefined,textUnderlineOffset:4*scale,opacity:h.textHoverEffect==="FADE"?.65:undefined,transform:h.textHoverEffect==="LIFT"?`translateY(${-2*scale}px)`:undefined}:{};
  const hoverLabel=HOVER_OPTIONS.find(([value])=>value===(h.textHoverEffect||"NONE"))?.[1]||"Không";
  return <div className="mt-2 rounded-lg border border-neutral-200 bg-white p-2" aria-label={kind==="heading"?"Minh họa tiêu đề":"Minh họa kích thước"}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><div className="font-semibold text-neutral-800">{kind==="heading"?"Xem trước tiêu đề":"Minh họa kích thước block"}</div><div className="text-[10px] text-neutral-500">Tự cập nhật theo thông số đang chỉnh · không cần lưu</div></div>
      <div className="flex flex-wrap items-center gap-1">
        {([['desktop','Desktop'],['mobile','Mobile']] as const).map(([value,label])=><button type="button" key={value} aria-pressed={device===value} onClick={()=>setDevice(value)} className={`rounded-md border px-2 py-1 text-xs ${device===value?"bg-neutral-900 text-white":"bg-white text-neutral-600"}`}>{label}</button>)}
        {kind==="heading"&&(["VI","EN"] as const).map(v=><button key={v} type="button" aria-pressed={language===v} onClick={()=>setLanguage(v)} className={`rounded-md border px-2 py-1 text-xs ${language===v?"bg-neutral-900 text-white":"bg-white text-neutral-600"}`}>{v}</button>)}
        <button type="button" aria-pressed={guides} onClick={()=>setGuides(v=>!v)} className={`rounded-md border px-2 py-1 text-xs ${guides?"bg-neutral-100 text-neutral-900":"text-neutral-500"}`}>{guides?"Ẩn đường đo":"Hiện đường đo"}</button>
      </div>
    </div>
    <div className="mt-2 overflow-hidden rounded-md border bg-neutral-100 p-2">
      <div ref={frame} className="mx-auto min-w-0" style={{maxWidth:mobile?390:840}}>
        <div className="mb-1 flex items-center gap-1 text-[10px] text-neutral-500"><span className="flex-1 border-t border-neutral-400"/><span>Khung màn hình mẫu {viewport}px</span><span className="flex-1 border-t border-neutral-400"/></div>
        <div style={{position:"relative",background:"#f7f7f7",paddingTop:n(s.marginTopPx,0,0,240)*scale,paddingBottom:n(s.marginBottomPx,0,0,240)*scale}}>
          <div style={{boxSizing:"border-box",width:blockWidth*scale,marginLeft:(left+marginL)*scale,backgroundColor:blockBg,outline:guides?"1px dashed #64748b":undefined,paddingTop:n(s.paddingTopPx,0,0,240)*scale,paddingRight:n(s.paddingRightPx,0,0,240)*scale,paddingBottom:n(s.paddingBottomPx,0,0,240)*scale,paddingLeft:n(s.paddingLeftPx,0,0,240)*scale}}>
            {headingVisible?<div style={{boxSizing:"border-box",width:"100%",maxWidth:headingWidth?headingWidth*scale:undefined,margin:"0 auto",padding:`${headingTop*scale}px ${headingX*scale}px ${headingBottom*scale}px`,textAlign:h.align==="RIGHT"?"right":h.align==="CENTER"?"center":"left",position:"relative",outline:guides&&kind==="heading"?"1px dashed #94a3b8":undefined}}>
              {guides&&kind==="heading"&&<><span aria-hidden="true" style={{position:"absolute",top:0,left:0,right:0,height:headingTop*scale,background:"#93c5fd25",pointerEvents:"none"}}/><span aria-hidden="true" style={{position:"absolute",bottom:0,left:0,right:0,height:headingBottom*scale,background:"#93c5fd25",pointerEvents:"none"}}/><span aria-hidden="true" style={{position:"absolute",top:headingTop*scale,bottom:headingBottom*scale,left:0,width:headingX*scale,background:"#93c5fd25",pointerEvents:"none"}}/><span aria-hidden="true" style={{position:"absolute",top:headingTop*scale,bottom:headingBottom*scale,right:0,width:headingX*scale,background:"#93c5fd25",pointerEvents:"none"}}/></>}
              {title&&<div onMouseEnter={()=>setHoverPart("title")} onMouseLeave={()=>setHoverPart(null)} style={{fontFamily:fontFamily(h.titleFont),fontSize:titleSize*scale,lineHeight:1.12,fontWeight:n(h.titleFontWeight,400,100,900),letterSpacing:n(h.titleLetterSpacingPx,0,-2,12)*scale,color:previewColor(h.titleColor,"#111111"),overflowWrap:"anywhere",transition:"color .2s, opacity .2s, transform .2s",...Object.fromEntries(Object.entries(hoverStyle("title")).filter(([,v])=>v!==undefined))}}>{title}</div>}
              {title&&subtitle&&guides&&kind==="heading"&&lineGap>0&&<div aria-hidden="true" style={{height:lineGap*scale,background:"#fbbf2433"}}/>}
              {subtitle&&<div onMouseEnter={()=>setHoverPart("subtitle")} onMouseLeave={()=>setHoverPart(null)} style={{fontFamily:fontFamily(h.subtitleFont),fontSize:subtitleSize*scale,lineHeight:1.35,fontWeight:400,marginTop:title&&!(guides&&kind==="heading")?lineGap*scale:0,color:previewColor(h.subtitleColor,"#111111"),overflowWrap:"anywhere",transition:"color .2s, opacity .2s, transform .2s",...Object.fromEntries(Object.entries(hoverStyle("subtitle")).filter(([,v])=>v!==undefined))}}>{subtitle}</div>}
            </div>:kind==="heading"?<div className="border-b border-dashed p-2 text-center text-[10px] text-neutral-500">{h.enabled===true?"Nhập tiêu đề hoặc mô tả để xem trước":"Tiêu đề đang tắt – chỉ hiển thị ảnh"}</div>:null}
            {s.textOnly&&block.type!=="PRODUCT_GRID"?<div className="p-4 text-center" style={{fontFamily:fontFamily(s.textFont),color:previewColor(s.textColor,"#111111")}}><div style={{fontSize:n(mobile?s.textMobileSize:s.textSize,mobile?32:48,12,120)*scale}}>{s.textVi||s.textEn||"Block chữ"}</div><div>{s.bodyVi||s.bodyEn}</div><span className="underline">{s.ctaVi||s.ctaEn}</span></div>:(s.flexLayout===true||block.type==="HERO_SPLIT")?<FlexibleDiagram block={block} mobile={mobile} scale={scale}/>:<div style={{display:"grid",gridTemplateColumns:`repeat(${count},minmax(0,1fr))`,gap:count>1?Math.max(1,8*scale):0,position:"relative"}}>
              {Array.from({length:count},(_,i)=>{const item=block.type==="PRODUCT_GRID"?undefined:items[i];const src=item?.images?.find(image=>image.url)?.url;const itemStyle=item?cardStyle(item):{};const position=itemStyle.imagePosition;return <div key={i} style={{height:effectiveHeight,position:"relative",overflow:"hidden",background:"#e0e0e0"}}>{item?.mediaType==="video"?<EditorVideoPreview item={item} mobile={mobile} scale={scale}/>:src?<img src={src} alt="" loading="lazy" style={{display:"block",width:"100%",height:"100%",objectFit:itemStyle.imageFit==="CONTAIN"?"contain":"cover",objectPosition:position==="TOP"?"top":position==="BOTTOM"?"bottom":position==="LEFT"?"left":position==="RIGHT"?"right":"center"}}/>:<div className="flex h-full items-center justify-center text-[10px] text-neutral-500">{block.type==="PRODUCT_GRID"?"Ảnh SP":"Ảnh"}</div>}</div>;})}
              {guides&&kind==="dimensions"&&<div aria-hidden="true" style={{position:"absolute",top:0,bottom:0,right:2,borderRight:"1px solid #fff",display:"flex",alignItems:"center",pointerEvents:"none"}}><span className="rounded bg-black/65 px-1 text-[10px] text-white">{height?`${Math.max(120,height)}px`:"Auto"}</span></div>}
            </div>}
          </div>
        </div>
        {guides&&<div style={{width:blockWidth*scale,marginLeft:(marginL+left)*scale}} className="mt-1 flex items-center gap-1 text-[10px] text-neutral-600"><span className="min-w-0 flex-1 border-t border-neutral-500"/><span className="whitespace-nowrap">{width}%{limit?` · ≤ ${limit}px`:""}</span><span className="min-w-0 flex-1 border-t border-neutral-500"/></div>}
      </div>
    </div>
    {kind==="heading"?<div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-neutral-600"><span>Tiêu đề: <b>{titleSize}px</b></span><span>Mô tả: <b>{subtitleSize}px</b></span><span>Khoảng giữa: <b>{lineGap}px</b></span><span>Lề trên/dưới/ngang: <b>{headingTop}/{headingBottom}/{headingX}px</b></span><span>Hover: <b>{hoverLabel}</b> (di chuột vào chữ)</span>{h.link&&<span>Link: <b>đã gắn</b></span>}</div>:<div className="mt-2 grid gap-1 text-[11px] text-neutral-600 sm:grid-cols-2"><span><b>Rộng {width}%</b> – khoảng {Math.round(blockWidth)}px trong khung mẫu.</span><span><b>{height?`Cao ${Math.max(120,height)}px`:"Cao 0 = tự động"}</b> – {grid?"chỉ chiều cao mỗi ảnh":"chỉ vùng ảnh, không tính tiêu đề"}.</span><span><b>Rộng tối đa {limit||0}</b> – {limit?`không vượt ${limit}px` : "không giới hạn thêm"}.</span><span><b>Nền:</b> {blockBg==="transparent"?"theo website (màu mẫu trung tính)":blockBg}.</span></div>}
    <div className="mt-1 text-[10px] leading-relaxed text-neutral-400">{kind==="heading"?"Xanh nhạt = lề tiêu đề; vàng nhạt = khoảng giữa 2 dòng; nét đứt = ranh giới. ":"Nét đứt = ranh giới block, đường ngang = chiều rộng. "}Đây là sơ đồ thu nhỏ (khung ảnh cao có thể được rút gọn); bố cục và chiều cao tự động chỉ mang tính minh họa; xem trước trực tiếp để kiểm tra bố cục thật.</div>
  </div>;
}

function BlockHeadingEditor({block,settings,disabled,onChange}:{block:HomepageBlock;settings:Record<string,any>;disabled:boolean;onChange:(heading:Record<string,any>)=>void}){
  const h=settings.heading||{}; const patch=(v:Record<string,any>)=>onChange({...h,...v});
  const num=(key:string,fallback:number,min:number,max:number,label:string)=><label key={key}><div className="mb-1 text-xs text-neutral-500">{label}</div><NumberStepper value={Number(h[key]??fallback)} min={min} max={max} step={key==="titleFontWeight"?100:1} onChange={v=>patch({[key]:v})}/></label>;
  return <details className="mt-2 rounded-xl border bg-white p-3"><FontLoader/><summary className="cursor-pointer font-semibold"><span className="editor-group-icon" aria-hidden="true">T</span>Tiêu đề đầu block <span className="editor-section-hint">Chữ, font, màu và khoảng cách với ảnh · {h.enabled?"Bật":"Tắt"}{h.titleVi?` · ${h.titleVi}`:""}</span></summary><div className="mt-2 grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"><div className="min-w-0 xl:order-2"><BlockSettingsPreview block={block} kind="heading"/></div><fieldset disabled={disabled} className="min-w-0 space-y-2 xl:order-1"><label className="flex items-center gap-2"><input type="checkbox" checked={h.enabled===true} onChange={e=>patch({enabled:e.target.checked})}/> Hiển thị tiêu đề phía trên block</label><div className="grid gap-2 md:grid-cols-2"><Field label="Tiêu đề VI" value={h.titleVi||""} onChange={v=>patch({titleVi:v})}/><Field label="Tiêu đề EN" value={h.titleEn||""} onChange={v=>patch({titleEn:v})}/><Field label="Dòng mô tả VI" value={h.subtitleVi||""} onChange={v=>patch({subtitleVi:v})}/><Field label="Dòng mô tả EN" value={h.subtitleEn||""} onChange={v=>patch({subtitleEn:v})}/><Field label="Link tiêu đề (không bắt buộc)" value={h.link||""} onChange={v=>patch({link:v})}/></div><div className="grid grid-cols-2 gap-2"><CompactSelect label="Font tiêu đề" value={h.titleFont||"SERIF"} options={FONT_OPTIONS} onChange={v=>patch({titleFont:v})}/><CompactSelect label="Font mô tả" value={h.subtitleFont||"SERIF"} options={FONT_OPTIONS} onChange={v=>patch({subtitleFont:v})}/>{num("titleFontSizePx",48,12,120,"Cỡ tiêu đề (px)")}{num("subtitleFontSizePx",20,8,60,"Cỡ mô tả (px)")}{num("titleMobileSizePx",30,12,80,"Tiêu đề mobile (px)")}{num("subtitleMobileSizePx",15,8,40,"Mô tả mobile (px)")}<ColorField label="Màu tiêu đề" value={h.titleColor||"#111111"} onChange={v=>patch({titleColor:v})}/><ColorField label="Màu mô tả" value={h.subtitleColor||"#111111"} onChange={v=>patch({subtitleColor:v})}/><PositionPicker label="Căn chữ" value={h.align||"LEFT"} onChange={v=>patch({align:v})}/>{num("titleFontWeight",400,100,900,"Độ đậm tiêu đề")}{num("titleLetterSpacingPx",0,-2,12,"Giãn chữ (px)")}{num("lineGapPx",6,0,80,"Cách tiêu đề đến mô tả (px)")}{num("paddingTopPx",24,0,240,"Khoảng trống trước tiêu đề (px)")}{num("paddingBottomPx",24,0,240,"Cách tiêu đề đến ảnh (px)")}{num("paddingXPx",32,0,240,"Lề ngang (px)")}{num("maxWidthPx",0,0,2400,"Max width (0 = full)")}<CompactSelect label="Hover chữ" value={h.textHoverEffect||"NONE"} options={HOVER_OPTIONS} onChange={v=>patch({textHoverEffect:v})}/><ColorField label="Màu hover" value={h.textHoverColor||"#777777"} onChange={v=>patch({textHoverColor:v})}/></div></fieldset></div></details>;
}

function FlexibleLayoutEditor({block,disabled,onChange,onAddItem,onItemChange,selectedItemId,onSelectItem}:{block:HomepageBlock;disabled:boolean;onChange:(p:Record<string,any>)=>void;onAddItem:()=>void;selectedItemId:string;onSelectItem:(id:string)=>void;onItemChange:(item:HomepageItem,v:Record<string,any>)=>void}){
 const s=block.settings||{},flex=s.flexLayout===true;const [mobile,setMobile]=useState(false);const setItemId=onSelectItem;
 const items=block.items.filter(i=>(i as HeroVideoItem).enabled!==false),item=items.find(i=>i.id===selectedItemId)||items[0];
 const n=(k:string,f:number,min:number,max:number,label:string)=><label key={k} className="text-xs">{label}<NumberStepper value={Number(s[k]??f)} min={min} max={max} onChange={v=>onChange({flexLayout:true,[k]:v})}/></label>;
 
 return <details className="rounded-xl border p-3"><summary className="cursor-pointer font-semibold"><span className="editor-group-icon" aria-hidden="true">▦</span>Bố cục & kích thước từng ảnh <span className="editor-section-hint">Số cột, vị trí, tỷ lệ và khoảng cách ảnh · {flex?"Linh hoạt":"Mẫu cố định"}</span></summary><div className="mt-2 grid items-start gap-3 xl:grid-cols-2"><fieldset disabled={disabled} className="space-y-3 min-w-0"><p className="text-xs text-neutral-500">{flex?"Chỉnh từng ô ảnh/video. Một thẻ nhiều ảnh là slideshow.":"Giữ mẫu gốc đến khi chỉnh số cột hoặc kích thước riêng; thay đổi sẽ chuyển sang lưới linh hoạt."}</p>{flex&&<button type="button" className="rounded border px-2 py-1 text-xs" onClick={()=>onChange({flexLayout:false})}>Khôi phục bố cục mẫu</button>}<div className="grid grid-cols-4 gap-1">{[1,2,3,4].map(v=><button key={v} type="button" aria-pressed={Number(s[mobile?"flexMobileColumns":"flexColumns"]??(mobile?1:2))===v} className={`rounded border p-2 ${Number(s[mobile?"flexMobileColumns":"flexColumns"]??(mobile?1:2))===v?"border-neutral-900 bg-neutral-100":""}`} onClick={()=>onChange({flexLayout:true,[mobile?"flexMobileColumns":"flexColumns"]:v,mediaCarousel:false})}><span className="grid gap-0.5 mb-1" style={{gridTemplateColumns:`repeat(${v},1fr)`}}>{Array.from({length:v*2},(_,i)=><span key={i} className="h-3 rounded-sm bg-neutral-300"/>)}</span>{v} cột</button>)}</div>{!s.mediaCarousel?<div className="grid grid-cols-2 gap-2">{n(mobile?"flexMobileColumns":"flexColumns",mobile?1:2,1,mobile?4:6,"Số cột")}{n(mobile?"flexMobileGap":"flexGap",mobile?8:12,0,200,"Cách ngang (px)")}{n(mobile?"flexMobileRowGap":"flexRowGap",mobile?8:12,0,200,"Cách dọc (px)")}</div>:<p className="text-xs">Đang dùng dãy vuốt ngang. Chỉnh rộng từng thẻ bên dưới.</p>}{item&&<div className="rounded-lg border p-2 space-y-2"><div className="flex flex-wrap items-center justify-between gap-1"><div className="font-semibold">Kích thước từng ảnh / video</div><span className="rounded bg-neutral-100 px-2 py-1 text-xs">{mobile?"Mobile":"Desktop"}</span></div><div className="flex flex-wrap gap-1">{items.map((it,i)=><button type="button" key={it.id} onClick={()=>setItemId(it.id)} aria-pressed={it.id===item.id} className={`rounded border px-2 py-1 ${it.id===item.id?"bg-neutral-900 text-white":"bg-white"}`}>{i+1} · {it.mediaType==="video"?"Video":"Ảnh"}</button>)}</div>{!s.mediaCarousel&&<div className="editor-row-placement"><PositionPicker label="Đặt ảnh riêng một hàng" value={cardStyle(item)[mobile?"flexMobileNewRow":"flexNewRow"]===true&&Number(cardStyle(item)[mobile?"flexMobileSpan":"flexSpan"]??1)===flexNumber(s[mobile?"flexMobileColumns":"flexColumns"],mobile?1:2,1,mobile?4:6)?cardStyle(item)[mobile?"flexMobileAlign":"flexAlign"]||"CENTER":""} onChange={v=>{if(!flex)onChange({flexLayout:true});onItemChange(item,{[mobile?"flexMobileSpan":"flexSpan"]:flexNumber(s[mobile?"flexMobileColumns":"flexColumns"],mobile?1:2,1,mobile?4:6),[mobile?"flexMobileAlign":"flexAlign"]:v,[mobile?"flexMobileNewRow":"flexNewRow"]:true});}}/><p className="text-xs text-neutral-500">Chọn vị trí để ảnh chiếm riêng một hàng. Rộng ảnh bên dưới quyết định kích thước.</p></div>}<FlexibleSizeFields key={item.id+String(mobile)} item={item} settings={s} mobile={mobile} onChange={v=>{if(!flex)onChange({flexLayout:true,flexColumns:s.flexColumns??(block.type==="STORY_SPLIT"?2:block.type==="CARD_ROW"?3:block.type==="HERO_SPLIT"?2:1),flexMobileColumns:s.flexMobileColumns??1});onItemChange(item,v);}}/></div>}<button type="button" className="rounded border px-3 py-2 text-xs" onClick={onAddItem}>+ Thêm ảnh / video vào block này</button></fieldset><div className="min-w-0 self-start"><div className="flex gap-1 mb-2">{[false,true].map(m=><button key={String(m)} type="button" aria-pressed={m===mobile} className={`rounded border px-3 py-1 ${m===mobile?"bg-neutral-900 text-white":"bg-white"}`} onClick={()=>setMobile(m)}>{m?"Mobile":"Desktop"}</button>)}</div><div className="rounded border bg-neutral-50 p-2" style={{maxWidth:mobile?390:undefined,margin:"auto"}}><FlexibleDiagram block={block} mobile={mobile} selectedId={item?.id} onSelect={setItemId}/></div><p className="text-xs text-neutral-500 mt-1">{"Bấm ảnh để chọn thẻ cần chỉnh kích thước."} Dùng xem trước trực tiếp để kiểm tra giao diện thật.</p></div></div></details>;
}
const flexNumber=(v:unknown,d:number,min:number,max:number)=>v==null||v===""||!Number.isFinite(Number(v))?d:Math.max(min,Math.min(max,Number(v)));
function FlexibleSizeFields({item,settings:s,mobile,onChange}:{item:HomepageItem;settings:Record<string,any>;mobile:boolean;onChange:(v:Record<string,any>)=>void}){
 const st=cardStyle(item), key=(d:string,m:string)=>mobile?m:d, carousel=s.mediaCarousel===true;
 const n=(k:string,f:number,min:number,max:number,label:string)=><label key={k} className="text-xs">{label}<NumberStepper value={flexNumber(st[k],f,min,max)} min={min} max={max} onChange={v=>onChange({[k]:v})}/></label>;
 const ratioKey=key("flexRatio","flexMobileRatio"),alignKey=key("flexAlign","flexMobileAlign"),widthKey=key("flexWidthPct","flexMobileWidthPct"),carouselKey=key("flexCarouselWidth","flexMobileCarouselWidth"),rowKey=key("flexNewRow","flexMobileNewRow");
 const ratios=[["1:1","Vuông 1:1"],["4:5","Dọc 4:5"],["3:4","Dọc 3:4"],["4:3","Ngang 4:3"],["16:9","Ngang 16:9"],["2:1","Ngang 2:1"]] as const;
 return <div className="space-y-2"><div className="grid grid-cols-2 gap-2">{carousel?<div className="space-y-1"><label className="flex items-center gap-1"><input type="checkbox" checked={flexNumber(st[carouselKey],0,0,100)===0} onChange={e=>onChange({[carouselKey]:e.target.checked?0:flexNumber(mobile?s.carouselMobileWidth:s.carouselWidth,mobile?65:32,20,100)})}/> Rộng theo nhóm</label>{flexNumber(st[carouselKey],0,0,100)>0&&n(carouselKey,mobile?65:32,20,100,"Rộng thẻ trong dãy (%)")}</div>:n(key("flexSpan","flexMobileSpan"),1,1,flexNumber(s[mobile?"flexMobileColumns":"flexColumns"],mobile?1:2,1,mobile?4:6),"Số cột chiếm dụng")}{!carousel&&n(widthKey,100,10,100,"Rộng ảnh trong ô (%)")}<CompactSelect label="Tỷ lệ ảnh" value={st[ratioKey]||st.flexRatio||"4:5"} options={ratios} onChange={v=>onChange({[ratioKey]:v})}/>{n(key("flexHeight","flexMobileHeight"),0,0,mobile?1200:1600,"Cao ảnh (px; 0 = tự động)")}{n("flexInset",0,0,100,"Khoảng trống quanh thẻ (px)")}{!carousel&&<PositionPicker label="Căn ảnh trong ô" value={st[alignKey]||"CENTER"} onChange={v=>onChange({[alignKey]:v})}/>}</div>{!carousel&&<label className="flex items-center gap-2"><input type="checkbox" checked={st[rowKey]===true} onChange={e=>onChange({[rowKey]:e.target.checked})}/> Bắt đầu hàng mới</label>}<p className="text-xs text-neutral-500">{carousel?"Theo nhóm = dùng chiều rộng chung; bỏ chọn để chỉnh 20–100% chiều ngang dãy.":"Số cột quyết định ô chiếm bao nhiêu chỗ. Rộng ảnh 70% chỉ thu ảnh trong ô, không đẩy ảnh bên cạnh."}</p></div>;
}
function FlexibleDiagram({block,mobile,selectedId,onSelect,scale:providedScale}:{block:HomepageBlock;mobile:boolean;selectedId?:string;onSelect?:(id:string)=>void;scale?:number}){
 const ref=useRef<HTMLDivElement>(null),[width,setWidth]=useState(390);useEffect(()=>{const el=ref.current;if(!el)return;const obs=new ResizeObserver(()=>setWidth(el.clientWidth||390));obs.observe(el);return()=>obs.disconnect();},[]);
 const scale=providedScale??Math.min(1,width/(mobile?390:1440)),s=block.settings||{},flex=s.flexLayout===true,carousel=flex&&s.mediaCarousel===true;
 const cols=flex?Math.round(flexNumber(mobile?s.flexMobileColumns:s.flexColumns,mobile?1:2,1,mobile?4:6)):block.type==="HERO_SPLIT"?(mobile?2:4):block.type==="STORY_SPLIT"?(mobile?1:2):block.type==="CARD_ROW"?(mobile?2:3):1;
 const items=block.items.filter(i=>(i as HeroVideoItem).enabled!==false),visible=flex?items:block.type==="HERO_SPLIT"?items.slice(0,6):block.type==="FULL_BLEED_HERO"&&s.showAllHeroCards===true?items:block.type==="STORY_WIDE"||block.type==="FULL_BLEED_HERO"?items.slice(0,1):block.type==="STORY_SPLIT"?items.slice(0,2):items;
 return <div ref={ref}><div style={{display:carousel?"flex":"grid",overflowX:carousel?"auto":undefined,gridTemplateColumns:`repeat(${cols},minmax(0,1fr))`,alignItems:"start",columnGap:flexNumber(mobile?s.flexMobileGap:s.flexGap,mobile?8:12,0,200)*scale,rowGap:flexNumber(mobile?s.flexMobileRowGap:s.flexRowGap,mobile?8:12,0,200)*scale}}>{visible.map((item,i)=>{const st=cardStyle(item),span=flex?Math.round(flexNumber(mobile?st.flexMobileSpan:st.flexSpan,1,1,cols)):block.type==="HERO_SPLIT"&&i<2?2:1,src=item.images?.[0]?.url,custom=flexNumber(mobile?st.flexMobileCarouselWidth:st.flexCarouselWidth,0,0,100),basis=custom?Math.max(20,custom):flexNumber(mobile?s.carouselMobileWidth:s.carouselWidth,mobile?65:32,20,100),align=mobile?st.flexMobileAlign:st.flexAlign,mediaWidth=flex&&!carousel?flexNumber(mobile?st.flexMobileWidthPct:st.flexWidthPct,100,10,100):100,h=flexNumber(mobile?st.flexMobileHeight:st.flexHeight,0,0,1600),ratio=flex?(mobile?st.flexMobileRatio||st.flexRatio||"4:5":st.flexRatio||"4:5").replace(":","/"):!mobile&&block.type==="HERO_SPLIT"&&i===0?"3/5":"4/3";return <div key={item.id} style={{flex:carousel?`0 0 ${basis}%`:undefined,gridColumn:flex&&(mobile?st.flexMobileNewRow:st.flexNewRow)?`1 / span ${span}`:`span ${span}`,gridRow:!flex&&block.type==="HERO_SPLIT"&&!mobile&&i===0?"span 3":undefined,minWidth:0,padding:flex?flexNumber(st.flexInset,0,0,100)*scale:0,boxSizing:"border-box"}}><button type="button" onClick={()=>onSelect?.(item.id)} disabled={!onSelect} aria-label={onSelect?`Chọn thẻ ${i+1}`:`Thẻ ${i+1} · mẫu minh họa`} aria-pressed={onSelect?selectedId===item.id:undefined} style={{display:"block",position:"relative",width:`${mediaWidth}%`,marginLeft:align==="LEFT"?0:"auto",marginRight:align==="RIGHT"?0:"auto",height:flex&&h>0?h*scale:undefined,aspectRatio:ratio,background:"#dedbd5",overflow:"hidden",outline:selectedId===item.id?"2px solid #64748b":"none",outlineOffset:-2,padding:0,border:0}}>{src&&item.mediaType!=="video"?<img src={src} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/>:item.mediaType==="video"?<EditorVideoPreview item={item} mobile={mobile} scale={scale}/>:null}{flex&&s.innerFrame&&<span style={{position:"absolute",inset:flexNumber(s.frameInset,10,0,50)*scale,border:`${Math.max(.5,flexNumber(s.frameWidth,1,1,8)*scale)}px solid ${s.frameColor||"#c8b47b"}`,borderRadius:flexNumber(s.frameRadius,12,0,60)*scale,pointerEvents:"none"}}/>}<span style={{position:"absolute",left:4,top:4,background:"#fffD",fontSize:10,padding:"2px 4px"}}>{i+1} · {item.mediaType==="video"?"Video":"Ảnh"}</span>{flex&&<span style={{position:"absolute",inset:4,display:"flex",flexDirection:"column",justifyContent:st.textPositionY==="TOP"?"flex-start":st.textPositionY==="CENTER"?"center":"flex-end",textAlign:st.textAlign==="RIGHT"?"right":st.textAlign==="LEFT"?"left":"center",pointerEvents:"none"}}>{([['subtitle',item.subtitleVi],['title',item.titleVi],['body',item.bodyVi],['cta',item.ctaVi]] as const).map(([role,text])=>text&&<span key={role} style={{fontFamily:fontFamily(st[role+"Font"]),color:st[role+"Color"]||"#fff",fontSize:flexNumber((mobile?st[role+"MobileSizePx"]:undefined)??st[role+"FontSizePx"],role==="title"?(mobile?24:32):14,8,120)*scale,overflowWrap:"anywhere"}}>{text}</span>)}</span>}</button></div>})}</div></div>;
}
function FlexibleItemEditor({item,onChange}:{item:HomepageItem;onChange:(v:Record<string,any>)=>void}){
 const st=cardStyle(item);
 return <details className="rounded border p-2"><summary className="font-semibold">Lớp phủ & cỡ chữ mobile riêng</summary><div className="mt-2 space-y-2"><p className="text-xs text-neutral-500">Chỉnh kích thước và căn ảnh ở mục Bố cục phía trên.</p><div className="grid grid-cols-2 gap-2"><label>Lớp phủ tối (%)<NumberStepper value={flexNumber(st.flexOverlay,24,0,85)} min={0} max={85} onChange={v=>onChange({flexOverlay:v})}/></label>{([['title','Tiêu đề'],['subtitle','Dòng nhỏ'],['body','Nội dung'],['cta','Nút']] as const).map(([role,label])=><label key={role}>{label} mobile (px)<NumberStepper value={flexNumber(st[role+"MobileSizePx"],role==="title"?24:14,8,100)} min={8} max={100} onChange={v=>onChange({[role+"MobileSizePx"]:v})}/></label>)}</div></div></details>;
}

function SpacingDiagram({settings:s}:{settings:Record<string,any>}){const v=(k:string)=>Math.min(36,Math.max(0,Number(s[k]||0)*.3));return <div className="mt-2 rounded border bg-neutral-100 p-2 text-center text-[10px]"><div className="bg-neutral-300 p-1">Block phía trên</div><div className="text-neutral-600" style={{paddingTop:v("marginTopPx")}}>Lề ngoài trên · {s.marginTopPx??0}px</div><div className="bg-blue-100 border border-blue-300" style={{marginLeft:v("marginLeftPx"),marginRight:v("marginRightPx"),paddingTop:v("paddingTopPx"),paddingBottom:v("paddingBottomPx"),paddingLeft:v("paddingLeftPx"),paddingRight:v("paddingRightPx")}}><div className="text-blue-900">Lề trong · nền block</div><div className="bg-neutral-700 text-white p-3">Tiêu đề / ảnh</div></div><div className="text-neutral-600" style={{paddingBottom:v("marginBottomPx")}}>Lề ngoài dưới · {s.marginBottomPx??0}px</div><div className="bg-neutral-300 p-1">Block phía dưới</div></div>}

function numericBounds(label:string):[number,number,number]{const l=label.toLowerCase();if(l.includes("line-height"))return [.5,3,.05];if(l.includes("độ đậm"))return [100,900,100];if(l.includes("(ms)"))return [1500,60000,500];if(l.includes("số sản phẩm"))return [1,48,1];if(l.includes("cột trái"))return [35,75,1];if(l.includes("viền"))return [0,12,1];if(l.includes("bo góc"))return [0,50,1];if(l.includes("(%)"))return [0,100,1];if(l.includes("giãn chữ"))return [-2,12,.5];if(l.includes("cỡ"))return [8,120,1];if(l.includes("độ rộng"))return [0,1600,10];return [0,240,1];}
function PositionPicker({label,value,onChange}:{label:string;value:string;onChange:(v:string)=>void}){return <div className="editor-position"><span className="text-xs text-neutral-500">{label}</span><div role="group" aria-label={label} className="editor-segment">{([["LEFT","Trái"],["CENTER","Giữa"],["RIGHT","Phải"]] as const).map(([v,l])=><button key={v} type="button" aria-pressed={value===v} onClick={()=>onChange(v)}><span className="editor-position-icon" style={{justifyContent:v==="LEFT"?"flex-start":v==="RIGHT"?"flex-end":"center"}}><span/></span>{l}</button>)}</div></div>;}

function EditorVideoPreview({item,mobile,scale}:{item:HomepageItem;mobile:boolean;scale:number}){const c=heroVideoConfig(item),urls=c.urls.slice(0,mobile&&c.mobile==="first"?1:c.count).filter(Boolean);return <span style={{position:"absolute",inset:0,display:"flex",gap:c.gap*scale,justifyContent:c.align==="left"?"flex-start":c.align==="right"?"flex-end":"center",background:"#dedbd5"}}>{urls.length?urls.map((url,j)=>/\.gif(?:[?#]|$)/i.test(url)?<img key={url+j} src={url} alt="" style={{width:0,flex:1,minWidth:0,height:"100%",objectFit:c.fit==="contain"?"contain":"cover"}}/>:<video key={url+j} src={url} muted playsInline autoPlay loop preload="metadata" style={{width:0,flex:1,minWidth:0,height:"100%",objectFit:c.fit==="contain"?"contain":"cover",pointerEvents:"none"}}/>):<span style={{margin:"auto"}}>Chưa có video</span>}</span>;}

// Non-interactive, scaled overview of the complete block; safe inside the sidebar button.
function BlockThumbnail({block,landing=false}:{block:HomepageBlock;landing?:boolean}){
 const s=block.settings||{}, all=block.items||[],items=all.filter(i=>(i as HeroVideoItem).enabled!==false), flex=s.flexLayout===true&&block.type!=="PRODUCT_GRID", carousel=flex&&s.mediaCarousel===true;
 const ref=useRef<HTMLDivElement>(null),[width,setWidth]=useState(180);
 useEffect(()=>{const el=ref.current;if(!el)return;const obs=new ResizeObserver(()=>setWidth(el.clientWidth||180));obs.observe(el);return()=>obs.disconnect()},[]);
 const scale=width/1440, gap=(v:unknown,f=12)=>Math.max(1,flexNumber(v,f,0,200)*scale), h=s.heading||{}, bg=s.blockBackgroundMode==="SITE"?"#f5f5f4":previewColor(s.backgroundColor,"#f5f5f4");
 const tile=(item:HomepageItem|undefined,ratio:string,style:CSSProperties={},key?:string|number)=>{
  const st=item?cardStyle(item):{}, src=item?.images?.find(i=>i.url)?.url,video=item?.mediaType==="video", vc=item?heroVideoConfig(item):null, urls=video&&vc?vc.urls.slice(0,vc.count).filter(Boolean):[];
  return <div key={key??item?.id} style={{position:"relative",minWidth:0,overflow:"hidden",aspectRatio:ratio,background:"#e4e4e1",...style}}>
   {urls.length? <div style={{position:"absolute",inset:0,display:"flex",gap:Math.max(0,(vc?.gap||0)*scale)}}>{urls.map((url,i)=>/\.gif(?:[?#]|$)/i.test(url)?<img key={i} src={url} alt="" loading="lazy" style={{width:0,flex:1,objectFit:"cover"}}/>:<video key={i} src={url+(!url.includes("#")?"#t=0.1":"")} muted playsInline preload="metadata" style={{width:0,flex:1,minWidth:0,objectFit:vc?.fit==="contain"?"contain":"cover"}}/>)}</div>:src?<img src={src} alt="" loading="lazy" style={{position:"absolute",inset:0,width:"100%",height:"100%",objectFit:st.imageFit==="CONTAIN"?"contain":"cover",objectPosition:String(st.imagePosition||"CENTER").toLowerCase()}}/>:null}
   {video&&<span style={{position:"absolute",top:2,left:3,color:"white",background:"#0008",fontSize:8}}>▶</span>}
   {item&&(item.titleVi||item.titleEn||item.ctaVi)&&<span style={{position:"absolute",bottom:3,left:3,right:3,color:st.titleColor||"white",textShadow:"0 1px 3px #000",fontSize:Math.max(5,Math.min(9,flexNumber(st.titleFontSizePx,32,8,120)*scale)),lineHeight:1.1,textAlign:st.textAlign==="LEFT"?"left":st.textAlign==="RIGHT"?"right":"center",overflowWrap:"anywhere"}}>{item.titleVi||item.titleEn||item.ctaVi}</span>}
   {flex&&s.innerFrame&&<span style={{position:"absolute",inset:Math.max(1,flexNumber(s.frameInset,10,0,50)*scale),border:`1px solid ${s.frameColor||"#c8b47b"}`,pointerEvents:"none"}}/>}
  </div>
 };
 const cols=Math.round(flexNumber(s.flexColumns,2,1,6));
 const heroLeft=all[0]&&(all[0] as HeroVideoItem).enabled!==false?all[0]:undefined, intro=all[1]&&(all[1] as HeroVideoItem).enabled!==false?all[1]:undefined, minis=all.slice(2,6).filter(i=>(i as HeroVideoItem).enabled!==false);
 const leftPct=flexNumber(s.leftColumnPct,57,35,75), introPct=flexNumber(s.introHeightPct,22,10,55);
 const blockWidth=flexNumber(s.blockWidthPct,100,20,100),maxWidth=flexNumber(s.maxWidthPx,0,0,2400),blockAlign=s.containerAlign;
 return <div ref={ref} aria-hidden="true" style={{width:"100%",minHeight:48,background:bg,border:"1px solid #e5e5e5",borderRadius:5,overflow:"hidden",marginBottom:8,padding:3,boxSizing:"border-box",pointerEvents:"none"}}>
  <div style={{width:`${blockWidth}%`,maxWidth:maxWidth?maxWidth*scale:undefined,marginLeft:blockAlign==="LEFT"?0:"auto",marginRight:blockAlign==="RIGHT"?0:"auto"}}>
   {h.enabled===true&&(h.titleVi||h.titleEn||h.subtitleVi||h.subtitleEn)&&<div style={{textAlign:h.align==="LEFT"?"left":h.align==="RIGHT"?"right":"center",color:previewColor(h.titleColor,"#111111"),fontFamily:fontFamily(h.titleFont),fontSize:Math.max(6,Math.min(12,flexNumber(h.titleFontSizePx,48,8,120)*scale)),paddingTop:gap(h.paddingTopPx,24),paddingBottom:gap(h.paddingBottomPx,24),overflowWrap:"anywhere"}}>{h.titleVi||h.titleEn}{(h.subtitleVi||h.subtitleEn)&&<div style={{fontSize:6,color:previewColor(h.subtitleColor,"#111111")}}>{h.subtitleVi||h.subtitleEn}</div>}</div>}
   {block.type==="PRODUCT_GRID"?<div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:3}}>{Array.from({length:Math.min(12,Math.round(flexNumber(s.limit,8,1,24)))},(_,i)=><div key={i}><div style={{aspectRatio:"4/5",background:"#ddd"}}/><div style={{height:2,background:"#aaa",margin:"3px 0",width:"75%"}}/></div>)}</div>:flex?<div style={{display:carousel?"flex":"grid",gridTemplateColumns:`repeat(${cols},minmax(0,1fr))`,gap:gap(s.flexRowGap),columnGap:gap(s.flexGap),alignItems:"start",overflow:"hidden"}}>{items.map(item=>{const st=cardStyle(item),span=Math.round(flexNumber(st.flexSpan,1,1,cols)),w=flexNumber(st.flexWidthPct,100,10,100),height=flexNumber(st.flexHeight,0,0,1600)||flexNumber(s.blockHeightPx,0,0,1600);return <div key={item.id} style={{minWidth:0,gridColumn:st.flexNewRow===true?`1 / span ${span}`:`span ${span}`,flex:carousel?`0 0 ${flexNumber(st.flexCarouselWidth,0,0,100)||flexNumber(s.carouselWidth,32,20,100)}%`:undefined,padding:flexNumber(st.flexInset,0,0,100)*scale}}>{tile(item,String(st.flexRatio||"4:5").replace(":","/"),{width:carousel?"100%":`${w}%`,marginLeft:st.flexAlign==="LEFT"?0:"auto",marginRight:st.flexAlign==="RIGHT"?0:"auto",height:height?Math.max(8,height*scale):undefined})}</div>})}</div>:block.type==="HERO_SPLIT"?<div style={{display:"grid",gridTemplateColumns:heroLeft&&(intro||minis.length)?`${leftPct}fr ${100-leftPct}fr`:"1fr",gap:gap(s.columnGapPx,0),alignItems:"stretch"}}>{heroLeft&&tile(heroLeft,"3/5",{height:"100%"})}{(intro||minis.length>0)&&<div style={{display:"flex",flexDirection:"column",gap:gap(s.cardGapPx,0),minWidth:0}}>{intro&&tile(intro,"3/1",{flex:`${introPct} 1 0`,minHeight:16})}{minis.length>0&&<div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gridAutoRows:"1fr",gap:gap(s.cardGapPx,0),flex:`${100-introPct} 1 0`}}>{minis.map(i=>tile(i,"4/5",{height:"100%"}))}</div>}</div>}</div>:<div style={{display:"grid",gridTemplateColumns:`repeat(${block.type==="STORY_SPLIT"?2:block.type==="CARD_ROW"?3:1},minmax(0,1fr))`,gap:2}}>{(block.type==="FULL_BLEED_HERO"?(landing?items:items.slice(0,1)):block.type==="STORY_WIDE"?items.slice(0,1):block.type==="STORY_SPLIT"?items.slice(0,2):items).map(i=>tile(i,block.type==="FULL_BLEED_HERO"||block.type==="STORY_WIDE"?"16/9":"4/5"))}</div>}
   {!items.length&&block.type!=="PRODUCT_GRID"&&<div style={{padding:10,textAlign:"center",fontSize:10,color:"#737373"}}>Chưa có nội dung</div>}
  </div>
 </div>
}


function CardStylePreview({item}:{item:HomepageItem}){const st=cardStyle(item);const [mobile,setMobile]=useState(false);const [en,setEn]=useState(false);const [hover,setHover]=useState(false);const valid=(v:unknown)=>typeof v==="string"&&/^#[0-9a-f]{3,8}$/i.test(v)?v:undefined;const copy=(role:string,text:string)=>text&&<span key={role} style={{fontFamily:fontFamily(st[role+"Font"]),fontSize:`${Number((mobile?st[role+"MobileSizePx"]:undefined)??st[role+"FontSizePx"]??(role==="title"?32:14))*.55}px`,color:hover&&st.textHoverEffect==="COLOR"?valid(st.textHoverColor)||"white":valid(st[role+"Color"])||"white",fontWeight:role==="title"?st.titleFontWeight||600:400,lineHeight:role==="title"?st.titleLineHeight||1.08:1.4,letterSpacing:role==="title"?Number(st.titleLetterSpacingPx||0)*.55:undefined,textDecoration:hover&&st.textHoverEffect==="UNDERLINE"?"underline":undefined,opacity:hover&&st.textHoverEffect==="FADE"?.65:1,border:role==="cta"?"1px solid currentColor":undefined,padding:role==="cta"?"4px 10px":undefined}}>{text}</span>;return <div className="editor-card-preview"><div className="flex items-center justify-between gap-2"><strong>Minh họa thẻ đang sửa</strong><div className="flex gap-1">{[false,true].map(v=><button type="button" key={String(v)} aria-pressed={mobile===v} className="rounded border px-2 py-1" onClick={()=>setMobile(v)}>{v?"Mobile":"Desktop"}</button>)}<button type="button" className="rounded border px-2" onClick={()=>setEn(v=>!v)}>{en?"EN":"VI"}</button></div></div><div onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)} style={{position:"relative",aspectRatio:mobile?"4/5":"16/10",maxWidth:mobile?260:undefined,margin:"10px auto",background:"#b6b1a7",overflow:"hidden",borderRadius:`${Number(st.radiusPct||0)}%`}}>{item.mediaType==="video"?<EditorVideoPreview item={item} mobile={mobile} scale={.55}/>:item.images?.[0]?.url?<img src={item.images[0].url} alt="" style={{width:"100%",height:"100%",objectFit:st.imageFit==="CONTAIN"?"contain":"cover"}}/>:null}<div style={{position:"absolute",inset:0,background:`rgba(0,0,0,${Number(st.flexOverlay??24)/100})`}}/><div style={{position:"absolute",inset:0,display:"flex",flexDirection:"column",gap:4,padding:`${Number(st.textInsetYPx??28)*.55}px ${Number(st.textInsetXPx??28)*.55}px`,justifyContent:st.textPositionY==="TOP"?"flex-start":st.textPositionY==="CENTER"?"center":"flex-end",alignItems:st.textAlign==="RIGHT"?"flex-end":st.textAlign==="CENTER"?"center":"flex-start",textAlign:st.textAlign==="RIGHT"?"right":st.textAlign==="CENTER"?"center":"left",transform:hover&&st.textHoverEffect==="LIFT"?"translateY(-3px)":undefined}}>{copy("subtitle",en?item.subtitleEn||item.subtitleVi:item.subtitleVi)}{copy("title",en?item.titleEn||item.titleVi:item.titleVi)}{copy("body",en?item.bodyEn||item.bodyVi:item.bodyVi)}{copy("cta",en?item.ctaEn||item.ctaVi:item.ctaVi)}</div></div><p className="text-xs text-neutral-500">Gõ nội dung ở cột trái, chọn màu và vị trí ở dưới. Rê chuột vào hình để xem hiệu ứng. Live bên cạnh dùng giao diện website thật.</p></div>;}
