"use client";
import {useRef,useState,type ReactNode,type CSSProperties} from "react";
import {heroBackground,heroLink,heroRatio,heroRows,heroTypography,type HeroBlock,type HeroPanelConfig} from "@/lib/hero-panel";
import type {WebsiteNavigationConfig} from "@/lib/website-navigation-api";
import {uploadWebsiteImage} from "@/lib/website-products-api";

type Props={value:HeroPanelConfig;theme:string;navigation:WebsiteNavigationConfig|null;disabled:boolean;canUpload:boolean;onChange:(value:HeroPanelConfig)=>void;onBusy:(busy:boolean)=>void;onPreview:()=>void};
const field="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-sm disabled:opacity-50";
function Field({title,children}:{title:string;children:ReactNode}){return <label className="grid gap-1 text-xs font-medium text-neutral-700"><span>{title}</span>{children}</label>}
const slugOf=(link:string)=>{const m=/^\/collections\/([^/?#]+)\/?$/.exec(link);try{return m?decodeURIComponent(m[1]).toLowerCase():""}catch{return ""}};
export default function HeroPanelEditor({value:c,theme,navigation,disabled,canUpload,onChange,onBusy,onPreview}:Props){
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [expanded,setExpanded]=useState<string|null>(null);const [drag,setDrag]=useState<string|null>(null);const current=useRef(c);current.current=c;
 const locked=disabled||busy;
 const previewTypography=heroTypography(c);
 const update=(patch:Partial<HeroPanelConfig>)=>{if(!locked)onChange({...c,...patch});};
 const patchBlock=(id:string,patch:Partial<HeroBlock>)=>update({blocks:c.blocks.map(b=>b.id===id?{...b,...patch}:b)});
 const choices=new Map<string,string>([["/collections/all","Tất cả sản phẩm"]]);
 for(const item of navigation?.items||[]){if(item.enabled===false)continue;if(heroLink(item.link))choices.set(item.link,item.labelVi||item.labelEn||item.link);for(const col of item.columns||[])for(const child of col.links||[])if(child.enabled!==false&&heroLink(child.link))choices.set(child.link,`${item.labelVi||item.labelEn} / ${child.labelVi||child.labelEn||child.link}`);}
 const collections=[...choices].filter(([link])=>slugOf(link));
 const move=(from:string,to:string)=>{if(from===to)return;const blocks=[...c.blocks],i=blocks.findIndex(b=>b.id===from),j=blocks.findIndex(b=>b.id===to);if(i<0||j<0)return;const [b]=blocks.splice(i,1);blocks.splice(j,0,b);update({blocks});};
 function add(){const id=typeof crypto.randomUUID==="function"?crypto.randomUUID():`hero-${Date.now()}-${Math.random().toString(36).slice(2)}`;update({blocks:[...c.blocks,{id,title:"Danh mục mới",imageUrl:"",link:"/collections/all",collectionSlug:"all",ratio:"1:1",span:1,newRow:false,enabled:true,action:"DEFAULT"}]});setExpanded(id);}
 async function upload(id:string,file?:File){if(!file||locked||!canUpload)return;setError("");setBusy(true);onBusy(true);try{const url=await uploadWebsiteImage(file);const latest=current.current;onChange({...latest,blocks:latest.blocks.map(b=>b.id===id?{...b,imageUrl:url}:b)});}catch(e){setError(e instanceof Error?e.message:"Không tải được ảnh");}finally{setBusy(false);onBusy(false);}}
 const number=(key:keyof HeroPanelConfig,title:string,min:number,max:number)=><Field title={title}><input className={field} type="number" min={min} max={max} value={Number(c[key])} onChange={e=>{const n=e.target.valueAsNumber;if(Number.isFinite(n))update({[key]:Math.min(max,Math.max(min,n))});}} /></Field>;
 const check=(key:keyof HeroPanelConfig,title:string)=><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(c[key])} onChange={e=>update({[key]:e.target.checked})}/>{title}</label>;
 const select=(key:keyof HeroPanelConfig,title:string,options:[string,string][])=> <Field title={title}><select className={field} value={String(c[key])} onChange={e=>{const v=e.target.value;if(key==="background" && (c.textColor==="#FFFFFF" || c.textColor==="#1D1C19"))update({background:v as HeroPanelConfig["background"],textColor:v==="TRANSPARENT"?"#FFFFFF":"#1D1C19"});else update({[key]:v});}}>{options.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></Field>;
 const color=(key:"color"|"textColor",title:string)=><Field title={title}><input className="h-10 w-full rounded border border-neutral-300" type="color" value={c[key]} onChange={e=>update({[key]:e.target.value})}/></Field>;
 return <section className="rounded-2xl border border-neutral-200 bg-white p-5">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Hero tràn viền · Panel bên phải</h2><p className="mt-1 text-xs text-neutral-500">Bố cục tự do hoặc khám phá sản phẩm mới theo danh mục.</p></div><label className="flex gap-2 text-sm font-medium"><input type="checkbox" checked={c.enabled} disabled={locked} onChange={e=>update({enabled:e.target.checked})}/> Bật panel</label></div>
  {error&&<p className="mt-2 text-sm text-red-600">{error}</p>}
  <fieldset disabled={locked} className="mt-4 space-y-4">
   <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
    {select("mode","Kiểu bố cục",[["BLOCKS","Block danh mục"],["PINTEREST","Pinterest · sản phẩm"]])}
    {select("background","Nền panel",[["TRANSPARENT","Trong suốt"],["WHITE","Trắng"],["THEME","Nền chung website"],["CUSTOM","Màu tùy chỉnh"]])}
    {c.background==="CUSTOM"&&color("color","Màu nền")}{number("opacity","Độ đậm nền (%)",0,100)}{color("textColor","Màu chữ")}
    {number("width","Rộng (% Hero)",15,65)}{select("position","Vị trí theo chiều dọc",[["TOP","Trên"],["CENTER","Giữa"],["BOTTOM","Dưới"]])}{number("inset","Cách mép (px)",0,100)}{number("gap","Khoảng cách (px)",0,32)}{number("padding","Đệm panel (px)",0,48)}{number("radius","Bo góc panel (px)",0,40)}{number("imageRadius","Bo góc ảnh (px)",0,40)}{number("columns","Số cột block",1,6)}{number("productColumns","Số cột sản phẩm",2,4)}{number("initialCount","Số sản phẩm tải ban đầu",4,40)}
    <Field title="Danh mục mở mặc định"><select className={field} value={c.defaultBlockId} onChange={e=>update({defaultBlockId:e.target.value})}><option value="">Danh mục đầu tiên</option>{c.blocks.filter(b=>b.enabled&&b.collectionSlug).map(b=><option key={b.id} value={b.id}>{b.title||b.id}</option>)}</select></Field>
   </div>
   <div className="rounded-xl border border-neutral-200 p-4">
    <h3 className="text-sm font-semibold">Kiểu chữ · đồng bộ thẻ editorial</h3>
    <p className="mt-1 text-xs text-neutral-500">Đồng bộ tên danh mục theo dòng chữ phụ của thẻ editorial đầu tiên (ví dụ MẪU DA LỘN CAO CẤP VÀ CHẤT LƯỢNG MỚI NHẤT): viết hoa, chữ mảnh và giãn ký tự 0.26em (mobile 0.1em). Tên sản phẩm vẫn theo tiêu đề editorial. Màu chữ, căn chữ và nền panel giữ riêng.</p>
    <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
      {select("typographyMode","Nguồn kiểu chữ",[["EDITORIAL","Đồng bộ 4 thẻ editorial"],["CUSTOM","Tự chỉnh kiểu chữ"]])}
      {select("textAlign","Căn chữ",[["LEFT","Trái"],["CENTER","Giữa"],["RIGHT","Phải"]])}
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
   {c.mobileEnabled&&<div className="grid grid-cols-3 gap-3">{number("mobileColumns","Cột block mobile",1,4)}{number("mobileProductColumns","Cột SP mobile",1,3)}{number("mobileHeight","Chiều cao panel mobile (px)",160,650)}</div>}
   <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4"><div className="text-sm font-semibold">Các block · kéo thả hoặc dùng nút lên/xuống</div><button type="button" onClick={add} disabled={c.blocks.length>=40} className="rounded-lg bg-black px-3 py-2 text-xs font-medium text-white">+ Thêm block</button></div>
   <div className="grid gap-2">
   {c.blocks.map((b,i)=><div key={b.id} className="rounded-xl border border-neutral-200 p-3" draggable={!locked} onDragStart={e=>{setDrag(b.id);e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",b.id);}} onDragEnd={()=>setDrag(null)} onDragOver={e=>{if(drag)e.preventDefault();}} onDrop={e=>{e.preventDefault();if(drag)move(drag,b.id);setDrag(null);}}>
    <div className="flex items-center gap-2"><span className="cursor-grab text-neutral-400" title="Kéo để đổi vị trí">⠿</span>{b.imageUrl&&<img src={b.imageUrl} alt="" className="h-10 w-10 rounded object-cover"/>}<button type="button" onClick={()=>setExpanded(expanded===b.id?null:b.id)} className="min-w-0 flex-1 truncate text-left text-sm font-medium">{i+1}. {b.title||"Chưa có tên"} · {b.ratio} · {b.span} cột{!b.enabled?" · Ẩn":""}</button><button type="button" aria-label="Lên" disabled={i===0} onClick={()=>move(b.id,c.blocks[i-1].id)}>↑</button><button type="button" aria-label="Xuống" disabled={i===c.blocks.length-1} onClick={()=>move(b.id,c.blocks[i+1].id)}>↓</button><button type="button" className="text-xs text-red-600" onClick={()=>update({blocks:c.blocks.filter(x=>x.id!==b.id),defaultBlockId:c.defaultBlockId===b.id?"":c.defaultBlockId})}>Xóa</button></div>
    {expanded===b.id&&<div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3" onDragStart={e=>e.stopPropagation()}>
      <Field title="Tên dưới ảnh"><input className={field} value={b.title} maxLength={120} onChange={e=>patchBlock(b.id,{title:e.target.value})}/></Field>
      <Field title="Menu / danh mục"><select className={field} value={choices.has(b.link)?b.link:"__custom"} onChange={e=>{if(e.target.value==="__custom")patchBlock(b.id,{link:"",collectionSlug:""});else patchBlock(b.id,{link:e.target.value,collectionSlug:slugOf(e.target.value),title:choices.get(e.target.value)||b.title});}}><option value="__custom">Link tùy chỉnh</option>{[...choices].map(([link,label])=><option key={link} value={link}>{label}</option>)}</select></Field>
      <Field title="Đường dẫn"><input className={field} value={b.link} placeholder="/collections/..." onChange={e=>patchBlock(b.id,{link:e.target.value,collectionSlug:slugOf(e.target.value)})}/></Field>
      <Field title="Danh mục xổ sản phẩm"><select className={field} value={b.collectionSlug} onChange={e=>patchBlock(b.id,{collectionSlug:e.target.value})}><option value="">Không xổ</option>{b.collectionSlug&&!collections.some(([link])=>slugOf(link)===b.collectionSlug)&&<option value={b.collectionSlug}>{b.collectionSlug}</option>}{collections.map(([link,label])=><option key={link} value={slugOf(link)}>{label}</option>)}</select></Field>
      <Field title="Hành động khi bấm"><select className={field} value={b.action} onChange={e=>patchBlock(b.id,{action:e.target.value as HeroBlock["action"]})}><option value="DEFAULT">Theo bố cục chung</option><option value="LINK">Mở đường dẫn</option><option value="EXPLORE">Xổ sản phẩm Pinterest</option></select></Field>
      <Field title="Tỉ lệ ảnh"><select className={field} value={["1:1","2:3","8:10","16:9","3:2"].includes(b.ratio)?b.ratio:"custom"} onChange={e=>patchBlock(b.id,{ratio:e.target.value==="custom"?"3:4":e.target.value})}>{["1:1","2:3","8:10","16:9","3:2"].map(r=><option key={r}>{r}</option>)}<option value="custom">Tự nhập</option></select><input key={b.id+"-ratio"} className={field} value={b.ratio} placeholder="3:4" onChange={e=>patchBlock(b.id,{ratio:e.target.value})} onBlur={e=>patchBlock(b.id,{ratio:heroRatio(e.target.value)})}/></Field>
      <Field title="Chiếm số cột"><select className={field} value={b.span} onChange={e=>patchBlock(b.id,{span:Number(e.target.value)})}>{[1,2,3,4,5,6].map(n=><option key={n} value={n}>{n}</option>)}</select></Field>
      <div className="flex flex-col justify-center gap-2 text-sm"><label><input type="checkbox" checked={b.newRow} onChange={e=>patchBlock(b.id,{newRow:e.target.checked})}/> Bắt đầu hàng mới</label><label><input type="checkbox" checked={b.enabled} onChange={e=>patchBlock(b.id,{enabled:e.target.checked})}/> Hiển thị</label></div>
      <Field title="URL ảnh đại diện"><input className={field} value={b.imageUrl} onChange={e=>patchBlock(b.id,{imageUrl:e.target.value})}/></Field>
      {canUpload&&<Field title="Tải ảnh lên"><input className="w-full text-xs" type="file" accept="image/*" onChange={e=>{void upload(b.id,e.target.files?.[0]);e.target.value="";}}/></Field>}
    </div>}
   </div>)}
   </div>
  </fieldset>
  <div className="mt-5 flex items-center justify-between"><b className="text-sm">Xem trước bố cục block</b><button type="button" onClick={onPreview} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-medium">Xem trước trên website</button></div>
  <div className="mt-2 rounded-lg bg-neutral-600 p-3" style={{backgroundImage:"linear-gradient(135deg,#625c51,#a58c72)"}}>
    <div style={{marginLeft:"auto",width:`${c.width}%`,minWidth:"min(220px,100%)",background:heroBackground(c,theme),color:c.textColor,padding:c.padding,borderRadius:c.radius,display:"grid",gap:c.gap,fontFamily:previewTypography.subtitleFamily,fontSize:previewTypography.subtitleSize}}>
      {heroRows(c.blocks,c.columns).map((row,i)=><div key={i} style={{display:"grid",gridTemplateColumns:`repeat(${c.columns},minmax(0,1fr))`,gap:c.gap,alignItems:"start"}}>{row.map(b=><div key={b.id} style={{gridColumn:`span ${b.span}`}}>{b.imageUrl&&heroLink(b.imageUrl)?<img src={b.imageUrl} alt="" style={{display:"block",width:"100%",aspectRatio:heroRatio(b.ratio).replace(":","/"),objectFit:"cover",borderRadius:c.imageRadius}}/>:<div style={{aspectRatio:heroRatio(b.ratio).replace(":","/"),background:"#ffffff30",borderRadius:c.imageRadius}}/>}<div className="mt-1 break-words" style={{fontFamily:c.typographyMode==="EDITORIAL"?previewTypography.subtitleFamily:previewTypography.titleFamily,fontSize:c.typographyMode==="EDITORIAL"?previewTypography.subtitleSize:previewTypography.titleSize,fontWeight:c.typographyMode==="EDITORIAL"?400:previewTypography.titleWeight as CSSProperties["fontWeight"],lineHeight:c.typographyMode==="EDITORIAL"?1.35:previewTypography.titleLineHeight,letterSpacing:c.typographyMode==="EDITORIAL"?".26em":"normal",textAlign:c.textAlign.toLowerCase() as CSSProperties["textAlign"],textTransform:c.typographyMode==="EDITORIAL"||c.titleCase==="UPPERCASE"?"uppercase":"none"}}>{b.title}</div></div>)}</div>)}
      {!c.blocks.length&&<div className="p-3 text-xs">Chưa có block</div>}
    </div>
  </div>
  <p className="mt-2 text-xs text-neutral-500">Preview tại đây dùng font mẫu ở chế độ đồng bộ; Xem trước trên website dùng chính kiểu chữ của thẻ editorial thực tế cùng ảnh/video Hero và sản phẩm đã xuất bản. Lưu cài đặt để áp dụng. Panel mặc định tắt, không ảnh hưởng Hero cũ.</p>
 </section>
}
