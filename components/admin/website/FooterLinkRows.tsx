"use client";
import {useState,useId} from 'react';
import {footerRows,FOOTER_ICONS,type FooterRow} from '@/lib/product-detail-presets';
export default function FooterLinkRows({value,onChange}:{value:string;onChange:(value:string)=>void}){
 const rows=footerRows(value);
 const [openIndex,setOpenIndex]=useState<number|null>(null);
 const id=useId();
 const save=(next:FooterRow[])=>onChange(JSON.stringify(next));
 const update=(i:number,key:keyof FooterRow,value:string)=>save(rows.map((row,j)=>j===i?{...row,[key]:value}:row));
 const move=(i:number,d:number)=>{const next=[...rows];[next[i],next[i+d]]=[next[i+d],next[i]];save(next);setOpenIndex(i+d);};
 return <div className="pds-link-rows">{rows.map((row,i)=><div className="pds-link-row" key={i}>
 <button type="button" className="pds-row-toggle" aria-expanded={openIndex===i} aria-controls={`${id}-${i}`} onClick={()=>setOpenIndex(openIndex===i?null:i)}>
 <span className="pds-row-name">{row.icon&&<span aria-hidden="true">{row.icon} </span>}{row.vi||row.en||`Dòng ${i+1} · Chưa nhập`}</span><span className="pds-row-badge">{row.href?'Có link':'Chưa gắn link'}</span><span aria-hidden="true">{openIndex===i?'▴':'▾'}</span>
 </button><div id={`${id}-${i}`} hidden={openIndex!==i} className="pds-row-body"><div className="pds-row-fields">
 <label>Nội dung tiếng Việt<input maxLength={160} value={row.vi} onChange={e=>update(i,'vi',e.target.value)}/></label>
 <label>Nội dung tiếng Anh<input maxLength={160} value={row.en} onChange={e=>update(i,'en',e.target.value)}/></label>
 <label>Link khi bấm<input maxLength={1000} value={row.href} placeholder="/account hoặc https://…" onChange={e=>update(i,'href',e.target.value)}/></label>
 <label>Ký hiệu đầu dòng<select value={row.icon} onChange={e=>update(i,'icon',e.target.value)}>{FOOTER_ICONS.map(icon=><option key={icon} value={icon}>{icon||'Không có'}</option>)}</select></label>
 </div><div className="pds-row-actions"><button type="button" disabled={i===0} onClick={()=>move(i,-1)} aria-label={`Đưa dòng ${i+1} lên`}>↑</button><button type="button" disabled={i===rows.length-1} onClick={()=>move(i,1)} aria-label={`Đưa dòng ${i+1} xuống`}>↓</button><button type="button" onClick={()=>{save(rows.filter((_,j)=>i!==j));setOpenIndex(null);}}>Xóa dòng</button></div>
 </div></div>)}<button type="button" disabled={rows.length>=100} onClick={()=>{setOpenIndex(rows.length);save([...rows,{vi:'',en:'',href:'',icon:''}]);}}>+ Thêm dòng</button><small>Để trống link: chỉ hiện chữ. Link hợp lệ: /đường-dẫn hoặc https://…</small></div>;
}
