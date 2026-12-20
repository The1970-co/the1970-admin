"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/admin/auth/AuthProvider";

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
  ["Nâu đồng",{page:"#f3ede6",top:"#392b22",nav:"#e9dbca",panel:"#fffaf4",accent:"#654730",pos:"#a67a54"}],
  ["Olive",{page:"#f1f2ed",top:"#30382c",nav:"#dce0d3",panel:"#ffffff",accent:"#47563c",pos:"#c4cbb5"}],
  ["Navy",{page:"#edf0f5",top:"#222e44",nav:"#d4dce8",panel:"#ffffff",accent:"#344b6b",pos:"#cad5e4"}],
  ["Trắng kem",{page:"#f7f4ee",top:"#faf7f1",nav:"#efe9df",panel:"#fffdf9",accent:"#645546",pos:"#e6d9c7"}],
  ["Đen trắng",{...defaults}],
  ["Xuân",{page:"#edf4ee",top:"#fcfdf8",nav:"#dce9de",panel:"#fafffa",accent:"#285444",pos:"#c1d9c4"}],
  ["Hè",{page:"#eaf4fc",top:"#143e55",nav:"#dbeef8",panel:"#fbfdff",accent:"#005e89",pos:"#bfe4ed"}],
  ["Thu",{page:"#f8efe4",top:"#703923",nav:"#f4dfca",panel:"#fffaf5",accent:"#883b20",pos:"#e7b288"}],
  ["Đông",{page:"#e9edf3",top:"#222e44",nav:"#d4dce8",panel:"#f9fafc",accent:"#304367",pos:"#c1cedf"}],
];
const hex = /^#[a-f\d]{6}$/i;
function cleanConfig(raw:unknown):Config {
  if(!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const source = raw as Record<string, unknown>;
  const clean:Config = {};
  for(const path of Object.keys(source)) {
    if(path !== "*" && !path.startsWith("/")) continue;
    const value = source[path];
    if(!value || typeof value !== "object" || Array.isArray(value)) continue;
    const p:Palette = {};
    for(const z of zones) {
      const c = (value as Record<string,unknown>)[z];
      if(typeof c === "string" && hex.test(c)) p[z]=c.toLowerCase();
    }
    if(Object.keys(p).length) clean[path]=p;
  }
  return clean;
}

// Local storage is only an optional import for an administrator, never the
// source of the palette shown to staff. Everyone reads the same server row.
function readLegacy(key:string):Config {
  try { return cleanConfig(JSON.parse(window.localStorage.getItem(key) || "{}")); }
  catch { return {}; }
}

type SharedAppearance = {version:number;config:Config};
const appearanceEndpoint = "/orders/admin/appearance";
const minReadInterval = 15000;
const refreshInterval = 30000;
let sharedAppearance:SharedAppearance|null = null;
let fetchedAt = 0;
let requestInFlight:Promise<SharedAppearance>|null = null;
const subscribers = new Set<(value:SharedAppearance)=>void>();

function decodeAppearance(value:any):SharedAppearance {
  if(!value || !Number.isSafeInteger(value.version) || value.version < 0 ||
      !value.config || typeof value.config !== "object" || Array.isArray(value.config))
    throw new Error("Máy chủ trả về cấu hình giao diện không hợp lệ.");
  return {version:value.version, config:cleanConfig(value.config)};
}
function publishAppearance(value:SharedAppearance):SharedAppearance {
  // A GET initiated before an admin saves must not restore a stale palette.
  if(sharedAppearance && value.version < sharedAppearance.version) return sharedAppearance;
  sharedAppearance = value;
  fetchedAt = Date.now();
  for(const listener of subscribers) listener(value);
  return value;
}
async function responseMessage(response:Response, fallback:string) {
  const data=await response.json().catch(()=>null);
  return Array.isArray(data?.message) ? data.message.join(", ") : data?.message || fallback;
}
function refreshAppearance(force=false):Promise<SharedAppearance> {
  if(requestInFlight) return requestInFlight;
  if(!force && sharedAppearance && Date.now()-fetchedAt<minReadInterval) return Promise.resolve(sharedAppearance);
  requestInFlight=(async()=>{
    const response=await apiFetch(appearanceEndpoint,{method:"GET",headers:{Accept:"application/json"},cache:"no-store"});
    if(!response.ok) throw new Error(await responseMessage(response,"Không tải được màu giao diện chung."));
    return publishAppearance(decodeAppearance(await response.json()));
  })().finally(()=>{requestInFlight=null;});
  return requestInFlight;
}
async function saveSharedAppearance(next:Config, version:number):Promise<SharedAppearance> {
  const response=await apiFetch(appearanceEndpoint,{
    method:"POST", headers:{"Content-Type":"application/json",Accept:"application/json"},
    body:JSON.stringify({config:next,version}), cache:"no-store",
  });
  if(response.status===409){
    await refreshAppearance(true).catch(()=>{});
    throw new Error("Admin khác vừa thay đổi giao diện. Đã tải lại cấu hình chung; kiểm tra rồi lưu lại.");
  }
  if(!response.ok) throw new Error(await responseMessage(response,"Chưa lưu được cấu hình chung trên máy chủ."));
  const body=await response.json().catch(()=>null);
  if(!body || body.version!==version+1) {
    // Do not falsely report a local save. Re-read if a response is incomplete.
    const updated=await refreshAppearance(true);
    if(updated.version===version+1 && sameConfig(updated.config,next)) return updated;
    throw new Error("Chưa xác nhận được cấu hình đã lưu. Kiểm tra lại màu chung rồi thử lại.");
  }
  return publishAppearance({version:body.version,config:cleanConfig(next)});
}
function canEditAppearance(user:any):boolean {
  // Match the existing backend's POST role policy exactly.
  const roles=[user?.role,...(Array.isArray(user?.roles)?user.roles:[])];
  return roles.some(role=>typeof role==="string" && role.toLowerCase()==="admin");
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
type DraftMode = "edit"|"reset"|"import";
function draftConfig(base:Config,targets:string[],edits:Palette,mode:DraftMode,legacy:Config):Config {
  let result=base;
  if(mode==="import") result=cleanConfig(legacy);
  if(mode==="reset") {
    result={...base};
    if(targets.includes("*")) result={};
    else for(const target of targets) delete result[target];
  }
  return cleanConfig(Object.keys(edits).length?merge(result,targets,edits):result);
}
function sameConfig(a:Config,b:Config) {
  const canonical=(config:Config)=>JSON.stringify(Object.keys(config).sort().map(path=>[path,zones.map(zone=>config[path][zone]||null)]));
  return canonical(cleanConfig(a))===canonical(cleanConfig(b));
}
function luminance(color:string) {
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255)
    .map(n=>n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4);
  return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
}
function contrast(a:string,b:string) {
  const x=luminance(a),y=luminance(b);
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
function ink(color:string) {
  return contrast(color,"#000000")>=contrast(color,"#ffffff")?"#000000":"#ffffff";
}
function mix(a:string,b:string,weight:number) {
  return "#"+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-weight)+parseInt(b.slice(i,i+2),16)*weight)
    .toString(16).padStart(2,"0")).join("");
}
function mutedInk(color:string) {
  const fg=ink(color);
  for(let n=.45;n>=0;n-=.05) {
    const muted=mix(fg,color,n);
    if(contrast(muted,color)>=4.5) return muted;
  }
  return fg;
}
function derivedColors(p:Required<Palette>) {
  const accent=p.accent, panel=p.panel;
  return {
    border:mix(panel,ink(panel),.17),
    table:mix(panel,accent,.09),
    active:accent,
  };
}
// Paint only neutral surfaces and neutral text. Keep semantic status colors,
// disabled controls, danger actions, modal/popover surfaces and printing intact.
function styles(p:Palette) {
  const page="[data-ops-page]", pos=page+' aside[aria-label="Thanh toán POS"]';
  const nav="[data-ops-nav]", top="[data-ops-top]";
  const exclude=':not(:is(dialog,dialog *,[role=dialog],[role=dialog] *, .fixed,.fixed *, .absolute,.absolute *,[role=menu],[role=menu] *,[role=listbox],[role=listbox] *))';
  const noModal=':not(:is(dialog,dialog *,[role=dialog],[role=dialog] *))';
  const semantic=':is([class*="bg-red-"],[class*="bg-rose-"],[class*="bg-green-"],[class*="bg-emerald-"],[class*="bg-yellow-"],[class*="bg-amber-"],[class*="bg-orange-"],[class*="bg-blue-"],[class*="bg-sky-"],[class*="bg-indigo-"],[class*="bg-violet-"],[class*="bg-purple-"],[class*="bg-teal-"],[class*="bg-pink-"],[class*="bg-cyan-"],[class*="bg-lime-"])';
  const semanticText=semantic.replaceAll("bg-","text-");
  const neutralDark=":is(.text-black,.text-neutral-950,.text-neutral-900,.text-neutral-800,.text-neutral-700,.text-gray-900,.text-gray-800,.text-gray-700,.text-slate-900,.text-slate-800,.text-slate-700)";
  const neutralMuted=":is(.text-neutral-600,.text-neutral-500,.text-neutral-400,.text-gray-600,.text-gray-500,.text-gray-400,.text-slate-600,.text-slate-500,.text-slate-400)";
  const neutralLight=".bg-neutral-50,.bg-neutral-100,.bg-gray-50,.bg-gray-100,.bg-slate-50,.bg-slate-100";
  const neutralBorders=":is(.border-neutral-100,.border-neutral-200,.border-neutral-300,.border-gray-100,.border-gray-200,.border-gray-300,.border-slate-100,.border-slate-200,.border-slate-300)";
  const paint=(selector:string,c:string)=>selector+"{--ops-theme-ink:"+ink(c)+";--ops-theme-muted:"+mutedInk(c)+";--ops-theme-border:"+mix(c,ink(c),.17)+";background-color:"+c+"!important;}"+":is("+selector+"):not("+semanticText+"){color:var(--ops-theme-ink)!important;}";
  const useText=(selector:string,color:string)=>selector+"{color:"+color+"!important;}";
  const noSemantic=':not(:is('+semantic+','+semantic+' *))';
  const neutralText=(root:string,except=exclude)=> {
    const safe=except+noSemantic+':not(:is(input,textarea,select,button:disabled,button:disabled *))';
    return useText(root+" "+neutralDark+safe,"var(--ops-theme-ink)")
      +useText(root+" "+neutralMuted+safe,"var(--ops-theme-muted)");
  };
  const borders=(root:string,except=exclude)=>root+" "+neutralBorders+except+noSemantic+"{border-color:var(--ops-theme-border)!important;}";
  const accentButtons=':is(button,a):is(.bg-black,.bg-neutral-950,.bg-neutral-900,.bg-slate-900):not(:disabled):not([aria-disabled="true"])';
  const safeLight=(root:string,except=exclude)=> {
    const color="#ffffff";
    const scope=root+" :is("+neutralLight+")"+except+noSemantic;
    // Set contrast context for existing light gray cards without painting them.
    return scope+"{--ops-theme-ink:#171717;--ops-theme-muted:#525252;--ops-theme-border:#d4d4d4;}"
      +root+" :is(input:not([type=checkbox]):not([type=radio]):not([type=color]),textarea,select)"+except+noSemantic+":not(:disabled){background-color:"+color+"!important;color:#171717!important;}"
      +root+" :is(input,textarea)"+except+"::placeholder{color:#737373!important;}";
  };
  let css="";
  if(p.page) css+=paint(page,p.page)+neutralText(page)+borders(page)+safeLight(page);
  if(p.panel) {
    // Neutral, white content blocks (not floating controls or checkout column).
    const panelRoot=page+" :is(div,section,article,main).bg-white:not(aside *, aside)"+exclude+noSemantic;
    css+=paint(panelRoot,p.panel)+neutralText(panelRoot)+borders(panelRoot)+safeLight(panelRoot);
  } else if(p.page) {
    const white=page+" :is(.bg-white)"+exclude+noSemantic;
    css+=white+"{--ops-theme-ink:#171717;--ops-theme-muted:#525252;--ops-theme-border:#d4d4d4;color:#171717;}";
  }
  if(p.page||p.panel||p.accent) {
    const colors={...defaults,...p};
    const table=derivedColors(colors).table;
    const headings=page+" :is(thead,thead tr,thead th,[role=columnheader],div.grid.uppercase.tracking-wide.bg-neutral-50)"+exclude+noSemantic+
      ':not(:is(.bg-black,.bg-neutral-900,.bg-neutral-950,.bg-slate-900,.bg-gray-900))';
    css+=paint(headings,table)
      +headings+"{border-color:"+derivedColors(colors).border+"!important;}";
  }
  if(p.top) {
    css+=paint(top,p.top)+neutralText(top,noModal)+borders(top,noModal);
    const topLight=top+" :is(.bg-white,.bg-neutral-50,.bg-neutral-100)"+noModal+noSemantic;
    css+=topLight+"{--ops-theme-ink:#171717;--ops-theme-muted:#525252;--ops-theme-border:#d4d4d4;color:#171717!important;}";
  }
  if(p.nav) {
    css+=paint(nav,p.nav)+neutralText(nav,noModal)+borders(nav,noModal);
    css+=paint(nav+" nav>div, "+nav+" nav>a.bg-white",p.nav);
    const hover=mix(p.nav,ink(p.nav),.09);
    css+=paint(nav+" nav a:not(.bg-neutral-900,.bg-black,.bg-neutral-950,[aria-current=page]):hover"+noModal,hover);
  }
  if(p.pos) {
    css+=paint(pos+","+pos+">div",p.pos)+neutralText(pos)+borders(pos)+safeLight(pos);
    const posLight=pos+" :is(.bg-white,.bg-neutral-50,.bg-neutral-100,[class*='bg-[#f7f7f9]'],fieldset):not("+pos+">div)"+exclude+noSemantic;
    css+=posLight+"{--ops-theme-ink:#171717;--ops-theme-muted:#525252;--ops-theme-border:#d4d4d4;color:#171717!important;}";
    // POS's footer has a fixed neutral background in some versions; set its
    // actual background and matching text together rather than inherit falsely.
    css+=paint(pos+">div:last-child",p.pos);
    css+=pos+" button.bg-neutral-100:not(:disabled)"+exclude+"{color:#171717!important;}"
      +pos+" button:disabled:is(.bg-neutral-300,.bg-neutral-100,[class*='disabled:bg-neutral-300'])"+exclude+"{color:#525252!important;}";
    // Blue links need readable contrast when custom checkout colors are dark.
    const linkColor=contrast("#005cb8",p.pos)>=4.5?"#005cb8":ink(p.pos);
    css+=useText(pos+" :is(button,a)[class*='0066cc']"+exclude,linkColor);
  }
  if(p.accent) {
    const buttons=page+" "+accentButtons+exclude+noSemantic;
    css+=paint(buttons,p.accent);
    // Active sidebar items retain the shape and use the chosen accent/ink.
    const active=nav+" nav a:is(.bg-neutral-900,.bg-black,.bg-neutral-950,[aria-current=page])"+noModal;
    css+=paint(active,p.accent)+active+"{border-color:"+p.accent+"!important;}";
  }
  return "@media screen{"+css+"}";
}

export default function AppearanceMenu({path,menu,account}:{path:string;menu:Entry[];account?:string;canEdit?:boolean;isAdmin?:boolean}) {
  const {user}=useAuth();
  const editor=canEditAppearance(user);
  const key="the1970.appearance.v1."+(account || String((user as any)?.id || ""));
  const pages=new Map<string,string>();
  for(const group of menu) {
    if(group.href) pages.set(group.href,group.label);
    for(const child of group.children||[]) if(child.href) pages.set(child.href,group.label+" · "+child.label);
  }
  if(!pages.has(path)) pages.set(path,"Trang hiện tại");
  const [server,setServer]=useState<SharedAppearance|null>(()=>sharedAppearance);
  const base=server?.config || {};
  const [legacy,setLegacy]=useState<Config>({});
  const [saving,setSaving]=useState(false);
  const [open,setOpen]=useState(false);
  const [scope,setScope]=useState<"current"|"some"|"all">("current");
  const [selected,setSelected]=useState<string[]>([]);
  const [edits,setEdits]=useState<Palette>({});
  const [mode,setMode]=useState<DraftMode>("edit");
  const [notice,setNotice]=useState("");
  const saveLock=useRef(false);
  const [query,setQuery]=useState("");
  const [error,setError]=useState("");
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    if(!user) return;
    let active=true;
    const onUpdate=(value:SharedAppearance)=>{if(active){setServer(value);}};
    subscribers.add(onUpdate);
    if(sharedAppearance) onUpdate(sharedAppearance);
    const sync=(force=false)=>{void refreshAppearance(force).then(onUpdate).catch(err=>{
      if(active) setError(err instanceof Error?err.message:"Không tải được giao diện chung.");
    });};
    sync();
    const onFocus=()=>sync(true);
    const onVisible=()=>{if(document.visibilityState==="visible") sync(true);};
    const timer=window.setInterval(()=>{if(document.visibilityState==="visible") sync();},refreshInterval);
    window.addEventListener("focus",onFocus);
    document.addEventListener("visibilitychange",onVisible);
    return ()=>{
      active=false;subscribers.delete(onUpdate);window.clearInterval(timer);
      window.removeEventListener("focus",onFocus);
      document.removeEventListener("visibilitychange",onVisible);
    };
  },[Boolean(user),key]);
  useEffect(()=>{setLegacy(editor?readLegacy(key):{});if(!editor)setOpen(false);},[editor,key]);
  useEffect(()=>{setOpen(false);},[path]);
  useEffect(()=>{if(!notice)return;const timer=window.setTimeout(()=>setNotice(""),3000);return ()=>window.clearTimeout(timer);},[notice]);
  useEffect(()=>{
    if(!open || !editor) return;
    const el=dialog.current;
    if(!el) return;
    if(!el.open) el.showModal();
    return ()=>{if(el.open)el.close();};
  },[open,editor]);
  const targets=scope==="all"?["*"]:scope==="current"?[path]:selected;
  const proposed=open?draftConfig(base,targets,edits,mode,legacy):base;
  const dirty=!sameConfig(proposed,base);
  const preview=editor && open?proposed:base;
  const current={...preview["*"],...preview[path]};
  const previewPath=targets[0]||path;
  const swatches:Required<Palette>={...defaults,...proposed["*"],...proposed[previewPath]};
  const derived=derivedColors(swatches);
  const change=(z:Zone,color:string)=>setEdits(prev=>({...prev,[z]:color.toLowerCase()}));
  const changeScope=(value:"current"|"some"|"all")=>{
    if(mode==="import"){setMode("edit");setEdits({});}
    setScope(value);
  };
  const close=()=>{
    if(saveLock.current) return;
    setOpen(false);setEdits({});setMode("edit");setError("");
  };
  const stageReset=()=>{setMode("reset");setEdits({});setError("");};
  const stageImport=()=>{
    setScope("all");setMode("import");setEdits({});setError("");
  };
  const save=async()=>{
    if(!editor||!dirty||!targets.length||saveLock.current) return;
    if(mode==="import"&&!window.confirm("Lưu bảng màu cũ trên máy này và thay cấu hình giao diện chung?")) return;
    saveLock.current=true;setSaving(true);setError("");
    try {
      const latest=await refreshAppearance(true);
      // Merge only the selected scope/colors onto the newest server version.
      const config=draftConfig(latest.config,targets,edits,mode,legacy);
      if(!sameConfig(config,latest.config)) await saveSharedAppearance(config,latest.version);
      setOpen(false);setEdits({});setMode("edit");
      setNotice("Đã lưu giao diện chung");
    } catch(err) {setError(err instanceof Error?err.message:"Chưa lưu được giao diện chung.");}
    finally {saveLock.current=false;setSaving(false);}
  };
  // Always mount this component in AdminShell. The editing controls are Admin
  // only, but the style is applied to every authenticated user's pages.
  if(!editor) return <style>{styles(user?current:{})}</style>;
  return <>
    <style>{styles(current)}</style>
    <button type="button" aria-label="Giao diện" title={notice||"Giao diện chung toàn hệ thống"} onClick={()=>{
      setSelected([path]);setScope("current");setEdits({});setMode("edit");setQuery("");setNotice("");setError("");setOpen(true);
      void refreshAppearance(true).catch(err=>setError(err instanceof Error?err.message:"Không tải được giao diện chung."));
    }} className="mt-0.5 inline-flex h-10 shrink-0 items-center gap-2 rounded-2xl border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-800 hover:bg-neutral-50">
      <span className="h-4 w-4 rounded-full" style={{background:"conic-gradient(#a67a54,#e5c59f,#87afa1,#556887,#a67a54)"}}/>
      <span className="hidden xl:inline">{notice?"Đã lưu":"Giao diện"}</span>
    </button>
    {open && <dialog ref={dialog} aria-label="Giao diện" onCancel={e=>{e.preventDefault();close();}}
      onKeyDown={e=>{e.stopPropagation();if(/^F[1-9]$/.test(e.key))e.preventDefault();}}
      className="fixed inset-0 m-auto w-[min(94vw,520px)] overflow-hidden rounded-2xl border border-neutral-200 bg-white p-0 text-sm text-neutral-900 shadow-2xl backdrop:bg-black/20"
      style={{...(path==="/pos"?{marginLeft:"min(3vw,24px)"}:{marginRight:"min(3vw,24px)"}),maxHeight:"94dvh"}}>
      <div className="flex min-h-0 flex-col" style={{maxHeight:"93dvh"}}>
        <div className="flex shrink-0 items-center justify-between border-b border-neutral-200 px-4 py-3">
          <h2 className="text-base font-semibold">Giao diện hệ thống</h2>
          <button type="button" aria-label="Đóng" disabled={saving} className="h-7 w-7 rounded-full bg-neutral-100" onClick={close}>×</button>
        </div>
        <fieldset disabled={saving} className="min-h-0 min-w-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3 disabled:opacity-75">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-neutral-100 p-1 text-xs">
            {(["current","some","all"] as const).map((v,i)=><button type="button" key={v} aria-pressed={scope===v}
              className={"rounded-lg py-2 "+(scope===v?"bg-white font-semibold shadow-sm":"text-neutral-600")}
              onClick={()=>changeScope(v)}>{["Trang này","Chọn trang","Toàn bộ"][i]}</button>)}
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
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold">Bảng màu</span>
              <span className="text-[11px] text-neutral-500">Chọn để xem trước</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
              {presets.map(([name,colors])=>{
                const active=zones.every(z=>swatches[z]===colors[z]);
                return <button type="button" key={name} aria-pressed={active}
                  onClick={()=>{setMode("edit");setEdits({...colors});}}
                  className={"rounded-lg border p-1.5 text-left text-[11px] leading-4 transition "+(active?"border-neutral-500 bg-neutral-50 ring-1 ring-neutral-500":"border-neutral-200 hover:bg-neutral-50")}>
                  <span className="mb-1 flex h-6 overflow-hidden rounded-md border border-black/10">
                    {[colors.top,colors.accent,colors.nav,colors.panel].map((c,i)=><span key={i} className="flex-1" style={{background:c}}/>)}
                  </span><span>{name}{active?" ✓":""}</span>
                </button>;
              })}
            </div>
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold">Xem trước</span>
              <span className="max-w-[65%] truncate text-neutral-500">{scope==="all"?"Toàn hệ thống":pages.get(previewPath)||previewPath}</span>
            </div>
            <div className="overflow-hidden rounded-xl border" style={{borderColor:derived.border,background:swatches.page}}>
              <div className="flex h-8 items-center gap-2 px-3 text-[10px] font-semibold" style={{background:swatches.top,color:ink(swatches.top)}}>
                <span>THE 1970</span><span className="opacity-80">Operations</span>
              </div>
              <div className="flex min-h-[99px]">
                <div className="w-[26%] space-y-1.5 border-r p-2" style={{background:swatches.nav,borderColor:mix(swatches.nav,ink(swatches.nav),.17),color:ink(swatches.nav)}}>
                  <div className="px-1 text-[10px]">Tổng quan</div>
                  <div className="rounded-md px-1.5 py-1 text-[10px]" style={{background:derived.active,color:ink(derived.active)}}>Đơn hàng</div>
                  <div className="px-1 text-[10px]">Kho hàng</div>
                </div>
                <div className="min-w-0 flex-1 p-2">
                  <div className="overflow-hidden rounded-md border text-[10px]" style={{background:swatches.panel,borderColor:derived.border,color:ink(swatches.panel)}}>
                    <div className="flex justify-between gap-1 px-2 py-1" style={{background:derived.table,color:ink(derived.table)}}><span>Sản phẩm</span><span>SL</span></div>
                    <div className="flex justify-between px-2 py-1" style={{borderBottom:"1px solid "+derived.border}}><span>Áo khoác</span><span>1</span></div>
                    <div className="flex justify-between px-2 py-1"><span>Áo sơ mi</span><span>2</span></div>
                  </div>
                </div>
                <div className="flex w-[31%] min-w-0 flex-col gap-1.5 border-l p-2 text-[10px]" style={{background:swatches.pos,color:ink(swatches.pos),borderColor:mix(swatches.pos,ink(swatches.pos),.17)}}>
                  <span>Thanh toán POS</span><span className="font-semibold">500.000đ</span>
                  <span className="mt-auto rounded-md px-1 py-1 text-center" style={{background:swatches.accent,color:ink(swatches.accent)}}>Lưu đơn</span>
                </div>
              </div>
            </div>
          </div>
          <div className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 px-3">
            {zones.map(z=><div key={z} className="flex items-center gap-2 py-1.5">
              <label htmlFor={"ops-"+z} className="flex-1 text-[13px]">{labels[z]}{edits[z] && <span className="ml-1 text-blue-600">•</span>}</label>
              {edits[z] && <button type="button" aria-label={"Hoàn tác "+labels[z]} onClick={()=>{const next={...edits};delete next[z];setEdits(next);}} className="text-neutral-500">↶</button>}
              <input key={z+swatches[z]} aria-label={"HEX "+labels[z]} defaultValue={swatches[z].toUpperCase()} maxLength={7}
                onChange={e=>{const value="#"+e.target.value.trim().replace(/^#/,"");if(hex.test(value))change(z,value);}}
                onBlur={e=>{const v="#"+e.target.value.trim().replace(/^#/,"");if(hex.test(v)&&v.toLowerCase()!==swatches[z].toLowerCase())change(z,v);else e.target.value=swatches[z].toUpperCase();}}
                onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur();}} className="w-20 rounded-md bg-neutral-100 p-1.5 text-center font-mono text-xs"/>
              <input id={"ops-"+z} type="color" value={swatches[z]} onChange={e=>change(z,e.target.value)} className="h-8 w-9 cursor-pointer rounded-lg border-0 bg-transparent"/>
            </div>)}
          </div>
          <button type="button" onClick={()=>{setMode("edit");setEdits({pos:"#a67a54"});setScope("some");setSelected(["/pos"]);setQuery("");}}
            disabled={!pages.has("/pos")} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#f5ede4] p-2 text-xs font-semibold text-[#604026] disabled:hidden">
            <span className="h-4 w-4 rounded-full bg-[#a67a54]"/> Chỉ đổi cột POS sang nâu đồng
          </button>
          <p className="text-[11px] leading-4 text-neutral-500">Màu viền, tiêu đề bảng và mục menu đang chọn tự phối theo bảng màu. Màu trạng thái nghiệp vụ được giữ riêng.</p>
          {Object.keys(legacy).length>0 && !sameConfig(legacy,base) && (
            <button type="button" onClick={stageImport} className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-xs font-medium">
              Xem trước màu cũ trên máy này
            </button>
          )}
        </fieldset>
        <div className="shrink-0 border-t border-neutral-200 bg-white px-4 pb-3 pt-2">
          {error && <p role="alert" className="mb-2 text-xs leading-4 text-red-700">{error}</p>}
          <p aria-live="polite" className="mb-2 text-[11px] leading-4 text-neutral-600">
            {mode==="import"?"Đang xem trước màu cũ. Chỉ thay cấu hình chung khi lưu.":mode==="reset"?"Đang xem trước màu đã khôi phục. Chưa lưu vào máy chủ.":dirty?"Chưa lưu · Chỉ máy này đang xem trước.":"Màu được đồng bộ với mọi máy khi lưu."}
          </p>
          <div className="flex items-center gap-2 text-xs font-medium">
            <button type="button" disabled={saving||!targets.length} onClick={stageReset} className="mr-auto text-neutral-600 disabled:opacity-40">Khôi phục</button>
            <button type="button" disabled={saving} onClick={close} className="rounded-lg bg-neutral-100 px-3 py-2.5">Hủy</button>
            <button type="button" disabled={saving||!targets.length||!dirty||!server} onClick={()=>void save()} className="rounded-lg bg-neutral-900 px-4 py-2.5 text-white disabled:opacity-40">{saving?"Đang lưu...":"Lưu giao diện"}</button>
          </div>
        </div>
      </div>
    </dialog>}
  </>;
}
