// Fetch only direct, authorized media files from the browser. No server proxy,
// no account credentials or downloader for restricted streaming pages.
export const MAX_LINK_BYTES=250*1024*1024;
const MIME:Record<string,string>={
  "audio/mpeg":"mp3","audio/mp3":"mp3","audio/mp4":"m4a","audio/x-m4a":"m4a","video/mp4":"mp4",
  "audio/webm":"webm","video/webm":"webm","audio/ogg":"ogg","application/ogg":"ogg",
  "audio/opus":"opus","audio/wav":"wav","audio/x-wav":"wav","audio/flac":"flac","audio/aac":"aac"
};
const extensions=new Set(Object.values(MIME));
export function parseMediaUrl(value:string){
  let url:URL;
  try{url=new URL(value.trim());}catch{throw new Error("Nhập đường dẫn HTTPS tới file nhạc.");}
  if(url.protocol!=="https:"||url.username||url.password)throw new Error("Chỉ hỗ trợ link HTTPS công khai, không cần đăng nhập.");
  const h=url.hostname.toLowerCase().replace(/\.$/,"");
  if(["youtube.com","youtu.be","youtube-nocookie.com","googlevideo.com","youtube.googleapis.com"].some(d=>h===d||h.endsWith("."+d)))throw new Error("Link YouTube không phải file nhạc trực tiếp. Hãy tải file được phép từ nguồn, rồi chọn Upload nhạc.");
  return url;
}
function fileInfo(url:URL,type:string,title:string){
  const mime=type.split(";")[0].trim().toLowerCase();
  let name=url.pathname.split("/").pop()||"";
  try{name=decodeURIComponent(name);}catch{}
  const ext=name.split(".").pop()?.toLowerCase()||"";
  const isFile=extensions.has(ext);
  const extension=MIME[mime]||(isFile&&(!mime||mime==="application/octet-stream"||mime==="binary/octet-stream")?ext:"");
  if(!extension)throw new Error("Link không trả về file audio/video hỗ trợ. Dùng link tải trực tiếp MP3, M4A, MP4…");
  const label=(title.trim()||(isFile?name.replace(/\.[^.]+$/,""):name)||"Nhạc nhập từ link").replace(/[\\/:*?"<>|\x00-\x1f]/g," ").trim().slice(0,180)||"Nhạc nhập từ link";
  return {name:label+"."+extension,type:mime||"application/octet-stream"};
}
export async function downloadMusicLink(value:string,title:string,onProgress:(text:string)=>void,signal?:AbortSignal){
  const url=parseMediaUrl(value);
  let res:Response;
  try{res=await fetch(url.href,{mode:"cors",credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store",signal});}
  catch(e){if(signal?.aborted)throw new Error("Đã hủy tải từ link.");throw new Error("Không tải được link. Nguồn có thể chặn CORS hoặc yêu cầu đăng nhập; tải file về rồi chọn Upload nhạc.");}
  if(!res.ok)throw new Error("Nguồn không trả về file ("+res.status+").");
  parseMediaUrl(res.url||url.href);
  const info=fileInfo(new URL(res.url||url.href),res.headers.get("content-type")||"",title);
  const total=Number(res.headers.get("content-length"))||0;
  if(total>MAX_LINK_BYTES){await res.body?.cancel();throw new Error("Nhập từ link tối đa 250 MB. File lớn hơn có thể chọn Upload nhạc (tối đa 1 GB).");}
  if(!res.body)throw new Error("Nguồn không trả về dữ liệu.");
  const reader=res.body.getReader();
  const chunks:BlobPart[]=[];let size=0;
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>MAX_LINK_BYTES)throw new Error("Nhập từ link tối đa 250 MB. Dùng Upload nhạc cho file lớn.");
      chunks.push(value.slice().buffer as ArrayBuffer);
      onProgress(total?Math.min(99,Math.round(size/total*100))+"%":(size/1024/1024).toFixed(1)+" MB");
    }
  }catch(e){await reader.cancel().catch(()=>{});throw e;}
  finally{reader.releaseLock();}
  if(!size)throw new Error("File rỗng.");
  return new File(chunks,info.name,{type:info.type});
}
