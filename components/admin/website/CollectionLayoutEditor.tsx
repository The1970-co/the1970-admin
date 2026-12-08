"use client";
import {fontOptions,fontFamily} from "@/lib/font-library";
import FontLoader from "@/lib/FontLoader";

import { useState } from "react";
import { uploadHomepageVideo } from "@/lib/website-homepage-api";
import { uploadWebsiteImage } from "@/lib/website-products-api";
import { collectionRatios, normalizeCollectionLayout, type CollectionLayout } from "@/lib/collection-layout";

const inputClass = "mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm";

export default function CollectionLayoutEditor({
  options, layouts, onChange, canEdit, canUpload, busy, onUploading,
}: {
  options: { slug: string; label: string }[];
  layouts: Record<string, CollectionLayout>;
  onChange: (slug: string, patch: Partial<CollectionLayout>) => void;
  canEdit: boolean;
  canUpload: boolean;
  busy: boolean;
  onUploading: (uploading: boolean) => void;
}) {
  const [selected, setSelected] = useState("all");
  const [mobile, setMobile] = useState(false);
  const [error, setError] = useState("");
  const slug = options.some(option => option.slug === selected) ? selected : "all";
  const layout = normalizeCollectionLayout(layouts[slug]);
  const label = options.find(option => option.slug === slug)?.label;
  const change = (patch: Partial<CollectionLayout>) => onChange(slug, patch);
  const columns = mobile ? layout.mobileColumns : layout.desktopColumns;
  const height = mobile ? layout.mobileHeight : layout.desktopHeight;

  async function upload(file: File, poster = false) {
    setError("");
    onUploading(true);
    try {
      const video = ["video/mp4", "video/webm"].includes(file.type);
      const url = video || file.type === "image/gif"
        ? await uploadHomepageVideo(file)
        : await uploadWebsiteImage(file);
      change(poster ? { posterUrl: url } : { mediaUrl: url, mediaType: video ? "video" : "image" });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không tải được file.");
    } finally {
      onUploading(false);
    }
  }

  const numbers = [
    ["actionSize", "Cỡ chữ nút thao tác", 9, 16],
    ["quickTitleSize", "Cỡ tên SP trong xem nhanh", 14, 30],
    ["cardTitleSize", "Cỡ tên SP desktop", 10, 28],
    ["cardMobileTitleSize", "Cỡ tên SP mobile", 10, 22],
    ["cardPriceSize", "Cỡ giá", 10, 22],
    ["desktopColumns", "Số cột máy tính", 2, 6],
    ["mobileColumns", "Số cột điện thoại", 1, 3],
    ["desktopHeight", "Cao banner máy tính (px)", 180, 850],
    ["mobileHeight", "Cao banner điện thoại (px)", 140, 700],
    ["shade", "Lớp tối (%)", 0, 85],
  ] as const;

  return (
    <details open className="rounded-2xl border border-neutral-200 bg-white p-5">
      <summary className="cursor-pointer text-lg font-semibold">Giao diện trang danh mục</summary><FontLoader/>
      <p className="mt-2 text-sm text-neutral-600">Chọn danh mục để chỉnh banner đầu trang và kích thước ảnh sản phẩm. Bấm Xuất bản để đưa thay đổi lên website.</p>
      <label className="mt-4 block text-sm">Danh mục
        <select className={inputClass} value={slug} onChange={event => { setSelected(event.target.value); setError(""); }}>
          {options.map(option => <option key={option.slug} value={option.slug}>{option.label} · /{option.slug}</option>)}
        </select>
      </label>
      <fieldset disabled={!canEdit || busy} className="mt-4 grid gap-3 sm:grid-cols-2">
        {numbers.map(([key, title, min, max]) => (
          <label key={key} className="text-sm">{title}
            <input className={inputClass} type="range" min={min} max={max} value={layout[key]}
              onChange={event => change({ [key]: event.target.valueAsNumber })} />
            <output>{layout[key]}</output>
          </label>
        ))}
        <label className="text-sm">Font tên sản phẩm<select className={inputClass} value={layout.cardFont} onChange={e=>change({cardFont:e.target.value})}>{[["serif","Georgia / Serif"],["sans","Arial / Sans"],...fontOptions.filter(([id])=>id!=="SERIF"&&id!=="SANS")].map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
        <label className="text-sm">Font chữ nút thao tác<select className={inputClass} value={layout.actionFont} onChange={e=>change({actionFont:e.target.value})}>{[["serif","Georgia / Serif"],["sans","Arial / Sans"],...fontOptions.filter(([id])=>id!=="SERIF"&&id!=="SANS")].map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
        {([['cardAction','Nút giỏ hàng'],['quickAction','Nút xem nhanh']] as const).map(([key,label])=><label key={key} className="text-sm">{label}<select className={inputClass} value={layout[key]} onChange={e=>change({[key]:e.target.value as "icon"|"text"|"off"})}><option value="icon">Biểu tượng</option><option value="text">Chữ</option><option value="off">Tắt</option></select></label>)}
        {([['showSwatches','Chấm màu'],['showWishlist','Yêu thích'],['showFilters','Bộ lọc']] as const).map(([key,label])=><label key={key} className="text-sm"><input type="checkbox" checked={layout[key]} onChange={e=>change({[key]:e.target.checked})}/> {label}</label>)}
        <label className="text-sm">Tỷ lệ khung ảnh sản phẩm
          <select className={inputClass} value={layout.ratio} onChange={event => change({ ratio: collectionRatios.find(ratio => ratio === event.target.value) ?? "4:5" })}>
            {collectionRatios.map(ratio => <option key={ratio}>{ratio}</option>)}
          </select>
        </label>
        <label className="text-sm">Cách đặt ảnh trong khung
          <select className={inputClass} value={layout.fit} onChange={event => change({ fit: event.target.value === "contain" ? "contain" : "cover" })}>
            <option value="cover">Phủ kín khung</option>
            <option value="contain">Hiện đủ ảnh</option>
          </select>
        </label>
        <label className="text-sm">Loại nền banner
          <select className={inputClass} value={layout.mediaType} onChange={event => change({ mediaType: event.target.value === "video" ? "video" : "image", mediaUrl: "" })}>
            <option value="image">Ảnh hoặc GIF</option>
            <option value="video">Video</option>
          </select>
        </label>
        <label className="text-sm">Tải nền banner
          <input className={inputClass} type="file" disabled={!canUpload}
            accept={layout.mediaType === "video" ? "video/mp4,video/webm" : "image/jpeg,image/png,image/webp,image/gif"}
            onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void upload(file); }} />
        </label>
        {layout.mediaUrl && <button type="button" className="justify-self-start text-sm underline" onClick={() => change({ mediaUrl: "" })}>Gỡ nền banner</button>}
        {layout.mediaType === "video" && <>
          <label className="text-sm">Ảnh chờ video
            <input className={inputClass} type="file" disabled={!canUpload} accept="image/jpeg,image/png,image/webp"
              onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void upload(file, true); }} />
          </label>
          {layout.posterUrl && <button type="button" className="justify-self-start text-sm underline" onClick={() => change({ posterUrl: "" })}>Gỡ ảnh chờ</button>}
          <label className="text-sm"><input type="checkbox" checked={layout.autoPlay} onChange={event => change({ autoPlay: event.target.checked })} /> Tự phát (tắt tiếng)</label>
          <label className="text-sm"><input type="checkbox" checked={layout.loop} onChange={event => change({ loop: event.target.checked })} /> Phát lặp</label>
        </>}
      </fieldset>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <div className="mt-5 flex gap-2" role="group" aria-label="Thiết bị xem trước danh mục">
        {[false, true].map(value => <button key={String(value)} type="button" aria-pressed={mobile === value}
          className={`rounded-lg border px-3 py-1.5 text-sm ${mobile === value ? "bg-neutral-900 text-white" : "bg-white text-neutral-900"}`}
          onClick={() => setMobile(value)}>{value ? "Điện thoại" : "Máy tính"}</button>)}
      </div>
      <div className="mt-3 mx-auto" style={{ maxWidth: mobile ? 390 : undefined }}>
        <div className={`relative flex items-end overflow-hidden rounded-lg ${layout.mediaUrl ? "bg-neutral-800 text-white" : "bg-neutral-100"}`}
          style={{ minHeight: layout.mediaUrl ? height * (mobile ? 0.8 : 0.5) : 54 }}>
          {layout.mediaUrl && <>
            {layout.mediaType === "video"
              ? <video key={layout.mediaUrl + layout.autoPlay} className="absolute inset-0 h-full w-full object-cover" src={layout.mediaUrl} poster={layout.posterUrl || undefined} autoPlay={layout.autoPlay} loop={layout.loop} muted playsInline />
              : <img className="absolute inset-0 h-full w-full object-cover" src={layout.mediaUrl} alt="" />}
            <div className="absolute inset-0 bg-black" style={{ opacity: layout.shade / 100 }} />
          </>}
          <div className="relative p-4 font-serif text-xl">{label}</div>
        </div>
        <div className="mt-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }} aria-label="Khung ảnh sản phẩm minh họa">
          {Array.from({ length: columns }, (_, index) => (
            <div key={index} className="min-w-0"><div className="relative rounded bg-neutral-200" style={{ aspectRatio: layout.ratio.replace(":", "/") }}><div className="absolute bottom-2 left-2 flex gap-1" style={{fontFamily:fontFamily(layout.actionFont),fontSize:layout.actionSize}}>{layout.cardAction!=="off"&&<span className="rounded-full bg-white px-2 py-1">{layout.cardAction==="icon"?"▢+":"Chọn size"}</span>}{layout.quickAction!=="off"&&<span className="rounded-full bg-white px-2 py-1">{layout.quickAction==="icon"?"◉":"Xem nhanh"}</span>}</div></div><div className="mt-2 flex justify-between gap-1" style={{fontFamily:fontFamily(layout.cardFont),fontSize:mobile?layout.cardMobileTitleSize:layout.cardTitleSize}}>Tên sản phẩm {layout.showWishlist&&<span>♡</span>}</div>{layout.showSwatches&&<div className="my-2 flex gap-1">{["#343b42","#b3a28a","#777b62"].map(c=><span key={c} className="h-4 w-4 rounded-full border" style={{background:c}}/>)}</div>}<div style={{fontSize:layout.cardPriceSize}}>590.000đ</div></div>
          ))}
        </div>
      </div>
    </details>
  );
}
