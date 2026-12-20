"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { command, durationText, musicApi, statusColor, statusLabel, Store } from "@/lib/music/api";
export default function MobileMusicStatus(){
  const [stores,setStores]=useState<Store[]>([]),[expanded,setExpanded]=useState(""),[error,setError]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[vol,setVol]=useState(55);
  const mounted=useRef(false),inFlight=useRef(false);
  const load=useCallback(async()=>{
    if(inFlight.current||document.hidden)return;inFlight.current=true;
    try{const data=await musicApi<Store[]>("/status");if(!Array.isArray(data))throw new Error("Dữ liệu trạng thái nhạc không hợp lệ.");if(mounted.current){setStores(data);setError("");}}
    catch(e){if(mounted.current)setError(e instanceof Error?e.message:"Không tải được trạng thái nhạc.");}
    finally{inFlight.current=false;if(mounted.current)setLoading(false);}
  },[]);
  useEffect(()=>{mounted.current=true;void load();const timer=window.setInterval(load,15000);document.addEventListener("visibilitychange",load);window.addEventListener("focus",load);return()=>{mounted.current=false;clearInterval(timer);document.removeEventListener("visibilitychange",load);window.removeEventListener("focus",load);};},[load]);
  async function send(s:Store,action:string,extra:Record<string,unknown>={}){
    if(busy)return;setBusy(true);setError("");try{await command(s.branchId,action,extra);await load();}catch(e){setError(e instanceof Error?e.message:"Không gửi được lệnh.");}finally{setBusy(false);}
  }
  return <section className="mb-5 rounded-xl border border-neutral-200 bg-white px-3 py-2.5 shadow-sm">
    <header className="mb-1 flex items-center justify-between gap-2"><h2 className="text-[11px] font-semibold text-neutral-600">♫ Âm nhạc cửa hàng</h2><span className="text-[10px] text-neutral-500">{error?"Chưa cập nhật":loading?"Đang tải…":!stores.length?"Chưa bật nhạc":stores.filter(s=>s.status==="PLAYING").length+"/"+stores.length+" đang phát"}</span></header>
    {!loading&&!error&&!stores.length&&<p className="py-1 text-[11px] text-neutral-500">Chưa có cửa hàng bật nhạc. Bật điểm phát trong mục Âm nhạc → Thiết bị trên Operations.</p>}
    {stores.map(s=>{const p=s.track?.duration?Math.min(100,s.position/s.track.duration*100):0;return <div key={s.branchId} className="border-b border-neutral-100 last:border-b-0">
      <button aria-expanded={expanded===s.branchId} onClick={()=>{setExpanded(expanded===s.branchId?"":s.branchId);setVol(s.volume);}} className="flex w-full items-center gap-2 py-1.5 text-left">
        <span aria-hidden className={"flex h-4 w-4 items-end justify-center gap-[2px] pb-0.5 "+statusColor(error?"OFFLINE":s.status)}>{[7,12,9,14].map((h,i)=><span key={i} className={"w-[2px] rounded-full bg-current "+(!error&&s.status==="PLAYING"?"animate-pulse":"")} style={{height:!error&&s.status==="PLAYING"?h:3,animationDelay:(i*180)+"ms"}}/>)}</span>
        <span className="max-w-[82px] truncate text-[11px] font-semibold">{s.branchName}</span><span className="min-w-0 flex-1 truncate text-[11px] text-neutral-600">{s.playlistName||"Chưa chọn playlist"}</span><span className={"shrink-0 text-[10px] font-medium "+statusColor(error?"OFFLINE":s.status)}>{error?"Không rõ":statusLabel(s.status)}</span><span className="text-neutral-400">{expanded===s.branchId?"⌃":"›"}</span>
      </button>
      <div className="mb-1 h-[2px] overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-emerald-500" style={{width:!error&&s.status==="PLAYING"?p+"%":"0%"}}/></div>
      {expanded===s.branchId&&<div className="space-y-2 rounded-lg bg-neutral-50 p-2">
        <p className="truncate text-xs font-semibold">{s.track?.title||"Chưa có bài hát"} <span className="font-normal text-neutral-500">{s.track?.artist||""}</span></p>
        <div className="flex items-center gap-1.5"><button className="rounded-md border bg-white px-2 py-1 text-xs" disabled={busy} onClick={()=>send(s,"PREVIOUS")}>│◀</button><button className="rounded-md bg-neutral-900 px-2 py-1 text-xs text-white" disabled={busy} onClick={()=>send(s,s.desiredPlaying?"PAUSE":"PLAY")}>{s.desiredPlaying?"Ⅱ":"▶"}</button><button className="rounded-md border bg-white px-2 py-1 text-xs" disabled={busy} onClick={()=>send(s,"NEXT")}>▶│</button><button className="rounded-md border bg-white px-2 py-1 text-xs" disabled={busy} onClick={()=>send(s,"AUTO")}>Auto</button><span className="ml-auto text-[10px] text-neutral-500">{durationText(s.position)}</span></div>
        <div className="flex items-center gap-2 text-[10px]"><span>Âm lượng</span><input aria-label="Âm lượng" className="min-w-0 flex-1 accent-neutral-800" type="range" min={0} max={100} value={vol} onChange={e=>setVol(Number(e.target.value))}/><span>{vol}%</span><button className="rounded-md border bg-white px-2 py-1" disabled={busy||vol===s.volume} onClick={()=>send(s,"VOLUME",{volume:vol})}>Lưu</button></div>
      </div>}
    </div>;})}
    {error&&<p className="mt-2 text-[10px] text-amber-700">{error}</p>}
  </section>;
}
