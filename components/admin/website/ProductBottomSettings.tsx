"use client";
import {useRef,type CSSProperties} from 'react';
import FooterLinkRows from './FooterLinkRows';
import ImagePositionEditor from './ImagePositionEditor';
import {footerLinks,FOOTER_FONTS,type ProductDetailBottom} from '@/lib/product-detail-presets';
import type {SettingsArea} from './ProductSettingsDiagram';

type Props={area:SettingsArea;value:ProductDetailBottom;disabled:boolean;busy:boolean;error:string;patch:(change:Partial<ProductDetailBottom>)=>void;uploadBanner:(file:File)=>Promise<void>;uploadBackground:(file:File)=>Promise<void>};
export default function ProductBottomSettings({area,value:b,disabled,busy,error,patch,uploadBanner,uploadBackground}:Props){
 const bannerInput=useRef<HTMLInputElement>(null);const backgroundInput=useRef<HTMLInputElement>(null);
 const column=(index:number,change:Partial<ProductDetailBottom['footerColumns'][number]>)=>patch({footerColumns:b.footerColumns.map((item,i)=>i===index?{...item,...change}:item)});
 return <fieldset className="pds-fields" disabled={disabled||busy}>
 {area==='related'&&<>
  <section className="pds-card"><h3>Có thể bạn quan tâm</h3><p>Chọn tổng số gợi ý và số ảnh hiển thị cùng lúc trên một hàng máy tính.</p>
   <label className="pds-check"><input type="checkbox" checked={b.relatedEnabled} onChange={e=>patch({relatedEnabled:e.target.checked})}/> Hiện khu vực sản phẩm gợi ý</label>
   <div className="pds-grid"><label>Tổng số sản phẩm gợi ý<select value={b.relatedLimit} onChange={e=>patch({relatedLimit:Number(e.target.value)})}>{Array.from({length:33},(_,i)=>i+4).map(n=><option key={n}>{n}</option>)}</select><small>Ví dụ: 18 sản phẩm để khách duyệt.</small></label>
   <label>Số sản phẩm trên một hàng máy tính<select value={b.columns} onChange={e=>patch({columns:Number(e.target.value)})}>{[2,3,4,5,6].map(n=><option key={n}>{n}</option>)}</select><small>Áp dụng cùng kích thước thẻ cho hai danh sách.</small></label></div>
   <div className="pds-rail" style={{gridTemplateColumns:`repeat(${b.columns},minmax(0,1fr))`}}>{Array.from({length:b.columns},(_,i)=><div key={i}><div className="pds-photo-placeholder">Ảnh {i+1}</div><small>Tên sản phẩm</small></div>)}</div>
  </section>
  <section className="pds-card"><h3>Đã xem gần đây</h3><label className="pds-check"><input type="checkbox" checked={b.recentEnabled} onChange={e=>patch({recentEnabled:e.target.checked})}/> Hiện sản phẩm khách đã xem</label><p>Nằm dưới banner cuối trang, trước chân trang. Không có lịch sử thì không hiện danh sách.</p></section>
 </>}
 {area==='banner'&&<section className="pds-card"><h3>Ảnh / video giữa hai danh sách sản phẩm</h3><p>Đây là banner riêng sau “Có thể bạn quan tâm”. Để trống nếu không muốn hiển thị.</p>
  <div className="pds-grid"><div>
   <label>Loại nội dung<select value={b.mediaType} onChange={e=>patch({mediaType:e.target.value as ProductDetailBottom['mediaType'],mediaUrl:''})}><option value="IMAGE">Ảnh / GIF</option><option value="VIDEO">Video MP4 / WebM</option></select></label>
   <div className="pds-upload"><strong>Tải {b.mediaType==='VIDEO'?'video':'ảnh'} từ máy tính</strong><p>Chọn tệp trên máy. Tải xong sẽ hiện bản xem trước bên cạnh.</p>
    <input ref={bannerInput} type="file" hidden accept={b.mediaType==='VIDEO'?'video/mp4,video/webm':'image/*'} onChange={e=>{const f=e.target.files?.[0];if(f)void uploadBanner(f);e.target.value='';}}/>
    <button className="pds-primary" type="button" onClick={()=>bannerInput.current?.click()}>↑ {b.mediaUrl?'Thay':'Tải'} {b.mediaType==='VIDEO'?'video':'ảnh'} từ máy</button>
    <small>{b.mediaType==='VIDEO'?'MP4 / WebM, tối đa 50 MB':'Chọn tệp ảnh hoặc GIF từ thiết bị.'}</small>
   </div>
   <label>Hoặc dán đường dẫn ảnh / video<input value={b.mediaUrl} onChange={e=>patch({mediaUrl:e.target.value})} placeholder="https://…"/></label>
   <label>Mô tả ảnh cho người đọc màn hình<input maxLength={180} value={b.mediaAlt} onChange={e=>patch({mediaAlt:e.target.value})} placeholder="Ví dụ: Bộ sưu tập mùa đông The 1970"/></label>
   <label className="pds-check"><input type="checkbox" checked={b.mediaHeight>0} onChange={e=>patch({mediaHeight:e.target.checked?360:0})}/> Cắt ảnh / video theo chiều cao cố định</label>{b.mediaHeight>0&&<label>Chiều cao banner (px)<input type="number" min={80} max={1200} value={b.mediaHeight} onChange={e=>patch({mediaHeight:Math.max(80,Number(e.target.value))})}/><small>Bật để kéo chọn phần ảnh; tắt để giữ tỷ lệ gốc.</small></label>}<button type="button" onClick={()=>patch({mediaUrl:''})} disabled={!b.mediaUrl}>Gỡ banner</button>
  </div><div className="pds-media-preview"><h4>Xem trước banner</h4>{b.mediaUrl?(b.mediaHeight>0?<ImagePositionEditor url={b.mediaUrl} video={b.mediaType==='VIDEO'} height={Math.min(b.mediaHeight,480)} x={b.mediaPositionX} y={b.mediaPositionY} onChange={(x,y)=>patch({mediaPositionX:x,mediaPositionY:y})}/>:b.mediaType==='VIDEO'?<video controls playsInline preload="metadata" src={b.mediaUrl}/>:<img src={b.mediaUrl} alt={b.mediaAlt||'Banner đã chọn'}/>):<div className="pds-empty">▧<strong>Ảnh / video sẽ xuất hiện tại đây</strong><span>Nhấn “Tải ảnh từ máy” để bắt đầu.</span></div>}</div></div>
 </section>}
 {area==='footer'&&<>
  <section className="pds-card"><h3>Ảnh nền, font &amp; màu chữ chân trang</h3><p>Ảnh nằm sau các cột liên kết và ô email. Không thay ảnh banner phía trên.</p><div className="pds-grid"><div className="pds-upload"><strong>Chọn ảnh nền từ máy tính</strong>
   <input ref={backgroundInput} type="file" hidden accept="image/*" onChange={e=>{const f=e.target.files?.[0];if(f)void uploadBackground(f);e.target.value='';}}/>
   <button type="button" className="pds-primary" onClick={()=>backgroundInput.current?.click()}>↑ {b.footerBackgroundUrl?'Thay':'Tải'} ảnh nền từ máy</button>
   {b.footerBackgroundUrl?<ImagePositionEditor url={b.footerBackgroundUrl} x={b.footerBackgroundX} y={b.footerBackgroundY} onChange={(x,y)=>patch({footerBackgroundX:x,footerBackgroundY:y})}/>:<div className="pds-photo-placeholder">Chưa chọn ảnh nền</div>}
   <button type="button" disabled={!b.footerBackgroundUrl} onClick={()=>patch({footerBackgroundUrl:''})}>Xóa ảnh nền</button></div>
   <div><label>Font chữ chân trang<select value={b.footerFont} onChange={e=>patch({footerFont:e.target.value})}>{FOOTER_FONTS.map(f=><option value={f} key={f}>{f.split(',')[0].replaceAll('"','')}</option>)}</select></label><label>Cỡ chữ nội dung (px)<input type="number" min={8} max={32} value={b.footerFontSize} onChange={e=>patch({footerFontSize:Number(e.target.value)})}/></label><label>Cỡ chữ tiêu đề (px)<input type="number" min={8} max={32} value={b.footerTitleSize} onChange={e=>patch({footerTitleSize:Number(e.target.value)})}/></label><label>Hoặc dán đường dẫn ảnh nền<input value={b.footerBackgroundUrl} onChange={e=>patch({footerBackgroundUrl:e.target.value})} placeholder="https://…"/></label><label>Màu chữ chân trang<input className="pds-color" type="color" value={b.footerTextColor} onChange={e=>patch({footerTextColor:e.target.value})}/><small>Chọn chữ sáng nếu nền tối, chữ tối nếu nền sáng.</small></label></div></div></section>
  <section className="pds-card"><h3>Ba cột thông tin &amp; đường dẫn</h3><p>Bấm vào từng dòng để sửa nội dung, link và ký hiệu. Ba cột bên dưới tương ứng ba cột trên chân trang.</p><div className="pds-footer-edit-columns">
   {b.footerColumns.map((c,i)=><div className="pds-column" key={i}><h4>Cột {i+1} · {c.titleVi||'Chưa đặt tên'}</h4><details className="pds-column-titles"><summary>Sửa tiêu đề cột</summary><label>Tiêu đề tiếng Việt<input value={c.titleVi} onChange={e=>column(i,{titleVi:e.target.value})}/></label><label>Tiêu đề tiếng Anh<input value={c.titleEn} onChange={e=>column(i,{titleEn:e.target.value})}/></label></details><FooterLinkRows value={c.links} onChange={links=>column(i,{links})}/></div>)}
  </div></section>
  <section className="pds-card"><h3>Cột thứ tư · Đăng ký email &amp; liên hệ</h3><label className="pds-check"><input type="checkbox" checked={b.newsletterEnabled} onChange={e=>patch({newsletterEnabled:e.target.checked})}/> Hiện khung đăng ký nhận email</label><a className="pds-link-button" href="/website/newsletter">Quản lý danh sách email →</a><div className="pds-grid">
   <label>Nội dung bên dưới khung email · tiếng Việt<textarea rows={3} value={b.footerNoteVi} onChange={e=>patch({footerNoteVi:e.target.value})}/></label><label>Nội dung bên dưới khung email · tiếng Anh<textarea rows={3} value={b.footerNoteEn} onChange={e=>patch({footerNoteEn:e.target.value})}/></label>
   <label>Đường dẫn “Liên hệ với chúng tôi”<input value={b.contactUrl} onChange={e=>patch({contactUrl:e.target.value})} placeholder="/contact hoặc https://…"/></label></div></section>
  <section className="pds-card"><h3>Dòng cuối · Mạng xã hội, chính sách &amp; bản quyền</h3><div className="pds-grid"><div><h4>Liên kết mạng xã hội</h4><FooterLinkRows value={b.socialLinks} onChange={socialLinks=>patch({socialLinks})}/></div><div><h4>Liên kết chính sách</h4><FooterLinkRows value={b.legalLinks} onChange={legalLinks=>patch({legalLinks})}/></div><label>Dòng bản quyền<input value={b.copyright} onChange={e=>patch({copyright:e.target.value})}/></label></div></section>
  <section className="pds-card"><h3>Xem trước chân trang</h3><p>Minh họa tiếng Việt, cập nhật ngay theo nội dung đang chỉnh.</p><div className="pds-footer-preview" style={{color:b.footerTextColor,fontFamily:b.footerFont,fontSize:b.footerFontSize,backgroundPosition:`${b.footerBackgroundX}% ${b.footerBackgroundY}%`,"--pds-footer-title-size":`${b.footerTitleSize}px`,backgroundImage:b.footerBackgroundUrl?`url(${JSON.stringify(b.footerBackgroundUrl)})`:undefined} as CSSProperties}><div className="pds-footer-columns">{b.footerColumns.map((c,i)=><div key={i}><strong>{c.titleVi}</strong>{footerLinks(c.links).map((l,j)=><span key={j}>{l.icon&&<span aria-hidden="true">{l.icon} </span>}{l.vi}{l.href?' ↗':''}</span>)}</div>)}<div><strong>{b.newsletterEnabled?'ĐĂNG KÝ NHẬN EMAIL':'THE 1970'}</strong>{b.newsletterEnabled&&<div className="pds-email-demo"><span>Địa chỉ email</span><b>ĐĂNG KÝ</b></div>}<p>{b.footerNoteVi}</p>{b.contactUrl&&<span>Liên hệ với chúng tôi ↗</span>}</div></div><div className="pds-preview-bottom">{footerLinks(b.socialLinks).map(l=>`${l.icon?l.icon+' ':''}${l.vi}`).join(' · ')}</div><div className="pds-preview-bottom">{footerLinks(b.legalLinks).map(l=>`${l.icon?l.icon+' ':''}${l.vi}`).join(' · ')}<p>{b.copyright}</p></div></div></section>
 </>}
 {busy&&<p role="status" className="pds-status">Đang tải tệp lên, vui lòng chờ…</p>}{error&&<p role="alert" className="pds-error">{error}</p>}
 </fieldset>;
}
