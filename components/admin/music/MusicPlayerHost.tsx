"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { desktopDeviceInfo, getBrowserDeviceKey, getPair, isAdmin, musicApi, MusicHttpError, Pair, savePair, statusLabel, storePath, type DeviceRegistration, type StaffPlaylist } from "@/lib/music/api";

import { StudioIcon, Vinyl } from "./MusicStudioControls";
import styles from "./MusicStudio.module.css";

type Intent={revision:number;playing:boolean;volume:number;playlistId?:string|null;localControl?:boolean;staffPaused?:boolean;track:{id:string;title:string;artist:string;duration:number}|null;url:string|null;leaseMs:number};
const WATCHDOG=26000;
const TICK=1500;
const ACK_DELAY=60;
const REGISTRY_TICK=10000;
const SELECTED_DISABLED_TICK=2000;
const VOLUME_DEBOUNCE=160;
type LocalAction="PAUSE"|"RESUME"|"PLAYLIST";
function StaffPicker({playlists,loading,issue,current,busy,onClose,onSelect,onRefresh}:{playlists:StaffPlaylist[];loading:boolean;issue:string;current:string|null;busy:boolean;onClose:()=>void;onSelect:(id:string)=>void;onRefresh:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [query,setQuery]=useState("");
  useEffect(()=>{const el=dialog.current;if(!el)return;el.showModal();return()=>{if(el.open)el.close();};},[]);
  const matches=playlists.filter(p=>p.name.toLocaleLowerCase("vi").includes(query.trim().toLocaleLowerCase("vi")));
  return <dialog ref={dialog} className={styles.playlistDialog} aria-label="Playlist được Admin cấp quyền" onCancel={e=>{e.preventDefault();if(!busy)onClose();}} onClick={e=>{if(e.target===e.currentTarget&&!busy)onClose();}}>
    <div className={styles.playlistPanel}>
      <header className={styles.playlistPanelHead}><div><h2 className={styles.playlistPanelTitle}>Chọn playlist</h2><p className={styles.playlistPanelBranch}>Playlist được Admin cấp quyền</p></div><button type="button" className={styles.playlistClose} aria-label="Đóng" disabled={busy} onClick={onClose}><StudioIcon name="close" size={19}/></button></header>
      <div className={styles.playlistSearchBox}><input type="search" value={query} onChange={e=>setQuery(e.target.value)} className={styles.playlistSearch} placeholder="Tìm playlist…" aria-label="Tìm playlist"/></div>
      <div className={styles.playlistOptions}>
        {loading?<p className={styles.playlistEmpty}>Đang tải playlist…</p>:!issue&&!matches.length?<p className={styles.playlistEmpty}>{query?"Không tìm thấy playlist.":"Admin chưa cấp playlist có bài sẵn sàng."}</p>:null}
        {!loading&&matches.map(p=><button type="button" key={p.id} className={styles.playlistOption} disabled={busy} onClick={()=>onSelect(p.id)} aria-label={"Phát "+p.name}><span className={styles.playlistGlyph}><StudioIcon name="music" size={18}/></span><span className={styles.playlistOptionText}><span className={styles.playlistOptionName}>{p.name}</span>{p.id===current&&<span className={styles.playlistOptionMeta}>Hiện tại</span>}</span><StudioIcon name="play" size={18}/></button>)}
      </div>
      <footer className={styles.playlistPanelFoot}>{issue&&<p className={styles.playlistMessage} role="alert">{issue}</p>}<p className={styles.playlistMessage}>Chọn playlist sẽ phát tại máy này và chuyển sang chế độ thủ công.</p><button type="button" className={styles.playlistApply} disabled={busy||loading} onClick={onRefresh}><StudioIcon name="refresh" size={16}/>Làm mới danh sách</button></footer>
    </div>
  </dialog>;
}
export default function MusicPlayerHost({user,activeBranchId,pathname,checked}:{user:any;activeBranchId:string;pathname:string;checked:boolean}){
  const [pair,setPair]=useState<Pair|null>(null);
  const [info,setInfo]=useState<{title:string;artist:string;volume:number;status:string;error:string;ready:boolean}>({title:"",artist:"",volume:55,status:"STOPPED",error:"",ready:false});
  const [localState,setLocalState]=useState({enabled:false,playing:false,paused:false,playlistId:null as string|null});
  const [commandBusy,setCommandBusy]=useState(false),[commandError,setCommandError]=useState("");
  const [pickerOpen,setPickerOpen]=useState(false),[pickerLoading,setPickerLoading]=useState(false),[staffPlaylists,setStaffPlaylists]=useState<StaffPlaylist[]>([]);
  const pickerRequest=useRef(0);
  const audioRef=useRef<HTMLAudioElement|null>(null);
  const controlRef=useRef<{adjust:(delta:number)=>void;setVolume:(value:number)=>void;commitVolume:()=>void;localCommand:(action:LocalAction,playlistId?:string)=>Promise<void>;list:()=>Promise<StaffPlaylist[]>}|null>(null);
  const [header,setHeader]=useState<HTMLElement|null>(null);
  const [registration,setRegistration]=useState<DeviceRegistration|null>(null);
  const sessionUser=String(user?.id||user?.sub||"");
  const desktopRoute=Boolean(pathname&&!pathname.startsWith("/mobile")&&!pathname.startsWith("/login")&&!pathname.includes("/mobile/"));
  const canRegister=Boolean(checked&&sessionUser&&desktopRoute);
  // The audio host stays mounted across POS routes. Only its presentation is
  // portalled into the desktop header so it never covers checkout controls.
  useEffect(()=>{
    if(!canRegister){setHeader(null);return;}
    let target:HTMLElement|null=null;
    const find=()=>{if(target?.isConnected)return;target=document.getElementById("ops-music-player-host");setHeader(target);};
    find();
    const observer=new MutationObserver(find);
    observer.observe(document.body,{childList:true,subtree:true});
    return()=>observer.disconnect();
  },[canRegister,pathname]);
  // Keep registering even when a branch is disabled or this is NOT the chosen computer.
  // No branch or staff identity is accepted from the browser request.
  useEffect(()=>{
    setPair(null);setRegistration(null);
    if(!canRegister)return;
    const client=desktopDeviceInfo(),key=getBrowserDeviceKey();
    if(!client||!key)return;
    let disposed=false,inFlight=false,selectedDisabled=false,lastRegistryAt=0;
    const choosePair=(p:Pair|null)=>setPair(previous=>previous?.branchId===p?.branchId&&previous?.deviceKey===p?.deviceKey?previous:p);
    const sync=async()=>{
      if(disposed||inFlight)return;
      inFlight=true;lastRegistryAt=Date.now();
      try{
        const reg=await musicApi<DeviceRegistration>("/devices/heartbeat","POST",{deviceKey:key,...client});
        if(disposed)return;
        setRegistration(reg);
        selectedDisabled=reg.selected&&!reg.enabled;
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
        if(e instanceof MusicHttpError&&(e.status===401||e.status===403)){selectedDisabled=false;choosePair(null);setRegistration(null);}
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
    const fastTimer=window.setInterval(()=>{if(selectedDisabled&&Date.now()-lastRegistryAt>=SELECTED_DISABLED_TICK-100)wake();},SELECTED_DISABLED_TICK);
    window.addEventListener("focus",wake);window.addEventListener("online",wake);
    document.addEventListener("visibilitychange",wake);
    return()=>{disposed=true;clearInterval(timer);clearInterval(fastTimer);window.removeEventListener("focus",wake);window.removeEventListener("online",wake);document.removeEventListener("visibilitychange",wake);};
  },[canRegister,sessionUser,activeBranchId]);
  const eligible=Boolean(canRegister&&pair&&(isAdmin(user)||activeBranchId===pair.branchId||(!activeBranchId&&registration?.branchId===pair.branchId)));
  useEffect(()=>{
    if(!eligible||!pair)return;
    const a=new Audio();a.preload="auto";audioRef.current=a;
    const leaseId=crypto.randomUUID();
    let disposed=false,inFlight=false,lastOk=0,revision=-1,loadedTrackId="",status="STOPPED",error="",desired=false,advance=false,refreshUrl=false,volume=55,title="",artist="",lastPos=0,lastProgress=0;
    const creds={deviceKey:pair.deviceKey,leaseId};
    let localControl=false,staffPaused=false,localPlaylistId:string|null=null,localInFlight=false,localPendingRevision:number|null=null,localRefresh=false;
    setLocalState({enabled:false,playing:false,paused:false,playlistId:null});setCommandBusy(false);setCommandError("");setPickerOpen(false);setStaffPlaylists([]);pickerRequest.current++;
    let playPending=false,sourceEpoch=0,serverVolume=55,volumeEpoch=0,queuedVolume:number|null=null,sendingVolume=false,volumeError="";
    let volumeTimer:ReturnType<typeof setTimeout>|null=null;
    let ackTimer:ReturnType<typeof setTimeout>|null=null;
    let lastSentSignature="";
    // Send an extra heartbeat when the actual player state changes. The
    // server only acknowledges the revision it sent, not the older request.
    // Do not send continuously changing positions or loop on failed media URLs.
    const signature=()=>JSON.stringify([revision,loadedTrackId,status,advance]);
    function queueAck(){
      if(disposed||inFlight||!leaseFresh()||revision<0||refreshUrl||ackTimer!==null||lastSentSignature===signature())return;
      ackTimer=setTimeout(()=>{
        ackTimer=null;
        if(!disposed&&!inFlight&&leaseFresh()&&!refreshUrl&&lastSentSignature!==signature())void tick();
      },ACK_DELAY);
    }
    const leaseFresh=()=>Boolean(lastOk&&Date.now()-lastOk<=WATCHDOG);
    const publish=()=>{if(!disposed){
      setInfo({title,artist,volume,status,error:volumeError||error,ready:leaseFresh()});
      setLocalState({enabled:localControl&&leaseFresh(),playing:desired,paused:staffPaused,playlistId:localPlaylistId});
    }};
    async function localCommand(action:LocalAction,playlistId?:string){
      if(disposed||!localControl||!leaseFresh()||localInFlight||localPendingRevision!==null)return;
      localInFlight=true;setCommandBusy(true);setCommandError("");
      try{
        const result=await musicApi<{ok:boolean;revision:number}>(storePath(pair!.branchId,"/local"),"POST",{...creds,action,...(playlistId?{playlistId}:{})});
        if(disposed)return;
        localPendingRevision=result.revision;
        if(action==="PLAYLIST"){setPickerOpen(false);pickerRequest.current++;}
        localRefresh=true;
      }catch(e:any){if(!disposed){setCommandError(e?.message||"Không gửi được lệnh.");setCommandBusy(false);}}
      finally{localInFlight=false;if(!disposed&&!inFlight&&localRefresh){localRefresh=false;void tick();}}
    }
    async function list(){
      if(disposed||!localControl||!leaseFresh())throw Error("Máy phát chưa kết nối.");
      const r=await musicApi<{playlists:StaffPlaylist[]}>(storePath(pair!.branchId,"/local"),"POST",{...creds,action:"PLAYLISTS"});
      if(disposed)throw Error("Máy phát đã đổi.");
      return r.playlists;
    }
    function applyVolume(target:number){
      try{a.volume=Math.max(0,Math.min(1,target/100));}catch{}
      volume=Math.round(a.volume*100);
      if(volume!==target)volumeError="Trình duyệt không áp dụng được âm lượng yêu cầu.";
    }
    function clearVolumeTimer(){
      if(volumeTimer!==null){clearTimeout(volumeTimer);volumeTimer=null;}
    }
    async function flushVolume(){
      if(disposed||sendingVolume||queuedVolume===null)return;
      sendingVolume=true;
      while(!disposed&&queuedVolume!==null&&volumeTimer===null){
        if(!leaseFresh()){
          queuedVolume=null;volumeError="Mất kết nối điều khiển.";applyVolume(serverVolume);publish();break;
        }
        const target=queuedVolume;queuedVolume=null;
        try{
          const result=await musicApi<{ok:boolean;volume?:number}>(storePath(pair!.branchId,"/local"),"POST",{...creds,action:"VOLUME",volume:target});
          if(disposed)return;
          serverVolume=result.volume??target;volumeError="";
          // Never overwrite a newer slider position while a request is pending.
          if(queuedVolume===null)applyVolume(serverVolume);
        }catch(e:any){
          if(disposed)return;
          clearVolumeTimer();queuedVolume=null;volumeError=e?.message||"Chưa lưu được âm lượng.";applyVolume(serverVolume);
        }
        volumeEpoch++;publish();
      }
      sendingVolume=false;
      if(!disposed&&queuedVolume===null)void tick();
    }
    function commitVolume(){
      clearVolumeTimer();void flushVolume();
    }
    function setVolume(value:number,immediate=false){
      if(disposed||!leaseFresh()||!Number.isFinite(value))return;
      const target=Math.max(0,Math.min(100,Math.round(value)));
      volumeEpoch++;queuedVolume=target;volumeError="";applyVolume(target);publish();
      clearVolumeTimer();
      if(immediate)void flushVolume();
      else volumeTimer=setTimeout(()=>{volumeTimer=null;void flushVolume();},VOLUME_DEBOUNCE);
    }
    function adjust(delta:number){
      setVolume((queuedVolume??volume)+delta,true);
    }
    function safePause(next:string,message=""){
      a.pause();status=next;error=message;publish();queueAck();
    }
    function tryPlay(){
      if(disposed||playPending||!desired||!a.src||!a.paused||!leaseFresh())return;
      const epoch=sourceEpoch;playPending=true;
      // First attempt automatically; retry on ordinary app interaction and
      // recurring ticks. Browsers can still reject audible autoplay.
      void a.play().then(()=>{
        if(disposed||epoch!==sourceEpoch)return;
        if(!desired||!leaseFresh()){a.pause();return;}
        status="PLAYING";error="";publish();queueAck();
      }).catch((e:any)=>{
        if(disposed||epoch!==sourceEpoch||!desired||e?.name==="AbortError")return;
        status=e?.name==="NotAllowedError"?"BLOCKED":"ERROR";
        error=status==="BLOCKED"?"Trình duyệt đang chặn tự phát. Nhạc tự chạy khi nhân viên thao tác trên Operations.":"Không mở được âm thanh ("+(e?.name||"không rõ")+").";
        if(status==="ERROR")refreshUrl=true;publish();queueAck();
      }).finally(()=>{if(epoch===sourceEpoch)playPending=false;});
    }
    function onGesture(event:Event){
      if(event.isTrusted&&desired&&a.paused&&!advance&&!refreshUrl)tryPlay();
    }
    function onPlaying(){if(!desired||Date.now()-lastOk>WATCHDOG){a.pause();return;}status="PLAYING";error="";lastProgress=Date.now();publish();queueAck();}
    function onWaiting(){if(desired&&status!=="BLOCKED"){status="BUFFERING";publish();queueAck();}}
    function onEnded(){advance=true;status="BUFFERING";publish();void tick();}
    function onError(){if(!a.getAttribute("src"))return;refreshUrl=true;status="ERROR";error="Không đọc được bài hát. Kiểm tra file hoặc mạng.";publish();}
    function onTime(){if(Math.abs(a.currentTime-lastPos)>0.05){lastProgress=Date.now();lastPos=a.currentTime;}guard();}
    function guard(){
      if(!a.paused&&(!desired||!lastOk||Date.now()-lastOk>WATCHDOG))safePause("OFFLINE","Mất kết nối điều khiển.");
      else if(!leaseFresh()&&lastOk){lastOk=0;localPendingRevision=null;if(!disposed)setCommandBusy(false);publish();}
      else if(desired&&!a.paused&&!a.ended&&lastProgress&&Date.now()-lastProgress>5000&&status==="PLAYING"){status="BUFFERING";publish();}
    }
    a.addEventListener("playing",onPlaying);a.addEventListener("waiting",onWaiting);a.addEventListener("stalled",onWaiting);
    a.addEventListener("ended",onEnded);a.addEventListener("error",onError);a.addEventListener("timeupdate",onTime);
    async function tick(){
      if(disposed||inFlight)return;
      inFlight=true;
      const sentAdvance=advance;const started=Date.now();const sentVolumeEpoch=volumeEpoch;
      let accepted=false;
      try{
        guard();
        lastSentSignature=signature();
        const res=await musicApi<Intent>(storePath(pair!.branchId,"/tick"),"POST",{...creds,revision,loadedTrackId:loadedTrackId||null,status,position:a.currentTime||0,error:volumeError||error,advance:sentAdvance,refreshUrl});
        if(disposed){void musicApi(storePath(pair!.branchId,"/release"),"POST",creds).catch(()=>{});return;}
        if(Date.now()-started>WATCHDOG){desired=false;lastOk=0;safePause("OFFLINE","Phản hồi quá chậm.");return;}
        const oldRev=revision; lastOk=started;revision=res.revision;desired=res.playing;
        localControl=res.localControl===true;staffPaused=res.staffPaused===true;localPlaylistId=res.playlistId||null;
        if(localPendingRevision!==null&&revision>=localPendingRevision){localPendingRevision=null;setCommandBusy(false);}
        if(sentVolumeEpoch===volumeEpoch&&!sendingVolume&&queuedVolume===null){
          serverVolume=res.volume;volumeError="";applyVolume(serverVolume);
        }
        title=res.track?.title||"";artist=res.track?.artist||"";
        const nextId=res.track?.id||"";
        if(nextId!==loadedTrackId){
          sourceEpoch++;playPending=false;a.pause();a.removeAttribute("src");a.load();loadedTrackId="";status="STOPPED";error="";
        }
        if(res.url&&nextId){const previous=loadedTrackId===nextId?a.currentTime:0;sourceEpoch++;playPending=false;a.src=res.url;loadedTrackId=nextId;refreshUrl=false;status="BUFFERING";error="";if(previous>0&&!sentAdvance){a.addEventListener("loadedmetadata",()=>{try{a.currentTime=Math.min(previous,Math.max(0,a.duration-0.1));}catch{}},{once:true});}}
        if(sentAdvance&&revision!==oldRev){advance=false;if(loadedTrackId===nextId&&a.ended){try{a.currentTime=0;}catch{}}}
        if(!desired){advance=false;safePause(res.track?"PAUSED":"STOPPED");}
        else if(!advance&&a.paused&&loadedTrackId&&!refreshUrl){tryPlay();}
        if(desired&&!loadedTrackId){status="BUFFERING";}
        accepted=true;publish();
      }catch(e:any){
        if(disposed)return;
        const msg=e?.message||"Mất kết nối.";
        if(e instanceof MusicHttpError&&(e.status===403||e.status===401||e.status===409)){
          desired=false;lastOk=0;localPendingRevision=null;setCommandBusy(false);safePause(e.status===409?"SYNCING":"OFFLINE",msg);
        }else if(e instanceof MusicHttpError&&e.status===503){desired=false;lastOk=0;refreshUrl=true;safePause("ERROR",msg);}
        else if(!lastOk||Date.now()-lastOk>WATCHDOG){safePause("OFFLINE",msg);}
        else{error=msg;publish();}
      }finally{inFlight=false;if(!disposed&&localRefresh){localRefresh=false;void tick();}else if(accepted)queueAck();}
    }
    controlRef.current={adjust,setVolume,commitVolume,localCommand,list};
    // Capture trusted gestures before navigation or a form submit destroys
    // the activation. Don't consume clicks or create a synthetic gesture.
    document.addEventListener("click",onGesture,true);
    document.addEventListener("pointerup",onGesture,true);
    document.addEventListener("keydown",onGesture,true);
    const handleResume=()=>{guard();void tick();};
    const onPageHide=()=>{desired=false;a.pause();};
    window.addEventListener("focus",handleResume);window.addEventListener("online",handleResume);window.addEventListener("pagehide",onPageHide);
    document.addEventListener("visibilitychange",handleResume);
    const poll=window.setInterval(tick,TICK),watch=window.setInterval(guard,1000);
    publish();void tick();
    return()=>{
      disposed=true;pickerRequest.current++;setPickerOpen(false);setCommandBusy(false);setLocalState({enabled:false,playing:false,paused:false,playlistId:null});clearVolumeTimer();if(ackTimer!==null)clearTimeout(ackTimer);desired=false;a.pause();a.removeAttribute("src");a.load();audioRef.current=null;controlRef.current=null;
      clearInterval(poll);clearInterval(watch);document.removeEventListener("click",onGesture,true);document.removeEventListener("pointerup",onGesture,true);document.removeEventListener("keydown",onGesture,true);window.removeEventListener("focus",handleResume);window.removeEventListener("online",handleResume);window.removeEventListener("pagehide",onPageHide);document.removeEventListener("visibilitychange",handleResume);
      // If logout revoked JWT or unpaired, lease expires automatically.
      void musicApi(storePath(pair.branchId,"/release"),"POST",creds).catch(()=>{});
    };
  },[eligible,sessionUser,pair?.branchId,pair?.deviceKey]);
  async function openPicker(){
    const control=controlRef.current;
    if(!control||!localState.enabled)return;
    const sequence=++pickerRequest.current;
    setPickerOpen(true);setPickerLoading(true);setCommandError("");setStaffPlaylists([]);
    try{const choices=await control.list();if(sequence===pickerRequest.current&&controlRef.current===control)setStaffPlaylists(choices);}
    catch(e:any){if(sequence===pickerRequest.current)setCommandError(e?.message||"Không tải được playlist.");}
    finally{if(sequence===pickerRequest.current)setPickerLoading(false);}
  }
  const closePicker=()=>{pickerRequest.current++;setPickerOpen(false);setCommandError("");};
  if(!header?.isConnected||!canRegister)return null;
  if(!eligible){
    if(!registration?.machineCode)return null;
    return createPortal(<aside className={styles.machineBadge} title="Mã trình duyệt trong danh sách thiết bị âm nhạc của Admin">Máy · {registration.machineCode}{registration.selected?" · Nhạc tắt":""}</aside>,header);
  }
  return createPortal(<aside className={styles.studio+" "+styles.headerPlayer} aria-label="Máy phát âm nhạc cửa hàng">
    <Vinyl playing={info.status==="PLAYING"} size={29}/>
    <div className={styles.headerPlayerText}>
      <div className={styles.headerTrack} title={info.title||"Âm nhạc cửa hàng"}>{info.title||"Âm nhạc cửa hàng"}</div>
      <div className={styles.headerStatus} title={commandError||info.error||statusLabel(info.status)}>{statusLabel(info.status)}{registration?.machineCode?" · "+registration.machineCode:""}</div>
      {(commandError||info.error)&&!pickerOpen&&<span className={styles.headerError} role="status" title={commandError||info.error}>{commandError||info.error}</span>}
    </div>
    {localState.enabled&&<div className={styles.headerLocalControls}>
      <button type="button" className={styles.headerLocalPlay} disabled={commandBusy||(!localState.playing&&!localState.paused)} aria-label={localState.playing?"Tạm dừng nhạc":"Phát lại nhạc"} title={localState.playing?"Tạm dừng nhạc":"Phát lại nhạc đã tạm dừng"} onClick={()=>void controlRef.current?.localCommand(localState.playing?"PAUSE":"RESUME")}><StudioIcon name={localState.playing?"pause":"play"} size={15}/></button>
      <button type="button" className={styles.headerLocalPicker} disabled={commandBusy} aria-label="Chọn playlist được cấp" title="Chọn playlist được Admin cấp" onClick={()=>void openPicker()}><StudioIcon name="music" size={15}/></button>
    </div>}
    <div className={styles.headerVolume} aria-label="Âm lượng máy phát">
      <div className={styles.headerVolumeButtons}>
        <button type="button" disabled={!info.ready||info.volume===0} aria-label="Giảm âm lượng" title="Giảm âm lượng 5%" onClick={()=>controlRef.current?.adjust(-5)}>−</button>
        <span className={styles.headerVolumeValue}>{info.volume}%</span>
        <button type="button" disabled={!info.ready||info.volume===100} aria-label="Tăng âm lượng" title="Tăng âm lượng 5%" onClick={()=>controlRef.current?.adjust(5)}>+</button>
      </div>
      <input type="range" className={styles.headerVolumeSlider} min={0} max={100} step={1} value={info.volume} disabled={!info.ready}
        aria-label="Âm lượng máy phát" aria-valuetext={info.volume+"%"} title={info.volume+"%"}
        onChange={e=>controlRef.current?.setVolume(e.currentTarget.valueAsNumber)}
        onPointerUp={()=>controlRef.current?.commitVolume()}
        onPointerCancel={()=>controlRef.current?.commitVolume()}
        onKeyUp={()=>controlRef.current?.commitVolume()}
        onBlur={()=>controlRef.current?.commitVolume()}
      />
    </div>
    {pickerOpen&&localState.enabled&&<StaffPicker playlists={staffPlaylists} loading={pickerLoading} issue={commandError} current={localState.playlistId} busy={commandBusy} onClose={closePicker} onSelect={id=>void controlRef.current?.localCommand("PLAYLIST",id)} onRefresh={()=>void openPicker()}/>}
  </aside>,header);
}
