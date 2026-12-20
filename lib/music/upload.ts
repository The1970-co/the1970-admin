import { musicApi } from "./api";
import { sha256File } from "./sha256";
export const MAX_MUSIC_BYTES=1024*1024*1024;
const MAX_DURATION=24*60*60;
export type CollectionRow={file:string;title:string;artist:string;genre:string;playlist:string;sourceUrl:string;license:string;sha256:string;bytes:number;duration:number};
export const acceptedMusic=".mp3,.m4a,.mp4,.webm,.ogg,.opus,.wav,.flac,.aac";
async function readDuration(file:File):Promise<number>{
  const url=URL.createObjectURL(file);
  const a=new Audio();
  return new Promise((resolve,reject)=>{
    let finished=false;
    const done=(n?:number,message?:string)=>{
      if(finished)return;
      finished=true;
      clearTimeout(timer);
      a.onloadedmetadata=null;
      a.onerror=null;
      a.pause();
      a.removeAttribute("src");
      a.load();
      URL.revokeObjectURL(url);
      if(typeof n==="number"&&Number.isFinite(n)&&n>MAX_DURATION)reject(new Error("File nhạc dài quá 24 giờ."));
      else if(typeof n==="number"&&Number.isFinite(n)&&n>0)resolve(n);
      else reject(new Error(message||"Không đọc được âm thanh. Dùng công cụ chuyển đổi MP3 kèm theo."));
    };
    const timer=window.setTimeout(()=>done(undefined,"Hết thời gian đọc thông tin nhạc. Giữ tab mở và thử lại."),60000);
    a.onloadedmetadata=()=>done(a.duration);
    a.onerror=()=>done(undefined,"Trình duyệt không đọc được âm thanh ("+(a.error?.code||"không rõ")+"). Dùng công cụ chuyển đổi MP3 kèm theo.");
    a.preload="metadata";a.src=url;
  });
}
// Collection V1 contains ISO BMFF/M4A files. Read the movie header directly,
// avoiding one browser decoder per track and source-manifest rounding/padding.
function collectionDuration(data:ArrayBuffer):number{
  const view=new DataView(data);
  function box(start:number,end:number,wanted:string){
    for(let p=start;p+8<=end;){
      let size=view.getUint32(p),header=8;
      const type=String.fromCharCode(...new Uint8Array(data,p+4,4));
      if(size===1){
        if(p+16>end)break;
        size=Number(view.getBigUint64(p+8));header=16;
      }else if(size===0)size=end-p;
      if(!Number.isSafeInteger(size)||size<header||size>end-p)break;
      if(type===wanted)return {start:p+header,end:p+size};
      p+=size;
    }
    return null;
  }
  const moov=box(0,view.byteLength,"moov");
  const mvhd=moov&&box(moov.start,moov.end,"mvhd");
  if(mvhd&&mvhd.end-mvhd.start>=20){
    const p=mvhd.start,version=view.getUint8(p);
    let scale=0, duration=0;
    if(version===0){
      scale=view.getUint32(p+12);duration=view.getUint32(p+16);
    }else if(version===1&&mvhd.end-p>=32){
      scale=view.getUint32(p+20);duration=Number(view.getBigUint64(p+24));
    }
    const seconds=duration/scale;
    if(Number.isFinite(seconds)&&seconds>0&&seconds<=MAX_DURATION)return seconds;
  }
  throw new Error("Không đọc được thời lượng trong file M4A của Collection.");
}
function put(url:string,file:File,type:string,onProgress:(n:number)=>void):Promise<void>{
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();xhr.open("PUT",url);xhr.timeout=2*60*60*1000;xhr.setRequestHeader("Content-Type",type);
    xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress(Math.round(100*e.loaded/e.total));};
    xhr.onload=()=>xhr.status>=200&&xhr.status<300?resolve():reject(new Error("R2 upload thất bại ("+xhr.status+"). Kiểm tra CORS và cấu hình bucket."));
    xhr.onerror=()=>reject(new Error("Không upload được lên R2. Kiểm tra CORS/mạng."));
    xhr.ontimeout=()=>reject(new Error("Upload quá thời gian cho phép."));xhr.send(file);
  });
}
export async function uploadTrack(file:File,license:string,onProgress:(n:number)=>void,row?:CollectionRow){
  if(file.size>MAX_MUSIC_BYTES)throw new Error("File vượt 1 GB. Chia thành các phần nhỏ hơn rồi tải lại.");
  if(file.size===0)throw new Error("File nhạc rỗng.");
  const extension=file.name.split(".").pop()?.toLowerCase()||"";
  if(!acceptedMusic.split(",").includes("."+extension))throw new Error("Định dạng chưa được hỗ trợ.");
  const hash=await sha256File(file);
  if(row&&(row.sha256!==hash||row.bytes!==file.size))throw new Error("File không khớp manifest CC0.");
  const duration=row&&extension==="m4a"&&file.size<=32*1024*1024?collectionDuration(await file.arrayBuffer()):await readDuration(file);
  const name=file.name.replace(/\.[^.]+$/,"");
  const names=name.split(" - ");
  const data=await musicApi<{id:string;duplicate:boolean;url?:string;contentType?:string;status?:string}>("/tracks/upload","POST",{title:row?.title||names.slice(1).join(" - ")||name,artist:row?.artist||(names.length>1?names[0]:""),genre:row?.genre||"",source:row?"COLLECTION":"OWN",extension,sizeBytes:file.size,duration,sha256:hash,...(row?{license:row.license,sourceUrl:row.sourceUrl,rightsConfirmed:true}:license.trim()?{license:license.trim()}:{})});
  if(data.duplicate){onProgress(100);return {id:data.id,duplicate:true};}
  if(!data.url||!data.contentType)throw new Error("Không nhận được URL upload.");
  await put(data.url,file,data.contentType,onProgress);
  await musicApi("/tracks/"+encodeURIComponent(data.id)+"/complete","POST",undefined,120000);
  return {id:data.id,duplicate:false};
}
