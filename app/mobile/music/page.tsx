"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Music2, Pause, Play, RefreshCw, SkipBack, SkipForward, Volume2 } from "lucide-react";
import MobileBottomNav from "@/components/mobile/MobileBottomNav";
import { getCurrentUserFromStorage } from "@/lib/current-user";
import { command, durationText, isAdmin, musicApi, statusColor, statusLabel, type Playlist, type Store } from "@/lib/music/api";

const buttonClass="flex min-h-9 items-center justify-center rounded-lg border border-neutral-200 bg-white px-2.5 text-xs font-semibold disabled:opacity-40";
const errorText=(e:unknown)=>e instanceof Error?e.message:"Không kết nối được âm nhạc.";

type Send=(store:Store,action:string,extra?:Record<string,unknown>)=>void;

function MusicStoreCard({store:s,playlists,busy,stale,send}:{store:Store;playlists:Playlist[];busy:boolean;stale:boolean;send:Send}){
  const [volume,setVolume]=useState(s.volume);
  useEffect(()=>setVolume(s.volume),[s.volume,s.branchId]);
  const disabled=busy||stale||!s.enabled;
  const progress=s.track?.duration?Math.min(100,Math.max(0,100*s.position/s.track.duration)):0;
  return <article className="rounded-xl border border-neutral-200 bg-white p-3">
    <div className="flex min-w-0 items-start justify-between gap-2">
      <div className="min-w-0"><h2 className="truncate text-sm font-semibold">{s.branchName}</h2><p className="truncate text-[11px] text-neutral-500">{s.deviceName||"Chưa ghép máy phát"}</p></div>
      <div className={`flex shrink-0 items-center gap-1 text-[11px] font-semibold ${statusColor(stale?"OFFLINE":s.status)}`}><span className={`h-1.5 w-1.5 rounded-full bg-current ${!stale&&s.status==="PLAYING"?"animate-pulse":""}`}/>{stale?"Chưa cập nhật":statusLabel(s.status)}</div>
    </div>
    <div className="mt-2.5 flex items-center gap-2 rounded-lg bg-neutral-50 p-2">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#ede9e0] text-[#695e4b]"><Music2 className="h-4 w-4"/></div>
      <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{s.track?.title||"Chưa có bài hát"}</p><p className="truncate text-[11px] text-neutral-500">{s.playlistName||"Chưa chọn playlist"}{s.track?.artist?" · "+s.track.artist:""}</p></div>
      <span className="shrink-0 rounded-md border border-neutral-200 px-1.5 py-1 text-[10px] text-neutral-600">{s.mode==="AUTO"?"Auto":"Manual"}</span>
    </div>
    <div className="mt-2 h-1 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-emerald-600" style={{width:`${progress}%`}}/></div>
    <div className="mt-0.5 flex justify-between text-[10px] tabular-nums text-neutral-500"><span>{durationText(s.position)}</span><span>{durationText(s.track?.duration||0)}</span></div>
    <div className="mt-2 flex items-center gap-1.5">
      <button type="button" className={buttonClass+" flex-1"} disabled={disabled} onClick={()=>send(s,"PREVIOUS")} aria-label={`Bài trước · ${s.branchName}`}><SkipBack className="h-4 w-4"/></button>
      <button type="button" className="flex min-h-9 flex-[1.4] items-center justify-center gap-1 rounded-lg bg-neutral-950 px-2 text-xs font-semibold text-white disabled:opacity-40" disabled={disabled} onClick={()=>send(s,s.desiredPlaying?"PAUSE":"PLAY")} aria-label={`${s.desiredPlaying?"Tạm dừng":"Phát"} · ${s.branchName}`}>{s.desiredPlaying?<Pause className="h-4 w-4"/>:<Play className="h-4 w-4"/>}{s.desiredPlaying?"Dừng":"Phát"}</button>
      <button type="button" className={buttonClass+" flex-1"} disabled={disabled} onClick={()=>send(s,"NEXT")} aria-label={`Bài tiếp · ${s.branchName}`}><SkipForward className="h-4 w-4"/></button>
      <button type="button" className={buttonClass+" flex-1"} disabled={disabled} onClick={()=>send(s,"AUTO")}>Auto</button>
    </div>
    <select aria-label={`Đổi playlist · ${s.branchName}`} className="mt-2 block w-full rounded-lg border border-neutral-200 bg-white px-2 py-2 text-base disabled:opacity-40" value="" disabled={disabled||!playlists.length} onChange={e=>{if(e.target.value)send(s,"PLAYLIST",{playlistId:e.target.value});}}>
      <option value="">Đổi playlist…</option>
      {playlists.map(p=><option key={p.id} value={p.id}>{p.name} ({p.items.length} bài)</option>)}
    </select>
    <div className="mt-2 flex items-center gap-2 text-[11px]">
      <Volume2 className="h-4 w-4 shrink-0 text-neutral-500"/>
      <input aria-label={`Âm lượng · ${s.branchName}`} type="range" min={0} max={100} value={volume} disabled={disabled} onChange={e=>setVolume(Number(e.target.value))} className="min-w-0 flex-1 accent-neutral-950"/>
      <span className="w-9 shrink-0 text-right tabular-nums text-neutral-600">{volume}%</span>
      <button type="button" className={buttonClass+" min-h-8"} disabled={disabled||volume===s.volume} onClick={()=>send(s,"VOLUME",{volume})}>Lưu</button>
    </div>
    {s.lastError&&<p className="mt-2 text-[11px] text-amber-700">{s.lastError}</p>}
  </article>;
}

function MusicMonitor(){
  const [stores,setStores]=useState<Store[]>([]),[playlists,setPlaylists]=useState<Playlist[]>([]);
  const [loading,setLoading]=useState(true),[refreshing,setRefreshing]=useState(false),[busyId,setBusyId]=useState("");
  const [statusError,setStatusError]=useState(""),[playlistError,setPlaylistError]=useState(""),[actionError,setActionError]=useState(""),[notice,setNotice]=useState("");
  const alive=useRef(false),statusRequest=useRef(0),playlistRequest=useRef(0),pending=useRef(false),actionPending=useRef(false);
  const loadStatus=useCallback(async(force=false)=>{
    if((document.hidden||pending.current)&&!force)return;
    const request=++statusRequest.current;
    pending.current=true;
    try{
      const result=await musicApi<Store[]>("/status?all=1");
      if(!Array.isArray(result))throw new Error("Dữ liệu trạng thái nhạc không hợp lệ.");
      if(alive.current&&request===statusRequest.current){setStores(result);setStatusError("");}
    }catch(e){if(alive.current&&request===statusRequest.current)setStatusError(errorText(e));}
    finally{if(request===statusRequest.current){pending.current=false;if(alive.current)setLoading(false);}}
  },[]);
  const loadPlaylists=useCallback(async()=>{
    const request=++playlistRequest.current;
    try{
      const result=await musicApi<Playlist[]>("/playlists");
      if(!Array.isArray(result))throw new Error("Dữ liệu playlist không hợp lệ.");
      if(alive.current&&request===playlistRequest.current){setPlaylists(result);setPlaylistError("");}
    }catch(e){if(alive.current&&request===playlistRequest.current)setPlaylistError(errorText(e));}
  },[]);
  useEffect(()=>{
    alive.current=true;
    void loadStatus(true);void loadPlaylists();
    const resume=()=>{if(!document.hidden)void loadStatus();};
    const timer=window.setInterval(resume,15000);
    document.addEventListener("visibilitychange",resume);window.addEventListener("focus",resume);
    return()=>{alive.current=false;statusRequest.current++;playlistRequest.current++;pending.current=false;clearInterval(timer);document.removeEventListener("visibilitychange",resume);window.removeEventListener("focus",resume);};
  },[loadStatus,loadPlaylists]);
  async function refresh(){
    setRefreshing(true);await Promise.all([loadStatus(true),loadPlaylists()]);
    if(alive.current)setRefreshing(false);
  }
  const send:Send=async(s,action,extra={})=>{
    if(actionPending.current||!s.enabled||statusError)return;
    actionPending.current=true;setBusyId(s.branchId);setActionError("");setNotice("");
    try{await command(s.branchId,action,extra);if(alive.current){setNotice("Đã gửi lệnh · chờ máy phát cập nhật.");await loadStatus(true);}}
    catch(e){if(alive.current)setActionError(errorText(e));}
    finally{actionPending.current=false;if(alive.current)setBusyId("");}
  };
  const enabled=stores.filter(s=>s.enabled);
  const disabled=stores.filter(s=>!s.enabled);
  return <>
    <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-neutral-200 bg-white px-3 py-2.5">
      <div className="flex min-w-0 items-center gap-2"><Music2 className="h-5 w-5 shrink-0"/><div><h1 className="text-sm font-bold">Âm nhạc cửa hàng</h1><p className="text-[11px] text-neutral-500">{loading?"Đang tải…":statusError?"Chưa cập nhật":`${enabled.filter(s=>s.status==="PLAYING").length}/${enabled.length} đang phát`}</p></div></div>
      <button type="button" onClick={()=>void refresh()} disabled={refreshing} className={buttonClass} aria-label="Làm mới âm nhạc"><RefreshCw className={`h-4 w-4 ${refreshing?"animate-spin":""}`}/></button>
    </header>
    <main className="mx-auto w-full max-w-md space-y-2.5 px-3 py-3">
      {(statusError||playlistError||actionError)&&<div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">{[statusError,playlistError,actionError].filter(Boolean).join(" · ")}<button type="button" onClick={()=>void refresh()} className="ml-2 underline">Thử lại</button></div>}
      {notice&&<p role="status" className="rounded-lg bg-neutral-100 p-2 text-[11px] text-neutral-600">{notice}</p>}
      {loading&&!stores.length&&<p className="py-5 text-center text-xs text-neutral-500">Đang tải trạng thái cửa hàng…</p>}
      {!loading&&!statusError&&!enabled.length&&<p className="rounded-xl border border-neutral-200 bg-white p-3 text-xs text-neutral-600">Chưa có chi nhánh bật nhạc. Bật nhạc và ghép máy tại Operations trên máy tính cửa hàng.</p>}
      {enabled.map(s=><MusicStoreCard key={s.branchId} store={s} playlists={playlists} busy={Boolean(busyId)} stale={Boolean(statusError)} send={send}/>)}
      {disabled.length>0&&<details className="rounded-xl border border-neutral-200 bg-white p-3"><summary className="cursor-pointer text-xs font-semibold">Chưa bật nhạc · {disabled.length}</summary><div className="mt-2 divide-y divide-neutral-100">{disabled.map(s=><div key={s.branchId} className="flex items-center justify-between gap-2 py-2 text-xs"><span>{s.branchName}</span><span className="text-neutral-500">Chưa bật</span></div>)}</div></details>}
    </main>
  </>;
}

export default function MobileMusicPage(){
  const [checked,setChecked]=useState(false),[user,setUser]=useState<any>(null);
  useEffect(()=>{
    const sync=()=>{setUser(getCurrentUserFromStorage());setChecked(true);};
    sync();window.addEventListener("the1970:auth-changed",sync);window.addEventListener("storage",sync);window.addEventListener("focus",sync);
    return()=>{window.removeEventListener("the1970:auth-changed",sync);window.removeEventListener("storage",sync);window.removeEventListener("focus",sync);};
  },[]);
  return <div className="min-h-full bg-neutral-50 text-neutral-950">
    {!checked?<p className="p-5 text-center text-xs text-neutral-500">Đang tải…</p>:isAdmin(user)?<MusicMonitor/>:<p className="p-5 text-center text-sm text-neutral-600">Chỉ Admin/Owner được điều khiển âm nhạc cửa hàng.</p>}
    <MobileBottomNav/>
  </div>;
}
