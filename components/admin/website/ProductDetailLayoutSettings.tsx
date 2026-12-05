"use client";
import { useEffect, useRef, useState } from "react";
import { DETAIL_FONTS, DETAIL_SECTIONS, DETAIL_TITLES, type DetailFont, type DetailCopyStyle } from "@/lib/size-guide";
import { uploadHomepageVideo } from "@/lib/website-homepage-api";
import { getWebsiteProducts, uploadWebsiteImage } from "@/lib/website-products-api";
import { PDP_PRESETS, footerLinks, optionsForPreset, type Preset, DEFAULT_DETAIL_OPTIONS, normalizeDetailConfig, parseMeasurements, type ProductDetailBottom, type ProductDetailConfig, type ProductDetailOptions, type ProductDetailContent } from "@/lib/product-detail-presets";

type WebsiteRow = { status?: string; marketVn?: boolean; slug?: string; titleVi?: string; product?: { name?: string } };
export default function ProductDetailLayoutSettings({ value, onChange, disabled }: {value: unknown; onChange: (value: ProductDetailConfig) => void; disabled: boolean}) {
  const config = normalizeDetailConfig(value);
  const options = config.options;
  const bottom = config.bottom;
  const configRef=useRef(config);
  configRef.current=config;
  const [bottomBusy,setBottomBusy]=useState(false);
  const [bottomError,setBottomError]=useState("");
  const [relatedQuery,setRelatedQuery]=useState("");
  function patchBottom(change:Partial<ProductDetailBottom>){
    if(!disabled)onChange({...configRef.current,bottom:{...configRef.current.bottom,...change}});
  }
  async function uploadBottom(file:File){
    if(disabled||bottomBusy)return;
    setBottomBusy(true);
    setBottomError("");
    const type=bottom.mediaType;
    try {
      const url=type==="VIDEO"?await uploadHomepageVideo(file):await uploadWebsiteImage(file);
      patchBottom({mediaType:type,mediaUrl:url});
    } catch(error) {
      setBottomError(error instanceof Error?error.message:"Không tải được tệp.");
    } finally { setBottomBusy(false); }
  }
  const [rows,setRows] = useState<WebsiteRow[]>([]);
  const [slug,setSlug] = useState("");
  const [error,setError] = useState("");
  const [query,setQuery] = useState("");
  const [preview,setPreview]=useState<"desktop"|"mobile">("desktop");
  const [previewSlug,setPreviewSlug]=useState("");
  const [previewStatus,setPreviewStatus]=useState(false);
  const previewBox=useRef<HTMLDivElement>(null);
  const [previewWidth,setPreviewWidth]=useState(1600);
  const previewFrame=useRef<HTMLIFrameElement>(null);
  const optionsRef=useRef(options);
  optionsRef.current=options;
  const configuredOrigin=process.env.NEXT_PUBLIC_STOREFRONT_URL;
  const previewOrigin=configuredOrigin
    ? new URL(configuredOrigin).origin
    : typeof window!=="undefined" && ["localhost","127.0.0.1"].includes(window.location.hostname)
      ? "http://localhost:3002" : "https://web.the1970.co";
  useEffect(()=>{
    const node=previewBox.current;
    if(!node||typeof ResizeObserver==="undefined")return;
    const observer=new ResizeObserver(([entry])=>setPreviewWidth(entry.contentRect.width));
    observer.observe(node);
    return ()=>observer.disconnect();
  },[previewSlug]);
  const viewportWidth=preview==="desktop"?1600:390;
  const viewportHeight=preview==="desktop"?920:740;
  const previewScale=Math.min(1,previewWidth/viewportWidth);
  useEffect(()=>{
    function receive(event:MessageEvent){
      if(event.origin!==previewOrigin || event.source!==previewFrame.current?.contentWindow || event.data?.type!=="THE1970_PDP_READY")return;
      setPreviewStatus(true);
      previewFrame.current?.contentWindow?.postMessage({type:"THE1970_PDP_PREVIEW",options:optionsRef.current,bottom:configRef.current.bottom},previewOrigin);
    }
    window.addEventListener("message",receive);
    return ()=>window.removeEventListener("message",receive);
  },[previewOrigin]);
  useEffect(()=>{
    if(preview && previewStatus)previewFrame.current?.contentWindow?.postMessage({type:"THE1970_PDP_PREVIEW",options,bottom},previewOrigin);
  },[value,preview,previewStatus,previewOrigin]);
  useEffect(() => {
    let alive = true;
    getWebsiteProducts("").then(raw => {
      if (!alive) return;
      setRows(Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : Array.isArray(raw?.data) ? raw.data : []);
    }).catch(() => { if (alive) setError("Không tải được danh sách; có thể nhập slug sản phẩm trực tiếp."); });
    return () => { alive = false; };
  }, []);
  const item = Object.prototype.hasOwnProperty.call(config.products, slug) ? config.products[slug] : {};
  function patch(p: Partial<ProductDetailOptions>) {
    if(disabled)return;
    const {layout,disabledPresets,...changes}=p;
    const current={...options,...changes};
    const nextLayout=layout??options.layout;
    const next=nextLayout===options.layout?current:optionsForPreset(config,nextLayout);
    onChange({...config,options:{...next,disabledPresets:disabledPresets??options.disabledPresets},
      presetOptions:{...config.presetOptions,[options.layout]:current,[nextLayout]:next}});
  }
  function patchItem(p: Partial<ProductDetailContent>) { if (!disabled && slug && !["__proto__","constructor","prototype"].includes(slug)) onChange({...config,products:{...config.products,[slug]:{...item,...p}}}); }
  const inputClass = "h-10 w-full rounded-xl border bg-white px-3 text-sm disabled:opacity-50";
  const labels: Array<{key: keyof ProductDetailOptions; label:string; min:number; max:number}> = [
    {key:"maxWidth",label:"Chiều rộng tối đa trang (px)",min:900,max:1900},
    {key:"gap",label:"Khoảng cách ảnh / cột (px)",min:0,max:90}, {key:"imageColumns",label:"Số cột ảnh chi tiết",min:1,max:3},
    {key:"titleSize",label:"Cỡ tiêu đề (px)",min:14,max:48}, {key:"drawerWidth",label:"Độ rộng popup bảng size (px)",min:300,max:720},
  ];
  return <section className="space-y-5 rounded-2xl border bg-white p-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">Bố cục chi tiết sản phẩm</h2><p className="mt-1 text-sm text-neutral-500">Cấu hình toàn website VN. Lưu nháp / Xuất bản bằng nút ở trên; xuất bản cùng các thay đổi homepage hiện tại.</p></div><button disabled={disabled} type="button" className="rounded-xl border px-3 py-2 text-sm" onClick={()=>patch({...DEFAULT_DETAIL_OPTIONS,layout:options.layout,compactWidth:100,informationFont:undefined,sectionStyles:{},mobileGallery:"AUTO",mobileFullBleed:undefined,galleryCounter:undefined,galleryZoom:undefined,mobileStickyCart:undefined,relatedSwipe:undefined,recentEnabled:undefined,productVideoEnabled:undefined})}>Khôi phục bố cục mặc định</button></div>
    <section className="space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm">Sản phẩm xem trước
          <select className={inputClass} value={previewSlug} onChange={e=>{setPreviewStatus(false);setPreviewSlug(e.target.value);}}>
            <option value="">Chọn sản phẩm đã xuất bản</option>
            {rows.filter(row=>row.slug && row.status==="PUBLISHED" && row.marketVn!==false).map(row=><option key={row.slug} value={row.slug}>{row.titleVi||row.product?.name||row.slug}</option>)}
          </select>
        </label>
        <button type="button" aria-pressed={preview==="desktop"} onClick={()=>setPreview("desktop")} className="rounded border px-3 py-2 text-sm">Web</button>
        <button type="button" aria-pressed={preview==="mobile"} onClick={()=>setPreview("mobile")} className="rounded border px-3 py-2 text-sm">Điện thoại</button>
      </div>
      {previewSlug&&<>
        {!previewStatus&&<p role="status" className="text-xs">Đang kết nối bản xem trước với website…</p>}
        <div ref={previewBox} className="overflow-hidden rounded border bg-neutral-100">
          <div style={{width:viewportWidth*previewScale,height:viewportHeight*previewScale,margin:"0 auto"}}>
          <iframe ref={previewFrame} src={`${previewOrigin}/products/${encodeURIComponent(previewSlug)}?pdpPreview=1`}
            title={`Xem trước ${PDP_PRESETS[options.layout]} · ${preview==="desktop"?"Máy tính":"Điện thoại"}`}
            style={{width:viewportWidth,height:viewportHeight,display:"block",border:0,transform:`scale(${previewScale})`,transformOrigin:"top left",background:"white"}}/>
          </div>
        </div>
      </>}
    </section>
    <fieldset disabled={disabled||bottomBusy} className="space-y-3 rounded-xl border p-4">
      <legend className="px-1 font-semibold">Cuối trang sản phẩm · dùng chung mọi bố cục</legend>
      <div className="flex flex-wrap gap-3">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={bottom.relatedEnabled} onChange={event=>patchBottom({relatedEnabled:event.target.checked})}/>Có thể bạn quan tâm</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={bottom.recentEnabled} onChange={event=>patchBottom({recentEnabled:event.target.checked})}/>Đã xem gần đây</label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Tổng số sản phẩm gợi ý
          <select className={inputClass} value={bottom.relatedLimit} onChange={event=>patchBottom({relatedLimit:Number(event.target.value)})}>
            {Array.from({length:33},(_,i)=>i+4).map(count=><option key={count} value={count}>{count}</option>)}
          </select>
        </label>
        <label className="text-sm">Số thẻ nhìn thấy trên máy tính
          <select className={inputClass} value={bottom.columns} onChange={event=>patchBottom({columns:Number(event.target.value)})}>
            {[2,3,4,5,6].map(count=><option key={count} value={count}>{count}</option>)}
          </select>
        </label>
        <label className="text-sm">Loại banner
          <select className={inputClass} value={bottom.mediaType} onChange={event=>patchBottom({mediaType:event.target.value as ProductDetailBottom["mediaType"],mediaUrl:""})}>
            <option value="IMAGE">Ảnh</option><option value="VIDEO">Video MP4 / WebM</option>
          </select>
        </label>
        <label className="text-sm">Tải banner
          <input type="file" className="block" accept={bottom.mediaType==="IMAGE"?"image/*":"video/mp4,video/webm"}
            onChange={event=>{const file=event.target.files?.[0];if(file)void uploadBottom(file);event.target.value="";}}/>
        </label>
        <label className="text-sm">URL banner<input className={inputClass} key={bottom.mediaUrl} defaultValue={bottom.mediaUrl} onBlur={event=>patchBottom({mediaUrl:event.target.value})}/></label>
        <label className="text-sm">Mô tả banner<input className={inputClass} maxLength={180} value={bottom.mediaAlt} onChange={event=>patchBottom({mediaAlt:event.target.value})}/></label>
        <label className="text-sm">Link liên hệ ở chân trang<input className={inputClass} key={bottom.contactUrl} defaultValue={bottom.contactUrl} onBlur={event=>patchBottom({contactUrl:event.target.value})}/></label>
      </div>
      <p className="text-sm">Thứ tự hiển thị — Có thể bạn quan tâm → Panel ảnh/video → Đã xem gần đây → Chân trang. Panel xuất hiện sau khi tải tệp hoặc nhập URL và xuất bản.</p>
      {bottom.mediaUrl && <div className="rounded border p-3">
        {bottom.mediaType==="VIDEO"?<video src={bottom.mediaUrl} controls playsInline className="max-h-64 w-full"/>:<img src={bottom.mediaUrl} alt={bottom.mediaAlt} className="max-h-64 w-full object-contain"/>}
        <button type="button" className="mt-2 underline" onClick={()=>patchBottom({mediaUrl:""})}>Gỡ panel</button>
      </div>}
      <details className="mt-4 rounded-xl border p-4" open>
        <summary className="font-semibold cursor-pointer">Chỉnh sửa chân trang sản phẩm</summary>
        <p className="my-3 text-sm">Mỗi dòng liên kết nhập theo mẫu — Tên tiếng Việt | English name | /duong-dan</p>
        <div className="grid gap-4 md:grid-cols-3">
          {bottom.footerColumns.map((column,index)=><div key={index} className="space-y-2">
            <label className="block text-sm">Tiêu đề tiếng Việt<input className={inputClass} value={column.titleVi} onChange={e=>patchBottom({footerColumns:bottom.footerColumns.map((item,i)=>i===index?{...item,titleVi:e.target.value}:item)})}/></label>
            <label className="block text-sm">Tiêu đề tiếng Anh<input className={inputClass} value={column.titleEn} onChange={e=>patchBottom({footerColumns:bottom.footerColumns.map((item,i)=>i===index?{...item,titleEn:e.target.value}:item)})}/></label>
            <label className="block text-sm">Liên kết<textarea className="w-full rounded border p-2" rows={6} value={column.links} onChange={e=>patchBottom({footerColumns:bottom.footerColumns.map((item,i)=>i===index?{...item,links:e.target.value}:item)})}/></label>
          </div>)}
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {([["footerNoteVi","Giới thiệu chân trang VI"],["footerNoteEn","Giới thiệu chân trang EN"],["socialLinks","Liên kết mạng xã hội"],["legalLinks","Liên kết chính sách"]] as const).map(([key,label])=><label key={key} className="text-sm">{label}<textarea rows={3} className="w-full rounded border p-2" value={bottom[key]} onChange={e=>patchBottom({[key]:e.target.value})}/></label>)}
          <label className="text-sm">Dòng bản quyền<input className={inputClass} value={bottom.copyright} onChange={e=>patchBottom({copyright:e.target.value})}/></label>
        </div>
        <div className="mt-4 border bg-neutral-50 p-5">
          <div className="grid gap-5 sm:grid-cols-4">{bottom.footerColumns.map((column,index)=><div key={index}><strong className="text-xs">{column.titleVi}</strong>{footerLinks(column.links).map((link,i)=><p key={i} className="mt-2 text-xs">{link.vi}</p>)}</div>)}<div className="text-xs"><strong>THE 1970</strong><p className="mt-2">{bottom.footerNoteVi}</p></div></div>
          <div className="mt-5 border-t pt-3 text-center text-xs">{footerLinks(bottom.socialLinks).map(link=>link.vi).join(" · ")}</div>
          <div className="mt-3 text-center text-xs">{bottom.copyright}</div>
        </div>
      </details>
      {bottomBusy&&<p role="status" className="text-sm">Đang tải banner…</p>}
      {bottomError&&<p role="alert" className="text-sm text-red-700">{bottomError}</p>}
    </fieldset>
    <fieldset disabled={disabled} className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">{(Object.keys(PDP_PRESETS) as Preset[]).map(mode=>{
        const off=options.disabledPresets?.includes(mode)??false;
        return <div key={mode} className="rounded-xl border p-3">
          <button type="button" disabled={off} aria-pressed={options.layout===mode} className="w-full text-left font-semibold disabled:opacity-40" onClick={()=>patch({layout:mode})}>{PDP_PRESETS[mode]}{options.layout===mode?" ✓":""}</button>
          <label className="mt-2 flex items-center gap-2 text-xs"><input type="checkbox" checked={!off} disabled={!off && (options.disabledPresets?.length??0)>=4} onChange={()=>patch({disabledPresets:off?(options.disabledPresets??[]).filter(key=>key!==mode):[...(options.disabledPresets??[]),mode]})}/>Cho phép sử dụng</label>
        </div>;
      })}</div>
      <label className="block text-sm font-medium">Độ rộng toàn trang desktop · {options.compactWidth??100}%
        <input type="range" min={55} max={100} value={options.compactWidth??100} onChange={e=>patch({compactWidth:e.target.valueAsNumber})} className="block w-full"/>
      </label>
      <div className="rounded-xl border p-4 space-y-3">
        <label className="block text-sm font-medium">Độ rộng riêng nội dung bên phải · {options.infoWidth??100}%
          <input className="block w-full" type="range" min={50} max={100} value={options.infoWidth??100} onChange={e=>patch({infoWidth:e.target.valueAsNumber})}/>
        </label>
        <p className="text-xs text-neutral-600">Thu gọn phần chọn size, mua hàng và mô tả trong cột bên phải. Áp dụng trên máy tính, nội dung căn giữa cột.</p>
        <div className="grid gap-4 rounded bg-stone-100 p-4" style={{gridTemplateColumns:`${options.heroWidth}fr ${100-options.heroWidth}fr`}}>
          <div className="flex min-h-40 items-center justify-center rounded bg-stone-300 text-sm">Khu vực ảnh</div>
          <div className="flex items-start justify-center border border-dashed border-stone-400 p-2">
            <div className="space-y-3 bg-white p-2" style={{width:`${options.infoWidth??100}%`}}>
              <p className="text-xs">Thông tin sản phẩm</p>
              <div className="grid grid-cols-3 gap-1">{["S","M","L"].map(size=><span key={size} className="border text-center text-xs">{size}</span>)}</div>
              <div className="h-6 bg-stone-800"/><div className="h-1 bg-stone-300"/><div className="h-1 bg-stone-300"/>
            </div>
          </div>
        </div>
      </div>
      <div className="space-y-4 rounded-xl border border-neutral-200 p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h3 className="text-sm font-semibold">Tỷ lệ ảnh và thông tin sản phẩm</h3><p className="mt-1 text-xs text-neutral-500">Kéo thanh bên dưới để thay đổi độ rộng hai cột. Bản xem trước bên dưới cập nhật ngay.</p></div>
          <div className="flex gap-1">{[58, 64, 68, 72].map(ratio => <button type="button" key={ratio} onClick={()=>patch({heroWidth:ratio})} className={`rounded-lg border px-2.5 py-1.5 text-xs ${options.heroWidth===ratio?"border-black bg-black text-white":"border-neutral-200"}`}>{ratio}%</button>)}</div>
        </div>
        <div className="flex items-center justify-between gap-2 text-sm font-semibold"><span>Ảnh: {options.heroWidth}%</span><span>Thông tin: {100-options.heroWidth}%</span></div>
        <input aria-label="Tỷ lệ cột ảnh chính" type="range" min={45} max={72} step={1} value={options.heroWidth} onChange={e=>patch({heroWidth:Number(e.target.value)})} className="h-2 w-full cursor-pointer accent-neutral-900"/>
        <div className="relative flex justify-between text-xs text-neutral-500"><span>45% · Ảnh nhỏ hơn</span><span className="absolute left-1/2 -translate-x-1/2">58%</span><span>72% · Ảnh lớn hơn</span></div>
        <p className="text-xs text-neutral-500">Tỷ lệ danh nghĩa trước khi trừ khoảng cách hai cột. Trên điện thoại hai phần vẫn xếp dọc.</p>
      </div>
      <div className="grid gap-3 md:grid-cols-3">{labels.map(f=><label key={f.key} className="text-xs font-medium text-neutral-600">{f.label}<input className={inputClass+" mt-1"} type="number" min={f.min} max={f.max} key={`${f.key}-${options[f.key]}`} defaultValue={String(options[f.key])} onBlur={e=>{const n=Number(e.target.value);const v=e.target.value.trim()&&Number.isFinite(n)?Math.max(f.min,Math.min(f.max,Math.round(n))):Number(options[f.key]); e.target.value=String(v);patch({[f.key]:v});}} /></label>)}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={options.galleryZoom??true} onChange={event=>patch({galleryZoom:event.target.checked})}/>
        Nút + xem ảnh nét (máy tính và điện thoại)
      </label>
      <label className="text-xs font-medium text-neutral-600">Tỷ lệ ảnh chi tiết<select className={inputClass+" mt-1"} value={options.imageRatio} onChange={e=>patch({imageRatio:e.target.value as ProductDetailOptions["imageRatio"]})}><option value="NATURAL">Giữ tỷ lệ gốc</option><option value="PORTRAIT">Dọc 4:5</option><option value="SQUARE">Vuông 1:1</option></select></label>
      <label className="text-xs font-medium text-neutral-600">Font thông tin<select className={inputClass+" mt-1"} value={options.informationFont??""} onChange={e=>patch({informationFont:(e.target.value||undefined) as DetailFont|undefined})}><option value="">Theo thiết lập hiện tại</option>{Object.keys(DETAIL_FONTS).map(font=><option key={font}>{font}</option>)}</select></label>
      </div>
<div className="rounded-xl border p-4 space-y-3"><h3 className="font-semibold">Điện thoại · cấu hình của mẫu đang chọn</h3><label className="block text-xs">Thư viện ảnh mobile<select className={inputClass+" mt-1"} value={options.mobileGallery||"AUTO"} onChange={e=>patch({mobileGallery:e.target.value as ProductDetailOptions["mobileGallery"]})}><option value="AUTO">Theo mẫu bố cục (RL vuốt ngang)</option><option value="SWIPE">Một ảnh lớn · vuốt ngang</option><option value="LEGACY">Bố cục ảnh cũ</option></select></label><div className="grid gap-3 md:grid-cols-2">{([ ["mobileFullBleed","Ảnh tràn viền mobile"],["galleryCounter","Hiện bộ đếm ảnh"],["mobileStickyCart","Nút thêm giỏ cố định mobile"],["productVideoEnabled","Video giới thiệu sản phẩm"] ] as const).map(([k,label])=><label className="flex gap-2 items-center text-sm" key={k}><input type="checkbox" checked={options[k]??(options.layout==="RL")} onChange={e=>patch({[k]:e.target.checked})}/>{label}</label>)}</div><p className="text-xs text-neutral-500">Gợi ý phối đồ chỉ hiển thị trong mẫu RL. Chọn sản phẩm phối ở màn sửa sản phẩm.</p></div>
      <section className="space-y-3 rounded-xl border p-4">
        <label className="block text-sm font-medium">Cách hiển thị mô tả
          <select className={inputClass+" mt-1"} value={options.descriptionMode??"INLINE"}
            onChange={event=>patch({descriptionMode:event.target.value==="ACCORDION"?"ACCORDION":"INLINE"})}>
            <option value="INLINE">Hiện nội dung như hiện tại</option>
            <option value="ACCORDION">Đầu mục có biểu tượng · bấm để mở tại chỗ</option>
          </select>
        </label>
        <h3 className="font-semibold">Kiểu chữ nội dung chi tiết sản phẩm</h3>
        <p className="text-xs text-neutral-600">Áp dụng cho mọi sản phẩm dùng mẫu {PDP_PRESETS[options.layout]}.</p>
        <div className="grid gap-3 md:grid-cols-2">
          {DETAIL_SECTIONS.map(section=>{
            const style=options.sectionStyles?.[section]??{};
            const setStyle=(change: Partial<DetailCopyStyle>)=>patch({sectionStyles:{...options.sectionStyles,[section]:{...style,...change}}});
            return <fieldset key={section} className="grid grid-cols-2 gap-2 rounded-lg border p-3">
              <legend className="px-1 text-sm font-medium">{DETAIL_TITLES[section].vi}</legend>
              {(["titleFont","font"] as const).map(key=><label className="text-xs" key={key}>{key==="titleFont"?"Font tiêu đề":"Font nội dung"}
                <select className={inputClass} value={style[key]??"Arial"} onChange={event=>setStyle({[key]:event.target.value as DetailFont})}>
                  {Object.keys(DETAIL_FONTS).map(font=><option key={font}>{font}</option>)}
                </select>
              </label>)}
              {(["titleSize","size"] as const).map(key=><label className="text-xs" key={key}>{key==="titleSize"?"Cỡ tiêu đề":"Cỡ nội dung"} · {style[key]??(key==="titleSize"?11:13)} px
                <input className="block w-full" type="range" min={10} max={28} value={style[key]??(key==="titleSize"?11:13)} onChange={event=>setStyle({[key]:event.target.valueAsNumber})}/>
              </label>)}
            </fieldset>;
          })}
        </div>
      </section>
    </fieldset>

    <div className="space-y-3 border-t pt-4"><h3 className="font-semibold">Thông tin riêng từng sản phẩm</h3><p className="text-xs text-neutral-500">Chọn sản phẩm để đặt mẫu bố cục riêng và cấu hình bảng số đo.</p>{error?<p className="text-xs text-neutral-500">{error}</p>:null}
    <div className="grid gap-2 md:grid-cols-2"><input className={inputClass} placeholder="Tìm tên / slug sản phẩm" value={query} onChange={e=>setQuery(e.target.value)}/><select className={inputClass} value={slug} onChange={e=>setSlug(e.target.value)}><option value="">Chọn sản phẩm</option>{Array.from(new Map([...rows.filter(r=>r.slug && `${r.titleVi||r.product?.name||""} ${r.slug}`.toLowerCase().includes(query.toLowerCase())).map(r=>[String(r.slug),r.titleVi||r.product?.name||String(r.slug)] as const),...(slug?[[slug,rows.find(r=>r.slug===slug)?.titleVi||slug] as const]:[]),...Object.keys(config.products).map(s=>[s,rows.find(r=>r.slug===s)?.titleVi||s] as const)]).entries()).map(([s,label])=><option key={s} value={s}>{label}</option>)}</select></div>
    <label className="block text-xs text-neutral-600">Hoặc nhập slug chính xác<input className={inputClass+" mt-1"} value={slug} onChange={e=>setSlug(e.target.value.trim())} placeholder="premium-suede-jacket-dark-brown"/></label>
    {slug?<fieldset key={slug} disabled={disabled} className="space-y-3"><label className="block text-xs font-medium">Bố cục riêng<select className={inputClass+" mt-1"} value={item.layout||""} onChange={e=>patchItem({layout:e.target.value?e.target.value as ProductDetailContent["layout"]:undefined})}><option value="">Theo cài đặt chung</option><option value="ZARA">Editorial / Zara</option><option value="CLASSIC">Classic</option>{(Object.keys(PDP_PRESETS) as Preset[]).filter(mode=>mode!=="ZARA"&&mode!=="CLASSIC"&&!options.disabledPresets?.includes(mode)).map(mode=><option key={mode} value={mode}>{PDP_PRESETS[mode]}</option>)}</select></label>
    <div className="grid gap-3 md:grid-cols-2">{([ ["videoUrl","URL video giới thiệu MP4 / WebM"]] as const).map(([key,label])=><label key={key} className="block text-xs font-medium">{label}<textarea rows={3} className="mt-1 w-full rounded-xl border p-3 text-sm" value={item[key]||""} onChange={e=>patchItem({[key]:e.target.value})}/></label>)}</div>
    <section className="space-y-2 rounded-lg border p-3">
      <h4 className="text-sm font-semibold">Chọn sản phẩm gợi ý ưu tiên</h4>
      <p className="text-xs text-neutral-600">Các sản phẩm được chọn xuất hiện trước. Hệ thống bổ sung gợi ý tự động để đủ số lượng nếu còn sản phẩm phù hợp.</p>
      <input aria-label="Tìm sản phẩm gợi ý" className={inputClass} placeholder="Tìm theo tên hoặc slug" value={relatedQuery} onChange={event=>setRelatedQuery(event.target.value)}/>
      <select aria-label="Thêm sản phẩm gợi ý" className={inputClass} value="" onChange={event=>{if(event.target.value)patchItem({relatedSlugs:[...(item.relatedSlugs??[]),event.target.value].slice(0,36)});}}>
        <option value="">Chọn sản phẩm đã xuất bản</option>
        {rows.filter(row=>row.slug&&row.slug!==slug&&row.status==="PUBLISHED"&&row.marketVn!==false&&!(item.relatedSlugs??[]).includes(row.slug)&&`${row.titleVi||row.product?.name||""} ${row.slug}`.toLowerCase().includes(relatedQuery.trim().toLowerCase())).slice(0,100).map(row=><option key={row.slug} value={row.slug}>{row.titleVi||row.product?.name||row.slug}</option>)}
      </select>
      <ul className="space-y-1">{(item.relatedSlugs??[]).map(id=><li key={id} className="flex items-center justify-between gap-2 text-sm">
        <span>{rows.find(row=>row.slug===id)?.titleVi||id}</span>
        <button type="button" className="underline" onClick={()=>patchItem({relatedSlugs:item.relatedSlugs?.filter(value=>value!==id)})}>Bỏ chọn</button>
      </li>)}</ul>
    </section>
    <label className="block text-xs font-medium">Bảng thông số (cm) — mỗi dòng một vị trí, phân cột bằng dấu | hoặc dán từ Excel<textarea rows={5} className="mt-1 w-full rounded-xl border p-3 font-mono text-sm" placeholder={"Vị trí | S | M | L\nNgực | ... | ... | ...\nDài áo | ... | ... | ..."} value={item.measurements||""} onChange={e=>patchItem({measurements:e.target.value})}/></label>
    {item.measurements?.trim()&&!parseMeasurements(item.measurements)?<p className="text-xs text-red-600">Bảng cần hàng tiêu đề và ít nhất một hàng số đo, tất cả hàng cùng số cột.</p>:null}
    <button type="button" className="text-sm text-red-600" onClick={()=>{const next={...config.products};delete next[slug];onChange({...config,products:next});}}>Xóa cấu hình riêng của sản phẩm</button></fieldset>:null}</div>
  </section>;
}
