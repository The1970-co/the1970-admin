"use client";
import { useEffect, useRef, useState } from "react";
import { desktopDeviceInfo, getBrowserDeviceKey, getPair, isAdmin, musicApi, MusicHttpError, Pair, savePair, statusLabel, storePath, type DeviceRegistration } from "@/lib/music/api";

import { StudioIcon, Vinyl } from "./MusicStudioControls";
import styles from "./MusicStudio.module.css";

type Intent={revision:number;playing:boolean;volume:number;track:{id:string;title:string;artist:string;duration:number}|null;url:string|null;leaseMs:number};
const WATCHDOG=26000;
const TICK=10000;
const REGISTRY_TICK=20000;
export default function MusicPlayerHost({user,activeBranchId,pathname,checked}:{user:any;activeBranchId:string;pathname:string;checked:boolean}){
  const [pair,setPair]=useState<Pair|null>(null);
  const [info,setInfo]=useState<{title:string;artist:string;volume:number;status:string;error:string}>({title:"",artist:"",volume:55,status:"STOPPED",error:""});
  const audioRef=useRef<HTMLAudioElement|null>(null);
  const controlRef=useRef<{wake:()=>void;unlock:()=>void;local:(a:string,v?:number)=>void}|null>(null);
  const [registration,setRegistration]=useState<DeviceRegistration|null>(null);
  const sessionUser=String(user?.id||user?.sub||"");
  const desktopRoute=Boolean(pathname&&!pathname.startsWith("/mobile")&&!pathname.startsWith("/login")&&!pathname.includes("/mobile/"));
  const canRegister=Boolean(checked&&sessionUser&&desktopRoute);
  // Keep registering even when a branch is disabled or this is NOT the chosen computer.
  // No branch or staff identity is accepted from the browser request.
  useEffect(()=>{
    setPair(null);setRegistration(null);
    if(!canRegister)return;
    const client=desktopDeviceInfo(),key=getBrowserDeviceKey();
    if(!client||!key)return;
    let disposed=false,inFlight=false;
    const choosePair=(p:Pair|null)=>setPair(previous=>previous?.branchId===p?.branchId&&previous?.deviceKey===p?.deviceKey?previous:p);
    const sync=async()=>{
      if(disposed||inFlight)return;
      inFlight=true;
      try{
        const reg=await musicApi<DeviceRegistration>("/devices/heartbeat","POST",{deviceKey:key,...client});
        if(disposed)return;
        setRegistration(reg);
        const old=getPair();
        if(reg.selected&&reg.branchId){
          const p={branchId:reg.branchId,deviceKey:key};
          // Local marker also prevents accidental listening-preview on the
          // machine assigned to the store, even while the store is disabled.
          if(old?.branchId!==p.branchId||old?.deviceKey!==key)savePair(p);
          choosePair(reg.enabled?p:null);
        }else{
          if(old&&(old.deviceKey===key||(old.branchId===reg.branchId&&!reg.legacy)))savePair(null);
          // Preserve pre-existing legacy pairing during rollout, until an
          // admin picks a registered machine. Never substitute a new key.
          const legacy=old&&old.deviceKey!==key&&old.branchId===reg.branchId&&reg.legacy&&reg.enabled?old:null;
          choosePair(legacy);
        }
      }catch(e){
        if(disposed)return;
        if(e instanceof MusicHttpError&&(e.status===401||e.status===403)){choosePair(null);setRegistration(null);}
        // Preserve an existing, legacy grant if this frontend was deployed
        // before the new heartbeat endpoint. The playback API still checks it.
        else if(e instanceof MusicHttpError&&e.status===404){
          const old=getPair();
          choosePair(old&&old.deviceKey!==key&&(old.branchId===activeBranchId||isAdmin(user))?old:null);
        }
        // For transient network errors, the independent audio watchdog stops
        // playback if the server can no longer renew the lease.
      }finally{inFlight=false;}
    };
    const wake=()=>void sync();
    // No event listener on PAIR_EVENT: our own savePair emits it; polling
    // remains authoritative, so different tabs cannot grant themselves access.
    void sync();const timer=window.setInterval(wake,REGISTRY_TICK);
    window.addEventListener("focus",wake);window.addEventListener("online",wake);
    document.addEventListener("visibilitychange",wake);
    return()=>{disposed=true;clearInterval(timer);window.removeEventListener("focus",wake);window.removeEventListener("online",wake);document.removeEventListener("visibilitychange",wake);};
  },[canRegister,sessionUser,activeBranchId]);
  const eligible=Boolean(canRegister&&pair&&(isAdmin(user)||activeBranchId===pair.branchId||(!activeBranchId&&registration?.branchId===pair.branchId)));
  useEffect(()=>{
    if(!eligible||!pair)return;
    const a=new Audio();a.preload="auto";audioRef.current=a;
    const leaseId=crypto.randomUUID();
    let disposed=false,inFlight=false,lastOk=0,revision=-1,loadedTrackId="",status="STOPPED",error="",desired=false,advance=false,refreshUrl=false,volume=55,title="",artist="",lastPos=0,lastProgress=0;
    const creds={deviceKey:pair.deviceKey,leaseId};
    const publish=()=>{if(!disposed)setInfo({title,artist,volume,status,error});};
    function safePause(next:string,message=""){
      a.pause();status=next;error=message;publish();
    }
    function tryPlay(force=false){
      if(disposed||!desired||!a.src||Date.now()-lastOk>WATCHDOG)return;
      if(!force&&status==="BLOCKED")return;
      void a.play().then(()=>{if(disposed)return;if(!desired||Date.now()-lastOk>WATCHDOG){a.pause();return;}status="PLAYING";error="";publish();}).catch((e:any)=>{if(disposed||!desired)return;status=e?.name==="NotAllowedError"?"BLOCKED":"ERROR";error=status==="BLOCKED"?"Bấm Bật âm thanh một lần để trình duyệt cho phép phát.":"Không mở được âm thanh ("+(e?.name||"không rõ")+").";if(status==="ERROR")refreshUrl=true;publish();});
    }
    function onPlaying(){if(!desired||Date.now()-lastOk>WATCHDOG){a.pause();return;}status="PLAYING";error="";lastProgress=Date.now();publish();}
    function onWaiting(){if(desired&&status!=="BLOCKED"){status="BUFFERING";publish();}}
    function onEnded(){advance=true;status="BUFFERING";publish();void tick();}
    function onError(){if(!a.getAttribute("src"))return;refreshUrl=true;status="ERROR";error="Không đọc được bài hát. Kiểm tra file hoặc mạng.";publish();}
    function onTime(){if(Math.abs(a.currentTime-lastPos)>0.05){lastProgress=Date.now();lastPos=a.currentTime;}guard();}
    function guard(){
      if(!a.paused&&(!desired||!lastOk||Date.now()-lastOk>WATCHDOG))safePause("OFFLINE","Mất kết nối điều khiển.");
      else if(desired&&!a.paused&&!a.ended&&lastProgress&&Date.now()-lastProgress>5000&&status==="PLAYING"){status="BUFFERING";publish();}
    }
    a.addEventListener("playing",onPlaying);a.addEventListener("waiting",onWaiting);a.addEventListener("stalled",onWaiting);
    a.addEventListener("ended",onEnded);a.addEventListener("error",onError);a.addEventListener("timeupdate",onTime);
    async function tick(){
      if(disposed||inFlight)return;
      inFlight=true;
      const sentAdvance=advance;const started=Date.now();
      try{
        guard();
        const res=await musicApi<Intent>(storePath(pair!.branchId,"/tick"),"POST",{...creds,revision,loadedTrackId:loadedTrackId||null,status,position:a.currentTime||0,error,advance:sentAdvance,refreshUrl});
        if(disposed){void musicApi(storePath(pair!.branchId,"/release"),"POST",creds).catch(()=>{});return;}
        if(Date.now()-started>WATCHDOG){desired=false;lastOk=0;safePause("OFFLINE","Phản hồi quá chậm.");return;}
        const oldRev=revision; lastOk=started;revision=res.revision;desired=res.playing;volume=res.volume;a.volume=volume/100;
        title=res.track?.title||"";artist=res.track?.artist||"";
        const nextId=res.track?.id||"";
        if(nextId!==loadedTrackId){
          a.pause();a.removeAttribute("src");a.load();loadedTrackId="";status="STOPPED";error="";
        }
        if(res.url&&nextId){const previous=loadedTrackId===nextId?a.currentTime:0;a.src=res.url;loadedTrackId=nextId;refreshUrl=false;status="BUFFERING";error="";if(previous>0&&!sentAdvance){a.addEventListener("loadedmetadata",()=>{try{a.currentTime=Math.min(previous,Math.max(0,a.duration-0.1));}catch{}},{once:true});}}
        if(sentAdvance&&revision!==oldRev){advance=false;if(loadedTrackId===nextId&&a.ended){try{a.currentTime=0;}catch{}}}
        if(!desired){advance=false;safePause(res.track?"PAUSED":"STOPPED");}
        else if(!advance&&a.paused&&loadedTrackId&&!refreshUrl){tryPlay();}
        if(desired&&!loadedTrackId){status="BUFFERING";}
        publish();
      }catch(e:any){
        if(disposed)return;
        const msg=e?.message||"Mất kết nối.";
        if(e instanceof MusicHttpError&&(e.status===403||e.status===401||e.status===409)){
          desired=false;lastOk=0;safePause(e.status===409?"SYNCING":"OFFLINE",msg);
        }else if(e instanceof MusicHttpError&&e.status===503){desired=false;lastOk=0;refreshUrl=true;safePause("ERROR",msg);}
        else if(!lastOk||Date.now()-lastOk>WATCHDOG){safePause("OFFLINE",msg);}
        else{error=msg;publish();}
      }finally{inFlight=false;}
    }
    controlRef.current={
      wake:()=>{void tick();},
      unlock:()=>{tryPlay(true);void tick();},
      local:(action,value)=>{void musicApi(storePath(pair!.branchId,"/local"),"POST",{...creds,action,volume:value}).then(tick).catch(e=>{error=e.message;publish();});}
    };
    const handleResume=()=>{guard();void tick();};
    const onPageHide=()=>{desired=false;a.pause();};
    window.addEventListener("focus",handleResume);window.addEventListener("online",handleResume);window.addEventListener("pagehide",onPageHide);
    document.addEventListener("visibilitychange",handleResume);
    const poll=window.setInterval(tick,TICK),watch=window.setInterval(guard,1000);
    publish();void tick();
    return()=>{
      disposed=true;desired=false;a.pause();a.removeAttribute("src");a.load();audioRef.current=null;controlRef.current=null;
      clearInterval(poll);clearInterval(watch);window.removeEventListener("focus",handleResume);window.removeEventListener("online",handleResume);window.removeEventListener("pagehide",onPageHide);document.removeEventListener("visibilitychange",handleResume);
      // If logout revoked JWT or unpaired, lease expires automatically.
      void musicApi(storePath(pair.branchId,"/release"),"POST",creds).catch(()=>{});
    };
  },[eligible,sessionUser,pair?.branchId,pair?.deviceKey]);
  if(!eligible){
    if(!canRegister||!registration?.machineCode)return null;
    return <aside className="fixed bottom-2 right-3 z-20 rounded-md border border-neutral-200 bg-white/95 px-2 py-1 text-[10px] text-neutral-500 shadow-sm" title="Mã trình duyệt trong danh sách thiết bị âm nhạc của Admin">Máy · {registration.machineCode}{registration.selected?" · Nhạc tắt":""}</aside>;
  }
  return <aside className={styles.studio+" fixed bottom-3 right-3 z-30 w-[min(360px,calc(100vw-24px))] rounded-xl border border-neutral-200 bg-white/95 px-3 py-2 text-neutral-900 shadow-lg backdrop-blur"} aria-label="Máy phát âm nhạc cửa hàng">
    <div className="flex items-center gap-2">
      <Vinyl playing={info.status==="PLAYING"} size={31}/>
      <div className="min-w-0 flex-1"><div className="truncate text-xs font-semibold">{info.title||"Âm nhạc cửa hàng"}</div><div className="truncate text-[10px] text-neutral-500">{info.artist?info.artist+" · ":""}{statusLabel(info.status)}{registration?.machineCode?" · "+registration.machineCode:""}</div></div>
      {info.status==="BLOCKED"?<button onClick={()=>controlRef.current?.unlock()} className="rounded-md bg-neutral-900 px-2 py-1.5 text-xs text-white">Bật âm thanh</button>:isAdmin(user)?<button onClick={()=>controlRef.current?.local(info.status==="PLAYING"?"PAUSE":"RESUME")} className="rounded-md border px-2 py-1 text-xs" title="Tạm dừng 10 phút / tiếp tục"><StudioIcon name={info.status==="PLAYING"?"pause":"play"} size={16}/></button>:null}
      <span className="text-[10px] tabular-nums text-neutral-600">{info.volume}%</span>{isAdmin(user)&&<><button aria-label="Giảm âm lượng" onClick={()=>controlRef.current?.local("VOLUME",Math.max(30,Math.min(75,info.volume-5)))} className="rounded-md border px-2 py-1 text-xs">−</button><button aria-label="Tăng âm lượng" onClick={()=>controlRef.current?.local("VOLUME",Math.max(30,Math.min(75,info.volume+5)))} className="rounded-md border px-2 py-1 text-xs">+</button></>}
    </div>
    {info.error&&<p className="mt-1 truncate text-[10px] text-amber-700" title={info.error}>{info.error}</p>}
  </aside>;
}
