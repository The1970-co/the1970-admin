"use client";
import {useRef,useState} from 'react';
type Props={url:string;x:number;y:number;onChange:(x:number,y:number)=>void;height?:number;video?:boolean};
const clamp=(n:number)=>Math.max(0,Math.min(100,Math.round(n)));
export default function ImagePositionEditor({url,x,y,onChange,height=240,video=false}:Props){
 const [size,setSize]=useState({w:0,h:0});
 const drag=useRef<{id:number;left:number;top:number;x:number;y:number;dx:number;dy:number}|null>(null);
 const position={width:'100%',height:'100%',objectFit:'cover' as const,objectPosition:`${x}% ${y}%`,pointerEvents:'none' as const};
 return <div className="pds-position-editor"><p>✥ Kéo trực tiếp trên ảnh để chọn vùng hiển thị. Có thể chỉnh bằng hai thanh bên dưới.</p>
 <div className="pds-crop" style={{height}} onPointerDown={e=>{if(e.button!==0||e.currentTarget.closest('fieldset')?.disabled)return;const r=e.currentTarget.getBoundingClientRect();if(!size.w||!size.h)return;const scale=Math.max(r.width/size.w,r.height/size.h);drag.current={id:e.pointerId,left:e.clientX,top:e.clientY,x,y,dx:Math.max(0,size.w*scale-r.width),dy:Math.max(0,size.h*scale-r.height)};e.currentTarget.setPointerCapture(e.pointerId);}}
 onPointerMove={e=>{const d=drag.current;if(!d||d.id!==e.pointerId)return;onChange(d.dx>1?clamp(d.x-(e.clientX-d.left)/d.dx*100):d.x,d.dy>1?clamp(d.y-(e.clientY-d.top)/d.dy*100):d.y);}}
 onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}}>
 {video?<video key={url} src={url} style={position} muted playsInline preload="metadata" onLoadedMetadata={e=>setSize({w:e.currentTarget.videoWidth,h:e.currentTarget.videoHeight})}/>:<img key={url} src={url} draggable={false} style={position} alt="Kéo chọn vùng ảnh hiển thị" onLoad={e=>setSize({w:e.currentTarget.naturalWidth,h:e.currentTarget.naturalHeight})}/>}
 <span className="pds-crop-hint">✥ Kéo để căn ảnh</span></div>
 <label>Vị trí ngang · {x}%<input type="range" min={0} max={100} value={x} onChange={e=>onChange(Number(e.target.value),y)}/></label>
 <label>Vị trí dọc · {y}%<input type="range" min={0} max={100} value={y} onChange={e=>onChange(x,Number(e.target.value))}/></label>
 <button type="button" onClick={()=>onChange(50,50)}>Căn giữa ảnh</button><small>Chỉ kéo được theo chiều ảnh bị cắt. Khung chân trang thực tế thay đổi theo nội dung và thiết bị.</small>
 </div>;
}
