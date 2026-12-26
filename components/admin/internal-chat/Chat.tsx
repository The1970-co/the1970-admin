"use client";
import { useCallback, useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import {
  MessageCircle,
  Paperclip,
  ArrowUp,
  ArrowLeft,
  Pin,
  Reply,
  X,
  Plus,
  Maximize2,
  Search,
  CheckCheck,
} from "lucide-react";
import { apiFetch, apiJson } from "@/lib/api";
import { useAuth } from "@/components/admin/auth/AuthProvider";
import Link from "next/link";
type Person = { id: string; name: string };
type Room = {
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
  id: number;
  author: string;
  name: string;
  body: string;
  created: string;
  quote?: { name: string; body: string };
  seen: number;
  pinned: boolean;
  filename?: string;
  card?: {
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
          const res = await apiFetch(root + "/events", {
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
          while (live) {
            const part = await reader.read();
            if (part.done) break;
            void load();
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
export function ChatButton() {
  const model = useRooms(),
    [open, show] = useState(false);
  const n = model.data?.rooms.reduce((s, r) => s + r.unread, 0) || 0;
  return (
    <>
      <button
        type="button"
        title="Trao đổi nội bộ"
        aria-label={"Chat nội bộ · " + n + " chưa đọc"}
        className={
          btn + " relative shrink-0 border border-neutral-200 text-neutral-800"
        }
        onClick={() => show(!open)}
      >
        <MessageCircle size={19} />
        {n > 0 && (
          <span className="absolute -right-2 -top-2 rounded-full bg-blue-600 px-1.5 text-[11px] text-white">
            {n > 99 ? "99+" : n}
          </span>
        )}
      </button>
      {open &&
        createPortal(
          <aside className="fixed bottom-3 right-3 z-[110] flex h-[min(680px,92dvh)] w-[min(760px,96vw)] flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white text-neutral-900 shadow-2xl">
            <div className="flex items-center justify-between px-3 py-1 text-sm">
              <strong>Trao đổi nội bộ</strong>
              <div>
                <Link href={root} className={btn} title="Mở trang chat">
                  <Maximize2 size={15} />
                </Link>
                <button
                  className={btn}
                  onClick={() => show(false)}
                  aria-label="Đóng"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <Panel model={model} />
          </aside>,
          document.body,
        )}
    </>
  );
}
export default function Chat() {
  const { user, activeBranchId } = useAuth();
  return <Full key={JSON.stringify([user?.id, activeBranchId])} />;
}
function Full() {
  const model = useRooms();
  return (
    <div className="flex h-[calc(100dvh-165px)] min-h-[410px] flex-col">
      <Panel model={model} />
    </div>
  );
}
function Panel({ model }: { model: ReturnType<typeof useRooms> }) {
  const { data, error } = model;
  const [id, choose] = useState(""),
    [filter, find] = useState(""),
    [creating, edit] = useState(""),
    [list, back] = useState(true);
  if (!data)
    return (
      <div className="p-5 text-sm">
        {error || "Đang kết nối…"}{" "}
        {error && (
          <button className={btn} onClick={refreshAll}>
            Thử lại
          </button>
        )}
      </div>
    );
  const rooms = data.rooms
    .slice()
    .sort(
      (a, b) =>
        Object.keys(types).indexOf(a.kind) -
          Object.keys(types).indexOf(b.kind) ||
        a.title.localeCompare(b.title, "vi"),
    );
  const current =
    rooms.find((x) => x.id === (id || selected.get(data.me))) ||
    rooms.find((x) => x.kind === "all");
  function select(v: string) {
    choose(v);
    selected.set(data!.me, v);
    edit("");
    back(false);
  }
  let previous = "";
  return (
    <div className="relative flex min-h-0 flex-1 overflow-hidden rounded-xl border border-neutral-200 bg-white text-[13px] text-neutral-900">
      {error && (
        <button
          onClick={refreshAll}
          className="absolute right-2 top-2 z-20 rounded-lg bg-amber-100 p-2"
        >
          Mất kết nối · Thử lại
        </button>
      )}
      <div
        className={
          (list ? "flex" : "hidden") +
          " w-full shrink-0 flex-col border-r border-neutral-200 bg-neutral-50 sm:flex sm:w-[31%] sm:max-w-[285px]"
        }
      >
        <div className="flex items-center gap-1 p-3">
          <input
            className={field + " flex-1"}
            placeholder="Tìm kênh…"
            value={filter}
            onChange={(e) => find(e.target.value)}
          />
          <button
            className={btn}
            title="Tạo hội thoại"
            onClick={() => edit("new")}
          >
            <Plus size={18} />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto px-2 pb-6">
          {rooms
            .filter((r) => r.title.toLowerCase().includes(filter.toLowerCase()))
            .map((r) => {
              const group = types[r.kind],
                head = previous !== group;
              previous = group;
              return (
                <div key={r.id}>
                  {head && (
                    <div className="px-2 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-widest text-neutral-500">
                      {group}
                    </div>
                  )}
                  <button
                    className={
                      "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left " +
                      (current?.id === r.id
                        ? "bg-neutral-900 text-white"
                        : "hover:bg-neutral-200")
                    }
                    onClick={() => select(r.id)}
                  >
                    <span className="opacity-60">
                      {r.kind === "dm" ? "@" : "#"}
                    </span>
                    <span className="flex-1 truncate">
                      {r.title.split(" · ").slice(-1)}
                    </span>
                    {!!r.unread && (
                      <b className="rounded-full bg-blue-600 px-1.5 text-[11px] text-white">
                        {r.unread}
                      </b>
                    )}
                  </button>
                </div>
              );
            })}
        </nav>
      </div>
      {creating && (
        <Group
          data={data}
          room={creating === "edit" ? current : undefined}
          close={() => edit("")}
          select={select}
        />
      )}
      {current && (
        <div
          className={
            (list ? "hidden" : "flex") + " min-w-0 flex-1 flex-col sm:flex"
          }
        >
          <Thread
            key={current.id}
            room={current}
            data={data}
            back={() => back(true)}
            edit={() => edit("edit")}
          />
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
  const [title, set] = useState(room?.title || ""),
    [members, change] = useState(room?.members || []),
    [group, toggle] = useState(!!room),
    [error, fail] = useState("");
  async function save(ids: string[]) {
    try {
      const x = await post("/rooms", {
        kind: group ? "group" : "dm",
        title,
        members: ids,
        id: room?.id,
      });
      refreshAll();
      select(x.id);
    } catch (e) {
      fail((e as Error).message);
    }
  }
  return (
    <div className="absolute inset-0 z-10 grid place-items-center bg-black/20 p-3">
      <div className="flex max-h-[95%] w-full max-w-sm flex-col gap-3 rounded-xl bg-white p-4 shadow-xl">
        <div className="flex items-center justify-between">
          <strong>{group ? "Thành viên nhóm" : "Nhắn tin riêng"}</strong>
          <button onClick={close}>
            <X size={16} />
          </button>
        </div>
        {data.admin && !room && (
          <button className={field} onClick={() => toggle(!group)}>
            {group ? "Nhắn riêng" : "Tạo nhóm mới"}
          </button>
        )}
        {group && (
          <>
            <input
              className={field}
              placeholder="Tên nhóm"
              value={title}
              onChange={(e) => set(e.target.value)}
            />
            <small>Thành viên mới xem được cả lịch sử nhóm.</small>
          </>
        )}
        <div className="overflow-auto">
          {data.people
            .filter((x) => x.id !== data.me)
            .map((x) => (
              <button
                className="flex w-full gap-2 border-b border-neutral-100 p-2 hover:bg-neutral-50"
                key={x.id}
                onClick={() =>
                  group
                    ? change(
                        members.includes(x.id)
                          ? members.filter((v) => v !== x.id)
                          : [...members, x.id],
                      )
                    : void save([x.id])
                }
              >
                {group && (members.includes(x.id) ? "✓" : "○")} {x.name}
              </button>
            ))}
        </div>
        {error && <p className="text-red-700">{error}</p>}
        {group && (
          <button className={primary} onClick={() => save(members)}>
            Lưu nhóm
          </button>
        )}
      </div>
    </div>
  );
}
function Thread({
  room: r,
  data,
  back,
  edit,
}: {
  room: Room;
  data: State;
  back: () => void;
  edit: () => void;
}) {
  const path = "/" + r.id,
    key = data.me + "/" + r.id;
  const [items, put] = useState<Message[]>([]),
    [more, setMore] = useState(false),
    [mode, filter] = useState(""),
    [q, search] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [reply, quote] = useState<Message>(),
    [body, type] = useState(drafts.get(key) || ""),
    [file, attach] = useState<File>(),
    [ref, share] = useState(""),
    [task, assign] = useState(false),
    [assignee, who] = useState(""),
    [due, when] = useState(""),
    [loading, load] = useState(true);
  const list = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null),
    nonce = useRef(""),
    read = useRef(0),
    jump = useRef(true),
    version = useRef(0);
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  const latest = items.at(-1)?.id;
  const query = "?" + new URLSearchParams({ q, mode });
  const current = mode === "" && !q;
  const loadPage = useCallback(
    async (before?: number) => {
      const token = ++version.current;
      try {
        const page = await apiJson<{ items: Message[]; more: boolean }>(
          root + path + "/posts" + query + (before ? "&before=" + before : ""),
          { timeoutMs: 15000 },
        );
        if (token !== version.current) return;
        const el = list.current,
          h = el?.scrollHeight || 0;
        if (before) {
          put((old) => [...page.items, ...old]);
          requestAnimationFrame(() => {
            if (el) el.scrollTop += el.scrollHeight - h;
          });
          setMore(page.more);
        } else {
          const stick =
            jump.current ||
            !el ||
            el.scrollHeight - el.clientHeight - el.scrollTop < 65;
          put((old) => {
            const first = page.items[0]?.id;
            if (
              !current ||
              !first ||
              !page.more ||
              !old.some((x) => x.id === first)
            )
              return page.items;
            return [...old.filter((x) => x.id < first), ...page.items].slice(
              -600,
            );
          });
          setMore(
            (old) =>
              page.more &&
              (!current ||
                old ||
                !itemsRef.current.some((x) => x.id === page.items[0]?.id)),
          );
          if (stick)
            requestAnimationFrame(() => {
              if (el) el.scrollTop = el.scrollHeight;
            });
          jump.current = false;
        }
      } catch (e) {
        if (token === version.current) {
          fail((e as Error).message);
          put([]);
          setMore(false);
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
  useEffect(() => {
    const timer = setTimeout(() => void loadPage(), q ? 250 : 20);
    return () => clearTimeout(timer);
  }, [loadPage, q, r.revision, data]);
  useEffect(() => {
    const el = list.current;
    function mark() {
      if (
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
  }, [latest, current, path, data]);
  function changed(v: string) {
    type(v);
    drafts.set(key, v);
    nonce.current = "";
  }
  async function send() {
    if (busy || (!body.trim() && !file && !ref)) return;
    if (task && (!assignee || !due || !body.trim())) {
      fail("Chọn người nhận, nhập việc và thời hạn.");
      return;
    }
    wait(true);
    fail("");
    try {
      const f = new FormData();
      f.set("nonce", (nonce.current ||= crypto.randomUUID()));
      f.set("body", body);
      f.set("ref", ref);
      if (reply) f.set("reply", String(reply.id));
      if (file) f.set("file", file);
      if (task) {
        f.set("assignee", assignee);
        f.set("due", new Date(due + ":00+07:00").toISOString());
      }
      await post(path + "/posts", f);
      changed("");
      attach(undefined);
      quote(undefined);
      share("");
      assign(false);
      who("");
      when("");
      filter("");
      search("");
      jump.current = true;
      refreshAll();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
      requestAnimationFrame(() => input.current?.focus());
    }
  }
  async function update(id: number, action: string, value: boolean) {
    try {
      await post(path + "/change", { id, action, value });
      put((old) =>
        old.map((x) =>
          x.id !== id
            ? x
            : { ...x, [action === "pin" ? "pinned" : "done"]: value },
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
  return (
    <>
      <header className="flex flex-wrap items-center gap-2 border-b border-neutral-200 px-3 py-2">
        <button className="sm:hidden" onClick={back}>
          <ArrowLeft size={17} />
        </button>
        <strong className="min-w-0 flex-1 truncate text-sm">{r.title}</strong>
        {r.kind === "group" && data.admin && (
          <button className={btn} onClick={edit}>
            Quản lý
          </button>
        )}
        {["pin", "task"].map((v) => (
          <button
            key={v}
            className={
              btn + (mode === v ? " bg-neutral-100 font-semibold" : "")
            }
            onClick={() => filter(mode === v ? "" : v)}
          >
            {v === "pin" ? "Đã ghim" : "Công việc"}
          </button>
        ))}
        <label className="flex items-center gap-1 rounded-lg bg-neutral-100 px-2 py-1.5">
          <Search size={14} />
          <input
            className="w-20 outline-none"
            type="search"
            placeholder="Tìm tin"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </header>
      <div
        className="min-h-0 flex-1 overflow-y-auto px-4 py-3 [overflow-anchor:none]"
        ref={list}
      >
        {more && items.length > 0 && (
          <button
            className={btn + " w-full text-blue-700"}
            onClick={() => loadPage(items[0].id)}
          >
            Tải tin trước
          </button>
        )}
        {!items.length && (
          <p className="py-12 text-center text-neutral-500">
            {loading
              ? "Đang tải…"
              : current
                ? "Chưa có tin nhắn trong kênh này."
                : "Không có kết quả."}
          </p>
        )}
        {items.map((m) => {
          const own = m.author === data.me;
          return (
            <article
              className={
                "group mb-4 flex flex-col " +
                (own ? "items-end" : "items-start")
              }
              key={m.id}
            >
              <div className="mb-1 flex items-center gap-2 text-xs">
                <b>{m.name}</b>
                <span className="text-neutral-500">{stamp(m.created)}</span>
                {m.pinned && <Pin size={12} />}
              </div>
              <div
                className={
                  "max-w-[94%] whitespace-pre-wrap rounded-xl px-3 py-2 leading-relaxed [overflow-wrap:anywhere] " +
                  (own
                    ? "rounded-tr-sm bg-blue-50"
                    : "rounded-tl-sm bg-neutral-100")
                }
              >
                {m.quote && (
                  <blockquote className="mb-2 border-l-2 border-neutral-400 pl-2 text-xs text-neutral-600">
                    {m.quote.name} · {m.quote.body.slice(0, 120)}
                  </blockquote>
                )}
                {m.body !== m.card?.title && m.body !== m.filename && m.body}
                {m.card && (
                  <div className="my-1 rounded-lg border border-neutral-200 bg-white p-3 tabular-nums">
                    <b>{m.card.title}</b>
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
                          <div key={k} className="flex justify-between gap-6">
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
                  <button
                    className={btn + " text-blue-800"}
                    onClick={() => download(m.id)}
                  >
                    <Paperclip size={14} />
                    {m.filename}
                  </button>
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
                        className="ml-1 text-blue-700 underline"
                        onClick={() => update(m.id, "done", !m.done)}
                      >
                        {m.done ? "Mở lại" : "Hoàn thành"}
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="mt-1 flex gap-3 text-[11px] text-neutral-500">
                {own && m.seen > 0 && (
                  <span className="flex items-center gap-1">
                    <CheckCheck size={13} />
                    Đã đọc · {m.seen}
                  </span>
                )}
                {r.send && (
                  <button
                    className="flex items-center gap-1"
                    onClick={() => {
                      quote(m);
                      nonce.current = "";
                      input.current?.focus();
                    }}
                  >
                    <Reply size={12} />
                    Trả lời
                  </button>
                )}
                {(data.admin || (own && r.send)) && (
                  <button onClick={() => update(m.id, "pin", !m.pinned)}>
                    {m.pinned ? "Bỏ ghim" : "Ghim"}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {error && (
        <button className="bg-red-50 p-2 text-red-800" onClick={() => fail("")}>
          {error} ×
        </button>
      )}
      {!current && (
        <button
          className="p-2 text-blue-700"
          onClick={() => {
            filter("");
            search("");
          }}
        >
          Về tin mới nhất
        </button>
      )}
      {r.send ? (
        <fieldset
          disabled={busy}
          className="m-2 min-w-0 rounded-xl border border-neutral-300 bg-white p-2 focus-within:border-neutral-500"
          onChange={() => (nonce.current = "")}
        >
          {reply && (
            <button
              className="block w-full truncate text-left text-xs text-blue-700"
              onClick={() => {
                quote(undefined);
                nonce.current = "";
              }}
            >
              × Trả lời {reply.name} · {reply.body}
            </button>
          )}
          {file && (
            <button
              className="text-xs text-blue-700"
              onClick={() => {
                attach(undefined);
                nonce.current = "";
              }}
            >
              × {file.name}
            </button>
          )}
          {task && (
            <div className="flex flex-wrap gap-2 py-1">
              <select
                className={field}
                value={assignee}
                onChange={(e) => who(e.target.value)}
              >
                <option value="">Giao cho…</option>
                {data.people
                  .filter((p) => !r.members.length || r.members.includes(p.id))
                  .map((p) => (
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
            </div>
          )}
          <textarea
            ref={input}
            className="block w-full resize-none p-1 text-sm outline-none"
            rows={2}
            maxLength={6000}
            placeholder="Nhập tin nhắn…  Shift + Enter để xuống dòng"
            value={body}
            onChange={(e) => changed(e.target.value)}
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
          <div className="flex flex-wrap items-center gap-1">
            <label
              className={btn + " cursor-pointer"}
              title="Đính kèm tối đa 25 MB"
            >
              <Paperclip size={17} />
              <input
                type="file"
                hidden
                accept=".png,.jpg,.jpeg,.webp,.pdf,.xls,.xlsx,.docx,.mp4,.mov,.webm,.mp3,.m4a"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f && f.size > 25 * 1024 * 1024) fail("Tệp vượt 25 MB.");
                  else attach(f);
                  e.target.value = "";
                }}
              />
            </label>
            {data.assign && (
              <button
                className={btn}
                onClick={() => {
                  assign(!task);
                  nonce.current = "";
                }}
              >
                {task ? "Hủy giao việc" : "Giao việc"}
              </button>
            )}
            {["finance", "orders", "stock"].includes(r.kind) && (
              <label className="flex items-center gap-1 text-xs">
                {r.kind === "finance" ? "Gửi sổ đã chốt" : ""}
                <input
                  type={r.kind === "finance" ? "date" : "text"}
                  className={field + " max-w-40"}
                  value={ref}
                  onChange={(e) => share(e.target.value)}
                  placeholder={r.kind === "orders" ? "Mã đơn" : "Mã chuyển kho"}
                />
              </label>
            )}
            <button
              className={primary + " ml-auto"}
              aria-label="Gửi"
              onClick={send}
              disabled={busy || (!file && !body.trim() && !ref)}
            >
              {busy ? "…" : <ArrowUp size={17} />}
            </button>
          </div>
        </fieldset>
      ) : (
        <p className="p-3 text-center text-neutral-500">Kênh chỉ đọc</p>
      )}
    </>
  );
}
