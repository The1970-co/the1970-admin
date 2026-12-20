"use client";
import { useEffect, useRef, useState } from "react";
import { getPair, isAdmin, musicApi, MusicHttpError, PAIR_EVENT, Pair, statusLabel, storePath } from "@/lib/music/api";

type Intent={revision:number;playing:boolean;volume:number;track:{id:string;title:string;artist:string;duration:number}|null;url:string|null;leaseMs:number};
const WATCHDOG=26000;
const TICK=10000;
export default function MusicPlayerHost({user,activeBranchId,pathname,checked}:{user:any;activeBranchId:string;pathname:string;checked:boolean}){
  const [pair,setPair]=useState<Pair|null>(null);
  const [info,setInfo]=useState<{title:string;artist:string;volume:number;status:string;error:string}>({title:"",artist:"",volume:55,status:"STOPPED",error:""});
  const audioRef=useRef<HTMLAudioElement|null>(null);
  const controlRef=useRef<{wake:()=>void;unlock:()=>void;local:(a:string,v?:number)=>void}|null>(null);
  useEffect(()=>{
    const update=()=>setPair(getPair());
    update();window.addEventListener(PAIR_EVENT,update);window.addEventListener("storage",update);
    return()=>{window.removeEventListener(PAIR_EVENT,update);window.removeEventListener("storage",update);};
  },[]);
  const sessionUser=String(user?.id||user?.sub||"");
  const eligible=Boolean(checked&&sessionUser&&pair&&pathname&&!pathname.startsWith("/mobile")&&!pathname.startsWith("/login")&&(isAdmin(user)||activeBranchId===pair?.branchId));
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
      void a.play().then(()=>{if(disposed)return;if(!desired||Date.now()-lastOk>WATCHDOG){a.pause();return;}status="PLAYING";error="";publish();}).catch((e:any)=>{if(disposed||!desired)return;status=e?.name==="NotAllowedError"?"BLOCKED":"ERROR";error=status==="BLOCKED"?"Bấm Bật âm thanh một lần để trình duyệt cho phép phát.":"Không mở được âm thanh.";publish();});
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
      const sentAdvance=advance;
      try{
        guard();
        const res=await musicApi<Intent>(storePath(pair!.branchId,"/tick"),"POST",{...creds,revision,loadedTrackId:loadedTrackId||null,status,position:a.currentTime||0,error,advance:sentAdvance,refreshUrl});
        if(disposed){void musicApi(storePath(pair!.branchId,"/release"),"POST",creds).catch(()=>{});return;}
        const oldRev=revision; lastOk=Date.now();revision=res.revision;desired=res.playing;volume=res.volume;a.volume=volume/100;
        title=res.track?.title||"";artist=res.track?.artist||"";
        const nextId=res.track?.id||"";
        if(nextId!==loadedTrackId){
          a.pause();a.removeAttribute("src");a.load();loadedTrackId="";status="STOPPED";error="";
        }
        if(res.url&&nextId){const previous=loadedTrackId===nextId?a.currentTime:0;a.src=res.url;loadedTrackId=nextId;refreshUrl=false;status="BUFFERING";error="";if(previous>0&&!sentAdvance){a.addEventListener("loadedmetadata",()=>{try{a.currentTime=Math.min(previous,Math.max(0,a.duration-0.1));}catch{}},{once:true});}}
        if(sentAdvance&&revision!==oldRev){advance=false;if(loadedTrackId===nextId&&a.ended){try{a.currentTime=0;}catch{}}}
        if(!desired){advance=false;safePause(res.track?"PAUSED":"STOPPED");}
        else if(!advance&&a.paused&&loadedTrackId){tryPlay();}
        if(desired&&!loadedTrackId){status="BUFFERING";}
        publish();
      }catch(e:any){
        if(disposed)return;
        const msg=e?.message||"Mất kết nối.";
        if(e instanceof MusicHttpError&&(e.status===403||e.status===401||e.status===409)){
          desired=false;lastOk=0;safePause(e.status===409?"SYNCING":"OFFLINE",msg);
        }else if(!lastOk||Date.now()-lastOk>WATCHDOG){safePause("OFFLINE",msg);}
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
  if(!eligible)return null;
  return <aside className="fixed bottom-3 right-3 z-30 w-[min(360px,calc(100vw-24px))] rounded-xl border border-neutral-200 bg-white/95 px-3 py-2 text-neutral-900 shadow-lg backdrop-blur" aria-label="Máy phát âm nhạc cửa hàng">
    <div className="flex items-center gap-2">
      <span className={"flex h-8 w-8 items-center justify-center rounded-lg bg-neutral-100 text-lg "+(info.status==="PLAYING"?"text-emerald-600":"text-neutral-500")}>♫</span>
      <div className="min-w-0 flex-1"><div className="truncate text-xs font-semibold">{info.title||"Âm nhạc cửa hàng"}</div><div className="truncate text-[10px] text-neutral-500">{info.artist?info.artist+" · ":""}{statusLabel(info.status)}</div></div>
      {info.status==="BLOCKED"?<button onClick={()=>controlRef.current?.unlock()} className="rounded-md bg-neutral-900 px-2 py-1.5 text-xs text-white">Bật âm thanh</button>:<button onClick={()=>controlRef.current?.local(info.status==="PLAYING"?"PAUSE":"RESUME")} className="rounded-md border px-2 py-1 text-xs" title="Tạm dừng 10 phút / tiếp tục">{info.status==="PLAYING"?"Ⅱ":"▶"}</button>}
      <button aria-label="Giảm âm lượng" onClick={()=>controlRef.current?.local("VOLUME",Math.max(30,Math.min(75,info.volume-5)))} className="rounded-md border px-2 py-1 text-xs">−</button><span className="text-[10px] tabular-nums">{info.volume}%</span><button aria-label="Tăng âm lượng" onClick={()=>controlRef.current?.local("VOLUME",Math.max(30,Math.min(75,info.volume+5)))} className="rounded-md border px-2 py-1 text-xs">+</button>
    </div>
    {info.error&&<p className="mt-1 truncate text-[10px] text-amber-700" title={info.error}>{info.error}</p>}
  </aside>;
}
