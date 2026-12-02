"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { apiJson } from "@/lib/api";
import MobileBottomNav from "@/components/mobile/MobileBottomNav";

type Product = { productId: string | null; name: string; quantity: number; pos: number; facebook: number; other: number; revenue: number; orderCount: number };
type Snapshot = { day: string; time: string; productCount: number; orderCount: number; quantity: number; revenue: number; products: Product[] };
type Response = { title: string; snapshot: Snapshot };
type Variant = { id: string; sku: string; productId: string; productName: string; costPrice: number | null };
type Ad = { productId: string; name: string; code: string; spend: number; ads: number; activeAds: number; knownStatuses: number };
type Economics = { fromDate: string; toDate: string; fetchedAt: string; adsAvailable: boolean; catalog: Variant[]; ads: Ad[]; unallocatedSpend: number; unallocatedAds: number; totalSpend: number };
type Line = { variantId?: string | null; productId?: string | null; sku?: string | null; quantity?: number | string | null; qty?: number | string | null };
type Order = { id?: string | null; code?: string | null; orderCode?: string | null; createdAt?: string | null; status?: string | null; items?: Line[]; orderItems?: Line[]; lines?: Line[]; orderLines?: Line[]; details?: Line[] };
type WarRoom = { createdOrders?: Order[]; orders?: Order[] };
type CostGroup = { quantity: number; cost: number; complete: boolean; orderIds: Set<string> };
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(Math.round(n));
const amount = (n: number | null | undefined) => n != null && Number.isFinite(n) ? `${money(n)}đ` : "—";
const skuKey = (s: unknown) => String(s || "").trim().toUpperCase();
const validDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
const vnDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const isCancelled = (status: unknown) => /cancel|huy/.test(String(status || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));

// Same current SKU cost source as Dashboard web. Never estimate using an average price.
function buildCosts(orders: Order[] | null, catalog: Variant[], day: string) {
  const result = new Map<string, CostGroup>();
  if (!orders) return result;
  const byId = new Map(catalog.map(v => [v.id, v]));
  const bySku = new Map(catalog.map(v => [skuKey(v.sku), v]));
  const seen = new Set<string>();
  orders.forEach((order, index) => {
    if (isCancelled(order.status) || !order.createdAt) return;
    const date = new Date(order.createdAt);
    if (!Number.isFinite(date.getTime()) || vnDay(date) !== day) return;
    const key = String(order.id || order.orderCode || order.code || `row-${index}`);
    if (seen.has(key)) return;
    seen.add(key);
    const lines = order.items || order.orderItems || order.lines || order.orderLines || order.details || [];
    for (const line of lines) {
      const qty = Number(line.quantity ?? line.qty ?? 0);
      if (!Number.isFinite(qty) || qty <= 0) continue;
      const variant = byId.get(line.variantId || "") || bySku.get(skuKey(line.sku));
      const productId = variant?.productId || line.productId;
      if (!productId) continue;
      const g = result.get(productId) || { quantity: 0, cost: 0, complete: true, orderIds: new Set<string>() };
      g.quantity += qty;
      g.orderIds.add(key);
      const cost = variant?.costPrice;
      if (cost == null || !Number.isFinite(cost) || cost <= 0 || (line.productId && line.productId !== productId)) g.complete = false;
      else g.cost += cost * qty;
      result.set(productId, g);
    }
  });
  return result;
}

function Metric({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return <div className="min-w-0"><div className="text-[11px] leading-4 text-neutral-500">{label}</div><div className={`mt-0.5 break-words text-sm font-semibold tabular-nums ${tone}`}>{value}</div></div>;
}

function ProductCard({ p, index, economics, ad, cost, catalogKnown }: { p: Product; index: number; economics: Economics | null; ad?: Ad; cost: CostGroup | undefined; catalogKnown: boolean }) {
  const qty = Number(p.quantity);
  const revenue = Number(p.revenue);
  const mapped = Boolean(p.productId && (catalogKnown || ad));
  const spend = economics?.adsAvailable && mapped ? (ad?.spend ?? 0) : null;
  // Do not use costs from a different order set than the business-report snapshot.
  const totalCost = cost?.complete && cost.quantity === qty && cost.orderIds.size === Number(p.orderCount) ? cost.cost : null;
  const profit = totalCost != null && spend != null && Number.isFinite(revenue) ? revenue - totalCost - spend : null;
  const status = !economics?.adsAvailable ? "Chưa có dữ liệu Ads" : !mapped ? "Chưa xác định mã" : !ad ? "Chưa ghi nhận Ads" : ad.activeAds > 0 ? `Đang chạy ${ad.activeAds} Ads` : ad.knownStatuses === ad.ads ? "Không hoạt động" : "Có dữ liệu Ads";
  const tone = profit == null ? "text-neutral-500" : profit < 0 ? "text-rose-700" : "text-emerald-700";
  return <article className="rounded-xl border border-neutral-200 bg-white px-2.5 py-2">
    <div className="flex items-start justify-between gap-2">
      <h2 className="min-w-0 flex-1 break-words text-[13px] font-semibold leading-4"><span className="mr-1.5 text-[11px] text-neutral-400">{index+1}.</span>{p.name}{ad?.code && !skuKey(p.name).includes(skuKey(ad.code)) && <span className="ml-1 text-[10px] font-normal text-neutral-500">{ad.code}</span>}</h2>
      <strong className="shrink-0 text-[13px] leading-4 tabular-nums">{amount(revenue)}</strong>
    </div>
    <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] leading-4 text-neutral-600">
      <span><b className="text-neutral-950">{money(qty)} SP</b> · POS {money(p.pos)} · FB/COD {money(p.facebook)}{p.other ? ` · Khác ${money(p.other)}` : ""}</span>
      <span className={`font-medium ${economics?.adsAvailable && ad?.activeAds ? "text-emerald-700" : "text-neutral-500"}`}>{status}{ad && economics?.adsAvailable ? ` · ${ad.ads} ads/ngày` : ""}</span>
    </div>
    <div className="mt-1.5 border-t border-neutral-100 pt-1.5">
      <div className="grid grid-cols-3 gap-1.5">
        {[
          { label: "Chi phí Ads", value: amount(spend), color: "" },
          { label: "Ads / SP", value: amount(spend != null && qty > 0 ? spend / qty : null), color: "" },
          { label: "Giá vốn", value: amount(totalCost), color: "" },
          { label: "Lãi sau Ads", value: amount(profit), color: tone },
          { label: "Lãi / SP", value: amount(profit != null && qty > 0 ? profit / qty : null), color: tone },
          { label: "Biên lãi", value: profit != null && revenue > 0 ? `${(profit / revenue * 100).toFixed(1)}%` : "—", color: tone },
        ].map(({ label, value, color }) => <div key={label} className="min-w-0 rounded-lg border border-neutral-100 bg-neutral-50 px-2 py-1.5">
          <div className="text-[10px] leading-3 text-neutral-500">{label}</div>
          <strong className={`mt-0.5 block break-words text-[12px] font-semibold leading-4 tabular-nums ${color}`}>{value}</strong>
        </div>)}
      </div>
    </div>
    {totalCost == null && <p className="mt-1 text-[10px] leading-3 text-neutral-500">Chưa đủ giá vốn SKU hoặc chi tiết đơn chưa khớp báo cáo.</p>}
  </article>;
}

function MobileProductReportContent() {
  const router = useRouter();
  const params = useSearchParams();
  const requestedDay = String(params.get("day") || "");
  const day = validDay(requestedDay) ? requestedDay : "";
  const [data, setData] = useState<Response | null>(null);
  const [economics, setEconomics] = useState<Economics | null>(null);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [extraLoading, setExtraLoading] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  const load = useCallback(async () => {
    const seq = ++request.current;
    setLoading(true); setExtraLoading(false); setError(""); setData(null); setEconomics(null); setOrders(null);
    try {
      const payload = await apiJson<Response>(`/business-reports/products/preview${day ? `?day=${encodeURIComponent(day)}` : ""}`);
      if (seq !== request.current) return;
      if (!payload?.snapshot || !validDay(payload.snapshot.day) || (day && payload.snapshot.day !== day) || !Array.isArray(payload.snapshot.products)) throw new Error("Ngày hoặc dữ liệu báo cáo không hợp lệ.");
      setData(payload); setLoading(false); setExtraLoading(true);
      const reportDay = payload.snapshot.day;
      const query = new URLSearchParams({ fromDate: reportDay, toDate: reportDay });
      const warQuery = new URLSearchParams({ range: "custom", fromDate: reportDay, toDate: reportDay, dateFrom: reportDay, dateTo: reportDay });
      await Promise.allSettled([
        apiJson<Economics>(`/dashboard/product-economics?${query}`, { timeoutMs: 60000 } as any).then(e => {
          if (seq === request.current && e?.fromDate === reportDay && e?.toDate === reportDay && Array.isArray(e.catalog) && Array.isArray(e.ads)) setEconomics(e);
        }),
        apiJson<WarRoom>(`/shipments/war-room/delivery-revenue?${warQuery}`, { timeoutMs: 60000 } as any).then(w => {
          if (seq === request.current) setOrders(Array.isArray(w?.createdOrders) ? w.createdOrders : Array.isArray(w?.orders) ? w.orders : null);
        }),
      ]);
    } catch (e: unknown) {
      if (seq === request.current) setError(e instanceof Error ? e.message : "Không tải được báo cáo");
    } finally { if (seq === request.current) { setLoading(false); setExtraLoading(false); } }
  }, [day]);
  useEffect(() => { void load(); return () => { request.current += 1; }; }, [load]);
  const s = data?.snapshot;
  const costs = useMemo(() => buildCosts(orders, economics?.catalog || [], s?.day || ""), [orders, economics, s?.day]);
  const ads = useMemo(() => new Map((economics?.ads || []).map(a => [a.productId, a])), [economics]);
  const catalogProducts = useMemo(() => new Set((economics?.catalog || []).map(v => v.productId)), [economics]);
  const card = (p: Product, i: number) => <ProductCard key={`${p.productId || p.name}-${i}`} p={p} index={i} economics={economics} ad={ads.get(p.productId || "")} cost={costs.get(p.productId || "")} catalogKnown={catalogProducts.has(p.productId || "")} />;
  return <div className="min-h-screen bg-neutral-50 pb-28 text-neutral-950">
    <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b bg-white px-3 py-3">
      <button type="button" onClick={() => router.back()} className="shrink-0 rounded-xl border px-2.5 py-2 text-xs">← Quay lại</button>
      <div className="min-w-0 text-center"><h1 className="text-sm font-bold">Báo cáo sản phẩm tạo đơn</h1><div className="text-xs text-neutral-500">{s?.day || day || "Hôm nay"}</div></div>
      <button type="button" onClick={() => void load()} className="shrink-0 rounded-xl border px-2.5 py-2 text-xs disabled:opacity-50" disabled={loading || extraLoading}>Tải lại</button>
    </header>
    <main className="mx-auto max-w-3xl p-4">
      {loading && <p className="py-6 text-center text-sm text-neutral-500">Đang tải báo cáo...</p>}
      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}<button onClick={() => void load()} className="ml-2 underline">Thử lại</button></div>}
      {s && <>
        <div className="rounded-2xl border bg-white p-4">
          <div className="text-xs text-neutral-500">Tạo đơn ngày {s.day} · cập nhật {s.time}</div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Metric label="Sản phẩm" value={money(s.productCount)} /><Metric label="Đơn tạo" value={money(s.orderCount)} />
            <Metric label="Số lượng" value={`${money(s.quantity)} cái`} /><Metric label="Doanh thu" value={amount(s.revenue)} tone="text-emerald-700" />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 border-t pt-3"><Metric label="Tổng Ads Meta trong ngày" value={amount(economics?.adsAvailable ? economics.totalSpend : null)} /><Metric label="Ads chưa gắn mã / nhiều mã" value={amount(economics?.adsAvailable ? economics.unallocatedSpend : null)} /></div>
          <div className="mt-2 text-[11px] leading-4 text-neutral-500">{extraLoading ? "Đang lấy chi phí Ads và chi tiết SKU..." : economics?.adsAvailable ? `Ads cập nhật ${new Date(economics.fetchedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}` : "Chưa lấy được Ads Meta; không tính lãi sau Ads."}</div>
          {!extraLoading && orders == null && <p className="mt-1 text-[11px] text-neutral-500">Chưa lấy được chi tiết đơn để tính giá vốn.</p>}
          <details className="mt-2 text-[11px] leading-4 text-neutral-500"><summary className="cursor-pointer font-medium">Cách tính chi phí và lợi nhuận</summary><p className="mt-1">Ads theo mã chính và ngày báo cáo; Ads/SP = Ads / số SP tạo đơn (gồm POS, FB/COD và nguồn khác). Giá vốn theo SKU hiện tại. Lãi tạm tính = doanh thu tạo đơn − giá vốn − Ads đã gắn mã, chưa trừ vận hành, hoàn hàng và Ads chưa gắn mã. Trạng thái Ads là trạng thái hiện tại, không phải trạng thái lịch sử. Dấu — là chưa đủ dữ liệu.</p></details>
        </div>
        <p className="mt-4 text-sm font-semibold">Top 20 sản phẩm theo số lượng</p>
        <div className="mt-1.5 space-y-1.5">{s.products.slice(0,20).map(card)}</div>
        {s.products.length > 20 && <details className="mt-3 rounded-xl border bg-white p-3"><summary className="cursor-pointer text-sm font-semibold">Xem thêm {s.products.length - 20} sản phẩm</summary><div className="mt-2 space-y-1.5">{s.products.slice(20).map((p, i) => card(p, i + 20))}</div></details>}
        {!s.products.length && <p className="mt-4 text-sm text-neutral-500">Chưa có sản phẩm tạo đơn trong ngày này.</p>}
      </>}
    </main>
    <MobileBottomNav />
  </div>;
}

// Next.js 16: useSearchParams must render beneath a Suspense boundary.
export default function MobileProductReportPage() {
  return <Suspense fallback={<div className="min-h-screen bg-neutral-50 p-6 text-center text-sm text-neutral-500">Đang tải báo cáo sản phẩm...</div>}><MobileProductReportContent /></Suspense>;
}
