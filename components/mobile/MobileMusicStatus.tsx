"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { command, durationText, musicApi, type Store, storePath } from "@/lib/music/api";
import { PowerSwitch, requestedPlaying, StudioIcon, StudioProgress, StudioStatus, TransportControls, Vinyl, VolumeControl, VolumeReadout } from "@/components/admin/music/MusicStudioControls";
import styles from "@/components/admin/music/MusicStudio.module.css";

export default function MobileMusicStatus(){
  const [stores,setStores]=useState<Store[]>([]),[expanded,setExpanded]=useState(""),[error,setError]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[vol,setVol]=useState(55);
  const [actionError,setActionError]=useState("");
  const mounted=useRef(false),inFlight=useRef(false),request=useRef(0),operation=useRef(false);
  const load=useCallback(async(force=false)=>{
    if(!force&&(inFlight.current||document.hidden))return;
    const seq=++request.current;inFlight.current=true;
    try{
      const data=await musicApi<Store[]>("/status?all=1");
      if(!Array.isArray(data))throw new Error("Dữ liệu trạng thái nhạc không hợp lệ.");
      if(mounted.current&&seq===request.current){setStores(data);setError("");}
    }catch(e){if(mounted.current&&seq===request.current)setError(e instanceof Error?e.message:"Không tải được trạng thái nhạc.");}
    finally{if(seq===request.current){inFlight.current=false;if(mounted.current)setLoading(false);}}
  },[]);
  useEffect(()=>{
    mounted.current=true;const refresh=()=>void load();refresh();const timer=window.setInterval(refresh,12000);
    document.addEventListener("visibilitychange",refresh);window.addEventListener("focus",refresh);
    return()=>{mounted.current=false;request.current++;inFlight.current=false;clearInterval(timer);document.removeEventListener("visibilitychange",refresh);window.removeEventListener("focus",refresh);};
  },[load]);
  async function send(effect:()=>Promise<unknown>){
    if(operation.current)return;operation.current=true;setBusy(true);setActionError("");
    try{await effect();await load(true);}
    catch(e){if(mounted.current)setActionError(e instanceof Error?e.message:"Không gửi được lệnh.");}
    finally{operation.current=false;if(mounted.current)setBusy(false);}
  }
  // Retain paired stores after turning them off so the same switch can turn them on.
  const visible=stores.filter(s=>s.enabled||s.paired),enabled=stores.filter(s=>s.enabled);
  const playing=enabled.filter(s=>s.status==="PLAYING").length;
  return <section className={styles.home} aria-label="Âm nhạc cửa hàng">
    <header className={styles.homeHeader}><h2 className={styles.homeHeading}><StudioIcon name="music" size={16}/>Âm nhạc cửa hàng</h2><span className={styles.homeCount}>{error?"Chưa cập nhật":loading?"Đang tải…":playing+"/"+enabled.length+" đang phát"}</span></header>
    {!loading&&!visible.length&&!error&&<p className={styles.detailError}>Chưa có máy phát. Mở Music → Thiết bị để cài đặt.</p>}
    {visible.map(s=>{
      const status=error?"OFFLINE":s.status,open=expanded===s.branchId;
      const isPlaying=!error&&status==="PLAYING";
      return <div className={styles.homeRow} key={s.branchId}>
        <button type="button" className={styles.rowButton} aria-expanded={open} onClick={()=>{setExpanded(open?"":s.branchId);setVol(s.volume);}}>
          <Vinyl playing={isPlaying} size={28}/>
          <div className={styles.rowMain}><div className={styles.branchLabel}>{s.branchName}</div><div className={styles.songLabel} title={s.track?.title||""}>{s.track?.title||"Chưa có bài hát"}</div></div>
          <div className={styles.rowMeta}><VolumeReadout value={s.volume}/><StudioStatus status={status}/></div>
          <span style={{color:"#a3a3a3",transform:open?"rotate(90deg)":"none"}}><StudioIcon name="chevron" size={14}/></span>
        </button>
        <div className={styles.homeProgress}><StudioProgress store={s} valid={!error}/></div>
        {open&&<div className={styles.expanded}>
          <div className={styles.expandedTop}><div className={styles.expandedSource}><div className={styles.expandedTitle}>{s.track?.title||"Chưa chọn bài"}</div><div className={styles.expandedSub}>{[s.track?.artist,s.playlistName].filter(Boolean).join(" · ")||"Chưa chọn playlist"}</div></div>
            <PowerSwitch enabled={s.enabled} disabled={busy||!!error||!s.paired} label={"Bật/tắt nhạc "+s.branchName} onChange={()=>void send(()=>musicApi(storePath(s.branchId),"PATCH",{enabled:!s.enabled}))}/>
          </div>
          <TransportControls playing={requestedPlaying(s)} auto={s.mode==="AUTO"} disabled={busy||!!error||!s.enabled} playDisabled={!s.playlistId&&!s.manualPlaylistId} onCommand={action=>void send(()=>command(s.branchId,action))}/>
          <div className={styles.timeRow}><span>{durationText(s.position)}</span><span>{durationText(s.track?.duration||0)}</span></div>
          <VolumeControl value={vol} committed={s.volume} disabled={busy||!!error} onValue={setVol} onSave={()=>void send(()=>command(s.branchId,"VOLUME",{volume:vol}))}/>
          {s.lastError&&<p className={styles.detailError}>{s.lastError}</p>}
          {s.status==="BLOCKED"&&<p className={styles.detailError}>Bấm Bật âm thanh một lần trên máy phát.</p>}
        </div>}
      </div>;
    })}
    {actionError&&<p className={styles.detailError} role="alert">{actionError}</p>}
    {error&&<p className={styles.detailError} role="alert">{error} <button type="button" onClick={()=>void load(true)} className="underline">Thử lại</button></p>}
  </section>;
}
