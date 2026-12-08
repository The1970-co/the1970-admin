"use client";
import {useEffect,useState,useRef} from "react";
export default function NumberStepper({value,onChange,min=0,max=2400,step=1,disabled=false,onFocus,autoHeight=false}:{value:number;onChange:(n:number)=>void;min?:number;max?:number;step?:number;disabled?:boolean;onFocus?:()=>void;autoHeight?:boolean}){
 const [draft,setDraft]=useState(String(value));const editing=useRef(false);
 useEffect(()=>{if(!editing.current)setDraft(String(value));},[value]);
 const clamp=(n:number)=>Math.min(max,Math.max(min,autoHeight&&n>0&&n<120?120:Number(n.toFixed(3))));
 const commit=(n:number)=>{const v=clamp(n);setDraft(String(v));onChange(v);};
 // Map automatic height to the first slider position; remaining range starts at 120px.
 const special=autoHeight&&min===0&&max>=120;
 const rangeMax=special?max-119:max;const rangeValue=special?(value>0?Math.max(1,value-119):0):value;
 return <span className="editor-number" style={{display:"flex",alignItems:"center",gap:10,minWidth:0,width:"100%"}}><input aria-label="Điều chỉnh giá trị" type="range" min={min} max={Math.max(min,rangeMax)} step={special?1:step} value={Math.max(min,Math.min(rangeMax,rangeValue))} disabled={disabled||max<=min} onChange={e=>{editing.current=false;const n=Number(e.target.value);commit(special&&n>0?n+119:n);}} style={{flex:1,minWidth:0,width:"100%",accentColor:"#303030",cursor:"pointer"}}/><input aria-label="Nhập giá trị chính xác" type="text" inputMode="decimal" value={draft} disabled={disabled} onFocus={()=>{editing.current=true;onFocus?.();}} onChange={e=>{setDraft(e.target.value);}} onBlur={()=>{editing.current=false;if(draft.trim()&&Number.isFinite(Number(draft)))commit(Number(draft));else setDraft(String(value));}} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();e.currentTarget.blur();}if(e.key==="ArrowUp"||e.key==="ArrowDown"){e.preventDefault();commit(special&&e.key==="ArrowDown"&&value<=120?0:value+(e.key==="ArrowUp"?step:-step));}}} style={{width:62,flex:"0 0 62px",height:30,border:"1px solid #dedee2",borderRadius:7,textAlign:"center",fontSize:12,background:"white"}}/></span>;
}
