"use client";

import { apiFetch } from "@/lib/api";
import { useEffect, useRef, useState } from "react";

type Entry = { href?: string; label: string; children?: Entry[] };
const labels = {
  page: "Nền trang", top: "Thanh trên", nav: "Menu bên trái",
  panel: "Khung nội dung", accent: "Nút chính", pos: "Cột thanh toán POS",
};
type Zone = keyof typeof labels;
const zones = Object.keys(labels) as Zone[];
type Palette = Partial<Record<Zone,string>>;
type Config = Record<string,Palette>;
const defaults: Required<Palette> = {page:"#fafafa",top:"#ffffff",nav:"#ffffff",panel:"#ffffff",accent:"#171717",pos:"#ffffff"};
const presets: [string,Required<Palette>][] = [
  ["Nâu đồng",{page:"#f3ede6",top:"#392b22",nav:"#e9dbca",panel:"#fffaf4",accent:"#38261c",pos:"#a67a54"}],
  ["Xuân",{page:"#edf4ee",top:"#fcfdf8",nav:"#dce9de",panel:"#fafffa",accent:"#285444",pos:"#c1d9c4"}],
  ["Hè",{page:"#eaf4fc",top:"#143e55",nav:"#dbeef8",panel:"#fbfdff",accent:"#005e89",pos:"#bfe4ed"}],
  ["Thu",{page:"#f8efe4",top:"#703923",nav:"#f4dfca",panel:"#fffaf5",accent:"#883b20",pos:"#e7b288"}],
  ["Đông",{page:"#e9edf3",top:"#222e44",nav:"#d4dce8",panel:"#f9fafc",accent:"#304367",pos:"#34455e"}],
];
const hex = /^#[a-f\d]{6}$/i;
function read(key:string):Config {
  const raw = JSON.parse(localStorage.getItem(key) || "{}");
  const clean:Config = {};
  for(const path of Object.keys(raw || {})) {
    if(path !== "*" && !path.startsWith("/")) continue;
    const p:Palette = {};
    for(const z of zones) {
      const c = raw[path]?.[z];
      if(typeof c === "string" && hex.test(c)) p[z]=c;
    }
    clean[path]=p;
  }
  return clean;
}
function merge(base:Config, targets:string[], edits:Palette):Config {
  const result = {...base};
  // A global edit supersedes page overrides only for the edited colors.
  if(targets.includes("*")) {
    for(const path of Object.keys(result)) {
      const copy = {...result[path]};
      for(const z of zones) if(edits[z]) delete copy[z];
      result[path]=copy;
    }
  }
  for(const path of targets) result[path]={...result[path],...edits};
  return result;
}
function ink(color:string) {
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255)
    .map(n=>n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4);
  return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>.179?"#000000":"#ffffff";
}
function styles(p:Palette) {
  const page="[data-ops-page]", pos=page+' aside[aria-label="Thanh toán POS"]';
  const nav="[data-ops-nav]", top="[data-ops-top]";
  const paint=(selector:string,c?:string)=>c && hex.test(c)
    ? selector+"{background-color:"+c+"!important;color:"+ink(c)+"!important;}":"";
  const text=(selector:string,c?:string)=>c && hex.test(c)
    ? selector+"{color:"+ink(c)+"!important;}":"";
  const lightBox=':is(.bg-white,.bg-neutral-50,.bg-neutral-100,.bg-gray-50,.bg-slate-50)';
  const title=':is(h1,h2,p,span,label,strong,div)[class*="text-neutral-"]';
  let css=(p.page && hex.test(p.page)?page+"{background-color:"+p.page+"!important;}":"")+paint(top,p.top)+text(top+" :is(h2,p):not(dialog *)",p.top)
    +paint(nav,p.nav)+text(nav+" :is(h1,p)",p.nav)
    +paint(nav+" nav>div",p.nav)+text(nav+" nav>div>div:first-child",p.nav)
    +text(nav+" a.text-neutral-700:not(:hover)",p.nav)
    +paint(page+" :is(div,section,article,main).bg-white:not(aside *,[role=dialog] *, .fixed *)",p.panel)
    +paint(page+" :is(button,a):is(.bg-black,.bg-neutral-950,.bg-neutral-900,.bg-slate-900):not(:disabled):not(.fixed *)",p.accent)
    +paint(nav+" a.bg-neutral-900",p.accent);
  if(p.top) css+=top+" :is(button,select,.bg-white):not(dialog *){color:#171717}";
  if(p.panel) css+=text(page+" :is(div,section,article,main).bg-white:not(aside *,[role=dialog] *, .fixed *) > "+title+":not([class*='bg-'])",p.panel);
  if(p.panel) css+=page+" :is(input,textarea,select).bg-white{color:#171717;}"+page+" .bg-white :is(.bg-neutral-50,.bg-neutral-100,.bg-slate-50){color:#262626;}";
  if(p.pos) {
    css+=paint(pos+","+pos+">div",p.pos)
      +text(pos+" > div > div:not([class*='bg-']) "+title+":not([class*='bg-'])",p.pos)
      +text(pos+" section>div>button",p.pos)
      +text(pos+" > div > div > button[class*='0066cc']",p.pos)
      +text(pos+" > div:last-child > div.text-xs",p.pos)
      +text(pos+" >div:first-child > div > button[title]",p.pos)
      +pos+" section >div>button:hover,"+pos+" >div>div>button[class*='0066cc']:hover{color:#005cb8!important;}"
      +pos+" :is(input:not([type=checkbox]),select,textarea){background:#fff!important;color:#171717!important;}"
      +pos+" :is(input,textarea)::placeholder{color:#737373!important;}"
      +pos+" :is(fieldset,"+lightBox+",.bg-emerald-50,.bg-red-50,[class*='bg-[#f7f7f9]']){color:#171717;}"
      +pos+" :is(fieldset,.bg-white,.bg-neutral-50) :is(span,div,label,strong,p)[class*='text-neutral-']{color:#404040!important;}"
      +pos+" button.bg-neutral-100{color:#171717!important;}"
      +pos+" button.disabled\\:bg-neutral-300:disabled{color:#525252!important;}"
      +pos+" >div:last-child>div>span.text-emerald-700{background:#ecfdf5;color:#065f46;padding:1px 6px;border-radius:6px;}";
  }
  return "@media screen{"+css+"}";
}

export default function AppearanceMenu({path,menu,account,canEdit}:{canEdit:boolean;path:string;menu:Entry[];account:string}) {
  const key="the1970.appearance.v1."+account;
  const pages=new Map<string,string>();
  for(const group of menu) {
    if(group.href) pages.set(group.href,group.label);
    for(const child of group.children||[]) if(child.href) pages.set(child.href,group.label+" · "+child.label);
  }
  if(!pages.has(path)) pages.set(path,"Trang hiện tại");
  const [base,setBase]=useState<Config>({});
  const [open,setOpen]=useState(false);
  const [scope,setScope]=useState<"current"|"some"|"all">("current");
  const [selected,setSelected]=useState<string[]>([]);
  const [edits,setEdits]=useState<Palette>({});
  const [query,setQuery]=useState("");
  const [error,setError]=useState("");
  const dialog=useRef<HTMLDialogElement>(null);
  const [version,setVersion]=useState(-1);
  const [busy,setBusy]=useState(false);
  const endpoint="/orders/admin/appearance";
  useEffect(()=>{
    if(open && version>=0) return;
    let stopped=false, loading=false;
    async function sync(){
      if(loading || document.hidden) return;
      loading=true;
      try {
        const response=await apiFetch(endpoint,{cache:"no-store"});
        if(!response.ok) throw Error();
        const data=await response.json();
        if(stopped) return;
        if(!Number.isInteger(data?.version)) throw Error();
        let config=data.config || {};
        if(canEdit && data.version===0) {
          try {config=read(key);} catch {config={};}
        }
        setBase(config);setVersion(data.version);setError("");
      } catch {if(!stopped)setError("Không tải được màu chung. Đóng bảng và thử lại.");}
      finally {loading=false;}
    }
    void sync();
    const timer=window.setInterval(sync,60000);
    window.addEventListener("focus",sync);
    return ()=>{stopped=true;window.clearInterval(timer);window.removeEventListener("focus",sync);};
  },[key,canEdit,open,version<0]);
  useEffect(()=>{setOpen(false);},[path]);
  useEffect(()=>{
    if(!open) return;
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[open]);
  const targets=scope==="all"?["*"]:scope==="current"?[path]:selected;
  const preview= open ? merge(base,targets,edits):base;
  const current={...preview["*"],...preview[path]};
  const swatches={...defaults,...base["*"],...base[targets[0] || path],...edits};
  const change=(z:Zone,color:string)=>setEdits(prev=>({...prev,[z]:color}));
  const save=async(reset=false)=>{
    if(!canEdit || busy || version<0)return;
    setBusy(true);
    try {
      const latest=base;
      const next=reset?{...latest}:merge(latest,targets,edits);
      if(reset && scope!=="all") for(const target of targets) delete next[target];
      const config=reset && scope==="all"?{}:next;
      const response=await apiFetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({config,version})});
      if(!response.ok) {
        setError(response.status===409?"Màu đã thay đổi ở máy khác. Đóng và mở lại bảng để cập nhật.":"Không lưu được màu. Kiểm tra quyền Admin và kết nối.");
        return;
      }
      setVersion(version+1);setBase(config);setOpen(false);
    } catch {setError("Lỗi kết nối. Đóng và mở lại bảng để kiểm tra màu đã lưu.");}
    finally {setBusy(false);}
  };
  if(!canEdit) return <style>{styles({...base["*"],...base[path]})}</style>;
  return <>
    <style>{styles(current)}</style>
    <button type="button" aria-label="Giao diện" title="Giao diện" onClick={()=>{
      setSelected([path]);setScope("current");setEdits({});setQuery("");setOpen(true);
    }} className="mt-0.5 inline-flex h-10 shrink-0 items-center gap-2 rounded-2xl border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-800 hover:bg-neutral-50">
      <span className="h-4 w-4 rounded-full" style={{background:"conic-gradient(#a67a54,#e5c59f,#87afa1,#556887,#a67a54)"}}/>
      <span className="hidden xl:inline">Giao diện</span>
    </button>
    {open && <dialog ref={dialog} aria-label="Giao diện" onCancel={()=>setOpen(false)}
      onKeyDown={e=>{e.stopPropagation();if(/^F[1-9]$/.test(e.key))e.preventDefault();}}
      className="fixed inset-0 m-auto w-[min(94vw,470px)] rounded-3xl border border-neutral-200 bg-white p-0 text-sm text-neutral-900 shadow-2xl backdrop:bg-black/20"
      style={{...(path==="/pos"?{marginLeft:"min(3vw,24px)"}:{marginRight:"min(3vw,24px)"}),maxHeight:"92dvh"}}>
      <div className="flex flex-col" style={{maxHeight:"91dvh"}}>
        <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-4">
          <h2 className="text-lg font-semibold">Giao diện</h2>
          <button type="button" aria-label="Đóng" className="h-7 w-7 rounded-full bg-neutral-100" onClick={()=>setOpen(false)}>×</button>
        </div>
        <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-neutral-100 p-1 text-xs">
            {(["current","some","all"] as const).map((v,i)=><button type="button" key={v} aria-pressed={scope===v}
              className={"rounded-lg py-2 "+(scope===v?"bg-white font-semibold shadow-sm":"text-neutral-600")}
              onClick={()=>setScope(v)}>{["Trang này","Chọn trang","Toàn bộ"][i]}</button>)}
          </div>
          {scope==="some" && <div className="rounded-xl border border-neutral-200 p-2">
            <input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Tìm trang" aria-label="Tìm trang" className="mb-1 w-full rounded-lg bg-neutral-100 px-3 py-2"/>
            <div className="max-h-40 overflow-auto">
              {Array.from(pages).filter(([url,name])=>(name+" "+url).toLowerCase().includes(query.toLowerCase())).map(([url,name])=>
                <label key={url} className="flex cursor-pointer items-center gap-2 p-1.5 text-xs">
                  <input type="checkbox" checked={selected.includes(url)} onChange={e=>setSelected(e.target.checked?[...selected,url]:selected.filter(x=>x!==url))}/>
                  {name}{url===path?" ✓":""}
                </label>)}
            </div>
            <div className="flex justify-between p-1 text-xs"><span>Đã chọn {selected.length} trang</span><button type="button" onClick={()=>setSelected([])}>Bỏ chọn</button></div>
          </div>}
          <div>
            <div className="mb-2 font-semibold">Bảng màu theo mùa</div>
            <div className="grid grid-cols-5 gap-1">
              {presets.map(([name,colors])=><button type="button" key={name} onClick={()=>setEdits(colors)} className="rounded-xl p-1 text-[11px] hover:bg-neutral-100">
                <span className="mb-1 flex h-9 overflow-hidden rounded-lg border border-black/10">
                  {[colors.top,colors.pos,colors.nav].map((c,i)=><span key={i} className="flex-1" style={{background:c}}/>)}
                </span>{name}
              </button>)}
            </div>
          </div>
          <div className="flex gap-2 rounded-xl border border-neutral-200 p-2" style={{background:swatches.page}}>
            <div className="w-1/5 rounded-lg" style={{background:swatches.nav}}/>
            <div className="flex-1 space-y-2">
              <div className="h-4 rounded-md" style={{background:swatches.top}}/>
              <div className="h-16 rounded-lg p-2 text-xs" style={{background:swatches.panel,color:ink(swatches.panel)}}>Nội dung</div>
            </div>
            <div className="flex w-2/5 flex-col justify-between rounded-lg p-2 text-xs" style={{background:swatches.pos,color:ink(swatches.pos)}}>
              Thanh toán POS<span className="rounded-md py-1 text-center" style={{background:swatches.accent,color:ink(swatches.accent)}}>Thanh toán</span>
            </div>
          </div>
          <div className="divide-y divide-neutral-100">
            {zones.map(z=><div key={z} className="flex items-center gap-2 py-2">
              <label htmlFor={"ops-"+z} className="flex-1 text-[13px]">{labels[z]}{edits[z] && <span className="ml-1 text-blue-600">•</span>}</label>
              {edits[z] && <button type="button" aria-label={"Hoàn tác "+labels[z]} onClick={()=>{const next={...edits};delete next[z];setEdits(next);}} className="text-neutral-500">↶</button>}
              <input key={z+swatches[z]} aria-label={"HEX "+labels[z]} defaultValue={swatches[z].toUpperCase()} maxLength={7}
                onChange={e=>{const value="#"+e.target.value.trim().replace(/^#/,"");if(hex.test(value))change(z,value);}}
                onBlur={e=>{const v="#"+e.target.value.trim().replace(/^#/,"");if(hex.test(v)&&v.toLowerCase()!==swatches[z].toLowerCase())change(z,v);else e.target.value=swatches[z].toUpperCase();}}
                onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur();}} className="w-20 rounded-md bg-neutral-100 p-1.5 text-center font-mono text-xs"/>
              <input id={"ops-"+z} type="color" value={swatches[z]} onChange={e=>change(z,e.target.value)} className="h-8 w-9 cursor-pointer rounded-lg border-0 bg-transparent"/>
            </div>)}
          </div>
          <button type="button" onClick={()=>{setEdits({pos:"#a67a54"});setScope("some");setSelected(["/pos"]);setQuery("");}}
            disabled={!pages.has("/pos")} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#f5ede4] p-2 text-xs font-semibold text-[#604026] disabled:hidden">
            <span className="h-4 w-4 rounded-full bg-[#a67a54]"/> Chỉ đổi cột POS sang nâu đồng
          </button>
          {version===0 && <p className="text-xs font-medium text-blue-700">Chưa có màu chung. Bấm Lưu màu chung để dùng bảng màu hiện tại cho mọi tài khoản.</p>}
          <p className="text-xs leading-5 text-neutral-500">Chỉ lưu các màu có dấu chấm xanh. Chọn Toàn bộ sẽ thay màu đó trên cả các trang đã chỉnh riêng. Màu đã lưu áp dụng cho mọi nhân viên trên các máy.</p>

        </div>
        {error && <p role="alert" className="px-5 py-2 text-xs text-red-700">{error}</p>}
        <div className="flex items-center gap-2 border-t border-neutral-100 p-4 text-xs font-medium">
          <button type="button" disabled={busy || version<0 || !targets.length} onClick={()=>{if(window.confirm(scope==="all"?"Xóa toàn bộ màu đã lưu?":"Bỏ màu riêng của trang đã chọn và dùng màu chung?")) save(true);}} className="mr-auto text-neutral-600">Khôi phục</button>
          <button type="button" onClick={()=>setOpen(false)} className="rounded-xl bg-neutral-100 px-4 py-2.5">Hủy</button>
          <button type="button" disabled={busy || version<0 || !targets.length} onClick={()=>{void save();}} className="rounded-xl bg-neutral-900 px-4 py-2.5 text-white disabled:opacity-40">{busy?"Đang lưu…":version===0?"Lưu màu chung":"Áp dụng"}</button>
        </div>
      </div>
    </dialog>}
  </>;
}
