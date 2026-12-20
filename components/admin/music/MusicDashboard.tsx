"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/admin/auth/AuthProvider";
import { command, durationText, getPair, isAdmin, Library, musicApi, PAIR_EVENT, Playlist, Rule, savePair, statusColor, statusLabel, Store, storePath, Track } from "@/lib/music/api";
import { acceptedMusic, CollectionRow, uploadTrack } from "@/lib/music/upload";

const tabs=["Tổng quan","Thư viện","Playlist","Lịch phát","Thiết bị","Cài đặt"] as const;
const btn="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium hover:bg-neutral-50 disabled:opacity-40";
const primary="rounded-lg bg-neutral-900 px-3 py-2 text-xs font-semibold text-white hover:bg-neutral-700 disabled:opacity-40";
const field="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-800 outline-none focus:border-neutral-500";
const panel="rounded-xl border border-neutral-200 bg-white p-4";
const days=["CN","T2","T3","T4","T5","T6","T7"];
const err=(e:unknown)=>e instanceof Error?e.message:"Có lỗi xảy ra.";
function TrackIcon(){return <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#ede9e0] text-lg text-[#695e4b]">♫</span>;}
function BranchStatus({store}:{store:Store}){return <span className={"inline-flex items-center gap-1.5 text-xs font-medium "+statusColor(store.status)}><span className={"h-2 w-2 rounded-full bg-current "+(store.status==="PLAYING"?"animate-pulse":"")}/>{statusLabel(store.status)}</span>;}
function PlayProgress({store}:{store:Store}){const p=store.track?.duration?Math.min(100,100*store.position/store.track.duration):0;return <div className="mt-2 h-1 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-emerald-600 transition-all" style={{width:p+"%"}}/></div>;}
function StoreCard({s,playlists,run}:{s:Store;playlists:Playlist[];run:(f:()=>Promise<any>)=>void}){
  const [volume,setVolume]=useState(s.volume);
  useEffect(()=>setVolume(s.volume),[s.volume]);
  return <div className={panel+" space-y-3"}>
    <div className="flex items-start justify-between gap-2"><div><h3 className="text-sm font-semibold">{s.branchName}</h3><p className="mt-1 text-[11px] text-neutral-500">{s.deviceName||"Chưa gán máy phát"}</p></div><BranchStatus store={s}/></div>
    <div className="rounded-lg bg-neutral-50 p-3"><div className="flex items-center gap-2.5"><TrackIcon/><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{s.track?.title||s.playlistName||"Chưa có nhạc"}</p><p className="truncate text-xs text-neutral-500">{s.track?.artist||"—"} · {s.playlistName||"Chưa chọn playlist"}</p></div><span className="rounded-md border px-1.5 py-1 text-[10px]">{s.mode==="AUTO"?"Auto":"Manual"}</span></div><PlayProgress store={s}/><div className="mt-1 flex justify-between text-[10px] tabular-nums text-neutral-500"><span>{durationText(s.position)}</span><span>{durationText(s.track?.duration||0)}</span></div></div>
    <div className="flex items-center justify-center gap-2">
      <button className={btn} disabled={!s.enabled} onClick={()=>run(()=>command(s.branchId,"PREVIOUS"))} aria-label="Bài trước">│◀</button>
      <button className={primary} disabled={!s.enabled} onClick={()=>run(()=>command(s.branchId,s.desiredPlaying?"PAUSE":"PLAY"))}>{s.desiredPlaying?"Ⅱ Tạm dừng":"▶ Phát"}</button>
      <button className={btn} disabled={!s.enabled} onClick={()=>run(()=>command(s.branchId,"NEXT"))} aria-label="Bài tiếp">▶│</button>
      <button className={btn} disabled={!s.enabled} onClick={()=>run(()=>command(s.branchId,"AUTO"))}>Auto</button>
    </div>
    <div className="flex items-center gap-2 text-xs"><span>Âm lượng</span><input aria-label="Âm lượng" className="min-w-0 flex-1 accent-neutral-800" type="range" min="0" max="100" value={volume} onChange={e=>setVolume(Number(e.target.value))}/><span className="w-8 text-right tabular-nums">{volume}%</span><button className={btn} disabled={volume===s.volume} onClick={()=>run(()=>command(s.branchId,"VOLUME",{volume}))}>Lưu</button></div>
    <select aria-label="Đổi playlist" className={field+" w-full text-xs"} value="" disabled={!s.enabled} onChange={e=>{if(e.target.value)run(()=>command(s.branchId,"PLAYLIST",{playlistId:e.target.value}));}}><option value="">Đổi playlist…</option>{playlists.map(p=><option key={p.id} value={p.id}>{p.name} ({p.items.length})</option>)}</select>
    {s.lastError&&<p title={s.lastError} className="truncate text-[11px] text-amber-700">{s.lastError}</p>}
  </div>;
}
function ScheduleEditor({store,playlists,run}:{store:Store;playlists:Playlist[];run:(f:()=>Promise<any>)=>void}){
  const [rules,setRules]=useState<Rule[]>(store.schedule);
  useEffect(()=>setRules(store.schedule),[store.branchId]); // don't overwrite unsaved drafts during heartbeat refresh
  const update=(i:number,patch:Partial<Rule>)=>setRules(old=>old.map((r,k)=>k===i?{...r,...patch}:r));
  const add=()=>setRules(old=>[...old,{days:[0,1,2,3,4,5,6],start:"08:30",end:"12:00",playlistId:playlists[0]?.id||""}]);
  const presets=()=>{
    const get=(name:string)=>playlists.find(p=>p.name===name)?.id||playlists[0]?.id||"";
    setRules([{days:[0,1,2,3,4,5,6],start:"08:30",end:"12:00",playlistId:get("Heritage Classics")},{days:[0,1,2,3,4,5,6],start:"12:00",end:"18:00",playlistId:get("Fashion House")},{days:[0,1,2,3,4,5,6],start:"18:00",end:"22:00",playlistId:get("Evening Luxury")}]);
  };
  return <div className={panel+" space-y-3"}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">{store.branchName}</h3><div className="flex gap-2"><button className={btn} onClick={presets} disabled={!playlists.length}>Lịch mẫu</button><button className={btn} onClick={add} disabled={!playlists.length}>+ Khung giờ</button></div></div>
    {rules.length===0&&<p className="text-xs text-neutral-500">Chưa có lịch. Thêm khung giờ rồi lưu.</p>}
    {rules.map((r,i)=><div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-100 p-2">
      <input aria-label="Bắt đầu" type="time" value={r.start} onChange={e=>update(i,{start:e.target.value})} className={field}/><span className="text-xs text-neutral-400">–</span><input aria-label="Kết thúc" type="time" value={r.end} onChange={e=>update(i,{end:e.target.value})} className={field}/>
      <select aria-label="Playlist lịch" className={field+" min-w-32 flex-1"} value={r.playlistId} onChange={e=>update(i,{playlistId:e.target.value})}><option value="">Chọn playlist</option>{playlists.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
      <div className="flex gap-1">{days.map((d,j)=><button key={d} className={"rounded-md border px-1.5 py-1 text-[11px] "+(r.days.includes(j)?"border-neutral-900 bg-neutral-900 text-white":"border-neutral-200 text-neutral-500")} onClick={()=>update(i,{days:r.days.includes(j)?r.days.filter(n=>n!==j):[...r.days,j]})}>{d}</button>)}</div>
      <button className={btn+" text-red-600"} onClick={()=>setRules(old=>old.filter((_,k)=>k!==i))}>Xóa</button>
    </div>)}
    <div className="flex flex-wrap gap-2"><button className={primary} onClick={()=>run(()=>musicApi(storePath(store.branchId),"PATCH",{schedule:rules,mode:"AUTO"}))}>Lưu và bật Auto</button><button className={btn} onClick={()=>run(()=>musicApi(storePath(store.branchId),"PATCH",{schedule:rules}))}>Chỉ lưu lịch</button></div>
  </div>;
}

export default function MusicDashboard(){
  const auth=useAuth();
  const [tab,setTab]=useState<(typeof tabs)[number]>("Tổng quan");
  const [stores,setStores]=useState<Store[]>([]),[playlists,setPlaylists]=useState<Playlist[]>([]);
  const [library,setLibrary]=useState<Library|null>(null),[source,setSource]=useState(""),[query,setQuery]=useState(""),[offset,setOffset]=useState(0);
  const [selected,setSelected]=useState<string[]>([]),[targetPlaylist,setTargetPlaylist]=useState("");
  const [error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[progress,setProgress]=useState("");
  const [editing,setEditing]=useState<Playlist|null>(null),[drag,setDrag]=useState(-1),[preview,setPreview]=useState<Track|null>(null),[previewUrl,setPreviewUrl]=useState("");
  const [scheduleBranch,setScheduleBranch]=useState("");
  const [previewLoading,setPreviewLoading]=useState(false),[previewPlaying,setPreviewPlaying]=useState(false),[previewIssue,setPreviewIssue]=useState("");
  const previewAudio=useRef<HTMLAudioElement>(null),previewRequest=useRef(0);
  const closePreview=useCallback(()=>{
    previewRequest.current++;
    previewAudio.current?.pause();
    setPreview(null);setPreviewUrl("");setPreviewLoading(false);setPreviewPlaying(false);setPreviewIssue("");
  },[]);
  const reportPlayFailure=useCallback((e:unknown)=>{
    if(e instanceof DOMException&&e.name==="AbortError")return;
    if(e instanceof DOMException&&e.name==="NotAllowedError"){
      setPreviewIssue("Trình duyệt chặn tự phát. Bấm Play trên thanh nghe thử.");
    }else{
      setPreviewIssue("Không phát được bài này. Thử mở lại bài để lấy link mới hoặc kiểm tra định dạng/mạng.");
    }
  },[]);
  useEffect(()=>{
    const a=previewAudio.current;
    if(!previewUrl||!a)return;
    let active=true;
    if(getPair()){closePreview();return;}
    void a.play().catch(e=>{if(active)reportPlayFailure(e);});
    return()=>{active=false;a.pause();};
  },[previewUrl,closePreview,reportPlayFailure]);
  useEffect(()=>{
    const checkPair=()=>{if(getPair())closePreview();};
    window.addEventListener(PAIR_EVENT,checkPair);
    window.addEventListener("storage",checkPair);
    return()=>{previewRequest.current++;window.removeEventListener(PAIR_EVENT,checkPair);window.removeEventListener("storage",checkPair);};
  },[closePreview]);
  const input=useRef<HTMLInputElement>(null),folder=useRef<HTMLInputElement>(null),collection=useRef<HTMLInputElement>(null);
  const can=isAdmin(auth.user);
  useEffect(()=>{if(!can)closePreview();},[can,closePreview]);
  const refreshStores=useCallback(async()=>{setStores(await musicApi<Store[]>("/status?all=1"));},[]);
  const refreshPlaylists=useCallback(async()=>setPlaylists(await musicApi<Playlist[]>("/playlists")),[]);
  const refreshLibrary=useCallback(async()=>setLibrary(await musicApi<Library>("/library?offset="+offset+"&limit=100&source="+encodeURIComponent(source)+"&q="+encodeURIComponent(query))),[source,query,offset]);
  useEffect(()=>{
    if(!can)return;let alive=true;let running=false;
    const load=async()=>{if(running||document.hidden)return;running=true;try{await refreshStores();}catch(e){if(alive)setError(err(e));}finally{running=false;}};
    void load();const timer=window.setInterval(load,12000);void refreshPlaylists().catch(e=>setError(err(e)));
    return()=>{alive=false;clearInterval(timer);};
  },[can,refreshStores,refreshPlaylists]);
  useEffect(()=>{if(!can)return;const t=setTimeout(()=>void refreshLibrary().catch(e=>setError(err(e))),250);return()=>clearTimeout(t);},[can,refreshLibrary]);
  const run=async(f:()=>Promise<any>)=>{
    if(busy)return;setBusy(true);setError("");setNotice("");
    try{await f();await Promise.all([refreshStores(),refreshPlaylists(),refreshLibrary()]);setNotice("Đã gửi / lưu thành công.");}
    catch(e){setError(err(e));}finally{setBusy(false);}
  };
  const updatePlaylist=async(p:Playlist,ids:string[])=>musicApi("/playlists/"+encodeURIComponent(p.id),"PATCH",{name:p.name,description:p.description,shuffle:p.shuffle,trackIds:ids});
  const addToPlaylist=()=>run(async()=>{const p=playlists.find(x=>x.id===targetPlaylist);if(!p||!selected.length)return;await updatePlaylist(p,[...new Set([...p.items.map(i=>i.trackId),...selected])]);setSelected([]);});
  async function uploadFiles(files:File[],isCollection=false){
    if(busy||!files.length)return;
    setBusy(true);setError("");setNotice("");
    const failures:string[]=[];let count=0,duplicates=0;
    try{
      let rows:CollectionRow[]=[];
      if(isCollection){
        const manifest=files.find(f=>f.name==="manifest.json");if(!manifest)throw new Error("Chọn cả thư mục 1970 Collection có manifest.json và tracks/.");
        const raw=JSON.parse(await manifest.text());
        if(raw?.version!==1||!Array.isArray(raw?.tracks)||raw.tracks.length>2000)throw new Error("Manifest không hợp lệ.");
        rows=raw.tracks;
        if(rows.some(r=>r.license!=="CC0-1.0"||!r.sourceUrl?.startsWith("https://wsos.app/music/")))throw new Error("Manifest nguồn CC0 không hợp lệ.");
        files=rows.map(r=>files.find(f=>f.webkitRelativePath?.endsWith("/"+r.file)||f.name===r.file.split("/").pop())).filter((f):f is File=>!!f);
        if(files.length!==rows.length)throw new Error("Thiếu file nhạc trong thư mục Collection.");
      }else files=files.filter(f=>acceptedMusic.split(",").some(ext=>f.name.toLowerCase().endsWith(ext)));
      const sets=new Map<string,string[]>();
      for(let i=0;i<files.length;i++){
        const f=files[i],row=isCollection?rows[i]:undefined;
        setProgress(`${i+1}/${files.length} · ${f.name} · Đang kiểm tra…`);
        try{const r=await uploadTrack(f,"",p=>setProgress(`${i+1}/${files.length} · ${f.name} · ${p}%`),row);count++;if(r.duplicate)duplicates++;
          if(row)sets.set(row.playlist,[...(sets.get(row.playlist)||[]),r.id]);
        }catch(e){failures.push(f.name+": "+err(e));}
      }
      if(isCollection){
        const existing=await musicApi<Playlist[]>("/playlists");
        for(const [name,ids] of sets){
          const p=existing.find(p=>p.name===name);
          if(p)await updatePlaylist(p,[...new Set([...p.items.map(i=>i.trackId),...ids])]);
          else await musicApi("/playlists","POST",{name,description:"1970 Collection · WSOS CC0",shuffle:true,trackIds:ids});
        }
      }
      setNotice(count?`Nhập thành công ${count}/${files.length} bài (${duplicates} trùng đã bỏ qua upload).`:"");
      if(failures.length)setError(failures.slice(0,6).join("\n")+(failures.length>6?"\nCòn "+(failures.length-6)+" file lỗi.":""));
    }catch(e){setError(err(e));}
    finally{setProgress("");setBusy(false);await Promise.allSettled([refreshLibrary(),refreshPlaylists()]);}
  }
  async function choosePreview(t:Track){
    if(getPair()){closePreview();setError("Không nghe thử trên trình duyệt đang ghép làm máy phát cửa hàng.");return;}
    const a=previewAudio.current;
    if(preview?.id===t.id&&previewUrl&&a&&!a.error&&!previewLoading){
      if(a.paused)void a.play().catch(reportPlayFailure);else a.pause();
      return;
    }
    if(preview?.id===t.id&&previewLoading)return;
    const request=++previewRequest.current;
    a?.pause();
    setPreview(t);setPreviewUrl("");setPreviewPlaying(false);setPreviewIssue("");setPreviewLoading(true);
    try{
      const r=await musicApi<{url:string}>("/tracks/"+encodeURIComponent(t.id)+"/preview");
      if(request!==previewRequest.current)return;
      if(getPair()){closePreview();return;}
      if(!r?.url)throw new Error("Không nhận được link nghe thử.");
      setPreviewUrl(r.url);
    }catch(e){if(request===previewRequest.current)setPreviewIssue(err(e));}
    finally{if(request===previewRequest.current)setPreviewLoading(false);}
  }
  const saveEditing=()=>run(async()=>{if(!editing||!editing.name.trim())return;const body={name:editing.name,description:editing.description,shuffle:editing.shuffle,trackIds:editing.items.map(i=>i.trackId)};await musicApi(editing.id?"/playlists/"+editing.id:"/playlists",editing.id?"PATCH":"POST",body);setEditing(null);});
  const move=(from:number,to:number)=>setEditing(p=>{if(!p||to<0||to>=p.items.length||from<0||from>=p.items.length)return p;const items=[...p.items];items.splice(to,0,items.splice(from,1)[0]);return {...p,items};});
  const enabled=stores.filter(s=>s.enabled);
  if(!can)return <div className={panel+" text-sm text-neutral-500"}>Chỉ Admin/Owner được quản lý thư viện nhạc.</div>;
  return <div className="mx-auto max-w-[1450px] space-y-4 pb-20 text-neutral-900">
    <header className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#514c3e] text-xl text-white">♫</div><div><h1 className="text-xl font-semibold tracking-tight">Âm nhạc</h1><p className="text-xs text-neutral-500">The 1970 · Music Control</p></div></div><div className="flex gap-2"><span className="self-center text-xs text-neutral-500">{enabled.filter(s=>s.status==="PLAYING").length}/{enabled.length} đang phát</span><button className={btn} onClick={()=>run(async()=>{})} disabled={busy}>Làm mới</button></div></header>
    <nav className="flex gap-1 overflow-x-auto rounded-xl border border-neutral-200 bg-white p-1">{tabs.map(t=><button key={t} onClick={()=>{if(t!=="Thư viện")closePreview();setTab(t);setNotice("");}} className={"shrink-0 rounded-lg px-4 py-2 text-sm "+(tab===t?"bg-neutral-100 font-semibold text-neutral-900":"text-neutral-500 hover:bg-neutral-50")}>{t}</button>)}</nav>
    {error&&<div role="alert" className="whitespace-pre-line rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}<button onClick={()=>setError("")} className="ml-3 underline">Đóng</button></div>}
    {(notice||progress)&&<div role="status" className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">{progress||notice}</div>}
    {tab==="Tổng quan"&&<>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[["Điểm phát",enabled.length],["Đang phát",enabled.filter(s=>s.status==="PLAYING").length],["Cần kiểm tra",enabled.filter(s=>["OFFLINE","ERROR","BLOCKED","UNPAIRED"].includes(s.status)).length],["Thư viện",library?.count??"—"]].map(([n,v])=><div className={panel} key={n}><div className="text-xs text-neutral-500">{n}</div><div className="mt-1 text-2xl font-semibold tabular-nums">{v}</div></div>)}</div>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">Cửa hàng</h2><div className="flex gap-2"><button className={btn} disabled={busy||!enabled.length} onClick={()=>run(async()=>{for(const s of enabled)await command(s.branchId,"AUTO");})}>Auto tất cả</button><button className={btn} disabled={busy||!enabled.length} onClick={()=>run(async()=>{for(const s of enabled)await command(s.branchId,"PAUSE");})}>Dừng tất cả</button></div></div>
      {!enabled.length&&<div className={panel+" text-sm text-neutral-500"}>Chưa có điểm phát. Mở tab Thiết bị để bật TH, CL, XD và ghép máy.</div>}
      <div className="grid gap-3 xl:grid-cols-3 md:grid-cols-2">{enabled.map(s=><StoreCard key={s.branchId} s={s} playlists={playlists} run={run}/>)}</div>
    </>}
    {tab==="Thư viện"&&<div className={panel+" space-y-3"}>
      <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex gap-1 rounded-lg bg-neutral-100 p-1">{[["","Tất cả"],["OWN","Nhạc của tôi"],["COLLECTION","1970 Collection"]].map(([v,n])=><button className={"rounded-md px-3 py-1.5 text-xs "+(source===v?"bg-white font-semibold shadow-sm":"text-neutral-500")} key={v} onClick={()=>{setSource(v);setOffset(0);setSelected([]);}}>{n}</button>)}</div><div className="flex gap-2"><input type="search" aria-label="Tìm bài hát" placeholder="Tên bài, nghệ sĩ…" className={field} value={query} onChange={e=>{setQuery(e.target.value);setOffset(0);}}/></div></div>
      <div className="rounded-lg border border-dashed border-neutral-300 p-3" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void uploadFiles(Array.from(e.dataTransfer.files));}}>
        <div className="flex flex-wrap items-center gap-2">
          <input hidden ref={input} type="file" multiple accept={acceptedMusic} onChange={e=>{void uploadFiles(Array.from(e.target.files||[]));e.target.value="";}}/>
          <input hidden ref={el=>{folder.current=el;el?.setAttribute("webkitdirectory","");}} type="file" multiple onChange={e=>{void uploadFiles(Array.from(e.target.files||[]));e.target.value="";}}/>
          <input hidden ref={el=>{collection.current=el;el?.setAttribute("webkitdirectory","");}} type="file" multiple onChange={e=>{void uploadFiles(Array.from(e.target.files||[]),true);e.target.value="";}}/>
          <button className={primary} disabled={busy||!library?.storageConfigured} onClick={()=>input.current?.click()}>↑ Upload nhạc</button><button className={btn} disabled={busy||!library?.storageConfigured} onClick={()=>folder.current?.click()}>Chọn thư mục</button><button className={btn+" border-[#b9ac92] text-[#695b45]"} disabled={busy||!library?.storageConfigured} onClick={()=>collection.current?.click()}>Nhập 1970 Collection</button>
          <span className="text-[11px] text-neutral-500">Kéo thả file · MP3, M4A, MP4, WEBM… · tối đa 1 GB/file · 24 giờ</span>
        </div>
      </div>
      {!library?.storageConfigured&&<p className="text-xs text-amber-700">Chưa cấu hình R2. Chức năng upload chỉ bật sau khi kết nối.</p>}
      {preview&&<div className="sticky top-2 z-20 flex items-start gap-2 rounded-xl border border-neutral-200 bg-white p-2.5 shadow-sm">
        <TrackIcon/><div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><p className="truncate text-xs font-semibold">{preview.title}</p><span className="text-[10px] text-neutral-500">{previewLoading?"Đang lấy link…":previewPlaying?"Đang phát nghe thử":previewUrl?"Nghe thử":"Chưa phát"}</span></div>
          {previewUrl&&<audio ref={previewAudio} key={preview.id+previewUrl} controls preload="metadata" src={previewUrl} className="mt-1 h-9 w-full" onPlay={()=>{if(getPair())closePreview();}} onPlaying={()=>{setPreviewPlaying(true);setPreviewIssue("");}} onWaiting={()=>setPreviewPlaying(false)} onPause={()=>setPreviewPlaying(false)} onEnded={()=>setPreviewPlaying(false)} onError={e=>{setPreviewPlaying(false);setPreviewIssue("Lỗi phát âm thanh ("+(e.currentTarget.error?.code||"không rõ")+"). Kiểm tra định dạng hoặc kết nối R2.");}}/>}
          {previewIssue&&<p role="alert" className="mt-1 text-[11px] text-amber-700">{previewIssue}</p>}
        </div><button className={btn} onClick={closePreview}>Đóng</button>
      </div>}
      {selected.length>0&&<div className="flex flex-wrap items-center gap-2 rounded-lg bg-neutral-50 p-2 text-xs"><b>{selected.length} đã chọn</b><select className={field} value={targetPlaylist} onChange={e=>setTargetPlaylist(e.target.value)}><option value="">Chọn playlist</option>{playlists.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><button className={btn} disabled={!targetPlaylist||busy} onClick={addToPlaylist}>Thêm vào playlist</button><button className={btn} disabled={busy} onClick={()=>run(async()=>{for(const id of selected)await musicApi("/tracks/"+id,"PATCH",{status:"HIDDEN"});setSelected([]);})}>Ẩn bài đã chọn</button><button className={btn} onClick={()=>setSelected([])}>Bỏ chọn</button></div>}
      <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-xs"><thead className="border-b bg-neutral-50 text-neutral-500"><tr><th className="p-2"><input aria-label="Chọn trang" type="checkbox" checked={!!library?.tracks.length&&library.tracks.every(t=>selected.includes(t.id))} onChange={e=>setSelected(old=>e.target.checked?[...new Set([...old,...(library?.tracks.map(t=>t.id)||[])])]:old.filter(id=>!library?.tracks.some(t=>t.id===id)))}/></th><th className="p-2">Bài hát</th><th className="p-2">Thể loại</th><th className="p-2">Nguồn</th><th className="p-2 text-right">Thời lượng</th><th className="p-2 text-right">Thao tác</th></tr></thead><tbody>{library?.tracks.map(t=><tr key={t.id} className={"border-b border-neutral-100 "+(t.status==="HIDDEN"?"opacity-50":"")}><td className="p-2"><input aria-label={"Chọn "+t.title} type="checkbox" checked={selected.includes(t.id)} onChange={e=>setSelected(old=>e.target.checked?[...old,t.id]:old.filter(id=>id!==t.id))}/></td><td className="p-2"><div className="flex items-center gap-2"><TrackIcon/><div><div className="font-medium">{t.title}</div><div className="text-neutral-500">{t.artist||"—"}</div></div></div></td><td className="p-2">{t.genre||"—"}</td><td className="p-2">{t.source==="COLLECTION"?"1970 Collection":"Nhạc của tôi"}{t.license&&<div className="text-[10px] text-neutral-500" title={t.license}>{t.license.slice(0,26)}</div>}{t.sourceUrl&&<a href={t.sourceUrl} target="_blank" rel="noreferrer" className="text-[10px] text-neutral-500 underline">Nguồn</a>}</td><td className="p-2 text-right tabular-nums">{durationText(t.duration)}</td><td className="p-2"><div className="flex justify-end gap-1"><button className={btn+(preview?.id===t.id?" border-neutral-500":"")} disabled={t.status!=="READY"||(previewLoading&&preview?.id===t.id)} onClick={()=>void choosePreview(t)} title={preview?.id===t.id&&previewPlaying?"Tạm dừng nghe thử":"Nghe thử"} aria-label={(preview?.id===t.id&&previewPlaying?"Tạm dừng ":"Nghe thử ")+t.title}>{preview?.id===t.id?(previewLoading?"…":previewPlaying?"Ⅱ":"▶"):"▶"}</button><button className={btn} title="Yêu thích" onClick={()=>run(()=>musicApi("/tracks/"+t.id,"PATCH",{favorite:!t.favorite}))}>{t.favorite?"♥":"♡"}</button><button className={btn} onClick={()=>{const title=window.prompt("Tên bài hát",t.title);if(title?.trim()){const artist=window.prompt("Nghệ sĩ",t.artist);if(artist!==null)void run(()=>musicApi("/tracks/"+t.id,"PATCH",{title,artist}));}}}>Sửa</button><button className={btn} onClick={()=>run(()=>musicApi("/tracks/"+t.id,"PATCH",{status:t.status==="HIDDEN"?"READY":"HIDDEN"}))}>{t.status==="HIDDEN"?"Hiện":"Ẩn"}</button></div></td></tr>)}</tbody></table></div>
      {!library?.tracks.length&&<p className="py-8 text-center text-sm text-neutral-500">Chưa có bài hát phù hợp.</p>}
      <div className="flex items-center justify-between gap-2 text-xs text-neutral-500"><span>{library?.total??0} bài · {( (library?.bytes??0)/1024/1024).toFixed(1)} MB toàn thư viện</span><div className="flex gap-2"><button className={btn} disabled={offset<=0} onClick={()=>setOffset(o=>Math.max(0,o-100))}>Trước</button><button className={btn} disabled={offset+100>=(library?.total??0)} onClick={()=>setOffset(o=>o+100)}>Sau</button></div></div>
      
    </div>}
    {tab==="Playlist"&&<><div className="flex items-center justify-between"><h2 className="text-sm font-semibold">{playlists.length} playlist</h2><button className={primary} onClick={()=>setEditing({id:"",name:"",description:"",shuffle:true,items:[]})}>+ Playlist</button></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{playlists.map((p,i)=><button key={p.id} className={panel+" text-left hover:border-neutral-400"} onClick={()=>setEditing({...p,items:[...p.items]})}><div className="flex aspect-[2.5/1] items-center rounded-lg p-3 text-white" style={{background:["#675f4d","#566653","#4d5965","#705648"][i%4]}}><span className="text-3xl">◉</span><span className="ml-3 text-sm font-semibold">{p.name}</span></div><p className="mt-2 text-xs text-neutral-500">{p.items.length} bài · {p.shuffle?"Ngẫu nhiên":"Theo thứ tự"}</p></button>)}</div>{editing&&<div className={panel+" space-y-3"}><div className="flex flex-wrap gap-2"><input className={field+" min-w-48 flex-1"} placeholder="Tên playlist" value={editing.name} onChange={e=>setEditing(p=>p?{...p,name:e.target.value}:p)}/><input className={field+" flex-1"} placeholder="Mô tả" value={editing.description} onChange={e=>setEditing(p=>p?{...p,description:e.target.value}:p)}/><label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={editing.shuffle} onChange={e=>setEditing(p=>p?{...p,shuffle:e.target.checked}:p)}/> Phát ngẫu nhiên</label></div><p className="text-xs text-neutral-500">Thêm bài từ Thư viện → chọn bài → Thêm vào playlist. Kéo thả để đổi thứ tự.</p>{editing.items.map((i,n)=><div key={i.trackId} draggable onDragStart={()=>setDrag(n)} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();move(drag,n);setDrag(-1);}} className="flex items-center gap-2 rounded-lg border p-2 text-xs"><span className="cursor-grab text-neutral-400">⠿</span><span className="w-5 text-neutral-400">{n+1}</span><div className="flex-1">{i.track.title} <span className="text-neutral-400">{i.track.artist}</span></div><button className={btn} onClick={()=>move(n,n-1)} disabled={n===0}>↑</button><button className={btn} onClick={()=>move(n,n+1)} disabled={n===editing.items.length-1}>↓</button><button className={btn} onClick={()=>setEditing(p=>p?{...p,items:p.items.filter(x=>x.trackId!==i.trackId)}:p)}>×</button></div>)}<div className="flex gap-2"><button className={primary} disabled={busy||!editing.name.trim()} onClick={saveEditing}>Lưu playlist</button><button className={btn} onClick={()=>setEditing(null)}>Đóng</button>{editing.id&&<button className={btn+" text-red-700"} onClick={()=>{if(window.confirm("Xóa playlist này? File nhạc không bị xóa."))void run(async()=>{await musicApi("/playlists/"+editing.id,"DELETE");setEditing(null);});}}>Xóa playlist</button>}</div></div>}</>}
    {tab==="Lịch phát"&&<><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">Lịch theo chi nhánh · UTC+7</h2><select className={field} value={scheduleBranch} onChange={e=>setScheduleBranch(e.target.value)}><option value="">Tất cả điểm phát</option>{enabled.map(s=><option key={s.branchId} value={s.branchId}>{s.branchName}</option>)}</select></div>{enabled.filter(s=>!scheduleBranch||s.branchId===scheduleBranch).map(s=><ScheduleEditor key={s.branchId} store={s} playlists={playlists} run={run}/>)}{!enabled.length&&<p className="text-xs text-neutral-500">Bật điểm phát trong Thiết bị trước.</p>}</>}
    {tab==="Thiết bị"&&<div className={panel+" space-y-2"}><h2 className="text-sm font-semibold">Máy phát chính</h2><p className="text-xs text-neutral-500">Đăng nhập Admin tại máy tính nối loa của cửa hàng rồi bấm Ghép máy này. Mỗi chi nhánh chỉ có một máy được cấp quyền. Khi đổi máy, máy cũ sẽ ngừng trong tối đa 36 giây.</p>{stores.map(s=><div key={s.branchId} className="flex flex-wrap items-center gap-2 border-b border-neutral-100 py-3"><div className="min-w-36 flex-1"><p className="text-sm font-medium">{s.branchName}</p><p className="text-[11px] text-neutral-500">{s.deviceName||"Chưa ghép"}</p></div><BranchStatus store={s}/><label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={s.enabled} onChange={e=>run(()=>musicApi(storePath(s.branchId),"PATCH",{enabled:e.target.checked}))}/> Bật nhạc</label><button className={btn} disabled={busy} onClick={()=>{if(window.confirm("Gán chính trình duyệt đang dùng làm máy phát cho "+s.branchName+"? Máy cũ mất quyền phát."))void run(async()=>{const deviceName=window.prompt("Tên máy phát",s.branchName+" · PC")||s.branchName;const p=await musicApi(storePath(s.branchId,"/pair"),"POST",{deviceName});savePair(p);});}}>Ghép máy này</button><button className={btn} disabled={busy||!s.paired} onClick={()=>{if(window.confirm("Hủy ghép máy "+s.branchName+"?"))void run(async()=>{await musicApi(storePath(s.branchId,"/unpair"),"POST");if(getPair()?.branchId===s.branchId)savePair(null);});}}>Hủy ghép</button></div>)}</div>}
    {tab==="Cài đặt"&&<div className={panel+" divide-y divide-neutral-100"}>{[["Lưu trữ Cloudflare R2",library?.storageConfigured?"Đã có cấu hình":"Chưa cấu hình"],["Dung lượng thư viện",((library?.bytes||0)/1024/1024).toFixed(1)+" MB"],["Múi giờ","Việt Nam (UTC+7)"],["Tự động phát","Trên máy đã ghép; cần bật âm thanh lần đầu"],["Phân quyền","Admin quản lý; nhân viên chỉ điều khiển máy của chi nhánh"],["Đồng bộ","10 giây / máy phát; 12–15 giây / giám sát"],["An toàn khi mất mạng","Dừng nếu mất liên lạc quá 26 giây"],["Chuyển đổi file","Công cụ FFmpeg cục bộ trong ZIP Backend"]].map(([n,v])=><div key={n} className="flex flex-wrap justify-between gap-2 py-3 text-xs"><span className="font-medium">{n}</span><span className="text-neutral-500">{v}</span></div>)}</div>}
  </div>;
}
