"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { command, durationText, musicApi, type Store, storePath } from "@/lib/music/api";
import { PowerSwitch, requestedPlaying, StudioIcon, StudioProgress, StudioStatus, TransportControls, Vinyl, VolumeControl, VolumeReadout } from "@/components/admin/music/MusicStudioControls";
import styles from "@/components/admin/music/MusicStudio.module.css";

export default function MobileMusicStatus(){
  const [stores,setStores]=useState<Store[]>([]),[expanded,setExpanded]=useState(""),[error,setError]=useState(""),[loading,setLoading]=useState(true); 
  const [jobs,setJobs]=useState<Record<string,{pending:boolean;power?:boolean;error?:string}>>({});
  const mounted=useRef(false),inFlight=useRef(false),request=useRef(0),operations=useRef(new Set<string>());
  const lastGood=useRef<number|null>(null),latestStatusTask=useRef<Promise<boolean>|null>(null);
  const fastUntil=useRef(0),lastStatusCall=useRef(0);
  const load=useCallback((force=false)=>{
    if(!force&&(inFlight.current||document.hidden))return Promise.resolve(false);
    const seq=++request.current;inFlight.current=true;lastStatusCall.current=Date.now();
    let task!:Promise<boolean>;task=(async()=>{
      try{
        const data=await musicApi<Store[]>("/status?all=1");
        if(!Array.isArray(data))throw new Error("Dữ liệu trạng thái nhạc không hợp lệ.");
        if(mounted.current&&seq===request.current){lastGood.current=Date.now();setStores(data);setError("");return true;}
        if(mounted.current&&latestStatusTask.current&&latestStatusTask.current!==task)return await latestStatusTask.current;
        return false;
      }catch(e){
        if(mounted.current&&seq===request.current&&(lastGood.current===null||Date.now()-lastGood.current>=15000))setError(e instanceof Error?e.message:"Không tải được trạng thái nhạc.");
        return false;
      }finally{if(seq===request.current){inFlight.current=false;if(mounted.current)setLoading(false);}}
    })();
    latestStatusTask.current=task;return task;
  },[]);
  useEffect(()=>{
    mounted.current=true;const refresh=()=>void load();refresh();
    const timer=window.setInterval(()=>{
      const interval=Date.now()<fastUntil.current?1000:4000;
      if(Date.now()-lastStatusCall.current>=interval-50)refresh();
    },1000);
    document.addEventListener("visibilitychange",refresh);window.addEventListener("focus",refresh);
    return()=>{mounted.current=false;request.current++;inFlight.current=false;latestStatusTask.current=null;clearInterval(timer);document.removeEventListener("visibilitychange",refresh);window.removeEventListener("focus",refresh);};
  },[load]);
  async function send(id:string,effect:()=>Promise<unknown>,power?:boolean){
    if(operations.current.has(id))return;
    operations.current.add(id);setJobs(old=>({...old,[id]:{pending:true,power}}));
    let issue="";
    try{
      await effect();fastUntil.current=Date.now()+10000;
      if(!await load(true))issue="Đã gửi lệnh; chưa cập nhật được trạng thái.";
    }catch(e){issue=e instanceof Error?e.message:"Không gửi được lệnh.";}
    finally{
      operations.current.delete(id);
      if(mounted.current)setJobs(old=>{const next={...old};if(issue)next[id]={pending:false,error:issue};else delete next[id];return next;});
    }
  }
  // Retain paired stores after turning them off so the same switch can turn them on.
  const visible=stores.filter(s=>s.enabled||s.paired),enabled=stores.filter(s=>s.enabled);
  const playing=enabled.filter(s=>s.status==="PLAYING").length;
  return <section className={styles.home} aria-label="Âm nhạc cửa hàng">
    <header className={styles.homeHeader}><h2 className={styles.homeHeading}><StudioIcon name="music" size={16}/>Âm nhạc cửa hàng</h2><span className={styles.homeCount}>{error?"Chưa cập nhật":loading?"Đang tải…":playing+"/"+enabled.length+" đang phát"}</span></header>
    {!loading&&!visible.length&&!error&&<p className={styles.detailError}>Chưa có máy phát. Mở Music → Thiết bị để cài đặt.</p>}
    {visible.map(s=>{
      const status=error?"OFFLINE":s.status,open=expanded===s.branchId,job=jobs[s.branchId],busy=!!job?.pending;
      const isPlaying=!error&&status==="PLAYING";
      return <div className={styles.homeRow} key={s.branchId}>
        <button type="button" className={styles.rowButton} aria-expanded={open} onClick={()=>{setExpanded(open?"":s.branchId);}}>
          <Vinyl playing={isPlaying} size={28}/>
          <div className={styles.rowMain}><div className={styles.branchLabel}>{s.branchName}</div><div className={styles.songLabel} title={s.track?.title||""}>{s.track?.title||"Chưa có bài hát"}</div></div>
          <div className={styles.rowMeta}><VolumeReadout value={s.volume}/><StudioStatus status={status}/></div>
          <span style={{color:"#a3a3a3",transform:open?"rotate(90deg)":"none"}}><StudioIcon name="chevron" size={14}/></span>
        </button>
        <div className={styles.homeProgress}><StudioProgress store={s} valid={!error}/></div>
        {open&&<div className={styles.expanded}>
          <div className={styles.expandedTop}><div className={styles.expandedSource}><div className={styles.expandedTitle}>{s.track?.title||"Chưa chọn bài"}</div><div className={styles.expandedSub}>{[s.track?.artist,s.playlistName].filter(Boolean).join(" · ")||"Chưa chọn playlist"}</div></div>
            <PowerSwitch enabled={s.enabled} disabled={busy||!!error||!s.paired} label={"Bật/tắt nhạc "+s.branchName} pending={job?.pending?job.power:undefined} onChange={()=>void send(s.branchId,()=>musicApi(storePath(s.branchId),"PATCH",{enabled:!s.enabled}),!s.enabled)}/>
          </div>
          <TransportControls playing={requestedPlaying(s)} auto={s.mode==="AUTO"} disabled={busy||!!error||!s.enabled} playDisabled={!s.playlistId&&!s.manualPlaylistId} onCommand={action=>void send(s.branchId,()=>command(s.branchId,action))}/>
          <div className={styles.timeRow}><span>{durationText(s.position)}</span><span>{durationText(s.track?.duration||0)}</span></div>
          <VolumeControl committed={s.volume} disabled={busy||!!error} onSave={async volume=>{await command(s.branchId,"VOLUME",{volume});fastUntil.current=Date.now()+10000;await load(true);}}/>
          <p className={styles.branchFeedback} role="status">{job?.pending&&job.power===undefined?"Đang gửi lệnh…":""}</p>
          {s.lastError&&<p className={styles.detailError}>{s.lastError}</p>}
          {s.status==="BLOCKED"&&<p className={styles.detailError}>Trình duyệt đang chặn tự phát. Nhạc sẽ thử lại khi nhân viên thao tác.</p>}
        </div>}
        {job?.error&&<p className={styles.detailError} role="alert">{job.error}</p>}
      </div>;
    })}
    {error&&<p className={styles.detailError} role="alert">{error} <button type="button" onClick={()=>void load(true)} className="underline">Thử lại</button></p>}
  </section>;
}
