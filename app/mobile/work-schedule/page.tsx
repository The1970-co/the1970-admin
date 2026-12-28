"use client";
import { useEffect, useMemo, useState, useRef } from "react";
import { useAuth } from "@/components/admin/auth/AuthProvider";
import { apiFetch } from "@/lib/api";
import s from "@/components/admin/work-schedule/WorkSchedule.module.css";
import m from "./mobile.module.css";
import AdminShell from "@/components/admin/AdminShell";
export default function MobileCalendar() {
  return (
    <AdminShell title="Lịch làm việc">
      <WorkSchedule />
    </AdminShell>
  );
}
type Shift = "S" | "C" | "T" | "F";
type Assignment = {
  day: number;
  branchId: string;
  staffId: string;
  shift: Shift;
  overtime: boolean;
  minutes: number;
};
type Capacity = { min: number; max: number };
type Week = { capacities: Record<string, Capacity>; assignments: Assignment[] };
type Person = {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  branchId: string | null;
};
type Times = Partial<Record<Shift, [number, number]>>;
type Branch = {
  times?: Times;
  defaults?: Times;
  effective?: string;
  defaultCapacity?: Capacity;
  id: string;
  name: string;
  isActive: boolean;
};
type Data = {
  globalSelf?: boolean;
  active: string;
  rights: Record<string, boolean>;
  weekStart: string;
  revision: number;
  publishedAt: string | null;
  hasDraft: boolean;
  week: Week;
  staff: Person[];
  branches: Branch[];
  canAdmin: boolean;
  managedBranches: string[];
  myPersonId: string | null;
  locked: boolean;
  lockDate: string;
  attendance: { personId: string; minutes: number }[];
};
type PersonEdit = {
  id?: string;
  name: string;
  code: string;
  mainBranchId: string;
  accountId: string;
  fingerprintCode: string;
  isActive: boolean;
};
type RequestRow = {
  id: string;
  weekStart: string;
  personName: string;
  proposal: { added: Assignment[]; removed: Assignment[] };
  reason: string;
  status: string;
  createdAt: string;
  canDecide: boolean;
  canCancel: boolean;
};
const labels: Record<Shift, string> = {
  S: "Sáng",
  C: "Chiều",
  T: "Tối",
  F: "Full",
};
const shifts: Shift[] = ["S", "C", "T"],
  days = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const norm = (x: string) =>
  x
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();
const isQO = (b: Branch) =>
  [b.name, b.id].some((x) => {
    const k = norm(x).replace(/[^a-z0-9]/g, "");
    return k === "qo" || k.includes("quocoai");
  });
const range = (b: Branch, k: Shift): [number, number] =>
  b.times?.[k] ??
  (k === "S"
    ? [480, 720]
    : k === "C"
      ? [720, isQO(b) ? 1050 : 1080]
      : k === "T"
        ? [isQO(b) ? 1050 : 1080, 1320]
        : [480, 1050]);
const overlap = (a: [number, number], b: [number, number]) =>
  a[0] < b[1] && b[0] < a[1];
const time = (m: number) =>
  Math.floor(m / 60) + "h" + (m % 60 ? String(m % 60).padStart(2, "0") : "");
const addDays = (date: string, n: number) => {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const vnDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const today = () => vnDate.format(new Date());
const monday = (d: string) =>
  addDays(d, -((new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7));
const dateLabel = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
const hours = (m: number) =>
  new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(m / 60);
const tone = (id: string) => {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return { backgroundColor: `hsl(${h} 55% 90%)`, color: `hsl(${h} 55% 23%)` };
};
const key = (a: Assignment) =>
  JSON.stringify([a.day, a.branchId, a.staffId, a.shift, a.overtime]);
const cap = (w: Week, b: Branch) =>
  w.capacities[b.id] || b.defaultCapacity || { min: 2, max: 3 };
const capacityLabel = (v: Capacity) =>
  v.min === v.max ? String(v.max) : v.min + "–" + v.max;
const limits = ["1:1", "2:2", "2:3", "3:3", "3:4", "3:5", "4:4", "4:5", "5:5"];
const clock = (n: number) =>
  n < 0
    ? ""
    : String(Math.floor(n / 60)).padStart(2, "0") +
      ":" +
      String(n % 60).padStart(2, "0");
const duration = (n: number) =>
  n <= 0
    ? "—"
    : Math.floor(n / 60) +
      "h" +
      (n % 60 ? String(n % 60).padStart(2, "0") : "");
const keysFor = (b: Branch): Shift[] =>
  isQO(b) ? ["S", "C", "T", "F"] : ["S", "C", "T"];
function BranchSettings({
  branches,
  close,
  done,
}: {
  branches: Branch[];
  close: () => void;
  done: () => void;
}) {
  const [tab, tabTo] = useState(false),
    [selected, select] = useState(branches[0]?.id);
  const branch = branches.find((b) => b.id === selected);
  const [initial] = useState<Record<string, Times>>(() =>
    Object.fromEntries(
      branches.map((b) => [
        b.id,
        Object.fromEntries(
          keysFor(b).map((k) => [k, range({ ...b, times: b.defaults }, k)]),
        ),
      ]),
    ),
  );
  const [times, setTimes] = useState(initial);
  const timeChanged = JSON.stringify(initial) !== JSON.stringify(times);
  const update = (b: Branch, k: Shift, i: number, v: string) => {
    const pair: [number, number] = [...times[b.id][k]!];
    pair[i] = v ? Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5)) : -1;
    setError("");
    setTimes({ ...times, [b.id]: { ...times[b.id], [k]: pair } });
  };
  const [values, setValues] = useState<Record<string, Capacity>>(() =>
    Object.fromEntries(
      branches.map((b) => [b.id, b.defaultCapacity || { min: 2, max: 3 }]),
    ),
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await api("branch-defaults", "PUT", {
        capacities: values,
        ...(timeChanged ? { times, effective: branches[0]?.effective } : {}),
      });
      done();
    } catch (e) {
      setError(err(e));
      setBusy(false);
    }
  };
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    return () => {
      el.close();
      document.body.style.overflow = prev;
    };
  }, []);
  const changed =
    timeChanged ||
    branches.filter(
      (b) =>
        capacityLabel(values[b.id]) !==
        capacityLabel(b.defaultCapacity || { min: 2, max: 3 }),
    ).length;
  const dismiss = () => {
    if (!busy && (!changed || window.confirm("Bỏ thay đổi chưa lưu?"))) close();
  };
  return (
    <dialog
      ref={ref}
      className="ws28"
      aria-labelledby="ws28-title"
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
    >
      <style>{`
 dialog.ws28{position:fixed;inset:0;margin:auto;width:min(504px,calc(100vw - 24px));max-width:none;max-height:90dvh;padding:0;border:1px solid #0001;border-radius:20px;background:white;color:#22262b;font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;box-shadow:0 24px 72px #11182730;overflow:hidden;color-scheme:light}
 .ws28::backdrop{background:#1722333d;backdrop-filter:blur(4px)}
 .ws28 *{box-sizing:border-box}
 .ws28 .wrap{display:flex;flex-direction:column;max-height:89dvh}
 .ws28 .body{overflow:auto;padding:0 24px 18px}
 .ws28 .top,.ws28 .line,.ws28 .bottom,.ws28 .place{display:flex;align-items:center;gap:11px}
 .ws28 .top{padding:22px 24px 14px}
 .ws28 h2{font-size:19px;letter-spacing:-.45px;margin:0;font-weight:650}
 .ws28 button,.ws28 select{cursor:pointer;font:inherit;border:1px solid #dadde1;border-radius:9px;background:#fff;color:inherit;box-shadow:0 1px 2px #00000008}
 .ws28 button{padding:8px 16px;font-weight:600;font-size:13px}
 .ws28 .x{margin-left:auto;display:grid;place-items:center;border:0;box-shadow:none;background:#f3f4f6;border-radius:50%;padding:7px}
 .ws28 button:hover,.ws28 select:hover{background:#f4f6f8}
 .ws28 .line{justify-content:space-between;border-bottom:1px solid #eceef1;padding:12px 0}
 .ws28 .labels{font-size:12px;color:#69717d;font-weight:500;padding:4px 0 8px}
 .ws28 .place{font-weight:600;min-width:0;overflow-wrap:anywhere}
 .ws28 .code{display:grid;place-items:center;flex:none;width:35px;height:35px;border-radius:10px;font-size:12px;letter-spacing:.3px}
 .ws28 select{appearance:none;width:128px;padding:8px 30px 8px 13px;font-size:14px;font-weight:500}
 .ws28 .field{position:relative;flex:none}
 .ws28 .field svg{position:absolute;right:10px;top:50%;transform:translateY(-50%);pointer-events:none}
 .ws28 .mode{display:flex;padding:3px;background:#eff0f3;border-radius:10px;margin:0 0 15px}
 .ws28 .mode button{flex:1;padding:7px 2px;border:0;background:transparent;box-shadow:none}
 .ws28 .mode button[aria-pressed=true]{background:white;box-shadow:0 1px 4px #0002}
 .ws28 .clock{display:grid;grid-template-columns:1fr 1.6fr 1.6fr 1fr;gap:5px;align-items:center;padding:10px 0;border-bottom:1px solid #eee;font-size:13px}
 .ws28 .clock input{width:100%;min-width:0;border:1px solid #d4d7db;padding:6px 2px;border-radius:7px;font:inherit;background:white;color:#222}
 .ws28 .clock :last-child{text-align:right}
 .ws28 .note{font-size:13px;margin:16px 0 0;color:#626b77}
 .ws28 .bottom{padding:15px 24px;background:#f8f9fa;border-top:1px solid #e8eaed;justify-content:flex-end;gap:8px}
 .ws28 button.save{background:#17191d;color:white;border-color:transparent}
 .ws28 button.save:hover{background:#34383f}
 .ws28 button:disabled,.ws28 select:disabled{opacity:.48;cursor:default}
 .ws28 :focus-visible{outline:2px solid #2880cb;outline-offset:2px}
 @media(max-width:420px){.ws28 .body,.ws28 .top,.ws28 .bottom{padding-inline:15px}.ws28 select{width:110px;padding-left:9px}.ws28 .place{gap:7px}.ws28 h2{font-size:17px}}
 `}</style>
      <div className="wrap">
        <div className="top">
          <h2 id="ws28-title">Cài đặt chi nhánh</h2>
          <button
            className="x"
            disabled={busy}
            onClick={dismiss}
            aria-label="Đóng"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M4 4l8 8M4 12l8-8" />
            </svg>
          </button>
        </div>
        <div className="body">
          <div className="mode">
            <button aria-pressed={!tab} onClick={() => tabTo(false)}>
              Số người mỗi ca
            </button>
            <button aria-pressed={tab} onClick={() => tabTo(true)}>
              Giờ làm việc
            </button>
          </div>
          {tab && branch ? (
            <>
              <label className="line">
                Chi nhánh
                <select
                  style={{ width: "60%", appearance: "auto", paddingRight: 6 }}
                  value={selected}
                  onChange={(e) => select(e.target.value)}
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="clock" style={{ color: "#69717d", fontSize: 12 }}>
                <span>Ca</span>
                <span>Bắt đầu</span>
                <span>Kết thúc</span>
                <span>Tổng</span>
              </div>
              {keysFor(branch).map((k) => {
                const pair = times[branch.id][k]!;
                return (
                  <div key={k} className="clock">
                    <b>{labels[k]}</b>
                    {pair.map((v, i) => (
                      <input
                        type="time"
                        lang="vi"
                        aria-label={labels[k] + (i ? " kết thúc" : " bắt đầu")}
                        disabled={busy}
                        key={i}
                        value={clock(v)}
                        onChange={(e) => update(branch, k, i, e.target.value)}
                      />
                    ))}
                    <b>{duration(pair[0] < 0 ? 0 : pair[1] - pair[0])}</b>
                  </div>
                );
              })}
              <p className="note">
                Giờ tính theo chi nhánh làm việc, kể cả ca hỗ trợ.{" "}
                {isQO(branch)
                  ? "Full tính một ca, chiếm cả sáng và chiều."
                  : ""}
              </p>
            </>
          ) : (
            <>
              <div className="line labels">
                <span>Chi nhánh</span>
                <span>Số người mặc định / ca</span>
              </div>
              {branches.map((b, i) => {
                const code =
                  b.name
                    .trim()
                    .split(/\s+/)
                    .map((t) => t[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase() || b.id.slice(0, 2);
                const [background, color] = [
                  ["#e5f4ee", "#21684f"],
                  ["#e9effd", "#385b9f"],
                  ["#fdf0de", "#91571b"],
                  ["#f0eafb", "#7147a3"],
                ][i % 4];
                const name =
                  b.name === b.name.toUpperCase() && b.name.length > 3
                    ? b.name
                        .toLowerCase()
                        .split(" ")
                        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
                        .join(" ")
                    : b.name;
                return (
                  <label className="line" key={b.id}>
                    <span className="place">
                      <span
                        className="code"
                        aria-hidden="true"
                        style={{ background, color }}
                      >
                        {name.length <= 2 ? name : code}
                      </span>
                      {name}
                    </span>
                    <span className="field">
                      <select
                        aria-label={name}
                        disabled={busy}
                        value={values[b.id].min + ":" + values[b.id].max}
                        onChange={(e) => {
                          const [min, max] = e.target.value
                            .split(":")
                            .map(Number);
                          setValues({ ...values, [b.id]: { min, max } });
                          setError("");
                        }}
                      >
                        {limits.map((v) => {
                          const [min, max] = v.split(":").map(Number);
                          return (
                            <option key={v} value={v}>
                              {capacityLabel({ min, max })} người
                            </option>
                          );
                        })}
                      </select>
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 16 16"
                        aria-hidden="true"
                      >
                        <path
                          d="M4 6l4 4 4-4"
                          stroke="#626b77"
                          strokeWidth="1.5"
                          fill="none"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                  </label>
                );
              })}
              <p className="note">
                Áp dụng cho các tuần dùng mức mặc định. Các ca đã xếp và mức đặt
                riêng từng tuần vẫn giữ nguyên.
              </p>
            </>
          )}
          {(tab || timeChanged) && (
            <p className="note">
              {branch?.effective
                ? "Giờ mới áp dụng từ " +
                  branch.effective.split("-").reverse().join("/") +
                  ". Các tuần còn mở sẽ tính lại giờ."
                : "Cần cập nhật Backend để chỉnh giờ."}
            </p>
          )}
          {error && (
            <p role="alert" style={{ color: "#b42318" }}>
              {error}
            </p>
          )}
        </div>
        <div className="bottom">
          <button disabled={busy} onClick={dismiss}>
            Hủy
          </button>
          <button
            className="save"
            disabled={busy || !changed || (timeChanged && !branch?.effective)}
            onClick={submit}
          >
            {busy ? "Đang lưu…" : "Lưu thay đổi"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
const blank = (): PersonEdit => ({
  name: "",
  code: "",
  mainBranchId: "",
  accountId: "",
  fingerprintCode: "",
  isActive: true,
});
async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const r = await apiFetch("/work-schedule/" + path, {
    method,
    redirectOnUnauthorized: false,
    timeoutMs: 15000,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok)
    throw new Error(
      Array.isArray(j?.message)
        ? j.message.join(", ")
        : j?.message || "Không kết nối được lịch làm việc.",
    );
  return j;
}
const err = (e: unknown) =>
  e instanceof Error ? e.message : "Không thực hiện được.";
function Picker({
  people,
  branch,
  blocked,
  onSelect,
  onClose,
}: {
  people: Person[];
  branch: Branch;
  blocked: (p: Person) => string | null;
  onSelect: (p: Person) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const items = people
    .filter((p) => norm(p.name + " " + p.code).includes(norm(q)))
    .sort(
      (a, b) =>
        Number(b.branchId === branch.id) - Number(a.branchId === branch.id) ||
        a.name.localeCompare(b.name, "vi"),
    );
  return (
    <div className={s.picker}>
      <input
        autoFocus
        placeholder="Gõ tên / mã..."
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
        aria-label="Tìm nhân viên"
      />
      <div className={s.options}>
        {items.length ? (
          items.slice(0, 30).map((p) => {
            const why = blocked(p);
            return (
              <button
                key={p.id}
                disabled={!!why}
                type="button"
                onClick={() => onSelect(p)}
                title={why || p.code}
              >
                {p.name}
                <small>
                  {why ||
                    (p.branchId === branch.id ? "Chi nhánh chính" : "Hỗ trợ")}
                </small>
              </button>
            );
          })
        ) : (
          <small>Không có kết quả</small>
        )}
      </div>
      <button onClick={onClose}>Đóng</button>
    </div>
  );
}
function WorkSchedule() {
  const { user, activeBranchId } = useAuth();
  if (!user)
    return <p className={s.panel}>Chưa được cấp quyền Lịch làm việc.</p>;
  return (
    <div className={m.screen}>
      <CalendarView key={JSON.stringify([user.id, activeBranchId])} />
    </div>
  );
}
type Tab = "schedule" | "people" | "requests" | "attendance";
function monthWeeks(month: string) {
  const starts: string[] = [];
  for (let d = monday(month + "-01"); d.slice(0, 7) <= month; d = addDays(d, 7))
    starts.push(d);
  return starts;
}
function CalendarView() {
  const [date, setDate] = useState(() => addDays(monday(today()), 7)),
    [monthly, setMonthly] = useState(false),
    [tab, setTab] = useState<Tab>("schedule");
  const [day, setDay] = useState(0);
  const [filter, setFilter] = useState(""),
    [staffFilter, setStaffFilter] = useState(""),
    [version, reloadAll] = useState(0);
  const [settings, setSettings] = useState<Branch[] | null>(null);
  const [guard] = useState(() => ({
    dirty: new Set<string>(),
    busy: new Set<string>(),
  }));
  const month = date.slice(0, 7),
    expanded = monthly && tab === "schedule";
  const starts = expanded ? monthWeeks(month) : [monday(date)];
  const change = (fn: () => void) => {
    if (guard.busy.size) {
      window.alert("Đang lưu lịch. Vui lòng chờ.");
      return;
    }
    if (guard.dirty.size) {
      window.alert(
        "Lưu hoặc hoàn tác các tuần đang sửa trước khi chuyển mục: " +
          [...guard.dirty].map(dateLabel).join(", "),
      );
      return;
    }
    fn();
  };
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "requests")
      setTab("requests");
  }, []);
  const shared = {
    day,
    setDay,
    settings: (bs: Branch[]) => change(() => setSettings(bs)),
    openWeek: (d: string) =>
      change(() => {
        setMonthly(false);
        setDate(d);
      }),
    tab,
    month,
    expanded,
    filter,
    setFilter,
    staffFilter,
    setStaffFilter,
    guard,
    switchTab: (t: Tab) =>
      change(() => {
        setMonthly(false);
        setTab(t);
      }),
    openMonth: () =>
      change(() => {
        setMonthly(true);
        setTab("schedule");
      }),
    navigate: (d: string) => {
      if (guard.busy.size) return;
      if (
        guard.dirty.size &&
        !window.confirm("Bỏ thay đổi chưa lưu và chuyển lịch?")
      )
        return;
      setDate(d);
      reloadAll((v) => v + 1);
    },
    refreshAll: () => change(() => reloadAll((v) => v + 1)),
  };
  return (
    <>
      {settings && (
        <BranchSettings
          branches={settings}
          close={() => setSettings(null)}
          done={() => {
            setSettings(null);
            reloadAll((v) => v + 1);
          }}
        />
      )}
      <div>
        {starts.map((start, i) => (
          <ScheduleContent
            key={version + ":" + tab + ":" + expanded + ":" + start}
            start={start}
            first={i === 0}
            shared={shared}
          />
        ))}
      </div>
    </>
  );
}
type Shared = {
  day: number;
  setDay: (i: number) => void;
  settings: (bs: Branch[]) => void;
  openWeek: (d: string) => void;
  tab: Tab;
  month: string;
  expanded: boolean;
  filter: string;
  setFilter: (s: string) => void;
  staffFilter: string;
  setStaffFilter: (s: string) => void;
  guard: { dirty: Set<string>; busy: Set<string> };
  switchTab: (t: Tab) => void;
  openMonth: () => void;
  navigate: (d: string) => void;
  refreshAll: () => void;
};
function ScheduleContent({
  start,
  first,
  shared,
}: {
  start: string;
  first: boolean;
  shared: Shared;
}) {
  const {
    tab,
    month,
    expanded,
    filter,
    setFilter,
    staffFilter,
    setStaffFilter,
    guard,
    switchTab,
    openMonth,
    navigate,
    refreshAll,
  } = shared;
  const [data, setData] = useState<Data | null>(null),
    [week, setWeek] = useState<Week | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [reload, setReload] = useState(0),
    [showOT, setShowOT] = useState(false),
    [pick, setPick] = useState(""),
    [requestMode, setRequestMode] = useState(false),
    [reason, setReason] = useState(""),
    [requests, setRequests] = useState<RequestRow[]>([]),
    [people, setPeople] = useState<PersonEdit[]>([]),
    [accounts, setAccounts] = useState<
      { id: string; name: string; code: string }[]
    >([]),
    [person, setPerson] = useState<PersonEdit>(blank),
    [personSearch, setPersonSearch] = useState(""),
    [paste, setPaste] = useState(""),
    [actualPerson, setActualPerson] = useState(""),
    [actualHours, setActualHours] = useState("");
  const [editingLocked, setEditingLocked] = useState(false);
  const direct =
    !!data &&
    (data.canAdmin ||
      !!(data.active && data.rights.edit && data.rights.locked));
  const canAsk = !!(data?.rights.request && data.myPersonId);
  const covered = !!data?.locked && !editingLocked && !requestMode;
  const openLock = () => {
    if (!covered || busy) return;
    setError("");
    setNotice("");
    if (direct) setEditingLocked(true);
    else if (canAsk) {
      setRequestMode(true);
      setReason("");
      setNotice("Chọn ca cần đổi, nhập lý do rồi gửi yêu cầu duyệt.");
    }
  };
  const closeLock = () => {
    if (
      busy ||
      !data ||
      (dirty && !window.confirm("Bỏ thay đổi chưa lưu và khóa lại tuần này?"))
    )
      return;
    setWeek(data.week);
    setEditingLocked(false);
    setRequestMode(false);
    setReason("");
    setPick("");
    setNotice("");
    setError("");
  };
  const quick =
    !!data &&
    !data.canAdmin &&
    !data.rights.edit &&
    !data.rights.capacity &&
    data.rights.self &&
    !!data.myPersonId &&
    !data.locked &&
    !requestMode;
  const nextMonday = addDays(monday(today()), 7);
  const firstOpen =
    today() >= addDays(nextMonday, -2) ? addDays(nextMonday, 7) : nextMonday;
  const dirty =
    !!data && !!week && JSON.stringify(data.week) !== JSON.stringify(week);
  useEffect(() => {
    if (dirty || requestMode) guard.dirty.add(start);
    if (busy) guard.busy.add(start);
    return () => {
      guard.dirty.delete(start);
      guard.busy.delete(start);
    };
  }, [guard, start, dirty, busy, requestMode]);
  const showActual = !!(
    data?.rights.attendance_self ||
    data?.rights.attendance_branch ||
    data?.rights.attendance_write
  );
  const approveCount = requests.filter((r) => r.canDecide).length;
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError("");
    setEditingLocked(false);
    setData(null);
    setWeek(null);
    setPick("");
    setRequestMode(false);
    setReason("");
    api<Data>(start)
      .then((d) => {
        if (live) {
          setData(d);
          setWeek(d.week);
          setShowOT(d.week.assignments.some((a) => a.overtime));
        }
      })
      .catch((e) => {
        if (live) setError(err(e));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [start, reload]);
  useEffect(() => {
    if (!first) return;
    let live = true;
    const poll = () =>
      api<RequestRow[]>("requests")
        .then((r) => {
          if (live) setRequests(r);
        })
        .catch(() => {});
    poll();
    const t = setInterval(poll, 30000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [reload, tab, first]);
  useEffect(() => {
    if (tab !== "people" || !data?.rights.people) return;
    let live = true;
    api<{
      people: PersonEdit[];
      accounts: { id: string; name: string; code: string }[];
    }>("people")
      .then((r) => {
        if (live) {
          setPeople(
            r.people.map((p) => ({
              ...p,
              mainBranchId: p.mainBranchId || "",
              accountId: p.accountId || "",
              fingerprintCode: p.fingerprintCode || "",
            })),
          );
          setAccounts(r.accounts);
        }
      })
      .catch((e) => {
        if (live) setError(err(e));
      });
    return () => {
      live = false;
    };
  }, [tab, data?.rights.people, reload]);
  useEffect(() => {
    if (!dirty) return;
    const fn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", fn);
    return () => window.removeEventListener("beforeunload", fn);
  }, [dirty]);
  const refresh = () => {
    if (!busy && (!dirty || window.confirm("Bỏ thay đổi chưa lưu?")))
      setReload((n) => n + 1);
  };
  const staffMap = useMemo(
    () => new Map(data?.staff.map((p) => [p.id, p]) || []),
    [data],
  );
  const branchMap = useMemo(
    () => new Map(data?.branches.map((b) => [b.id, b]) || []),
    [data],
  );
  const actualMap = useMemo(
    () => new Map(data?.attendance.map((a) => [a.personId, a.minutes]) || []),
    [data],
  );
  const visible = (week?.assignments || []).filter(
    (a) =>
      (!filter || a.branchId === filter) &&
      (!staffFilter || a.staffId === staffFilter),
  );
  const totals = useMemo(() => {
    const map = new Map<
      string,
      {
        S: number;
        C: number;
        T: number;
        F: number;
        count: number;
        minutes: number;
      }
    >();
    for (const a of week?.assignments || []) {
      const t = map.get(a.staffId) || {
        S: 0,
        C: 0,
        T: 0,
        F: 0,
        count: 0,
        minutes: 0,
      };
      t[a.shift]++;
      t.count++;
      t.minutes += a.minutes;
      map.set(a.staffId, t);
    }
    for (const id of actualMap.keys())
      if (!map.has(id))
        map.set(id, { S: 0, C: 0, T: 0, F: 0, count: 0, minutes: 0 });
    if (staffFilter && !map.has(staffFilter))
      map.set(staffFilter, { S: 0, C: 0, T: 0, F: 0, count: 0, minutes: 0 });
    return [...map.entries()]
      .filter(([id]) => !staffFilter || staffFilter === id)
      .sort((a, b) =>
        (staffMap.get(a[0])?.name || "").localeCompare(
          staffMap.get(b[0])?.name || "",
          "vi",
        ),
      );
  }, [week, actualMap, staffMap, staffFilter]);
  const manage = (b: string) =>
    !covered &&
    !requestMode &&
    !!data &&
    (data.canAdmin ||
      (data.active === b &&
        data.rights.edit &&
        (!data.locked || data.rights.locked)));
  const canTouch = (b: string, pid: string) =>
    (!busy || quick) &&
    !!data &&
    (requestMode
      ? pid === data.myPersonId
      : manage(b) ||
        (!data.locked && data.rights.self && pid === data.myPersonId));
  const candidates = (b: Branch) =>
    (data?.staff || []).filter(
      (p) =>
        p.isActive &&
        canTouch(b.id, p.id) &&
        (!staffFilter || p.id === staffFilter),
    );
  const coverage = (
    b: Branch,
    k: Shift,
    day: number,
    assignments = week?.assignments || [],
  ) =>
    new Set(
      assignments
        .filter(
          (a) =>
            a.day === day &&
            a.branchId === b.id &&
            overlap(range(b, k), range(b, a.shift)),
        )
        .map((a) => a.staffId),
    ).size;
  const blocked = (b: Branch, k: Shift, day: number, p: Person) => {
    if (!week) return "Chưa tải";
    const conflict = week.assignments.find(
      (a) =>
        a.day === day &&
        a.staffId === p.id &&
        branchMap.has(a.branchId) &&
        overlap(range(b, k), range(branchMap.get(a.branchId)!, a.shift)),
    );
    if (conflict)
      return (
        "Trùng giờ · " +
        (branchMap.get(conflict.branchId)?.name || conflict.branchId) +
        " " +
        labels[conflict.shift]
      );
    const max = cap(week, b).max;
    if (
      shifts.some(
        (x) => overlap(range(b, x), range(b, k)) && coverage(b, x, day) >= max,
      )
    )
      return "Đã đủ " + max + " người";
    return null;
  };
  const add = (b: Branch, k: Shift, day: number, ot: boolean, p: Person) => {
    if (!week || !canTouch(b.id, p.id)) return;
    const why = blocked(b, k, day, p);
    if (why) {
      setError(why);
      return;
    }
    const r = range(b, k);
    const next = {
      ...week,
      assignments: [
        ...week.assignments,
        {
          day,
          branchId: b.id,
          staffId: p.id,
          shift: k,
          overtime: ot,
          minutes: r[1] - r[0],
        },
      ],
    };
    setPick("");
    setError("");
    setWeek(next);
    if (quick) setNotice("");
  };
  const remove = (a: Assignment) => {
    if (!week || !canTouch(a.branchId, a.staffId)) return;
    const next = {
      ...week,
      assignments: week.assignments.filter((x) => key(x) !== key(a)),
    };
    setWeek(next);
    setError("");
    if (quick) setNotice("");
  };
  const loadRequests = () => api<RequestRow[]>("requests").then(setRequests);
  const save = async (publish = false) => {
    if (!week || !data || busy || covered) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (requestMode) {
        if (!reason.trim()) throw new Error("Nhập lý do xin đổi ca.");
        await api(start + "/request", "POST", {
          revision: data.revision,
          week,
          reason,
        });
        setWeek(data.week);
        setRequestMode(false);
        setReason("");
        setNotice("Đã gửi yêu cầu. Lịch chưa thay đổi.");
        await loadRequests();
      } else {
        const mine = (a: Assignment) => a.staffId === data.myPersonId;
        const personal =
          !publish &&
          !data.canAdmin &&
          !data.rights.edit &&
          !data.rights.capacity &&
          data.rights.self &&
          data.myPersonId;
        const d = await api<Data>(
          start,
          "PUT",
          personal
            ? {
                mineOnly: true,
                timing: JSON.stringify(
                  data.branches
                    .filter((b) => b.isActive)
                    .map((b) => [b.id, b.times || null])
                    .sort(),
                ),
                baseKeys: data.week.assignments.filter(mine).map(key).sort(),
                week: {
                  capacities: {},
                  assignments: week.assignments.filter(mine),
                },
              }
            : { revision: data.revision, week, publish },
        );
        setData(d);
        setWeek(d.week);
        setEditingLocked(false);
        setPick("");
        setNotice(publish ? "Đã công bố bản lịch." : "Đã lưu lịch.");
      }
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    if (
      !week ||
      !data?.rights.copy ||
      !manage(data.active) ||
      busy ||
      !window.confirm(
        "Sao chép lịch tuần trước? Các ca trong phạm vi chỉnh sửa sẽ được thay bằng bản sao chưa lưu.",
      )
    )
      return;
    setBusy(true);
    try {
      const d = await api<Data>(addDays(start, -7));
      const active = new Set(
          data.staff.filter((x) => x.isActive).map((x) => x.id),
        ),
        bs = new Set(data.branches.filter((x) => x.isActive).map((x) => x.id));
      if (!d.hasDraft) throw new Error("Tuần trước chưa có lịch.");
      setWeek({
        assignments: [
          ...week.assignments.filter((a) => !manage(a.branchId)),
          ...d.week.assignments
            .filter(
              (a) =>
                manage(a.branchId) &&
                active.has(a.staffId) &&
                bs.has(a.branchId),
            )
            .map((a) => {
              const r = range(branchMap.get(a.branchId)!, a.shift);
              return { ...a, minutes: r[1] - r[0] };
            }),
        ],
        capacities: week.capacities,
      });
      setNotice("Đã sao chép. Kiểm tra trước khi lưu.");
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  };
  const toggleGlobal = async () => {
    if (!data || busy) return;
    const enabled = !data.globalSelf;
    if (
      !confirm(
        enabled
          ? "Mở lịch, tự đăng ký và xin đổi ca cho toàn bộ tài khoản Operations đang hoạt động?"
          : "Tắt quyền tự động? Quyền riêng, hồ sơ và lịch đã lưu vẫn giữ nguyên.",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const r = await api<{ created: number; skipped?: number }>(
        "global-access",
        "PUT",
        { enabled },
      );
      setNotice(
        enabled
          ? "Đã mở toàn hệ thống. Tạo " +
              r.created +
              " hồ sơ." +
              (r.skipped
                ? " Cần kiểm tra " +
                  r.skipped +
                  " tài khoản thiếu hoặc trùng mã."
                : "")
          : "Đã tắt quyền tự động.",
      );
      setReload((n) => n + 1);
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  };
  const savePerson = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api(
        person.id ? "people/" + encodeURIComponent(person.id) : "people",
        person.id ? "PUT" : "POST",
        person,
      );
      setPerson(blank());
      setReload((n) => n + 1);
      setNotice("Đã lưu nhân viên.");
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  };
  const decide = async (r: RequestRow, action: string) => {
    if (
      busy ||
      !window.confirm(
        action === "APPROVE"
          ? "Duyệt và áp dụng thay đổi vào lịch?"
          : action === "REJECT"
            ? "Từ chối yêu cầu?"
            : "Hủy yêu cầu?",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      await api("requests/" + encodeURIComponent(r.id) + "/decision", "POST", {
        action,
      });
      await loadRequests();
      setReload((n) => n + 1);
      setNotice("Đã xử lý yêu cầu.");
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  };
  const saveAttendance = async (
    rows: {
      personId?: string;
      fingerprintCode?: string;
      minutes: number | null;
    }[],
  ) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ count: number }>(
        start + "/attendance",
        "PUT",
        { rows },
      );
      setPaste("");
      setActualHours("");
      setReload((n) => n + 1);
      setNotice("Đã nhập " + result.count + " dòng giờ vân tay.");
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  };
  const parseHours = (x: string) => {
    const t = x.trim().replace(",", ".");
    if (!/^\d+(\.\d{1,3})?$/.test(t) || Number(t) > 168)
      throw new Error("Giờ phải từ 0 đến 168 (ví dụ 35,5).");
    return Math.round(Number(t) * 60);
  };
  const importPaste = () => {
    try {
      const rows = paste
        .trim()
        .split(/\r?\n/)
        .filter((x) => x.trim())
        .map((x, i) => {
          const cols = x.split("\t");
          if (cols.length !== 2 || !cols[0].trim())
            throw new Error(
              "Dòng " +
                (i + 1) +
                ": cần 2 cột mã vân tay và giờ, cách nhau bằng Tab.",
            );
          return {
            fingerprintCode: cols[0].trim(),
            minutes: parseHours(cols[1]),
          };
        });
      if (!rows.length) throw new Error("Chưa có dữ liệu.");
      if (
        !window.confirm(
          "Nhập " + rows.length + " dòng vào đúng tuần " + start + "?",
        )
      )
        return;
      void saveAttendance(rows);
    } catch (e) {
      setError(err(e));
    }
  };
  const csv = () => {
    const quote = (v: unknown) => {
      let x = String(v ?? "");
      if (/^[=+@\-\t\r]/.test(x)) x = "'" + x;
      return '"' + x.replace(/"/g, '""') + '"';
    };
    const rows = [
      ["Ngày", "Chi nhánh", "Ca", "Mã NV", "Tên NV", "Tăng ca", "Phút dự kiến"],
      ...visible.map((a) => [
        addDays(start, a.day),
        branchMap.get(a.branchId)?.name || a.branchId,
        labels[a.shift],
        staffMap.get(a.staffId)?.code || "",
        staffMap.get(a.staffId)?.name || a.staffId,
        a.overtime ? "Có" : "Không",
        a.minutes,
      ]),
    ];
    const blob = new Blob(
      ["\ufeff" + rows.map((r) => r.map(quote).join(",")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob),
      link = document.createElement("a");
    link.href = url;
    link.download = "lich-" + start + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const row = (b: Branch, k: Shift, ot: boolean) => (
    <div className={m.shift} key={b.id + k + String(ot)}>
      <b>
        {labels[k]}
        {ot ? " · TC" : ""}
        <small>
          {time(range(b, k)[0])}–{time(range(b, k)[1])}
        </small>
      </b>
      {[shared.day].map((day) => {
        const assigned = visible.filter(
            (a) =>
              a.branchId === b.id &&
              a.shift === k &&
              a.day === day &&
              a.overtime === ot,
          ),
          id = b.id + ":" + k + ":" + day + ":" + ot,
          n = coverage(b, k, day),
          limit = cap(week!, b),
          options = candidates(b),
          showCount = !ot && k !== "F";
        return (
          <div
            key={day}
            style={
              expanded && !addDays(start, day).startsWith(month)
                ? { background: "#f2f3f5" }
                : undefined
            }
            className={addDays(start, day) === today() ? s.today : ""}
          >
            <div className={s.cell}>
              {showCount && (
                <span
                  className={
                    n > limit.max ? s.over : n < limit.min ? s.under : s.count
                  }
                >
                  {n}/{limit.max}
                  {n < limit.min
                    ? " · thiếu " + (limit.min - n)
                    : n > limit.max
                      ? " · vượt"
                      : ""}
                </span>
              )}
              {assigned.map((a) => (
                <div
                  key={a.staffId}
                  className={s.chip}
                  style={{
                    ...tone(a.staffId),
                    minHeight:
                      quick && a.staffId === data?.myPersonId ? 34 : undefined,
                  }}
                  title={
                    hours(a.minutes) +
                    " giờ" +
                    (staffMap.get(a.staffId)?.branchId !== b.id
                      ? " · hỗ trợ"
                      : "")
                  }
                >
                  <span>
                    {staffMap.get(a.staffId)?.name || a.staffId}
                    {staffMap.get(a.staffId)?.branchId !== b.id ? " ↗" : ""}
                  </span>
                  {canTouch(b.id, a.staffId) && (
                    <button
                      disabled={busy}
                      onClick={() => remove(a)}
                      aria-label="Xóa ca"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
              {options.length > 0 &&
                b.isActive &&
                (manage(b.id) ||
                  !assigned.some((a) => a.staffId === data?.myPersonId)) && (
                  <>
                    {!manage(b.id) &&
                    options.length === 1 &&
                    options[0].id === data?.myPersonId ? (
                      <button
                        type="button"
                        className={s.add}
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: "#08644e",
                          background: "#e9f8ef",
                          padding: 6,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          height: 34,
                          maxWidth: "100%",
                        }}
                        title={blocked(b, k, day, options[0]) || undefined}
                        disabled={busy || !!blocked(b, k, day, options[0])}
                        onClick={() => add(b, k, day, ot, options[0])}
                      >
                        {blocked(b, k, day, options[0]) || "+ Đăng ký"}
                      </button>
                    ) : pick === id ? (
                      <Picker
                        people={options}
                        branch={b}
                        blocked={(p) => blocked(b, k, day, p)}
                        onSelect={(p) => add(b, k, day, ot, p)}
                        onClose={() => setPick("")}
                      />
                    ) : (
                      <button
                        type="button"
                        className={s.add}
                        onClick={() => setPick(id)}
                      >
                        + Chọn nhân viên
                      </button>
                    )}
                  </>
                )}
              {!assigned.length && !options.length && (
                <span className={s.empty}>—</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
  return (
    <section
      className={s.page}
      style={expanded ? { minHeight: 0, paddingBottom: 6 } : undefined}
      id={"week-" + start}
    >
      {first && (
        <>
          {data?.globalSelf && data.rights.self && !data.myPersonId && (
            <p>
              Hồ sơ chưa liên kết hoặc đã tắt. Nhờ Admin kiểm tra mã nhân viên.
            </p>
          )}
          <nav className={s.tabs}>
            <button className={expanded ? s.active : ""} onClick={openMonth}>
              Lịch tháng
            </button>
            {data?.canAdmin && (
              <button
                onClick={() =>
                  shared.settings(data.branches.filter((b) => b.isActive))
                }
              >
                Cài đặt chi nhánh
              </button>
            )}
            <button
              className={tab === "schedule" && !expanded ? s.active : ""}
              onClick={() => switchTab("schedule")}
            >
              Lịch tuần
            </button>
            {data?.rights.people && (
              <button
                className={tab === "people" ? s.active : ""}
                onClick={() => switchTab("people")}
              >
                Nhân viên
              </button>
            )}
            {data?.rights.attendance_write && (
              <button
                className={tab === "attendance" ? s.active : ""}
                onClick={() => switchTab("attendance")}
              >
                Giờ vân tay
              </button>
            )}
            {(data?.rights.request || !!data?.managedBranches.length) && (
              <button
                className={tab === "requests" ? s.active : ""}
                onClick={() => switchTab("requests")}
              >
                {data?.canAdmin || data?.managedBranches.length
                  ? "Yêu cầu duyệt"
                  : "Yêu cầu của tôi"}
                {approveCount > 0 && <b className={s.badge}>{approveCount}</b>}
              </button>
            )}
          </nav>
          {expanded ? (
            <div className={s.toolbar}>
              <button
                aria-label="Tháng trước"
                onClick={() =>
                  navigate(addDays(month + "-01", -1).slice(0, 7) + "-01")
                }
              >
                ‹
              </button>
              <input
                aria-label="Chọn tháng"
                type="month"
                min="2000-01"
                max="2100-12"
                value={month}
                onChange={(e) => {
                  const m = e.target.value;
                  if (m >= "2000-01" && m <= "2100-12" && m.length === 7)
                    navigate(m + "-01");
                }}
              />
              <button
                aria-label="Tháng sau"
                onClick={() =>
                  navigate(addDays(month + "-01", 32).slice(0, 7) + "-01")
                }
              >
                ›
              </button>
              <button onClick={() => navigate(today())}>Tháng này</button>
              <button onClick={refreshAll}>Tải lại tháng</button>
              {tab === "schedule" && (
                <>
                  <select
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  >
                    <option value="">Tất cả chi nhánh</option>
                    {data?.branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                  {(data?.canAdmin || data?.rights.edit) && (
                    <select
                      value={staffFilter}
                      onChange={(e) => setStaffFilter(e.target.value)}
                    >
                      <option value="">Tất cả nhân viên</option>
                      {data?.staff.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} · {p.code}
                        </option>
                      ))}
                    </select>
                  )}
                </>
              )}
            </div>
          ) : (
            <>
              <div className={s.toolbar}>
                <button
                  disabled={busy}
                  onClick={() => navigate(addDays(start, -7))}
                >
                  ‹
                </button>
                <input
                  type="date"
                  value={addDays(start, shared.day)}
                  disabled={busy}
                  onChange={(e) => {
                    if (e.target.value) {
                      shared.setDay(
                        (new Date(e.target.value + "T00:00:00Z").getUTCDay() +
                          6) %
                          7,
                      );
                      navigate(e.target.value);
                    }
                  }}
                />
                <button
                  disabled={busy}
                  onClick={() => navigate(addDays(start, 7))}
                >
                  ›
                </button>
                <button
                  type="button"
                  className={start === monday(today()) ? s.primary : undefined}
                  disabled={busy}
                  onClick={() => navigate(monday(today()))}
                >
                  Tuần này
                </button>
                <button
                  type="button"
                  className={start === nextMonday ? s.primary : undefined}
                  disabled={busy}
                  onClick={() => navigate(addDays(monday(today()), 7))}
                >
                  Tuần kế tiếp
                </button>
                <button disabled={busy} onClick={refresh}>
                  Tải lại
                </button>
                {tab === "schedule" && (
                  <>
                    <select
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    >
                      <option value="">Tất cả chi nhánh</option>
                      {data?.branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    {(data?.canAdmin || data?.rights.edit) && (
                      <select
                        value={staffFilter}
                        onChange={(e) => setStaffFilter(e.target.value)}
                      >
                        <option value="">Tất cả nhân viên</option>
                        {data?.staff.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} · {p.code}
                          </option>
                        ))}
                      </select>
                    )}
                    <label className={s.check}>
                      <input
                        type="checkbox"
                        checked={showOT}
                        onChange={(e) => setShowOT(e.target.checked)}
                      />{" "}
                      Tăng ca
                    </label>
                  </>
                )}
                <span className={data?.locked ? s.locked : s.status}>
                  {dirty ? "Chưa lưu · " : ""}
                  {data?.locked
                    ? "Đã khóa từ " + dateLabel(data.lockDate)
                    : "Mở đến thứ Bảy " +
                      (data ? dateLabel(data.lockDate) : "")}
                </span>
              </div>
            </>
          )}
          {expanded && (
            <div className={s.toolbar} style={{ marginTop: 8 }}>
              <b>Tuần bắt đầu</b>
              {monthWeeks(month).map((d) => (
                <button
                  key={d}
                  className={d === monday(today()) ? s.primary : undefined}
                  onClick={() =>
                    document
                      .getElementById("week-title-" + d)
                      ?.scrollIntoView({ block: "start" })
                  }
                >
                  {dateLabel(d)}
                </button>
              ))}
              <span className={s.hint}>
                {quick
                  ? "Chọn nhiều ca rồi lưu từng tuần."
                  : "Mỗi tuần có trạng thái riêng."}{" "}
                Ngày ngoài tháng được tô xám.
              </span>
            </div>
          )}
        </>
      )}
      <header
        className={s.header}
        id={"week-title-" + start}
        style={{ margin: "14px 0 8px", scrollMarginTop: 85 }}
      >
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 700 }}>
            Tuần {dateLabel(start)} – {dateLabel(addDays(start, 6))}/
            {addDays(start, 6).slice(0, 4)}{" "}
            {start === monday(today()) ? " · Tuần này" : ""}
          </h2>
          {expanded && data && (
            <span className={data.locked ? s.locked : s.status}>
              {dirty ? "Chưa lưu · " : ""}
              {data.locked ? "Đã khóa từ " : "Mở đến thứ Bảy "}
              {dateLabel(data.lockDate)}
            </span>
          )}
        </div>
        <div className={s.actions}>
          {expanded && (
            <>
              <label className={s.check}>
                <input
                  type="checkbox"
                  checked={showOT}
                  onChange={(e) => setShowOT(e.target.checked)}
                />{" "}
                Tăng ca
              </label>
              <button disabled={busy} onClick={refresh}>
                Tải lại tuần
              </button>
            </>
          )}
          {tab === "schedule" && data && (
            <>
              {data.rights.copy && manage(data.active) && (
                <button disabled={busy || requestMode} onClick={copy}>
                  Sao chép tuần trước
                </button>
              )}
              {editingLocked && (
                <button disabled={busy} onClick={closeLock}>
                  Khóa lại
                </button>
              )}
              {requestMode && (
                <button disabled={busy} onClick={closeLock}>
                  Hủy đề xuất
                </button>
              )}
              {!covered &&
                (requestMode ||
                  data.canAdmin ||
                  data.rights.capacity ||
                  manage(data.active) ||
                  (!quick &&
                    !data.locked &&
                    data.rights.self &&
                    data.myPersonId)) && (
                  <button
                    className={s.primary}
                    disabled={busy || !dirty}
                    onClick={() => save()}
                  >
                    {requestMode ? "Gửi yêu cầu" : "Lưu lịch"}
                  </button>
                )}
              {!covered && data.rights.publish && !requestMode && (
                <button
                  disabled={busy || !week}
                  onClick={() => {
                    if (window.confirm("Công bố bản lịch tuần này?"))
                      void save(true);
                  }}
                >
                  Công bố
                </button>
              )}
              {data.rights.export && (
                <button disabled={!week || busy} onClick={csv}>
                  Xuất CSV
                </button>
              )}
            </>
          )}
        </div>
      </header>
      {tab === "schedule" &&
        data &&
        !data.canAdmin &&
        !requestMode &&
        data.rights.self &&
        data.myPersonId && (
          <div
            className={s.toolbar}
            style={
              quick ? { position: "sticky", top: 8, zIndex: 12 } : undefined
            }
          >
            {editingLocked ? (
              <span>Đang sửa riêng tuần đã khóa.</span>
            ) : data.locked ? (
              <>
                <span>
                  Tuần đã khóa.
                  {data.rights.request
                    ? " Bấm ổ khóa giữa bảng để sửa theo quyền của bạn."
                    : ""}
                </span>
                <button
                  className={s.primary}
                  onClick={() => shared.openWeek(firstOpen)}
                >
                  Đến tuần mở đăng ký · {dateLabel(firstOpen)}
                </button>
              </>
            ) : quick ? (
              <>
                <strong role="status" style={{ color: "#08644e" }}>
                  {busy
                    ? "Đang lưu…"
                    : dirty
                      ? "Chưa lưu · " +
                        week?.assignments.filter(
                          (a) => a.staffId === data.myPersonId,
                        ).length +
                        " ca của bạn trong tuần"
                      : notice || "Chọn các ca rồi bấm Lưu lịch một lần."}
                </strong>
                <button
                  style={{ marginLeft: "auto" }}
                  disabled={busy || !dirty}
                  onClick={() => {
                    setWeek(data.week);
                    setError("");
                    setNotice("");
                  }}
                >
                  Hoàn tác
                </button>
                <button
                  className={s.primary}
                  disabled={busy || !dirty}
                  onClick={() => save()}
                >
                  Lưu lịch
                </button>
              </>
            ) : null}
          </div>
        )}
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {notice && !quick && (
        <p role="status" className={s.notice}>
          {notice}
        </p>
      )}
      {loading ? (
        <p className={s.panel}>Đang tải…</p>
      ) : !data || !week ? (
        <p className={s.panel}>Không có dữ liệu. Bấm Tải lại.</p>
      ) : tab === "schedule" ? (
        <>
          {!data.myPersonId &&
            !data.canAdmin &&
            !data.managedBranches.length && (
              <p className={s.hint}>
                Tài khoản chưa được liên kết tên trong danh bạ. Liên hệ Admin để
                đăng ký ca.
              </p>
            )}
          {requestMode && (
            <label className={s.reason}>
              Lý do xin sửa lịch{" "}
              <input
                value={reason}
                maxLength={500}
                placeholder="Nhập lý do..."
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
          )}
          {editingLocked && (
            <p className={s.notice}>
              Đang sửa tuần đã khóa. Lịch vẫn khóa với nhân viên và tự trở về
              chế độ xem sau khi lưu.
            </p>
          )}
          <div style={{ position: "relative", isolation: "isolate" }}>
            <div className={m.days}>
              {days.map((label, i) => (
                <button
                  type="button"
                  key={label}
                  aria-pressed={shared.day === i}
                  onClick={() => {
                    setPick("");
                    shared.setDay(i);
                  }}
                >
                  {label}
                  <small>{dateLabel(addDays(start, i))}</small>
                </button>
              ))}
            </div>
            <div className={m.metrics}>
              <div>
                <span>Nhân viên có ca</span>
                <strong>{new Set(visible.map((a) => a.staffId)).size}</strong>
              </div>
              <div>
                <span>Lượt phân ca</span>
                <strong>{visible.length}</strong>
              </div>
              <div>
                <span>Giờ dự kiến</span>
                <strong>
                  {hours(visible.reduce((n, a) => n + a.minutes, 0))} h
                </strong>
              </div>
              <div>
                <span>Giờ tăng ca</span>
                <strong>
                  {hours(
                    visible
                      .filter((a) => a.overtime)
                      .reduce((n, a) => n + a.minutes, 0),
                  )}{" "}
                  h
                </strong>
              </div>
            </div>
            <div>
              <section>
                {data.branches
                  .filter((b) => !filter || filter === b.id)
                  .map((b) => (
                    <article key={b.id} className={m.store}>
                      <header>
                        <b>{b.name}</b>
                        <small>{capacityLabel(cap(week, b))} người/ca</small>
                        {!covered &&
                          (data.canAdmin ||
                            (data.active === b.id && data.rights.capacity)) &&
                          !requestMode && (
                            <select
                              disabled={busy}
                              aria-label={"Số người/ca tuần này · " + b.name}
                              style={{
                                maxWidth: "100%",
                                fontSize: 11,
                                padding: 3,
                              }}
                              value={
                                week.capacities[b.id]
                                  ? cap(week, b).min + ":" + cap(week, b).max
                                  : ""
                              }
                              onChange={(e) => {
                                const capacities = { ...week.capacities };
                                if (!e.target.value) delete capacities[b.id];
                                else {
                                  const [min, max] = e.target.value
                                    .split(":")
                                    .map(Number);
                                  capacities[b.id] = { min, max };
                                }
                                setWeek({ ...week, capacities });
                              }}
                            >
                              <option value="">
                                Mặc định ·{" "}
                                {capacityLabel(
                                  b.defaultCapacity || { min: 2, max: 3 },
                                )}
                              </option>
                              <option value="1:1">Thường · 1</option>
                              <option value="2:2">Thường · 2</option>
                              <option value="2:3">Thường · 2–3</option>
                              <option value="3:3">Tết · 3</option>
                              <option value="3:4">Tết · 3–4</option>
                              <option value="3:5">Tết · 3–5</option>
                              <option value="4:4">Tết · 4</option>
                              <option value="4:5">Tết · 4–5</option>
                              <option value="5:5">Tết · 5</option>
                            </select>
                          )}
                      </header>
                      {(isQO(b) ? [...shifts, "F" as Shift] : shifts).map((k) =>
                        row(b, k, false),
                      )}
                      {showOT &&
                        (isQO(b) ? [...shifts, "F" as Shift] : shifts).map(
                          (k) => row(b, k, true),
                        )}
                    </article>
                  ))}
              </section>
              <aside className={s.panel}>
                <h2>Tổng giờ tuần · mọi chi nhánh</h2>
                <div className={s.scroll}>
                  <table className={s.summary}>
                    <thead>
                      <tr>
                        <th>Nhân viên</th>
                        <th>Ca</th>
                        <th>Giờ lịch</th>
                        {showActual && (
                          <>
                            <th>Vân tay</th>
                            <th>Lệch</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {totals.map(([id, t]) => {
                        const a = actualMap.get(id);
                        return (
                          <tr key={id}>
                            <td>
                              <span className={s.dot} style={tone(id)} />
                              {staffMap.get(id)?.name || id}
                              <small>
                                {t.S}S · {t.C}C · {t.T}T · {t.F}F
                              </small>
                            </td>
                            <td>{t.count}</td>
                            <td>
                              <b title={duration(t.minutes)}>
                                {hours(t.minutes)}
                              </b>
                            </td>
                            {showActual && (
                              <>
                                <td>{a === undefined ? "—" : hours(a)}</td>
                                <td
                                  className={
                                    a !== undefined &&
                                    Math.abs(a - t.minutes) > 30
                                      ? s.over
                                      : ""
                                  }
                                >
                                  {a === undefined
                                    ? "—"
                                    : (a - t.minutes > 0 ? "+" : "") +
                                      hours(a - t.minutes)}
                                </td>
                              </>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className={s.hint}>
                  Full tính 1 ca theo giờ Quốc Oai, chiếm khung sáng và chiều.
                  Lệch = vân tay − lịch, quá 30 phút tô màu. ↗ Hỗ trợ.
                </p>
              </aside>
            </div>
            {covered && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  zIndex: 5,
                  borderRadius: 10,
                  background: "rgba(100,112,127,.18)",
                  pointerEvents: "none",
                  display: "grid",
                  placeItems: "center",
                }}
              >
                <button
                  type="button"
                  disabled={busy || (!direct && !canAsk)}
                  aria-label={
                    direct
                      ? "Sửa tuần đã khóa"
                      : canAsk
                        ? "Xin sửa lịch"
                        : "Tuần đã khóa"
                  }
                  title={
                    direct
                      ? "Chỉ mở chế độ sửa cho bạn"
                      : canAsk
                        ? "Đề xuất thay đổi để quản lý duyệt"
                        : "Bạn chỉ có quyền xem"
                  }
                  onClick={openLock}
                  style={{
                    pointerEvents: "auto",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 7,
                    background: "#293743",
                    color: "white",
                    border: 0,
                    borderRadius: 22,
                    padding: "9px 14px",
                    boxShadow: "0 3px 12px #18223030",
                    fontWeight: 600,
                  }}
                >
                  <svg
                    aria-hidden="true"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  >
                    <rect x="4" y="10" width="16" height="12" rx="3" />
                    <path d="M7 10V7a5 5 0 0 1 10 0v3M12 15v2" />
                  </svg>
                  {direct
                    ? "Đã khóa · Sửa tuần"
                    : canAsk
                      ? "Xin sửa lịch"
                      : "Đã khóa"}
                </button>
              </div>
            )}
          </div>
        </>
      ) : tab === "people" && data.rights.people ? (
        <div className={s.layout}>
          <section className={s.panel}>
            {" "}
            {data.canAdmin && (
              <div
                style={{
                  padding: 14,
                  background: "#edf7f2",
                  borderRadius: 10,
                  marginBottom: 16,
                }}
              >
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    disabled={busy || typeof data.globalSelf !== "boolean"}
                    checked={!!data.globalSelf}
                    onChange={toggleGlobal}
                  />{" "}
                  Áp dụng toàn hệ thống
                </label>
                <p style={{ fontSize: 13, marginTop: 6 }}>
                  Tự liên kết tài khoản Operations đang hoạt động. Nhân viên
                  được đăng ký ca của mình tại mọi chi nhánh và xin đổi khi lịch
                  khóa. Quyền từ chối riêng vẫn có hiệu lực.
                </p>
              </div>
            )}
            <h2>Danh bạ xếp ca</h2>
            <input
              className={s.search}
              placeholder="Tìm tên hoặc mã"
              value={personSearch}
              onChange={(e) => setPersonSearch(e.target.value)}
            />
            <div className={s.scroll}>
              <table className={s.directory}>
                <thead>
                  <tr>
                    <th>Mã</th>
                    <th>Tên</th>
                    <th>Chi nhánh chính</th>
                    <th>Mã vân tay</th>
                    <th>Trạng thái</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {people
                    .filter((p) =>
                      norm(p.name + " " + p.code).includes(norm(personSearch)),
                    )
                    .map((p) => (
                      <tr key={p.id}>
                        <td>{p.code}</td>
                        <td>{p.name}</td>
                        <td>
                          {branchMap.get(p.mainBranchId)?.name ||
                            p.mainBranchId ||
                            "—"}
                        </td>
                        <td>{p.fingerprintCode || "—"}</td>
                        <td>{p.isActive ? "Hoạt động" : "Đã nghỉ"}</td>
                        <td>
                          <button onClick={() => setPerson(p)}>Sửa</button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className={s.panel}>
            <h2>{person.id ? "Sửa nhân viên" : "Tạo nhân viên"}</h2>
            <div className={s.form}>
              <label>
                Tên hiển thị
                <input
                  value={person.name}
                  onChange={(e) =>
                    setPerson({ ...person, name: e.target.value })
                  }
                />
              </label>
              <label>
                Mã nhân viên
                <input
                  value={person.code}
                  onChange={(e) =>
                    setPerson({ ...person, code: e.target.value })
                  }
                />
              </label>
              <label>
                Chi nhánh chính
                <select
                  value={person.mainBranchId}
                  onChange={(e) =>
                    setPerson({ ...person, mainBranchId: e.target.value })
                  }
                >
                  <option value="">Chọn chi nhánh</option>
                  {data.branches
                    .filter((b) => b.isActive)
                    .map((b) => (
                      <option value={b.id} key={b.id}>
                        {b.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Tài khoản Operations
                <select
                  value={person.accountId}
                  onChange={(e) =>
                    setPerson({ ...person, accountId: e.target.value })
                  }
                >
                  <option value="">Chưa liên kết</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} · {a.code}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Mã vân tay
                <input
                  value={person.fingerprintCode}
                  onChange={(e) =>
                    setPerson({ ...person, fingerprintCode: e.target.value })
                  }
                />
              </label>
              <label className={s.check}>
                <input
                  type="checkbox"
                  checked={person.isActive}
                  onChange={(e) =>
                    setPerson({ ...person, isActive: e.target.checked })
                  }
                />{" "}
                Đang hoạt động
              </label>
              <button
                className={s.primary}
                disabled={
                  busy ||
                  !person.name.trim() ||
                  !person.code.trim() ||
                  !person.mainBranchId
                }
                onClick={savePerson}
              >
                Lưu nhân viên
              </button>
              <button onClick={() => setPerson(blank())}>Tạo mới</button>
            </div>
          </section>
        </div>
      ) : tab === "attendance" && data.rights.attendance_write ? (
        <div className={s.layout}>
          <section className={s.panel}>
            <h2>Nhập giờ vân tay theo đúng tuần</h2>
            <p>
              Copy 2 cột từ báo cáo vân tay tuần {start}: mã vân tay, tổng giờ
              thực tế. Không có dòng tiêu đề.
            </p>
            <textarea
              className={s.paste}
              placeholder={"001\t35,5\n002\t28"}
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
            />
            <button
              className={s.primary}
              onClick={importPaste}
              disabled={busy || !paste.trim()}
            >
              Nhập giờ vân tay
            </button>
          </section>
          <section className={s.panel}>
            <h2>Chỉnh từng người</h2>
            <div className={s.form}>
              <select
                value={actualPerson}
                onChange={(e) => {
                  setActualPerson(e.target.value);
                  const a = actualMap.get(e.target.value);
                  setActualHours(
                    a === undefined
                      ? ""
                      : String(Math.round((a / 60) * 1000) / 1000),
                  );
                }}
              >
                <option value="">Chọn nhân viên</option>
                {data.staff.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.code}
                  </option>
                ))}
              </select>
              <input
                value={actualHours}
                onChange={(e) => setActualHours(e.target.value)}
                placeholder="Tổng giờ, vd 35,5"
              />
              <button
                className={s.primary}
                disabled={busy || !actualPerson || !actualHours.trim()}
                onClick={() => {
                  try {
                    void saveAttendance([
                      {
                        personId: actualPerson,
                        minutes: parseHours(actualHours),
                      },
                    ]);
                  } catch (e) {
                    setError(err(e));
                  }
                }}
              >
                Lưu giờ
              </button>
              <button
                disabled={busy || !actualPerson || !actualMap.has(actualPerson)}
                onClick={() => {
                  if (window.confirm("Xóa số giờ vân tay tuần này?"))
                    void saveAttendance([
                      { personId: actualPerson, minutes: null },
                    ]);
                }}
              >
                Xóa dữ liệu
              </button>
            </div>
          </section>
        </div>
      ) : tab === "requests" ? (
        <section className={s.panel}>
          <h2>Yêu cầu đổi ca</h2>
          {!requests.length && <p className={s.hint}>Chưa có yêu cầu.</p>}
          {requests.map((r) => (
            <article className={s.req} key={r.id}>
              <div>
                <b>{r.personName}</b> · Tuần {r.weekStart}{" "}
                <span className={s.status}>
                  {(
                    {
                      PENDING: "Chờ duyệt",
                      APPROVED: "Đã duyệt",
                      REJECTED: "Từ chối",
                      CANCELLED: "Đã hủy",
                    } as Record<string, string>
                  )[r.status] || r.status}
                </span>
                <p>{r.reason}</p>
                {(["removed", "added"] as const).map((k) =>
                  r.proposal[k].map((a) => (
                    <div
                      key={k + key(a)}
                      className={k === "removed" ? s.over : s.count}
                    >
                      {k === "removed" ? "−" : "+"}{" "}
                      {dateLabel(addDays(r.weekStart, a.day))} ·{" "}
                      {branchMap.get(a.branchId)?.name || a.branchId} ·{" "}
                      {labels[a.shift]}
                      {a.overtime ? " (TC)" : ""}
                    </div>
                  )),
                )}
              </div>
              <div className={s.actions}>
                {r.canDecide && (
                  <>
                    <button
                      className={s.primary}
                      disabled={busy}
                      onClick={() => decide(r, "APPROVE")}
                    >
                      Duyệt
                    </button>
                    <button disabled={busy} onClick={() => decide(r, "REJECT")}>
                      Từ chối
                    </button>
                  </>
                )}
                {r.canCancel && (
                  <button disabled={busy} onClick={() => decide(r, "CANCEL")}>
                    Hủy yêu cầu
                  </button>
                )}
              </div>
            </article>
          ))}
        </section>
      ) : null}
    </section>
  );
}
