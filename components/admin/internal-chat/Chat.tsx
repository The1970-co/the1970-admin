"use client";
import { ShiftLedger } from "./ShiftLedger";
import { ShiftForm, ShiftSummary, type Report } from "./ShiftReport";
import {
  useSyncExternalStore,
  useLayoutEffect,
  useCallback,
  useEffect,
  useState,
  useRef,
} from "react";
import { createPortal } from "react-dom";
import {
  BellOff,
  MessageCircleMore,
  Store,
  Users,
  Wallet,
  Package,
  ShoppingBag,
  Megaphone,
  Building2,
  Star,
  SquarePen,
  ChevronDown,
  Info,
  Ellipsis,
  Smile,
  Mic,
  Send,
  ThumbsUp,
  Image as ImageIcon,
  ClipboardList,
  FileText,
  ArrowDown,
  Paperclip,
  ArrowLeft,
  Pin,
  Reply,
  X,
  Plus,
  Maximize2,
  Minimize2,
  Minus,
  Search,
  CheckCheck,
} from "lucide-react";
import { apiFetch, apiJson } from "@/lib/api";
import { useAuth } from "@/components/admin/auth/AuthProvider";
import Link from "next/link";
type Person = { id: string; name: string };
type Room = {
  reportOnly?: boolean;
  branch?: string;
  preview?: string;
  sender?: string;
  lastAuthor?: string;
  at?: string;
  lastId?: number;
  cursor?: number;
  id: string;
  title: string;
  kind: string;
  send: boolean;
  members: string[];
  unread: number;
  revision: number;
};
type State = {
  me: string;
  people: Person[];
  rooms: Room[];
  admin: boolean;
  assign: boolean;
};
type Message = {
  clientNonce?: string;
  meta?: {
    reactions?: Record<string, string>;
    ack?: string[];
    edited?: boolean;
    removed?: boolean;
  };
  id: number;
  author: string;
  name: string;
  body: string;
  created: string;
  reply?: number | null;
  quote?: { name: string; body: string };
  seen: number;
  pinned: boolean;
  filename?: string;
  card?: {
    shiftReport?: Report;
    title: string;
    detail?: string;
    transfer?: string;
    lines?: {
      label: string;
      receipt: string;
      payment: string;
      closing: string;
      diff: string | null;
    }[];
  };
  assignee?: string;
  due?: string;
  done: boolean;
};
const root = "/internal-chat";
const field =
  "min-w-0 rounded-lg border border-neutral-200 bg-white px-2 py-1.5 text-sm";
const btn =
  "inline-flex items-center justify-center gap-1 rounded-lg p-2 hover:bg-neutral-100 disabled:opacity-40";
const primary =
  "inline-flex items-center justify-center rounded-lg bg-neutral-900 px-3 py-2 text-white disabled:opacity-40";
const money = (v: string | null) =>
  v === null ? "Chưa kiểm" : Number(v).toLocaleString("vi-VN") + " đ";
const stamp = (d: string) =>
  new Date(d).toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  });
const drafts = new Map<string, string>(),
  selected = new Map<string, string>();
const types: Record<string, string> = {
  notice: "Hệ thống",
  all: "Hệ thống",
  branch: "Chi nhánh",
  finance: "Sổ quỹ",
  stock: "Chuyển kho",
  orders: "Đơn hàng",
  dept: "Phòng ban",
  group: "Nhóm",
  dm: "Cá nhân",
};
const post = (path: string, data: unknown) =>
  apiJson(root + path, {
    method: "POST",
    body: data instanceof FormData ? data : JSON.stringify(data),
    timeoutMs: 60000,
  });
// In-memory per-account/room queues survive switching rooms or closing the popup.
type Outgoing = {
  key: string;
  path: string;
  nonce: string;
  text: string;
  filename?: string;
  quote?: string;
  payload?: FormData;
  savedId?: number;
  error?: string;
};
let outgoing: Outgoing[] = [];
const observers = new Set<() => void>();
const sending = new Set<string>();
const snapshot = () => outgoing;
function subscribe(fn: () => void) {
  observers.add(fn);
  return () => {
    observers.delete(fn);
  };
}
function publish(next: Outgoing[]) {
  outgoing = next;
  observers.forEach((fn) => fn());
}
function removeLocal(nonce: string) {
  publish(outgoing.filter((x) => x.nonce !== nonce));
}
function patchLocal(nonce: string, change: Partial<Outgoing>) {
  publish(outgoing.map((x) => (x.nonce === nonce ? { ...x, ...change } : x)));
}
async function flush(key: string) {
  if (sending.has(key)) return;
  sending.add(key);
  try {
    for (;;) {
      const pending = outgoing.filter(
        (x) => x.key === key && !x.error && x.payload,
      );
      const first = pending[0];
      if (!first?.payload) break;
      const batch: Outgoing[] = [];
      // No timer. Only combine text already queued behind a request.
      for (const x of pending) {
        const f = x.payload!;
        if (
          !x.text ||
          x.text.length > 6000 ||
          f.has("file") ||
          f.has("assignee") ||
          f.has("reply") ||
          f.get("ref") ||
          batch.length >= 12 ||
          batch.reduce((n, item) => n + item.text.length, 0) + x.text.length >
            14000
        )
          break;
        batch.push(x);
      }
      if (!batch.length) batch.push(first);
      try {
        const results =
          batch.length === 1
            ? [await post(first.path + "/posts", first.payload)]
            : await post(first.path + "/texts", {
                expectedAuthor: first.payload.get("expectedAuthor"),
                items: batch.map((x) => ({ body: x.text, nonce: x.nonce })),
              });
        if (
          !Array.isArray(results) ||
          results.length !== batch.length ||
          results.some((r) => !Number.isSafeInteger(r?.id) || r.id <= 0)
        )
          throw Error("Chưa có xác nhận từ máy chủ.");
        const ids = new Map(
          batch.map((x, i) => [x.nonce, results[i].id as number]),
        );
        publish(
          outgoing.map((x) =>
            ids.has(x.nonce)
              ? { ...x, savedId: ids.get(x.nonce), payload: undefined }
              : x,
          ),
        );
        setTimeout(() => {
          if (outgoing.some((x) => ids.has(x.nonce)))
            publish(outgoing.filter((x) => !ids.has(x.nonce)));
        }, 120000);
      } catch (err) {
        for (const x of batch)
          patchLocal(x.nonce, {
            error: (err as Error)?.message || "Không gửi được tin nhắn.",
          });
      }
    }
  } finally {
    sending.delete(key);
    refreshAll();
  }
}
function matched(x: Outgoing, rows: Message[]) {
  return rows.some(
    (row) => row.id === x.savedId || row.clientNonce === x.nonce,
  );
}

function useRooms() {
  const [data, set] = useState<State>(),
    [error, fail] = useState("");

  useEffect(() => {
    let live = true,
      busy = false,
      again = false;
    const ctrl = new AbortController();
    async function load() {
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      try {
        const result = await apiJson<State>(root, {
          timeoutMs: 15000,
          redirectOnUnauthorized: false,
        });
        if (live) {
          set(result);
          fail("");
        }
      } catch (e) {
        if (live) {
          if (!/fetch|network|abort/i.test((e as Error).message))
            set(undefined);
          fail((e as Error).message);
        }
      } finally {
        busy = false;
        if (live && again) {
          again = false;
          void load();
        }
      }
    }
    async function stream() {
      while (live) {
        try {
          const res = await apiFetch(root + "/events?fast=1", {
            signal: ctrl.signal,
            redirectOnUnauthorized: false,
            headers: { Accept: "text/event-stream" },
          });
          if (res.status === 403) {
            void load();
            return;
          }
          if (!res.ok || !res.body) throw Error();
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buf = "";
          while (live) {
            const part = await reader.read();
            if (part.done) break;
            buf += decoder.decode(part.value, { stream: true });
            const lines = buf.split("\n");
            buf = lines.pop() || "";
            for (const line of lines) {
              const signal = line.replace(/^data:\s*/, "").trim();
              if (signal.startsWith("deleted:")) {
                const [, room, id] = signal.split(":");
                if (room && Number.isSafeInteger(Number(id)))
                  window.dispatchEvent(
                    new CustomEvent("chat:deleted", {
                      detail: { room, id: Number(id) },
                    }),
                  );
              } else if (signal.startsWith("typing:"))
                window.dispatchEvent(
                  new CustomEvent("ops:typing", { detail: signal.slice(7) }),
                );
              else if (signal.startsWith("sync:")) {
                window.dispatchEvent(
                  new CustomEvent("chat:room", { detail: signal.slice(5) }),
                );
                void load();
              } else if (signal === "sync") void load();
            }
          }
        } catch {}
        if (live) await new Promise((resolve) => setTimeout(resolve, 4000));
      }
    }
    void load();
    void stream();
    const timer = setInterval(load, 60000);
    window.addEventListener("focus", load);
    window.addEventListener("chat:sync", load);
    return () => {
      live = false;
      ctrl.abort();
      clearInterval(timer);
      window.removeEventListener("focus", load);
      window.removeEventListener("chat:sync", load);
    };
  }, []);
  return { data, error };
}
function refreshAll() {
  window.dispatchEvent(new Event("chat:sync"));
}
let pending: { room: string; until: number } | undefined;
export function openFromPush(room: unknown) {
  if (typeof room !== "string" || !room || room.length > 256) return;
  pending = { room, until: Date.now() + 60000 };
  window.dispatchEvent(new Event("chat:open"));
  refreshAll();
}
export function ChatButton({
  mobile = false,
  testPush,
}: { mobile?: boolean; testPush?: React.ReactNode } = {}) {
  return mobile ? <Widget mobile testPush={testPush} /> : <Desktop />;
}
export default function Chat() {
  const { user, activeBranchId } = useAuth();
  return <Widget full key={JSON.stringify([user?.id, activeBranchId])} />;
}
// One short foreground notification per new batch. Background alerts belong to APNs.
function useChatAlert(mobile: boolean) {
  const audio = useRef<AudioContext | null>(null);
  const baseline = useRef<number | null>(null);
  const quietUntil = useRef(0);
  useEffect(() => {
    function unlock() {
      try {
        const context = audio.current ?? (audio.current = new AudioContext());
        if (context.state !== "running") void context.resume().catch(() => {});
      } catch {}
    }
    function visibility() {
      if (mobile) quietUntil.current = Date.now() + 2500;
    }
    window.addEventListener("keydown", unlock, true);
    window.addEventListener("click", unlock, true);
    window.addEventListener("touchend", unlock, true);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("keydown", unlock, true);
      window.removeEventListener("click", unlock, true);
      window.removeEventListener("touchend", unlock, true);
      document.removeEventListener("visibilitychange", visibility);
      void audio.current?.close().catch(() => {});
      audio.current = null;
    };
  }, [mobile]);
  return (rooms: Room[], incoming: number) => {
    const last = baseline.current;
    baseline.current = rooms.reduce(
      (v, r) => Math.max(v, r.lastId || 0),
      last || 0,
    );
    const ctx = audio.current;
    if (
      last === null ||
      incoming <= last ||
      document.hidden ||
      Date.now() < quietUntil.current ||
      ctx?.state !== "running"
    )
      return;
    try {
      const t = ctx.currentTime;
      if (!mobile) {
        for (const delay of [0, 0.21]) {
          const at = t + delay;
          for (const [hz, gain] of [
            [1320, 0.135],
            [2653, 0.029],
          ]) {
            const osc = ctx.createOscillator(),
              env = ctx.createGain();
            osc.frequency.value = hz;
            env.gain.setValueAtTime(0, at);
            env.gain.linearRampToValueAtTime(gain, at + 0.005);
            env.gain.exponentialRampToValueAtTime(0.0001, at + 0.42);
            osc.connect(env).connect(ctx.destination);
            osc.start(at);
            osc.stop(at + 0.43);
          }
        }
        return;
      }
      const tone = ctx.createOscillator(),
        volume = ctx.createGain();
      tone.frequency.setValueAtTime(920, t);
      tone.frequency.exponentialRampToValueAtTime(1280, t + 0.07);
      volume.gain.setValueAtTime(0, t);
      volume.gain.linearRampToValueAtTime(0.16, t + 0.008);
      volume.gain.exponentialRampToValueAtTime(0.0001, t + 0.29);
      tone.connect(volume).connect(ctx.destination);
      tone.start(t);
      tone.stop(t + 0.3);
    } catch {}
  };
}
function FloatingChat({ children }: { children: React.ReactNode }) {
  const [offset, move] = useState(() => {
    try {
      return Number(localStorage.getItem("chat.bubble.offset")) || 0;
    } catch {
      return 0;
    }
  });
  const drag = useRef({ id: -1, y: 0, offset: 0, moved: false });
  return (
    <div
      style={{
        position: "fixed",
        right: 12,
        zIndex: 91,
        touchAction: "none",
        userSelect: "none",
        bottom:
          "clamp(calc(92px + env(safe-area-inset-bottom)), calc(92px + env(safe-area-inset-bottom) + " +
          offset +
          "px), calc(100dvh - 115px - env(safe-area-inset-top)))",
      }}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        drag.current = { id: e.pointerId, y: e.clientY, offset, moved: false };
        const target = (e.target as Element).closest("button");
        target?.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d.id !== e.pointerId || (!d.moved && Math.abs(e.clientY - d.y) < 6))
          return;
        d.moved = true;
        move(
          Math.max(
            0,
            Math.min(window.innerHeight - 215, d.offset + d.y - e.clientY),
          ),
        );
      }}
      onPointerCancel={() => {
        drag.current.id = -1;
      }}
      onPointerUp={(e) => {
        if (drag.current.id !== e.pointerId) return;
        drag.current.id = -1;
        if (drag.current.moved)
          try {
            localStorage.setItem("chat.bubble.offset", String(offset));
          } catch {}
      }}
      onClickCapture={(e) => {
        if (drag.current.moved && e.detail) {
          e.stopPropagation();
          e.preventDefault();
          drag.current.moved = false;
        }
      }}
    >
      {children}
    </div>
  );
}

type Pane = {
  key: number;
  room: string;
  passive: boolean;
  hidden: boolean;
  viewed: { current: string };
};
let paneKey = 0;
function pane(room: string, passive = false): Pane {
  return {
    key: ++paneKey,
    room,
    passive,
    hidden: false,
    viewed: { current: "" },
  };
}
function Desktop() {
  const model = useRooms(),
    data = model.data;
  const [panes, set] = useState<Pane[]>([]),
    [wide, expand] = useState<number | null>(null);
  const [tick, bump] = useState(0);
  const [width, resize] = useState(1280);
  const scroll = useRef<HTMLDivElement>(null);
  const seen = useRef(new Map<string, number>());
  const play = useChatAlert(false);
  const prefs = preferences(data?.me || "");
  const unread = (data?.rooms || [])
    .filter((r) => r.unread && !prefs.mute.includes(r.id))
    .sort((a, b) => (b.lastId || 0) - (a.lastId || 0));
  const count = unread.reduce((s, r) => s + r.unread, 0);
  useEffect(() => {
    const fit = () => resize(window.innerWidth);
    const sync = () => bump((t) => t + 1);
    const resume = () => {
      if (!document.hidden) {
        sync();
        refreshAll();
      }
    };
    fit();
    window.addEventListener("resize", fit);
    window.addEventListener("ops:pref", sync);
    window.addEventListener("storage", sync);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.removeEventListener("resize", fit);
      window.removeEventListener("ops:pref", sync);
      window.removeEventListener("storage", sync);
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);
  useEffect(() => {
    if (!data || document.hidden) return;
    const fresh: Pane[] = [];
    let latest = 0;
    for (const r of unread) {
      if (
        !r.lastId ||
        r.lastAuthor === data.me ||
        (!r.lastAuthor && r.sender === "Bạn")
      )
        continue;
      const key = "chat.seen." + data.me + "." + r.id;
      let last = seen.current.get(key) || 0;
      try {
        last = Math.max(last, Number(sessionStorage.getItem(key) || 0));
      } catch {}
      if (last >= r.lastId) continue;
      seen.current.set(key, r.lastId);
      try {
        sessionStorage.setItem(key, String(r.lastId));
      } catch {}
      latest = Math.max(latest, r.lastId);
      fresh.push(pane(r.id, true));
    }
    play(data.rooms, latest);
    set((old) => {
      const keep = old.filter(
        (x) => !x.room || data.rooms.some((r) => r.id === x.room),
      );
      const extra = fresh.filter((p) => !keep.some((x) => x.room === p.room));
      const returned = keep.map((x) =>
        x.hidden && fresh.some((p) => p.room === x.room)
          ? { ...x, hidden: false, passive: true }
          : x,
      );
      return [...extra, ...returned];
    });
    if (fresh.length && scroll.current) scroll.current.scrollLeft = 0;
  }, [data, tick]);
  const active = panes.filter((x) => !x.hidden);
  const big = active.find((x) => x.key === wide);
  function change(key: number, props: Partial<Pane>) {
    set((old) => old.map((x) => (x.key === key ? { ...x, ...props } : x)));
  }
  function restore(x: Pane, full = false) {
    expand(full ? x.key : null);
    set((old) => [
      { ...x, hidden: false, passive: false },
      ...old.filter((y) => y.key !== x.key),
    ]);
    if (scroll.current) scroll.current.scrollLeft = 0;
  }
  function close(x: Pane, hide = false) {
    if (wide === x.key) expand(null);
    if (hide && x.room) change(x.key, { hidden: true, passive: true });
    else set((old) => old.filter((y) => y.key !== x.key));
  }
  function open(full: boolean) {
    if (big) {
      expand(null);
      return;
    }
    const old = panes.find((x) => x.hidden) || panes.find((x) => !x.room);
    const target =
      old ||
      (full ? active[0] : undefined) ||
      pane(full ? selected.get(data?.me || "") || "" : "");
    restore(target, full);
  }
  const perPage = Math.max(
    1,
    Math.min(active.length, 3, Math.floor((width - 12) / 308)),
  );
  const size = Math.min(392, Math.floor((width - 12) / perPage) - 10);
  function icon(floating = false) {
    return (
      <button
        type="button"
        aria-label={"Chat nội bộ · " + count + " chưa đọc"}
        title={floating ? "Mở chat nhanh" : "Trao đổi nội bộ"}
        onClick={() => open(!floating)}
        className={
          floating
            ? "relative grid size-12 place-items-center rounded-full bg-blue-600 text-white shadow-lg hover:bg-blue-700"
            : btn + " relative border border-neutral-200"
        }
      >
        <MessageCircleMore size={floating ? 27 : 21} />
        {count > 0 && (
          <b className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full border-2 border-white bg-red-600 px-1 text-[11px] leading-4 text-white">
            {count > 99 ? "99+" : count}
          </b>
        )}
      </button>
    );
  }
  return (
    <>
      {icon()}
      {data &&
        createPortal(
          <>
            {!big && (
              <div
                data-chat-dock=""
                className="fixed right-4 z-[110] flex max-w-[90vw] items-center gap-2 overflow-x-auto p-2"
                style={{
                  bottom: active.length
                    ? "min(556px, calc(100dvh - 62px))"
                    : 12,
                }}
              >
                {panes
                  .filter((x) => x.hidden)
                  .map((x) => {
                    const r = data.rooms.find((r) => r.id === x.room);
                    return (
                      r && (
                        <button
                          key={x.key}
                          onClick={() => restore(x)}
                          title={r.title}
                          className="flex shrink-0 items-center gap-1 rounded-full border border-neutral-200 bg-white p-1.5 text-xs shadow"
                        >
                          <Face name={r.title} kind={r.kind} small />
                          <span className="max-w-24 truncate">{r.title}</span>
                        </button>
                      )
                    );
                  })}
                {active.length > perPage && (
                  <button
                    title="Xem khung khác"
                    className="shrink-0 rounded-full bg-neutral-900 px-3 py-2 text-xs text-white"
                    onClick={() => set((old) => [...old.slice(1), old[0]])}
                  >
                    {active.length} khung ↔
                  </button>
                )}
                {icon(true)}
              </div>
            )}
            <div
              ref={scroll}
              className={
                big
                  ? "fixed inset-0 z-[111] flex"
                  : "fixed bottom-0 right-0 z-[110] flex max-w-full flex-row-reverse gap-2 overflow-x-auto p-2"
              }
              style={{ pointerEvents: active.length ? "auto" : "none" }}
            >
              {panes.map((x) => {
                const full = x.key === big?.key;
                const hidden = x.hidden || (!!big && !full);
                const engage = (e: React.SyntheticEvent) => {
                  if (
                    x.passive &&
                    !(e.target as Element).closest("[data-dismiss-chat]")
                  )
                    change(x.key, { passive: false });
                };
                return (
                  <aside
                    key={x.key}
                    data-room={x.room}
                    data-chat-size={hidden ? "hidden" : full ? "full" : "mini"}
                    onFocusCapture={engage}
                    onPointerDownCapture={engage}
                    className={
                      (hidden ? "hidden" : "flex") +
                      " shrink-0 flex-col overflow-hidden bg-white text-neutral-900 " +
                      (full
                        ? "h-full w-full"
                        : "rounded-[20px] border border-black/10 shadow-xl")
                    }
                    style={
                      full
                        ? undefined
                        : {
                            width: size,
                            height: "min(544px, calc(100dvh - 80px))",
                          }
                    }
                  >
                    <div className="flex shrink-0 items-center justify-between gap-1 bg-neutral-50 px-3 py-1 text-xs">
                      <strong className="flex items-center gap-2">
                        <span
                          className={
                            "size-2 rounded-full " +
                            (x.passive ? "bg-blue-600" : "bg-neutral-300")
                          }
                        />
                        {x.passive ? "Tin nhắn mới" : "Trao đổi nội bộ"}
                      </strong>
                      <div className="flex items-center">
                        <button
                          className={btn}
                          data-dismiss-chat=""
                          onClick={() => close(x, true)}
                          title="Thu vào biểu tượng"
                        >
                          <Minus size={16} />
                        </button>
                        <button
                          className={btn}
                          onClick={() => expand(full ? null : x.key)}
                          title={full ? "Thu nhỏ" : "Toàn màn hình"}
                        >
                          {full ? (
                            <Minimize2 size={15} />
                          ) : (
                            <Maximize2 size={15} />
                          )}
                        </button>
                        <button
                          className={btn}
                          data-dismiss-chat=""
                          onClick={() => close(x)}
                          aria-label="Đóng"
                        >
                          <X size={18} />
                        </button>
                      </div>
                    </div>
                    <Panel
                      model={model}
                      viewed={x.viewed}
                      initialRoom={x.room}
                      passive={x.passive || hidden}
                      compact={!full}
                      onPick={(id) => {
                        const other = panes.find(
                          (y) => y.room === id && y.key !== x.key,
                        );
                        if (other) {
                          close(x);
                          restore(other, full);
                          return;
                        }
                        change(x.key, { room: id, passive: false });
                      }}
                    />
                  </aside>
                );
              })}
            </div>
          </>,
          document.body,
        )}
    </>
  );
}

function Widget({
  testPush,
  mobile = false,
  full = false,
}: {
  mobile?: boolean;
  full?: boolean;
  testPush?: React.ReactNode;
}) {
  const model = useRooms(),
    data = model.data;
  const [open, show] = useState(full),
    [jump, setJump] = useState({ room: "", seq: 0 });
  const [toast, alertRoom] = useState(""),
    [tick, bump] = useState(0);
  const viewed = useRef("");
  const seen = useRef(new Map<string, number>());
  const panel = useRef<HTMLElement>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!mobile) return;
    const onSlot = (ev: Event) =>
      setSlot((ev as CustomEvent<HTMLElement | null>).detail);
    window.addEventListener("ops:chat-slot", onSlot);
    setSlot(document.querySelector<HTMLElement>("[data-ops-chat-slot]"));
    return () => window.removeEventListener("ops:chat-slot", onSlot);
  }, [mobile]);
  const go = useCallback((room: string) => {
    alertRoom("");
    setJump((x) => ({ room, seq: x.seq + 1 }));
    show(true);
  }, []);
  useEffect(() => {
    const run = () => bump((x) => x + 1);
    const resume = () => {
      if (!document.hidden) {
        run();
        refreshAll();
      }
    };
    for (const ev of ["ops:pref", "storage", "chat:open"])
      window.addEventListener(ev, run);
    document.addEventListener("visibilitychange", resume);
    return () => {
      for (const ev of ["ops:pref", "storage", "chat:open"])
        window.removeEventListener(ev, run);
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);
  useEffect(() => {
    if (!mobile || !open) return;
    const v = window.visualViewport;
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const fit = () => {
      if (v && panel.current) {
        panel.current.style.height = v.height + "px";
        panel.current.style.top = v.offsetTop + "px";
      }
    };
    fit();
    v?.addEventListener("resize", fit);
    v?.addEventListener("scroll", fit);
    return () => {
      document.body.style.overflow = old;
      v?.removeEventListener("resize", fit);
      v?.removeEventListener("scroll", fit);
    };
  }, [open, mobile]);
  const mute = preferences(data?.me || "").mute;
  const unread = (data?.rooms || [])
    .filter((r) => r.unread && !mute.includes(r.id))
    .sort((a, b) => (b.lastId || 0) - (a.lastId || 0));
  const n = unread.reduce((sum, r) => sum + r.unread, 0);
  const playAlert = useChatAlert(mobile);
  const active = unread.find((r) => r.id === toast);
  useEffect(() => {
    if (!data || document.hidden) return;
    let target = "";
    if (mobile && pending) {
      if (pending.until < Date.now()) pending = undefined;
      else if (data.rooms.some((r) => r.id === pending?.room)) {
        target = pending.room;
        pending = undefined;
        go(target);
      }
    }
    let incoming = 0;
    let next = "";
    for (const r of unread) {
      if (
        !r.lastId ||
        r.lastAuthor === data.me ||
        (!r.lastAuthor && r.sender === "Bạn")
      )
        continue;
      const key = "chat.seen." + data.me + "." + r.id;
      let last = seen.current.get(key) || 0;
      try {
        last = Math.max(last, Number(sessionStorage.getItem(key) || 0));
      } catch {}
      if (last >= r.lastId) continue;
      incoming = Math.max(incoming, r.lastId);
      seen.current.set(key, r.lastId);
      try {
        sessionStorage.setItem(key, String(r.lastId));
      } catch {}
      if (!next && (!open || viewed.current !== r.id)) next = r.id;
    }
    playAlert(data.rooms, target ? 0 : incoming);
    if (!target && next) alertRoom(next);
    else if (!active || (open && active.id === viewed.current)) alertRoom("");
  }, [data, tick, open, go]);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => alertRoom(""), 6500);
    return () => clearTimeout(timer);
  }, [active?.id, active?.lastId]);
  const notice =
    active &&
    createPortal(
      <div
        role="status"
        className="fixed right-3 z-[10020] flex w-[min(350px,calc(100vw-24px))] items-center rounded-2xl border border-neutral-200 bg-white p-2 text-sm text-neutral-900 shadow-xl"
        style={{
          top: mobile ? "calc(env(safe-area-inset-top) + 10px)" : "78px",
        }}
      >
        <button
          className="flex min-w-0 flex-1 items-center gap-3 p-1 text-left"
          onClick={() => go(active.id)}
        >
          <Face name={active.title} kind={active.kind} />
          <span className="min-w-0 flex-1">
            <strong className="block truncate">{active.title}</strong>
            <span className="block truncate text-[13px] text-neutral-600">
              {(active.kind !== "dm" && active.sender
                ? active.sender + " · "
                : "") + (active.preview || "Đã gửi tệp đính kèm")}
            </span>
          </span>
          <span className="size-2 rounded-full bg-blue-600" />
        </button>
        <button
          className={btn}
          aria-label="Ẩn thông báo"
          onClick={() => alertRoom("")}
        >
          <X size={16} />
        </button>
      </div>,
      document.body,
    );
  const content = (
    <Panel
      key={jump.seq}
      model={model}
      compact={false}
      passive={false}
      initialRoom={jump.room}
      viewed={viewed}
    />
  );
  if (full)
    return (
      <div className="flex h-[calc(100dvh-155px)] min-h-[410px] flex-col">
        {notice}
        {content}
      </div>
    );
  const button = (inNav: boolean, floating = false) => (
    <button
      type="button"
      title={
        floating
          ? "Mở chat nhanh"
          : (mobile || floating) && !inNav
            ? "Kéo để di chuyển · Bấm để mở chat"
            : "Trao đổi nội bộ"
      }
      aria-label={"Chat nội bộ · " + n + " chưa đọc"}
      aria-expanded={open}
      className={
        inNav
          ? "flex min-h-[54px] min-w-0 flex-col items-center justify-center rounded-2xl text-[10px] font-bold text-blue-600 active:bg-blue-100"
          : mobile || floating
            ? "relative grid size-[52px] place-items-center rounded-full text-white shadow-lg"
            : btn +
              " relative shrink-0 border border-neutral-200 text-neutral-800"
      }
      style={
        (mobile || floating) && !inNav
          ? {
              background: "linear-gradient(145deg,#227dff,#5145ed 80%)",
            }
          : undefined
      }
      onClick={() => {
        if (open) show(false);
        else go(inNav ? "" : unread[0]?.id || "");
      }}
    >
      <span
        className={
          inNav
            ? "relative mb-1 flex size-5 items-center justify-center"
            : "contents"
        }
      >
        <svg
          width={(mobile || floating) && !inNav ? 31 : 22}
          height={(mobile || floating) && !inNav ? 31 : 22}
          viewBox="0 0 32 32"
          aria-hidden="true"
        >
          <path
            fill="currentColor"
            fillRule="evenodd"
            d="M16 2C8 2 2 7.6 2 15c0 4.3 1.8 7.5 5 10v5l6-2.7c1 .2 2 .3 3 .3 8 0 14-5.3 14-12.6S24 2 16 2ZM7 19l7-9 5 4 6-4-7 10-5-4z"
          />
        </svg>
        {n > 0 && (
          <span
            className={
              inNav
                ? "absolute -right-3 -top-2 min-w-4 rounded-full border border-white bg-red-600 px-0.5 text-center text-[9px] font-bold leading-[14px] text-white"
                : "absolute -right-1.5 -top-1.5 min-w-5 rounded-full border-2 border-white bg-red-600 px-1 text-center text-[11px] font-bold leading-4 text-white"
            }
          >
            {n > 99 ? "99+" : n}
          </span>
        )}
      </span>
      {inNav && <span className="leading-none">Chat</span>}
    </button>
  );
  return (
    <>
      {notice}
      {!open && (
        <>
          {slot && createPortal(button(true), slot)}
          {createPortal(
            <FloatingChat>{button(false)}</FloatingChat>,
            document.body,
          )}
        </>
      )}
      {open &&
        createPortal(
          <aside
            ref={panel}
            data-chat-size="mobile"
            aria-label="Trao đổi nội bộ"
            className="fixed inset-x-0 top-0 z-[10000] flex h-dvh flex-col overflow-hidden bg-white pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-neutral-900 shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between bg-white px-3 py-1 text-sm">
              <strong>Trao đổi nội bộ</strong>
              {testPush}
              <button
                className={btn}
                onClick={() => show(false)}
                aria-label="Đóng"
              >
                <X size={19} />
              </button>
            </div>
            {content}
          </aside>,
          document.body,
        )}
    </>
  );
}
type NavigationProps = {
  onPick?: (id: string) => void;
  compact: boolean;
  passive: boolean;
  initialRoom: string;
  viewed: { current: string };
};
function preferences(id: string): { mute: string[]; archive: string[] } {
  try {
    const p = JSON.parse(localStorage.getItem("ops.chat.pref." + id) || "null");
    if (Array.isArray(p?.mute) && Array.isArray(p?.archive)) return p;
  } catch {}
  return { mute: [], archive: [] };
}
const reactions = ["❤️", "👍", "😆", "😮", "😢", "😡", "✅", "🔥"];
const vn = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();
const day = (v: string) =>
  new Date(v).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const clock = (v: string) =>
  new Date(v).toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  });
function avatarName(n: string) {
  return n
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((x) => x[0])
    .join("")
    .toUpperCase();
}
function Face({
  name,
  kind = "",
  small = false,
}: {
  name: string;
  kind?: string;
  small?: boolean;
}) {
  const Icon = (
    {
      branch: Store,
      all: Users,
      notice: Megaphone,
      dept: Building2,
      finance: Wallet,
      orders: ShoppingBag,
      stock: Package,
      group: Users,
    } as Record<string, typeof Users>
  )[kind];
  const colors = [
    "#e0edff",
    "#e5f4eb",
    "#fbe7d5",
    "#ece6fb",
    "#dff2f6",
    "#fbe5ee",
  ];
  const index =
    Array.from(name).reduce((a, c) => a + c.charCodeAt(0), 0) % colors.length;
  return (
    <span
      className={
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold " +
        (small ? "size-7 text-[10px]" : "size-10 text-[13px]")
      }
      style={{
        background:
          kind === "notice"
            ? "#fff0d8"
            : kind === "all"
              ? "#202328"
              : colors[index],
        color:
          kind === "all" ? "white" : kind === "notice" ? "#a96606" : "#37445b",
      }}
    >
      {Icon ? <Icon size={small ? 14 : 19} /> : avatarName(name)}
    </span>
  );
}
function Panel({
  model,
  ...nav
}: NavigationProps & { model: ReturnType<typeof useRooms> }) {
  const { data, error } = model;
  return data ? (
    <Inbox {...nav} key={data.me} data={data} error={error} />
  ) : (
    <div className="p-5 text-sm">
      {error || "Đang kết nối…"}
      {error && (
        <button className={btn} onClick={refreshAll}>
          Thử lại
        </button>
      )}
    </div>
  );
}
function Inbox({
  onPick,
  data,
  error,
  initialRoom,
  compact,
  passive,
  viewed,
}: NavigationProps & { data: State; error: string }) {
  const [id, choose] = useState(initialRoom || selected.get(data.me) || ""),
    [filter, find] = useState(""),
    [creating, edit] = useState(""),
    [list, back] = useState(!initialRoom),
    [tab, setTab] = useState("Tất cả"),
    [expanded, toggle] = useState<string[]>(() =>
      data.admin
        ? []
        : Array.from(
            new Set(data.rooms.flatMap((r) => (r.branch ? [r.branch] : []))),
          ),
    );
  const [prefs, savePrefs] = useState(() => preferences(data.me));
  function changePref(k: "mute" | "archive", room: string) {
    const next = {
      ...prefs,
      [k]: prefs[k].includes(room)
        ? prefs[k].filter((x) => x !== room)
        : [...prefs[k], room],
    };
    savePrefs(next);
    try {
      localStorage.setItem("ops.chat.pref." + data.me, JSON.stringify(next));
      window.dispatchEvent(new Event("ops:pref"));
    } catch {}
  }
  const prefKey = "ops.chat.star." + data.me;
  const [stars, star] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(prefKey) || "[]") || [];
    } catch {
      return [];
    }
  });
  function favorite(room: string) {
    const next = stars.includes(room)
      ? stars.filter((x) => x !== room)
      : [...stars, room];
    star(next);
    try {
      localStorage.setItem(prefKey, JSON.stringify(next));
    } catch {}
  }
  const rooms = data.rooms
    .map((r) =>
      r.branch || !["branch", "finance", "orders", "stock"].includes(r.kind)
        ? r
        : { ...r, branch: r.title.split(" · ").at(-1) },
    )
    .sort(
      (a, b) =>
        Number(stars.includes(b.id)) - Number(stars.includes(a.id)) ||
        (b.lastId || 0) - (a.lastId || 0) ||
        a.title.localeCompare(b.title, "vi"),
    );
  const current =
    rooms.find((x) => x.id === id) ||
    rooms.find((r) => r.lastId && !prefs.archive.includes(r.id)) ||
    rooms.find((r) => r.kind === "all");
  useEffect(() => {
    if (current && (!id || rooms.some((r) => r.id === id))) {
      if (!passive && (!list || !compact)) selected.set(data.me, current.id);
      if (!id) choose(current.id);
    }
  }, [id, current?.id, data.me]);
  useEffect(() => {
    const media = window.matchMedia("(min-width:640px)");
    const update = () => {
      viewed.current =
        !list || (!compact && media.matches) ? current?.id || "" : "";
    };
    update();
    media.addEventListener("change", update);
    return () => {
      viewed.current = "";
      media.removeEventListener("change", update);
    };
  }, [current?.id, list, viewed, compact]);
  function select(v: string) {
    onPick?.(v);
    choose(v);
    selected.set(data.me, v);
    edit("");
    back(false);
  }
  function row(r: Room, nested = false) {
    const active = current?.id === r.id;
    return (
      <button
        key={r.id}
        onClick={() => select(r.id)}
        className={
          "flex w-full items-center gap-2.5 rounded-xl px-2.5 text-left transition " +
          (nested ? " py-1.5 " : " py-2.5 ") +
          (active ? "bg-[#eaf2ff] text-[#154b9e]" : "hover:bg-neutral-100")
        }
      >
        <Face name={r.title} kind={r.kind} small={nested} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1">
            <span
              className={
                "flex-1 truncate " + (r.unread ? "font-bold" : "font-semibold")
              }
            >
              {nested
                ? r.kind === "branch"
                  ? "Trao đổi chung"
                  : r.reportOnly
                    ? "Sổ quỹ · Báo cáo ca"
                    : types[r.kind]
                : r.title}
            </span>
            {prefs.mute.includes(r.id) && <BellOff size={12} />}
            {stars.includes(r.id) && (
              <Star size={12} fill="#f1b54c" stroke="#e4a033" />
            )}
            {r.at && (
              <span className="text-[11px] font-normal text-neutral-500">
                {day(r.at) === day(new Date().toISOString())
                  ? clock(r.at)
                  : day(r.at).split("/").slice(0, 2).join("/")}
              </span>
            )}
          </span>
          {(!nested || r.preview) && (
            <span
              className={
                "mt-0.5 block truncate text-xs " +
                (r.unread
                  ? "font-semibold text-neutral-800"
                  : "text-neutral-500")
              }
            >
              {r.preview
                ? (r.kind === "dm" && r.sender !== "Bạn"
                    ? ""
                    : r.sender + " · ") + r.preview
                : r.kind === "notice"
                  ? "Thông tin từ Admin"
                  : r.kind === "all"
                    ? "Trao đổi giữa các cửa hàng"
                    : r.reportOnly
                      ? "Sổ quỹ · Báo cáo ca"
                      : types[r.kind]}
            </span>
          )}
        </span>
        {!!r.unread && (
          <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
            {r.unread > 99 ? "99+" : r.unread}
          </span>
        )}
      </button>
    );
  }
  const match = rooms.filter(
    (r) =>
      vn(r.title + " " + (r.preview || "")).includes(vn(filter)) &&
      (tab === "Tất cả" ||
        (tab === "Chưa đọc"
          ? r.unread
          : tab === "Cá nhân"
            ? r.kind === "dm"
            : tab === "Lưu trữ"
              ? prefs.archive.includes(r.id)
              : stars.includes(r.id))),
  );
  const recent = rooms.filter(
    (r) =>
      !prefs.archive.includes(r.id) &&
      (r.lastId ||
        stars.includes(r.id) ||
        ["all", "notice", "dm", "group"].includes(r.kind)),
  );
  function section(s: string) {
    return (
      <div className="px-3 pb-1 pt-4 text-[10px] font-bold uppercase tracking-[.14em] text-neutral-500">
        {s}
      </div>
    );
  }
  return (
    <div className="relative flex min-h-0 flex-1 overflow-hidden rounded-2xl border border-neutral-200 bg-white text-[13px] text-neutral-900 [&_button]:cursor-pointer [&_button:disabled]:cursor-default">
      <div
        className={
          (list ? "flex" : "hidden") +
          " w-full shrink-0 flex-col border-r border-neutral-200 " +
          (compact
            ? ""
            : "sm:flex sm:w-[32%] sm:min-w-[232px] sm:max-w-[330px]")
        }
      >
        <div className="px-4 pb-2 pt-3">
          <div className="mb-3 flex items-center justify-between">
            <strong className="text-[19px] tracking-tight">Đoạn chat</strong>
            {data.rooms.some((r) => r.send) && (
              <button
                title="Tin nhắn mới"
                className="rounded-full bg-neutral-100 p-2 hover:bg-neutral-200"
                onClick={() => edit("new")}
              >
                <SquarePen size={17} />
              </button>
            )}
          </div>
          <label className="flex items-center gap-2 rounded-full bg-[#f2f4f7] px-3 py-2 text-neutral-500">
            <Search size={15} />
            <input
              type="search"
              className="min-w-0 flex-1 outline-none"
              placeholder="Tìm cuộc trò chuyện"
              value={filter}
              onChange={(e) => find(e.target.value)}
            />
          </label>
          <div className="mt-3 flex flex-wrap gap-1 text-xs">
            {[
              "Tất cả",
              "Chưa đọc",
              "Cá nhân",
              "Ưu tiên",
              ...(prefs.archive.length ? ["Lưu trữ"] : []),
            ].map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={
                  "rounded-full px-2 py-1.5 " +
                  (t === tab
                    ? "bg-blue-50 font-semibold text-blue-700"
                    : "text-neutral-600 hover:bg-neutral-100")
                }
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          {filter || tab !== "Tất cả" ? (
            match.length ? (
              match.map((x) => row(x))
            ) : (
              <div className="p-5 text-neutral-500">
                Không có hội thoại phù hợp.
              </div>
            )
          ) : (
            <>
              {recent.map((r) => row(r))}
              {rooms.some((r) => r.branch) && section("Chi nhánh")}
              {Array.from(new Set(rooms.map((r) => r.branch).filter(Boolean)))
                .sort()
                .map((name) => {
                  const group = rooms
                      .filter((r) => r.branch === name)
                      .sort(
                        (a, b) =>
                          Object.keys(types).indexOf(a.kind) -
                          Object.keys(types).indexOf(b.kind),
                      ),
                    open = expanded.includes(name!),
                    n = group.reduce((sum, r) => sum + r.unread, 0);
                  return (
                    <div key={name}>
                      <button
                        aria-expanded={open}
                        onClick={() =>
                          toggle(
                            open
                              ? expanded.filter((x) => x !== name)
                              : [...expanded, name!],
                          )
                        }
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left hover:bg-neutral-50"
                      >
                        <Store size={16} className="text-neutral-500" />
                        <span className="min-w-0 flex-1 truncate font-medium">
                          {name}
                        </span>
                        {n > 0 && <b className="text-xs text-blue-600">{n}</b>}
                        <ChevronDown
                          size={15}
                          className={open ? "" : "-rotate-90"}
                        />
                      </button>
                      {open && (
                        <div className="ml-3 border-l border-neutral-200 pl-1">
                          {group.map((x) => row(x, true))}
                        </div>
                      )}
                    </div>
                  );
                })}
              {rooms.some((r) => r.kind === "dept" && !recent.includes(r)) &&
                section("Phòng ban")}
              {rooms
                .filter((r) => r.kind === "dept" && !recent.includes(r))
                .map((r) => row(r))}
            </>
          )}
        </nav>
      </div>
      {error && (
        <button
          onClick={refreshAll}
          className="absolute right-3 top-2 z-20 bg-amber-100 p-2"
        >
          Mất kết nối · Thử lại
        </button>
      )}
      {creating && (
        <Group
          data={data}
          room={creating === "edit" ? current : undefined}
          close={() => edit("")}
          select={select}
        />
      )}
      {current && (!compact || !list) && (
        <div
          className={
            (list ? "hidden" : "flex") +
            " relative min-w-0 flex-1 flex-col " +
            (compact ? "" : "sm:flex")
          }
        >
          {current.reportOnly ? (
            <OwnReports
              key={current.id}
              room={current}
              data={data}
              compact={compact}
              back={() => {
                back(true);
                onPick?.("");
              }}
            />
          ) : (
            <Thread
              compact={compact}
              passive={passive}
              key={current.id}
              room={current}
              data={data}
              back={() => {
                back(true);
                onPick?.("");
              }}
              edit={() => edit("edit")}
              favorite={() => favorite(current.id)}
              starred={stars.includes(current.id)}
              muted={prefs.mute.includes(current.id)}
              archived={prefs.archive.includes(current.id)}
              pref={(k) => changePref(k, current.id)}
            />
          )}
        </div>
      )}
    </div>
  );
}
function Group({
  data,
  room,
  close,
  select,
}: {
  data: State;
  room?: Room;
  close: () => void;
  select: (id: string) => void;
}) {
  const [term, search] = useState(""),
    [title, setTitle] = useState(room?.title || ""),
    [group, toggle] = useState(!!room);
  const people = data.people.filter((x) => x.id !== data.me);
  const original = people
    .filter((x) => room?.members.includes(x.id))
    .map((x) => x.id);
  const [ids, set] = useState(original),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const [branches, options] = useState<
    { id: string; name: string; members: string[] }[]
  >([]);
  useEffect(() => {
    if (!group || !data.admin) return;
    let live = true;
    apiJson<typeof branches>(root + "/group-options", { cache: "no-store" })
      .then((v) => {
        if (live && Array.isArray(v)) options(v);
      })
      .catch(() => {
        if (live) fail("Chưa lấy được danh sách chi nhánh.");
      });
    return () => {
      live = false;
    };
  }, [group, data.admin]);
  const selected = new Set(ids);
  const all = people.map((x) => x.id),
    active = new Set(all);
  const byBranch = branches.map((b) => ({
    ...b,
    members: b.members.filter((id) => active.has(id)),
  }));
  const linked = Array.from(new Set(byBranch.flatMap((b) => b.members)));
  function choice(label: string, keys: string[]) {
    const checked = keys.length > 0 && keys.every((id) => selected.has(id));
    return (
      <button
        key={label}
        type="button"
        disabled={!keys.length || busy}
        aria-pressed={checked}
        onClick={() => {
          const next = new Set(ids);
          for (const id of keys)
            if (checked) next.delete(id);
            else next.add(id);
          set([...next]);
        }}
        className={
          "shrink-0 rounded-lg border px-2.5 py-2 text-xs font-medium disabled:opacity-50 " +
          (checked
            ? "border-blue-200 bg-blue-50 text-blue-700"
            : "border-neutral-200 bg-white")
        }
      >
        {checked ? "✓ " : ""}
        {label} · {keys.length}
      </button>
    );
  }
  async function save(members: string[]) {
    if (busy) return;
    wait(true);
    fail("");
    const rename =
      room &&
      ids.length === original.length &&
      original.every((id) => selected.has(id));
    try {
      const x = rename
        ? await post("/" + room.id + "/rename", { title })
        : await post("/rooms", {
            kind: group ? "group" : "dm",
            title,
            members,
            id: room?.id,
          });
      refreshAll();
      select(x.id);
    } catch (e) {
      fail((e as Error).message);
      wait(false);
    }
  }
  return createPortal(
    <div className="fixed inset-0 z-[10100] flex items-center justify-center bg-black/25 p-2 text-sm text-neutral-900 backdrop-blur-sm">
      <div
        role="dialog"
        aria-label="Chọn nhân viên"
        aria-modal="true"
        className="flex h-[min(720px,92dvh)] min-h-0 w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-black/10 bg-[#f5f5f7] shadow-2xl"
      >
        <header className="flex shrink-0 items-center justify-between border-b border-black/5 bg-white px-4 py-3">
          <strong>
            {room
              ? "Đổi tên và quản lý nhóm"
              : group
                ? "Tạo nhóm mới"
                : "Nhắn tin riêng"}
          </strong>
          <div className="flex items-center gap-3">
            {data.admin && !room && (
              <button
                className="text-sm font-semibold text-blue-600"
                onClick={() => toggle(!group)}
              >
                {group ? "Nhắn riêng" : "Tạo nhóm mới"}
              </button>
            )}
            <button aria-label="Đóng" disabled={busy} onClick={close}>
              <X size={18} />
            </button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3">
          {group && (
            <div className="space-y-2 pt-3">
              <input
                className={field + " w-full bg-white"}
                placeholder="Tên nhóm"
                aria-label="Tên nhóm"
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <div className="flex flex-wrap gap-1.5">
                {choice("Tất cả nhân viên", all)}
                {choice("Tất cả chi nhánh", linked)}
                <button
                  className="ml-auto text-xs text-blue-600"
                  onClick={() => set([])}
                >
                  Bỏ chọn
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {byBranch.map((b) => choice(b.name, b.members))}
              </div>
              <p className="text-xs leading-5 text-neutral-500">
                Gồm nhân viên chính và hỗ trợ có quyền xem chi nhánh. Thành viên
                mới xem được lịch sử nhóm.
              </p>
            </div>
          )}
          <div className="sticky top-0 bg-[#f5f5f7] py-2">
            <input
              className={field + " w-full bg-white"}
              value={term}
              placeholder="Tìm nhân viên"
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <div className="divide-y divide-black/5 overflow-hidden rounded-xl bg-white">
            {people
              .filter((x) => vn(x.name).includes(vn(term)))
              .map((x) => (
                <button
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-blue-50"
                  key={x.id}
                  disabled={busy}
                  aria-pressed={group ? selected.has(x.id) : undefined}
                  onClick={() =>
                    group
                      ? set(
                          selected.has(x.id)
                            ? ids.filter((id) => id !== x.id)
                            : [...ids, x.id],
                        )
                      : void save([x.id])
                  }
                >
                  <Face name={x.name} small />
                  <span className="flex-1">{x.name}</span>
                  {group && (
                    <span
                      className={
                        "grid size-5 place-items-center rounded-full border " +
                        (selected.has(x.id)
                          ? "border-blue-600 bg-blue-600 text-white"
                          : "border-neutral-300")
                      }
                    >
                      {selected.has(x.id) ? "✓" : ""}
                    </span>
                  )}
                </button>
              ))}
          </div>
        </div>
        {error && (
          <p className="max-h-14 shrink-0 overflow-auto px-4 py-1 text-red-700">
            {error}
          </p>
        )}
        {group && (
          <footer className="flex shrink-0 items-center justify-between border-t border-black/10 bg-white px-4 py-3">
            <span className="text-sm">{ids.length + 1} người gồm bạn</span>
            <button
              className={primary + " disabled:opacity-40"}
              disabled={busy || !title.trim() || (!ids.length && !room)}
              onClick={() => void save(ids)}
            >
              {busy ? "Đang lưu…" : "Lưu nhóm"}
            </button>
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}

function OwnReports({
  room,
  data,
  back,
  compact,
}: {
  room: Room;
  data: State;
  back: () => void;
  compact: boolean;
}) {
  const [form, show] = useState(false),
    [items, set] = useState<Message[]>([]),
    [error, fail] = useState(""),
    [more, next] = useState(false),
    [busy, wait] = useState(false);
  const load = useCallback(
    async (before?: number) => {
      wait(true);
      fail("");
      try {
        const page = await apiJson<{ items: Message[]; more: boolean }>(
          root +
            "/" +
            room.id +
            "/posts?mode=my-shifts" +
            (before ? "&before=" + before : ""),
          { cache: "no-store" },
        );
        set((old) => (before ? [...page.items, ...old] : page.items));
        next(page.more);
      } catch (e) {
        fail((e as Error).message);
      } finally {
        wait(false);
      }
    },
    [room.id],
  );
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <>
      <header className="flex items-center gap-2 border-b border-neutral-100 px-3 py-3">
        <button
          className={compact ? "p-1" : "sm:hidden"}
          aria-label="Quay lại"
          onClick={back}
        >
          <ArrowLeft size={18} />
        </button>
        <Face kind="finance" name={room.title} />
        <strong>{room.title}</strong>
      </header>
      <div className="flex items-center gap-2 border-b border-neutral-100 p-3">
        <button className={primary} onClick={() => show(true)}>
          Báo cáo ca
        </button>
        <button
          className="rounded-lg bg-blue-50 px-3 py-2 font-semibold text-blue-700"
          disabled={busy}
          onClick={() => void load()}
        >
          Báo cáo của tôi
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-neutral-50 p-3">
        {error && (
          <p role="alert" className="text-red-700">
            {error}
          </p>
        )}
        {!busy && !items.length && !error && (
          <p className="py-8 text-center text-neutral-500">
            Bạn chưa gửi báo cáo ca tại chi nhánh này.
          </p>
        )}
        {items
          .slice()
          .reverse()
          .map(
            (m) =>
              m.card?.shiftReport && (
                <div
                  key={m.id}
                  className="mx-auto max-w-lg rounded-2xl border border-black/5 bg-white p-4"
                >
                  <strong>{m.card.title || m.body}</strong>
                  <ShiftSummary d={m.card.shiftReport} author={m.name} />
                </div>
              ),
          )}
        {busy && <p>Đang tải…</p>}
        {more && (
          <button
            disabled={busy}
            className={btn}
            onClick={() => void load(items[0]?.id)}
          >
            Xem thêm
          </button>
        )}
      </div>
      {form &&
        createPortal(
          <ShiftForm
            admin={false}
            room={room.id}
            branch={room.title}
            me={data.me}
            name={data.people.find((x) => x.id === data.me)?.name || ""}
            close={() => show(false)}
            sent={() => {
              show(false);
              void load();
            }}
          />,
          document.body,
        )}
    </>
  );
}
function Thread({
  compact,
  passive,
  room: r,
  data,
  back,
  favorite,
  starred,
  muted,
  archived,
  pref,
  edit,
}: {
  compact: boolean;
  passive: boolean;
  room: Room;
  data: State;
  back: () => void;
  favorite: () => void;
  starred: boolean;
  muted: boolean;
  archived: boolean;
  pref: (k: "mute" | "archive") => void;
  edit: () => void;
}) {
  const path = "/" + r.id,
    key = data.me + "/" + r.id;
  const [ledger, setLedger] = useState(false);
  const [shiftForm, setShiftForm] = useState(false);
  const [receipts, setReceipts] = useState<{ staffId: string; last: number }[]>(
    [],
  );
  const [items, put] = useState<Message[]>([]),
    [more, setMore] = useState(false),
    [mode, filter] = useState(""),
    [q, search] = useState(""),
    [error, fail] = useState(""),
    [reply, quote] = useState<Message>(),
    [body, type] = useState(drafts.get(key) || ""),
    [ref, share] = useState(""),
    [task, assign] = useState(false),
    [assignee, who] = useState(""),
    [due, when] = useState(""),
    [loading, load] = useState(true);
  const list = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null),
    read = useRef(0),
    jump = useRef(true),
    version = useRef(0);
  const itemsRef = useRef(items);
  const scrollOnCommit = useRef<null | "bottom" | number>(null);
  useLayoutEffect(() => {
    const el = list.current,
      position = scrollOnCommit.current;
    if (!el || position === null) return;
    scrollOnCommit.current = null;
    if (position === "bottom") el.scrollTop = el.scrollHeight;
    else el.scrollTop += el.scrollHeight - position;
  }, [items]);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  const latest = items.at(-1)?.id;
  const query = "?" + new URLSearchParams({ q, mode });
  const current = mode === "" && !q;
  const queue = useSyncExternalStore(subscribe, snapshot, snapshot);
  const local = current
    ? queue.filter((x) => x.key === key && !matched(x, items))
    : [];
  useEffect(() => {
    if (!current || !items.length) return;
    const next = outgoing.filter((x) => x.key !== key || !matched(x, items));
    if (next.length !== outgoing.length) publish(next);
  }, [key, current, items, queue]);

  const loadPage = useCallback(
    async (before?: number) => {
      const token = ++version.current;
      try {
        const page = await apiJson<{
          items: Message[];
          more: boolean;
          receipts?: { staffId: string; last: number }[];
        }>(
          root + path + "/posts" + query + (before ? "&before=" + before : ""),
          { timeoutMs: 15000 },
        );
        if (token !== version.current) return;
        setReceipts(page.receipts || []);
        const el = list.current,
          h = el?.scrollHeight || 0;
        if (before) {
          put((old) => [...page.items, ...old]);
          scrollOnCommit.current = h;
          setMore(page.more);
        } else {
          const stick =
            jump.current ||
            !el ||
            el.scrollHeight - el.clientHeight - el.scrollTop < 65;
          put((old) => {
            const first = page.items[0]?.id;
            if (!first || !page.more || !old.some((x) => x.id === first))
              return page.items;
            return [...old.filter((x) => x.id < first), ...page.items];
          });
          setMore(
            (old) =>
              page.more &&
              (old ||
                !itemsRef.current.some((x) => x.id === page.items[0]?.id)),
          );
          scrollOnCommit.current = stick ? "bottom" : null;
          jump.current = false;
        }
      } catch (e) {
        if (token === version.current) {
          fail((e as Error).message);
          if (!/fetch|network|abort|timeout/i.test((e as Error).message)) {
            put([]);
            setMore(false);
          }
        }
      } finally {
        if (token === version.current) load(false);
      }
    },
    [path, query, current],
  );
  useEffect(() => {
    put([]);
    load(true);
    jump.current = true;
    return () => {
      version.current++;
    };
  }, [query]);
  // A live signal contains only the room ID. Fetch content through the
  // authenticated posts endpoint in parallel with the room list.
  const fast = useRef(0);
  useEffect(() => {
    fast.current = 0;
    let busy = false,
      again = false,
      disposed = false;
    async function run() {
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      do {
        again = false;
        await loadPage();
      } while (!disposed && again);
      busy = false;
    }
    const signal = (e: Event) => {
      if ((e as CustomEvent).detail !== r.id || q) return;
      fast.current = Date.now();
      void run();
    };
    window.addEventListener("chat:room", signal);
    return () => {
      disposed = true;
      window.removeEventListener("chat:room", signal);
    };
  }, [r.id, loadPage, q]);
  useEffect(() => {
    if (!q) {
      if (Date.now() - fast.current > 750) void loadPage();
      return;
    }
    const timer = setTimeout(() => void loadPage(), 250);
    return () => clearTimeout(timer);
  }, [loadPage, q, r.revision, data]);
  useEffect(() => {
    const el = list.current;
    function mark() {
      if (
        passive ||
        !latest ||
        !current ||
        !el?.clientHeight ||
        document.hidden ||
        !document.hasFocus() ||
        el.scrollHeight - el.clientHeight - el.scrollTop > 35 ||
        read.current >= latest
      )
        return;
      read.current = latest;
      void post(path + "/read", { last: latest })
        .then(refreshAll)
        .catch(() => {
          read.current = 0;
        });
    }
    const t = setTimeout(mark, 180);
    el?.addEventListener("scroll", mark);
    window.addEventListener("focus", mark);
    document.addEventListener("visibilitychange", mark);
    return () => {
      clearTimeout(t);
      el?.removeEventListener("scroll", mark);
      window.removeEventListener("focus", mark);
      document.removeEventListener("visibilitychange", mark);
    };
  }, [latest, current, path, data, passive]);
  function changed(v: string) {
    if (v && Date.now() - typingAt.current > 3500) {
      typingAt.current = Date.now();
      void post(path + "/typing", {}).catch(() => {});
    }
    type(v);
    drafts.set(key, v);
  }
  const [menu, show] = useState(""),
    [target, focus] = useState<Message>(),
    [editing, setEdit] = useState(""),
    [typing, setTyping] = useState(false),
    [files, setFiles] = useState<File[]>([]),
    [recording, record] = useState(false),
    [searching, setSearching] = useState(false),
    [far, setFar] = useState(false),
    [notice, tell] = useState("");
  const recorder = useRef<MediaRecorder | null>(null),
    typingAt = useRef(0),
    live = useRef(true),
    notes = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    picker = useRef<HTMLInputElement>(null),
    images = useRef<HTMLInputElement>(null),
    lock = useRef(false);
  const readers = (id: number) =>
    receipts.filter((x) => x.last >= id).map((x) => x.staffId);
  const name = (id: string) =>
    data.people.find((x) => x.id === id)?.name || "Tài khoản cũ";
  const personIds = (
    r.members.length
      ? data.people.filter((p) => r.members.includes(p.id))
      : data.people
  ).filter((p) => p.id !== data.me);
  const mention = body.match(/(?:^|\s)@([^@\s]{0,30})$/);
  const selectedMessage = items.find((x) => x.id === target?.id);
  const canDelete = (m: Message) =>
    data.admin &&
    m.author !== "system:chat" &&
    !m.card?.shiftReport &&
    !(r.kind === "finance" && m.card?.title);
  const [marked, mark] = useState<number[] | null>(null);
  const [review, confirmBatch] = useState<Message[] | null>(null);
  const [deleting, busyDelete] = useState(false);
  const selecting = data.admin && marked !== null;
  const eligible = selecting ? items.filter(canDelete) : [];
  const chosen = eligible.filter((x) => marked?.includes(x.id));
  const pageIds = eligible.slice(0, 100).map((x) => x.id);
  useEffect(() => {
    mark(null);
    confirmBatch(null);
  }, [query, data.admin]);
  function startSelection(id?: number) {
    show("");
    focus(undefined);
    mark(id ? [id] : []);
    fail("");
  }
  function toggleOne(id: number) {
    if (deleting) return;
    if (chosen.some((x) => x.id === id))
      mark(chosen.filter((x) => x.id !== id).map((x) => x.id));
    else if (chosen.length >= 100) toast("Mỗi lần chọn tối đa 100 tin.");
    else mark([...chosen.map((x) => x.id), id]);
  }
  async function removeBatch() {
    if (!review?.length || !data.admin || deleting) return;
    const ids = review.map((x) => x.id);
    busyDelete(true);
    fail("");
    try {
      const result = await post(path + "/change", {
        action: "deleteMany",
        ids,
        value: true,
      });
      if (!result?.deleted) throw Error("Chưa nhận được xác nhận xóa.");
      for (const id of ids)
        window.dispatchEvent(
          new CustomEvent("chat:deleted", { detail: { room: r.id, id } }),
        );
      mark(null);
      refreshAll();
      if (result.cleanupFailed)
        fail("Đã xóa tin nhưng chưa dọn hết tệp trên R2.");
      else toast("Đã xóa " + result.count + " tin nhắn");
    } catch (err) {
      fail((err as Error).message || "Không thể xóa tin nhắn.");
    } finally {
      confirmBatch(null);
      busyDelete(false);
    }
  }
  useEffect(() => {
    function deleted(event: Event) {
      const detail = (event as CustomEvent<{ room: string; id: number }>)
        .detail;
      if (detail.room !== r.id) return;
      const id = detail.id;
      mark((old) => (old?.includes(id) ? old.filter((n) => n !== id) : old));
      put((old) =>
        old
          .filter((m) => m.id !== id)
          .map((m) => (m.reply === id ? { ...m, quote: undefined } : m)),
      );
      quote((old) => (old?.id === id ? undefined : old));
      if (target?.id === id) {
        show("");
        focus(undefined);
        setEdit("");
      }
      const rest = outgoing.filter((x) => x.key !== key || x.savedId !== id);
      if (rest.length !== outgoing.length) publish(rest);
    }
    window.addEventListener("chat:deleted", deleted);
    return () => window.removeEventListener("chat:deleted", deleted);
  }, [r.id, key, target?.id]);
  function toast(s: string) {
    tell(s);
    clearTimeout(notes.current);
    notes.current = setTimeout(() => tell(""), 2200);
  }
  useEffect(() => {
    live.current = true;
    let timer: ReturnType<typeof setTimeout>;
    const event = (e: Event) => {
      if ((e as CustomEvent).detail === r.id) {
        setTyping(true);
        clearTimeout(timer);
        timer = setTimeout(() => setTyping(false), 4500);
      }
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        show("");
        quote(undefined);
      }
    };
    window.addEventListener("ops:typing", event);
    window.addEventListener("keydown", esc);
    return () => {
      live.current = false;
      clearTimeout(timer);
      clearTimeout(notes.current);
      window.removeEventListener("ops:typing", event);
      window.removeEventListener("keydown", esc);
      recorder.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, [r.id]);
  useEffect(() => {
    if (input.current) {
      input.current.style.height = "auto";
      input.current.style.height =
        Math.min(input.current.scrollHeight, 120) + "px";
    }
  }, [body]);
  function add(fs: File[]) {
    if (!fs.length || lock.current) return;
    if (
      fs.length + files.length > 8 ||
      fs.some(
        (f) =>
          !f.size ||
          f.size > 25 * 1024 * 1024 ||
          !/[.](png|jpe?g|webp|pdf|xlsx?|docx|mp4|mov|webm|m4a|mp3)$/i.test(
            f.name,
          ),
      )
    ) {
      fail(
        "Tối đa 8 tệp, mỗi tệp 25 MB. Hỗ trợ ảnh JPG, PNG, WebP, PDF, Word, Excel, MP4, MOV, WebM, M4A, MP3.",
      );
      return;
    }

    setFiles((old) => [...old, ...fs]);
    show("");
  }
  async function voice() {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      fail("Trình duyệt chưa hỗ trợ ghi âm.");
      return;
    }
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!live.current || recorder.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const mimeType = ["audio/webm", "audio/mp4"].find((m) =>
        MediaRecorder.isTypeSupported(m),
      );
      if (!mimeType) throw Error();
      const rec = new MediaRecorder(stream, { mimeType });
      recorder.current = rec;
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      const timer = setTimeout(() => {
        if (rec.state === "recording") rec.stop();
      }, 120000);
      rec.onstop = () => {
        clearTimeout(timer);
        rec.stream.getTracks().forEach((t) => t.stop());
        recorder.current = null;
        if (live.current) {
          record(false);
          add([
            new File(
              chunks,
              "Ghi-am-" +
                Date.now() +
                (mimeType === "audio/webm" ? ".webm" : ".m4a"),
              { type: mimeType },
            ),
          ]);
        }
      };
      rec.start();
      record(true);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      recorder.current = null;
      record(false);
      fail("Không ghi được âm thanh. Kiểm tra quyền micro.");
    }
  }
  function send(quick = false) {
    const text = quick ? "👍" : body.trim();
    if (recording || lock.current || (!text && !files.length && !ref)) return;
    if (
      task &&
      (!assignee ||
        !due ||
        !text ||
        !Number.isFinite(Date.parse(due + ":00+07:00")))
    ) {
      fail("Chọn người nhận, nhập việc và thời hạn.");
      return;
    }
    const batch: Outgoing[] = (files.length ? files : [undefined]).map(
      (file, i) => {
        const payload = new FormData(),
          nonce = crypto.randomUUID();
        payload.set("nonce", nonce);
        payload.set("expectedAuthor", data.me);
        if (!i) {
          payload.set("body", text);
          payload.set("ref", ref);
          if (reply) payload.set("reply", String(reply.id));
          if (task) {
            payload.set("assignee", assignee);
            payload.set("due", new Date(due + ":00+07:00").toISOString());
          }
        }
        if (file) payload.set("file", file);
        return {
          key,
          path,
          payload,
          nonce,
          text: i ? "" : text || ref,
          filename: file?.name,
          quote:
            !i && reply
              ? reply.name + " · " + reply.body.slice(0, 140)
              : undefined,
        };
      },
    );
    lock.current = true;
    queueMicrotask(() => {
      lock.current = false;
    });
    publish([...outgoing, ...batch]);
    fail("");
    show("");
    changed("");
    quote(undefined);
    share("");
    assign(false);
    who("");
    when("");
    filter("");
    search("");
    setSearching(false);
    setFiles([]);
    jump.current = true;
    input.current?.focus();
    requestAnimationFrame(() => {
      if (list.current) list.current.scrollTop = list.current.scrollHeight;
    });
    void flush(key);
  }
  async function update(id: number, action: string, value: boolean | string) {
    show("");
    try {
      const result = await post(path + "/change", { id, action, value });
      if (action === "delete") {
        window.dispatchEvent(
          new CustomEvent("chat:deleted", { detail: { room: r.id, id } }),
        );
        toast(
          result.cleanupFailed
            ? "Đã xóa tin. Chưa xóa được tệp trên R2."
            : "Đã xóa tin nhắn cho mọi người",
        );
        refreshAll();
        return;
      }
      put((old) =>
        old.map((x) =>
          x.id === id
            ? { ...x, ...result }
            : action === "recall" &&
                x.quote &&
                (x as Message & { reply: number }).reply === id
              ? { ...x, quote: undefined }
              : x,
        ),
      );
      refreshAll();
    } catch (e) {
      fail((e as Error).message);
    }
  }
  async function download(id: number) {
    try {
      const x = await apiJson(root + path + "/file/" + id);
      window.location.assign(x.url);
    } catch (e) {
      fail((e as Error).message);
    }
  }
  function answer(m: Message) {
    quote(m);

    show("");
    input.current?.focus();
  }
  function setMode(v: string) {
    filter(v === mode ? "" : v);
    show("");
  }
  const quick = !body.trim() && !files.length && !ref && !task;
  const actions = [
    ["pin", "Đã ghim"],
    ["task", "Công việc"],
    ["files", "Ảnh và tệp"],
    ...(r.kind === "finance" ? [["my-shifts", "Báo cáo của tôi"]] : []),
  ];
  const canForward = (m: Message) =>
    !m.card &&
    !m.filename &&
    !m.assignee &&
    !["finance", "stock", "orders", "notice"].includes(r.kind);
  const ack = (m: Message) => m.meta?.ack || [];
  const handleReaction = (m: Message, emoji: string) =>
    update(m.id, "react", emoji);
  const showActions = (m: Message) => {
    focus(m);
    show("actions");
  };
  const memberLabel =
    r.kind === "notice"
      ? "Chỉ Admin đăng thông báo"
      : r.kind === "dm"
        ? "Tin nhắn riêng"
        : r.kind === "group"
          ? r.members.length + " thành viên"
          : r.kind === "branch"
            ? "Trao đổi chi nhánh"
            : r.branch
              ? "Kênh chi nhánh"
              : types[r.kind];
  return (
    <>
      <header className="flex min-h-16 items-center gap-2 border-b border-neutral-100 px-3 py-2 sm:px-5">
        {shiftForm &&
          r.kind === "finance" &&
          r.send &&
          createPortal(
            <ShiftForm
              admin={data.admin}
              branch={r.title}
              name={data.people.find((x) => x.id === data.me)?.name || ""}
              me={data.me}
              room={r.id}
              close={() => setShiftForm(false)}
              sent={() => {
                setShiftForm(false);
                filter("");
                search("");
                setSearching(false);
                jump.current = true;
                refreshAll();
                toast("Đã gửi báo cáo ca");
              }}
            />,
            document.body,
          )}
        <button
          className={compact ? "p-1" : "sm:hidden"}
          onClick={back}
          aria-label="Quay lại"
        >
          <ArrowLeft size={19} />
        </button>
        <Face name={r.title} kind={r.kind} />
        <button
          onClick={() => show("info")}
          className="min-w-0 flex-1 text-left"
        >
          <strong className="block truncate text-[15px] tracking-tight">
            {r.kind === "branch" ? r.branch : r.title}
          </strong>
          <span
            className={
              "block truncate text-xs " +
              (typing ? "text-blue-600" : "text-neutral-500")
            }
          >
            {typing ? "Đang nhập…" : memberLabel}
          </span>
        </button>
        <button
          className={btn}
          title="Tìm tin nhắn"
          onClick={() => {
            setSearching(!searching);
            search("");
          }}
        >
          <Search size={18} />
        </button>
        <button
          className={
            compact
              ? "hidden"
              : "hidden items-center rounded-lg p-2 hover:bg-neutral-100 sm:inline-flex"
          }
          title="Đã ghim"
          onClick={() => setMode("pin")}
        >
          <Pin size={18} className={mode === "pin" ? "text-blue-600" : ""} />
        </button>
        <button
          className={
            compact
              ? "hidden"
              : "hidden items-center rounded-lg p-2 hover:bg-neutral-100 sm:inline-flex"
          }
          title="Công việc"
          onClick={() => setMode("task")}
        >
          <ClipboardList size={18} />
        </button>
        <button
          className={btn}
          title="Thông tin cuộc trò chuyện"
          onClick={() => show("info")}
        >
          <Info size={19} />
        </button>
      </header>
      {r.kind === "finance" && (
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-neutral-100 bg-white px-3 py-2 text-xs">
          {r.send && (
            <button
              type="button"
              onClick={() => setShiftForm(true)}
              className="inline-flex min-h-10 flex-1 items-center justify-center gap-1 rounded-xl bg-blue-600 px-2 py-2 font-semibold text-white sm:flex-none sm:px-3"
            >
              <ClipboardList size={16} />
              Báo cáo ca
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              search("");
              setSearching(false);
              setMode("my-shifts");
            }}
            className={
              "min-h-10 flex-1 rounded-xl px-2 py-2 font-semibold sm:flex-none sm:px-3 " +
              (mode === "my-shifts"
                ? "bg-blue-100 text-blue-800"
                : "bg-neutral-100 text-neutral-700")
            }
          >
            Báo cáo của tôi
          </button>
          {data.admin && (
            <button
              type="button"
              onClick={() => setLedger(true)}
              className="min-h-10 flex-1 rounded-xl border border-black/10 bg-white px-2 py-2 font-semibold text-blue-700 shadow-sm sm:ml-auto sm:flex-none sm:px-3"
            >
              Sổ sách
            </button>
          )}
          {data.admin &&
            ledger &&
            createPortal(
              <ShiftLedger current={r.id} close={() => setLedger(false)} />,
              document.body,
            )}
        </div>
      )}
      {(searching || mode) && (
        <div className="flex items-center gap-2 border-b border-neutral-100 px-4 py-2 text-xs text-blue-700">
          {mode && <strong>{actions.find((a) => a[0] === mode)?.[1]}</strong>}
          {searching && (
            <input
              autoFocus
              type="search"
              className={field + " flex-1 text-neutral-900"}
              placeholder="Tìm nội dung trong kênh…"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          )}
          <button
            className="ml-auto"
            onClick={() => {
              filter("");
              search("");
              setSearching(false);
            }}
          >
            Đóng ×
          </button>
        </div>
      )}
      {selecting && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-y border-blue-100 bg-blue-50 px-3 py-2 text-xs">
          <b className="text-blue-900">Đã chọn {chosen.length}/100</b>
          <button
            className="font-semibold text-blue-700"
            disabled={deleting || !eligible.length}
            onClick={() => mark(chosen.length ? [] : pageIds)}
          >
            {chosen.length
              ? "Bỏ chọn tất cả"
              : eligible.length > 100
                ? "Chọn 100 tin đầu"
                : "Chọn tất cả tin đã tải"}
          </button>
          <button
            className="px-1 py-1"
            disabled={deleting}
            onClick={() => mark(null)}
          >
            Hủy
          </button>
        </div>
      )}
      <div
        ref={list}
        className="min-h-0 flex-1 overflow-y-auto px-3 py-4 [overflow-anchor:none] sm:px-6"
        onScroll={(e) => {
          const x = e.currentTarget;
          setFar(x.scrollHeight - x.scrollTop - x.clientHeight > 200);
        }}
      >
        {more && items.length > 0 && (
          <button
            className={btn + " w-full text-blue-700"}
            onClick={() => loadPage(items[0].id)}
          >
            Tải tin trước
          </button>
        )}
        {!items.length && !local.length && (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <Face name={r.title} kind={r.kind} />
            <b className="text-base">{r.title}</b>
            <span className="text-neutral-500">
              {loading
                ? "Đang tải…"
                : !current
                  ? "Không có kết quả."
                  : r.kind === "notice"
                    ? "Các thông báo của Admin sẽ xuất hiện tại đây."
                    : r.kind === "finance"
                      ? "Chọn Báo cáo ca để gửi sổ sách và ảnh tiền."
                      : "Bắt đầu cuộc trò chuyện bằng tin nhắn đầu tiên."}
            </span>
          </div>
        )}
        {items.map((m, i) => {
          const own = m.author === data.me,
            prev = items[i - 1],
            first = !prev || day(prev.created) !== day(m.created),
            grouped =
              !first &&
              prev.author === m.author &&
              Date.parse(m.created) - Date.parse(prev.created) < 180000;
          const votes = Object.entries(m.meta?.reactions || {});
          const menuButton = (
            <button
              aria-label="Thao tác tin nhắn"
              onClick={() => showActions(m)}
              className={
                btn +
                " text-neutral-500 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
              }
            >
              <Ellipsis size={17} />
            </button>
          );
          return (
            <div key={m.id}>
              {first && (
                <div className="my-4 text-center text-[11px] font-medium text-neutral-500">
                  {day(m.created) === day(new Date().toISOString())
                    ? "Hôm nay"
                    : day(m.created)}
                </div>
              )}
              <article
                className={
                  (selecting
                    ? "group relative flex gap-2 rounded-xl py-1 pl-8 " +
                      (marked?.includes(m.id) ? "bg-blue-50 " : "")
                    : "group flex gap-2 ") +
                  (grouped ? "mt-1 " : "mt-4 ") +
                  (own ? "flex-row-reverse" : "")
                }
              >
                {selecting && (
                  <button
                    role="checkbox"
                    aria-checked={!!marked?.includes(m.id)}
                    aria-label={
                      "Chọn tin của " + m.name + " · " + m.body.slice(0, 60)
                    }
                    disabled={!canDelete(m) || deleting}
                    title={canDelete(m) ? "Chọn tin" : "Báo cáo được bảo vệ"}
                    className="absolute inset-0 z-10 flex items-center pl-1 text-left"
                    onClick={() => toggleOne(m.id)}
                  >
                    <span
                      className={
                        "grid size-5 place-items-center rounded-full border text-xs " +
                        (!canDelete(m)
                          ? "bg-neutral-100 text-neutral-500"
                          : marked?.includes(m.id)
                            ? "border-blue-600 bg-blue-600 text-white"
                            : "border-neutral-400 bg-white")
                      }
                    >
                      {!canDelete(m) ? "–" : marked?.includes(m.id) ? "✓" : ""}
                    </span>
                  </button>
                )}
                {!own && (
                  <div className="w-7 shrink-0">
                    {!grouped && <Face name={m.name} small />}
                  </div>
                )}
                <div
                  className={
                    "flex min-w-0 max-w-[78%] flex-col sm:max-w-[68%] " +
                    (own ? "items-end" : "items-start")
                  }
                >
                  {!grouped && (
                    <div className="mb-1 flex items-center gap-2 px-1 text-[11px] text-neutral-500">
                      {!own && <b className="text-neutral-700">{m.name}</b>}
                      {clock(m.created)}
                    </div>
                  )}
                  <div
                    onDoubleClick={() => {
                      if (r.send && !m.meta?.removed && !m.filename)
                        void handleReaction(m, "❤️");
                    }}
                    title={stamp(m.created)}
                    className={
                      "max-w-full whitespace-pre-wrap rounded-[19px] px-3.5 py-2 text-[14px] leading-[1.45] [overflow-wrap:anywhere] " +
                      (m.meta?.removed
                        ? "border border-neutral-200 italic text-neutral-400"
                        : own
                          ? "bg-[#1769de] text-white"
                          : "bg-[#f0f2f5] text-neutral-900")
                    }
                  >
                    {m.pinned && <Pin className="mr-1 inline" size={13} />}
                    {m.quote && (
                      <blockquote className="mb-1.5 line-clamp-3 border-l-2 border-current pl-2 text-xs opacity-80">
                        {m.quote.name} · {m.quote.body.slice(0, 140)}
                      </blockquote>
                    )}
                    {m.body !== m.card?.title && m.body !== m.filename && (
                      <TextBody body={m.body} />
                    )}
                    {m.card && (
                      <div className="my-1 rounded-lg border border-neutral-200 bg-white text-neutral-900 p-3 tabular-nums">
                        <b>{m.card.title}</b>
                        {m.card.shiftReport && (
                          <ShiftSummary
                            d={m.card.shiftReport}
                            author={m.name}
                          />
                        )}
                        <p>{m.card.detail}</p>
                        {m.card.lines?.map((line, i) => (
                          <div
                            key={i}
                            className="mt-2 border-t border-neutral-200 pt-2"
                          >
                            <strong>{line.label}</strong>
                            {[
                              ["Thu", line.receipt],
                              ["Chi", line.payment],
                              ["Cuối kỳ", line.closing],
                              ["Lệch", line.diff],
                            ].map(([k, v]) => (
                              <div
                                key={k}
                                className="flex justify-between gap-6"
                              >
                                <span>{k}</span>
                                <span>{money(v)}</span>
                              </div>
                            ))}
                          </div>
                        ))}
                        {m.card.transfer && (
                          <Link
                            className="text-blue-700"
                            href={
                              "/control/stock-transfers?transferId=" +
                              encodeURIComponent(m.card.transfer)
                            }
                          >
                            Xem phiếu ↗
                          </Link>
                        )}
                        {m.card.lines && (
                          <Link className="text-blue-700" href="/finance/daily">
                            Mở sổ quỹ ↗
                          </Link>
                        )}
                      </div>
                    )}

                    {m.filename && (
                      <Media
                        id={m.id}
                        path={path}
                        filename={m.filename}
                        download={() => download(m.id)}
                      />
                    )}
                    {m.assignee && (
                      <div className="mt-2 border-t border-neutral-300 pt-2 text-xs">
                        <b>
                          {data.people.find((x) => x.id === m.assignee)?.name ||
                            "Tài khoản cũ"}
                        </b>{" "}
                        · {stamp(m.due!)} ·{" "}
                        {m.done
                          ? "Đã xong"
                          : Date.parse(m.due!) < Date.now()
                            ? "Quá hạn"
                            : "Chờ xử lý"}{" "}
                        {(own || data.admin || m.assignee === data.me) && (
                          <button
                            className="ml-1 font-semibold underline underline-offset-2"
                            onClick={() => update(m.id, "done", !m.done)}
                          >
                            {m.done ? "Mở lại" : "Hoàn thành"}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  {!!votes.length && (
                    <button
                      title={votes
                        .map(([k, v]) => name(k) + " " + v)
                        .join(", ")}
                      className="relative -mt-1.5 flex items-center rounded-full border border-neutral-200 bg-white px-1.5 py-0.5 text-xs shadow-sm"
                      onClick={() => showActions(m)}
                    >
                      {[...new Set(votes.map((x) => x[1]))].join("")}
                      {votes.length > 1 ? " " + votes.length : ""}
                    </button>
                  )}
                  {r.kind === "notice" && !own && (
                    <button
                      className="mt-1 text-xs font-semibold text-blue-700"
                      disabled={ack(m).includes(data.me)}
                      onClick={() => update(m.id, "ack", true)}
                    >
                      {ack(m).includes(data.me)
                        ? "✓ Đã xác nhận"
                        : "Xác nhận đã đọc"}
                    </button>
                  )}
                  {r.kind === "notice" && data.admin && (
                    <button
                      className="mt-1 text-xs text-neutral-500"
                      onClick={() => {
                        focus(m);
                        show("seen");
                      }}
                    >
                      Đã xác nhận · {ack(m).length}
                    </button>
                  )}
                  <div className="flex gap-2 text-[10px] text-neutral-500">
                    {m.meta?.edited && <span>Đã sửa</span>}
                    {own &&
                      !m.meta?.removed &&
                      (i === items.length - 1 ||
                        (!items[i + 1]?.seen && m.seen > 0)) && (
                        <button
                          onClick={() => {
                            focus(m);
                            show("seen");
                          }}
                        >
                          {m.seen ? (
                            <>
                              <CheckCheck
                                size={12}
                                className="inline text-blue-600"
                              />{" "}
                              Đã đọc · {m.seen}
                            </>
                          ) : (
                            "Đã gửi"
                          )}
                        </button>
                      )}
                  </div>
                </div>
                {!selecting && (!m.meta?.removed || canDelete(m)) && (
                  <div
                    className={
                      "flex items-center self-center " +
                      (own ? "flex-row-reverse" : "")
                    }
                  >
                    {menuButton}
                    {r.send && !m.meta?.removed && (
                      <button
                        title="Trả lời"
                        onClick={() => answer(m)}
                        className="hidden text-neutral-500 opacity-0 group-hover:opacity-100 sm:block"
                      >
                        <Reply size={15} />
                      </button>
                    )}
                  </div>
                )}
              </article>
            </div>
          );
        })}
        {local.map((x) => (
          <div key={x.nonce} className="mt-2 flex flex-col items-end">
            <div className="max-w-[78%] whitespace-pre-wrap rounded-[19px] bg-[#1769de] px-3.5 py-2 text-[14px] leading-[1.45] text-white [overflow-wrap:anywhere] sm:max-w-[68%]">
              {x.quote && (
                <blockquote className="mb-1 line-clamp-2 border-l-2 pl-2 text-xs opacity-80">
                  {x.quote}
                </blockquote>
              )}
              {x.text && <TextBody body={x.text} />}
              {x.filename && (
                <div>
                  <Paperclip size={14} className="inline" /> {x.filename}
                </div>
              )}
            </div>
            {x.error ? (
              <div className="flex max-w-full flex-wrap items-center gap-2 text-xs text-red-700">
                <span title={x.error}>
                  Chưa gửi được · {x.error.slice(0, 100)}
                </span>
                {r.send && (
                  <button
                    className={btn}
                    type="button"
                    onClick={() => {
                      patchLocal(x.nonce, { error: undefined });
                      void flush(key);
                    }}
                  >
                    Gửi lại
                  </button>
                )}
                <button
                  type="button"
                  className={btn}
                  onClick={() => removeLocal(x.nonce)}
                >
                  Bỏ
                </button>
              </div>
            ) : (
              <span className="text-[10px] text-neutral-500">
                {x.savedId ? "Đã gửi" : "Đang gửi…"}
              </span>
            )}
          </div>
        ))}
      </div>
      {far && (
        <button
          className="absolute bottom-24 left-1/2 rounded-full border border-neutral-100 bg-white p-2 text-blue-600 shadow-md"
          title="Tin mới nhất"
          onClick={() => {
            if (list.current)
              list.current.scrollTop = list.current.scrollHeight;
          }}
        >
          <ArrowDown size={18} />
        </button>
      )}
      {notice && (
        <div className="absolute left-1/2 top-20 z-20 -translate-x-1/2 rounded-full bg-neutral-900 px-4 py-2 text-white">
          {notice}
        </div>
      )}
      {error && (
        <button className="bg-red-50 p-2 text-red-800" onClick={() => fail("")}>
          {error} ×
        </button>
      )}
      {selecting ? (
        <div className="shrink-0 border-t border-neutral-200 bg-white p-2">
          <button
            className="w-full rounded-xl bg-red-600 py-2.5 text-sm font-semibold text-white disabled:bg-neutral-200 disabled:text-neutral-500"
            disabled={!chosen.length || deleting}
            onClick={() => confirmBatch(chosen)}
          >
            Xóa {chosen.length} tin đã chọn
          </button>
        </div>
      ) : r.send ? (
        <fieldset
          className="relative min-w-0 border-t border-neutral-100 bg-white p-2 sm:px-4 sm:py-3"

          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            add(Array.from(e.dataTransfer.files));
          }}
        >
          {reply && (
            <button
              className="mb-2 block w-full truncate border-l-2 border-blue-500 pl-2 text-left text-xs text-blue-700"
              onClick={() => {
                quote(undefined);
              }}
            >
              × Trả lời {reply.name} · {reply.body}
            </button>
          )}
          {files.length > 0 && (
            <div className="flex gap-1 overflow-x-auto pb-2">
              {files.map((f, i) => (
                <button
                  key={i}
                  className="max-w-52 shrink-0 truncate rounded-lg bg-blue-50 p-2 text-xs text-blue-800"
                  onClick={() => {
                    setFiles(files.filter((_, n) => n !== i));
                  }}
                >
                  × {f.name}
                </button>
              ))}
            </div>
          )}
          {task && (
            <div className="flex flex-wrap gap-2 py-1">
              <select
                className={field}
                value={assignee}
                onChange={(e) => who(e.target.value)}
              >
                <option value="">Giao cho…</option>
                {[
                  ...personIds,
                  ...data.people.filter((p) => p.id === data.me),
                ].map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <input
                title="Hạn giờ Việt Nam"
                className={field}
                type="datetime-local"
                value={due}
                onChange={(e) => when(e.target.value)}
              />
              <button
                onClick={() => {
                  assign(false);
                }}
              >
                Hủy
              </button>
            </div>
          )}
          {mention && (
            <div className="absolute bottom-full left-4 z-10 max-h-44 overflow-auto rounded-xl border border-neutral-100 bg-white p-1 shadow-xl">
              {personIds
                .filter((p) => vn(p.name).includes(vn(mention[1])))
                .slice(0, 10)
                .map((p) => (
                  <button
                    className="block w-full p-2 text-left hover:bg-neutral-100"
                    key={p.id}
                    onClick={() => {
                      changed(
                        body.slice(0, body.lastIndexOf("@")) +
                          "@" +
                          p.name +
                          " ",
                      );
                      input.current?.focus();
                    }}
                  >
                    {p.name}
                  </button>
                ))}
            </div>
          )}
          {r.kind === "finance" && (
            <details className="mb-1 px-2 text-xs text-neutral-600">
              <summary className="cursor-pointer py-1 font-medium">
                {ref ? "Sổ đã chốt · " + ref : "Đính kèm sổ đã chốt theo ngày"}
              </summary>
              <label>
                Ngày chốt{" "}
                <input
                  aria-label="Ngày chốt"
                  type="date"
                  value={ref}
                  className="rounded-md bg-neutral-100 px-2 py-1"
                  onChange={(e) => share(e.target.value)}
                />
              </label>
              {ref && (
                <button type="button" onClick={() => share("")}>
                  Bỏ
                </button>
              )}
            </details>
          )}
          {["orders", "stock"].includes(r.kind) && (
            <div className="mb-1 flex flex-wrap items-center gap-2 px-1 text-xs text-neutral-600">
              <label className="flex items-center gap-1">
                <FileText size={14} />
                {r.kind === "orders" ? "Gửi đơn hàng" : "Gửi phiếu chuyển"}
                <input
                  type="text"
                  className="min-w-0 rounded-md bg-neutral-100 px-2 py-1"
                  value={ref}
                  onChange={(e) => share(e.target.value)}
                  placeholder="Nhập mã…"
                />
              </label>
            </div>
          )}
          <div className="flex items-end gap-1 text-blue-600">
            <input
              type="file"
              multiple
              hidden
              ref={picker}
              accept=".png,.jpg,.jpeg,.webp,.pdf,.xls,.xlsx,.docx,.mp4,.mov,.webm,.mp3,.m4a"
              onChange={(e) => {
                add(Array.from(e.target.files || []));
                e.target.value = "";
              }}
            />
            <input
              type="file"
              multiple
              hidden
              ref={images}
              accept="image/png,image/jpeg,image/webp,video/mp4"
              onChange={(e) => {
                add(Array.from(e.target.files || []));
                e.target.value = "";
              }}
            />
            <button
              className={btn}
              title="Đính kèm và giao việc"
              onClick={() => show("tools")}
            >
              <Plus size={20} className="rounded-full bg-blue-600 text-white" />
            </button>
            <button
              className={
                "hidden items-center rounded-lg p-2 hover:bg-neutral-100 sm:inline-flex"
              }
              title="Ảnh hoặc video"
              onClick={() => images.current?.click()}
            >
              <ImageIcon size={20} />
            </button>
            <button
              className={btn + (recording ? " animate-pulse text-red-600" : "")}
              title="Ghi âm"
              onClick={voice}
            >
              {recording ? "Dừng" : <Mic size={19} />}
            </button>
            <div className="flex min-w-0 flex-1 items-end rounded-[21px] bg-[#f1f3f6] px-1">
              <textarea
                rows={1}
                ref={input}
                className="min-w-0 flex-1 resize-none bg-transparent py-2.5 pl-3 text-[16px] leading-5 text-neutral-900 outline-none sm:text-sm"
                placeholder="Nhập tin nhắn…"
                value={body}
                maxLength={6000}
                onChange={(e) => changed(e.target.value)}
                onPaste={(e) => {
                  const fs = Array.from(e.clipboardData.files);
                  if (fs.length) {
                    e.preventDefault();
                    add(fs);
                  }
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    void send();
                  }
                }}
              />
              <button
                className={btn}
                title="Biểu tượng cảm xúc"
                onClick={() => show("emoji")}
              >
                <Smile size={20} />
              </button>
            </div>
            <button
              className={btn}
              title={quick ? "Gửi thích" : "Gửi"}
              aria-label="Gửi"
              disabled={recording}
              onClick={() => send(quick)}
            >
              {quick ? (
                <ThumbsUp size={21} fill="currentColor" />
              ) : (
                <Send size={21} />
              )}
            </button>
          </div>
        </fieldset>
      ) : (
        <p className="border-t border-neutral-100 p-3 text-center text-neutral-500">
          Chỉ Admin được đăng thông báo hoặc tài khoản của bạn chỉ có quyền xem.
        </p>
      )}
      {review &&
        data.admin &&
        createPortal(
          <div className="fixed inset-0 z-[10500] flex items-center justify-center bg-black/30 p-3">
            <div
              role="alertdialog"
              aria-label="Xác nhận xóa nhiều tin"
              className="flex max-h-[85dvh] w-full max-w-sm flex-col gap-3 rounded-3xl bg-white p-5 text-sm text-neutral-900 shadow-xl"
            >
              <strong className="text-base">
                Xóa {review.length} tin cho mọi người?
              </strong>
              <p className="break-words">
                {r.title} · {new Set(review.map((x) => x.author)).size} người
                gửi
              </p>
              <div className="min-h-0 overflow-y-auto rounded-xl bg-neutral-50 p-3">
                {review.map((x) => (
                  <div
                    key={x.id}
                    className="border-b border-neutral-200 py-1.5 last:border-0"
                  >
                    <b>{x.name}</b> · {stamp(x.created)}
                    <p className="line-clamp-2 break-words">
                      {x.body || x.filename}
                    </p>
                  </div>
                ))}
              </div>
              <p className="text-xs text-neutral-600">
                Tin và tệp đính kèm sẽ bị xóa khỏi phòng này. Không thể hoàn
                tác. Bản đã tải về hoặc chuyển tiếp vẫn còn.
              </p>
              <div className="flex gap-2">
                <button
                  autoFocus
                  disabled={deleting}
                  className="flex-1 rounded-xl bg-neutral-100 py-3 font-medium"
                  onClick={() => confirmBatch(null)}
                >
                  Quay lại
                </button>
                <button
                  disabled={deleting}
                  className="flex-1 rounded-xl bg-red-600 py-3 font-semibold text-white"
                  onClick={() => void removeBatch()}
                >
                  {deleting ? "Đang xóa…" : "Xác nhận xóa"}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
      {menu && (
        <div
          className="absolute inset-0 z-20 flex items-end justify-center bg-black/15 p-3 sm:items-center"
          onClick={() => show("")}
        >
          <div
            role="dialog"
            className="flex max-h-[95%] w-full max-w-sm flex-col overflow-y-auto rounded-2xl border border-neutral-100 bg-white p-4 text-sm shadow-xl [&>button]:shrink-0 [&>button]:rounded-lg [&>button]:px-3 [&>button]:py-2 [&>button]:text-left [&>button:hover]:bg-neutral-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <b className="truncate">
                {
                  (
                    {
                      info: r.title,
                      emoji: "Biểu tượng cảm xúc",
                      actions: "Tin nhắn",
                      tools: "Thêm vào tin nhắn",
                      forward: "Chuyển tiếp đến",
                      edit: "Chỉnh sửa",
                      recall: "Thu hồi tin nhắn?",
                      delete: "Xóa tin nhắn cho mọi người?",
                      seen: "Thông tin tin nhắn",
                    } as Record<string, string>
                  )[menu]
                }
              </b>
              <button
                aria-label="Đóng"
                className={btn}
                onClick={() => show("")}
              >
                <X size={17} />
              </button>
            </div>
            {menu === "emoji" && (
              <div className="grid grid-cols-6 gap-1">
                {[
                  ...reactions,
                  "🙂",
                  "😅",
                  "😂",
                  "😍",
                  "🙏",
                  "🤝",
                  "👏",
                  "💪",
                  "👌",
                  "💯",
                  "🎉",
                  "📦",
                  "🚚",
                  "📌",
                  "⚠️",
                  "💡",
                ].map((v) => (
                  <button
                    key={v}
                    className="rounded-full p-1 text-2xl hover:bg-neutral-100"
                    onClick={() => {
                      changed(body + v);
                      show("");
                      input.current?.focus();
                    }}
                  >
                    {v}
                  </button>
                ))}
              </div>
            )}
            {menu === "tools" && (
              <>
                <button
                  onClick={() => {
                    show("");
                    images.current?.click();
                  }}
                >
                  Ảnh và video
                </button>
                <button
                  onClick={() => {
                    show("");
                    picker.current?.click();
                  }}
                >
                  Đính kèm tệp · tối đa 25 MB
                </button>
                <button
                  onClick={() => {
                    show("");
                    changed(body + (body ? " @" : "@"));
                    input.current?.focus();
                  }}
                >
                  Nhắc tên @
                </button>
                {data.assign && (
                  <button
                    onClick={() => {
                      assign(true);

                      show("");
                    }}
                  >
                    Giao việc
                  </button>
                )}
              </>
            )}
            {menu === "info" && (
              <>
                {data.admin && (
                  <button onClick={() => startSelection()}>
                    Chọn nhiều tin nhắn
                  </button>
                )}
                <button
                  onClick={() => {
                    favorite();
                    show("");
                  }}
                >
                  {starred ? "Bỏ ưu tiên" : "Ưu tiên hội thoại trên máy này"}
                </button>
                <button
                  onClick={() => {
                    pref("mute");
                    show("");
                  }}
                >
                  {muted
                    ? "Bật lại banner, âm và số tin trong app"
                    : "Ẩn banner, âm và số tin trong app (vẫn nhận push)"}
                </button>
                {["group", "dm"].includes(r.kind) && (
                  <button
                    onClick={() => {
                      pref("archive");
                      show("");
                    }}
                  >
                    {archived ? "Bỏ lưu trữ" : "Lưu trữ hội thoại trên máy này"}
                  </button>
                )}
                {actions.map(([k, v]) => (
                  <button key={k} onClick={() => setMode(k)}>
                    {v}
                  </button>
                ))}
                {r.kind === "group" && data.admin && (
                  <button
                    onClick={() => {
                      show("");
                      edit();
                    }}
                  >
                    Đổi tên và quản lý nhóm
                  </button>
                )}
                {!!r.members.length && (
                  <p className="mt-2 border-t border-neutral-100 p-2 text-neutral-600">
                    {r.members.map(name).join(", ")}
                  </p>
                )}
              </>
            )}
            {selectedMessage &&
              (() => {
                const m = selectedMessage;
                const mutable =
                  m.author === data.me &&
                  r.send &&
                  !m.card &&
                  !m.filename &&
                  !m.assignee &&
                  r.kind !== "notice" &&
                  Date.now() - Date.parse(m.created) <= 900000;
                return (
                  <>
                    {menu === "actions" && !m.meta?.removed && (
                      <>
                        <p className="mb-2 line-clamp-2 text-xs text-neutral-500">
                          {m.name} · {m.body}
                        </p>
                        {r.send && (
                          <div className="mb-2 flex flex-wrap justify-between rounded-full bg-neutral-50 p-1">
                            {reactions.map((v) => (
                              <button
                                key={v}
                                className={
                                  "rounded-full p-1 text-xl hover:scale-110 " +
                                  (m.meta?.reactions?.[data.me] === v
                                    ? "bg-blue-100"
                                    : "")
                                }
                                onClick={() => handleReaction(m, v)}
                              >
                                {v}
                              </button>
                            ))}
                          </div>
                        )}
                        {r.send && (
                          <button onClick={() => answer(m)}>Trả lời</button>
                        )}
                        <button
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(m.body);
                              toast("Đã sao chép");
                            } catch {
                              fail("Trình duyệt chặn sao chép.");
                            }
                            show("");
                          }}
                        >
                          Sao chép nội dung
                        </button>
                        {r.send && canForward(m) && (
                          <button onClick={() => show("forward")}>
                            Chuyển tiếp
                          </button>
                        )}
                        {(data.admin || (m.author === data.me && r.send)) && (
                          <button
                            onClick={() => update(m.id, "pin", !m.pinned)}
                          >
                            {m.pinned ? "Bỏ ghim" : "Ghim"}
                          </button>
                        )}
                        <button onClick={() => show("seen")}>
                          Xem chi tiết
                        </button>
                        {mutable && (
                          <>
                            <button
                              onClick={() => {
                                setEdit(m.body);
                                show("edit");
                              }}
                            >
                              Chỉnh sửa
                            </button>
                            <button
                              className="text-red-600"
                              onClick={() => show("recall")}
                            >
                              Thu hồi
                            </button>
                          </>
                        )}
                      </>
                    )}
                    {menu === "actions" && canDelete(m) && (
                      <button
                        className="font-semibold text-blue-700"
                        onClick={() => startSelection(m.id)}
                      >
                        Chọn nhiều tin nhắn
                      </button>
                    )}
                    {menu === "actions" && canDelete(m) && (
                      <button
                        className="mt-1 border-t border-neutral-100 font-semibold text-red-600"
                        onClick={() => show("delete")}
                      >
                        Xóa tin nhắn
                      </button>
                    )}
                    {menu === "delete" && canDelete(m) && (
                      <>
                        <div className="my-2 rounded-xl bg-neutral-100 p-3 text-sm">
                          <strong>{m.name}</strong> · {stamp(m.created)}
                          <p className="mt-1 line-clamp-3 break-words">
                            {m.body || m.filename}
                          </p>
                        </div>
                        <p className="mb-3 px-1 text-sm text-neutral-600">
                          Tin nhắn và tệp đính kèm sẽ biến mất khỏi cuộc trò
                          chuyện của mọi người. Không thể hoàn tác. Bản đã
                          chuyển tiếp hoặc tải về vẫn còn.
                        </p>
                        <button
                          className="font-semibold text-red-600"
                          onClick={() => update(m.id, "delete", true)}
                        >
                          Xóa cho mọi người
                        </button>
                        <button onClick={() => show("")}>Hủy</button>
                      </>
                    )}
                    {menu === "seen" && (
                      <div className="space-y-3 text-sm">
                        <p>
                          {m.name} · {stamp(m.created)}
                        </p>
                        <p>
                          Đã đọc ·{" "}
                          {[
                            ...readers(m.id),
                            ...(m.author !== data.me &&
                            r.cursor &&
                            r.cursor >= m.id
                              ? [data.me]
                              : []),
                          ]
                            .filter((k) => k !== m.author)
                            .map(name)
                            .join(", ") || "Chưa có"}
                        </p>
                        {r.kind === "notice" && (
                          <p>
                            Đã xác nhận ·{" "}
                            {ack(m).map(name).join(", ") || "Chưa có"}
                          </p>
                        )}
                        {Object.entries(m.meta?.reactions || {}).map(
                          ([k, v]) => (
                            <div key={k}>
                              {v} {name(k)}
                            </div>
                          ),
                        )}
                      </div>
                    )}
                    {menu === "edit" && mutable && (
                      <>
                        <textarea
                          className={field}
                          rows={4}
                          value={editing}
                          maxLength={6000}
                          onChange={(e) => setEdit(e.target.value)}
                        />
                        <button
                          className="font-semibold text-blue-700"
                          disabled={!editing.trim()}
                          onClick={() => update(m.id, "edit", editing)}
                        >
                          Lưu thay đổi
                        </button>
                      </>
                    )}
                    {menu === "recall" && mutable && (
                      <>
                        <p className="p-2 text-neutral-600">
                          Nội dung gốc sẽ bị xóa cho cả cuộc trò chuyện. Không
                          thể hoàn tác hoặc xóa bản đã chuyển tiếp.
                        </p>
                        <button
                          className="font-semibold text-red-700"
                          onClick={() => update(m.id, "recall", true)}
                        >
                          Thu hồi cho mọi người
                        </button>
                      </>
                    )}
                    {menu === "forward" &&
                      canForward(m) &&
                      !m.meta?.removed &&
                      data.rooms
                        .filter(
                          (x) => x.id !== r.id && x.send && x.kind !== "notice",
                        )
                        .map((x) => (
                          <button
                            key={x.id}
                            onClick={async () => {
                              if (
                                !window.confirm(
                                  "Chuyển tin chữ đến " + x.title + "?",
                                )
                              )
                                return;
                              show("");
                              try {
                                await post("/" + x.id + "/posts", {
                                  nonce: crypto.randomUUID(),
                                  body: "↪ " + m.name + "\n" + m.body,
                                });
                                refreshAll();
                                toast("Đã chuyển tin");
                              } catch (e) {
                                fail((e as Error).message);
                              }
                            }}
                          >
                            {x.title}
                          </button>
                        ))}
                  </>
                );
              })()}
          </div>
        </div>
      )}
    </>
  );
}
function TextBody({ body }: { body: string }) {
  return (
    <>
      {body.split(/(https?:\/\/[^\s]+)/gi).map((p, i) =>
        /^https?:\/\//i.test(p) ? (
          <a
            className="underline"
            href={p}
            key={i}
            target="_blank"
            rel="noopener noreferrer"
          >
            {p}
          </a>
        ) : (
          p
        ),
      )}
    </>
  );
}
function Media({
  id,
  path,
  filename,
  download,
}: {
  id: number;
  path: string;
  filename: string;
  download: () => void;
}) {
  const [url, set] = useState(""),
    [large, zoom] = useState(false),
    [error, fail] = useState(false);
  const image = /\.(jpe?g|webp|png)$/i.test(filename),
    audio = /\.(m4a|webm|mp3)$/i.test(filename),
    video = /\.mp4$/i.test(filename);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!(image || audio || video) || !ref.current) return;
    let live = true;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) {
        io.disconnect();
        void apiJson(root + path + "/file/" + id + "?view=1")
          .then((x) => {
            if (live) set(x.url);
          })
          .catch(() => fail(true));
      }
    });
    io.observe(ref.current);
    return () => {
      live = false;
      io.disconnect();
    };
  }, [image, audio, video, path, id]);
  return (
    <div ref={ref} className="my-1 max-w-full">
      {url &&
        !error &&
        (image ? (
          <button onClick={() => zoom(true)}>
            <img
              alt={filename}
              src={url}
              onError={() => fail(true)}
              className="max-h-64 w-60 rounded-xl object-contain"
            />
          </button>
        ) : audio ? (
          <audio
            className="max-w-full"
            controls
            preload="none"
            src={url}
            onError={() => fail(true)}
          />
        ) : (
          <video
            controls
            className="max-h-64 max-w-full"
            preload="none"
            src={url}
            onError={() => fail(true)}
          />
        ))}
      <button
        className="mt-1 flex max-w-full items-center gap-1 text-xs underline"
        onClick={download}
      >
        <Paperclip size={13} />
        <span className="truncate">{filename}</span>
      </button>
      {large &&
        createPortal(
          <button
            aria-label="Đóng ảnh"
            className="fixed inset-0 z-[10030] flex items-center justify-center bg-black/90"
            onClick={() => zoom(false)}
          >
            <img
              alt={filename}
              src={url}
              className="max-h-[94dvh] max-w-[94vw] object-contain"
            />
            <X className="absolute right-5 top-5 text-white" />
          </button>,
          document.body,
        )}
    </div>
  );
}
