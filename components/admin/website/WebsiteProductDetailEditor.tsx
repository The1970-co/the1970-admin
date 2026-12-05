"use client";
import {useEffect,useState} from "react";
import {newSizeGuide,sizeGuideError,sizeValue,displayMeasurement,introductionFromLegacy,DETAIL_SECTIONS,DETAIL_TITLES,detailLines,type ProductDetailInfo,type SizeGuide,type SizeMeasurement,type SizeTemplate} from "@/lib/size-guide";
import {getSizeTemplates,getWebsiteProducts,saveSizeTemplate} from "@/lib/website-products-api";
const labels={introduction:"Giới thiệu sản phẩm",material:"Chất liệu",specifications:"Chi tiết sản phẩm · Thành phần",shipping:"Giao hàng & đổi trả"};
const field="w-full rounded-lg border bg-white px-3 py-2 text-sm";
export default function WebsiteProductDetailEditor({value,onChange,variantSizes,disabled,productSlug,legacyIntroduction}:{legacyIntroduction:string;productSlug: string;value:ProductDetailInfo;onChange:(v:ProductDetailInfo)=>void;variantSizes:string[];disabled:boolean}){
 const [templates,setTemplates]=useState<SizeTemplate[]>([]),[templateName,setTemplateName]=useState(""),[selected,setSelected]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const guide=value.sizeGuide;
 const introduction=value.introduction??introductionFromLegacy(legacyIntroduction);
 const [catalog,setCatalog]=useState<Array<{slug:string; label:string; image:string}>>([]);
 const [catalogStatus,setCatalogStatus]=useState<"idle"|"loading"|"ready"|"error">("idle");
 const [styleQuery,setStyleQuery]=useState("");
 const selectedSlugs=value.styleWithSlugs ?? [];
 async function loadCatalog(){
   setCatalogStatus("loading");
   try {
     const raw=await getWebsiteProducts("");
     const rows=Array.isArray(raw)?raw:Array.isArray(raw?.items)?raw.items:Array.isArray(raw?.data)?raw.data:[];
     const choices=new Map<string,{slug:string;label:string;image:string}>();
     for(const row of rows) {
       if(typeof row.slug==="string" && row.slug && row.status==="PUBLISHED" && row.marketVn!==false && row.product?.status!=="INACTIVE"){
         choices.set(row.slug,{slug:row.slug,label:row.titleVi||row.product?.name||row.slug,image:row.coverImageUrl||row.images?.[0]?.url||row.product?.imageUrl||""});
       }
     }
     setCatalog([...choices.values()]);
     setCatalogStatus("ready");
   } catch { setCatalogStatus("error"); }
 }
 useEffect(()=>{if (value.styleWithSlugs?.length) void loadCatalog();},[]);
 const styleChoices=catalog.filter(({slug,label})=>slug!==productSlug && !selectedSlugs.includes(slug) && `${label} ${slug}`.toLowerCase().includes(styleQuery.trim().toLowerCase())).slice(0,50);
 useEffect(()=>{let active=true;getSizeTemplates().then(rows=>{if(active)setTemplates(rows)}).catch(e=>{if(active)setMessage(e instanceof Error?e.message:"Không tải được mẫu.")});return()=>{active=false}},[]);
 function patchGuide(g:SizeGuide|null){onChange({...value,sizeGuide:g});}
 function patchMeasurement(index:number,patch:Partial<SizeMeasurement>){if(guide)patchGuide({...guide,measurements:guide.measurements.map((m,i)=>i===index?{...m,...patch}:m)});}
 async function save(){if(!guide)return;const error=sizeGuideError(guide);if(error){setMessage(error);return;}if(!templateName.trim()){setMessage("Nhập tên mẫu trước khi lưu.");return;}setBusy(true);setMessage("");try{const row=await saveSizeTemplate(templateName.trim(),guide);setTemplates(old=>[row,...old]);setSelected(row.id);setMessage("Đã lưu bảng mẫu vào hệ thống.");}catch(e){setMessage(e instanceof Error?e.message:"Không lưu được mẫu.")}finally{setBusy(false);}}
 const number=(s:string)=>s.trim()===""?null:Number(s);
 return <section className="space-y-4 rounded-xl border p-4"><h3 className="font-semibold">Nội dung sản phẩm</h3>
 <fieldset disabled={disabled||busy} className="space-y-4">
   {DETAIL_SECTIONS.map(key=><div key={key} className="space-y-2">
     <label className="block text-sm font-medium">{labels[key]}
       <textarea rows={key==="introduction"?5:3} className={field}
         placeholder={key==="material"?"Nhập một ý mỗi dòng":undefined}
         value={key==="introduction"?introduction:value[key]??""}
         onChange={event=>onChange({...value,[key]:event.target.value})}/>
     </label>
     {key==="introduction"&&<div className="flex flex-wrap gap-3">
       <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value.showIntroductionTitle===true} onChange={event=>onChange({...value,showIntroductionTitle:event.target.checked})}/>Hiện tiêu đề giới thiệu</label>

     </div>}
     <div className="grid gap-2 sm:grid-cols-2">
       {(["vi","en"] as const).map(language=><label key={language} className="text-xs font-medium">
         Tiêu đề {language==="vi"?"tiếng Việt":"tiếng Anh"}
         <input className={field} maxLength={120} placeholder={DETAIL_TITLES[key][language]}
           value={value.sectionTitles?.[key]?.[language]??(key==="introduction"&&language==="vi"?value.introductionTitle??"":"")}
           onChange={event=>{
             const next={...value,sectionTitles:{...value.sectionTitles,[key]:{...value.sectionTitles?.[key],[language]:event.target.value}}};
             if(key==="introduction"&&language==="vi")delete next.introductionTitle;
             onChange(next);
           }}/>
       </label>)}
     </div>
     {(key==="material"||key==="specifications")&&detailLines(value[key]??"").length>0&&<ul className="list-disc space-y-1 rounded bg-[#f4efe7] px-8 py-3 text-sm">
       {detailLines(value[key]??"").map((line,index)=><li key={index}>{line}</li>)}
     </ul>}
   </div>)}
 <section className="space-y-2 border-t pt-4">
   <h4 className="font-medium">Gợi ý phối đồ cho RL · {selectedSlugs.length}/9</h4>
   {selectedSlugs.length>0&&<ol className="space-y-1">{selectedSlugs.map(slug=><li key={slug} className="flex items-center justify-between gap-2 text-sm">
     <span className="flex items-center gap-3">
       {catalog.find(item=>item.slug===slug)?.image&&<img className="h-14 w-14 rounded object-cover" src={catalog.find(item=>item.slug===slug)?.image} alt=""/>}
       <span>{catalog.find(item=>item.slug===slug)?.label||slug}{catalogStatus==="ready"&&!catalog.some(item=>item.slug===slug)&&<small className="block text-amber-700">Chưa có trên website VN</small>}</span>
     </span>
     <button type="button" className="underline" onClick={()=>onChange({...value,styleWithSlugs:selectedSlugs.filter(item=>item!==slug)})}>Bỏ chọn</button>
   </li>)}</ol>}
   {catalogStatus==="idle"||catalogStatus==="error"?<button type="button" className="text-sm underline" onClick={()=>void loadCatalog()}>{catalogStatus==="error"?"Không tải được sản phẩm · Thử lại":"Chọn sản phẩm phối cùng"}</button>:null}
   {catalogStatus==="loading"&&<p role="status" className="text-sm">Đang tải sản phẩm…</p>}
   {catalogStatus==="ready"&&selectedSlugs.length<9&&<>
     <input aria-label="Tìm sản phẩm phối cùng" className={field} placeholder="Tìm theo tên hoặc slug" value={styleQuery} onChange={e=>setStyleQuery(e.target.value)}/>
     <div className="grid max-h-72 grid-cols-2 gap-2 overflow-y-auto md:grid-cols-3">
       {styleChoices.map(({slug,label,image})=><button type="button" key={slug} onClick={()=>onChange({...value,styleWithSlugs:[...selectedSlugs,slug]})} className="flex items-center gap-2 rounded border p-2 text-left text-xs">
         {image&&<img src={image} alt="" loading="lazy" className="h-12 w-12 rounded object-cover"/>}
         <span>+ {label}</span>
       </button>)}
       {!styleChoices.length&&<p className="text-xs">Không tìm thấy sản phẩm phù hợp.</p>}
     </div>
   </>}
   {value.styleWithSlugs!==undefined&&<button type="button" className="text-xs underline" onClick={()=>{const next={...value};delete next.styleWithSlugs;onChange(next);}}>Dùng gợi ý từ cấu hình bố cục</button>}
 </section>
 <div className="flex flex-wrap items-end gap-2 border-t pt-4"><label className="min-w-48 flex-1 text-sm">Bảng đã lưu<select className={field} value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Chọn mẫu</option>{templates.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><button type="button" className="rounded-lg border px-3 py-2 text-sm" disabled={!selected} onClick={()=>{const t=templates.find(x=>x.id===selected);if(t)patchGuide(JSON.parse(JSON.stringify(t.guide)) as SizeGuide);}}>Dùng bảng mẫu</button>{!guide?<button type="button" className="rounded-lg bg-black px-3 py-2 text-sm text-white" onClick={()=>patchGuide(newSizeGuide(variantSizes))}>+ Tạo bảng số đo</button>:null}</div>
 {guide?<><div className="grid gap-3 md:grid-cols-2"><label className="text-sm">Các size từ nhỏ đến lớn (phân cách dấu phẩy)<input key={guide.sizes.join(",")} className={field} defaultValue={guide.sizes.join(", ")} onBlur={e=>{const sizes=[...new Set(e.target.value.split(",").map(x=>x.trim()).filter(Boolean))];if(sizes.length)patchGuide({...guide,sizes,baseSize:sizes.includes(guide.baseSize)?guide.baseSize:sizes[Math.floor(sizes.length/2)]});}}/></label><label className="text-sm">Size chuẩn<select className={field} value={guide.baseSize} onChange={e=>{const next=e.target.value;patchGuide({...guide,baseSize:next,measurements:guide.measurements.map(m=>({...m,base:sizeValue(guide,next,m)??m.base}))});}}>{guide.sizes.map(s=><option key={s}>{s}</option>)}</select></label></div>
 <div className="overflow-x-auto"><table className="w-full min-w-[580px] text-left text-sm"><thead><tr><th>Vị trí đo</th><th>Cách đo</th><th>Size {guide.baseSize} (cm)</th><th>Bước nhảy (cm)</th><th/></tr></thead><tbody>{guide.measurements.map((m,i)=><tr key={i}><td><input aria-label="Tên vị trí đo" className={field} value={m.label} onChange={e=>patchMeasurement(i,{label:e.target.value})}/></td><td><select className={field} value={m.kind} onChange={e=>patchMeasurement(i,{kind:e.target.value as SizeMeasurement["kind"]})}><option value="FLAT">Rộng trải phẳng</option><option value="CIRCUMFERENCE">Số đo vòng</option><option value="LENGTH">Chiều dài</option></select></td><td><input aria-label="Số đo chuẩn" className={field} type="number" step="0.1" value={m.base??""} onChange={e=>patchMeasurement(i,{base:number(e.target.value)})}/></td><td><input aria-label="Bước nhảy" className={field} type="number" step="0.1" value={m.step??""} onChange={e=>patchMeasurement(i,{step:number(e.target.value)})}/></td><td><button type="button" className="px-2 text-red-600" onClick={()=>patchGuide({...guide,measurements:guide.measurements.filter((_,j)=>i!==j)})}>×</button></td></tr>)}</tbody></table></div>
 <button type="button" className="text-sm underline" onClick={()=>patchGuide({...guide,measurements:[...guide.measurements,{label:"",kind:"LENGTH",base:null,step:null}]})}>+ Thêm vị trí đo</button><p className="text-xs text-neutral-500">Size trên = số đo chuẩn + bước nhảy × số bậc; size dưới tự trừ. Rộng trải phẳng × 2 là vòng tương ứng của áo, không phải vòng cơ thể.</p>
 <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className="p-2">Size</th>{guide.measurements.map((m,i)=><th key={i} className="p-2">{m.label||"Vị trí"}</th>)}</tr></thead><tbody>{guide.sizes.map(s=><tr key={s} className="border-t"><th className="p-2">{s}</th>{guide.measurements.map((m,i)=><td className="p-2 text-center" key={i}>{displayMeasurement(sizeValue(guide,s,m))}</td>)}</tr>)}</tbody></table></div>
 <label className="block text-sm">Ghi chú cách đo<textarea className={field} value={guide.note} onChange={e=>patchGuide({...guide,note:e.target.value})}/></label><div className="flex flex-wrap gap-2"><input className={field+" flex-1"} placeholder="Tên mẫu, ví dụ Oxford Regular Fit" value={templateName} onChange={e=>setTemplateName(e.target.value)}/><button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={()=>void save()}>Lưu bảng làm mẫu</button><button type="button" className="text-sm text-red-600" onClick={()=>patchGuide(null)}>Bỏ bảng số đo</button></div></>:null}</fieldset>{message?<p role="status" className="text-sm">{message}</p>:null}</section>;
}
