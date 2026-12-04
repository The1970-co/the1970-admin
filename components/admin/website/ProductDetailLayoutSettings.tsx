"use client";
import { useEffect, useState } from "react";
import { getWebsiteProducts } from "@/lib/website-products-api";
import { DEFAULT_DETAIL_OPTIONS, normalizeDetailConfig, parseMeasurements, type ProductDetailConfig, type ProductDetailOptions, type ProductDetailContent } from "@/lib/product-detail-layout";

type WebsiteRow = { slug?: string; titleVi?: string; product?: { name?: string } };
export default function ProductDetailLayoutSettings({ value, onChange, disabled }: {value: unknown; onChange: (value: ProductDetailConfig) => void; disabled: boolean}) {
  const config = normalizeDetailConfig(value);
  const options = config.options;
  const [rows,setRows] = useState<WebsiteRow[]>([]);
  const [slug,setSlug] = useState("");
  const [error,setError] = useState("");
  const [query,setQuery] = useState("");
  useEffect(() => {
    let alive = true;
    getWebsiteProducts("").then(raw => {
      if (!alive) return;
      setRows(Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : Array.isArray(raw?.data) ? raw.data : []);
    }).catch(() => { if (alive) setError("Không tải được danh sách; có thể nhập slug sản phẩm trực tiếp."); });
    return () => { alive = false; };
  }, []);
  const item = Object.prototype.hasOwnProperty.call(config.products, slug) ? config.products[slug] : {};
  function patch(p: Partial<ProductDetailOptions>) { if (!disabled) onChange({...config, options: {...options,...p}}); }
  function patchItem(p: Partial<ProductDetailContent>) { if (!disabled && slug && !["__proto__","constructor","prototype"].includes(slug)) onChange({...config,products:{...config.products,[slug]:{...item,...p}}}); }
  const inputClass = "h-10 w-full rounded-xl border bg-white px-3 text-sm disabled:opacity-50";
  const labels: Array<{key: keyof ProductDetailOptions; label:string; min:number; max:number}> = [
    {key:"maxWidth",label:"Chiều rộng tối đa trang (px)",min:900,max:1900},
    {key:"gap",label:"Khoảng cách ảnh / cột (px)",min:0,max:90}, {key:"imageColumns",label:"Số cột ảnh chi tiết",min:1,max:3},
    {key:"titleSize",label:"Cỡ tiêu đề (px)",min:14,max:48}, {key:"drawerWidth",label:"Độ rộng popup bảng size (px)",min:300,max:720},
    {key:"relatedColumns",label:"Số cột sản phẩm gợi ý",min:2,max:6}, {key:"relatedLimit",label:"Số sản phẩm gợi ý tối đa",min:4,max:36},
  ];
  return <section className="space-y-5 rounded-2xl border bg-white p-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">Bố cục chi tiết sản phẩm</h2><p className="mt-1 text-sm text-neutral-500">Cấu hình toàn website VN. Lưu nháp / Xuất bản bằng nút ở trên; xuất bản cùng các thay đổi homepage hiện tại.</p></div><button disabled={disabled} type="button" className="rounded-xl border px-3 py-2 text-sm" onClick={()=>patch({...DEFAULT_DETAIL_OPTIONS,mobileGallery:"AUTO",mobileFullBleed:undefined,galleryCounter:undefined,galleryZoom:undefined,mobileStickyCart:undefined,relatedSwipe:undefined,recentEnabled:undefined,mixEnabled:undefined,productVideoEnabled:undefined})}>Khôi phục bố cục mặc định</button></div>
    <fieldset disabled={disabled} className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">{(["ZARA","CLASSIC","RL"] as const).map(mode => <button key={mode} type="button" onClick={()=>patch({layout:mode})} className={`rounded-xl border p-3 text-left ${options.layout===mode?"border-black ring-1 ring-black":""}`}><div className="mb-2 grid h-24 grid-cols-[2fr_1fr] gap-2 bg-neutral-50 p-2"><div className={mode==="CLASSIC"?"grid grid-cols-2 gap-1":"grid grid-cols-1 gap-1"}><div className="bg-neutral-300"/>{mode==="CLASSIC"?<div className="bg-neutral-300"/>:null}</div><div className="space-y-2 pt-2"><div className="h-2 bg-neutral-400"/><div className="h-1 bg-neutral-300"/><div className="h-3 border border-neutral-400"/><div className="h-1 bg-neutral-300"/></div></div><strong className="text-sm">{mode==="ZARA"?"Editorial / Zara":mode==="RL"?"Ralph Lauren":"Classic / Taylor Stitch"}</strong><p className="text-xs text-neutral-500">{mode==="ZARA"?"Ảnh chính lớn, ảnh chi tiết bên dưới":mode==="RL"?"Ảnh lớn + thumbnail; mobile vuốt ngang":"Lưới ảnh bên trái, thông tin bên phải"}</p></button>)}</div>
      <div className="space-y-4 rounded-xl border border-neutral-200 p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h3 className="text-sm font-semibold">Tỷ lệ ảnh và thông tin sản phẩm</h3><p className="mt-1 text-xs text-neutral-500">Kéo thanh bên dưới để thay đổi độ rộng hai cột. Hình minh họa cập nhật ngay, chưa cần xuất bản.</p></div>
          <div className="flex gap-1">{[58, 64, 68, 72].map(ratio => <button type="button" key={ratio} onClick={()=>patch({heroWidth:ratio})} className={`rounded-lg border px-2.5 py-1.5 text-xs ${options.heroWidth===ratio?"border-black bg-black text-white":"border-neutral-200"}`}>{ratio}%</button>)}</div>
        </div>
        <div className="rounded-lg p-3 md:p-5" style={{background:"#f2ede5"}}>
          <div className="mx-auto grid items-start" style={{width:`${options.maxWidth / 1900 * 100}%`,gridTemplateColumns:`minmax(0, ${options.heroWidth}%) minmax(0, 1fr)`,gap:`${options.gap / options.maxWidth * 100}%`}}>
            <div className="grid min-w-0 gap-1" style={{gridTemplateColumns:`repeat(${options.layout === "CLASSIC" ? options.imageColumns : 1}, minmax(0,1fr))`}}>
              {Array.from({length: options.layout === "CLASSIC" ? options.imageColumns * 2 : 1}, (_,i)=><div key={i} className="rounded-sm" style={{aspectRatio:options.imageRatio==="PORTRAIT"?"4 / 5":"1 / 1",background:["#a48a6d","#80694f","#b09a7e","#937b60"][i%4]}}/>)}
            </div>
            <div className="min-w-0 space-y-2.5 pt-1 text-[#29251f] md:space-y-4">
              <div className="truncate font-semibold" style={{fontSize:"clamp(8px, 1.1vw, 15px)"}}>Tên sản phẩm</div>
              <div className="h-1.5 w-1/3 rounded-sm bg-[#9c9183]"/>
              <div className="flex gap-1"><span className="h-3 w-3 rounded-full bg-[#80694f]"/><span className="h-3 w-3 rounded-full bg-[#29251f]"/></div>
              <div className="grid grid-cols-3 gap-1">{["S","M","L","XL","XXL","3XL"].map(size=><span key={size} className="truncate border border-[#a79d90] py-1 text-center text-[8px] md:text-xs">{size}</span>)}</div>
              <div className="border border-[#29251f] py-2 text-center text-[8px] font-medium md:text-xs">THÊM VÀO GIỎ</div>
              <div className="space-y-1.5"><div className="h-1 bg-[#b6ada0]"/><div className="h-1 w-4/5 bg-[#b6ada0]"/><div className="h-1 w-3/5 bg-[#b6ada0]"/></div>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 text-sm font-semibold"><span>Ảnh: {options.heroWidth}%</span><span>Thông tin: {100-options.heroWidth}%</span></div>
        <input aria-label="Tỷ lệ cột ảnh chính" type="range" min={45} max={72} step={1} value={options.heroWidth} onChange={e=>patch({heroWidth:Number(e.target.value)})} className="h-2 w-full cursor-pointer accent-neutral-900"/>
        <div className="relative flex justify-between text-xs text-neutral-500"><span>45% · Ảnh nhỏ hơn</span><span className="absolute left-1/2 -translate-x-1/2">58%</span><span>72% · Ảnh lớn hơn</span></div>
        <p className="text-xs text-neutral-500">Tỷ lệ danh nghĩa trước khi trừ khoảng cách hai cột. Hình minh họa dùng ảnh vuông khi chọn giữ tỷ lệ gốc; ảnh thật giữ nguyên kích thước tương đối. Trên điện thoại hai phần vẫn xếp dọc.</p>
      </div>
      <div className="grid gap-3 md:grid-cols-3">{labels.map(f=><label key={f.key} className="text-xs font-medium text-neutral-600">{f.label}<input className={inputClass+" mt-1"} type="number" min={f.min} max={f.max} key={`${f.key}-${options[f.key]}`} defaultValue={String(options[f.key])} onBlur={e=>{const n=Number(e.target.value);const v=e.target.value.trim()&&Number.isFinite(n)?Math.max(f.min,Math.min(f.max,Math.round(n))):Number(options[f.key]); e.target.value=String(v);patch({[f.key]:v});}} /></label>)}
      <label className="text-xs font-medium text-neutral-600">Tỷ lệ ảnh chi tiết<select className={inputClass+" mt-1"} value={options.imageRatio} onChange={e=>patch({imageRatio:e.target.value as ProductDetailOptions["imageRatio"]})}><option value="NATURAL">Giữ tỷ lệ gốc</option><option value="PORTRAIT">Dọc 4:5</option><option value="SQUARE">Vuông 1:1</option></select></label>
      <label className="text-xs font-medium text-neutral-600">Font thông tin<select className={inputClass+" mt-1"} value={options.font} onChange={e=>patch({font:e.target.value as ProductDetailOptions["font"]})}><option value="SANS">Sans</option><option value="SERIF">Serif</option></select></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={options.relatedEnabled} onChange={e=>patch({relatedEnabled:e.target.checked})}/> Hiện sản phẩm gợi ý</label></div>
<div className="rounded-xl border p-4 space-y-3"><h3 className="font-semibold">Ralph Lauren / Cài đặt riêng điện thoại</h3><label className="block text-xs">Thư viện ảnh mobile<select className={inputClass+" mt-1"} value={options.mobileGallery||"AUTO"} onChange={e=>patch({mobileGallery:e.target.value as ProductDetailOptions["mobileGallery"]})}><option value="AUTO">Theo mẫu bố cục (RL vuốt ngang)</option><option value="SWIPE">Một ảnh lớn · vuốt ngang</option><option value="LEGACY">Bố cục ảnh cũ</option></select></label><div className="grid gap-3 md:grid-cols-2">{([ ["mobileFullBleed","Ảnh tràn viền mobile"],["galleryCounter","Hiện bộ đếm ảnh"],["galleryZoom","Bấm ảnh phóng to"],["mobileStickyCart","Nút thêm giỏ cố định mobile"],["relatedSwipe","Gợi ý vuốt ngang mobile"],["recentEnabled","Sản phẩm đã xem gần đây"],["mixEnabled","Complete the Look"],["productVideoEnabled","Video giới thiệu sản phẩm"] ] as const).map(([k,label])=><label className="flex gap-2 items-center text-sm" key={k}><input type="checkbox" checked={options[k]??(k==="mixEnabled"||options.layout==="RL")} onChange={e=>patch({[k]:e.target.checked})}/>{label}</label>)}</div><p className="text-xs text-neutral-500">Các mẫu cũ giữ nguyên nếu không bật tùy chọn. Sản phẩm phối cùng lấy từ danh sách slug bên dưới; video dùng URL MP4/WebM.</p></div>
    </fieldset>
    <div className="space-y-3 border-t pt-4"><h3 className="font-semibold">Thông tin riêng từng sản phẩm</h3><p className="text-xs text-neutral-500">Chọn sản phẩm để nhập số đo thật, chất liệu, cách chăm sóc, nguồn gốc hoặc chọn kiểu bố cục riêng.</p>{error?<p className="text-xs text-neutral-500">{error}</p>:null}
    <div className="grid gap-2 md:grid-cols-2"><input className={inputClass} placeholder="Tìm tên / slug sản phẩm" value={query} onChange={e=>setQuery(e.target.value)}/><select className={inputClass} value={slug} onChange={e=>setSlug(e.target.value)}><option value="">Chọn sản phẩm</option>{Array.from(new Map([...rows.filter(r=>r.slug && `${r.titleVi||r.product?.name||""} ${r.slug}`.toLowerCase().includes(query.toLowerCase())).map(r=>[String(r.slug),r.titleVi||r.product?.name||String(r.slug)] as const),...(slug?[[slug,rows.find(r=>r.slug===slug)?.titleVi||slug] as const]:[]),...Object.keys(config.products).map(s=>[s,rows.find(r=>r.slug===s)?.titleVi||s] as const)]).entries()).map(([s,label])=><option key={s} value={s}>{label}</option>)}</select></div>
    <label className="block text-xs text-neutral-600">Hoặc nhập slug chính xác<input className={inputClass+" mt-1"} value={slug} onChange={e=>setSlug(e.target.value.trim())} placeholder="premium-suede-jacket-dark-brown"/></label>
    {slug?<fieldset key={slug} disabled={disabled} className="space-y-3"><label className="block text-xs font-medium">Bố cục riêng<select className={inputClass+" mt-1"} value={item.layout||""} onChange={e=>patchItem({layout:e.target.value?e.target.value as ProductDetailContent["layout"]:undefined})}><option value="">Theo cài đặt chung</option><option value="ZARA">Editorial / Zara</option><option value="CLASSIC">Classic</option><option value="RL">Ralph Lauren</option></select></label>
    <div className="grid gap-3 md:grid-cols-2">{([ ["material","Chất liệu"],["care","Cách chăm sóc"],["origin","Nguồn gốc"],["fit","Phom dáng / ghi chú kích thước"],["mixSlugs","Sản phẩm phối cùng (slug, cách nhau bằng dấu phẩy)"],["videoUrl","URL video giới thiệu MP4 / WebM"]] as const).map(([key,label])=><label key={key} className="block text-xs font-medium">{label}<textarea rows={3} className="mt-1 w-full rounded-xl border p-3 text-sm" value={item[key]||""} onChange={e=>patchItem({[key]:e.target.value})}/></label>)}</div>
    <label className="block text-xs font-medium">Bảng thông số (cm) — mỗi dòng một vị trí, phân cột bằng dấu | hoặc dán từ Excel<textarea rows={5} className="mt-1 w-full rounded-xl border p-3 font-mono text-sm" placeholder={"Vị trí | S | M | L\nNgực | ... | ... | ...\nDài áo | ... | ... | ..."} value={item.measurements||""} onChange={e=>patchItem({measurements:e.target.value})}/></label>
    {item.measurements?.trim()&&!parseMeasurements(item.measurements)?<p className="text-xs text-red-600">Bảng cần hàng tiêu đề và ít nhất một hàng số đo, tất cả hàng cùng số cột.</p>:null}
    <button type="button" className="text-sm text-red-600" onClick={()=>{const next={...config.products};delete next[slug];onChange({...config,products:next});}}>Xóa cấu hình riêng của sản phẩm</button></fieldset>:null}</div>
  </section>;
}
