"use client";
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/admin/auth/AuthProvider';
import { listSubscribers, unsubscribeEmail, type SubscriberPage, type Subscriber } from '@/lib/newsletter-api';

function csvCell(value:string){const safe=/^[=+@\-\t\r]/.test(value)?`'${value}`:value;return `"${safe.replace(/"/g,'""')}"`;}
export default function NewsletterPageClient(){
  const {can}=useAuth();
  const [q,setQ]=useState('');const [status,setStatus]=useState('');const [page,setPage]=useState(1);
  const [data,setData]=useState<SubscriberPage>({items:[],total:0,page:1,pageSize:50});
  const [busy,setBusy]=useState(false);const [exporting,setExporting]=useState(false);const [message,setMessage]=useState('');
  const [revision,setRevision]=useState(0);const [pending,setPending]=useState<string|null>(null);
  const generation=useRef(0);
  const allowed=can('website.view');
  useEffect(()=>{
    const id=++generation.current;
    if(!allowed)return;
    setBusy(true);
    const timer=setTimeout(()=>{listSubscribers(q,status,page).then(result=>{if(id===generation.current){setData(result);setMessage('');}}).catch(error=>{if(id===generation.current)setMessage(error instanceof Error?error.message:'Không tải được dữ liệu.');}).finally(()=>{if(id===generation.current)setBusy(false);});},250);
    return ()=>{clearTimeout(timer);generation.current++;};
  },[q,status,page,revision,allowed]);
  async function cancel(id:string){
    setPending(id);
    try{await unsubscribeEmail(id);setRevision(x=>x+1);setMessage('Đã hủy đăng ký email.');}catch(error){setMessage(error instanceof Error?error.message:'Không lưu được.');}finally{setPending(null);}
  }
  async function exportCsv(){
    setExporting(true);setMessage('');
    try{
      const rows:Subscriber[]=[];let current=1,total=0;
      do {const batch=await listSubscribers(q,status,current++);rows.push(...batch.items);total=batch.total;if(!batch.items.length)break;}while(rows.length<total);
      const unique=[...new Map(rows.map(row=>[row.id,row])).values()];
      const lines=[['Email','Ngôn ngữ','Trạng thái','Ngày đăng ký','Ngày hủy'],...unique.map(row=>[row.email,row.language,row.status,row.createdAt,row.unsubscribedAt||''])];
      const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
      const a=document.createElement('a');a.href=url;a.download='the1970-newsletter.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      setMessage(`Đã xuất ${unique.length} email theo bộ lọc.`);
    }catch(error){setMessage(error instanceof Error?error.message:'Không xuất được CSV.');}finally{setExporting(false);}
  }
  if(!allowed)return <p className="p-6">Bạn chưa có quyền xem danh sách email.</p>;
  return <main className="mx-auto max-w-6xl p-6">
    <Link href="/website/homepage" className="underline">← Trang chủ website</Link>
    <h1 className="my-5 text-2xl font-semibold">Đăng ký email</h1>
    <div className="mb-5 flex flex-wrap gap-3">
      <input aria-label="Tìm email" placeholder="Tìm email…" className="rounded border p-3" value={q} onChange={e=>{setQ(e.target.value);setPage(1);}}/>
      <select aria-label="Trạng thái" className="rounded border p-3" value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">Tất cả trạng thái</option><option value="SUBSCRIBED">Đang đăng ký</option><option value="UNSUBSCRIBED">Đã hủy</option></select>
      <button className="rounded bg-black px-4 py-2 text-white disabled:opacity-50" disabled={exporting||busy} onClick={exportCsv}>{exporting?'Đang xuất…':'Xuất CSV theo bộ lọc'}</button>
    </div>
    <p role="status" className="mb-3">{message|| (busy?'Đang tải…':`${data.total} email`)}</p>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Email','Ngôn ngữ','Ngày đăng ký','Trạng thái','Thao tác'].map(label=><th className="border-b p-3" key={label}>{label}</th>)}</tr></thead><tbody>
      {data.items.map(row=><tr key={row.id}><td className="border-b p-3">{row.email}</td><td className="border-b p-3">{row.language.toUpperCase()}</td><td className="border-b p-3">{new Date(row.createdAt).toLocaleString('vi-VN')}</td><td className="border-b p-3">{row.status==='SUBSCRIBED'?'Đang đăng ký':'Đã hủy'}</td><td className="border-b p-3">{row.status==='SUBSCRIBED'&&can('website.edit')&&<button disabled={pending!==null} onClick={()=>cancel(row.id)} className="underline">{pending===row.id?'Đang lưu…':'Hủy đăng ký'}</button>}</td></tr>)}
      {!busy&&!data.items.length&&<tr><td colSpan={5} className="p-6">Chưa có email phù hợp.</td></tr>}
    </tbody></table></div>
    <div className="mt-5 flex items-center gap-4"><button disabled={page===1||busy} onClick={()=>setPage(x=>x-1)}>← Trước</button><span>Trang {page} / {Math.max(1,Math.ceil(data.total/50))}</span><button disabled={busy||page*50>=data.total} onClick={()=>setPage(x=>x+1)}>Sau →</button></div>
  </main>;
}
