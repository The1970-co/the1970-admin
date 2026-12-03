"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/admin/auth/AuthProvider";
import { getWebsiteCollectionOrder, saveWebsiteCollectionOrder } from "@/lib/website-products-api";
import { availableStock, collectionOrderMode, effectiveLaunchAt, launchDateInput, parseLaunchDate, sortCollectionProducts, type CollectionOrderMode, type TimelineProduct } from "@/lib/collection-order";
import type { CollectionGroup } from "@/lib/website-collection-tree";

type Product = TimelineProduct & { name: string; imageUrl?: string | null; websiteCategorySlugs?: string[] };
type TimelineData = { groups: CollectionGroup[]; modes: Record<string,CollectionOrderMode>; products: Product[] };
const MODES: Array<{value:CollectionOrderMode;label:string;detail:string}> = [
  {value:"TIMELINE",label:"Ngày ra mắt · mới nhất trước",detail:"Sản phẩm mới đăng tự lên đầu nếu để ngày ra mắt tự động. Sản phẩm cũ nhập ngày cũ sẽ về đúng mốc thời gian."},
  {value:"IN_STOCK_FIRST",label:"Còn hàng trước · theo ngày ra mắt",detail:"Sản phẩm còn hàng ở trên, hết hàng ở dưới; trong mỗi nhóm xếp mới nhất trước."},
  {value:"STOCK_DESC",label:"Tồn kho nhiều trước",detail:"Ưu tiên tổng tồn khả dụng giảm dần. Nếu tồn bằng nhau, sản phẩm ra mắt mới hơn đứng trước."},
  {value:"LEGACY",label:"Thứ tự cũ (sortOrder)",detail:"Giữ mức ưu tiên sortOrder đang có, sau đó theo ngày xuất bản."},
];
const field = "h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm disabled:opacity-50";
const btn = "rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium disabled:opacity-50";
const empty: TimelineData = {groups:[],modes:{},products:[]};
function monthLabel(iso?:string|null) {
  const d = launchDateInput(iso);
  return d ? `Tháng ${d.slice(5,7)}/${d.slice(0,4)}` : "Chưa có ngày ra mắt";
}
export default function WebsiteProductTimeline({onSaved}:{onSaved?:()=>void}) {
  const {can} = useAuth();
  const writable=can("website.publish");
  const [data,setData]=useState<TimelineData>(empty);
  const [slug,setSlug]=useState("all");
  const [mode,setMode]=useState<CollectionOrderMode>("TIMELINE");
  const [edits,setEdits]=useState<Record<string,string>>({});
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [search,setSearch]=useState("");
  const [limit,setLimit]=useState(50);
  const dirty=Object.keys(edits).length>0 || mode!==collectionOrderMode(data.modes[slug]);
  async function load(selected=slug) {
    setLoading(true);setError("");
    try {
      const result=await getWebsiteCollectionOrder() as TimelineData;
      if (!Array.isArray(result?.groups) || !Array.isArray(result?.products) || !result.modes) throw new Error("Dữ liệu timeline không hợp lệ.");
      const valid=selected==="all" || result.groups.some(g=>g.parent?.slug===selected || g.children.some(c=>c.slug===selected));
      const next=valid?selected:"all";
      setData(result);setSlug(next);setMode(collectionOrderMode(result.modes[next]));setEdits({});setReady(true);setLimit(50);
    } catch(e) {setError(e instanceof Error?e.message:"Không tải được timeline.");setReady(false);}
    finally {setLoading(false);}
  }
  useEffect(()=>{void load("all");},[]); // eslint-disable-line react-hooks/exhaustive-deps
  const members=useMemo(()=>{
    if(slug==="all")return data.products;
    const accepted=new Set([slug]);
    for(const group of data.groups)if(group.parent?.slug===slug)group.children.forEach(c=>accepted.add(c.slug));
    return data.products.filter(p=>p.websiteCategorySlugs?.some(s=>accepted.has(s.trim().toLowerCase())));
  },[data,slug]);
  const preview=useMemo(()=>sortCollectionProducts(members.map(p=>{
    if(!Object.prototype.hasOwnProperty.call(edits,p.id))return p;
    try{return {...p,launchAt:parseLaunchDate(edits[p.id])?.toISOString()??null};}catch{return p;}
  }),mode),[members,edits,mode]);
  const visible=useMemo(()=>preview.map((p,index)=>({p,index})).filter(({p})=>!search.trim()||p.name.toLocaleLowerCase("vi-VN").includes(search.trim().toLocaleLowerCase("vi-VN"))),[preview,search]);
  function edit(p:Product,value:string){
    setNotice("");setEdits(old=>{const next={...old};const initial=data.products.find(x=>x.id===p.id);if(value===launchDateInput(initial?.launchAt))delete next[p.id];else next[p.id]=value;return next;});
  }
  function changeCollection(next:string){setSlug(next);setMode(collectionOrderMode(data.modes[next]));setSearch("");setLimit(50);setNotice("");setError("");}
  async function save(){
    if(!ready||!writable||!dirty)return;
    setSaving(true);setError("");setNotice("");
    try{
      const dates=Object.entries(edits).map(([id,value])=>{parseLaunchDate(value);return {id,launchDate:value||null};});
      await saveWebsiteCollectionOrder({slug,mode,dates});
      // Update local snapshot immediately; if reloading fails, the save itself still succeeded.
      setData(old=>({...old,modes:{...old.modes,[slug]:mode},products:old.products.map(p=>Object.prototype.hasOwnProperty.call(edits,p.id)?{...p,launchAt:parseLaunchDate(edits[p.id])?.toISOString()??null}:p)}));
      setEdits({});setNotice("Đã lưu thứ tự hiển thị và ngày ra mắt. Website sẽ áp dụng cho lần tải tiếp theo.");onSaved?.();
    }catch(e){setError(e instanceof Error?e.message:"Không lưu được timeline.");}
    finally{setSaving(false);}
  }
  return <section className="mb-5 overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
    <div className="border-b border-zinc-200 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-lg font-semibold text-zinc-950">Timeline sản phẩm · Thứ tự hiển thị</h2><p className="mt-1 text-xs text-zinc-500">Xem trước danh mục khách đang thấy. Ngày ra mắt là ngày chung của bài đăng; quy tắc sắp xếp lưu riêng cho từng menu.</p></div>
        <button type="button" disabled={loading||saving||dirty} onClick={()=>void load()} className={btn}>Làm mới tồn kho & sản phẩm</button>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <label className="grid gap-1 text-xs font-medium text-zinc-600">Chọn menu (đã xuất bản)
          <select className={field} value={slug} disabled={!ready||loading||saving||dirty} onChange={e=>changeCollection(e.target.value)}>
            <option value="all">Tất cả sản phẩm</option>
            {data.groups.map((g,i)=><optgroup label={g.label} key={`${g.id}-${i}`}>
              {g.parent?<option value={g.parent.slug}>{g.label} — tất cả</option>:null}
              {g.children.map(c=><option key={c.slug} value={c.slug}>↳ {c.label}</option>)}
            </optgroup>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium text-zinc-600">Quy tắc hiển thị
          <select className={field} disabled={!ready||!writable||saving||loading} value={mode} onChange={e=>{setMode(collectionOrderMode(e.target.value));setNotice("");}}>{MODES.map(m=><option key={m.value} value={m.value}>{m.label}</option>)}</select>
        </label>
      </div>
      <p className="mt-2 text-sm text-zinc-600">{MODES.find(m=>m.value===mode)?.detail}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" disabled={!ready||!writable||!dirty||saving||loading} onClick={()=>void save()} className="rounded-lg bg-zinc-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{saving?"Đang lưu...":"Lưu thứ tự & ngày ra mắt"}</button>
        <button type="button" disabled={!dirty||saving} className={btn} onClick={()=>{setEdits({});setMode(collectionOrderMode(data.modes[slug]));setNotice("");setError("");}}>Bỏ thay đổi</button>
        <span className="text-xs text-zinc-500">{dirty?`${Object.keys(edits).length} ngày đã chỉnh · Lưu hoặc bỏ thay đổi trước khi đổi menu.`:`${members.length} bài đăng công khai`}</span>
      </div>
      {!writable?<p className="mt-2 text-xs text-zinc-500">Chế độ xem: cần quyền website.publish để lưu thứ tự công khai.</p>:null}
      {error?<p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>:null}
      {notice?<p role="status" className="mt-3 text-sm text-emerald-700">{notice}</p>:null}
    </div>
    <div className="p-4 sm:p-5">
      {loading?<div className="py-8 text-center text-sm text-zinc-500">Đang tải timeline...</div>:!ready?<div className="py-6 text-center text-sm text-zinc-500">Tải lại dữ liệu để tiếp tục.</div>:<>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><input className={`${field} max-w-sm`} placeholder="Tìm tên / mã sản phẩm trong menu" value={search} onChange={e=>{setSearch(e.target.value);setLimit(50);}}/><span className="text-xs text-zinc-500">{visible.length} sản phẩm · Thứ tự xem trước</span></div>
        <div className="max-h-[70vh] overflow-auto rounded-xl border border-zinc-200">
          {visible.slice(0,limit).map(({p,index},i)=>{
            const month=monthLabel(effectiveLaunchAt(p));
            const prev=i?monthLabel(effectiveLaunchAt(visible[i-1].p)):null;
            const custom=Object.prototype.hasOwnProperty.call(edits,p.id)?edits[p.id]:launchDateInput(p.launchAt);
            const stock=availableStock(p);
            return <div key={p.id}>
              {mode==="TIMELINE"&&month!==prev?<div className="border-y border-zinc-200 bg-zinc-100 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-zinc-600">{month}</div>:null}
              <div className="grid grid-cols-[26px_52px_minmax(0,1fr)] items-center gap-3 border-b border-zinc-100 p-3 sm:grid-cols-[35px_60px_minmax(0,1fr)_95px_200px]">
                <span className="text-xs tabular-nums text-zinc-500">#{index+1}</span>
                {p.imageUrl?<img className="h-16 w-full rounded-md object-cover" src={p.imageUrl} alt="" loading="lazy"/>:<div className="h-16 rounded-md bg-zinc-100"/>}
                <div className="min-w-0"><div className="break-words text-sm font-medium text-zinc-950">{p.name}</div><div className="mt-1 text-xs text-zinc-500">Đăng: {launchDateInput(p.publishedAt)||"—"} · Ra mắt: {launchDateInput(effectiveLaunchAt(p))||"—"}</div></div>
                <div className="col-start-3 text-xs sm:col-auto"><span className={stock>0?"text-emerald-700":"text-zinc-500"}>{stock>0?`Còn ${stock}`:"Hết hàng"}</span></div>
                <div className="col-start-3 grid gap-1 sm:col-auto"><input aria-label={`Ngày ra mắt ${p.name}`} className={field} type="date" min="1900-01-01" value={custom} disabled={!writable||saving} onChange={e=>edit(p,e.target.value)}/><div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500"><span>{custom?"Ngày tùy chỉnh":"Tự theo ngày đăng"}</span>{custom?<button type="button" disabled={!writable||saving} className="underline" onClick={()=>edit(p,"")}>Tự động</button>:null}</div></div>
              </div>
            </div>;
          })}
          {!visible.length?<div className="py-10 text-center text-sm text-zinc-500">Chưa có bài đăng công khai phù hợp.</div>:null}
        </div>
        {visible.length>limit?<button type="button" className={`${btn} mt-3`} onClick={()=>setLimit(n=>n+50)}>Xem thêm {Math.min(50,visible.length-limit)} sản phẩm</button>:null}
        <p className="mt-3 text-xs leading-5 text-zinc-500">Để trống ngày ra mắt sẽ dùng ngày xuất bản thực tế. Ví dụ: chọn 01/06/2025 cho sản phẩm ra mắt tháng 6. Tồn kho lấy theo nguồn tồn khả dụng của website, không cố định theo lúc lưu. Thay đổi ngày ra mắt không làm ẩn hoặc xuất bản sản phẩm.</p>
      </>}
    </div>
  </section>;
}
