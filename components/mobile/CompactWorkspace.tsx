"use client";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import "./compact-operations.css";
import "./phone-operations.css";

function area(path: string) {
  if (path === "/work-schedule") return "schedule";
  if (path.startsWith("/payroll") || path === "/staff-transfer") return "pay";
  if (path === "/permissions") return "people";
  if (path.startsWith("/finance")) return "cash";
  if (/^\/(orders|create-order|returns|pos)/.test(path)) return "orders";
  if (
    /^\/(inventory|products|stocktake|control\/(stock-transfers|purchase-receipts|warehouse-map))/.test(
      path,
    )
  )
    return "stock";
  if (path.startsWith("/website/")) return "website";
  if (/^\/(messages|livestream|comments)/.test(path)) return "inbox";
  if (path.startsWith("/control/marketing")) return "marketing";
  return "other";
}
const priorities: Record<string, RegExp> = {
  pay: /^(kỳ lương|nhân viên|tổng lương|thực nhận|đã trả|trạng thái|chi nhánh|còn lại)$/i,
  people:
    /^(nhân viên|tài khoản|họ tên|chi nhánh|vai trò|trạng thái|phòng ban)$/i,
  cash: /^(nguồn tiền|tiền vào|tiền ra|ròng|số tiền|ngày|số dư cuối|số dư cuối kỳ|chi nhánh|mã phiếu)$/i,
  orders:
    /^(đơn hàng|mã đơn|khách hàng|tổng tiền|thanh toán|trạng thái|vận chuyển)$/i,
  stock:
    /^(sản phẩm|mã phiếu|mã sp|sku|tồn kho|số lượng|trạng thái|chi nhánh)$/i,
};
type Jump = { node: HTMLElement; label: string };
const label = (n: Element) => n.textContent?.trim().replace(/\s+/g, " ") || "";
function isGrid(t: HTMLTableElement, kind: string) {
  const header = t.tHead?.rows[0];
  return (
    kind === "schedule" &&
    header?.cells.length === 8 &&
    label(header.cells[0]) === "Ca"
  );
}
// Keep the real controls, event handlers and data in place. Only annotate simple tables.
function decorate(t: HTMLTableElement, kind: string, phone: boolean) {
  const h = t.tHead,
    first = h?.rows[0];
  if (!h || !first) return;
  const cols = Array.from(first.cells),
    names = cols.map(label);
  if (isGrid(t, kind)) {
    t.dataset.v61 = "week";
    return;
  }
  const rows = Array.from(t.tBodies).flatMap((b) => Array.from(b.rows));
  const bulk = !!first.cells[0]?.querySelector("input[type=checkbox]");
  t.dataset.bulk = String(bulk);
  const simple =
    (phone || kind !== "other") &&
    !t.closest("dialog,[role=dialog],.fixed,table table") &&
    h.rows.length === 1 &&
    cols.length >= 5 &&
    !t.tFoot &&
    !t.querySelector(
      "table,thead :is(button,input:not([type=checkbox]),a,select,[role=button],[tabindex]),thead [aria-sort]",
    ) &&
    cols.every((c) => c.colSpan === 1 && c.rowSpan === 1) &&
    rows.every(
      (r) =>
        (r.cells.length === 1 && r.cells[0].colSpan === cols.length) ||
        (r.cells.length === cols.length &&
          Array.from(r.cells).every((c) => c.colSpan === 1 && c.rowSpan === 1)),
    );
  if (!simple) {
    t.dataset.v61 = "matrix";
    return;
  }
  t.dataset.v61 = "cards";
  for (const r of rows) {
    if (r.cells.length !== cols.length) continue;
    let hits = 0;
    const chosen = names.map(
      (name, i) => i === 0 || (!!priorities[kind]?.test(name) && ++hits <= 4),
    );
    if (hits < 2) chosen.fill(true, 0, Math.min(4, cols.length));
    Array.from(r.cells).forEach((c, i) => {
      if (c.dataset.vLabel !== names[i]) c.dataset.vLabel = names[i];
      const role =
        i === 0
          ? "title"
          : chosen[i]
            ? "key"
            : c.querySelector(
                  "button,a,input,select,textarea,[role=button],[tabindex],details",
                )
              ? "control"
              : "extra";
      if (c.dataset.vPart !== role) c.dataset.vPart = role;
    });
  }
}

export default function CompactWorkspace({
  phone = false,
  children,
  path,
  wide,
}: {
  phone?: boolean;
  children: ReactNode;
  path: string;
  wide: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [jumps, setJumps] = useState<Jump[]>([]);
  const [days, setDays] = useState<string[]>([]);
  const [day, pick] = useState(
    () => (new Date(Date.now() + 7 * 3600000).getUTCDay() + 6) % 7,
  );
  const [detail, setDetail] = useState(false);
  const [cards, setCards] = useState(false);
  const [help, setHelp] = useState(false);
  const [intro, setIntro] = useState(false);
  const kind = area(path);
  useLayoutEffect(() => {
    const el = root.current!;
    if (wide && !phone) return;
    let raf = 0;
    const dirty = new Set<HTMLTableElement>();
    let initial = true;
    const scan = () => {
      raf = 0;
      const tables = Array.from(el.querySelectorAll("table"));
      for (const t of tables)
        if (initial || dirty.has(t) || !t.dataset.v61) decorate(t, kind, phone);
      dirty.clear();
      initial = false;
      const weeks = tables.filter((t) => t.dataset.v61 === "week");
      const week = weeks[0];
      const labels = Array.from(week?.tHead?.rows[0]?.cells || [])
        .slice(1)
        .map((c) =>
          weeks.length > 1
            ? String(c.firstChild?.textContent) + " "
            : Array.from(c.childNodes)
                .map((n) => n.textContent?.trim())
                .join(" "),
        );
      setDays((prev) => (prev.join() === labels.join() ? prev : labels));
      setCards(!!el.querySelector("[data-v61=cards] [data-v-part=extra]"));
      setIntro(!!el.querySelector("h1 + p:not(:has(button,a,input))"));
      const next = Array.from(el.querySelectorAll<HTMLElement>("h2,h3"))
        .filter(
          (n) =>
            !n.closest("table,dialog,[role=dialog],.fixed") &&
            label(n) &&
            n.getClientRects().length,
        )
        .map((node) => ({ node, label: label(node) }))
        .filter((x, i, a) => a.findIndex((y) => x.label === y.label) === i)
        .slice(0, 12);
      setJumps((prev) =>
        prev.length === next.length &&
        prev.every(
          (x, i) => x.node === next[i].node && x.label === next[i].label,
        )
          ? prev
          : next,
      );
    };
    scan();
    const observer = new MutationObserver((records) => {
      for (const m of records) {
        const node =
          m.target instanceof Element ? m.target : m.target.parentElement;
        const t = node?.closest("table");
        if (t) dirty.add(t);
      }
      if (!raf) raf = requestAnimationFrame(scan);
    });
    observer.observe(el, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [kind, wide, phone]);
  return (
    <div
      className={wide && !phone ? "min-w-[1160px] h-full" : "ops61"}
      data-area={kind}
      data-day={day + 2}
      data-details={wide || detail}
      data-table={wide}
      data-help={help}
    >
      {!wide && (
        <>
          {(cards || intro || jumps.length > 1) && (
            <div className="o61tools">
              {cards && (
                <button
                  type="button"
                  aria-pressed={detail}
                  onClick={() => setDetail(!detail)}
                >
                  {detail ? "Thu gọn" : "Đủ cột"}
                </button>
              )}
              {intro && (
                <button
                  type="button"
                  aria-pressed={help}
                  onClick={() => setHelp(!help)}
                >
                  Mô tả
                </button>
              )}
              {jumps.length > 1 &&
                jumps.map((x, i) => (
                  <button
                    type="button"
                    key={i}
                    title={x.label}
                    onClick={() => x.node.scrollIntoView({ block: "start" })}
                  >
                    {x.label}
                  </button>
                ))}
            </div>
          )}
          {days.length === 7 && (
            <div className="o61week">
              {days.map((d, i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={i === day}
                  onClick={() => pick(i)}
                >
                  {d.split(" ")[0]}
                  <small>{d.slice(d.indexOf(" ") + 1)}</small>
                </button>
              ))}
            </div>
          )}
        </>
      )}
      <div ref={root} className={wide && !phone ? "h-full" : "o61body"}>
        {children}
      </div>
    </div>
  );
}
