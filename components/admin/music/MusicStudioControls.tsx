"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { statusLabel, type Store } from "@/lib/music/api";
import styles from "./MusicStudio.module.css";

type IconName="play"|"pause"|"previous"|"next"|"auto"|"volume"|"music"|"chevron"|"check"|"heart"|"upload"|"close"|"refresh"|"speaker";
export function StudioIcon({name,size=18,filled=false}:{name:IconName;size?:number;filled?:boolean}){
  return <svg className={styles.icon} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {name==="play"&&<path d="M8 5.5 19 12 8 18.5Z" fill="currentColor" stroke="none"/>}
    {name==="pause"&&<><rect x="7" y="5" width="3.5" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="3.5" height="14" rx="1" fill="currentColor" stroke="none"/></>}
    {name==="previous"&&<><rect x="4.5" y="5" width="2.3" height="14" rx="1" fill="currentColor" stroke="none"/><path d="M19 5.5 8 12 19 18.5Z" fill="currentColor" stroke="none"/></>}
    {name==="next"&&<><rect x="17.2" y="5" width="2.3" height="14" rx="1" fill="currentColor" stroke="none"/><path d="M5 5.5 16 12 5 18.5Z" fill="currentColor" stroke="none"/></>}
    {name==="auto"&&<><path d="M5 8h12l-3-3m3 3-3 3M19 16H7l3 3m-3-3 3-3"/><path d="M5 8v3m14 5v-3"/></>}
    {name==="volume"&&<><path d="M4 10v4h4l5 4V6l-5 4H4Z"/><path d="M16 9a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10"/></>}
    {name==="music"&&<><path d="M9 18V5l11-2v13M9 9l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="17" cy="16" rx="3" ry="2.5"/></>}
    {name==="chevron"&&<path d="m9 6 6 6-6 6"/>}
    {name==="check"&&<path d="m5 12 4 4L19 6"/>}
    {name==="heart"&&<path d="M20.4 5.6c-2-2-5.1-1.8-7.1.3L12 7.2l-1.3-1.3a5 5 0 0 0-7.1 7.1L12 21l8.4-8a5 5 0 0 0 0-7.4Z" fill={filled?"currentColor":"none"}/>}
    {name==="upload"&&<><path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/></>}
    {name==="close"&&<path d="m6 6 12 12M18 6 6 18"/>}
    {name==="refresh"&&<><path d="M20 11a8 8 0 1 0-2 6m2-13v7h-7"/></>}
    {name==="speaker"&&<><rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="14" r="4"/><circle cx="12" cy="7" r="1"/></>}
  </svg>;
}
export function Vinyl({playing=false,size=32}:{playing?:boolean;size?:number}){
  return <span aria-hidden="true" className={styles.vinyl+(playing?" "+styles.spin:"")} style={{"--vinyl-size":size+"px"} as CSSProperties}/>;
}
export function StudioStatus({status}:{status:string}){
  return <span className={styles.status} data-playing={status==="PLAYING"}><span className={styles.statusDot}/>{statusLabel(status)||"—"}</span>;
}
export function PowerSwitch({enabled,disabled=false,onChange,label,pending}:{enabled:boolean;disabled?:boolean;onChange:()=>void;label:string;pending?:boolean}){
  const sending=pending!==undefined;
  return <button type="button" role="switch" aria-checked={enabled} aria-label={label} aria-busy={sending} data-pending={sending} className={styles.power} disabled={disabled||sending} onClick={onChange}>
    <span>{sending?(pending?"Đang bật…":"Đang tắt…"):(enabled?"Đang bật":"Đang tắt")}</span><span aria-hidden="true" className={styles.switchTrack} data-on={pending??enabled}><span className={styles.switchThumb}/></span>
  </button>;
}
export function requestedPlaying(s:Store){
  return !s.staffPaused&&(s.mode==="MANUAL"?Boolean(s.manualPlaylistId&&s.manualPlaying):s.desiredPlaying);
}
export function TransportControls({playing,auto,disabled=false,playDisabled=false,onCommand}:{playing:boolean;auto:boolean;disabled?:boolean;playDisabled?:boolean;onCommand:(action:string)=>void}){
  return <div className={styles.transport}>
    <button type="button" className={styles.transportButton} disabled={disabled} aria-label="Bài trước" title="Bài trước" onClick={()=>onCommand("PREVIOUS")}><StudioIcon name="previous" size={23}/></button>
    <button type="button" className={styles.playButton} disabled={disabled||playDisabled} aria-label={playing?"Tạm dừng":"Phát"} title={playing?"Tạm dừng":"Phát"} onClick={()=>onCommand(playing?"PAUSE":"PLAY")}><StudioIcon name={playing?"pause":"play"} size={25}/></button>
    <button type="button" className={styles.transportButton} disabled={disabled} aria-label="Bài tiếp" title="Bài tiếp" onClick={()=>onCommand("NEXT")}><StudioIcon name="next" size={23}/></button>
    <button type="button" className={styles.autoButton+(auto?" "+styles.autoActive:"")} disabled={disabled} aria-pressed={auto} title="Phát theo lịch" onClick={()=>onCommand("AUTO")}><StudioIcon name="auto" size={15}/>Auto</button>
  </div>;
}
export function VolumeReadout({value}:{value:number}){
  return <span className={styles.volumeReadout} aria-label={"Âm lượng "+value+" phần trăm"}><StudioIcon name="volume" size={14}/>{value}%</span>;
}
export function VolumeControl({committed,disabled=false,onSave}:{committed:number;disabled?:boolean;onSave:(value:number)=>Promise<unknown>}){
  const [value,setValue]=useState(committed),[feedback,setFeedback]=useState("");
  const latest=useRef(committed),pending=useRef<number|null>(null),saving=useRef(false),mounted=useRef(true),timer=useRef<ReturnType<typeof setTimeout>|null>(null),save=useRef(onSave);
  save.current=onSave;latest.current=committed;
  useEffect(()=>{if(!saving.current&&pending.current===null)setValue(committed);},[committed]);
  async function flush(){
    if(timer.current!==null){clearTimeout(timer.current);timer.current=null;}
    if(saving.current||pending.current===null)return;
    saving.current=true;
    while(pending.current!==null){
      const target=pending.current;pending.current=null;
      if(mounted.current)setFeedback("Đang gửi…");
      try{
        await save.current(target);
        if(mounted.current&&pending.current===null){setValue(target);setFeedback("");}
      }catch(e){
        if(mounted.current&&pending.current===null){
          setValue(latest.current);
          setFeedback(e instanceof Error?e.message:"Không gửi được âm lượng. Thử lại.");
        }
      }
    }
    saving.current=false;
  }
  useEffect(()=>{
    mounted.current=true;
    return()=>{mounted.current=false;if(timer.current!==null)clearTimeout(timer.current);void flush();};
  },[]);
  function change(target:number){
    setValue(target);pending.current=target;setFeedback("Đang gửi…");
    if(timer.current!==null)clearTimeout(timer.current);
    timer.current=setTimeout(()=>void flush(),350);
  }
  return <div>
    <div className={styles.volumeLine}>
      <StudioIcon name="volume" size={18}/>
      <input aria-label="Âm lượng" type="range" min={0} max={100} value={value} disabled={disabled} style={{"--volume":value+"%"} as CSSProperties} onChange={e=>change(Number(e.target.value))} onPointerUp={()=>void flush()} onBlur={()=>void flush()} onKeyUp={()=>void flush()}/>
      <span className={styles.volumeValue}>{value}%</span>
    </div>
    {feedback&&<p className={styles.volumeFeedback} role="status">{feedback}</p>}
  </div>;
}
export function StudioProgress({store,valid=true}:{store:Store;valid?:boolean}){
  const p=valid&&store.track?.duration?Math.max(0,Math.min(100,100*store.position/store.track.duration)):0;
  return <div className={styles.progress} aria-hidden="true"><div className={styles.progressFill} style={{width:p+"%"}}/></div>;
}
