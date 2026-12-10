"use client";
import NumberStepper from "./NumberStepper";
import {fontOptions} from "@/lib/font-library";
import FontLoader from "@/lib/FontLoader";
import {useRef,useState,type ReactNode,type CSSProperties} from "react";
import {heroBackground,heroFont,heroLink,heroRatio,heroMixedRows,heroRows,heroTypography,type HeroBlock,type HeroPanelConfig} from "@/lib/hero-panel";
import type {WebsiteNavigationConfig} from "@/lib/website-navigation-api";
import {uploadWebsiteImage} from "@/lib/website-products-api";

type Props={value:HeroPanelConfig;theme:string;navigation:WebsiteNavigationConfig|null;disabled:boolean;canUpload:boolean;onChange:(value:HeroPanelConfig)=>void;onBusy:(busy:boolean)=>void;onPreview:()=>void};
const field="w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-xs disabled:opacity-50";
function Field({title,children}:{title:string;children:ReactNode}){return <label className="grid gap-1 text-xs font-medium text-neutral-700"><span>{title}</span>{children}</label>}
type DesktopLayout = NonNullable<HeroPanelConfig["desktopLayout"]>;

const layouts: ReadonlyArray<{id:DesktopLayout; title:string; description:string}> = [
 {id:"GRID",title:"Lưới bên phải",description:"Các thẻ nằm cạnh nội dung Hero."},
 {id:"BAND",title:"Dải ngang dưới Hero",description:"Thẻ chia đều hàng trên nền riêng."},
 {id:"RAIL",title:"Cột truy cập nhanh",description:"Thẻ nhỏ nằm trên mép phải video."},
 {id:"MIXED",title:"Vuông và ảnh lớn",description:"Hai thẻ vuông, thẻ 8:10 trọn hàng."},
];

function LayoutThumbnail({layout,images}:{layout:DesktopLayout;images:string[]}){
 const band=layout==="BAND";
 const rail=layout==="RAIL";
 const mixed=layout==="MIXED";
 const count=mixed?3:4;
 return <span aria-hidden className="relative block h-24 overflow-hidden rounded-md border border-neutral-300 bg-[#eae4da]">
   <span className={`absolute inset-x-0 top-0 ${band?"h-1/2":"h-full"} bg-[#574938]`}>
     {images[0]&&<img src={images[0]} alt="" loading="lazy" className="h-full w-full object-cover opacity-35"/>}
     <span className="absolute left-2 top-2 h-1 w-1/4 rounded bg-white/80"/>
     <span className="absolute left-2 top-5 h-1 w-1/5 rounded bg-white/50"/>
   </span>
   <span className={`absolute grid gap-0.5 ${band?"inset-x-1 bottom-1 top-[55%] grid-cols-4":rail?"bottom-1 right-1 top-1 w-[16%] grid-cols-1":"bottom-2 right-1 top-2 w-[42%] grid-cols-2"}`}
     style={{gridTemplateRows:rail?"repeat(4,minmax(0,1fr))":mixed?"minmax(0,1fr) minmax(0,1.45fr)":undefined}}>
     {Array.from({length:count},(_,i)=><span key={i} className={`min-h-0 overflow-hidden rounded-sm border border-white/70 bg-[#b49e83] ${mixed&&i===2?"col-span-2":""}`}>
       {images.length>0&&<img alt="" src={images[i%images.length]} loading="lazy" className="h-full w-full object-cover"/>}
     </span>)}
   </span>
 </span>;
}

const fieldHints: Partial<Record<keyof HeroPanelConfig,string>> = {
 width:"Độ rộng của cả cụm danh mục so với Hero.",
 position:"Đặt cụm thẻ ở trên, giữa hoặc dưới Hero.",
 inset:"Khoảng trống từ mép Hero đến cả cụm thẻ.",
 gap:"Khoảng trống giữa các thẻ.",
 padding:"Khoảng trống giữa viền panel và thẻ.",
 radius:"Độ tròn của góc khung panel.",
 imageRadius:"Độ tròn ở bốn góc ảnh.",
 opacity:"Độ đậm của màu nền panel, không đổi độ sáng ảnh.",
 railWidth:"Chiều rộng một thẻ trong cột truy cập nhanh.",
 bandShade:"Độ tối phủ lên ảnh nền dải ngang.",
 columns:"Số ô chia theo chiều ngang của lưới.",
 productColumns:"Số cột ảnh sản phẩm sau khi mở một danh mục.",
 initialCount:"Số sản phẩm hiện trước nút Xem thêm.",
 mobilePanelWidth:"Chiều rộng của cả panel trên điện thoại.",
 mobileCategoryWidth:"Chiều rộng riêng của nhóm thẻ bên trong panel.",
 mobileGap:"Khoảng trống giữa các thẻ trên điện thoại.",
 mobilePadding:"Khoảng trống từ mép khung đến ảnh đầu tiên, khác khoảng cách giữa các ảnh.",
 mobileLabelSize:"Cỡ tên danh mục trên điện thoại.",
};
const slugOf=(link:string)=>{const m=/^\/collections\/([^/?#]+)\/?$/.exec(link);try{return m?decodeURIComponent(m[1]).toLowerCase():""}catch{return ""}};
export default function HeroPanelEditor({value:c,theme,navigation,disabled,canUpload,onChange,onBusy,onPreview}:Props){
 const previewTrack=useRef<HTMLDivElement>(null);const [previewSlide,setPreviewSlide]=useState(0);
 const [inspected,setInspected]=useState<keyof HeroPanelConfig|null>(null);
 const [previewMobile,setPreviewMobile]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [expanded,setExpanded]=useState<string|null>(null);const [drag,setDrag]=useState<string|null>(null);const current=useRef(c);current.current=c;
 const locked=disabled||busy;
 const previewTypography=heroTypography(c);
 const update=(patch:Partial<HeroPanelConfig>)=>{if(!locked)onChange({...c,...patch});};
 const patchBlock=(id:string,patch:Partial<HeroBlock>)=>update({blocks:c.blocks.map(b=>b.id===id?{...b,...patch}:b)});
 const choices=new Map<string,string>([["/collections/all","Tất cả sản phẩm"]]);
 for(const item of navigation?.items||[]){if(item.enabled===false)continue;if(heroLink(item.link))choices.set(item.link,item.labelVi||item.labelEn||item.link);for(const col of item.columns||[])for(const child of col.links||[])if(child.enabled!==false&&heroLink(child.link))choices.set(child.link,`${item.labelVi||item.labelEn} / ${child.labelVi||child.labelEn||child.link}`);}
 const collections=[...choices].filter(([link])=>slugOf(link));
 const move=(from:string,to:string)=>{if(from===to)return;const blocks=[...c.blocks],i=blocks.findIndex(b=>b.id===from),j=blocks.findIndex(b=>b.id===to);if(i<0||j<0)return;const [b]=blocks.splice(i,1);blocks.splice(j,0,b);update({blocks});};
 function add(){const id=typeof crypto.randomUUID==="function"?crypto.randomUUID():`hero-${Date.now()}-${Math.random().toString(36).slice(2)}`;update({blocks:[...c.blocks,{id,title:"Danh mục mới",imageUrl:"",link:"/collections/all",collectionSlug:"all",ratio:"1:1",span:1,newRow:false,enabled:true,action:"DEFAULT"}]});setExpanded(id);}
 async function upload(id:string|null,file?:File){if(!file||locked||!canUpload)return;setError("");setBusy(true);onBusy(true);try{const url=await uploadWebsiteImage(file);const latest=current.current;onChange(id===null?{...latest,bandImageUrl:url}:{...latest,blocks:latest.blocks.map(b=>b.id===id?{...b,imageUrl:url}:b)});}catch(e){setError(e instanceof Error?e.message:"Không tải được ảnh");}finally{setBusy(false);onBusy(false);}}
 const desktopLayout=c.desktopLayout??"GRID";
 const previewBand=desktopLayout==="BAND";
 const previewMixed=desktopLayout==="MIXED";
 const previewRail=!previewMobile&&desktopLayout==="RAIL";
 const previewBlocks=c.blocks.filter(block=>block.enabled);
 const illustrationImages=previewBlocks.map(block=>heroLink(block.imageUrl)).filter(Boolean).slice(0,4);
 const previewRows=previewMobile?[previewBlocks.map(b=>({...b,ratio:b.mobileRatio||b.ratio}))]:previewMixed?heroMixedRows(c.blocks):previewBand?[previewBlocks]:previewRail?previewBlocks.map(block=>[block]):heroRows(c.blocks,previewMobile?c.mobileColumns:c.columns,previewMobile);
 const number=(key:keyof HeroPanelConfig,title:string,min:number,max:number)=><Field title={title}><NumberStepper onFocus={()=>setInspected(key)} min={min} max={max} value={Number(c[key]??0)} onChange={v=>update({[key]:v})}/></Field>;
 const check=(key:keyof HeroPanelConfig,title:string)=><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(c[key])} onChange={e=>update({[key]:e.target.checked})}/>{title}</label>;
 const select=(key:keyof HeroPanelConfig,title:string,options:[string,string][])=> <Field title={title}><select className={field} onFocus={()=>setInspected(key)} value={String(c[key])} onChange={e=>{const v=e.target.value;if(key==="background" && (c.textColor==="#FFFFFF" || c.textColor==="#1D1C19"))update({background:v as HeroPanelConfig["background"],textColor:v==="TRANSPARENT"?"#FFFFFF":"#1D1C19"});else update({[key]:v});}}>{(key==="titleFont"||key==="subtitleFont"||(key==="headingFont"||key==="labelFont")?fontOptions:options).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></Field>;
 const color=(key:"color"|"textColor"|"headingColor"|"hoverColor"|"labelColor",title:string)=><Field title={title}><input onFocus={()=>setInspected(key)} className="h-10 w-full rounded border border-neutral-300" type="color" value={c[key]} onChange={e=>update({[key]:e.target.value})}/></Field>;
 return <section className="rounded-2xl border border-neutral-200 bg-white p-5">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Hero tràn viền · Danh mục</h2><p className="mt-1 text-xs text-neutral-500">Bố cục tự do hoặc khám phá sản phẩm mới theo danh mục.</p></div><label className="flex gap-2 text-sm font-medium"><input type="checkbox" checked={c.enabled} disabled={locked} onChange={e=>update({enabled:e.target.checked})}/> Bật panel</label></div>
  {error&&<p className="mt-2 text-sm text-red-600">{error}</p>}
  <fieldset disabled={locked} className="mt-4 space-y-4">
   <div className="space-y-3 rounded-xl border p-4">
    <h3 className="text-sm font-semibold">Bố cục danh mục trên desktop</h3>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
     {layouts.map(layout=><button key={layout.id} type="button" aria-pressed={desktopLayout===layout.id}
       className={`rounded-lg border p-2 text-left focus-visible:outline-2 ${desktopLayout===layout.id?"border-neutral-900 bg-[#f5f0e9] ring-1 ring-neutral-900":"border-neutral-200 bg-white"}`}
       onClick={()=>{setInspected(null);setPreviewMobile(false);update({desktopLayout:layout.id});}}>
       <LayoutThumbnail layout={layout.id} images={illustrationImages}/>
       <span className="mt-2 block text-xs font-semibold">{layout.title}</span>
       <span className="mt-1 block text-xs leading-snug text-neutral-600">{layout.description}</span>
     </button>)}
    </div>
    {previewMixed&&<p className="text-xs text-neutral-600">Thẻ 1:1 xếp hai cột. Chọn tỉ lệ 8:10 ở thẻ cần phóng lớn. Thẻ đó đứng riêng một hàng trên cả desktop và điện thoại.</p>}
    {desktopLayout==="BAND"&&<div className="grid gap-3 md:grid-cols-3">
      <Field title="URL ảnh nền dải danh mục"><input className={field} value={c.bandImageUrl??""} onChange={e=>update({bandImageUrl:e.target.value})}/></Field>
      {canUpload&&<Field title="Tải ảnh nền"><input type="file" accept="image/*" className="w-full text-xs" onChange={e=>{void upload(null,e.target.files?.[0]);e.target.value="";}}/></Field>}
      {number("bandShade","Làm tối ảnh nền (%)",0,85)}
    </div>}
    {desktopLayout==="RAIL"&&<div className="grid items-end gap-2 md:grid-cols-2">
      {number("railWidth","Rộng thẻ mặc định (px)",40,120)}
      <p className="text-xs text-neutral-600">Cột dùng nền Hero. Có thể đổi kích thước từng thẻ bên dưới. Khi bấm thẻ này trên máy tính thẻ chọn ở mục máy tính.</p>
    </div>}
   </div>
   <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(280px,340px)]">
    <aside className="min-w-0 rounded-xl border border-neutral-200 bg-white p-3 xl:sticky xl:top-24 xl:col-start-2 xl:row-start-1 xl:self-start">
  <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap items-center gap-2"><b className="text-sm">Xem trước khi chỉnh</b><button type="button" className={`rounded border px-2 py-1 text-xs ${!previewMobile?"border-neutral-900 bg-neutral-900 text-white":"border-neutral-300 bg-white text-neutral-800"}`} onClick={()=>setPreviewMobile(false)} aria-pressed={!previewMobile}>Máy tính</button><button type="button" className={`rounded border px-2 py-1 text-xs ${previewMobile?"border-neutral-900 bg-neutral-900 text-white":"border-neutral-300 bg-white text-neutral-800"}`} onClick={()=>setPreviewMobile(true)} aria-pressed={previewMobile}>Điện thoại</button></div><button type="button" onClick={onPreview} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-medium">Xem trước trên website</button></div>
  <p aria-live="polite" className="mt-2 min-h-8 text-xs text-neutral-600">{inspected&&fieldHints[inspected] ? fieldHints[inspected] : "Dùng ảnh danh mục đang cài. Bấm Xem trước trên website để xem cùng video Hero thật."}</p>
  <FontLoader/>{previewMobile&&<div className="mx-auto mt-2 flex h-40 max-w-[390px] items-center justify-center bg-neutral-500 text-white text-xs">HERO CHÍNH · dải danh mục nằm bên dưới</div>}
  <div className={`mt-2 flex rounded-lg ${previewMobile?"bg-neutral-100":"bg-neutral-600"} ${previewBand||previewMobile?"min-h-24":"min-h-56"}`} style={{backgroundImage:previewMobile?"none":previewBand&&heroLink(c.bandImageUrl)?`linear-gradient(rgb(0 0 0 / ${(c.bandShade??38)/100}),rgb(0 0 0 / ${(c.bandShade??38)/100})),url(${JSON.stringify(heroLink(c.bandImageUrl))})`:"linear-gradient(135deg,#625c51,#a58c72)",backgroundSize:"cover",backgroundPosition:"center",alignItems:previewBand||previewMobile?"center":c.position==="TOP"?"flex-start":c.position==="BOTTOM"?"flex-end":"center",padding:previewMobile?0:previewBand?12:Math.max(4,c.inset/2),maxWidth:previewMobile?390:undefined,marginInline:previewMobile?"auto":undefined,marginTop:previewMobile?c.mobileTopGap:undefined,marginBottom:previewMobile?c.mobileBottomGap:undefined}}>
    <div style={{marginLeft:"auto",width:previewMobile?`${c.mobilePanelWidth}%`:previewBand?"100%":previewRail?`${(c.railWidth??72)*1.5+8}px`:previewMobile?`${c.mobilePanelWidth}%`:`max(200px, ${c.width}%)`,minWidth:0,maxWidth:"100%",outline:inspected&&["width","inset","padding","radius","mobilePanelWidth","mobilePadding","position","opacity"].includes(inspected)?"2px dashed #fff":undefined,outlineOffset:2,marginRight:previewMobile?"auto":undefined,background:previewBand||previewRail?"transparent":heroBackground(c,theme),color:previewMobile?"#222":previewBand||previewRail?"#fff":c.textColor,padding:previewMobile?c.mobilePadding:c.padding,borderRadius:c.radius,display:"grid",gridTemplateColumns:"minmax(0,1fr)",boxSizing:"border-box",gap:previewMobile?0:c.gap,fontFamily:previewTypography.subtitleFamily,fontSize:previewTypography.subtitleSize}}>
      {(c.headingVi||c.headingEn)&&<div style={{textAlign:"center",fontFamily:heroFont(c.headingFont),fontSize:previewMobile?c.headingMobileSize:c.headingSize,color:c.headingColor,marginTop:c.headingTopGap,letterSpacing:c.headingTracking,marginBottom:c.headingGap}}>{c.headingVi||c.headingEn}</div>}
      {previewRows.map((row,i)=><div key={i} ref={previewMobile?previewTrack:undefined} onScroll={e=>{if(!previewMobile)return;const el=e.currentTarget,r=el.getBoundingClientRect(),target=c.mobileCenter?r.left+r.width/2:r.left;let best=0,d=Infinity;Array.from(el.children).forEach((child,j)=>{const b=child.getBoundingClientRect(),v=Math.abs((c.mobileCenter?b.left+b.width/2:b.left)-target);if(v<d){d=v;best=j;}});setPreviewSlide(best);}} style={{display:previewMobile?"flex":"grid",overflowX:previewMobile?"auto":undefined,gridTemplateColumns:previewMixed?"repeat(2,minmax(0,1fr))":previewBand?`repeat(${Math.max(1,row.length)},minmax(0,1fr))`:previewRail?"minmax(0,1fr)":`repeat(${previewMobile?c.mobileColumns:c.columns},minmax(0,1fr))`,gap:previewMobile?c.mobileGap:c.gap,alignItems:"start",scrollSnapType:previewMobile?"x mandatory":undefined}}>{row.map((b,j)=><div key={b.id} style={{gridColumn:previewBand||previewRail?"auto":`span ${b.span}`,flex:previewMobile?`0 0 ${c.mobileCardWidth}%`:undefined,width:previewRail?`${(c.railWidth??72)*(b.railScale??100)/100}px`:undefined,justifySelf:previewRail?"end":undefined,scrollSnapAlign:previewMobile?(c.mobileCenter?"center":"start"):undefined,marginLeft:previewMobile&&c.mobileCenter&&j===0?`${(100-c.mobileCardWidth)/2}%`:undefined,marginRight:previewMobile&&j===row.length-1?`${(100-c.mobileCardWidth)/(c.mobileCenter?2:1)}%`:undefined,outline:inspected&&["gap","imageRadius","railWidth","columns","mobileGap","mobileColumns","mobileCategoryWidth"].includes(inspected)?"1px dashed #fff":undefined}}>{b.imageUrl&&heroLink(b.imageUrl)?<img src={b.imageUrl} alt="" style={{display:"block",width:"100%",aspectRatio:previewMobile?heroRatio(b.ratio).replace(":","/"):previewBand?"4 / 5":previewRail?"1 / 1":heroRatio(b.ratio).replace(":","/"),objectFit:"cover",borderRadius:c.imageRadius}}/>:<div style={{aspectRatio:previewMobile?heroRatio(b.ratio).replace(":","/"):previewBand?"4 / 5":previewRail?"1 / 1":heroRatio(b.ratio).replace(":","/"),background:"#ffffff30",borderRadius:c.imageRadius}}/>}<div title={b.title} style={{paddingTop:c.labelTopGap,paddingBottom:c.labelBottomGap,fontFamily:heroFont(c.labelFont),color:c.labelColor,fontSize:previewMobile?c.mobileLabelSize:c.labelSize,fontWeight:c.typographyMode==="EDITORIAL"?400:previewTypography.titleWeight as CSSProperties["fontWeight"],lineHeight:c.typographyMode==="EDITORIAL"?1.35:previewTypography.titleLineHeight,letterSpacing:c.labelTracking,textAlign:c.textAlign.toLowerCase() as CSSProperties["textAlign"],textTransform:c.typographyMode==="EDITORIAL"||c.titleCase==="UPPERCASE"?"uppercase":"none"}}>{b.title}</div></div>)}</div>)}
      {previewMobile&&c.showDots&&<div className="flex justify-center gap-2">{previewBlocks.map((b,i)=><button key={b.id} type="button" aria-label={b.title} onClick={()=>{const el=previewTrack.current,card=el?.children[i];if(!el||!card)return;const r=card.getBoundingClientRect(),p=el.getBoundingClientRect();el.scrollTo({left:el.scrollLeft+r.left-p.left-(c.mobileCenter?(p.width-r.width)/2:0),behavior:"smooth"});}} className={`h-2 w-2 rounded-full border border-neutral-800 ${i===previewSlide?"bg-neutral-800":""}`}/>)}</div>}
      {(c.footerVi||c.footerEn)&&<div style={{textAlign:"center",fontFamily:heroFont(c.headingFont),fontSize:c.footerSize,color:c.headingColor,letterSpacing:c.footerTracking,marginTop:c.footerGap}}>{c.footerVi||c.footerEn}</div>}
      {!previewBlocks.length&&<div className="p-3 text-xs">Chưa có thẻ đang bật</div>}
    </div>
  </div>
    </aside>
    <div className="min-w-0 space-y-4 xl:col-start-1 xl:row-start-1">
   <div className="grid grid-cols-2 gap-3 md:grid-cols-2">
    {select("mode","Nội dung Hero bên phải",[["BLOCKS","Mở trang danh mục"],["PINTEREST","Xem nhanh sản phẩm ngay tại Hero"],["SOCIAL","The 1970 Social · bảng tin Facebook"]])}
    {c.mode==="SOCIAL"&&<div className="grid gap-2 rounded-lg border p-3"><button type="button" disabled={locked} onClick={()=>update({enabled:true,width:25,desktopLayout:"GRID",mobileEnabled:true})}>Bố cục Social 25%</button><Field title={`Chiều cao bảng tin: ${c.socialHeight??750}px`}><input type="range" min={300} max={1200} step={10} value={c.socialHeight??750} disabled={locked} onChange={e=>update({socialHeight:Number(e.target.value)})}/></Field>{([['socialContent','Nội dung bài viết'],['socialDate','Ngày đăng'],['socialShop','Nút mua hàng']] as const).map(([key,label])=><label key={key} className="flex gap-2 text-xs"><input type="checkbox" checked={c[key]!==false} disabled={locked} onChange={e=>update({[key]:e.target.checked})}/>{label}</label>)}<small>Bảng tin thật sử dụng các ảnh Inspiration đã công khai.</small></div>}
    <p className="text-xs text-neutral-600">Áp dụng cho các thẻ dùng hành động mặc định. Có thể chỉnh riêng khi mở cài đặt của từng thẻ.</p>
    {select("background","Nền panel",[["TRANSPARENT","Trong suốt"],["WHITE","Trắng"],["THEME","Nền chung website"],["CUSTOM","Màu tùy chỉnh"]])}
    {c.background==="CUSTOM"&&color("color","Màu nền")}{number("opacity","Độ đậm nền (%)",0,100)}{color("textColor","Màu chữ")}
    {!previewBand&&desktopLayout!=="RAIL"&&number("width","Rộng (% Hero)",15,65)}{select("position","Vị trí theo chiều dọc",[["TOP","Trên"],["CENTER","Giữa"],["BOTTOM","Dưới"]])}{number("inset","Cách mép (px)",0,100)}{number("gap","Khoảng cách (px)",0,32)}{number("padding","Lề bên trong khung (px)",0,48)}{number("radius","Bo góc panel (px)",0,40)}{number("imageRadius","Bo góc ảnh (px)",0,40)}{desktopLayout==="GRID"&&number("columns","Số cột block",1,6)}{number("productColumns","Số cột sản phẩm",2,4)}{number("initialCount","Số sản phẩm tải ban đầu",4,40)}
    <Field title="Danh mục mở mặc định"><select className={field} value={c.defaultBlockId} onChange={e=>update({defaultBlockId:e.target.value})}><option value="">Danh mục đầu tiên</option>{c.blocks.filter(b=>b.enabled&&b.collectionSlug).map(b=><option key={b.id} value={b.id}>{b.title||b.id}</option>)}</select></Field>
   </div>
   <div className="rounded-xl border border-neutral-200 p-4">
    <h3 className="text-sm font-semibold">Kiểu chữ · đồng bộ thẻ editorial</h3>
    <p className="mt-1 text-xs text-neutral-500">Đồng bộ tên danh mục theo dòng chữ phụ của thẻ editorial đầu tiên (ví dụ MẪU DA LỘN CAO CẤP VÀ CHẤT LƯỢNG MỚI NHẤT): viết hoa, chữ mảnh và giãn ký tự 0.26em (mobile 0.1em). Tên sản phẩm giữ font tiêu đề editorial, có cỡ chữ riêng. Màu chữ, căn chữ và nền panel giữ riêng.</p>
    <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-2">
      {select("typographyMode","Nguồn kiểu chữ",[["EDITORIAL","Đồng bộ 4 thẻ editorial"],["CUSTOM","Tự chỉnh kiểu chữ"]])}
      {select("textAlign","Căn chữ",[["LEFT","Trái"],["CENTER","Giữa"],["RIGHT","Phải"]])}
      {number("productNameSize","Cỡ tên sản phẩm Pinterest desktop (px)",8,40)}
      {select("titleCase","Viết hoa tiêu đề SP / tự chỉnh",[["ORIGINAL","Giữ nguyên"],["UPPERCASE","Viết hoa"]])}
      {c.typographyMode==="CUSTOM"&&<>
       {select("titleFont","Font tiêu đề",[["SERIF","Serif"],["SANS","Sans"]])}
       {number("fontSize","Cỡ tiêu đề (px)",8,40)}
       {number("titleFontWeight","Độ đậm tiêu đề",100,900)}
       <Field title="Line-height tiêu đề"><input className={field} type="number" min={.8} max={2} step={.05} value={c.titleLineHeight} onChange={e=>{const n=e.target.valueAsNumber;if(Number.isFinite(n))update({titleLineHeight:Math.max(.8,Math.min(2,n))});}}/></Field>
       {select("subtitleFont","Font dòng nhỏ / giá",[["SANS","Sans"],["SERIF","Serif"]])}
       {number("subtitleFontSize","Cỡ dòng nhỏ (px)",8,24)}
      </>}
    </div>
   </div>
   <div className="flex flex-wrap gap-4">{check("showName","Tên sản phẩm")}{check("showPrice","Giá sản phẩm")}{check("mobileEnabled","Hiện trên điện thoại")}</div>
   {c.mobileEnabled&&<div className="rounded-xl border border-neutral-200 p-4 space-y-3">
     <h3 className="text-sm font-semibold">Điện thoại · bố cục và hành động riêng</h3>
     <p className="text-xs text-neutral-500">Thu nhỏ dãy ảnh danh mục mà không thu nhỏ khu vực sản phẩm. Khi xổ Pinterest, Hero tự tăng chiều cao, cuộn theo trang thay vì cắt ảnh ở banner phía dưới.</p>
     <div className="grid grid-cols-2 gap-3 md:grid-cols-2">
       {number("mobilePanelWidth","Rộng cả nhóm (% màn hình)",40,100)}{number("mobileCardWidth","Rộng mỗi ảnh (% nhóm)",20,90)}{number("mobileTopGap","Cách Hero phía trên (px)",0,200)}{number("mobileBottomGap","Cách block phía dưới (px)",0,200)}
       {number("mobileProductColumns","Cột SP mobile",1,3)}
       {number("mobileGap","Khoảng cách giữa ảnh mobile (px)",0,120)}{number("mobilePadding","Lề bên trong khung mobile (px)",0,100)}
       {number("mobileLabelSize","Cỡ tên danh mục (px)",8,30)}{number("mobileProductNameSize","Cỡ tên sản phẩm Pinterest (px)",8,32)}{number("mobileResultsTitleSize","Cỡ tiêu đề nhóm sản phẩm (px)",8,32)}
       {select("mobileAction","Khi bấm thẻ trên điện thoại",[["DEFAULT",`Giống máy tính · ${c.mode==="PINTEREST"?"Xem nhanh sản phẩm":"Mở danh mục"}`],["EXPLORE","Xem nhanh sản phẩm ngay tại Hero"],["LINK","Mở trang danh mục"]])}
     </div>
     {check("mobileCenter","Căn thẻ giữa · lộ ảnh hai bên")}{check("showDots","Hiện chấm điều hướng")}{check("mobileAutoOpen","Tự mở danh sách sản phẩm khi vào trang trên điện thoại")}
     <p className="text-xs text-neutral-500">Gợi ý: nhóm 100%, ảnh 46%, khoảng cách ảnh 10px để thấy hai ảnh; hoặc ảnh 55% và căn giữa để lộ ảnh hai bên như RL. Chiều rộng ảnh độc lập với số cột sản phẩm.</p>
   </div>}
   <details open className="rounded-xl border border-neutral-200 p-3"><summary className="cursor-pointer text-sm font-semibold">Tiêu đề, chữ dưới ảnh & hiệu ứng viền</summary><div className="mt-3 grid grid-cols-2 gap-2">
   {([['headingVi','Tiêu đề trên · VI'],['headingEn','Tiêu đề trên · EN'],['footerVi','Chữ dưới nhóm · VI'],['footerEn','Chữ dưới nhóm · EN']] as const).map(([key,title])=><Field key={key} title={title}><input className={field} value={c[key]??""} onChange={e=>update({[key]:e.target.value})}/></Field>)}
   {select("headingFont","Font tiêu đề / chữ dưới nhóm",[])}{color("headingColor","Màu chữ")}{number("headingSize","Cỡ tiêu đề desktop",8,100)}{number("headingMobileSize","Cỡ tiêu đề mobile",8,70)}{number("headingTopGap","Khoảng trống phía trên tiêu đề (px)",0,200)}{number("headingTracking","Giãn ký tự tiêu đề (px)",0,30)}{number("headingGap","Cách tiêu đề đến ảnh (px)",0,100)}{number("footerSize","Cỡ chữ dưới nhóm",8,60)}{number("footerGap","Cách chữ dưới nhóm (px)",0,100)}{number("footerTracking","Giãn ký tự chữ dưới (px)",0,30)}{select("labelFont","Font tên danh mục",[])}{color("labelColor","Màu tên danh mục")}{number("labelSize","Cỡ tên danh mục desktop",8,80)}{number("labelTracking","Giãn ký tự tên danh mục (px)",0,30)}{number("labelTopGap","Cách ảnh đến tên danh mục (px)",0,100)}{number("labelBottomGap","Khoảng trống dưới tên (px)",0,100)}{check("hoverBorder","Viền sáng khi hover / chạm")}{color("hoverColor","Màu viền")}{number("hoverWidth","Độ dày viền (px)",1,4)}
   </div></details>
   <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4"><div className="text-sm font-semibold">Các block · bấm tên thẻ để mở cài đặt</div><button type="button" onClick={add} disabled={c.blocks.length>=40} className="rounded-lg bg-black px-3 py-2 text-xs font-medium text-white">+ Thêm block</button></div>
   
   <div className="grid gap-2">
   {c.blocks.map((b,i)=><div key={b.id} className="rounded-xl border border-neutral-200 p-3" draggable={!locked} onDragStart={e=>{setDrag(b.id);e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",b.id);}} onDragEnd={()=>setDrag(null)} onDragOver={e=>{if(drag)e.preventDefault();}} onDrop={e=>{e.preventDefault();if(drag)move(drag,b.id);setDrag(null);}}>
    <div className="flex items-center gap-2"><span className="cursor-grab text-neutral-400" title="Kéo để đổi vị trí">⠿</span>{b.imageUrl&&<img src={b.imageUrl} alt="" className="h-10 w-10 rounded object-cover"/>}<button type="button" onClick={()=>setExpanded(expanded===b.id?null:b.id)} className="min-w-0 flex-1 truncate text-left text-sm font-medium">{i+1}. {b.title||"Chưa có tên"} · {b.ratio} · {b.span} cột{!b.enabled?" · Ẩn":""}<span className="ml-2 text-xs underline">{expanded===b.id?"Thu gọn":"Chỉnh tỉ lệ / bố cục"}</span></button><button type="button" aria-label="Lên" disabled={i===0} onClick={()=>move(b.id,c.blocks[i-1].id)}>↑</button><button type="button" aria-label="Xuống" disabled={i===c.blocks.length-1} onClick={()=>move(b.id,c.blocks[i+1].id)}>↓</button><button type="button" className="text-xs text-red-600" onClick={()=>update({blocks:c.blocks.filter(x=>x.id!==b.id),defaultBlockId:c.defaultBlockId===b.id?"":c.defaultBlockId})}>Xóa</button></div>
    {expanded===b.id&&<div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3" onDragStart={e=>e.stopPropagation()}>
      {desktopLayout==="RAIL"&&<Field title="Kích thước thẻ trong cột (%)"><input className={field} type="number" min={50} max={150} value={b.railScale??100} onChange={e=>{const scale=e.target.valueAsNumber;if(Number.isFinite(scale))patchBlock(b.id,{railScale:Math.max(50,Math.min(150,scale))});}}/></Field>}
      <Field title="Tên dưới ảnh"><input className={field} value={b.title} maxLength={120} onChange={e=>patchBlock(b.id,{title:e.target.value})}/></Field>
      <Field title="Menu / danh mục"><select className={field} value={choices.has(b.link)?b.link:"__custom"} onChange={e=>{if(e.target.value==="__custom")patchBlock(b.id,{link:"",collectionSlug:""});else patchBlock(b.id,{link:e.target.value,collectionSlug:slugOf(e.target.value),title:choices.get(e.target.value)||b.title});}}><option value="__custom">Link tùy chỉnh</option>{[...choices].map(([link,label])=><option key={link} value={link}>{label}</option>)}</select></Field>
      <Field title="Đường dẫn"><input className={field} value={b.link} placeholder="/collections/..." onChange={e=>patchBlock(b.id,{link:e.target.value,collectionSlug:slugOf(e.target.value)})}/></Field>
      <Field title="Danh mục xổ sản phẩm"><select className={field} value={b.collectionSlug} onChange={e=>patchBlock(b.id,{collectionSlug:e.target.value})}><option value="">Không xổ</option>{b.collectionSlug&&!collections.some(([link])=>slugOf(link)===b.collectionSlug)&&<option value={b.collectionSlug}>{b.collectionSlug}</option>}{collections.map(([link,label])=><option key={link} value={slugOf(link)}>{label}</option>)}</select></Field>
      <Field title="Khi bấm thẻ này trên máy tính"><select className={field} value={b.action} onChange={e=>patchBlock(b.id,{action:e.target.value as HeroBlock["action"]})}><option value="DEFAULT">Dùng lựa chọn máy tính ở trên</option><option value="LINK">Mở đường dẫn</option><option value="EXPLORE">Xem nhanh sản phẩm ngay tại Hero</option></select></Field>
      {previewMixed?<Field title="Tỉ lệ ảnh trong mẫu này">
        <select className={field} value={heroMixedRows([{...b,enabled:true}])[0][0].ratio} onChange={e=>patchBlock(b.id,{ratio:e.target.value})}>
          <option value="1:1">1:1 · nửa hàng</option><option value="8:10">8:10 · trọn hàng</option>
        </select>
      </Field>:<Field title="Tỉ lệ ảnh"><select className={field} value={["1:1","2:3","8:10","16:9","3:2"].includes(b.ratio)?b.ratio:"custom"} onChange={e=>patchBlock(b.id,{ratio:e.target.value==="custom"?"3:4":e.target.value})}>{["1:1","2:3","8:10","16:9","3:2"].map(r=><option key={r}>{r}</option>)}<option value="custom">Tự nhập</option></select><input key={b.id+"-ratio"} className={field} value={b.ratio} placeholder="3:4" onChange={e=>patchBlock(b.id,{ratio:e.target.value})} onBlur={e=>patchBlock(b.id,{ratio:heroRatio(e.target.value)})}/></Field>}

      <Field title="Chiếm số cột"><select className={field} value={b.span} onChange={e=>patchBlock(b.id,{span:Number(e.target.value)})}>{[1,2,3,4,5,6].map(n=><option key={n} value={n}>{n}</option>)}</select></Field>
      <div className="flex flex-col justify-center gap-2 text-sm"><label><input type="checkbox" checked={b.newRow} onChange={e=>patchBlock(b.id,{newRow:e.target.checked})}/> Bắt đầu hàng mới</label><label><input type="checkbox" checked={b.enabled} onChange={e=>patchBlock(b.id,{enabled:e.target.checked})}/> Hiển thị</label></div>
      {c.mobileEnabled&&<>
      <Field title="Khi bấm thẻ này trên điện thoại"><select className={field} value={b.mobileAction||"DEFAULT"} onChange={e=>patchBlock(b.id,{mobileAction:e.target.value as HeroBlock["mobileAction"]})}><option value="DEFAULT">Dùng lựa chọn điện thoại ở trên</option><option value="LINK">Mở trang danh mục</option><option value="EXPLORE">Xem nhanh sản phẩm ngay tại Hero</option></select></Field>
      <Field title="Mobile · tỉ lệ ảnh riêng"><select className={field} value={b.mobileRatio||""} onChange={e=>patchBlock(b.id,{mobileRatio:e.target.value})}><option value="">Theo desktop ({b.ratio})</option>{[...new Set(["1:1","2:3","8:10","16:9","3:2","3:4",...(b.mobileRatio?[b.mobileRatio]:[])])].map(r=><option key={r}>{r}</option>)}</select></Field>
      <Field title="Mobile · chiếm số cột"><select className={field} value={b.mobileSpan||0} onChange={e=>patchBlock(b.id,{mobileSpan:Number(e.target.value)})}><option value={0}>Theo desktop</option>{Array.from({length:c.mobileColumns},(_,j)=>j+1).map(n=><option key={n} value={n}>{n}</option>)}</select></Field>
      <Field title="Mobile · bắt đầu hàng mới"><select className={field} value={b.mobileNewRow||"DEFAULT"} onChange={e=>patchBlock(b.id,{mobileNewRow:e.target.value as HeroBlock["mobileNewRow"]})}><option value="DEFAULT">Theo desktop</option><option value="YES">Có</option><option value="NO">Không</option></select></Field>
      </>}
      <Field title="URL ảnh đại diện"><input className={field} value={b.imageUrl} onChange={e=>patchBlock(b.id,{imageUrl:e.target.value})}/></Field>
      {canUpload&&<Field title="Tải ảnh lên"><input className="w-full text-xs" type="file" accept="image/*" onChange={e=>{void upload(b.id,e.target.files?.[0]);e.target.value="";}}/></Field>}
    </div>}
   </div>)}
   </div>
    </div>
   </div>
  </fieldset>

 </section>
}
