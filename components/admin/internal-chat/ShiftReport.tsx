"use client";
import { useState, useEffect, useRef } from "react";
import { apiJson } from "@/lib/api";
import { Camera, Check, ClipboardList, X } from "lucide-react";
const money = {
  pos: "Tiền mặt POS trên hệ thống",
  nt: "Tiền mặt NT",
  expenses: "Chi tiêu",
  fine: "Tiền phạt",
  remaining: "Tiền mặt thực tế tại shop",
};
const counts = {
  reconciled: "Đối soát",
  exchanges: "Đơn đổi",
  cancelled: "Đơn hủy",
};
const labels = { ...money, ...counts };
type Key = keyof typeof labels;
type Info = {
  date: string;
  shift: string;
  start: string;
  end: string;
  details: string;
  staff: string;
  customers: string;
};
export type Report = Info &
  Record<Key, number> & {
    confirmed: boolean;
    opening?: number;
    expected?: number;
    previousId?: number | null;
    previousShift?: string;
    previousDate?: string;
    difference?: number;
  };
const amount = (n: number) => n.toLocaleString("vi-VN") + " đ";
const keys = Object.keys(labels) as Key[];
const inputClass =
  "mt-1 block min-h-10 w-full min-w-0 rounded-xl border border-black/10 bg-white shadow-sm px-2.5 py-2 text-base font-normal text-neutral-950 outline-none focus:border-blue-500";
const primary =
  "rounded-xl bg-[#007aff] px-4 py-3 font-semibold shadow-sm hover:bg-[#006de0] text-white disabled:opacity-40";
function valueOf(raw: string, k: Key) {
  const v = raw.trim().toLowerCase();
  if (k in counts) return /^\d{1,5}$/.test(v) ? Number(v) : NaN;
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)k?$/.test(v)) return NaN;
  const n = Number(v.replace(/[.k]/g, "")) * (v.endsWith("k") ? 1000 : 1);
  return n <= 999999999999 ? n : NaN;
}
function Balance({ delta }: { delta: number }) {
  if (!Number.isFinite(delta)) return null;
  return (
    <div
      aria-live="polite"
      className={
        "flex justify-between gap-2 flex-wrap rounded-xl p-3 text-sm font-semibold " +
        (delta === 0
          ? "bg-emerald-50 text-emerald-800"
          : delta < 0
            ? "bg-red-50 text-red-800"
            : "bg-amber-50 text-amber-900")
      }
    >
      <span>Chênh lệch</span>
      <b>
        {delta === 0
          ? "Khớp · 0 đ"
          : (delta > 0 ? "Thừa " : "Thiếu ") + amount(Math.abs(delta))}
      </b>
    </div>
  );
}
export function ShiftSummary({ d, author }: { d: Report; author: string }) {
  return (
    <div className="mt-2 min-w-0 space-y-2 text-[13px] leading-5 text-neutral-900">
      <div className="text-xs text-neutral-500">
        {d.start} – {d.end} · Giờ Việt Nam
      </div>
      {d.opening != null && (
        <div className="flex flex-wrap justify-between gap-1">
          <span>Đầu ca · {d.previousId ? d.previousShift : "Nhập tay"}</span>
          <b>{amount(d.opening)}</b>
        </div>
      )}
      {d.difference !== undefined && (
        <>
          <div className="flex flex-wrap justify-between gap-x-3">
            <span>Tiền mặt POS ca này</span>
            <b>{amount(d.pos)}</b>
          </div>
          {d.expected != null && (
            <div className="flex flex-wrap justify-between rounded-lg bg-blue-50 p-2 font-bold text-blue-800">
              Tiền mặt dự kiến <span>{amount(d.expected)}</span>
            </div>
          )}
          <div className="flex flex-wrap justify-between gap-x-3">
            <span>Tiền mặt thực tế tại shop</span>
            <b>{amount(d.remaining)}</b>
          </div>
          <Balance delta={d.difference} />
        </>
      )}
      {(["pos", "nt", "expenses"] as const)
        .filter(
          (k) =>
            d.difference === undefined ||
            k === "expenses" ||
            (k === "nt" && d.nt > 0),
        )
        .map((k) => (
          <div key={k} className="flex flex-wrap justify-between gap-x-3">
            <span>{k === "pos" ? "Tiền mặt POS" : labels[k]}</span>
            <b>{amount(d[k])}</b>
          </div>
        ))}
      {d.details && (
        <div className="whitespace-pre-wrap rounded-lg bg-neutral-50 p-2 text-xs leading-5">
          {d.details}
        </div>
      )}
      <div className="grid grid-cols-3 gap-1 border-y border-neutral-100 py-2 text-center text-xs">
        {(Object.keys(counts) as (keyof typeof counts)[]).map((k) => (
          <div key={k}>
            {labels[k]}
            <b className="block text-sm">{d[k]}</b>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap justify-between gap-x-3">
        Tiền phạt <b>{amount(d.fine)}</b>
      </div>
      {d.difference === undefined && (
        <div className="flex flex-wrap justify-between gap-x-3 rounded-lg bg-emerald-50 p-2 font-bold text-emerald-900">
          Còn lại tại shop <span>{amount(d.remaining)}</span>
        </div>
      )}
      <p>
        <b>Nhân viên</b> · {d.staff}
      </p>
      <p className="whitespace-pre-wrap">
        <b>Tình hình khách</b> · {d.customers}
      </p>
      {d.confirmed && (
        <div className="flex items-center gap-1 text-xs text-emerald-700">
          <Check size={14} /> {author} đã xác nhận
        </div>
      )}
    </div>
  );
}
type Carry = {
  date: string;
  shift: string;
  opening: number | null;
  previousId: number | null;
  author: string | null;
};
type Slot = { shift: string; start: string; end: string };
type Hours = { slots: Slot[]; configured: boolean };
function currentSlot(list: Slot[]) {
  const t = new Date(Date.now() + 7 * 3600000).toISOString().slice(11, 16);
  return list.find((x) => x.start <= t && t < x.end);
}

export function ShiftForm({
  admin,
  branch,
  me,
  name,
  room,
  close,
  sent,
}: {
  admin: boolean;
  branch: string;
  me: string;
  name: string;
  room: string;
  close: () => void;
  sent: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    scroll = useRef<HTMLDivElement>(null),
    lock = useRef(false),
    nonce = useRef("");
  const [info, change] = useState<Info>(() => ({
    date: new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10),
    shift: "",
    start: "",
    end: "",
    staff: name,
    customers: "",
    details: "",
  }));
  const [values, fill] = useState<Record<Key, string>>({
    pos: "",
    nt: "0",
    expenses: "",
    remaining: "",
    fine: "0",
    reconciled: "0",
    exchanges: "0",
    cancelled: "0",
  });
  const [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [source, note] = useState(""),
    [photo, attach] = useState<File>(),
    [url, preview] = useState(""),
    [review, show] = useState<Report>(),
    [checked, check] = useState(false);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (!photo) {
      preview("");
      return;
    }
    const u = URL.createObjectURL(photo);
    preview(u);
    return () => URL.revokeObjectURL(u);
  }, [photo]);
  useEffect(() => {
    scroll.current?.scrollTo(0, 0);
  }, [review]);
  const base = "/internal-chat/" + encodeURIComponent(room);
  const [hours, setHours] = useState<Hours>(),
    [draft, editHours] = useState<Slot[]>(),
    [attempt, retryHours] = useState(0);
  const [unavailable, markUnavailable] = useState(false);
  useEffect(() => {
    const dialogEl = dialog.current!;
    const v = window.visualViewport;
    function fit() {
      const h = v?.height || window.innerHeight;
      dialogEl.style.setProperty("--report-height", h + "px");
      dialogEl.style.setProperty("--report-top", (v?.offsetTop || 0) + "px");
    }
    fit();
    v?.addEventListener("resize", fit);
    v?.addEventListener("scroll", fit);
    return () => {
      v?.removeEventListener("resize", fit);
      v?.removeEventListener("scroll", fit);
    };
  }, []);
  useEffect(() => {
    let live = true;
    markUnavailable(false);
    apiJson<Hours>(base + "/shift-hours", {
      cache: "no-store",
      timeoutMs: 12000,
    })
      .then((h) => {
        if (!live) return;
        const selected = currentSlot(h.slots);
        setHours(h);
        if (selected) change((old) => ({ ...old, ...selected }));
      })
      .catch(() => {
        if (live) markUnavailable(true);
      });
    return () => {
      live = false;
    };
  }, [base, attempt]);
  const [carry, setCarry] = useState<Carry>(),
    [manual, setManual] = useState("");
  function chooseSlot(s?: Slot) {
    setCarry(undefined);
    setManual("");
    fill((old) => ({ ...old, remaining: "", pos: "", expenses: "" }));
    expenseEdited.current = false;
    detailsEdited.current = false;
    note("");
    fail("");
    change((old) => ({
      ...old,
      details: "",
      shift: s?.shift || "",
      start: s?.start || "",
      end: s?.end || "",
    }));
  }
  async function saveHours() {
    if (!admin || busy || !draft) return;
    wait(true);
    fail("");
    try {
      const saved = await apiJson<Hours>(base + "/shift-hours", {
        method: "POST",
        body: JSON.stringify({ slots: draft }),
        timeoutMs: 15000,
      });
      setHours(saved);
      chooseSlot(
        saved.slots.find((x) => x.shift === info.shift) ||
          currentSlot(saved.slots),
      );
      reload((x) => x + 1);
      editHours(undefined);
    } catch (e) {
      fail((e as Error).message || "Không lưu được giờ ca.");
    } finally {
      wait(false);
    }
  }
  function editSlot(i: number, k: keyof Slot, v: string) {
    editHours((old) =>
      old?.map((x, index) => (index === i ? { ...x, [k]: v } : x)),
    );
    fail("");
  }
  useEffect(() => {
    scroll.current?.scrollTo(0, 0);
  }, [!!draft]);

  function update(k: keyof Info, v: string) {
    if (["date", "start", "end", "shift"].includes(k)) {
      if (info[k] === v) return;
      expenseEdited.current = false;
      detailsEdited.current = false;
      setCarry(undefined);
      setManual("");
      fill((old) => ({
        ...old,
        remaining: "",
        pos: "",
        expenses: expenseEdited.current ? old.expenses : "",
      }));
      note("");
      change((old) => ({
        ...old,
        details: detailsEdited.current ? old.details : "",
        [k]: v,
      }));
    } else {
      if (k === "details") detailsEdited.current = true;
      change((old) => ({ ...old, [k]: v }));
    }
    fail("");
  }
  function period() {
    if (
      !info.date ||
      !info.shift ||
      !info.start ||
      !info.end ||
      info.start >= info.end
    ) {
      fail("Chọn ngày và ca làm việc.");
      return false;
    }
    return true;
  }
  const expenseEdited = useRef(false),
    detailsEdited = useRef(false);
  const [refresh, reload] = useState(0),
    [loading, setLoading] = useState(false);
  const { date, start, end, shift } = info;
  const ready = !!(date && start && end && shift && start < end);
  useEffect(() => {
    if (!ready) {
      setLoading(false);
      return;
    }
    let live = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const q = new URLSearchParams({ date, shift, start, end });
        const t = await apiJson<{
          carry: Carry;
          pos: number;
          expenses: number;
          details: string;
        }>(base + "/shift-totals?" + q, {
          timeoutMs: 15000,
          cache: "no-store",
        });
        if (!live) return;
        if (!Number.isSafeInteger(t.pos) || t.pos < 0 || !t.carry)
          throw Error();
        setCarry(t.carry);
        fill((old) => ({
          ...old,
          pos: String(t.pos),
          expenses: expenseEdited.current ? old.expenses : String(t.expenses),
        }));
        change((old) => ({
          ...old,
          details: detailsEdited.current ? old.details : t.details,
        }));
        note("Phiếu chi đã xác nhận · " + amount(t.expenses));
      } catch {
        if (live) {
          fill((old) => ({ ...old, pos: "" }));
          note("");
          fail("Không lấy được tiền mặt POS. Kiểm tra kết nối rồi thử lại.");
        }
      } finally {
        if (live) setLoading(false);
      }
    }, 60);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [ready, base, shift, date, start, end, refresh]);
  const pos = valueOf(values.pos, "pos");
  const opening = carry ? (carry.opening ?? valueOf(manual, "remaining")) : NaN;
  const expected = opening + pos;
  const counted = valueOf(values.remaining, "remaining");
  function updatePos() {
    fail("");
    fill((old) => ({ ...old, pos: "" }));
    reload((x) => x + 1);
  }
  function prepare() {
    if (!period() || !carry || !Number.isFinite(expected)) return;
    const numbers = {} as Record<Key, number>;
    for (const k of keys) {
      numbers[k] = valueOf(values[k], k);
      if (!Number.isSafeInteger(numbers[k])) {
        fail("Kiểm tra mục " + labels[k] + ". Nhập 0 nếu không có.");
        return;
      }
    }
    if (numbers.expenses && !info.details.trim()) {
      fail("Ghi rõ các khoản chi.");
      return;
    }
    if (!info.staff.trim() || !info.customers.trim()) {
      fail("Điền nhân viên trong ca và tình hình khách.");
      return;
    }
    fail("");
    check(false);
    show({
      ...info,
      ...numbers,
      opening,
      expected,
      previousId: carry.previousId,
      previousShift: carry.shift,
      previousDate: carry.date,
      difference: numbers.remaining - expected,
      confirmed: false,
    });
  }
  async function submit() {
    if (!review || !checked || lock.current) return;
    lock.current = true;
    wait(true);
    fail("");
    try {
      const f = new FormData();
      f.set("expectedAuthor", me);
      f.set("nonce", (nonce.current ||= crypto.randomUUID()));
      f.set("shiftReport", JSON.stringify({ ...review, confirmed: true }));
      if (photo) f.set("file", photo);
      const result = await apiJson<{
        id: number;
        card?: { shiftReport?: Report };
      }>(base + "/posts", { method: "POST", body: f, timeoutMs: 60000 });
      if (!result?.card?.shiftReport?.confirmed)
        throw Error(
          "Chưa nhận được xác nhận lưu báo cáo. Kiểm tra hội thoại trước khi gửi lại.",
        );
      sent();
    } catch (e) {
      fail((e as Error).message || "Gửi chưa thành công. Thử lại.");
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  function field(k: Key) {
    const n = valueOf(values[k], k);
    return (
      <label key={k} className="block min-w-0">
        {labels[k]}
        <input
          aria-label={labels[k]}
          inputMode="numeric"
          className={inputClass + " tabular-nums"}
          value={values[k]}
          placeholder="Nhập số"
          maxLength={17}
          onChange={(e) => {
            if (k === "expenses") expenseEdited.current = true;
            const v = e.target.value;
            fill((old) => ({ ...old, [k]: v }));
            fail("");
          }}
        />
        {k in money && Number.isFinite(n) && (
          <small className="text-neutral-500">{amount(n)}</small>
        )}
      </label>
    );
  }
  function text(
    k: "staff" | "customers" | "details",
    title: string,
    limit: number,
  ) {
    return (
      <label className="block">
        {title}
        <textarea
          className={inputClass}
          rows={2}
          maxLength={limit}
          value={info[k]}
          onChange={(e) => update(k, e.target.value)}
        />
      </label>
    );
  }
  function dismiss() {
    if (draft && !busy) {
      editHours(undefined);
      fail("");
      return;
    }
    if (!busy && window.confirm("Đóng và bỏ báo cáo đang nhập?")) close();
  }
  return (
    <dialog
      aria-label="Báo cáo ca"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      className="fixed inset-0 m-auto w-[min(536px,96vw)] max-w-none rounded-[24px] border border-black/10 bg-[#f5f5f7] p-0 text-sm text-[#1d1d1f] shadow-2xl backdrop:bg-slate-950/25 backdrop:backdrop-blur-sm max-sm:m-0 max-sm:w-full max-sm:rounded-none max-sm:border-0"
      style={{
        fontFamily: "-apple-system,BlinkMacSystemFont,system-ui,sans-serif",
        maxHeight: "none",
        top: "var(--report-top,0px)",
      }}
    >
      <div className="flex h-[var(--report-height,100dvh)] min-h-0 flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] sm:h-auto sm:max-h-[min(800px,94dvh)]">
        <div className="flex shrink-0 items-center gap-3 border-b border-black/10 bg-white/80 p-4">
          <ClipboardList size={24} className="text-blue-600" />
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold">
              {draft
                ? "Cài đặt ca"
                : review
                  ? "Xem lại báo cáo"
                  : "Sổ sách theo ca"}
            </h2>
            <div className="truncate text-xs text-neutral-500">{branch}</div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={dismiss}
            aria-label="Đóng báo cáo"
            className="p-2"
          >
            <X size={19} />
          </button>
        </div>
        <div
          ref={scroll}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4"
        >
          {draft ? (
            <fieldset className="space-y-3" disabled={busy}>
              <p className="text-sm text-neutral-600">
                Giờ Việt Nam · Áp dụng cho chi nhánh này. Báo cáo đã gửi giữ
                nguyên giờ cũ.
              </p>
              {draft.map((s, i) => (
                <div
                  key={i}
                  className="space-y-2 rounded-2xl border border-neutral-200 bg-neutral-50 p-3"
                >
                  <div className="flex items-center gap-2">
                    <input
                      aria-label={"Tên ca " + (i + 1)}
                      className={inputClass + " flex-1 font-semibold"}
                      maxLength={40}
                      value={s.shift}
                      onChange={(e) => editSlot(i, "shift", e.target.value)}
                      placeholder="Tên ca"
                    />
                    <button
                      type="button"
                      disabled={draft.length <= 1}
                      className="p-2 text-red-700 disabled:opacity-30"
                      onClick={() => editHours(draft.filter((_, j) => j !== i))}
                    >
                      Xóa
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {(["start", "end"] as const).map((k) => (
                      <label className="min-w-0 text-xs" key={k}>
                        {k === "start" ? "Bắt đầu" : "Kết thúc"}
                        <input
                          className={inputClass}
                          type="time"
                          value={s[k]}
                          onChange={(e) => editSlot(i, k, e.target.value)}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              <button
                className="w-full rounded-xl border border-dashed border-blue-300 p-3 font-semibold text-blue-700 disabled:opacity-40"
                disabled={draft.length >= 10}
                type="button"
                onClick={() =>
                  editHours([
                    ...draft,
                    { shift: "", start: draft.at(-1)?.end || "", end: "" },
                  ])
                }
              >
                + Thêm ca
              </button>
            </fieldset>
          ) : review ? (
            <>
              <b>
                Ca {info.shift.toLowerCase()} ·{" "}
                {info.date.split("-").reverse().join("/")}
              </b>
              <p className="mt-1 text-xs">Người báo cáo · {name || me}</p>
              <ShiftSummary d={review} author={name} />
            </>
          ) : (
            <fieldset
              disabled={busy}
              className="min-w-0 space-y-3 text-[13px] font-medium"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-neutral-500">
                  Người báo cáo <b className="text-neutral-900">{name || me}</b>
                </span>
                {admin && hours && (
                  <button
                    type="button"
                    className="rounded-lg border border-black/5 bg-white px-3 py-2 font-semibold text-blue-700 shadow-sm"
                    onClick={() => {
                      fail("");
                      editHours(hours.slots);
                    }}
                  >
                    Cài đặt ca
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="min-w-0">
                  Ngày
                  <input
                    className={inputClass}
                    type="date"
                    value={info.date}
                    onChange={(e) => update("date", e.target.value)}
                  />
                </label>
                <label className="min-w-0">
                  Ca làm việc
                  <select
                    className={inputClass}
                    disabled={!hours}
                    value={info.shift}
                    onChange={(e) =>
                      chooseSlot(
                        hours?.slots.find((x) => x.shift === e.target.value),
                      )
                    }
                  >
                    <option value="">
                      {hours
                        ? "Chọn ca"
                        : unavailable
                          ? "Lỗi tải ca"
                          : "Đang tải…"}
                    </option>
                    {hours?.slots.map((s) => (
                      <option key={s.shift} value={s.shift}>
                        {s.shift}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {unavailable ? (
                <button
                  type="button"
                  onClick={() => retryHours((x) => x + 1)}
                  className="rounded-lg bg-red-50 p-3 text-red-700"
                >
                  Không tải được ca. Thử lại
                </button>
              ) : (
                info.shift && (
                  <div className="flex items-center justify-between rounded-xl bg-blue-50 px-3 py-2 text-blue-950">
                    <b>
                      {info.start} – {info.end}
                    </b>
                    <span>Giờ Việt Nam</span>
                  </div>
                )
              )}
              {admin && hours && !hours.configured && (
                <p className="text-xs text-amber-800">
                  Đang dùng giờ mẫu. Kiểm tra Cài đặt ca trước khi áp dụng tại
                  cửa hàng.
                </p>
              )}
              <div className="overflow-hidden rounded-2xl border border-black/[0.07] bg-white shadow-sm">
                <div className="space-y-3 px-4 py-4 tabular-nums">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <b>Tiền mặt ca trước</b>
                      <p className="mt-1 text-xs font-normal text-neutral-500">
                        {carry
                          ? carry.shift +
                            " · " +
                            carry.date.split("-").reverse().join("/") +
                            (carry.author ? " · " + carry.author : "")
                          : "Số thực đếm bàn giao"}
                      </p>
                    </div>
                    <strong className="text-[15px]">
                      {loading
                        ? "…"
                        : carry?.opening != null
                          ? amount(carry.opening)
                          : "—"}
                    </strong>
                  </div>
                  {carry?.opening === null && (
                    <label className="block rounded-xl bg-amber-50 p-3 text-xs text-amber-950">
                      Chưa có báo cáo ca trước. Nhập tiền bàn giao thực tế, nhập
                      0 nếu không có.
                      <input
                        className={inputClass}
                        inputMode="numeric"
                        placeholder="Tiền đầu ca"
                        aria-label="Tiền đầu ca"
                        maxLength={17}
                        value={manual}
                        onChange={(e) => setManual(e.target.value)}
                      />
                    </label>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span>Tiền mặt POS ca này</span>
                    <output className="text-[15px] font-semibold">
                      {loading ? "…" : Number.isFinite(pos) ? amount(pos) : "—"}
                    </output>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-3">
                    <b>Tiền mặt dự kiến</b>
                    <span className="text-xl font-bold tracking-tight text-blue-700">
                      {Number.isFinite(expected) ? amount(expected) : "—"}
                    </span>
                  </div>
                  {ready && !loading && !Number.isFinite(pos) && (
                    <button
                      type="button"
                      className="font-semibold text-blue-700"
                      onClick={updatePos}
                    >
                      Thử lại
                    </button>
                  )}
                </div>
                <div className="space-y-2 border-t border-black/5 bg-slate-50/70 p-4">
                  {field("remaining")}
                  <Balance delta={counted - expected} />
                </div>
              </div>
              <p className="text-xs font-normal leading-5 text-neutral-500">
                Dự kiến = tiền bàn giao + POS trong ca. Chi tiêu, tiền phạt và
                NT được ghi riêng.
              </p>
              {source && (
                <p className="text-xs font-semibold text-blue-800">{source}</p>
              )}
              <div className="grid grid-cols-2 gap-3">
                {field("expenses")}
                {field("fine")}
              </div>
              {field("nt")}
              {text("details", "Chi tiết chi tiêu", 1200)}
              <div className="grid grid-cols-3 gap-2">
                {field("reconciled")}
                {field("exchanges")}
                {field("cancelled")}
              </div>
              {text("staff", "Nhân viên trong ca", 300)}
              {text("customers", "Tình hình khách", 800)}
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-neutral-300 p-3">
                <Camera size={18} />
                {photo ? "Đổi ảnh" : "Thêm ảnh tiền (tùy chọn)"}
                <input
                  type="file"
                  className="sr-only"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    if (f.size > 25 * 1024 * 1024 || !f.size) {
                      fail("Chọn ảnh dưới 25 MB.");
                      return;
                    }
                    attach(f);
                    fail("");
                  }}
                />
              </label>
            </fieldset>
          )}
          {!draft && url && (
            <div className="mt-3">
              <img
                alt="Ảnh tiền tại shop"
                className="max-h-56 w-full rounded-xl object-contain"
                src={url}
              />
              {!review && (
                <button
                  className="p-2 text-red-700"
                  type="button"
                  onClick={() => attach(undefined)}
                >
                  Bỏ ảnh
                </button>
              )}
            </div>
          )}
        </div>
        <div className="shrink-0 border-t border-black/10 bg-white/80 p-3">
          {error && (
            <p role="alert" className="mb-2 text-xs text-red-700">
              {error}
            </p>
          )}
          {draft ? (
            <div className="flex gap-2">
              <button
                type="button"
                className="rounded-xl bg-neutral-100 px-4"
                disabled={busy}
                onClick={dismiss}
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={busy}
                className={primary + " flex-1"}
                onClick={saveHours}
              >
                {busy ? "Đang lưu…" : "Lưu cài đặt ca"}
              </button>
            </div>
          ) : review ? (
            <>
              <label className="mb-3 flex items-start gap-2 text-[13px]">
                <input
                  className="mt-0.5 size-4"
                  type="checkbox"
                  disabled={busy}
                  checked={checked}
                  onChange={(e) => check(e.target.checked)}
                />
                Tôi đã kiểm tra và xác nhận thông tin đúng.
              </label>
              <div className="flex gap-2">
                <button
                  className="rounded-xl bg-neutral-100 px-4"
                  disabled={busy}
                  onClick={() => {
                    nonce.current = "";
                    show(undefined);
                    updatePos();
                    check(false);
                    fail("");
                  }}
                >
                  Sửa lại
                </button>
                <button
                  className={primary + " flex-1"}
                  disabled={busy || !checked}
                  onClick={submit}
                >
                  {busy ? "Đang gửi…" : "Xác nhận và gửi"}
                </button>
              </div>
            </>
          ) : (
            <button
              className={primary + " w-full"}
              disabled={busy || loading || !Number.isFinite(expected)}
              onClick={prepare}
            >
              {loading ? "Đang lấy số liệu…" : "Xem lại báo cáo"}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
