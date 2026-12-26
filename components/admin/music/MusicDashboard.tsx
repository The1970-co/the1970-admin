"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/admin/auth/AuthProvider";
import { command, durationText, getPair, isAdmin, Library, musicApi, PAIR_EVENT, Playlist, type MusicDevice, OWN_PLAYLIST, type RemotePlaySource, type RemotePlayResult, Rule, statusLabel, Store, storePath, Track } from "@/lib/music/api";
import { acceptedMusic, CollectionRow, uploadTrack } from "@/lib/music/upload";
import { downloadMusicLink, parseMediaUrl } from "@/lib/music/import-link";
import { PowerSwitch, requestedPlaying, StudioIcon, StudioProgress, StudioStatus, TransportControls, Vinyl, VolumeControl, VolumeReadout } from "./MusicStudioControls";
import styles from "./MusicStudio.module.css";

const tabs=["Tổng quan","Thư viện","Playlist","Lịch phát","Thiết bị","Cài đặt"] as const;
const btn="inline-flex items-center justify-center gap-1 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium hover:bg-neutral-50 disabled:opacity-40";
const primary="inline-flex items-center justify-center gap-1 rounded-lg bg-neutral-900 px-3 py-2 text-xs font-semibold text-white hover:bg-neutral-700 disabled:opacity-40";
const field="min-w-0 max-w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-base md:text-sm text-neutral-800 outline-none focus:border-neutral-500";
const panel="rounded-xl border border-neutral-200 bg-white p-4";
const days=["CN","T2","T3","T4","T5","T6","T7"];
const err=(e:unknown)=>e instanceof Error?e.message:"Có lỗi xảy ra.";
type BranchOptions={label?:string;power?:boolean;devices?:boolean};
type BranchJob={pending:boolean;label:string;power?:boolean;error?:string};
type BranchRun=(f:()=>Promise<any>,options?:BranchOptions)=>void;
type BranchRunner=(id:string,f:()=>Promise<any>,options?:BranchOptions)=>Promise<void>;
type Confirmation={message:string;action:()=>Promise<any>;branchId?:string;options?:BranchOptions};
function BranchFeedback({job}:{job?:BranchJob}){
  return <p className={styles.branchFeedback} role={job?.error?"alert":"status"}>{job?.error|| (job?.pending&&job.power===undefined?job.label:"")}</p>;
}
function TrackIcon(){return <Vinyl size={32}/>;}
function BranchStatus({store}:{store:Store}){return <StudioStatus status={store.status}/>;}
function playlistKey(s:Store){return s.mode==="MANUAL"?s.manualPlaylistId:s.playlistId;}
function readyCount(p:Playlist){return p.items.filter(i=>i.track.status==="READY").length;}
function currentPlaylistName(s:Store,playlists:Playlist[]){
  const id=playlistKey(s);
  if(!id)return s.mode==="AUTO"?"Chưa đến khung giờ phát":"Chưa chọn playlist";
  if(id.startsWith("system:track:"))return "Phát một bài";
  return playlists.find(p=>p.id===id)?.name||s.playlistName||"Playlist đã chọn";
}
function searchKey(value:string){
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d").trim();
}
function PlaylistGlyph({active=false}:{active?:boolean}){
  return <span className={styles.playlistGlyph} data-active={active}><StudioIcon name="music" size={18}/></span>;
}
function RenamePlaylistDialog({playlist,onClose,onSaved}:{playlist:Playlist;onClose:()=>void;onSaved:(id:string,name:string)=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const nameInput=useRef<HTMLInputElement>(null);
  const saving=useRef(false);
  const [name,setName]=useState(playlist.name),[busy,setBusy]=useState(false),[issue,setIssue]=useState("");
  const valid=name.trim().length>0&&name.trim().length<=100&&name.trim()!==playlist.name;
  useEffect(()=>{
    const el=dialog.current;if(!el)return;
    el.showModal();nameInput.current?.select();
    return()=>{if(el.open)el.close();};
  },[]);
  async function save(){
    if(!valid||saving.current)return;
    saving.current=true;setBusy(true);setIssue("");
    try{
      const result=await musicApi<{id:string;name:string}>("/playlists/"+encodeURIComponent(playlist.id),"PATCH",{name:name.trim()});
      if(result?.id!==playlist.id||typeof result.name!=="string")throw new Error("Chưa xác nhận được tên đã lưu. Làm mới rồi thử lại.");
      onSaved(result.id,result.name);
    }catch(e){setIssue(err(e));}
    finally{saving.current=false;setBusy(false);}
  }
  return <dialog ref={dialog} className={styles.playlistDialog} style={{maxWidth:420}} aria-label="Đổi tên album" onCancel={e=>{e.preventDefault();if(!saving.current)onClose();}} onClick={e=>{if(e.target===e.currentTarget&&!saving.current)onClose();}}>
    <form className={styles.playlistPanel} onSubmit={e=>{e.preventDefault();void save();}}>
      <header className={styles.playlistPanelHead}>
        <div className="min-w-0"><h2 className={styles.playlistPanelTitle}>Đổi tên album</h2><p className={styles.playlistPanelBranch}>{playlist.items.length} bài · {playlist.kind==="OWN"?"Tự động cập nhật":"Playlist"}</p></div>
        <button type="button" className={styles.playlistClose} aria-label="Đóng" disabled={busy} onClick={onClose}><StudioIcon name="close" size={19}/></button>
      </header>
      <div className="space-y-2 px-[18px] pb-4">
        <label className="block text-xs font-medium text-neutral-600">Tên album<input ref={nameInput} autoFocus className={field+" mt-1.5 w-full"} value={name} required maxLength={100} disabled={busy} onChange={e=>{setName(e.target.value);setIssue("");}}/></label>
        {issue&&<p role="alert" className="text-xs text-neutral-800">{issue}</p>}
      </div>
      <footer className={styles.playlistPanelFoot}>
        <div className="flex gap-2"><button type="button" className={btn+" flex-1"} disabled={busy} onClick={onClose}>Hủy</button><button type="submit" className={primary+" flex-1"} disabled={busy||!valid}>{busy?"Đang lưu…":"Lưu tên"}</button></div>
      </footer>
    </form>
  </dialog>;
}
function PlaylistPicker({store,playlists,locked,busy,issue,onClose,onSelect}:{store:Store;playlists:Playlist[];locked:boolean;busy:boolean;issue:string;onClose:()=>void;onSelect:(id:string,trackId?:string)=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const list=useRef<HTMLDivElement>(null);
  const [query,setQuery]=useState("");
  const [selectedId,setSelectedId]=useState("");
  const [trackId,setTrackId]=useState("");
  const [trackQuery,setTrackQuery]=useState("");
  const currentId=playlistKey(store);
  const selected=playlists.find(p=>p.id===selectedId);
  const track=selected?.items.find(i=>i.track.id===trackId)?.track;
  const available=Boolean(selected&&(trackId?track?.status==="READY":readyCount(selected)>0));
  const restarting=Boolean(selectedId&&!trackId&&selectedId===currentId&&store.mode==="MANUAL");
  const filtered=playlists.filter(p=>searchKey(p.name).includes(searchKey(query))).sort((a,b)=>Number(b.id===currentId)-Number(a.id===currentId));
  const filteredTracks=selected?.items.filter(i=>searchKey([i.track.title,i.track.artist].filter(Boolean).join(" ")).includes(searchKey(trackQuery)))||[];
  const openPlaylist=(id:string)=>{setSelectedId(id);setTrackId("");setTrackQuery("");};
  const goBack=()=>{setSelectedId("");setTrackId("");setTrackQuery("");};
  useEffect(()=>{if(list.current)list.current.scrollTop=0;},[selectedId]);
  useEffect(()=>{
    const el=dialog.current;if(!el)return;
    el.showModal();
    return()=>{if(el.open)el.close();};
  },[]);
  return <dialog ref={dialog} className={styles.playlistDialog} aria-label={selected?"Chọn bài hát · "+store.branchName:"Chọn playlist · "+store.branchName}
    onCancel={e=>{e.preventDefault();if(!busy)onClose();}}
    onClick={e=>{if(e.target===e.currentTarget&&!busy)onClose();}}>
    <div className={styles.playlistPanel}>
      <header className={styles.playlistPanelHead}>
        <div className={styles.pickerHeading}>
          {selectedId&&<button type="button" className={styles.playlistBack} aria-label="Quay lại danh sách playlist" disabled={busy} onClick={goBack}><span className={styles.playlistBackIcon}><StudioIcon name="chevron" size={18}/></span></button>}
          <div className="min-w-0"><h2 className={styles.playlistPanelTitle} title={selected?.name}>{selected?.name||"Chọn playlist"}</h2><p className={styles.playlistPanelBranch}>{store.branchName}{selected?" · "+readyCount(selected)+" bài":""}</p></div>
        </div>
        <button type="button" className={styles.playlistClose} aria-label="Đóng bộ chọn playlist" autoFocus disabled={busy} onClick={onClose}><StudioIcon name="close" size={19}/></button>
      </header>
      {selected&&<div className={styles.playlistWholeWrap}>
        <button type="button" className={styles.playlistWhole} data-selected={!trackId} aria-pressed={!trackId} disabled={busy||readyCount(selected)===0} onClick={()=>setTrackId("")}>
          <PlaylistGlyph active={!trackId}/>
          <span className={styles.playlistOptionText}><span className={styles.playlistOptionName}>Phát cả playlist</span><span className={styles.playlistOptionMeta}>{selected.shuffle?"Ngẫu nhiên":"Theo thứ tự"} · {readyCount(selected)} bài</span></span>
          <span className={styles.playlistChoice} data-selected={!trackId} aria-hidden="true">{!trackId?<StudioIcon name="check" size={15}/>:null}</span>
        </button>
      </div>}
      <div className={styles.playlistSearchBox}>
        <span className={styles.playlistSearchIcon} aria-hidden="true"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg></span>
        <input type="search" value={selected?trackQuery:query} aria-label={selected?"Tìm bài hát":"Tìm playlist"} placeholder={selected?"Tìm bài hát, nghệ sĩ…":"Tìm playlist…"} className={styles.playlistSearch} onChange={e=>selected?setTrackQuery(e.target.value):setQuery(e.target.value)}/>
      </div>
      <div ref={list} className={styles.playlistOptions} aria-label={selected?"Danh sách bài hát":"Danh sách playlist"}>
        {selected?<><p className={styles.playlistTrackHeading}>Chọn một bài để phát riêng</p>
          {!filteredTracks.length&&<p className={styles.playlistEmpty}>{trackQuery.trim()?"Không tìm thấy bài hát.":"Playlist chưa có bài hát."}</p>}
          {filteredTracks.map(i=>{
            const t=i.track,checked=trackId===t.id,playing=store.status==="PLAYING"&&store.track?.id===t.id;
            return <button type="button" key={i.id||t.id} className={styles.playlistTrackOption} aria-pressed={checked} data-selected={checked} disabled={busy||t.status!=="READY"} onClick={()=>setTrackId(t.id)}>
              <span className={styles.playlistTrackGlyph} data-playing={playing}><StudioIcon name="music" size={17}/></span>
              <span className={styles.playlistOptionText}><span className={styles.playlistOptionName} title={t.title}>{t.title}</span><span className={styles.playlistOptionMeta}>{[t.artist,t.status!=="READY"?"Chưa sẵn sàng":playing?"Đang phát":""].filter(Boolean).join(" · ")||"Bài hát"}</span></span>
              <span className={styles.playlistTrackTime}>{durationText(t.duration)}</span>
              <span className={styles.playlistChoice} data-selected={checked} aria-hidden="true">{checked?<StudioIcon name="check" size={15}/>:null}</span>
            </button>;
          })}
        </>:<>
          {selectedId&&<p className={styles.playlistEmpty}>Playlist không còn tồn tại. Chọn playlist khác.</p>}
          {!filtered.length&&<p className={styles.playlistEmpty}>{query.trim()?"Không tìm thấy playlist.":"Chưa có playlist. Tạo playlist trong mục Playlist trước."}</p>}
          {filtered.map(p=>{
            const count=readyCount(p),current=p.id===currentId;
            return <button type="button" key={p.id} className={styles.playlistOption} aria-label={"Mở "+p.name} disabled={busy||count===0} onClick={()=>openPlaylist(p.id)}>
              <PlaylistGlyph active={current}/>
              <span className={styles.playlistOptionText}><span className={styles.playlistOptionName}>{p.name}</span><span className={styles.playlistOptionMeta}>{count?count+" bài · "+(p.shuffle?"Ngẫu nhiên":"Theo thứ tự"):"Chưa có bài sẵn sàng"}{current?" · Hiện tại":""}</span></span>
              <span className={styles.playlistOpenChevron}><StudioIcon name="chevron" size={18}/></span>
            </button>;
          })}
        </>}
      </div>
      <footer className={styles.playlistPanelFoot}>
        {issue&&<p className={styles.playlistMessage} role="alert">{issue}</p>}
        {locked&&!busy?<p className={styles.playlistMessage} role="status">Chưa thể gửi lệnh. Kiểm tra kết nối hoặc bật nhạc cho chi nhánh.</p>:<p className={styles.playlistMessage}>{!selected?"Mở một playlist để chọn bài hoặc phát toàn bộ.":trackId?"Chỉ phát bài đã chọn và lặp lại, không chuyển sang bài khác.":store.mode==="AUTO"?"Phát playlist sẽ chuyển sang chế độ thủ công.":restarting?"Playlist sẽ phát lại từ đầu.":"Playlist được phát tại chi nhánh này, giữ nguyên âm lượng."}</p>}
        <button type="button" className={styles.playlistApply} disabled={locked||busy||!available} onClick={()=>{if(available&&!locked&&!busy)onSelect(selectedId,trackId||undefined);}}>
          <StudioIcon name="play" size={19}/>{busy?"Đang gửi…":trackId?"Phát bài này":restarting?"Phát lại từ đầu":"Phát cả playlist"}
        </button>
      </footer>
    </div>
  </dialog>;
}
function StoreCard({s,playlists,device,run,refreshStores,locked=false,busy=false,job}:{s:Store;playlists:Playlist[];device?:MusicDevice;run:BranchRun;refreshStores:()=>Promise<void>;locked?:boolean;busy?:boolean;job?:BranchJob}){
  const [pickerOpen,setPickerOpen]=useState(false),[pickerIssue,setPickerIssue]=useState("");
  const chosen=playlistKey(s);
  const playlist=playlists.find(p=>p.id===chosen);
  const ready=playlist?readyCount(playlist):chosen?.startsWith("system:track:")?1:undefined;
  const singleTrackId=chosen?.startsWith("system:track:")?chosen.slice("system:track:".length):null;
  const currentName=singleTrackId
    ?(s.track?.id===singleTrackId?s.track.title:playlists.flatMap(p=>p.items).find(i=>i.track.id===singleTrackId)?.track.title)||"Phát một bài"
    :currentPlaylistName(s,playlists);
  const requested=requestedPlaying(s);
  const canPlay=!!chosen&&(ready===undefined||ready>0);
  const hint=!s.enabled?"":s.status==="OFFLINE"?(device?.online?"Máy online nhưng trình phát chưa kết nối. Kiểm tra tab Operations.":"Máy phát chưa báo trạng thái. Kiểm tra kết nối máy đã chọn."):s.status==="BLOCKED"?"Trình duyệt đang chặn tự phát. Nhạc sẽ thử lại khi nhân viên thao tác.":s.status==="SYNCING"?"Đã gửi lệnh, đang đợi máy phát xác nhận.":ready===0?"Playlist chưa có bài sẵn sàng.":!chosen?"Chọn playlist để bắt đầu phát.":"";
  return <section className={styles.storeCard}>
    <div className={styles.storeHead}><div className="min-w-0"><h3 className={styles.storeBranch}>{s.branchName}</h3><p className={styles.storeSub}>{s.deviceName||"Chưa gán máy phát"}{device?" · "+(device.online?"Online":"Offline"):""}</p></div>
      <PowerSwitch enabled={s.enabled} disabled={locked||(!s.paired&&!s.enabled)} label={"Âm nhạc "+s.branchName} pending={job?.pending?job.power:undefined} onChange={()=>run(()=>musicApi(storePath(s.branchId),"PATCH",{enabled:!s.enabled}),{power:!s.enabled})}/>
    </div>
    <div className={styles.storeNow}>
      <Vinyl size={42} playing={s.status==="PLAYING"}/>
      <div className="min-w-0 flex-1"><p className={styles.storeSong} title={s.track?.title||""}>{s.track?.title||"Chưa có bài hát"}</p>{s.track?.artist&&<p className={styles.storeMeta}>{s.track.artist}</p>}</div>
      <div className={styles.storeReadouts}><VolumeReadout value={s.volume}/><BranchStatus store={s}/></div>
    </div>
    <div className="space-y-1.5"><StudioProgress store={s}/><div className={styles.timeRow}><span>{durationText(s.position)}</span><span>{durationText(s.track?.duration||0)}</span></div></div>
    <TransportControls playing={requested} auto={s.mode==="AUTO"} disabled={locked||!s.enabled} playDisabled={!requested&&!canPlay} onCommand={action=>run(()=>command(s.branchId,action),{label:"Đang gửi lệnh…"})}/>
    <VolumeControl committed={s.volume} disabled={locked} onSave={async volume=>{await command(s.branchId,"VOLUME",{volume});await refreshStores().catch(()=>{});}}/>
    <button type="button" className={styles.playlistTrigger} aria-haspopup="dialog" aria-expanded={pickerOpen} aria-label={"Chọn playlist cho "+s.branchName} disabled={locked||!s.enabled} onClick={()=>{setPickerIssue("");setPickerOpen(true);}}>
      <PlaylistGlyph/>
      <span className={styles.playlistTriggerText}>
        <span className={styles.playlistTriggerLabel}>{singleTrackId?"Phát một bài · Lặp lại":s.mode==="AUTO"?"Playlist theo lịch":"Playlist đã chọn"}{!singleTrackId&&ready!==undefined?" · "+ready+" bài":""}</span>
        <span className={styles.playlistTriggerName} title={currentName}>{currentName}</span>
      </span>
      <span className={styles.playlistTriggerAction}>{chosen?"Đổi":"Chọn"}<StudioIcon name="chevron" size={15}/></span>
    </button>
    {pickerOpen&&<PlaylistPicker store={s} playlists={playlists} locked={locked||!s.enabled} busy={busy} issue={pickerIssue} onClose={()=>setPickerOpen(false)} onSelect={(id,trackId)=>{
      setPickerIssue("");
      run(async()=>{
        try{
          if(trackId){
            // Use the existing single-track endpoint. A 200 response alone is
            // not sufficient: the requested branch must accept the command.
            const result=await musicApi<RemotePlayResult>("/play-at-branches","POST",{kind:"TRACK",id:trackId,branchIds:[s.branchId],enableDisabled:false},30000);
            const branch=result?.results?.find(r=>r.branchId===s.branchId);
            if(!branch?.ok)throw new Error(branch?.message||"Chi nhánh chưa nhận được lệnh phát.");
          }else await command(s.branchId,"PLAYLIST",{playlistId:id});
          setPickerOpen(false);
        }catch(e){setPickerIssue(err(e));throw e;}
      },{label:trackId?"Đang gửi bài hát…":"Đang đổi playlist…"});
    }}/>}
    <BranchFeedback job={job}/>{hint&&<p className={styles.detailError}>{hint}</p>}{s.lastError&&<p className={styles.detailError}>{s.lastError}</p>}
  </section>;
}
function ScheduleEditor({store,playlists,run,locked=false,job}:{store:Store;playlists:Playlist[];run:BranchRun;locked?:boolean;job?:BranchJob}){
  const [rules,setRules]=useState<Rule[]>(store.schedule);
  useEffect(()=>setRules(store.schedule),[store.branchId]); // don't overwrite unsaved drafts during heartbeat refresh
  const update=(i:number,patch:Partial<Rule>)=>setRules(old=>old.map((r,k)=>k===i?{...r,...patch}:r));
  const add=()=>setRules(old=>[...old,{days:[0,1,2,3,4,5,6],start:"08:30",end:"12:00",playlistId:playlists[0]?.id||""}]);
  const presets=()=>{
    const get=(name:string)=>playlists.find(p=>p.name===name)?.id||playlists[0]?.id||"";
    setRules([{days:[0,1,2,3,4,5,6],start:"08:30",end:"12:00",playlistId:get("Heritage Classics")},{days:[0,1,2,3,4,5,6],start:"12:00",end:"18:00",playlistId:get("Fashion House")},{days:[0,1,2,3,4,5,6],start:"18:00",end:"22:00",playlistId:get("Evening Luxury")}]);
  };
  return <div className={panel+" space-y-3"}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">{store.branchName}</h3><div className="flex gap-2"><button className={btn} onClick={presets} disabled={!playlists.length}>Lịch mẫu</button><button className={btn} onClick={add} disabled={!playlists.length}>+ Khung giờ</button></div></div>
    {rules.length===0&&<p className="text-xs text-neutral-500">Chưa có lịch. Thêm khung giờ rồi lưu.</p>}
    {rules.map((r,i)=><div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-100 p-2">
      <input aria-label="Bắt đầu" type="time" value={r.start} onChange={e=>update(i,{start:e.target.value})} className={field}/><span className="text-xs text-neutral-400">–</span><input aria-label="Kết thúc" type="time" value={r.end} onChange={e=>update(i,{end:e.target.value})} className={field}/>
      <select aria-label="Playlist lịch" className={field+" min-w-32 flex-1"} value={r.playlistId} onChange={e=>update(i,{playlistId:e.target.value})}><option value="">Chọn playlist</option>{playlists.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
      <div className="flex gap-1">{days.map((d,j)=><button key={d} className={"rounded-md border px-1.5 py-1 text-[11px] "+(r.days.includes(j)?"border-neutral-900 bg-neutral-900 text-white":"border-neutral-200 text-neutral-500")} onClick={()=>update(i,{days:r.days.includes(j)?r.days.filter(n=>n!==j):[...r.days,j]})}>{d}</button>)}</div>
      <button className={btn+" text-neutral-700"} onClick={()=>setRules(old=>old.filter((_,k)=>k!==i))}>Xóa</button>
    </div>)}
    <div className="flex flex-wrap gap-2"><button className={primary} disabled={locked} onClick={()=>run(()=>musicApi(storePath(store.branchId),"PATCH",{schedule:rules,mode:"AUTO"}))}>Lưu và bật Auto</button><button className={btn} disabled={locked} onClick={()=>run(()=>musicApi(storePath(store.branchId),"PATCH",{schedule:rules}))}>Chỉ lưu lịch</button></div><BranchFeedback job={job}/>
  </div>;
}

function StaffPlaylistAccess({store,playlists,locked,run}:{store:Store;playlists:Playlist[];locked:boolean;run:BranchRun}){
  const [open,setOpen]=useState(false);
  const [draft,setDraft]=useState<string[]>([]);
  const [query,setQuery]=useState("");
  const selected=store.staffPlaylistIds||[];
  const validDraft=draft.filter(id=>playlists.some(p=>p.id===id));
  return <div className="rounded-lg border border-neutral-200 px-3 py-2">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <div className="min-w-0"><p className="text-xs font-semibold">Playlist nhân viên</p><p className="text-[11px] text-neutral-500">{selected.length?selected.length+" playlist được phép chọn":"Chưa cấp playlist"}</p></div>
      <button type="button" className={btn} aria-expanded={open} disabled={locked||!playlists.length} onClick={()=>{if(!open){setDraft([...selected]);setQuery("");}setOpen(v=>!v);}}>{open?"Đóng":"Cấu hình"}</button>
    </div>
    {open&&<div className="mt-2 space-y-2 border-t border-neutral-100 pt-2">
      <input aria-label="Tìm playlist cấp quyền" type="search" className={field+" w-full"} placeholder="Tìm playlist…" value={query} onChange={e=>setQuery(e.target.value)}/>
      <div className="max-h-48 overflow-y-auto divide-y divide-neutral-100">
        {playlists.filter(p=>searchKey(p.name).includes(searchKey(query))).map(p=><label key={p.id} className="flex cursor-pointer items-center gap-2 py-2 text-xs"><input type="checkbox" aria-label={p.name} className="h-4 w-4 shrink-0 accent-neutral-900" checked={draft.includes(p.id)} disabled={locked} onChange={e=>setDraft(old=>e.target.checked?[...old,p.id]:old.filter(id=>id!==p.id))}/><span className="min-w-0 flex-1 break-words">{p.name}</span><span className="shrink-0 text-[11px] text-neutral-500">{readyCount(p)} bài</span></label>)}
      </div>
      <p className="text-[11px] leading-4 text-neutral-500">Chỉ máy phát được chọn có thể đổi sang các playlist này. Bỏ quyền không dừng bài đang phát; dùng nút tắt nhạc nếu cần dừng ngay.</p>
      <div className="flex flex-wrap justify-end gap-2"><button type="button" className={btn} disabled={locked} onClick={()=>setDraft([])}>Bỏ chọn hết</button><button type="button" className={primary} disabled={locked} onClick={()=>run(async()=>{await musicApi(storePath(store.branchId),"PATCH",{staffPlaylistIds:validDraft});setOpen(false);},{label:"Đang lưu quyền playlist…"})}>Lưu quyền · {validDraft.length}</button></div>
    </div>}
  </div>;
}
function DeviceManager({stores,playlists,devices,busy,loading,error,storeError,run,confirm,jobs={}}:{stores:Store[];playlists:Playlist[];devices:MusicDevice[];busy:boolean;loading:boolean;error:string;storeError:string;run:BranchRunner;confirm:(value:Confirmation)=>void;jobs?:Record<string,BranchJob>}){
  const [branch,setBranch]=useState("");
  const [showOffline,setShowOffline]=useState(false);
  const [rename,setRename]=useState<{id:string;label:string}|null>(null);
  const online=devices.filter(d=>d.online).length;
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-semibold">Thiết bị âm nhạc</h2><p className="text-xs text-neutral-500">{loading?"Đang tải máy tính…":online+" máy online · "+devices.length+" đã đăng ký"}</p></div><select aria-label="Lọc chi nhánh" className={field} value={branch} onChange={e=>setBranch(e.target.value)}><option value="">Tất cả chi nhánh</option>{stores.map(s=><option key={s.branchId} value={s.branchId}>{s.branchName}</option>)}</select></div>
    <p className="text-xs leading-5 text-neutral-500">Máy tính đăng nhập Operations tự xuất hiện theo chi nhánh đang làm việc. Chọn một máy phát; bật/tắt nhạc độc lập. Mã máy được hiển thị trên header Operations của máy tính đó.</p>
    <label className="flex items-center gap-2 text-xs text-neutral-600"><input type="checkbox" checked={showOffline} onChange={e=>setShowOffline(e.target.checked)}/> Hiện cả máy offline</label>
    {error&&<div role="alert" className="rounded-lg bg-neutral-100 p-3 text-xs text-neutral-800">Chưa cập nhật thiết bị: {error}</div>}
    {stores.filter(s=>!branch||s.branchId===branch).map(s=>{
      const job=jobs[s.branchId],branchBusy=busy||!!job?.pending;
      const all=devices.filter(d=>d.branchId===s.branchId).sort((a,b)=>Number(b.selected)-Number(a.selected)||Number(b.online)-Number(a.online)||a.label.localeCompare(b.label,"vi")||a.id.localeCompare(b.id));
      const visible=all.filter(d=>showOffline||d.online||d.selected);
      const count=all.filter(d=>d.online).length;
      const selected=all.find(d=>d.id===s.selectedDeviceId||d.selected);
      return <section className={panel+" min-w-0 space-y-3"} key={s.branchId}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0"><h3 className="text-sm font-semibold">{s.branchName}</h3><p className="mt-1 text-xs text-neutral-500">{loading?"Đang tải…":error?"Chưa cập nhật":count+" online · "+all.length+" máy"}</p></div>
          <div className="flex items-center gap-2"><BranchStatus store={s}/><PowerSwitch enabled={s.enabled} disabled={branchBusy||!!storeError} label={"Âm nhạc "+s.branchName} pending={job?.pending?job.power:undefined} onChange={()=>void run(s.branchId,()=>musicApi(storePath(s.branchId),"PATCH",{enabled:!s.enabled}),{power:!s.enabled})}/></div>
        </div>
        <BranchFeedback job={job}/>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-neutral-50 p-2.5">
          <div className="min-w-0 flex-1"><div className="text-[11px] text-neutral-500">Máy phát được chọn</div><p className="mt-0.5 break-words text-xs font-semibold">{selected?selected.label:s.paired?s.deviceName||"Máy đã ghép trước đây":"Chưa chọn máy"}</p>{selected&&<p className="text-[11px] text-neutral-500">{selected.staffName} · {selected.staffCode||selected.staffRole} · {selected.online?"Online":"Offline"}</p>}{s.paired&&!selected&&!s.selectedDeviceId&&<p className="text-[11px] text-neutral-500">Ghép cũ · chọn một máy trong danh sách để thay thế.</p>}</div>
          {s.paired&&<button className={btn+" text-neutral-800"} disabled={branchBusy||!!storeError} onClick={()=>confirm({branchId:s.branchId,options:{devices:true,label:"Đang thu hồi máy phát…"},message:"Thu hồi quyền máy phát tại "+s.branchName+"? Máy đang phát sẽ dừng.",action:()=>musicApi(storePath(s.branchId,"/unpair"),"POST")})}>Thu hồi</button>}
        </div>
        <StaffPlaylistAccess store={s} playlists={playlists} locked={branchBusy||!!storeError} run={(f,o)=>void run(s.branchId,f,o)}/>
        {!loading&&!visible.length&&<p className="py-2 text-xs text-neutral-500">{all.length?"Không có máy online. Bật Hiện cả máy offline để xem.":"Chưa thấy máy tính. Nhân viên chỉ cần đăng nhập Operations trên máy tính tại chi nhánh."}</p>}
        <div className="divide-y divide-neutral-100">{visible.map(d=><div key={d.id} className="space-y-2 py-3">
          <div className="flex min-w-0 items-start justify-between gap-2">
            <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-1.5"><span className="break-words text-xs font-semibold">{d.label}</span>{d.selected&&<span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-700">Được chọn</span>}</div><div className="mt-1 break-words text-xs text-neutral-700">{d.staffName}{d.staffCode?" · "+d.staffCode:""}{d.staffRole==="admin"?" · Admin":""}</div><div className="mt-1 text-[10px] text-neutral-500">{d.browser} · {d.platform} · Mã {d.machineCode}</div></div>
            <div className="shrink-0 text-right"><span className={"text-[11px] font-medium "+(d.online?"text-neutral-700":"text-neutral-500")}>{d.online?"● Online":"○ Offline"}</span><p className="mt-1 text-[10px] text-neutral-500">{new Date(d.lastSeenAt).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}</p></div>
          </div>
          {rename?.id===d.id?<form className="flex flex-wrap gap-1.5" onSubmit={e=>{e.preventDefault();if(!rename.label.trim())return;void run(s.branchId,async()=>{await musicApi("/devices/"+encodeURIComponent(d.id),"PATCH",{label:rename.label});setRename(old=>old?.id===d.id?null:old);},{devices:true,label:"Đang lưu tên máy…"});}}><input aria-label="Tên máy tính" className={field+" flex-1 min-w-0"} value={rename.label} maxLength={100} onChange={e=>setRename({id:d.id,label:e.target.value})}/><button type="submit" className={primary} disabled={branchBusy||!rename.label.trim()}>Lưu</button><button type="button" className={btn} onClick={()=>setRename(null)}>Hủy</button></form>:<div className="flex flex-wrap items-center justify-end gap-1.5"><button className={btn} disabled={branchBusy} onClick={()=>setRename({id:d.id,label:d.label})}>Đổi tên máy</button><button className={d.selected?btn:primary} disabled={branchBusy||!!error||!d.online||d.selected} onClick={()=>confirm({branchId:s.branchId,options:{devices:true,label:"Đang đổi máy phát…"},message:"Chọn "+d.label+" ("+d.staffName+") làm máy phát của "+s.branchName+"? Máy cũ mất quyền phát; trạng thái bật/tắt nhạc được giữ nguyên.",action:()=>musicApi(storePath(s.branchId,"/device"),"POST",{deviceId:d.id})})}>{d.selected?"Máy được chọn":"Chọn làm máy phát"}</button></div>}
        </div>)}</div>
      </section>;
    })}
    <p className="text-[11px] leading-4 text-neutral-500">Online = có phiên đăng nhập hợp lệ và báo trạng thái trong khoảng 65 giây. Một máy là một trình duyệt/hồ sơ trình duyệt, không phải mã phần cứng. Khi đổi máy, chờ tối đa khoảng 36 giây để máy cũ dừng.</p>
  </div>;
}
function RemotePlayDialog({source,stores,devices,busy,loading,usable,error,selected,onSelected,onClose,onSubmit,onDevices,onRefresh}:{source:RemotePlaySource;stores:Store[];devices:MusicDevice[];busy:boolean;loading:boolean;usable:boolean;error:string;selected:string[];onSelected:(ids:string[])=>void;onClose:()=>void;onSubmit:(ids:string[])=>void;onDevices:()=>void;onRefresh:()=>void}){
  const rows=stores.map(store=>({store,device:devices.find(d=>d.id===store.selectedDeviceId&&d.branchId===store.branchId&&d.selected)}));
  const available=usable?rows.filter(r=>r.device?.online&&r.store.paired):[];
  const availableIds=new Set(available.map(r=>r.store.branchId));
  const chosen=selected.filter(id=>availableIds.has(id));
  const enableCount=available.filter(r=>chosen.includes(r.store.branchId)&&!r.store.enabled).length;
  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-3" role="dialog" aria-modal="true" aria-label="Phát tại chi nhánh">
    <div className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
      <div className="flex items-start justify-between gap-3 border-b border-neutral-100 p-4"><div className="min-w-0"><h2 className="text-base font-semibold">Phát tại chi nhánh</h2><div className="mt-2 flex items-center gap-2"><TrackIcon/><div className="min-w-0"><p className="break-words text-sm font-medium">{source.name}</p><p className="text-xs text-neutral-500">{source.kind==="TRACK"?"Một bài · lặp lại":"Playlist"}</p></div></div></div><button className={btn} disabled={busy} onClick={onClose} aria-label="Đóng">×</button></div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-semibold">{available.length} chi nhánh có máy phát online</span><div className="flex gap-1"><button className={btn} disabled={busy||loading||!available.length} onClick={()=>onSelected(chosen.length===available.length?[]:[...availableIds])}>{chosen.length===available.length&&available.length?"Bỏ chọn":"Chọn tất cả"}</button><button className={btn} disabled={busy||loading} onClick={onRefresh}>Làm mới</button></div></div>
        {loading&&<p className="py-2 text-xs text-neutral-500">Đang kiểm tra máy phát…</p>}
        {rows.map(({store,device})=>{const ready=availableIds.has(store.branchId);return <label key={store.branchId} className={"flex items-center gap-3 border-b border-neutral-100 py-3 "+(!ready?"opacity-50":"cursor-pointer")}>
          <input type="checkbox" aria-label={store.branchName} className="h-4 w-4 shrink-0 accent-neutral-900" disabled={busy||loading||!ready} checked={chosen.includes(store.branchId)} onChange={e=>onSelected(e.target.checked?[...chosen,store.branchId]:chosen.filter(id=>id!==store.branchId))}/>
          <div className="min-w-0 flex-1"><p className="text-sm font-medium">{store.branchName}</p><p className="truncate text-[11px] text-neutral-500">{device?device.label+" · "+device.staffName:"Chưa chọn máy phát"}</p></div>
          <div className="shrink-0 text-right text-[11px]"><p className={ready?"text-neutral-700":"text-neutral-500"}>{ready?"● Online":device?"Offline":"Chưa chọn máy"}</p>{ready&&<p className="text-neutral-500">{store.enabled?statusLabel(store.status):"Sẽ bật nhạc"}</p>}</div>
        </label>;})}
        {!loading&&!available.length&&<p className="mt-3 text-xs text-neutral-500">Chọn máy phát đang online trước. <button className="underline" disabled={busy} onClick={onDevices}>Quản lý thiết bị</button></p>}
        {error&&<p role="alert" className="mt-3 whitespace-pre-line rounded-lg bg-neutral-100 p-2 text-xs text-neutral-800">{error}</p>}
      </div>
      <div className="space-y-2 border-t border-neutral-100 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <p className="text-xs leading-5 text-neutral-500">Phát thủ công, giữ nguyên âm lượng và lịch đã lưu. Chi nhánh đang tắt sẽ được bật.{enableCount>0?" ("+enableCount+" đang tắt)":""}</p>
        <div className="flex gap-2"><button className={btn+" flex-1"} disabled={busy} onClick={onClose}>Hủy</button><button className={primary+" flex-[2]"} disabled={busy||loading||!chosen.length} onClick={()=>onSubmit(chosen)}>{busy?"Đang gửi…":"Phát tại "+chosen.length+" chi nhánh"}</button></div>
      </div>
    </div>
  </div>;
}
export default function MusicDashboard(){
  const auth=useAuth();
  return <MusicDashboardContent user={auth.user}/>;
}

export function MusicDashboardContent({user,mobile=false}:{user:any;mobile?:boolean}){
  const [tab,setTab]=useState<(typeof tabs)[number]>("Tổng quan");
  const [stores,setStores]=useState<Store[]>([]),[playlists,setPlaylists]=useState<Playlist[]>([]);
  const playlistRequest=useRef(0);
  const [devices,setDevices]=useState<MusicDevice[]>([]),[devicesLoaded,setDevicesLoaded]=useState(false),[deviceError,setDeviceError]=useState("");
  const devicesRequest=useRef(0);
  const [library,setLibrary]=useState<Library|null>(null),[source,setSource]=useState(""),[query,setQuery]=useState(""),[offset,setOffset]=useState(0);
  const [selected,setSelected]=useState<string[]>([]),[targetPlaylist,setTargetPlaylist]=useState("");
  const [uploadPlaylist,setUploadPlaylist]=useState("");
  const [remote,setRemote]=useState<RemotePlaySource|null>(null),[remoteSelected,setRemoteSelected]=useState<string[]>([]),[remoteIssue,setRemoteIssue]=useState(""),[remoteChecking,setRemoteChecking]=useState(false);
  const [error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[progress,setProgress]=useState("");
  const [editing,setEditing]=useState<Playlist|null>(null),[drag,setDrag]=useState(-1),[preview,setPreview]=useState<Track|null>(null),[previewUrl,setPreviewUrl]=useState("");
  const [scheduleBranch,setScheduleBranch]=useState("");
  const [linkOpen,setLinkOpen]=useState(false),[link,setLink]=useState(""),[linkTitle,setLinkTitle]=useState(""),[linkPlaylist,setLinkPlaylist]=useState("");
  const [editTrack,setEditTrack]=useState<Track|null>(null);
  const [renaming,setRenaming]=useState<Playlist|null>(null);
  const [confirmation,setConfirmation]=useState<Confirmation|null>(null);
  const [branchJobs,setBranchJobs]=useState<Record<string,BranchJob>>({});
  const branchInFlight=useRef(new Set<string>());
  const operation=useRef(false),linkAbort=useRef<AbortController|null>(null);
  useEffect(()=>()=>linkAbort.current?.abort(),[]);
  const [storeError,setStoreError]=useState("");
  const [storeLoaded,setStoreLoaded]=useState(false);
  const libraryRequest=useRef(0),storeRequest=useRef(0);
  const lastGoodStore=useRef<number|null>(null),lastGoodDevice=useRef<number|null>(null);
  const latestStoreTask=useRef<Promise<void>|null>(null),latestDeviceTask=useRef<Promise<void>|null>(null);
  const fastUntil=useRef(0),lastStoreCall=useRef(0),activeStoreCalls=useRef(0);
  const fastRefresh=()=>{fastUntil.current=Date.now()+10000;};
  const currentLibraryRefresh=useRef<()=>Promise<void>>(async()=>{});
  const [previewLoading,setPreviewLoading]=useState(false),[previewPlaying,setPreviewPlaying]=useState(false),[previewIssue,setPreviewIssue]=useState("");
  const [previewQueue,setPreviewQueue]=useState<Track[]>([]),[previewIndex,setPreviewIndex]=useState(0),[previewPlaylist,setPreviewPlaylist]=useState("");
  const previewAudio=useRef<HTMLAudioElement>(null),previewRequest=useRef(0);
  const closePreview=useCallback(()=>{
    previewRequest.current++;
    previewAudio.current?.pause();
    setPreview(null);setPreviewUrl("");setPreviewLoading(false);setPreviewPlaying(false);setPreviewIssue("");setPreviewQueue([]);setPreviewIndex(0);setPreviewPlaylist("");
  },[]);
  const reportPlayFailure=useCallback((e:unknown)=>{
    if(e instanceof DOMException&&e.name==="AbortError")return;
    if(e instanceof DOMException&&e.name==="NotAllowedError"){
      setPreviewIssue("Trình duyệt chặn tự phát. Bấm Play trên thanh nghe thử.");
    }else{
      setPreviewIssue("Không phát được bài này. Thử mở lại bài để lấy link mới hoặc kiểm tra định dạng/mạng.");
    }
  },[]);
  useEffect(()=>{
    const a=previewAudio.current;
    if(!previewUrl||!a)return;
    let active=true;
    if(getPair()){closePreview();return;}
    void a.play().catch(e=>{if(active)reportPlayFailure(e);});
    return()=>{active=false;a.pause();};
  },[previewUrl,closePreview,reportPlayFailure]);
  useEffect(()=>{
    const checkPair=()=>{if(getPair())closePreview();};
    window.addEventListener(PAIR_EVENT,checkPair);
    window.addEventListener("storage",checkPair);
    return()=>{previewRequest.current++;window.removeEventListener(PAIR_EVENT,checkPair);window.removeEventListener("storage",checkPair);};
  },[closePreview]);
  const input=useRef<HTMLInputElement>(null),folder=useRef<HTMLInputElement>(null),collection=useRef<HTMLInputElement>(null);
  const can=isAdmin(user);
  useEffect(()=>{if(!can)closePreview();},[can,closePreview]);
  // A forced refresh after a command must not be replaced by older polling data.
  // Concurrent callers follow the newest request before releasing their local lock.
  const refreshStores=useCallback(()=>{
    const seq=++storeRequest.current;lastStoreCall.current=Date.now();activeStoreCalls.current++;
    let task!:Promise<void>;task=(async()=>{
      try{
        const data=await musicApi<Store[]>("/status?all=1");
        if(seq===storeRequest.current){lastGoodStore.current=Date.now();setStores(data);setStoreError("");setStoreLoaded(true);}
        else if(seq<storeRequest.current&&latestStoreTask.current&&latestStoreTask.current!==task)await latestStoreTask.current;
      }catch(e){
        if(seq===storeRequest.current&&(lastGoodStore.current===null||Date.now()-lastGoodStore.current>=15000)){setStoreError(err(e));setStoreLoaded(true);}
        throw e;
      }finally{activeStoreCalls.current--;}
    })();
    latestStoreTask.current=task;return task;
  },[]);
  const refreshDevices=useCallback(()=>{
    const seq=++devicesRequest.current;
    let task!:Promise<void>;task=(async()=>{
      try{
        const d=await musicApi<MusicDevice[]>("/devices");
        if(seq===devicesRequest.current){lastGoodDevice.current=Date.now();setDevices(d);setDeviceError("");setDevicesLoaded(true);}
        else if(seq<devicesRequest.current&&latestDeviceTask.current&&latestDeviceTask.current!==task)await latestDeviceTask.current;
      }catch(e){
        if(seq===devicesRequest.current&&(lastGoodDevice.current===null||Date.now()-lastGoodDevice.current>=15000)){setDeviceError(err(e));setDevicesLoaded(true);}
        throw e;
      }
    })();
    latestDeviceTask.current=task;return task;
  },[]);
  const refreshPlaylists=useCallback(async()=>{const seq=++playlistRequest.current;const data=await musicApi<Playlist[]>("/playlists");if(seq===playlistRequest.current)setPlaylists(data);},[]);
  const refreshLibrary=useCallback(async()=>{const seq=++libraryRequest.current;const result=await musicApi<Library>("/library?offset="+offset+"&limit=100&source="+encodeURIComponent(source)+"&q="+encodeURIComponent(query));if(seq===libraryRequest.current)setLibrary(result);},[source,query,offset]);
  useEffect(()=>{currentLibraryRefresh.current=refreshLibrary;libraryRequest.current++;},[refreshLibrary]);
  useEffect(()=>{
    if(!can)return;let alive=true;let devicesRunning=false;
    const loadStores=(force=false)=>{
      if(document.hidden||activeStoreCalls.current)return;
      const interval=Date.now()<fastUntil.current?1000:4000;
      if(force||Date.now()-lastStoreCall.current>=interval-50)void refreshStores().catch(()=>{});
    };
    const loadDevices=async()=>{if(devicesRunning||document.hidden)return;devicesRunning=true;try{await refreshDevices();}catch{}finally{devicesRunning=false;}};
    const wake=()=>{loadStores(true);void loadDevices();};
    wake();const timer=window.setInterval(()=>loadStores(),1000),deviceTimer=window.setInterval(loadDevices,6000);
    void refreshPlaylists().catch(e=>{if(alive)setError(err(e));});
    window.addEventListener("focus",wake);document.addEventListener("visibilitychange",wake);
    return()=>{alive=false;storeRequest.current++;devicesRequest.current++;latestStoreTask.current=null;latestDeviceTask.current=null;clearInterval(timer);clearInterval(deviceTimer);window.removeEventListener("focus",wake);document.removeEventListener("visibilitychange",wake);};
  },[can,refreshStores,refreshDevices,refreshPlaylists]);
  useEffect(()=>{if(!can)return;const t=setTimeout(()=>void refreshLibrary().catch(e=>setError(err(e))),250);return()=>clearTimeout(t);},[can,refreshLibrary]);
  useEffect(()=>{if(!can)return;const refresh=()=>void refreshPlaylists().catch(e=>setError(err(e)));window.addEventListener("focus",refresh);return()=>window.removeEventListener("focus",refresh);},[can,refreshPlaylists]);
  useEffect(()=>{if(can&&(tab==="Playlist"||tab==="Tổng quan"||tab==="Lịch phát"))void refreshPlaylists().catch(e=>setError(err(e)));},[can,tab,refreshPlaylists]);
  const run=async(f:()=>Promise<any>)=>{
    if(operation.current)return;operation.current=true;setBusy(true);setError("");setNotice("");
    try{await f();fastRefresh();setNotice("Đã gửi / lưu thành công.");const checks=await Promise.allSettled([refreshStores(),refreshDevices(),refreshPlaylists(),currentLibraryRefresh.current()]);if(checks.some(r=>r.status==="rejected"))setError("Lệnh đã được gửi; chưa làm mới đầy đủ dữ liệu. Bấm Làm mới để kiểm tra.");}
    catch(e){setError(err(e));}finally{operation.current=false;setBusy(false);}
  };
  // Commands on different branches can run concurrently. A single branch is
  // serialized until its configuration refresh completes; unrelated UI stays active.
  const runBranch:BranchRunner=async(id,f,options={})=>{
    if(operation.current||branchInFlight.current.has(id))return;
    branchInFlight.current.add(id);
    setBranchJobs(old=>({...old,[id]:{pending:true,power:options.power,label:options.label||"Đang gửi lệnh…"}}));
    let issue="";
    try{
      await f();fastRefresh();
      const checks=await Promise.allSettled([refreshStores(),...(options.devices?[refreshDevices()]:[])]);
      if(checks.some(r=>r.status==="rejected"))issue="Đã gửi lệnh; chưa cập nhật được trạng thái. Bấm Làm mới để kiểm tra.";
    }catch(e){issue=err(e);fastRefresh();void refreshStores().catch(()=>{});}
    finally{
      branchInFlight.current.delete(id);
      setBranchJobs(old=>{const next={...old};if(issue)next[id]={pending:false,label:"",error:issue};else delete next[id];return next;});
    }
  };
  const allTransport=async(action:"AUTO"|"PAUSE")=>{
    await Promise.all(stores.filter(s=>s.enabled).map(s=>runBranch(s.branchId,()=>command(s.branchId,action))));
  };
  const appendTracks=(id:string,ids:string[])=>musicApi("/playlists/"+encodeURIComponent(id)+"/append","POST",{trackIds:[...new Set(ids)]});
  const customPlaylists=playlists.filter(p=>p.id!==OWN_PLAYLIST&&!p.kind);
  const ownName=playlists.find(p=>p.id===OWN_PLAYLIST)?.name||"Nhạc của tôi";
  const addToPlaylist=()=>run(async()=>{if(!targetPlaylist||!selected.length)return;await appendTracks(targetPlaylist,selected);setSelected([]);});
  async function refreshRemote(){
    setRemoteChecking(true);
    try{await Promise.all([refreshStores(),refreshDevices()]);}
    catch(e){setRemoteIssue(err(e));}
    finally{setRemoteChecking(false);}
  }
  function openRemote(source:RemotePlaySource){
    closePreview();setRemote(source);setRemoteSelected([]);setRemoteIssue("");void refreshRemote();
  }
  async function submitRemote(ids:string[]){
    if(!remote||!ids.length||operation.current||remoteChecking||storeError||deviceError||ids.some(id=>branchInFlight.current.has(id)))return;
    operation.current=true;setBusy(true);setNotice("");setRemoteIssue("");setError("");
    try{
      const response=await musicApi<RemotePlayResult>("/play-at-branches","POST",{kind:remote.kind,id:remote.id,branchIds:ids,enableDisabled:true},30000);
      const ok=response.results.filter(r=>r.ok),failed=response.results.filter(r=>!r.ok);
      const names=(id:string)=>stores.find(s=>s.branchId===id)?.branchName||id;
      if(ok.length){fastRefresh();setNotice("Đã gửi lệnh phát cho "+ok.map(r=>names(r.branchId)).join(", ")+". Đợi máy xác nhận phát.");}
      if(failed.length){setRemoteIssue(failed.map(r=>names(r.branchId)+": "+(r.message||"Chưa gửi được lệnh")).join("\n"));setRemoteSelected(failed.map(r=>r.branchId));}
      else setRemote(null);
      await Promise.allSettled([refreshStores(),refreshDevices()]);
    }catch(e){setRemoteIssue(err(e));}
    finally{operation.current=false;setBusy(false);}
  }
  async function uploadFiles(files:File[],isCollection=false){
    if(operation.current||!files.length)return;
    if(!library?.storageConfigured){setError("Chưa kết nối được kho nhạc.");return;}
    operation.current=true;setBusy(true);setError("");setNotice("");
    const failures:string[]=[];let count=0,duplicates=0;
    try{
      let rows:CollectionRow[]=[];
      if(isCollection){
        const manifest=files.find(f=>f.name==="manifest.json");if(!manifest)throw new Error("Chọn cả thư mục 1970 Collection có manifest.json và tracks/.");
        const raw=JSON.parse(await manifest.text());
        if(raw?.version!==1||!Array.isArray(raw?.tracks)||raw.tracks.length>2000)throw new Error("Manifest không hợp lệ.");
        rows=raw.tracks;
        if(rows.some(r=>r.license!=="CC0-1.0"||!r.sourceUrl?.startsWith("https://wsos.app/music/")))throw new Error("Manifest nguồn CC0 không hợp lệ.");
        files=rows.map(r=>files.find(f=>f.webkitRelativePath?.endsWith("/"+r.file)||f.name===r.file.split("/").pop())).filter((f):f is File=>!!f);
        if(files.length!==rows.length)throw new Error("Thiếu file nhạc trong thư mục Collection.");
      }else files=files.filter(f=>acceptedMusic.split(",").some(ext=>f.name.toLowerCase().endsWith(ext)));
      if(!files.length)throw new Error("Không có file nhạc đúng định dạng.");
      const sets=new Map<string,string[]>();const uploaded:string[]=[];
      for(let i=0;i<files.length;i++){
        const f=files[i],row=isCollection?rows[i]:undefined;
        setProgress(`${i+1}/${files.length} · ${f.name} · Đang kiểm tra…`);
        try{const r=await uploadTrack(f,"",p=>setProgress(`${i+1}/${files.length} · ${f.name} · ${p}%`),row);count++;uploaded.push(r.id);if(r.duplicate)duplicates++;
          if(row)sets.set(row.playlist,[...(sets.get(row.playlist)||[]),r.id]);
        }catch(e){failures.push(f.name+": "+err(e));}
      }
      if(isCollection){
        const existing=await musicApi<Playlist[]>("/playlists");
        for(const [name,ids] of sets){
          const p=existing.find(p=>p.name===name&&p.id!==OWN_PLAYLIST);
          if(p)await appendTracks(p.id,ids);
          else await musicApi("/playlists","POST",{name,description:"1970 Collection · WSOS CC0",shuffle:true,trackIds:ids});
        }
      }
      if(!isCollection&&uploadPlaylist&&uploaded.length){
        try{await appendTracks(uploadPlaylist,uploaded);}
        catch(e){failures.push("Nhạc đã lên thư viện, chưa thêm được vào playlist đã chọn: "+err(e));}
      }
      setNotice(count?`Nhập thành công ${count}/${files.length} bài (${duplicates} trùng đã bỏ qua upload).`:"");
      if(failures.length)setError(failures.slice(0,6).join("\n")+(failures.length>6?"\nCòn "+(failures.length-6)+" file lỗi.":""));
    }catch(e){setError(err(e));}
    finally{setProgress("");await Promise.allSettled([currentLibraryRefresh.current(),refreshPlaylists()]);operation.current=false;setBusy(false);}
  }
  async function importLink(){
    if(operation.current||!library?.storageConfigured)return;
    try{parseMediaUrl(link);}catch(e){setError(err(e));return;}
    operation.current=true;setBusy(true);setError("");setNotice("");
    const controller=new AbortController();linkAbort.current=controller;
    const timeout=window.setTimeout(()=>controller.abort(),20*60*1000);
    let imported=false;
    try{
      setProgress("Đang tải file từ nguồn…");
      const file=await downloadMusicLink(link,linkTitle,p=>setProgress("Đang tải từ nguồn · "+p),controller.signal);
      window.clearTimeout(timeout);linkAbort.current=null;
      setProgress("Đang kiểm tra định dạng và file trùng…");
      const result=await uploadTrack(file,"",p=>setProgress("Đang upload lên R2 · "+p+"%"));
      imported=true;
      if(linkPlaylist){
        const current=await musicApi<Playlist[]>("/playlists");
        const playlist=current.find(p=>p.id===linkPlaylist);
        if(!playlist)throw new Error("Playlist không còn tồn tại.");
        await appendTracks(playlist.id,[result.id]);
      }
      setLink("");setLinkTitle("");setLinkOpen(false);
      setNotice(result.duplicate?"File đã có trong thư viện"+(linkPlaylist?" và đã thêm vào playlist đã chọn.":"."):"Đã nhập nhạc vào thư viện"+(linkPlaylist?" và playlist.":"."));
    }catch(e){setError((imported?"File đã lên thư viện, nhưng chưa thêm được vào playlist: ":"")+err(e));}
    finally{window.clearTimeout(timeout);linkAbort.current=null;setProgress("");await Promise.allSettled([currentLibraryRefresh.current(),refreshPlaylists()]);operation.current=false;setBusy(false);}
  }
  async function choosePreview(t:Track,force=false){
    if(getPair()){closePreview();setError("Không nghe thử trên trình duyệt đang ghép làm máy phát cửa hàng.");return;}
    const a=previewAudio.current;
    if(!force&&preview?.id===t.id&&previewUrl&&a&&!a.error&&!previewLoading){
      if(a.paused)void a.play().catch(reportPlayFailure);else a.pause();
      return;
    }
    if(!force&&preview?.id===t.id&&previewLoading)return;
    const request=++previewRequest.current;
    a?.pause();
    setPreview(t);setPreviewUrl("");setPreviewPlaying(false);setPreviewIssue("");setPreviewLoading(true);
    try{
      const r=await musicApi<{url:string}>("/tracks/"+encodeURIComponent(t.id)+"/preview");
      if(request!==previewRequest.current)return;
      if(getPair()){closePreview();return;}
      if(!r?.url)throw new Error("Không nhận được link nghe thử.");
      setPreviewUrl(r.url);
    }catch(e){if(request===previewRequest.current)setPreviewIssue(err(e));}
    finally{if(request===previewRequest.current)setPreviewLoading(false);}
  }
  function testPlaylist(p:Playlist){
    if(getPair()){setError("Máy này đang ghép làm máy phát. Dùng trình duyệt chưa ghép để nghe thử.");return;}
    const queue=p.items.map(i=>i.track).filter(t=>t.status==="READY");
    if(!queue.length){setError("Playlist chưa có bài sẵn sàng để nghe thử.");return;}
    if(p.shuffle){for(let i=queue.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[queue[i],queue[j]]=[queue[j],queue[i]];}}
    setPreviewQueue(queue);setPreviewIndex(0);setPreviewPlaylist(p.name);void choosePreview(queue[0],true);
  }
  function movePreview(index:number){
    if(index<0||index>=previewQueue.length)return;
    setPreviewIndex(index);void choosePreview(previewQueue[index],true);
  }
  function testTrack(t:Track){setPreviewQueue([]);setPreviewIndex(0);setPreviewPlaylist("");void choosePreview(t);}
  const saveEditing=()=>run(async()=>{if(!editing||!editing.name.trim())return;const body={name:editing.name,description:editing.description,shuffle:editing.shuffle,trackIds:editing.items.map(i=>i.trackId)};await musicApi(editing.id?"/playlists/"+editing.id:"/playlists",editing.id?"PATCH":"POST",body);setEditing(null);});
  const move=(from:number,to:number)=>setEditing(p=>{if(!p||to<0||to>=p.items.length||from<0||from>=p.items.length)return p;const items=[...p.items];items.splice(to,0,items.splice(from,1)[0]);return {...p,items};});
  const trackActions=(t:Track)=><div className="flex shrink-0 flex-wrap justify-end gap-1"><button className={btn+(preview?.id===t.id?" border-neutral-500":"")} disabled={t.status!=="READY"||(previewLoading&&preview?.id===t.id)} onClick={()=>testTrack(t)} title={preview?.id===t.id&&previewPlaying?"Tạm dừng nghe thử":"Nghe thử"} aria-label={(preview?.id===t.id&&previewPlaying?"Tạm dừng ":"Nghe thử ")+t.title}>{preview?.id===t.id&&previewLoading?"…":<StudioIcon name={preview?.id===t.id&&previewPlaying?"pause":"play"} size={15}/>}</button><button className={btn} disabled={busy||t.status!=="READY"} onClick={()=>openRemote({kind:"TRACK",id:t.id,name:t.title})} title="Phát tại chi nhánh" aria-label={"Phát tại chi nhánh: "+t.title}>Phát tại CN</button><button className={btn} title="Yêu thích" aria-label={"Yêu thích "+t.title} disabled={busy} onClick={()=>run(()=>musicApi("/tracks/"+t.id,"PATCH",{favorite:!t.favorite}))}><StudioIcon name="heart" size={15} filled={t.favorite}/></button><button className={btn} disabled={busy} onClick={()=>setEditTrack(t)}>Sửa</button><button className={btn} disabled={busy} onClick={()=>run(()=>musicApi("/tracks/"+t.id,"PATCH",{status:t.status==="HIDDEN"?"READY":"HIDDEN"}))}>{t.status==="HIDDEN"?"Hiện":"Ẩn"}</button></div>;
  const playlistRenamed=(id:string,name:string)=>{
    // Ignore an older in-flight fetch, keep the new name visible immediately.
    playlistRequest.current++;
    setPlaylists(old=>old.map(p=>p.id===id?{...p,name}:p));
    setEditing(old=>old?.id===id?{...old,name}:old);
    setStores(old=>old.map(s=>s.playlistId===id?{...s,playlistName:name}:s));
    if(previewPlaylist===renaming?.name)setPreviewPlaylist(name);
    setRenaming(null);setNotice("Đã đổi tên album.");setError("");
    void refreshPlaylists().catch(()=>{});void refreshStores().catch(()=>{});
  };
  const enabled=stores.filter(s=>s.enabled),visibleStores=stores.filter(s=>s.enabled||s.paired);
  if(!can)return <div className={panel+" text-sm text-neutral-500"}>Chỉ Admin/Owner được quản lý thư viện nhạc.</div>;
  return <div className={styles.studio+" "+(mobile?"mx-auto w-full max-w-3xl min-w-0 space-y-3 pb-4":"mx-auto max-w-[1450px] space-y-4 pb-20")}>
    <header className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2.5"><Vinyl size={36}/><div><h1 className={styles.studioTitle}>Âm nhạc cửa hàng</h1><p className="text-[11px] text-neutral-500">The 1970</p></div></div><div className="flex shrink-0 items-center gap-2"><span className="text-[11px] text-neutral-500">{storeError?"Chưa cập nhật":!storeLoaded?"Đang tải…":enabled.filter(s=>s.status==="PLAYING").length+"/"+enabled.length+" đang phát"}</span><button className={btn+" flex items-center gap-1"} onClick={()=>run(async()=>{})} disabled={busy} aria-label="Làm mới"><StudioIcon name="refresh" size={14}/>{!mobile&&"Làm mới"}</button></div></header>
    <nav aria-label="Quản lý âm nhạc" className={styles.studioTabs}>{tabs.map(t=><button key={t} onClick={()=>{if(t!=="Thư viện"&&t!=="Playlist")closePreview();setTab(t);setNotice("");}} aria-pressed={tab===t} className={styles.studioTab}>{t}</button>)}</nav>
    {storeError&&<div role="alert" className="rounded-lg border border-neutral-300 bg-neutral-100 p-2.5 text-xs text-neutral-800">Chưa cập nhật chi nhánh: {storeError}</div>}
    {error&&<div role="alert" className="whitespace-pre-line rounded-lg border border-neutral-300 bg-neutral-100 p-3 text-xs text-neutral-800">{error}<button onClick={()=>setError("")} className="ml-3 underline">Đóng</button></div>}
    {(notice||progress)&&<div role="status" className="rounded-lg bg-neutral-100 p-3 text-xs text-neutral-800">{progress||notice}{linkAbort.current&&<button type="button" className="ml-2 underline" onClick={()=>linkAbort.current?.abort()}>Hủy tải link</button>}</div>}
      {preview&&<div className="sticky top-2 z-20 flex items-start gap-2 rounded-xl border border-neutral-200 bg-white p-2.5 shadow-sm">
        <TrackIcon/><div className="min-w-0 flex-1">
          {previewPlaylist&&<p className="mb-1 text-[10px] font-medium text-neutral-700">Nghe thử trên máy này · {previewPlaylist} · {previewIndex+1}/{previewQueue.length}</p>}<div className="flex flex-wrap items-center gap-2"><p className="truncate text-xs font-semibold">{preview.title}</p><span className="text-[10px] text-neutral-500">{previewLoading?"Đang lấy link…":previewPlaying?"Đang phát nghe thử":previewUrl?"Nghe thử":"Chưa phát"}</span></div>
          {previewUrl&&<audio ref={previewAudio} key={preview.id+previewUrl} controls preload="metadata" src={previewUrl} className="mt-1 h-9 w-full" onPlay={()=>{if(getPair())closePreview();}} onPlaying={()=>{setPreviewPlaying(true);setPreviewIssue("");}} onWaiting={()=>setPreviewPlaying(false)} onPause={()=>setPreviewPlaying(false)} onEnded={()=>{setPreviewPlaying(false);if(previewIndex+1<previewQueue.length)movePreview(previewIndex+1);}} onError={e=>{setPreviewPlaying(false);setPreviewIssue("Lỗi phát âm thanh ("+(e.currentTarget.error?.code||"không rõ")+"). Kiểm tra định dạng hoặc kết nối R2.");}}/>}
          {previewQueue.length>0&&<div className="mt-1 flex gap-1"><button className={btn} disabled={previewIndex<=0||previewLoading} onClick={()=>movePreview(previewIndex-1)}>Bài trước</button><button className={btn} disabled={previewIndex>=previewQueue.length-1||previewLoading} onClick={()=>movePreview(previewIndex+1)}>Bài tiếp</button></div>}{previewIssue&&<p role="alert" className="mt-1 text-[11px] text-neutral-700">{previewIssue}</p>}
        </div><button className={btn} onClick={closePreview}>Đóng</button>
      </div>}
    {tab==="Tổng quan"&&<>
      <div className={styles.stats}>{[["Điểm phát",enabled.length],["Đang phát",enabled.filter(s=>s.status==="PLAYING").length],["Cần kiểm tra",enabled.filter(s=>["OFFLINE","ERROR","BLOCKED","UNPAIRED"].includes(s.status)).length],["Thư viện",library?.count??"—"]].map(([n,v])=><div className={styles.stat} key={n}><div className={styles.statName}>{n}</div><div className={styles.statValue}>{storeError&&n!=="Thư viện"?"—":v}</div></div>)}</div>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">Cửa hàng <button className="ml-1 text-[11px] font-normal text-neutral-500 underline" onClick={()=>setTab("Thiết bị")}>{devicesLoaded&&!deviceError?devices.filter(d=>d.online).length+" máy online":"Thiết bị"}</button></h2><div className="flex gap-2"><button className={btn} disabled={busy||!!storeError||!enabled.length||enabled.some(s=>branchJobs[s.branchId]?.pending)} onClick={()=>void allTransport("AUTO")}>Auto tất cả</button><button className={btn} disabled={busy||!!storeError||!enabled.length||enabled.some(s=>branchJobs[s.branchId]?.pending)} onClick={()=>void allTransport("PAUSE")}>Dừng tất cả</button></div></div>
      {!storeLoaded&&!storeError&&<div className={panel+" text-sm text-neutral-500"}>Đang tải điểm phát…</div>}
      {storeLoaded&&!storeError&&!enabled.length&&<div className={panel+" text-sm text-neutral-500"}>Chưa có điểm phát. <button className="font-semibold text-neutral-900 underline" onClick={()=>setTab("Thiết bị")}>Bật điểm phát trong Thiết bị</button>.</div>}
      {mobile&&stores.some(s=>!s.enabled&&!s.paired)&&<div className="rounded-xl border border-neutral-200 bg-white p-3"><div className="mb-1 flex items-center justify-between gap-2"><h3 className="text-xs font-semibold">Chi nhánh chưa bật</h3><button className="text-xs underline" onClick={()=>setTab("Thiết bị")}>Quản lý</button></div>{stores.filter(s=>!s.enabled&&!s.paired).map(s=><div key={s.branchId} className="flex justify-between border-t border-neutral-100 py-2 text-xs"><span>{s.branchName}</span><span className="text-neutral-500">Chưa bật</span></div>)}</div>}
      <div className="grid gap-3 xl:grid-cols-3 md:grid-cols-2">{visibleStores.map(s=><StoreCard key={s.branchId} s={s} playlists={playlists} device={devices.find(d=>d.id===s.selectedDeviceId)} run={(f,o)=>runBranch(s.branchId,f,o)} refreshStores={async()=>{fastRefresh();await refreshStores();}} job={branchJobs[s.branchId]} locked={busy||!!storeError||!!branchJobs[s.branchId]?.pending} busy={busy||!!branchJobs[s.branchId]?.pending}/>)}</div>
    </>}
    {tab==="Thư viện"&&<div className={(mobile?"rounded-xl border border-neutral-200 bg-white p-2.5":panel)+" space-y-3"}>
      <div className="flex flex-wrap items-center justify-between gap-2"><div className={mobile?"grid w-full grid-cols-3 gap-0.5 rounded-lg bg-neutral-100 p-1":"flex gap-1 rounded-lg bg-neutral-100 p-1"}>{[["","Tất cả"],["OWN","Nhạc của tôi"],["COLLECTION","1970 Collection"]].map(([v,n])=><button className={"rounded-md px-1.5 py-2 text-xs "+(source===v?"bg-white font-semibold shadow-sm":"text-neutral-500")} key={v} onClick={()=>{setSource(v);setOffset(0);setSelected([]);}}>{n}</button>)}</div><div className={mobile?"w-full":"flex gap-2"}><input type="search" aria-label="Tìm bài hát" placeholder="Tên bài, nghệ sĩ…" className={field+(mobile?" w-full":"")} value={query} onChange={e=>{setQuery(e.target.value);setOffset(0);}}/></div></div>
      <div className="rounded-lg border border-dashed border-neutral-300 p-3" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void uploadFiles(Array.from(e.dataTransfer.files));}}>
        <div className="flex flex-wrap items-center gap-2">
          <input hidden ref={input} type="file" multiple accept={acceptedMusic} onChange={e=>{void uploadFiles(Array.from(e.target.files||[]));e.target.value="";}}/>
          <input hidden ref={el=>{folder.current=el;el?.setAttribute("webkitdirectory","");}} type="file" multiple onChange={e=>{void uploadFiles(Array.from(e.target.files||[]));e.target.value="";}}/>
          <input hidden ref={el=>{collection.current=el;el?.setAttribute("webkitdirectory","");}} type="file" multiple onChange={e=>{void uploadFiles(Array.from(e.target.files||[]),true);e.target.value="";}}/>
          <button className={primary} disabled={busy||!library?.storageConfigured} onClick={()=>input.current?.click()}><span className="flex items-center gap-1.5"><StudioIcon name="upload" size={15}/>Upload nhạc</span></button><button className={btn} disabled={busy||!library?.storageConfigured} onClick={()=>setLinkOpen(v=>!v)}>Nhập từ link</button>{!mobile&&<button className={btn} disabled={busy||!library?.storageConfigured} onClick={()=>folder.current?.click()}>Chọn thư mục</button>}<button className={btn+" border-neutral-300 text-neutral-700"} disabled={busy||!library?.storageConfigured} onClick={()=>collection.current?.click()}>Nhập 1970 Collection</button>
          <div className="flex w-full flex-wrap items-center gap-2"><label className="text-xs text-neutral-500" htmlFor="music-upload-playlist">Thêm vào playlist</label><select id="music-upload-playlist" className={field+" flex-1"} value={uploadPlaylist} disabled={busy} onChange={e=>setUploadPlaylist(e.target.value)}><option value="">{ownName} (tự động)</option>{customPlaylists.map(p=><option key={p.id} value={p.id}>{ownName} + {p.name}</option>)}</select></div>
          <span className="w-full text-[11px] text-neutral-500">MP3, M4A, MP4, WEBM… · 1 GB/file · 24 giờ. Nhạc tự tải xuất hiện trong {ownName}; Collection theo playlist riêng.</span>
        </div>
      </div>
      {linkOpen&&<form onSubmit={e=>{e.preventDefault();void importLink();}} className="space-y-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3">
        <div className="flex items-center justify-between"><h3 className="text-xs font-semibold">Nhập file từ link</h3><button type="button" className={btn} disabled={busy} onClick={()=>setLinkOpen(false)}>Đóng</button></div>
        <input aria-label="Link file nhạc" type="url" required placeholder="https://…/music.mp3" className={field+" w-full"} value={link} disabled={busy} onChange={e=>setLink(e.target.value)}/>
        <input aria-label="Tên nhạc tùy chọn" placeholder="Tên nhạc (tùy chọn)" className={field+" w-full"} value={linkTitle} disabled={busy} onChange={e=>setLinkTitle(e.target.value)}/>
        <select aria-label="Thêm vào playlist" className={field+" w-full"} value={linkPlaylist} disabled={busy} onChange={e=>setLinkPlaylist(e.target.value)}><option value="">{ownName} (tự động)</option>{customPlaylists.map(p=><option key={p.id} value={p.id}>{ownName} + {p.name}</option>)}</select>
        <button className={primary+" w-full"} type="submit" disabled={busy||!link.trim()||!library?.storageConfigured}>Tải và thêm vào hệ thống</button>
        <p className="text-[11px] leading-4 text-neutral-500">Link tải trực tiếp được phép, tối đa 250 MB, cần nguồn cho phép tải từ trình duyệt (CORS). Link trang YouTube không phải file MP3. Video do bạn tải lên có thể tải qua YouTube Studio rồi upload file.</p>
      </form>}
      {!library?.storageConfigured&&<p className="text-xs text-neutral-700">{library?"Chưa cấu hình R2. Chức năng upload chỉ bật sau khi kết nối.":"Đang kiểm tra thư viện và lưu trữ…"}</p>}
      {selected.length>0&&<div className="flex flex-wrap items-center gap-2 rounded-lg bg-neutral-50 p-2 text-xs"><b>{selected.length} đã chọn</b><select className={field} value={targetPlaylist} onChange={e=>setTargetPlaylist(e.target.value)}><option value="">Chọn playlist</option>{customPlaylists.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><button className={btn} disabled={!targetPlaylist||busy} onClick={addToPlaylist}>Thêm vào playlist</button><button className={btn} disabled={busy} onClick={()=>run(async()=>{for(const id of selected)await musicApi("/tracks/"+id,"PATCH",{status:"HIDDEN"});setSelected([]);})}>Ẩn bài đã chọn</button><button className={btn} onClick={()=>setSelected([])}>Bỏ chọn</button></div>}
      {mobile?<div className="divide-y divide-neutral-100">
        <label className="flex items-center gap-2 border-b border-neutral-100 px-1 py-2 text-xs text-neutral-500"><input type="checkbox" checked={!!library?.tracks.length&&library.tracks.every(t=>selected.includes(t.id))} onChange={e=>setSelected(old=>e.target.checked?[...new Set([...old,...(library?.tracks.map(t=>t.id)||[])])]:old.filter(id=>!library?.tracks.some(t=>t.id===id)))}/> Chọn tất cả trang này</label>
        {library?.tracks.map(t=><article key={t.id} className={"space-y-2 py-2.5 "+(t.status==="HIDDEN"?"opacity-60":"")}>
          <div className="flex items-center gap-2"><input aria-label={"Chọn "+t.title} type="checkbox" checked={selected.includes(t.id)} onChange={e=>setSelected(old=>e.target.checked?[...old,t.id]:old.filter(id=>id!==t.id))}/><TrackIcon/><div className="min-w-0 flex-1"><p className="break-words text-xs font-semibold">{t.title}</p><p className="truncate text-[11px] text-neutral-500">{t.artist||"—"} · {t.genre||"Khác"}</p></div><span className="shrink-0 text-[11px] tabular-nums text-neutral-500">{durationText(t.duration)}</span></div>
          <div className="flex flex-wrap items-center justify-between gap-1.5"><span className="text-[10px] text-neutral-500">{t.source==="COLLECTION"?"1970 Collection":"Nhạc của tôi"}{t.status==="HIDDEN"?" · Đang ẩn":""}{t.sourceUrl&&<a href={t.sourceUrl} target="_blank" rel="noreferrer" className="ml-1 underline">Nguồn</a>}</span>{trackActions(t)}</div>
        </article>)}
      </div>:<div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-xs"><thead className="border-b bg-neutral-50 text-neutral-500"><tr><th className="p-2"><input aria-label="Chọn trang" type="checkbox" checked={!!library?.tracks.length&&library.tracks.every(t=>selected.includes(t.id))} onChange={e=>setSelected(old=>e.target.checked?[...new Set([...old,...(library?.tracks.map(t=>t.id)||[])])]:old.filter(id=>!library?.tracks.some(t=>t.id===id)))}/></th><th className="p-2">Bài hát</th><th className="p-2">Thể loại</th><th className="p-2">Nguồn</th><th className="p-2 text-right">Thời lượng</th><th className="p-2 text-right">Thao tác</th></tr></thead><tbody>{library?.tracks.map(t=><tr key={t.id} className={"border-b border-neutral-100 "+(t.status==="HIDDEN"?"opacity-50":"")}><td className="p-2"><input aria-label={"Chọn "+t.title} type="checkbox" checked={selected.includes(t.id)} onChange={e=>setSelected(old=>e.target.checked?[...old,t.id]:old.filter(id=>id!==t.id))}/></td><td className="p-2"><div className="flex items-center gap-2"><TrackIcon/><div><div className="font-medium">{t.title}</div><div className="text-neutral-500">{t.artist||"—"}</div></div></div></td><td className="p-2">{t.genre||"—"}</td><td className="p-2">{t.source==="COLLECTION"?"1970 Collection":"Nhạc của tôi"}{t.license&&<div className="text-[10px] text-neutral-500" title={t.license}>{t.license.slice(0,26)}</div>}{t.sourceUrl&&<a href={t.sourceUrl} target="_blank" rel="noreferrer" className="text-[10px] text-neutral-500 underline">Nguồn</a>}</td><td className="p-2 text-right tabular-nums">{durationText(t.duration)}</td><td className="p-2">{trackActions(t)}</td></tr>)}</tbody></table></div>}
      {!library?.tracks.length&&<p className="py-6 text-center text-sm text-neutral-500">{library?"Chưa có bài hát phù hợp.":"Đang tải thư viện…"}</p>}
      <div className="flex items-center justify-between gap-2 text-xs text-neutral-500"><span>{library?.total??0} bài · {( (library?.bytes??0)/1024/1024).toFixed(1)} MB toàn thư viện</span><div className="flex gap-2"><button className={btn} disabled={offset<=0} onClick={()=>setOffset(o=>Math.max(0,o-100))}>Trước</button><button className={btn} disabled={offset+100>=(library?.total??0)} onClick={()=>setOffset(o=>o+100)}>Sau</button></div></div>
      
    </div>}
    {tab==="Playlist"&&<><div className="flex items-center justify-between"><h2 className="text-sm font-semibold">{playlists.length} playlist</h2><button className={primary} onClick={()=>setEditing({id:"",name:"",description:"",shuffle:true,items:[]})}>+ Playlist</button></div><div className={mobile?"grid grid-cols-1 gap-2 sm:grid-cols-2":"grid gap-3 sm:grid-cols-2 xl:grid-cols-4"}>{playlists.map(p=><div key={p.id} className="min-w-0 rounded-xl border border-neutral-200 bg-white p-2.5"><button className={mobile?"flex w-full min-w-0 items-center gap-3 text-left":"w-full text-left"} onClick={()=>setEditing({...p,items:[...p.items]})}><div className={mobile?"flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-white":"flex aspect-[2.5/1] items-center rounded-lg p-3 text-white"} style={{background:"#eeeeee",color:"#171717"}}><Vinyl size={mobile?30:42}/>{!mobile&&<span className="ml-3 text-sm font-semibold">{p.name}</span>}</div><div className="min-w-0 flex-1">{mobile&&<p className="break-words text-sm font-semibold">{p.name}</p>}<p className={(mobile?"mt-1":"mt-2")+" text-xs text-neutral-500"}>{p.items.length} bài · {p.kind==="OWN"?"Tự động cập nhật":p.shuffle?"Ngẫu nhiên":"Theo thứ tự"}</p></div></button><div className="mt-2 flex flex-col gap-1.5"><button className={primary+" w-full"} disabled={busy||!p.items.some(i=>i.track.status==="READY")} onClick={()=>openRemote({kind:"PLAYLIST",id:p.id,name:p.name})}><span className="flex items-center justify-center gap-1.5"><StudioIcon name="play" size={15}/>Phát tại chi nhánh</span></button><div className="flex flex-wrap gap-1.5"><button className={btn+" flex-1"} disabled={!p.items.some(i=>i.track.status==="READY")||previewLoading} onClick={()=>testPlaylist(p)}>Nghe thử</button><button type="button" className={btn} disabled={busy} aria-label={"Đổi tên album "+p.name} onClick={()=>setRenaming(p)}>Đổi tên</button><button className={btn} disabled={busy} onClick={()=>setEditing({...p,items:[...p.items]})}>{p.kind==="OWN"?"Xem":"Sửa"}</button></div></div></div>)}</div>{editing?.kind==="OWN"&&<div className={panel+" space-y-2"}><div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">{ownName} · {editing.items.length} bài</h3><button className={btn} onClick={()=>setEditing(null)}>Đóng</button></div><p className="text-xs text-neutral-500">Tự cập nhật tất cả nhạc riêng sẵn sàng phát. Ẩn bài trong Thư viện để loại khỏi playlist.</p>{(playlists.find(p=>p.id===OWN_PLAYLIST)?.items||editing.items).map(i=><div key={i.trackId} className="flex items-center gap-2 border-t py-2 text-xs"><div className="min-w-0 flex-1 break-words">{i.track.title}</div><button className={btn} disabled={busy} onClick={()=>openRemote({kind:"TRACK",id:i.trackId,name:i.track.title})}>Phát tại CN</button></div>)}</div>}{editing&&editing.kind!=="OWN"&&<div className={panel+" space-y-3"}><div className="flex flex-wrap gap-2"><input className={field+" min-w-0 flex-1 basis-40"} placeholder="Tên playlist" value={editing.name} onChange={e=>setEditing(p=>p?{...p,name:e.target.value}:p)}/><input className={field+" min-w-0 flex-1 basis-40"} placeholder="Mô tả" value={editing.description} onChange={e=>setEditing(p=>p?{...p,description:e.target.value}:p)}/><label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={editing.shuffle} onChange={e=>setEditing(p=>p?{...p,shuffle:e.target.checked}:p)}/> Phát ngẫu nhiên</label></div><p className="text-xs text-neutral-500">Thêm bài từ Thư viện → chọn bài → Thêm vào playlist. {mobile?"Dùng ↑ ↓ để đổi thứ tự.":"Kéo thả để đổi thứ tự."}</p>{editing.items.map((i,n)=><div key={i.trackId} draggable onDragStart={()=>setDrag(n)} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();move(drag,n);setDrag(-1);}} className="flex items-center gap-2 rounded-lg border p-2 text-xs"><span className="cursor-grab text-neutral-400">⠿</span><span className="w-5 text-neutral-400">{n+1}</span><div className="min-w-0 flex-1 break-words">{i.track.title} <span className="text-neutral-400">{i.track.artist}</span></div><button className={btn} onClick={()=>move(n,n-1)} disabled={n===0}>↑</button><button className={btn} onClick={()=>move(n,n+1)} disabled={n===editing.items.length-1}>↓</button><button className={btn} onClick={()=>setEditing(p=>p?{...p,items:p.items.filter(x=>x.trackId!==i.trackId)}:p)}>×</button></div>)}<div className="flex flex-wrap gap-2"><button className={primary} disabled={busy||!editing.name.trim()} onClick={saveEditing}>Lưu playlist</button><button className={btn} onClick={()=>setEditing(null)}>Đóng</button>{editing.id&&<button className={btn+" text-neutral-800"} disabled={busy} onClick={()=>setConfirmation({message:"Xóa playlist này? File nhạc không bị xóa.",action:async()=>{await musicApi("/playlists/"+editing.id,"DELETE");setEditing(null);}})}>Xóa playlist</button>}</div></div>}</>}
    {tab==="Lịch phát"&&<><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">Lịch theo chi nhánh · UTC+7</h2><select className={field} value={scheduleBranch} onChange={e=>setScheduleBranch(e.target.value)}><option value="">Tất cả điểm phát</option>{enabled.map(s=><option key={s.branchId} value={s.branchId}>{s.branchName}</option>)}</select></div>{enabled.filter(s=>!scheduleBranch||s.branchId===scheduleBranch).map(s=><ScheduleEditor key={s.branchId} store={s} playlists={playlists} run={(f,o)=>runBranch(s.branchId,f,{label:"Đang lưu lịch…",...o})} job={branchJobs[s.branchId]} locked={busy||!!storeError||!!branchJobs[s.branchId]?.pending}/>)}{!enabled.length&&<p className="text-xs text-neutral-500">Bật điểm phát trong Thiết bị trước.</p>}</>}
    {tab==="Thiết bị"&&<DeviceManager stores={stores} playlists={playlists} devices={devices} busy={busy} loading={!devicesLoaded||!storeLoaded} error={deviceError||storeError} storeError={storeError} run={runBranch} jobs={branchJobs} confirm={setConfirmation}/>}
    {tab==="Cài đặt"&&<div className={panel+" divide-y divide-neutral-100"}>{[["Lưu trữ Cloudflare R2",library?.storageConfigured?"Đã có cấu hình":"Chưa cấu hình"],["Dung lượng thư viện",((library?.bytes||0)/1024/1024).toFixed(1)+" MB"],["Múi giờ","Việt Nam (UTC+7)"],["Tự động phát","Tự phát trên máy Admin chọn; thử lại khi có thao tác nếu trình duyệt chặn"],["Phân quyền","Admin chọn máy, bật/tắt và cấp playlist; máy phát được chỉnh âm lượng, tạm dừng/phát lại và chọn playlist được cấp"],["Đồng bộ","1,5 giây / máy phát · báo ngay khi đổi trạng thái · giám sát 1 giây sau lệnh, bình thường 4 giây"],["An toàn khi mất mạng","Dừng nếu mất liên lạc quá 26 giây"],["Chuyển đổi file","Công cụ FFmpeg cục bộ trong ZIP Backend"]].map(([n,v])=><div key={n} className="flex flex-wrap justify-between gap-2 py-3 text-xs"><span className="font-medium">{n}</span><span className="text-neutral-500">{v}</span></div>)}</div>}
    {renaming&&<RenamePlaylistDialog key={renaming.id} playlist={renaming} onClose={()=>setRenaming(null)} onSaved={playlistRenamed}/>}
    {remote&&<RemotePlayDialog source={remote} stores={stores} devices={devices.filter(d=>!branchJobs[d.branchId]?.pending)} busy={busy} loading={remoteChecking} usable={devicesLoaded&&storeLoaded&&!storeError&&!deviceError} error={remoteIssue||storeError||deviceError} selected={remoteSelected} onSelected={setRemoteSelected} onClose={()=>setRemote(null)} onSubmit={ids=>void submitRemote(ids)} onRefresh={()=>void refreshRemote()} onDevices={()=>{setRemote(null);setTab("Thiết bị");}}/>}
    {editTrack&&<div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30 p-4" role="dialog" aria-modal="true" aria-label="Sửa thông tin bài hát"><form className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-4 shadow-xl" onSubmit={e=>{e.preventDefault();void run(async()=>{await musicApi("/tracks/"+editTrack.id,"PATCH",{title:editTrack.title,artist:editTrack.artist,genre:editTrack.genre});setEditTrack(null);});}}><h2 className="text-sm font-semibold">Sửa bài hát</h2><label className="block text-xs text-neutral-500">Tên bài<input required className={field+" mt-1 w-full"} value={editTrack.title} onChange={e=>setEditTrack(t=>t?{...t,title:e.target.value}:t)}/></label><label className="block text-xs text-neutral-500">Nghệ sĩ<input className={field+" mt-1 w-full"} value={editTrack.artist} onChange={e=>setEditTrack(t=>t?{...t,artist:e.target.value}:t)}/></label><label className="block text-xs text-neutral-500">Thể loại<input className={field+" mt-1 w-full"} value={editTrack.genre} onChange={e=>setEditTrack(t=>t?{...t,genre:e.target.value}:t)}/></label>{error&&<p role="alert" className="text-xs text-neutral-800">{error}</p>}<div className="flex gap-2"><button type="button" className={btn+" flex-1"} disabled={busy} onClick={()=>setEditTrack(null)}>Đóng</button><button className={primary+" flex-1"} disabled={busy||!editTrack.title.trim()}>Lưu</button></div></form></div>}
    {confirmation&&<div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30 p-4" role="dialog" aria-modal="true" aria-label="Xác nhận"><div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-4 shadow-xl"><p className="text-sm font-medium">{confirmation.message}</p><div className="flex gap-2"><button className={btn+" flex-1"} onClick={()=>setConfirmation(null)}>Hủy</button><button className={primary+" flex-1"} disabled={busy||!!(confirmation.branchId&&branchJobs[confirmation.branchId]?.pending)} onClick={()=>{const value=confirmation;setConfirmation(null);if(value.branchId)void runBranch(value.branchId,value.action,value.options);else void run(value.action);}}>Xác nhận</button></div></div></div>}
  </div>;
}
