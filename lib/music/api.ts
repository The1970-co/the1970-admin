import { apiFetch } from "@/lib/api";

export type Track={id:string;title:string;artist:string;genre:string;source:"OWN"|"COLLECTION";license:string;sourceUrl:string|null;contentType:string;sizeBytes:number;duration:number;status:string;favorite:boolean;sha256:string};
export type Playlist={id:string;name:string;description:string;shuffle:boolean;items:{id:string;trackId:string;position:number;track:Track}[]};
export type Rule={days:number[];start:string;end:string;playlistId:string};
export type Store={branchId:string;branchName:string;enabled:boolean;paired:boolean;deviceName:string|null;status:string;playlistId:string|null;playlistName:string|null;track:Pick<Track,"id"|"title"|"artist"|"duration">|null;position:number;volume:number;mode:"AUTO"|"MANUAL";manualPlaylistId:string|null;desiredPlaying:boolean;manualPlaying:boolean;schedule:Rule[];heartbeatAt:string|null;lastError:string|null;revision:number};
export type Library={tracks:Track[];total:number;bytes:number;count:number;storageConfigured:boolean};
export type Pair={branchId:string;deviceKey:string};
export const PAIR_KEY="the1970.music.device.v1";
export const PAIR_EVENT="the1970:music-device-changed";
export function getPair():Pair|null{
  try{const p=JSON.parse(localStorage.getItem(PAIR_KEY)||"null");return p?.branchId&&p?.deviceKey?p:null;}catch{return null;}
}
export function savePair(p:Pair|null){
  if(p)localStorage.setItem(PAIR_KEY,JSON.stringify(p));else localStorage.removeItem(PAIR_KEY);
  window.dispatchEvent(new Event(PAIR_EVENT));
}
export class MusicHttpError extends Error{constructor(message:string,public status:number){super(message);}}
export async function musicApi<T=any>(path:string,method="GET",body?:unknown,timeoutMs=12000):Promise<T>{
  const res=await apiFetch("/music"+path,{method,redirectOnUnauthorized:false,timeoutMs,...(body!==undefined?{body:JSON.stringify(body)}:{})});
  const data=await res.json().catch(()=>null);
  if(!res.ok)throw new MusicHttpError(Array.isArray(data?.message)?data.message.join(", "):data?.message||"Không kết nối được module âm nhạc.",res.status);
  return data as T;
}
export const storePath=(id:string,suffix="")=>"/stores/"+encodeURIComponent(id)+suffix;
export const command=(id:string,action:string,extra:Record<string,unknown>={})=>musicApi(storePath(id,"/command"),"POST",{action,...extra});
export const statusLabel=(s:string)=>({PLAYING:"Đang phát",PAUSED:"Tạm dừng",STOPPED:"Đã dừng",OFFLINE:"Mất kết nối",UNPAIRED:"Chưa ghép máy",DISABLED:"Chưa bật",BUFFERING:"Đang tải",BLOCKED:"Cần bật âm thanh",ERROR:"Lỗi phát",SYNCING:"Đang đồng bộ"}[s]||s);
export function durationText(seconds:number){const s=Number.isFinite(seconds)?Math.max(0,Math.floor(seconds)):0;const h=Math.floor(s/3600),m=Math.floor(s/60)%60,ss=String(s%60).padStart(2,"0");return h?h+":"+String(m).padStart(2,"0")+":"+ss:m+":"+ss;}
export function isAdmin(u:any){return [u?.role,...(Array.isArray(u?.roles)?u.roles:[])].some(r=>["owner","admin"].includes(String(r).toLowerCase()));}
export function statusColor(s:string){return s==="PLAYING"?"text-emerald-600":s==="ERROR"||s==="OFFLINE"?"text-rose-600":s==="BLOCKED"||s==="SYNCING"||s==="BUFFERING"?"text-amber-600":"text-neutral-500";}
