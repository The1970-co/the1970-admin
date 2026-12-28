"use client";
import { useEffect, useState, useRef } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { apiFetch } from "@/lib/api";
import { API_BASE } from "@/lib/api-base";
import { useAuth } from "@/components/admin/auth/AuthProvider";
async function apiJson(path: string, options: RequestInit = {}) {
  const r = await apiFetch(path, {
    ...options,
    redirectOnUnauthorized: false,
    timeoutMs: path.endsWith("/paypal-check") ? 35000 : 15000,
  });
  if (r.status === 404)
    throw Error(
      "Core chưa có API US tương ứng. Kiểm tra bản deploy Core và migration V27.",
    );
  if (r.status === 403)
    throw Error(
      "Core từ chối quyền truy cập US. Kiểm tra tài khoản và phân quyền.",
    );
  const body = await r.json().catch(() => null);
  if (!r.ok)
    throw Error(
      Array.isArray(body?.message)
        ? body.message.join(", ")
        : body?.message || "Không kết nối được Core (" + r.status + ")",
    );
  if (body === null) throw Error("Core trả về dữ liệu không hợp lệ.");
  return body;
}
const usd = (v: number | null | undefined) =>
  v == null
    ? "—"
    : new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
      }).format(v / 100);
const toCents = (v: string) => {
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(v))
    throw Error("Nhập số USD hợp lệ, tối đa 2 số lẻ");
  return Math.round(Number(v) * 100);
};
const post = (path: string, b: any) =>
  apiJson("/us/admin/" + path, { method: "POST", body: JSON.stringify(b) });
const box = "rounded-lg border bg-white p-4 space-y-3",
  btn =
    "rounded border px-3 py-2 text-sm hover:bg-gray-100 disabled:opacity-50",
  input = "rounded border px-3 py-2 text-sm";
export default function USPage() {
  const [access, setAccess] = useState<any>(null),
    [settings, setSettings] = useState<any>(null),
    [orders, setOrders] = useState<any[]>([]),
    [products, setProducts] = useState<any[]>([]),
    [prices, setPrices] = useState<Record<string, string>>({}),
    [query, setQuery] = useState(""),
    [shipping, setShipping] = useState("0"),
    [tab, setTab] = useState("orders"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const { user, checked, loading } = useAuth();
  const uid = String(user?.id || "");
  const [accessUid, setAccessUid] = useState(""),
    [diagnostics, setDiagnostics] = useState<any>(null);
  const [orderSearch, setOrderSearch] = useState(""),
    [orderStatus, setOrderStatus] = useState("");
  const version = useRef(0);
  const refresh = async () => {
    const v = ++version.current;
    setError("");
    setAccess(null);
    setOrders([]);
    setSettings(null);
    setDiagnostics(null);
    try {
      const a = await apiJson("/us/admin/access");
      if (v !== version.current) return;
      if (a?.allowed !== true) {
        setAccess({ allowed: false });
        setAccessUid(uid);
        return;
      }
      const [o, s] = await Promise.all([
        apiJson("/us/admin/orders"),
        (a.canManage ?? a.owner)
          ? apiJson("/us/admin/settings")
          : Promise.resolve(null),
      ]);
      if (v !== version.current) return;
      setOrders(o);
      setSettings(s);
      if (s) setShipping((s.config.shippingCents / 100).toFixed(2));
      setAccess(a);
      setAccessUid(uid);
    } catch (e: any) {
      if (v === version.current)
        setError(e.message || "Không kiểm tra được quyền US.");
    }
  };
  useEffect(() => {
    setAccessUid("");
    setProducts([]);
    setTab("orders");
    if (checked && !loading && uid) void refresh();
    return () => {
      version.current++;
    };
  }, [uid, checked, loading]);
  const expectedWebhook = API_BASE.replace(/\/$/, "") + "/us/checkout/webhook";
  const visibleOrders = orders.filter(
    (o) =>
      (!orderStatus || o.status === orderStatus) &&
      (!orderSearch ||
        [
          o.id,
          o.paypalOrderId,
          o.captureId,
          o.address?.fullName,
          o.address?.email,
          o.address?.phone,
          o.tracking,
          ...(o.items || []).map((i: any) => i.sku),
        ].some((x) =>
          String(x || "")
            .toLowerCase()
            .includes(orderSearch.trim().toLowerCase()),
        )),
  );
  const run = async (fn: () => Promise<any>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const search = async () => {
    const p = await apiJson(
      "/us/admin/products?q=" + encodeURIComponent(query),
    );
    setProducts(p);
    setPrices(
      Object.fromEntries(
        p.map((x: any) => [
          x.id,
          x.cents == null ? "" : (x.cents / 100).toFixed(2),
        ]),
      ),
    );
  };
  const update = (key: string, value: any) =>
    setSettings((s: any) => ({ ...s, config: { ...s.config, [key]: value } }));
  const changeOrder = (o: any, action: string) =>
    run(async () => {
      const carrier =
          action === "SHIPPED" ? prompt("Đơn vị vận chuyển") : undefined,
        tracking = action === "SHIPPED" ? prompt("Mã tracking") : undefined;
      if (action === "SHIPPED" && (!carrier || !tracking)) return;
      if (action === "cancel" && !confirm("Hủy phiên chờ và trả tồn giữ?"))
        return;
      await post("orders/" + o.id, { action, carrier, tracking });
      await refresh();
    });
  return (
    <AdminShell title="Thị trường Hoa Kỳ">
      <div className="p-4 space-y-4 text-sm">
        <h1 className="text-xl font-semibold">Thị trường Hoa Kỳ · USD</h1>
        {error && (
          <div
            className="rounded border border-red-300 bg-red-50 p-3 text-red-700"
            role="alert"
          >
            {error}
          </div>
        )}
        {!access || accessUid !== uid ? (
          <div>
            {error ? (
              <button
                className={btn}
                disabled={busy}
                onClick={() => run(refresh)}
              >
                Thử lại
              </button>
            ) : (
              <p>Đang kiểm tra quyền…</p>
            )}
          </div>
        ) : !access.allowed ? (
          <p>Bạn chưa được phân công thị trường US.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <button className={btn} onClick={() => setTab("orders")}>
                Đơn hàng US
              </button>
              {(access.canManage ?? access.owner) && (
                <>
                  <button className={btn} onClick={() => setTab("settings")}>
                    Cài đặt & phân quyền
                  </button>
                  <button
                    className={btn}
                    onClick={() => {
                      setTab("prices");
                      void run(search);
                    }}
                  >
                    Bảng giá USD
                  </button>
                </>
              )}
              <button className={btn} onClick={() => run(refresh)}>
                Làm mới
              </button>
            </div>
            {tab === "orders" && (
              <>
                <div className={box}>
                  <div className="font-semibold">Đối soát 200 đơn gần nhất</div>
                  <div className="flex flex-wrap gap-6">
                    <span>
                      Đã thu:{" "}
                      {usd(
                        orders
                          .filter((o) => o.paidAt && !o.review)
                          .reduce((v, o) => v + o.totalCents, 0),
                      )}
                    </span>
                    <span>
                      Phí đã xác minh:{" "}
                      {usd(
                        orders
                          .filter((o) => o.paidAt && !o.review)
                          .reduce((v, o) => v + (o.feeCents ?? 0), 0),
                      )}
                    </span>
                    <span>
                      Tiền ròng đã xác minh:{" "}
                      {usd(
                        orders
                          .filter((o) => o.paidAt && !o.review)
                          .reduce((v, o) => v + (o.netCents ?? 0), 0),
                      )}
                    </span>
                  </div>
                  <p className="text-gray-500">
                    Không cộng vào sổ quỹ VN. Đơn cần đối soát lại:{" "}
                    {
                      orders.filter((o) => o.review || o.status === "CAPTURING")
                        .length
                    }
                    . Đây không phải báo cáo kế toán tổng kỳ.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    className={input}
                    placeholder="Tìm mã đơn, khách, SKU, tracking"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                  />
                  <select
                    className={input}
                    value={orderStatus}
                    onChange={(e) => setOrderStatus(e.target.value)}
                  >
                    <option value="">Tất cả trạng thái</option>
                    {Array.from(new Set(orders.map((o) => o.status))).map(
                      (status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ),
                    )}
                  </select>
                  <span>
                    {visibleOrders.length}/{orders.length} đơn
                  </span>
                </div>
                <div className="space-y-2">
                  {visibleOrders.map((o) => (
                    <details key={o.id} className={box}>
                      <summary className="cursor-pointer font-medium">
                        US-{o.id} · {usd(o.totalCents)} · {o.status}{" "}
                        {o.review && "· Cần đối soát"}
                      </summary>
                      <p>
                        {new Date(o.createdAt).toLocaleString("vi-VN")} ·{" "}
                        {o.address.fullName} · {o.address.phone} ·{" "}
                        {o.address.email}
                      </p>
                      <p>
                        {o.address.addressLine1} {o.address.addressLine2},{" "}
                        {o.address.city}, {o.address.state}{" "}
                        {o.address.postalCode}, US
                      </p>
                      {o.items.map((l: any) => (
                        <p key={l.variantId}>
                          {l.sku} · {l.name} × {l.qty} · {usd(l.cents)}
                        </p>
                      ))}
                      <p>
                        Hàng {usd(o.subtotalCents)} · Ship{" "}
                        {usd(o.shippingCents)} · Phí {usd(o.feeCents)} · Ròng{" "}
                        {usd(o.netCents)}
                      </p>
                      <p>
                        PayPal order: {o.paypalOrderId || "—"} · Capture:{" "}
                        {o.captureId || "—"}
                      </p>
                      {o.review && <p className="text-red-700">{o.review}</p>}
                      {o.tracking && (
                        <p>
                          {o.carrier} · {o.tracking}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {["PENDING", "CAPTURING"].includes(o.status) && (
                          <button
                            disabled={busy}
                            className={btn}
                            onClick={() => changeOrder(o, "reconcile")}
                          >
                            Kiểm tra PayPal
                          </button>
                        )}
                        {o.status === "PENDING" && (
                          <button
                            disabled={busy}
                            className={btn}
                            onClick={() => changeOrder(o, "cancel")}
                          >
                            Hủy chờ
                          </button>
                        )}
                        {!o.review &&
                          (
                            {
                              PAID: "PACKING",
                              PACKING: "SHIPPED",
                              SHIPPED: "COMPLETED",
                            } as any
                          )[o.status] && (
                            <button
                              disabled={busy}
                              className={btn}
                              onClick={() =>
                                changeOrder(
                                  o,
                                  (
                                    {
                                      PAID: "PACKING",
                                      PACKING: "SHIPPED",
                                      SHIPPED: "COMPLETED",
                                    } as any
                                  )[o.status],
                                )
                              }
                            >
                              {
                                (
                                  {
                                    PAID: "Đóng gói",
                                    PACKING: "Gửi hàng",
                                    SHIPPED: "Hoàn tất",
                                  } as any
                                )[o.status]
                              }
                            </button>
                          )}
                      </div>
                    </details>
                  ))}
                  {!visibleOrders.length && (
                    <p>
                      {orders.length
                        ? "Không có đơn phù hợp."
                        : "Chưa có đơn US."}
                    </p>
                  )}
                </div>
              </>
            )}
            {tab === "settings" &&
              (access.canManage ?? access.owner) &&
              settings && (
                <>
                  <div className={box}>
                    <h2 className="font-semibold">PayPal Live & kho US</h2>
                    <p>
                      API:{" "}
                      {settings.credentialsReady
                        ? "Đã có cấu hình"
                        : "Chưa đủ biến"}{" "}
                      · Khóa môi trường:{" "}
                      {settings.liveEnvironment ? "Bật" : "Tắt"}
                    </p>
                    {settings.missingVariables?.length > 0 && (
                      <div className="text-red-700">
                        Biến thiếu hoặc chưa hợp lệ:{" "}
                        {settings.missingVariables.join(", ")}
                      </div>
                    )}
                    <button
                      className={btn}
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          setDiagnostics(null);
                          setDiagnostics(
                            await apiJson("/us/admin/paypal-check"),
                          );
                        })
                      }
                    >
                      Kiểm tra kết nối PayPal Live
                    </button>
                    <p className="text-gray-500">
                      Chỉ đọc cấu hình, không tạo giao dịch. Webhook dự kiến:{" "}
                      {expectedWebhook}
                    </p>
                    {diagnostics && (
                      <div className="rounded border p-3 space-y-1">
                        <p>
                          API Live / webhook:{" "}
                          {diagnostics.connectionOk && diagnostics.webhookFound
                            ? "Đã truy vấn thành công"
                            : "Chưa xác nhận được"}
                        </p>
                        <p>URL webhook: {diagnostics.webhookUrl || "—"}</p>
                        <p>
                          URL đúng:{" "}
                          {diagnostics.webhookPathOk &&
                          diagnostics.webhookUrl === expectedWebhook
                            ? "Có"
                            : "Chưa"}
                        </p>
                        <p>
                          Event còn thiếu:{" "}
                          {diagnostics.missingEvents?.join(", ") || "Không"}
                        </p>
                        <p className="text-gray-500">
                          Kết quả này chưa chứng minh tài khoản đã đủ điều kiện
                          nhận tiền thật hoặc webhook đã gửi thành công.
                        </p>
                      </div>
                    )}
                    <label className="block">
                      Kho chuyên US{" "}
                      <select
                        className={input}
                        value={settings.config.branchId}
                        onChange={(e) => update("branchId", e.target.value)}
                      >
                        <option value="">Chọn kho riêng</option>
                        {settings.branches
                          .filter((b: any) => /^US(?:[-_].+)?$/i.test(b.id))
                          .map((b: any) => (
                            <option key={b.id} value={b.id}>
                              {b.name} ({b.id})
                            </option>
                          ))}
                      </select>
                    </label>
                    {!settings.branches.some((b: any) => b.id === "US") && (
                      <button
                        className={btn}
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            await post("branch", {});
                            await refresh();
                          })
                        }
                      >
                        Tạo kho phân bổ US
                      </button>
                    )}
                    <label className="block">
                      Phí vận chuyển cố định USD{" "}
                      <input
                        className={input}
                        value={shipping}
                        onChange={(e) => setShipping(e.target.value)}
                      />
                    </label>
                    <p className="text-gray-500">
                      Chỉ xuất hàng từ kho dành riêng cho US; không bán POS hoặc
                      nhận đơn VN tại kho này. Chuyển hàng vào kho bằng luồng
                      chuyển kho hiện có.
                    </p>
                    <label className="block">
                      <input
                        type="checkbox"
                        checked={settings.config.policyConfirmed}
                        onChange={(e) =>
                          update("policyConfirmed", e.target.checked)
                        }
                      />{" "}
                      Đã xác nhận chính sách vận chuyển, hoàn trả, giá và thuế
                      với người phụ trách (phiên bản này chưa tính thuế tự
                      động).
                    </label>
                    <label className="block">
                      <input
                        type="checkbox"
                        checked={settings.config.enabled}
                        onChange={(e) => update("enabled", e.target.checked)}
                      />{" "}
                      Mở nhận thanh toán US
                    </label>
                    <button
                      disabled={busy}
                      className={btn}
                      onClick={() =>
                        run(async () => {
                          await post("settings", {
                            ...settings.config,
                            shippingCents: toCents(shipping),
                          });
                          await refresh();
                        })
                      }
                    >
                      Lưu cài đặt
                    </button>
                  </div>
                  <div className={box}>
                    <h2 className="font-semibold">
                      Nhân viên được phép quản lý US
                    </h2>
                    <p>
                      Admin và Owner mặc định có toàn quyền US. Chỉ phân công
                      các nhân viên tại đây.
                    </p>
                    {settings.staff.map((u: any) => (
                      <label key={u.id} className="block">
                        <input
                          disabled={busy}
                          type="checkbox"
                          checked={settings.grants.some(
                            (g: any) => g.staffId === u.id,
                          )}
                          onChange={(e) =>
                            run(async () => {
                              await post("grant", {
                                staffId: u.id,
                                allowed: e.target.checked,
                              });
                              await refresh();
                            })
                          }
                        />{" "}
                        {u.name} · {u.code}
                      </label>
                    ))}
                  </div>
                </>
              )}
            {tab === "prices" && (access.canManage ?? access.owner) && (
              <div className={box}>
                <h2 className="font-semibold">
                  Giá bán USD theo mẫu – áp dụng tất cả màu, size
                </h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(search);
                  }}
                  className="flex gap-2"
                >
                  <input
                    className={input}
                    placeholder="Tên sản phẩm hoặc SKU"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  <button disabled={busy} className={btn}>
                    Tìm
                  </button>
                </form>
                {products.map((p) => (
                  <div
                    className="flex flex-wrap items-center gap-2 border-b py-2"
                    key={p.id}
                  >
                    <div className="flex-1">
                      <strong>{p.name}</strong>
                      <p className="text-gray-500">{p.variants.length} SKU</p>
                    </div>
                    <input
                      className={input + " w-28"}
                      value={prices[p.id] || ""}
                      placeholder="USD"
                      onChange={(e) =>
                        setPrices({ ...prices, [p.id]: e.target.value })
                      }
                    />
                    <button
                      disabled={busy}
                      className={btn}
                      onClick={() =>
                        run(async () => {
                          await post("price", {
                            productId: p.id,
                            cents: toCents(prices[p.id]),
                          });
                          await search();
                        })
                      }
                    >
                      Lưu
                    </button>
                    <button
                      disabled={busy}
                      className={btn}
                      onClick={() =>
                        run(async () => {
                          await post("price", { productId: p.id, cents: null });
                          await search();
                        })
                      }
                    >
                      Bỏ giá
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </AdminShell>
  );
}
