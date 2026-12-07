"use client";
import {useEffect,useState,useRef} from "react";
export default function NumberStepper({value,onChange,min=0,max=2400,step=1,disabled=false,onFocus,autoHeight=false}:{value:number;onChange:(n:number)=>void;min?:number;max?:number;step?:number;disabled?:boolean;onFocus?:()=>void;autoHeight?:boolean}){
 const [draft,setDraft]=useState(String(value)); const editing=useRef(false);
 useEffect(()=>{if(!editing.current)setDraft(String(value));},[value]);
 const clamp=(n:number)=>autoHeight&&n>0&&n<120?120:Math.min(max,Math.max(min,Number(n.toFixed(3))));
 const valid=(n:number)=>Number.isFinite(n)&&n>=min&&n<=max&&(!autoHeight||n===0||n>=120);
 const commit=(n:number)=>{const next=clamp(n);setDraft(String(next));onChange(next);};
 const adjust=(dir:number)=>{editing.current=false;commit(autoHeight&&dir<0&&value<=120?0:value+dir*step);};
 return <span style={{display:"flex",alignItems:"stretch",minWidth:0,width:"100%",gap:3}}><button type="button" aria-label="Giảm" disabled={disabled||value<=min} onClick={()=>adjust(-1)} style={{border:"1px solid #ddd",borderRadius:5,width:26,flexShrink:0,background:"white"}}>−</button><input aria-label="Giá trị" type="text" inputMode="decimal" value={draft} disabled={disabled} onFocus={()=>{editing.current=true;onFocus?.();}} onChange={e=>{const raw=e.target.value;setDraft(raw);if(raw.trim()&&valid(Number(raw)))onChange(Number(raw));}} onBlur={()=>{editing.current=false;if(draft.trim()&&Number.isFinite(Number(draft)))commit(Number(draft));else setDraft(String(value));}} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();e.currentTarget.blur();}if(e.key==="ArrowUp"||e.key==="ArrowDown"){e.preventDefault();adjust(e.key==="ArrowUp"?1:-1);}}} style={{minWidth:0,flex:1,width:"100%",height:30,border:"1px solid #ddd",borderRadius:5,padding:"0 6px",fontSize:12,background:"white",textAlign:"center"}}/><button type="button" aria-label="Tăng" disabled={disabled||value>=max} onClick={()=>adjust(1)} style={{border:"1px solid #ddd",borderRadius:5,width:26,flexShrink:0,background:"white"}}>+</button></span>;
}
