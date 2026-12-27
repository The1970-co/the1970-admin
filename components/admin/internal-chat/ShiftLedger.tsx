"use client";
import { PhotoViewer } from "./ChatPhoto";
import { useState, useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, X, Table2, RefreshCw } from "lucide-react";
import { apiJson } from "@/lib/api";
import { ShiftSummary, type Report } from "./ShiftReport";
type Post = {
  id: number;
  name: string;
  created: string;
  report: Report;
  filename?: string;
};
type Row = { shift: string; start: string; end: string; posts: Post[] };
type Branch = { room: string; name: string; schedule: Row[]; other: Post[] };
const today = () => new Date(Date.now() + 25200000).toISOString().slice(0, 10);
const format = (n?: number) => (n == null ? "—" : n.toLocaleString("vi-VN"));
const time = (v: string) =>
  new Date(v).toLocaleTimeString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
  });
const control =
  "min-h-9 min-w-0 rounded-lg border border-black/10 bg-white px-2 text-[13px] text-neutral-800 shadow-sm";
export function ShiftLedger({
  current,
  close,
}: {
  current: string;
  close: () => void;
}) {
  const [photo, setPhoto] = useState<{ endpoint: string; src: string }>();
  const ref = useRef<HTMLDialogElement>(null);
  const [date, pick] = useState(today),
    [room, choose] = useState(current),
    [list, set] = useState<Branch[]>(),
    [refresh, reload] = useState(0),
    [error, fail] = useState(false);
  const [detail, show] = useState<{ branch: Branch; row: Row }>();
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  useEffect(() => {
    let live = true;
    set(undefined);
    fail(false);
    show(undefined);
    apiJson<Branch[]>("/internal-chat/shift-ledger?date=" + date, {
      cache: "no-store",
      timeoutMs: 15000,
    })
      .then((x) => {
        if (live) set(x);
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [date, refresh]);
  const branches = list?.filter((b) => !room || b.room === room) || [];
  const rows = branches.flatMap((b) => b.schedule),
    complete = rows.filter((x) => x.posts.length).length;
  function change(n: number) {
    pick(new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10));
  }
  function exit() {
    if (detail) show(undefined);
    else close();
  }
  async function image(roomId: string, id: number) {
    try {
      const file = await apiJson<{ url: string }>(
        "/internal-chat/" +
          encodeURIComponent(roomId) +
          "/file/" +
          id +
          "?view=1",
      );
      setPhoto({
        src: file.url,
        endpoint:
          "/internal-chat/" + encodeURIComponent(roomId) + "/file/" + id,
      });
    } catch {
      window.alert("Không mở được ảnh.");
    }
  }
  return (
    <dialog
      ref={ref}
      aria-label="Sổ sách theo ngày"
      onCancel={(e) => {
        e.preventDefault();
        exit();
      }}
      className="fixed inset-0 m-auto w-[min(1210px,96vw)] max-w-none overflow-hidden rounded-[22px] border border-black/10 bg-[#f6f7f9] p-0 text-neutral-900 shadow-2xl backdrop:bg-slate-950/25 backdrop:backdrop-blur-sm max-sm:m-0 max-sm:w-full max-sm:rounded-none max-sm:border-0"
      style={{
        maxHeight: "100dvh",
        fontFamily: "-apple-system,BlinkMacSystemFont,system-ui,sans-serif",
      }}
    >
      <div className="flex h-[min(760px,92dvh)] flex-col max-sm:h-dvh max-sm:pt-[env(safe-area-inset-top)] max-sm:pb-[env(safe-area-inset-bottom)]">
        <header className="flex shrink-0 items-center gap-3 border-b border-black/10 bg-white/80 px-4 py-3">
          {detail ? (
            <button type="button" aria-label="Về bảng" onClick={exit}>
              <ChevronLeft />
            </button>
          ) : (
            <Table2 className="text-blue-600" size={21} />
          )}
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[17px] font-bold tracking-tight">
              {detail
                ? detail.branch.name + " · " + detail.row.shift
                : "Sổ sách theo ngày"}
            </h2>
            <p className="text-xs text-neutral-500">
              {detail
                ? date.split("-").reverse().join("/") +
                  "  ·  " +
                  detail.row.start +
                  " – " +
                  detail.row.end
                : "Quản trị viên · Đơn vị đồng"}
            </p>
          </div>
          {!detail && (
            <button
              aria-label="Tải lại bảng"
              className={control}
              onClick={() => reload((v) => v + 1)}
            >
              <RefreshCw size={16} />
            </button>
          )}
          <button
            aria-label="Đóng sổ sách"
            className="rounded-full bg-neutral-100 p-2"
            onClick={close}
          >
            <X size={17} />
          </button>
        </header>
        {detail ? (
          <div className="min-h-0 flex-1 overflow-auto p-4">
            {detail.row.posts.map((post, i) => (
              <section
                key={post.id}
                className="mx-auto mb-3 max-w-lg rounded-2xl border border-black/10 bg-white p-4 shadow-sm"
              >
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <b>{post.name}</b>
                  <span>
                    {i === 0 ? "Bản mới nhất" : "Bản trước"} ·{" "}
                    {time(post.created)}
                  </span>
                </div>
                <ShiftSummary d={post.report} author={post.name} />
                {post.filename && (
                  <button
                    className="mt-3 text-sm font-semibold text-blue-700"
                    onClick={() => image(detail.branch.room, post.id)}
                  >
                    Xem ảnh đính kèm ↗
                  </button>
                )}
              </section>
            ))}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 px-3 py-3 sm:px-5">
              <select
                aria-label="Chi nhánh"
                value={room}
                onChange={(e) => choose(e.target.value)}
                className={control + " max-sm:flex-1"}
              >
                <option value="">Tất cả chi nhánh</option>
                {list?.map((b) => (
                  <option key={b.room} value={b.room}>
                    {b.name}
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-1 max-sm:order-last max-sm:w-full">
                <button
                  type="button"
                  aria-label="Ngày trước"
                  onClick={() => change(-1)}
                  className={control}
                >
                  <ChevronLeft size={14} />
                </button>
                <input
                  aria-label="Ngày báo cáo"
                  className={control + " max-sm:flex-1"}
                  type="date"
                  value={date}
                  onChange={(e) => {
                    if (e.target.value) pick(e.target.value);
                  }}
                />
                <button
                  type="button"
                  aria-label="Ngày sau"
                  onClick={() => change(1)}
                  className={control}
                >
                  <ChevronRight size={14} />
                </button>
                <button className={control} onClick={() => pick(today())}>
                  Hôm nay
                </button>
              </div>
              {list && (
                <strong
                  className={
                    "ml-auto rounded-full px-3 py-2 text-xs " +
                    (complete === rows.length
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-900")
                  }
                >
                  {complete}/{rows.length} ca đã báo
                </strong>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-auto px-3 pb-4 sm:px-5">
              {!list ? (
                <p className="p-5 text-center text-sm">
                  {error
                    ? "Không tải được bảng. Bấm tải lại để thử lại."
                    : "Đang tải sổ sách…"}
                </p>
              ) : (
                branches.map((b) => {
                  const n = b.schedule.filter((s) => s.posts.length > 0).length;
                  return (
                    <section
                      key={b.room}
                      className="mb-4 overflow-hidden rounded-2xl border border-black/10 bg-white shadow-sm"
                    >
                      <h3 className="flex items-center justify-between px-4 py-3 text-sm font-semibold">
                        {b.name}
                        <span
                          className={
                            n === b.schedule.length
                              ? "text-emerald-700"
                              : "text-amber-700"
                          }
                        >
                          {n}/{b.schedule.length} ca
                        </span>
                      </h3>
                      <div className="overflow-x-auto">
                        <table className="w-full whitespace-nowrap text-right text-[13px] tabular-nums [&_td]:border-t [&_td]:border-neutral-100 [&_td]:px-3 [&_td]:py-3 [&_th]:px-3 [&_th]:py-2">
                          <thead className="bg-neutral-100 text-xs text-neutral-600">
                            <tr>
                              {[
                                "Ca làm việc",
                                "Trạng thái",
                                "Người gửi",
                                "Giờ gửi",
                                "Đầu ca",
                                "POS trong ca",
                                "Dự kiến",
                                "Thực đếm",
                                "Chênh lệch",
                                "Chi tiêu",
                              ].map((h, i) => (
                                <th
                                  key={h}
                                  className={
                                    i === 0
                                      ? "sticky left-0 bg-neutral-100 text-left"
                                      : i < 3
                                        ? "text-left"
                                        : ""
                                  }
                                >
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {[
                              ...b.schedule,
                              ...b.other.map((p) => ({
                                ...p.report,
                                posts: [p],
                              })),
                            ].map((row, index) => {
                              const post = row.posts[0],
                                r = post?.report,
                                d = r?.difference;
                              const status =
                                index >= b.schedule.length
                                  ? "Ngoài lịch"
                                  : post
                                    ? "Đã gửi"
                                    : "Chưa gửi";
                              return (
                                <tr
                                  key={index}
                                  onClick={() =>
                                    post && show({ branch: b, row })
                                  }
                                  className={
                                    post
                                      ? "cursor-pointer hover:bg-blue-50"
                                      : "text-neutral-400"
                                  }
                                >
                                  <td className="sticky left-0 bg-white text-left shadow-[1px_0_0_#eee]">
                                    <b className="text-neutral-900">
                                      {row.shift}
                                    </b>
                                    <div className="text-[11px] text-neutral-500">
                                      {row.start} – {row.end}
                                    </div>
                                  </td>
                                  <td className="text-left">
                                    <button
                                      disabled={!post}
                                      className={
                                        "rounded-full px-2 py-1 text-xs font-medium " +
                                        (post
                                          ? "bg-emerald-50 text-emerald-800"
                                          : "bg-neutral-100 text-neutral-500")
                                      }
                                    >
                                      {status}
                                      {row.posts.length > 1
                                        ? " · " + row.posts.length + " bản"
                                        : ""}
                                    </button>
                                  </td>
                                  <td className="text-left">
                                    {post?.name || "—"}
                                  </td>
                                  <td>{post ? time(post.created) : "—"}</td>
                                  <td>
                                    {format(r?.opening)}
                                    {r?.opening != null && r.previousId === null
                                      ? " *"
                                      : ""}
                                  </td>
                                  <td>{format(r?.pos)}</td>
                                  <td>{format(r?.expected)}</td>
                                  <td className="font-semibold">
                                    {format(r?.remaining)}
                                  </td>
                                  <td
                                    className={
                                      d == null
                                        ? ""
                                        : d < 0
                                          ? "text-red-700"
                                          : d > 0
                                            ? "text-amber-700"
                                            : "text-emerald-700"
                                    }
                                  >
                                    {d == null
                                      ? "—"
                                      : d === 0
                                        ? "Khớp"
                                        : (d > 0 ? "+" : "") + format(d)}
                                  </td>
                                  <td>{format(r?.expenses)}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  );
                })
              )}
              <p className="text-xs leading-5 text-neutral-500">
                Chọn dòng đã gửi để xem chi tiết. Mỗi ca tính một lần theo bản
                mới nhất. Dấu * chỉ tiền đầu ca nhập tay. Báo cáo cũ giữ số liệu
                tại thời điểm gửi.
              </p>
            </div>
          </>
        )}
      </div>
      {photo && <PhotoViewer {...photo} close={() => setPhoto(undefined)} />}
    </dialog>
  );
}
