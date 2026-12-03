"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { apiJson } from "@/lib/api";
import MobileBottomNav from "@/components/mobile/MobileBottomNav";


type DashboardRange = "today" | "yesterday" | "7d" | "10d" | "30d" | "custom";
type ProductFulfillmentFilter = "all" | "shipped" | "unshipped";
type Ad = { productId: string; name: string; code: string; spend: number; ads: number; activeAds: number; knownStatuses: number };
type Product = { id:string; productId:string|null; name:string; productName?:string; quantity:number; revenue:number; orderCount:number; channelQty?:{pos:number;facebook:number;other:number}; totalCost:number|null; adsSpend:number|null; adsPerUnit:number|null; profitAfterAds:number|null; profitPerUnit:number|null; profitMargin:number|null; adsInfo?:Ad };
type Economics = { adsAvailable:boolean; fetchedAt:string; totalSpend:number; unallocatedSpend:number };
type Snapshot = { day:string; fromDate:string; toDate:string; time:string; fulfillment:ProductFulfillmentFilter; productCount:number; orderCount:number; quantity:number; revenue:number; products:Product[]; economics:Economics|null };
function formatDateInputValue(date:Date) {
  const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
  return ["year","month","day"].map(key=>parts.find(p=>p.type===key)?.value ?? "").join("-");
}
function getDefaultDateRange(range:DashboardRange) {
  const today=formatDateInputValue(new Date());
  const end=new Date(`${today}T00:00:00Z`);
  if(range==="yesterday")end.setUTCDate(end.getUTCDate()-1);
  const start=new Date(end);
  start.setUTCDate(start.getUTCDate()-({"7d":6,"10d":9,"30d":29}[range as "7d"|"10d"|"30d"] ?? 0));
  return {fromDate:start.toISOString().slice(0,10),toDate:end.toISOString().slice(0,10)};
}
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(Math.round(n));
const amount = (n: number | null | undefined) => n != null && Number.isFinite(n) ? `${money(n)}đ` : "—";
const skuKey = (s: unknown) => String(s || "").trim().toUpperCase();
const validDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
const ranges = [["today","Hôm nay",1],["yesterday","Hôm qua",1],["7d","7 ngày",7],["10d","10 ngày",10],["30d","30 ngày",30],["custom","Tùy chọn",0]] as const;

function Metric({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return <div className="min-w-0"><div className="text-[11px] leading-4 text-neutral-500">{label}</div><div className={`mt-0.5 break-words text-sm font-semibold tabular-nums ${tone}`}>{value}</div></div>;
}

function ProductCard({p,index,economics}:{p:Product;index:number;economics:Economics|null}) {
  const qty=p.quantity, revenue=p.revenue, ad=p.adsInfo, mapped=Boolean(p.productId), spend=p.adsSpend, totalCost=p.totalCost, profit=p.profitAfterAds;
  const status = !economics?.adsAvailable ? "Chưa có dữ liệu Ads" : !mapped ? "Chưa xác định mã" : !ad ? "Chưa ghi nhận Ads" : ad.activeAds > 0 ? `Đang chạy ${ad.activeAds} Ads` : ad.knownStatuses === ad.ads ? "Không hoạt động" : "Có dữ liệu Ads";
  const tone = profit == null ? "text-neutral-500" : profit < 0 ? "text-rose-700" : "text-emerald-700";
  return <article className="rounded-xl border border-neutral-200 bg-white px-2.5 py-2">
    <div className="flex items-start justify-between gap-2">
      <h2 className="min-w-0 flex-1 break-words text-[13px] font-semibold leading-4"><span className="mr-1.5 text-[11px] text-neutral-400">{index+1}.</span>{p.productName || p.name}{ad?.code && !skuKey(p.productName || p.name).includes(skuKey(ad.code)) && <span className="ml-1 text-[10px] font-normal text-neutral-500">{ad.code}</span>}</h2>
      <strong className="shrink-0 text-[13px] leading-4 tabular-nums">{amount(revenue)}</strong>
    </div>
    <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] leading-4 text-neutral-600">
      <span><b className="text-neutral-950">{money(qty)} SP</b> · POS {p.channelQty ? money(p.channelQty.pos) : "—"} · FB/COD {p.channelQty ? money(p.channelQty.facebook) : "—"}{p.channelQty?.other ? ` · Khác ${money(p.channelQty.other)}` : ""}</span>
      <span className={`font-medium ${economics?.adsAvailable && ad?.activeAds ? "text-emerald-700" : "text-neutral-500"}`}>{status}{ad && economics?.adsAvailable ? ` · ${ad.ads} ads trong kỳ` : ""}</span>
    </div>
    <div className="mt-1.5 border-t border-neutral-100 pt-1.5">
      <div className="grid grid-cols-3 gap-1.5">
        {[
          { label: "Chi phí Ads", value: amount(spend), color: "" },
          { label: "Ads / SP", value: amount(p.adsPerUnit), color: "" },
          { label: "Giá vốn", value: amount(totalCost), color: "" },
          { label: "Lãi sau Ads", value: amount(profit), color: tone },
          { label: "Lãi / SP", value: amount(p.profitPerUnit), color: tone },
          { label: "Biên lãi", value: p.profitMargin != null ? `${p.profitMargin.toFixed(1)}%` : "—", color: tone },
        ].map(({ label, value, color }) => <div key={label} className="min-w-0 rounded-lg border border-neutral-100 bg-neutral-50 px-2 py-1.5">
          <div className="text-[10px] leading-3 text-neutral-500">{label}</div>
          <strong className={`mt-0.5 block break-words text-[12px] font-semibold leading-4 tabular-nums ${color}`}>{value}</strong>
        </div>)}
      </div>
    </div>
    {totalCost == null && <p className="mt-1 text-[10px] leading-3 text-neutral-500">Chưa đủ giá vốn SKU theo Tổng quan.</p>}
  </article>;
}

function MobileProductReportContent() {
  const router = useRouter();
  const params = useSearchParams();
  const requestedDay = String(params.get("day") || "");
  const day = validDay(requestedDay) ? requestedDay : "";
  const [s,setSnapshot]=useState<Snapshot|null>(null);
  const economics=s?.economics ?? null;
  const today=formatDateInputValue(new Date());
  const initialDay=day||today;
  const [range,setRange]=useState<DashboardRange>(day && day!==today?"custom":"today");
  const [fulfillment,setFulfillment]=useState<ProductFulfillmentFilter>("shipped");
  const [dates,setDates]=useState({fromDate:initialDay,toDate:initialDay});
  const [draft,setDraft]=useState({fromDate:initialDay,toDate:initialDay});
  function chooseRange(key:DashboardRange,_count:number) {
    setRange(key);
    if(key==="custom"){setDraft(dates);return;}
    setDates(getDefaultDateRange(key));
  }
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const request=useRef(0);
  const load=useCallback(async()=>{
    const seq=++request.current;
    setLoading(true);setError("");setSnapshot(null);
    try {
      const query=new URLSearchParams({...dates,fulfillment});
      const result=await apiJson<{snapshot:Snapshot}>(`/business-reports/products/preview?${query}`,{timeoutMs:120000} as any);
      if(seq!==request.current)return;
      const snapshot=result?.snapshot;
      if(!snapshot || !Array.isArray(snapshot.products) || snapshot.fromDate!==dates.fromDate || snapshot.toDate!==dates.toDate || snapshot.fulfillment!==fulfillment) throw new Error("Backend báo cáo chưa đồng bộ hoặc trả sai bộ lọc.");
      setSnapshot(snapshot);
    }catch(e){if(seq===request.current)setError(e instanceof Error?e.message:"Không tải được báo cáo");}
    finally{if(seq===request.current)setLoading(false);}
  },[dates,fulfillment]);
  useEffect(()=>{void load();return()=>{request.current+=1;};},[load]);
  const card=(p:Product,i:number)=><ProductCard key={`${p.id}-${i}`} p={p} index={i} economics={economics}/>;
  return <div className="min-h-full bg-neutral-50 pb-28 text-neutral-950">
    <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b bg-white px-3 py-3">
      <button type="button" onClick={() => router.back()} className="shrink-0 rounded-xl border px-2.5 py-2 text-xs">← Quay lại</button>
      <div className="min-w-0 text-center"><h1 className="text-sm font-bold">Báo cáo sản phẩm tạo đơn</h1><div className="text-xs text-neutral-500">{dates.fromDate === dates.toDate ? dates.fromDate : `${dates.fromDate} – ${dates.toDate}`}</div></div>
      <button type="button" onClick={() => void load()} className="shrink-0 rounded-xl border px-2.5 py-2 text-xs disabled:opacity-50" disabled={loading}>Tải lại</button>
    </header>
    <main className="mx-auto max-w-3xl p-4">
      <div className="mb-3 flex flex-wrap gap-1.5">{ranges.map(([key,label,count])=><button key={key} type="button" onClick={()=>chooseRange(key,count)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${range===key?"bg-neutral-950 text-white":"bg-white text-neutral-700"}`}>{label}</button>)}</div>
      {range==="custom" && <div className="mb-3 rounded-xl border bg-white p-2"><div className="grid grid-cols-2 gap-2">{(["fromDate","toDate"] as const).map(key=><label key={key} className="min-w-0 text-xs text-neutral-500">{key==="fromDate"?"Từ ngày":"Đến ngày"}<input type="date" max={today} value={draft[key]} onChange={e=>setDraft(prev=>({...prev,[key]:e.target.value}))} className="mt-1 w-full min-w-0 rounded-lg border p-1.5 text-base text-neutral-950"/></label>)}</div><button type="button" disabled={!validDay(draft.fromDate)||!validDay(draft.toDate)||draft.fromDate>draft.toDate||draft.toDate>today||Date.parse(draft.toDate)-Date.parse(draft.fromDate)>365*86400000} onClick={()=>setDates({...draft})} className="mt-2 w-full rounded-lg bg-neutral-950 p-2 text-xs font-semibold text-white disabled:opacity-40">Áp dụng</button></div>}

      <div className="mb-3 flex flex-wrap gap-1.5">{([ ["all","Tất cả"],["shipped","Đã xuất kho"],["unshipped","Chưa xuất kho"] ] as const).map(([key,label])=><button key={key} type="button" onClick={()=>setFulfillment(key)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${fulfillment===key?"bg-neutral-950 text-white":"bg-white text-neutral-700"}`}>{label}</button>)}</div>
      {loading && <p className="py-6 text-center text-sm text-neutral-500">Đang tải báo cáo...</p>}
      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}<button onClick={() => void load()} className="ml-2 underline">Thử lại</button></div>}
      {s && <>
        <div className="rounded-2xl border bg-white p-4">
          <div className="text-xs text-neutral-500">Tạo đơn {s.fromDate === s.toDate ? s.day : `${s.fromDate} – ${s.toDate}`} · cập nhật {s.time}</div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Metric label="Sản phẩm" value={money(s.productCount)} /><Metric label="Đơn tạo" value={money(s.orderCount)} />
            <Metric label="Số lượng" value={`${money(s.quantity)} cái`} /><Metric label="Doanh thu" value={amount(s.revenue)} tone="text-emerald-700" />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 border-t pt-3"><Metric label="Tổng Ads Meta trong kỳ" value={amount(economics?.adsAvailable ? economics.totalSpend : null)} /><Metric label="Ads chưa gắn mã / nhiều mã" value={amount(economics?.adsAvailable ? economics.unallocatedSpend : null)} /></div>
          <div className="mt-2 text-[11px] leading-4 text-neutral-500">{economics?.adsAvailable ? `Ads cập nhật ${new Date(economics.fetchedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}` : "Chưa lấy được Ads Meta; không tính lãi sau Ads."}</div>
          {fulfillment !== "all" && <p className="mt-2 text-[11px] text-neutral-500">Đang lọc xuất kho như Tổng quan; chi phí Ads vẫn là toàn kỳ.</p>}
          <details className="mt-2 text-[11px] leading-4 text-neutral-500"><summary className="cursor-pointer font-medium">Cách tính chi phí và lợi nhuận</summary><p className="mt-1">Cùng nguồn và công thức với Tổng quan web. Ads theo mã chính và ngày báo cáo; Ads/SP = Ads / số SP tạo đơn (gồm POS, FB/COD và nguồn khác). Giá vốn theo SKU hiện tại. Lãi tạm tính = doanh thu tạo đơn − giá vốn − Ads đã gắn mã, chưa trừ vận hành, hoàn hàng và Ads chưa gắn mã. Trạng thái Ads là trạng thái hiện tại, không phải trạng thái lịch sử. Dấu — là chưa đủ dữ liệu.</p></details>
        </div>
        <p className="mt-4 text-sm font-semibold">Top 20 sản phẩm theo số lượng</p>
        <div className="mt-1.5 space-y-1.5">{s.products.slice(0,20).map(card)}</div>
        {s.products.length > 20 && <details className="mt-3 rounded-xl border bg-white p-3"><summary className="cursor-pointer text-sm font-semibold">Xem thêm {s.products.length - 20} sản phẩm</summary><div className="mt-2 space-y-1.5">{s.products.slice(20).map((p, i) => card(p, i + 20))}</div></details>}
        {!s.products.length && <p className="mt-4 text-sm text-neutral-500">Chưa có sản phẩm tạo đơn theo bộ lọc này.</p>}
      </>}
    </main>
    <MobileBottomNav />
  </div>;
}

// Next.js 16: useSearchParams must render beneath a Suspense boundary.
export default function MobileProductReportPage() {
  return <Suspense fallback={<div className="min-h-full bg-neutral-50 p-6 text-center text-sm text-neutral-500">Đang tải báo cáo sản phẩm...</div>}><MobileProductReportContent /></Suspense>;
}
