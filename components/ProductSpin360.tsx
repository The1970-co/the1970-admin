"use client";

import {useEffect, useId, useRef, useState, type PointerEvent} from "react";
import {createPortal} from "react-dom";

export type Spin360 = {
  frameUrls: string[];
  enabled: boolean;
  autoplay: boolean;
  manual: boolean;
  autoZoom: boolean;
  durationMs: number;
};

export function hasSpin360(spin?: Spin360 | null) {
  return spin?.enabled === true && Array.isArray(spin.frameUrls) && spin.frameUrls.length >= 2;
}

export default function ProductSpin360({spin, name, compact = false, label, className = ""}: {spin?: Spin360 | null; name: string; compact?: boolean; label?: string; className?: string}) {
  const [open,setOpen] = useState(false);
  if (!hasSpin360(spin) || !spin) return null;
  return <>
    <button type="button" className={`t1970-spin-trigger ${compact ? "t1970-spin-compact" : ""} ${className}`} aria-label={label || `Xem 360° ${name}`} title={label || "Xem 360°"} onClick={e=>{e.preventDefault();e.stopPropagation();setOpen(true);}}
      style={{display:"inline-flex",alignItems:"center",justifyContent:"center",gap:4,minHeight:36,padding:compact?"0 5px":"0 12px",background:"rgba(255,255,255,.84)",color:"#1f1d1a",border:"1px solid rgba(31,29,26,.13)",fontFamily:"Arial,sans-serif",fontSize:compact?11:12,cursor:"pointer",whiteSpace:"nowrap",lineHeight:1}}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M20 8a9 9 0 1 0 1 8M20 3v5h-5" strokeLinecap="round" strokeLinejoin="round"/><path d="M4 16l-1 5 5-1" strokeLinecap="round" strokeLinejoin="round"/></svg>{label || (compact?"360°":"Xem 360°")}
    </button>
    {open && typeof document !== "undefined" ? createPortal(<SpinDialog spin={spin} name={name} onClose={()=>setOpen(false)}/>,document.body):null}
  </>;
}

function SpinDialog({spin,name,onClose}:{spin:Spin360;name:string;onClose:()=>void}) {
  const id=useId();
  const dialog=useRef<HTMLDialogElement>(null);
  const opener=useRef<HTMLElement|null>(null);
  const [loaded,setLoaded]=useState<string[]>([]);
  const [processed,setProcessed]=useState(0);
  const [index,setIndex]=useState(0);
  const [playing,setPlaying]=useState(false);
  const [zoom,setZoom]=useState(1);
  const [autoZoom,setAutoZoom]=useState(spin.autoZoom);
  const [phase,setPhase]=useState(0);
  const drag=useRef<{id:number;x:number;index:number;width:number}|null>(null);
  const duration=Math.max(3000,Math.min(20000,Number(spin.durationMs)||8000));
  const urls=spin.frameUrls;
  const ready=processed===urls.length;
  const count=loaded.length;
  const wrap=(n:number)=>count?((n%count)+count)%count:0;

  useEffect(()=>{
    opener.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const el=dialog.current;
    const prev=document.body.style.overflow;
    document.body.style.overflow="hidden";
    el?.showModal();
    return ()=>{document.body.style.overflow=prev;el?.close();opener.current?.focus();};
  },[]);

  useEffect(()=>{
    let active=true, next=0, done=0;
    const results:(string|null)[]=Array(urls.length).fill(null);
    const pending=new Set<HTMLImageElement>();
    // Only request the images after the user opens the viewer. Limit concurrent downloads.
    const worker=async()=>{
      while(active && next<urls.length){
        const i=next++;
        const image=new Image();pending.add(image);
        const ok=await new Promise<boolean>(resolve=>{
          image.onload=()=>resolve(true);image.onerror=()=>resolve(false);image.src=urls[i];
        });
        pending.delete(image);
        if(!active)return;
        if(ok)results[i]=urls[i];
        done++;
        setProcessed(done);
        if(done===urls.length){setLoaded(results.filter((v):v is string=>!!v));}
        else if(i===0 && ok)setLoaded([urls[0]]);
      }
    };
    void Promise.all(Array.from({length:Math.min(4,urls.length)},()=>worker()));
    return ()=>{active=false;for(const image of pending){image.onload=null;image.onerror=null;image.src="";}};
  },[urls]);

  useEffect(()=>{
    if(ready && count>1 && spin.autoplay && !window.matchMedia("(prefers-reduced-motion: reduce)").matches)setPlaying(true);
  },[ready,count,spin.autoplay]);

  useEffect(()=>{
    if(!playing || !ready || count<2)return;
    const ms=duration/count;
    const tick=window.setInterval(()=>{if(!document.hidden){setIndex(i=>(i+1)%count);setPhase(p=>(p+1/count)%1);}},ms);
    return ()=>window.clearInterval(tick);
  },[playing,ready,count,duration]);

  function step(delta:number){setPlaying(false);setIndex(i=>wrap(i+delta));}
  function start(e:PointerEvent<HTMLDivElement>){
    if(!spin.manual || !ready || count<2 || !e.isPrimary || (e.pointerType==="mouse" && e.button!==0))return;
    e.preventDefault();setPlaying(false);e.currentTarget.setPointerCapture(e.pointerId);
    drag.current={id:e.pointerId,x:e.clientX,index,width:Math.max(180,e.currentTarget.clientWidth)};
  }
  function move(e:PointerEvent<HTMLDivElement>){const d=drag.current;if(!d || d.id!==e.pointerId)return;setIndex(wrap(d.index+Math.round((e.clientX-d.x)/d.width*count)));}
  function end(e:PointerEvent<HTMLDivElement>){if(drag.current?.id===e.pointerId)drag.current=null;}
  const scale=autoZoom && playing?Math.min(1.5,zoom*(1+0.12*(1-Math.cos(phase*2*Math.PI)))):zoom;

  return <dialog ref={dialog} aria-labelledby={id} onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget)onClose();}} className="t1970-spin-dialog">
    <style>{`
      .t1970-spin-dialog{position:fixed;inset:0;margin:auto;padding:0;border:0;width:min(94vw,760px);max-width:94vw;max-height:94vh;max-height:94dvh;overflow:auto;background:#fff;color:#1f1d1a;font-family:Arial,Helvetica,sans-serif;box-shadow:0 18px 80px #0004;overscroll-behavior:contain;}
      .t1970-spin-dialog::backdrop{background:rgba(0,0,0,.65)}
      .t1970-spin-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-bottom:1px solid #eee;font-size:13px}
      .t1970-spin-head b{min-width:0;overflow-wrap:anywhere;font-weight:500}
      .t1970-spin-dialog button{appearance:none;display:inline-flex;align-items:center;justify-content:center;min-width:38px;min-height:36px;padding:5px 10px;border:1px solid #ddd;background:#fff;color:#222;font:12px Arial,sans-serif;cursor:pointer}
      .t1970-spin-dialog button:disabled{opacity:.4;cursor:default}
      .t1970-spin-stage{position:relative;display:grid;place-items:center;overflow:hidden;height:min(65vh,590px);height:min(65dvh,590px);background:#fff;user-select:none;outline-offset:-3px}
      .t1970-spin-stage img{width:100%;height:100%;max-height:100%;min-height:0;object-fit:contain;pointer-events:none;transform-origin:center center;display:block;grid-area:1/1}
      .t1970-spin-status{position:absolute;bottom:8px;left:0;right:0;text-align:center;background:#ffffffd9;padding:6px;font-size:12px}
      .t1970-spin-controls{padding:12px 14px 15px;display:grid;gap:10px;border-top:1px solid #eee}
      .t1970-spin-row{display:flex;align-items:center;justify-content:center;gap:7px;flex-wrap:wrap;font-size:12px}
      .t1970-spin-controls input[type=range]{width:100%;accent-color:#1f1d1a}
      @media(max-width:480px){.t1970-spin-stage{height:53vh;height:53dvh}.t1970-spin-dialog{width:96vw;max-width:96vw}.t1970-spin-controls{padding:10px}.t1970-spin-row{gap:5px}}
    `}</style>
    <header className="t1970-spin-head"><b id={id}>{name} · 360°</b><button type="button" onClick={onClose} aria-label="Đóng chế độ 360°">✕</button></header>
    <div className="t1970-spin-stage" tabIndex={spin.manual?0:undefined} aria-label="Xoay sản phẩm bằng chuột, ngón tay hoặc phím mũi tên" style={{touchAction:spin.manual?"none":"pan-y",cursor:spin.manual?"grab":"default"}} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onKeyDown={e=>{if(spin.manual && ready && (e.key==="ArrowLeft" || e.key==="ArrowRight")){e.preventDefault();step(e.key==="ArrowLeft"?-1:1);}}}>
      {loaded[index] || loaded[0] ? <img src={loaded[index] || loaded[0]} alt={`${name} – góc ${index+1}`} draggable={false} style={{transform:`scale(${scale})`,transition:autoZoom && playing ? `transform ${duration/Math.max(1,count)}ms linear` : "transform 150ms ease-out"}}/> : null}
      {!ready ? <div className="t1970-spin-status" role="status">Đang tải góc quay {processed}/{urls.length}…</div>:count<2?<div className="t1970-spin-status" role="status">Không tải được đủ góc quay. Đóng và thử lại.</div>:count<urls.length?<div className="t1970-spin-status">Một số góc quay không tải được ({count}/{urls.length}).</div>:null}
    </div>
    <div className="t1970-spin-controls">
      {spin.manual ? <input type="range" aria-label="Góc quay" min={0} max={Math.max(0,count-1)} value={Math.min(index,Math.max(0,count-1))} disabled={!ready || count<2} onChange={e=>{setPlaying(false);setIndex(Number(e.target.value));}}/>:null}
      <div className="t1970-spin-row">
        {spin.manual?<button type="button" disabled={!ready || count<2} aria-label="Góc trước" onClick={()=>step(-1)}>←</button>:null}
        <button type="button" disabled={!ready || count<2} onClick={()=>setPlaying(v=>!v)}>{playing?"Tạm dừng":"Tự xoay"}</button>
        {spin.manual?<button type="button" disabled={!ready || count<2} aria-label="Góc sau" onClick={()=>step(1)}>→</button>:null}
        <button type="button" aria-label="Thu nhỏ" disabled={zoom<=1} onClick={()=>{setAutoZoom(false);setZoom(z=>Math.max(1,+(z-.1).toFixed(1)));}}>−</button>
        <span>{Math.round(scale*100)}%</span>
        <button type="button" aria-label="Phóng to" disabled={zoom>=1.5} onClick={()=>{setAutoZoom(false);setZoom(z=>Math.min(1.5,+(z+.1).toFixed(1)));}}>+</button>
        <button type="button" onClick={()=>{setZoom(1);setAutoZoom(false);}}>Reset</button>
      </div>
      <div className="t1970-spin-row">{spin.manual?"Kéo ngang để xoay · ":""}{count ? `${index+1}/${count} góc`:"360°"}</div>
    </div>
  </dialog>;
}
