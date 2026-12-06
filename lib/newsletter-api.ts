import { API_BASE } from '@/lib/api-base';
import { getTokenFromStorage } from '@/lib/current-user';
export type Subscriber={id:string;email:string;language:string;status:string;createdAt:string;unsubscribedAt:string|null};
export type SubscriberPage={items:Subscriber[];total:number;page:number;pageSize:number};
async function request(path:string,init?:RequestInit){
  const token=getTokenFromStorage();
  const response=await fetch(`${API_BASE}/website/newsletter${path}`,{...init,cache:'no-store',headers:{Accept:'application/json',...(token?{Authorization:`Bearer ${token}`}:{})}});
  const json=await response.json().catch(()=>null);
  if(!response.ok)throw new Error(json?.message||`Không tải được danh sách (${response.status}).`);
  return json?.data||json;
}
export function listSubscribers(q:string,status:string,page:number):Promise<SubscriberPage>{return request(`?${new URLSearchParams({q,status,page:String(page)})}`);}
export function unsubscribeEmail(id:string){return request(`/${encodeURIComponent(id)}/unsubscribe`,{method:'PATCH'});}
