"use client";
import {useRef,useState,type ReactNode,type CSSProperties} from "react";
import {heroBackground,heroLink,heroRatio,heroMixedRows,heroRows,heroTypography,type HeroBlock,type HeroPanelConfig} from "@/lib/hero-panel";
import type {WebsiteNavigationConfig} from "@/lib/website-navigation-api";
import {uploadWebsiteImage} from "@/lib/website-products-api";

type Props={value:HeroPanelConfig;theme:string;navigation:WebsiteNavigationConfig|null;disabled:boolean;canUpload:boolean;onChange:(value:HeroPanelConfig)=>void;onBusy:(busy:boolean)=>void;onPreview:()=>void};
const field="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-sm disabled:opacity-50";
function Field({title,children}:{title:string;children:ReactNode}){return <label className="grid gap-1 text-xs font-medium text-neutral-700"><span>{title}</span>{children}</label>}
const slugOf=(link:string)=>{const m=/^\/collections\/([^/?#]+)\/?$/.exec(link);try{return m?decodeURIComponent(m[1]).toLowerCase():""}catch{return ""}};
export default function HeroPanelEditor({value:c,theme,navigation,disabled,canUpload,onChange,onBusy,onPreview}:Props){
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
 const previewRows=previewMixed?heroMixedRows(c.blocks):previewBand?[previewBlocks]:previewRail?previewBlocks.map(block=>[block]):heroRows(c.blocks,previewMobile?c.mobileColumns:c.columns,previewMobile);
 const number=(key:keyof HeroPanelConfig,title:string,min:number,max:number)=><Field title={title}><input className={field} type="number" min={min} max={max} value={Number(c[key]??(key==="railWidth"?72:key==="bandShade"?38:0))} onChange={e=>{const n=e.target.valueAsNumber;if(Number.isFinite(n))update({[key]:Math.min(max,Math.max(min,n))});}} /></Field>;
 const check=(key:keyof HeroPanelConfig,title:string)=><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(c[key])} onChange={e=>update({[key]:e.target.checked})}/>{title}</label>;
 const select=(key:keyof HeroPanelConfig,title:string,options:[string,string][])=> <Field title={title}><select className={field} value={String(c[key])} onChange={e=>{const v=e.target.value;if(key==="background" && (c.textColor==="#FFFFFF" || c.textColor==="#1D1C19"))update({background:v as HeroPanelConfig["background"],textColor:v==="TRANSPARENT"?"#FFFFFF":"#1D1C19"});else update({[key]:v});}}>{options.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></Field>;
 const color=(key:"color"|"textColor",title:string)=><Field title={title}><input className="h-10 w-full rounded border border-neutral-300" type="color" value={c[key]} onChange={e=>update({[key]:e.target.value})}/></Field>;
 return <section className="rounded-2xl border border-neutral-200 bg-white p-5">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Hero tràn viền · Danh mục</h2><p className="mt-1 text-xs text-neutral-500">Bố cục tự do hoặc khám phá sản phẩm mới theo danh mục.</p></div><label className="flex gap-2 text-sm font-medium"><input type="checkbox" checked={c.enabled} disabled={locked} onChange={e=>update({enabled:e.target.checked})}/> Bật panel</label></div>
  {error&&<p className="mt-2 text-sm text-red-600">{error}</p>}
  <fieldset disabled={locked} className="mt-4 space-y-4">
   <div className="space-y-3 rounded-xl border p-4">
    <Field title="Bố cục danh mục trên desktop">
      <select className={field} value={desktopLayout} onChange={e=>update({desktopLayout:e.target.value as HeroPanelConfig["desktopLayout"]})}>
       <option value="GRID">Lưới bên phải Hero</option>
       <option value="BAND">Dải ngang dưới Hero · ảnh nền riêng</option>
       <option value="RAIL">Cột truy cập nhanh trên Hero</option>
       <option value="MIXED">Hai thẻ vuông · thẻ 8:10 trọn hàng</option>
      </select>
    </Field>
    {previewMixed&&<p className="text-xs text-neutral-600">Thẻ 1:1 xếp hai cột. Chọn tỉ lệ 8:10 ở thẻ cần phóng lớn. Thẻ đó đứng riêng một hàng trên cả desktop và điện thoại.</p>}
    {desktopLayout==="BAND"&&<div className="grid gap-3 md:grid-cols-3">
      <Field title="URL ảnh nền dải danh mục"><input className={field} value={c.bandImageUrl??""} onChange={e=>update({bandImageUrl:e.target.value})}/></Field>
      {canUpload&&<Field title="Tải ảnh nền"><input type="file" accept="image/*" className="w-full text-xs" onChange={e=>{void upload(null,e.target.files?.[0]);e.target.value="";}}/></Field>}
      {number("bandShade","Làm tối ảnh nền (%)",0,85)}
    </div>}
    {desktopLayout==="RAIL"&&<div className="grid items-end gap-2 md:grid-cols-2">
      {number("railWidth","Rộng thẻ mặc định (px)",40,120)}
      <p className="text-xs text-neutral-600">Cột dùng nền Hero. Có thể đổi kích thước từng thẻ bên dưới. Bấm thẻ sẽ mở danh mục trên desktop.</p>
    </div>}
   </div>
   <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
    {select("mode","Kiểu bố cục",[["BLOCKS","Block danh mục"],["PINTEREST","Pinterest · sản phẩm"]])}
    {select("background","Nền panel",[["TRANSPARENT","Trong suốt"],["WHITE","Trắng"],["THEME","Nền chung website"],["CUSTOM","Màu tùy chỉnh"]])}
    {c.background==="CUSTOM"&&color("color","Màu nền")}{number("opacity","Độ đậm nền (%)",0,100)}{color("textColor","Màu chữ")}
    {number("width","Rộng (% Hero)",15,65)}{select("position","Vị trí theo chiều dọc",[["TOP","Trên"],["CENTER","Giữa"],["BOTTOM","Dưới"]])}{number("inset","Cách mép (px)",0,100)}{number("gap","Khoảng cách (px)",0,32)}{number("padding","Đệm panel (px)",0,48)}{number("radius","Bo góc panel (px)",0,40)}{number("imageRadius","Bo góc ảnh (px)",0,40)}{number("columns","Số cột block",1,6)}{number("productColumns","Số cột sản phẩm",2,4)}{number("initialCount","Số sản phẩm tải ban đầu",4,40)}
    <Field title="Danh mục mở mặc định"><select className={field} value={c.defaultBlockId} onChange={e=>update({defaultBlockId:e.target.value})}><option value="">Danh mục đầu tiên</option>{c.blocks.filter(b=>b.enabled&&b.collectionSlug).map(b=><option key={b.id} value={b.id}>{b.title||b.id}</option>)}</select></Field>
   </div>
   <div className="rounded-xl border border-neutral-200 p-4">
    <h3 className="text-sm font-semibold">Kiểu chữ · đồng bộ thẻ editorial</h3>
    <p className="mt-1 text-xs text-neutral-500">Đồng bộ tên danh mục theo dòng chữ phụ của thẻ editorial đầu tiên (ví dụ MẪU DA LỘN CAO CẤP VÀ CHẤT LƯỢNG MỚI NHẤT): viết hoa, chữ mảnh và giãn ký tự 0.26em (mobile 0.1em). Tên sản phẩm giữ font tiêu đề editorial, có cỡ chữ riêng. Màu chữ, căn chữ và nền panel giữ riêng.</p>
    <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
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
     <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
       {number("mobilePanelWidth","Rộng panel / sản phẩm (% màn hình)",40,100)}{number("mobileCategoryWidth","Rộng nhóm block (% panel)",30,100)}
       {number("mobileColumns","Cột block mobile",1,4)}{number("mobileProductColumns","Cột SP mobile",1,3)}
       {number("mobileGap","Khoảng cách mobile (px)",0,32)}{number("mobilePadding","Đệm panel mobile (px)",0,32)}
       {number("mobileLabelSize","Cỡ tên danh mục (px)",8,30)}{number("mobileProductNameSize","Cỡ tên sản phẩm Pinterest (px)",8,32)}{number("mobileResultsTitleSize","Cỡ tiêu đề nhóm sản phẩm (px)",8,32)}
       {select("mobileAction","Bấm block trên điện thoại",[["DEFAULT","Theo cài đặt desktop"],["EXPLORE","Xổ Pinterest · mở rộng Hero"],["LINK","Mở trang danh mục"]])}
     </div>
     {check("mobileAutoOpen","Tự xổ sản phẩm khi vào trang trên điện thoại")}
     <p className="text-xs text-neutral-500">Gợi ý: panel 96%, nhóm block 80%, 2–3 cột, tên danh mục 11px và tên sản phẩm 12px. Có thể ghi đè tỉ lệ, số cột và hành động cho từng block bên dưới.</p>
   </div>}
   <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4"><div className="text-sm font-semibold">Các block · bấm tên thẻ để mở cài đặt</div><button type="button" onClick={add} disabled={c.blocks.length>=40} className="rounded-lg bg-black px-3 py-2 text-xs font-medium text-white">+ Thêm block</button></div>
   <p className="text-xs text-neutral-500">Ví dụ 2 ảnh vuông bên trên, 1 ảnh lớn bên dưới: đặt Số cột block = 2; hai thẻ đầu chọn 1:1, chiếm 1 cột; thẻ thứ ba chọn 8:10, chiếm 2 cột và Bắt đầu hàng mới.</p>
   <div className="grid gap-2">
   {c.blocks.map((b,i)=><div key={b.id} className="rounded-xl border border-neutral-200 p-3" draggable={!locked} onDragStart={e=>{setDrag(b.id);e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",b.id);}} onDragEnd={()=>setDrag(null)} onDragOver={e=>{if(drag)e.preventDefault();}} onDrop={e=>{e.preventDefault();if(drag)move(drag,b.id);setDrag(null);}}>
    <div className="flex items-center gap-2"><span className="cursor-grab text-neutral-400" title="Kéo để đổi vị trí">⠿</span>{b.imageUrl&&<img src={b.imageUrl} alt="" className="h-10 w-10 rounded object-cover"/>}<button type="button" onClick={()=>setExpanded(expanded===b.id?null:b.id)} className="min-w-0 flex-1 truncate text-left text-sm font-medium">{i+1}. {b.title||"Chưa có tên"} · {b.ratio} · {b.span} cột{!b.enabled?" · Ẩn":""}<span className="ml-2 text-xs underline">{expanded===b.id?"Thu gọn":"Chỉnh tỉ lệ / bố cục"}</span></button><button type="button" aria-label="Lên" disabled={i===0} onClick={()=>move(b.id,c.blocks[i-1].id)}>↑</button><button type="button" aria-label="Xuống" disabled={i===c.blocks.length-1} onClick={()=>move(b.id,c.blocks[i+1].id)}>↓</button><button type="button" className="text-xs text-red-600" onClick={()=>update({blocks:c.blocks.filter(x=>x.id!==b.id),defaultBlockId:c.defaultBlockId===b.id?"":c.defaultBlockId})}>Xóa</button></div>
    {expanded===b.id&&<div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3" onDragStart={e=>e.stopPropagation()}>
      {desktopLayout==="RAIL"&&<Field title="Kích thước thẻ trong cột (%)"><input className={field} type="number" min={50} max={150} value={b.railScale??100} onChange={e=>{const scale=e.target.valueAsNumber;if(Number.isFinite(scale))patchBlock(b.id,{railScale:Math.max(50,Math.min(150,scale))});}}/></Field>}
      <Field title="Tên dưới ảnh"><input className={field} value={b.title} maxLength={120} onChange={e=>patchBlock(b.id,{title:e.target.value})}/></Field>
      <Field title="Menu / danh mục"><select className={field} value={choices.has(b.link)?b.link:"__custom"} onChange={e=>{if(e.target.value==="__custom")patchBlock(b.id,{link:"",collectionSlug:""});else patchBlock(b.id,{link:e.target.value,collectionSlug:slugOf(e.target.value),title:choices.get(e.target.value)||b.title});}}><option value="__custom">Link tùy chỉnh</option>{[...choices].map(([link,label])=><option key={link} value={link}>{label}</option>)}</select></Field>
      <Field title="Đường dẫn"><input className={field} value={b.link} placeholder="/collections/..." onChange={e=>patchBlock(b.id,{link:e.target.value,collectionSlug:slugOf(e.target.value)})}/></Field>
      <Field title="Danh mục xổ sản phẩm"><select className={field} value={b.collectionSlug} onChange={e=>patchBlock(b.id,{collectionSlug:e.target.value})}><option value="">Không xổ</option>{b.collectionSlug&&!collections.some(([link])=>slugOf(link)===b.collectionSlug)&&<option value={b.collectionSlug}>{b.collectionSlug}</option>}{collections.map(([link,label])=><option key={link} value={slugOf(link)}>{label}</option>)}</select></Field>
      <Field title="Hành động khi bấm"><select className={field} value={b.action} onChange={e=>patchBlock(b.id,{action:e.target.value as HeroBlock["action"]})}><option value="DEFAULT">Theo bố cục chung</option><option value="LINK">Mở đường dẫn</option><option value="EXPLORE">Xổ sản phẩm Pinterest</option></select></Field>
      {previewMixed?<Field title="Tỉ lệ ảnh trong mẫu này">
        <select className={field} value={heroMixedRows([{...b,enabled:true}])[0][0].ratio} onChange={e=>patchBlock(b.id,{ratio:e.target.value})}>
          <option value="1:1">1:1 · nửa hàng</option><option value="8:10">8:10 · trọn hàng</option>
        </select>
      </Field>:<Field title="Tỉ lệ ảnh"><select className={field} value={["1:1","2:3","8:10","16:9","3:2"].includes(b.ratio)?b.ratio:"custom"} onChange={e=>patchBlock(b.id,{ratio:e.target.value==="custom"?"3:4":e.target.value})}>{["1:1","2:3","8:10","16:9","3:2"].map(r=><option key={r}>{r}</option>)}<option value="custom">Tự nhập</option></select><input key={b.id+"-ratio"} className={field} value={b.ratio} placeholder="3:4" onChange={e=>patchBlock(b.id,{ratio:e.target.value})} onBlur={e=>patchBlock(b.id,{ratio:heroRatio(e.target.value)})}/></Field>}

      <Field title="Chiếm số cột"><select className={field} value={b.span} onChange={e=>patchBlock(b.id,{span:Number(e.target.value)})}>{[1,2,3,4,5,6].map(n=><option key={n} value={n}>{n}</option>)}</select></Field>
      <div className="flex flex-col justify-center gap-2 text-sm"><label><input type="checkbox" checked={b.newRow} onChange={e=>patchBlock(b.id,{newRow:e.target.checked})}/> Bắt đầu hàng mới</label><label><input type="checkbox" checked={b.enabled} onChange={e=>patchBlock(b.id,{enabled:e.target.checked})}/> Hiển thị</label></div>
      {c.mobileEnabled&&<>
      <Field title="Mobile · hành động"><select className={field} value={b.mobileAction||"DEFAULT"} onChange={e=>patchBlock(b.id,{mobileAction:e.target.value as HeroBlock["mobileAction"]})}><option value="DEFAULT">Theo cài đặt mobile chung</option><option value="LINK">Mở trang danh mục</option><option value="EXPLORE">Xổ Pinterest mở rộng</option></select></Field>
      <Field title="Mobile · tỉ lệ ảnh riêng"><select className={field} value={b.mobileRatio||""} onChange={e=>patchBlock(b.id,{mobileRatio:e.target.value})}><option value="">Theo desktop ({b.ratio})</option>{[...new Set(["1:1","2:3","8:10","16:9","3:2","3:4",...(b.mobileRatio?[b.mobileRatio]:[])])].map(r=><option key={r}>{r}</option>)}</select></Field>
      <Field title="Mobile · chiếm số cột"><select className={field} value={b.mobileSpan||0} onChange={e=>patchBlock(b.id,{mobileSpan:Number(e.target.value)})}><option value={0}>Theo desktop</option>{Array.from({length:c.mobileColumns},(_,j)=>j+1).map(n=><option key={n} value={n}>{n}</option>)}</select></Field>
      <Field title="Mobile · bắt đầu hàng mới"><select className={field} value={b.mobileNewRow||"DEFAULT"} onChange={e=>patchBlock(b.id,{mobileNewRow:e.target.value as HeroBlock["mobileNewRow"]})}><option value="DEFAULT">Theo desktop</option><option value="YES">Có</option><option value="NO">Không</option></select></Field>
      </>}
      <Field title="URL ảnh đại diện"><input className={field} value={b.imageUrl} onChange={e=>patchBlock(b.id,{imageUrl:e.target.value})}/></Field>
      {canUpload&&<Field title="Tải ảnh lên"><input className="w-full text-xs" type="file" accept="image/*" onChange={e=>{void upload(b.id,e.target.files?.[0]);e.target.value="";}}/></Field>}
    </div>}
   </div>)}
   </div>
  </fieldset>
  <div className="mt-5 flex items-center justify-between"><div className="flex flex-wrap items-center gap-2"><b className="text-sm">Xem trước bố cục block</b><button type="button" className="rounded border px-2 py-1 text-xs" onClick={()=>setPreviewMobile(false)} aria-pressed={!previewMobile}>Desktop</button><button type="button" className="rounded border px-2 py-1 text-xs" onClick={()=>setPreviewMobile(true)} aria-pressed={previewMobile}>Điện thoại</button></div><button type="button" onClick={onPreview} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-medium">Xem trước trên website</button></div>
  <div className="mt-2 rounded-lg bg-neutral-600 p-3" style={{backgroundImage:previewBand&&heroLink(c.bandImageUrl)?`linear-gradient(rgb(0 0 0 / ${(c.bandShade??38)/100}),rgb(0 0 0 / ${(c.bandShade??38)/100})),url(${JSON.stringify(heroLink(c.bandImageUrl))})`:"linear-gradient(135deg,#625c51,#a58c72)",backgroundSize:"cover",backgroundPosition:"center",maxWidth:previewMobile?390:undefined,marginInline:previewMobile?"auto":undefined}}>
    <div style={{marginLeft:"auto",width:previewBand?"100%":previewRail?`${(c.railWidth??72)*1.5+8}px`:previewMobile?`${c.mobilePanelWidth*c.mobileCategoryWidth/100}%`:`${c.width}%`,minWidth:previewBand||previewRail||previewMobile?0:"min(220px,100%)",marginRight:previewMobile?"auto":undefined,background:previewBand||previewRail?"transparent":heroBackground(c,theme),color:previewBand||previewRail?"#fff":c.textColor,padding:previewMobile?c.mobilePadding:c.padding,borderRadius:c.radius,display:"grid",gap:previewMobile?c.mobileGap:c.gap,fontFamily:previewTypography.subtitleFamily,fontSize:previewTypography.subtitleSize}}>
      {previewRows.map((row,i)=><div key={i} style={{display:previewBand&&previewMobile?"flex":"grid",overflowX:previewBand&&previewMobile?"auto":undefined,gridTemplateColumns:previewMixed?"repeat(2,minmax(0,1fr))":previewBand?`repeat(${Math.max(1,row.length)},minmax(0,1fr))`:previewRail?"minmax(0,1fr)":`repeat(${previewMobile?c.mobileColumns:c.columns},minmax(0,1fr))`,gap:previewMobile?c.mobileGap:c.gap,alignItems:"start"}}>{row.map(b=><div key={b.id} style={{gridColumn:previewBand||previewRail?"auto":`span ${b.span}`,flex:previewBand&&previewMobile?"0 0 44%":undefined,width:previewRail?`${(c.railWidth??72)*(b.railScale??100)/100}px`:undefined,justifySelf:previewRail?"end":undefined}}>{b.imageUrl&&heroLink(b.imageUrl)?<img src={b.imageUrl} alt="" style={{display:"block",width:"100%",aspectRatio:previewBand?"4 / 5":previewRail?"1 / 1":heroRatio(b.ratio).replace(":","/"),objectFit:"cover",borderRadius:c.imageRadius}}/>:<div style={{aspectRatio:previewBand?"4 / 5":previewRail?"1 / 1":heroRatio(b.ratio).replace(":","/"),background:"#ffffff30",borderRadius:c.imageRadius}}/>}<div className="mt-1 break-words" style={{fontFamily:c.typographyMode==="EDITORIAL"?previewTypography.subtitleFamily:previewTypography.titleFamily,fontSize:previewMobile?c.mobileLabelSize:c.typographyMode==="EDITORIAL"?previewTypography.subtitleSize:previewTypography.titleSize,fontWeight:c.typographyMode==="EDITORIAL"?400:previewTypography.titleWeight as CSSProperties["fontWeight"],lineHeight:c.typographyMode==="EDITORIAL"?1.35:previewTypography.titleLineHeight,letterSpacing:c.typographyMode==="EDITORIAL"?(previewMobile?".1em":".26em"):"normal",textAlign:c.textAlign.toLowerCase() as CSSProperties["textAlign"],textTransform:c.typographyMode==="EDITORIAL"||c.titleCase==="UPPERCASE"?"uppercase":"none"}}>{b.title}</div></div>)}</div>)}
      {!c.blocks.length&&<div className="p-3 text-xs">Chưa có block</div>}
    </div>
  </div>
  <p className="mt-2 text-xs text-neutral-500">Preview tại đây dùng font mẫu ở chế độ đồng bộ; Xem trước trên website dùng chính kiểu chữ của thẻ editorial thực tế cùng ảnh/video Hero và sản phẩm đã xuất bản. Lưu cài đặt để áp dụng. Panel mặc định tắt, không ảnh hưởng Hero cũ.</p>
 </section>
}
