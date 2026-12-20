import { musicApi } from "./api";
export type CollectionRow={file:string;title:string;artist:string;genre:string;playlist:string;sourceUrl:string;license:string;sha256:string;bytes:number;duration:number};
export const acceptedMusic=".mp3,.m4a,.mp4,.webm,.ogg,.opus,.wav,.flac,.aac";
async function readDuration(file:File):Promise<number>{
  const url=URL.createObjectURL(file);
  const a=new Audio();
  return new Promise((resolve,reject)=>{
    const done=(n?:number)=>{clearTimeout(timer);a.removeAttribute("src");a.load();URL.revokeObjectURL(url); if(n&&Number.isFinite(n))resolve(n);else reject(new Error("Không đọc được âm thanh. Dùng công cụ chuyển đổi MP3 kèm theo."));};
    const timer=window.setTimeout(()=>done(),8000);
    a.onloadedmetadata=()=>done(a.duration);
    a.onerror=()=>done();
    a.preload="metadata";a.src=url;
  });
}
function put(url:string,file:File,type:string,onProgress:(n:number)=>void):Promise<void>{
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();xhr.open("PUT",url);xhr.timeout=180000;xhr.setRequestHeader("Content-Type",type);
    xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress(Math.round(100*e.loaded/e.total));};
    xhr.onload=()=>xhr.status>=200&&xhr.status<300?resolve():reject(new Error("R2 upload thất bại ("+xhr.status+"). Kiểm tra CORS và cấu hình bucket."));
    xhr.onerror=()=>reject(new Error("Không upload được lên R2. Kiểm tra CORS/mạng."));
    xhr.ontimeout=()=>reject(new Error("Upload quá thời gian cho phép."));xhr.send(file);
  });
}
export async function uploadTrack(file:File,license:string,onProgress:(n:number)=>void,row?:CollectionRow){
  if(file.size>80*1024*1024)throw new Error("File vượt 80 MB. Hãy chuyển sang MP3 trước.");
  const extension=file.name.split(".").pop()?.toLowerCase()||"";
  if(!acceptedMusic.split(",").includes("."+extension))throw new Error("Định dạng chưa được hỗ trợ.");
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer()))).map(n=>n.toString(16).padStart(2,"0")).join("");
  if(row&&(row.sha256!==hash||row.bytes!==file.size))throw new Error("File không khớp manifest CC0.");
  const duration=await readDuration(file);
  const name=file.name.replace(/\.[^.]+$/,"");
  const names=name.split(" - ");
  const data=await musicApi<{id:string;duplicate:boolean;url?:string;contentType?:string;status?:string}>("/tracks/upload","POST",{title:row?.title||names.slice(1).join(" - ")||name,artist:row?.artist||(names.length>1?names[0]:""),genre:row?.genre||"",source:row?"COLLECTION":"OWN",license:row?.license||license,sourceUrl:row?.sourceUrl,extension,sizeBytes:file.size,duration,sha256:hash,rightsConfirmed:true});
  if(data.duplicate){onProgress(100);return {id:data.id,duplicate:true};}
  if(!data.url||!data.contentType)throw new Error("Không nhận được URL upload.");
  await put(data.url,file,data.contentType,onProgress);
  await musicApi("/tracks/"+encodeURIComponent(data.id)+"/complete","POST");
  return {id:data.id,duplicate:false};
}
