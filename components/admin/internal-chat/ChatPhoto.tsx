"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Plus,
  Minus,
  Download,
  Pencil,
  Ellipsis,
  Reply,
  SmilePlus,
  Share,
  Forward,
  Copy,
  Check,
  Undo2,
  Paperclip,
  LoaderCircle,
  Maximize,
} from "lucide-react";
import { apiFetch } from "@/lib/api";

export const isPhoto = (name?: string) =>
  !!name && /[.](jpe?g|png|webp|heic|heif)$/i.test(name);
export function useLocalPhoto(blob?: Blob) {
  const [url, set] = useState("");
  useEffect(() => {
    if (!blob) {
      set("");
      return;
    }
    const link = URL.createObjectURL(blob);
    set(link);
    return () => URL.revokeObjectURL(link);
  }, [blob]);
  return url;
}
export function LocalPhoto({
  blob,
  small = false,
}: {
  blob: Blob;
  small?: boolean;
}) {
  const src = useLocalPhoto(blob);
  return src ? (
    <img
      src={src}
      alt="Ảnh đang gửi"
      draggable={false}
      style={{ WebkitTouchCallout: "none", pointerEvents: "none" }}
      className={
        small
          ? "inline size-14 rounded-lg object-cover"
          : "max-h-64 w-60 max-w-full rounded-2xl object-contain"
      }
    />
  ) : null;
}

const recent = new Map<string, Blob>();
export function sentPhoto(nonce?: string) {
  return nonce ? recent.get(nonce) : undefined;
}
export async function prepareImage(form: FormData) {
  const f = form.get("file"),
    nonce = String(form.get("nonce"));
  if (!f || typeof f === "string" || !isPhoto(f.name)) return;
  const heic = /[.](heic|heif)$/i.test(f.name);
  const max = 280 * 1024;
  let result: Blob = f;
  if (heic || f.size > max) {
    const src = URL.createObjectURL(f),
      img = new Image(),
      canvas = document.createElement("canvas");
    try {
      img.src = src;
      await img.decode();
      const dim = Math.max(img.naturalHeight, img.naturalWidth);
      if (!dim) throw Error();
      const ctx = canvas.getContext("2d");
      if (!ctx) throw Error();
      // Start from the original on each resize to avoid compounding JPEG loss.
      for (const [edge, q] of [
        [1600, 0.8],
        [1600, 0.68],
        [1280, 0.68],
        [1024, 0.64],
        [800, 0.62],
        [640, 0.55],
      ]) {
        const factor = Math.min(1, edge / dim);
        const w = Math.max(1, Math.round(img.naturalWidth * factor));
        if (w !== canvas.width || !canvas.dataset.drawn) {
          canvas.width = w;
          canvas.height = Math.max(1, Math.round(img.naturalHeight * factor));
          ctx.fillStyle = "white";
          ctx.fillRect(0, 0, w, canvas.height);
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(img, 0, 0, w, canvas.height);
          canvas.dataset.drawn = "1";
        }
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", q),
        );
        if (!blob || !blob.size) throw Error();
        result = blob;
        if (blob.size <= max) break;
      }
      if (result.size > max) throw Error();
      form.set("file", result, f.name.replace(/[.][^.]+$/, ".jpg"));
    } catch {
      throw Error(
        heic
          ? "Thiết bị không đọc được HEIC. Chọn JPG hoặc PNG."
          : "Không nén được ảnh. Thử chọn lại ảnh JPG hoặc PNG.",
      );
    } finally {
      canvas.width = canvas.height = 1;
      URL.revokeObjectURL(src);
    }
  }
  recent.set(nonce, result);
  if (recent.size > 24) recent.delete(recent.keys().next().value!);
  setTimeout(() => {
    if (recent.get(nonce) === result) recent.delete(nonce);
  }, 90000);
}
type Point = { x: number; y: number };
const middle = (a: Point, b: Point) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
type IOSPhotos = {
  postMessage: (request: Record<string, string | number>) => Promise<string>;
};
function iosPhotos() {
  return (
    window as Window & {
      webkit?: { messageHandlers?: { operationsSaveChatPhoto?: IOSPhotos } };
    }
  ).webkit?.messageHandlers?.operationsSaveChatPhoto;
}
const reasons: Record<string, string> = {
  denied:
    "Chưa được phép thêm ảnh. Vào Cài đặt → Ứng dụng → The 1970 Operations → Ảnh để cấp quyền.",
  config: "Bản iOS thiếu mô tả quyền thêm ảnh. Cần cập nhật ứng dụng.",
  invalid: "Không đọc được tệp ảnh.",
  busy: "iPhone đang lưu một ảnh khác.",
  blocked: "Ứng dụng chưa xác nhận được trang chat.",
  expired: "Phiên lưu đã hết hạn. Bấm Lưu ảnh để thử lại.",
  failed: "iPhone chưa lưu được ảnh. Kiểm tra dung lượng máy và thử lại.",
};
async function storeInPhotos(bridge: IOSPhotos, file: File) {
  const token = await bridge.postMessage({ op: "begin", size: file.size });
  if (typeof token !== "string" || !/^[a-f0-9-]{36}$/i.test(token))
    return token;
  const size = 192 * 1024;
  for (let offset = 0; offset < file.size; offset += size) {
    const data = await new Promise<string>((ok, bad) => {
      const reader = new FileReader();
      reader.onload = () => ok(String(reader.result).split(",")[1]);
      reader.onerror = reader.onabort = () => bad(Error("read"));
      reader.readAsDataURL(file.slice(offset, offset + size));
    });
    const result = await bridge.postMessage({
      op: "chunk",
      token,
      offset,
      data,
    });
    if (result !== "ok") return result;
  }
  return bridge.postMessage({ op: "commit", token });
}

export interface PhotoTools {
  reply?: () => void;
  attach?: (f: File) => void;
  emojis: string[];
  selected?: string;
  react: (v: string) => void;
  rooms: { id: string; title: string }[];
  forward: (id: string, file: File) => Promise<void>;
}
export function PhotoViewer({
  tools = { emojis: [], rooms: [], react: () => {}, forward: async () => {} },
  src,
  endpoint,
  close,
}: {
  tools?: PhotoTools;
  src: string;
  endpoint: string;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    stage = useRef<HTMLDivElement>(null),
    image = useRef<HTMLImageElement>(null);
  const offset = useRef({ x: 0, y: 0, z: 1 }),
    touches = useRef(new Map<number, Point>()),
    tap = useRef(0),
    start = useRef<Point | null>(null);
  const [percent, setPercent] = useState(100),
    [file, setFile] = useState<File>(),
    [note, tell] = useState(""),
    [retry, refresh] = useState(0),
    [loaded, markLoaded] = useState(""),
    [saving, setSaving] = useState(false),
    [saved, setSaved] = useState(false);
  const lock = useRef(false);
  const local = useLocalPhoto(file);
  useEffect(() => {
    const d = dialog.current!,
      overflow = document.body.style.overflow;
    d.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      d.close();
      document.body.style.overflow = overflow;
    };
  }, []);
  useEffect(() => {
    let live = true;
    const ctrl = new AbortController();
    async function load() {
      try {
        const r = await apiFetch(endpoint + "?view=save", {
          signal: ctrl.signal,
          timeoutMs: 30000,
          redirectOnUnauthorized: false,
        });
        if (!r.ok) throw Error();
        const blob = await r.blob();
        const head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
        const ext =
          head[0] === 255 && head[1] === 216
            ? "jpeg"
            : head[0] === 137 && head[1] === 80
              ? "png"
              : String.fromCharCode(...head.slice(8)) === "WEBP"
                ? "webp"
                : "";
        if (!ext) throw Error();
        if (live)
          setFile(
            new File(
              [blob],
              "the1970-" + endpoint.split("/").pop() + "." + ext,
              { type: "image/" + ext },
            ),
          );
      } catch {
        if (live) tell("Chưa tải được bản lưu.");
      }
    }
    void load();
    return () => {
      live = false;
      ctrl.abort();
    };
  }, [endpoint, retry]);
  function transform(z: number, x: number, y: number) {
    const el = image.current;
    if (!el || !stage.current) return;
    const w = stage.current.clientWidth,
      h = stage.current.clientHeight;
    const fit = Math.min(
      w / (el.naturalWidth || w),
      h / (el.naturalHeight || h),
    );
    const dx = Math.max(0, ((el.naturalWidth || w) * fit * z - w) / 2),
      dy = Math.max(0, ((el.naturalHeight || h) * fit * z - h) / 2);
    x = Math.min(dx, Math.max(-dx, x));
    y = Math.min(dy, Math.max(-dy, y));
    offset.current = { z, x, y };
    el.style.transform =
      "translate3d(" + x + "px," + y + "px,0) scale(" + z + ")";
    setPercent(Math.round(z * 100));
  }
  function zoom(target: number, a?: Point, b = a) {
    const { z, x, y } = offset.current,
      n = Math.min(10, Math.max(1, target)),
      rect = stage.current!.getBoundingClientRect();
    const ax = a ? a.x - rect.left - rect.width / 2 : 0,
      ay = a ? a.y - rect.top - rect.height / 2 : 0;
    transform(
      n,
      ax + ((x - ax) * n) / z + (b && a ? b.x - a.x : 0),
      ay + ((y - ay) * n) / z + (b && a ? b.y - a.y : 0),
    );
  }
  function end(id: number) {
    touches.current.delete(id);
    start.current = null;
  }
  const mobile =
    /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 0 && matchMedia("(pointer: coarse)").matches) ||
    window.location.protocol === "capacitor:";
  const inIOSApp = () => {
    const w = window as Window & {
      Capacitor?: { getPlatform?: () => string };
      webkit?: { messageHandlers?: { bridge?: unknown } };
    };
    return (
      w.Capacitor?.getPlatform?.() === "ios" ||
      Boolean(w.webkit?.messageHandlers?.bridge) ||
      (/iPhone|iPad|iPod/i.test(navigator.userAgent) &&
        !/Safari/i.test(navigator.userAgent))
    );
  };
  const updateText =
    "Cần bản TestFlight có hỗ trợ lưu ảnh. Hãy cập nhật ứng dụng.";
  async function save() {
    if (!file || lock.current || saved) return;
    lock.current = true;
    setSaving(true);
    tell("");
    try {
      const bridge = iosPhotos();
      if (bridge) {
        const status = await storeInPhotos(bridge, file);
        if (status === "saved") {
          setSaved(true);
          tell("Đã lưu vào thư viện Ảnh trên iPhone.");
        } else tell(reasons[status] || "iPhone chưa xác nhận lưu ảnh.");
        return;
      }
      if (inIOSApp()) {
        tell(updateText);
        return;
      }
      if (mobile) {
        if (navigator.share && navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file] });
        } else
          tell(
            "Bản app này chưa hỗ trợ lưu ảnh trực tiếp. Cập nhật bản TestFlight có tính năng lưu ảnh.",
          );
        return;
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = file.name;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        tell("Chưa xác nhận được kết quả lưu. Hãy kiểm tra thư viện Ảnh.");
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  const [panel, panelTo] = useState<"" | "more" | "emoji" | "rooms" | "draw">(
      "",
    ),
    [bars, setBars] = useState(true),
    [query, setQuery] = useState(""),
    [busy, setBusy] = useState(false);
  const single = useRef<number>(0),
    down = useRef(0),
    canvas = useRef<HTMLCanvasElement>(null),
    [ink, setInk] = useState("#ff4545");
  const strokes = useRef<{ color: string; points: Point[] }[]>([]),
    pen = useRef<number | null>(null);
  const drawing = panel === "draw";
  useEffect(() => () => window.clearTimeout(single.current), []);
  useEffect(() => {
    if (!note || !file) return;
    const timer = setTimeout(() => tell(""), 3800);
    return () => clearTimeout(timer);
  }, [note, file]);
  function panelShow(p: typeof panel) {
    window.clearTimeout(single.current);
    panelTo(panel === p ? "" : p);
    setQuery("");
    setBars(true);
  }
  function paint() {
    const c = canvas.current,
      im = image.current;
    if (!c || !im) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(im, 0, 0, c.width, c.height);
    ctx.lineWidth = Math.max(2, Math.min(c.width, c.height) * 0.009);
    ctx.lineCap = ctx.lineJoin = "round";
    for (const { color, points } of strokes.current) {
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (const p of points) ctx.lineTo(p.x + 0.01, p.y + 0.01);
      ctx.stroke();
    }
  }
  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = e.currentTarget,
      b = c.getBoundingClientRect();
    return {
      x: ((e.clientX - b.left) * c.width) / b.width,
      y: ((e.clientY - b.top) * c.height) / b.height,
    };
  }
  useEffect(() => {
    if (!drawing) return;
    const c = canvas.current,
      im = image.current;
    if (!c || !im) return;
    const f = Math.min(1, 2560 / Math.max(im.naturalWidth, im.naturalHeight));
    c.width = Math.round(im.naturalWidth * f);
    c.height = Math.round(im.naturalHeight * f);
    strokes.current = [];
    pen.current = null;
    paint();
  }, [drawing]);
  async function action(fn: () => Promise<void>, ok: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    tell("");
    try {
      await fn();
      tell(ok);
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        tell((e as Error).message || "Không thực hiện được. Thử lại nhé.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function png(edit = false) {
    return new Promise<Blob>((resolve, reject) => {
      const c = edit ? canvas.current : document.createElement("canvas"),
        im = image.current;
      if (!c || !im?.naturalWidth) return reject(Error("Ảnh chưa sẵn sàng"));
      if (!edit) {
        if (im.naturalWidth * im.naturalHeight > 16000000)
          return reject(Error("Ảnh quá lớn để sao chép. Hãy lưu ảnh."));
        c.width = im.naturalWidth;
        c.height = im.naturalHeight;
        c.getContext("2d")!.drawImage(im, 0, 0);
      }
      c.toBlob(
        (b) => (b ? resolve(b) : reject(Error("Không tạo được ảnh"))),
        "image/png",
      );
    });
  }
  const btn =
    "inline-flex shrink-0 items-center justify-center rounded-full disabled:opacity-60";
  const dark = {
    background: "#202324f5",
    color: "#48c4ca",
    height: 44,
    minWidth: 44,
    borderRadius: 32,
  };
  const row =
    "flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-[17px] font-medium hover:bg-black/5 disabled:opacity-50";
  const pad = {
    paddingTop: "calc(env(safe-area-inset-top,0px) + 12px)",
    paddingBottom: "calc(env(safe-area-inset-bottom,0px) + 16px)",
  };
  const ready = !!file && !saving && !busy;
  const buttons = bars || panel || busy || saving;
  const canShare =
    !!file && !!navigator.share && !!navigator.canShare?.({ files: [file] });
  const saveLabel = saved
    ? "Đã lưu"
    : saving
      ? "Đang lưu…"
      : file
        ? iosPhotos() || inIOSApp() || !mobile
          ? "Lưu ảnh"
          : "Chia sẻ"
        : note
          ? "Tải lại"
          : "Đang tải…";
  return createPortal(
    <dialog
      ref={dialog}
      aria-label="Xem ảnh"
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-black p-0 text-white backdrop:bg-black"
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (panel) panelTo("");
        else close();
      }}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
      }}
    >
      <img
        alt=""
        aria-hidden="true"
        src={local || src}
        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        style={{
          filter: "blur(42px) brightness(.71)",
          transform: "scale(1.25)",
        }}
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(#0005, transparent 16%,transparent 84%,#0005)",
        }}
      />
      <div
        ref={stage}
        className="absolute inset-0 overflow-hidden"
        style={{
          touchAction: "none",
          WebkitTouchCallout: "none",
          userSelect: "none",
          visibility: drawing ? "hidden" : "visible",
        }}
        onContextMenu={(e) => e.preventDefault()}
        onWheel={(e) => {
          zoom(offset.current.z * Math.exp(-e.deltaY * 0.002), {
            x: e.clientX,
            y: e.clientY,
          });
        }}
        onPointerDown={(e) => {
          window.clearTimeout(single.current);
          down.current = performance.now();
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = { x: e.clientX, y: e.clientY };
          touches.current.set(e.pointerId, p);
          start.current = touches.current.size === 1 ? p : null;
          if (!start.current) tap.current = 0;
        }}
        onPointerMove={(e) => {
          const pts = touches.current;
          if (!pts.has(e.pointerId)) return;
          const p = { x: e.clientX, y: e.clientY },
            old = Array.from(pts.values());
          pts.set(e.pointerId, p);
          if (start.current && dist(start.current, p) > 7) start.current = null;
          const next = Array.from(pts.values()),
            { z, x, y } = offset.current;
          if (next.length === 2)
            zoom(
              (z * dist(next[0], next[1])) / Math.max(1, dist(old[0], old[1])),
              middle(old[0], old[1]),
              middle(next[0], next[1]),
            );
          else if (next.length === 1)
            transform(z, x + p.x - old[0].x, y + p.y - old[0].y);
        }}
        onPointerUp={(e) => {
          if (start.current && touches.current.size === 1) {
            const now = Date.now();
            if (now - tap.current < 320) {
              zoom(offset.current.z > 1 ? 1 : 2.5, start.current);
              tap.current = 0;
            } else {
              tap.current = now;
              if (start.current && performance.now() - down.current < 300)
                single.current = window.setTimeout(
                  () => setBars((v) => !v),
                  325,
                );
            }
          }
          end(e.pointerId);
        }}
        onPointerCancel={(e) => end(e.pointerId)}
        onLostPointerCapture={(e) => end(e.pointerId)}
      >
        <img
          ref={image}
          alt="Ảnh trong cuộc trò chuyện"
          draggable={false}
          className="pointer-events-none h-full w-full object-contain"
          style={{ WebkitTouchCallout: "none" }}
          onLoad={(e) => markLoaded(e.currentTarget.src)}
          onError={() => tell("Không đọc được ảnh")}
          src={local || src}
        />
      </div>
      {drawing && (
        <div
          className="absolute inset-x-0 flex items-center justify-center"
          style={{
            top: "calc(70px + env(safe-area-inset-top))",
            bottom: "calc(80px + env(safe-area-inset-bottom))",
          }}
        >
          <canvas
            ref={canvas}
            aria-label="Vẽ lên bản sao"
            className="max-h-full max-w-full touch-none"
            style={{
              WebkitTouchCallout: "none",
              touchAction: "none",
              width: "auto",
              height: "auto",
            }}
            onPointerDown={(e) => {
              if (pen.current !== null) return;
              pen.current = e.pointerId;
              e.currentTarget.setPointerCapture(e.pointerId);
              strokes.current.push({ color: ink, points: [point(e)] });
              paint();
            }}
            onPointerMove={(e) => {
              if (pen.current === e.pointerId) {
                strokes.current.at(-1)?.points.push(point(e));
                paint();
              }
            }}
            onLostPointerCapture={(e) => {
              if (pen.current === e.pointerId) pen.current = null;
            }}
          />
        </div>
      )}
      {buttons && (
        <div
          style={pad}
          className="pointer-events-none absolute inset-0 flex flex-col justify-between px-5"
        >
          <header className="pointer-events-auto relative flex items-center gap-4">
            <button
              className={btn}
              style={dark}
              aria-label={drawing ? "Hủy vẽ" : "Đóng ảnh"}
              onClick={() => (drawing ? panelTo("") : close())}
            >
              <X size={23} strokeWidth={3} />
            </button>
            <span className="flex-1" />
            {drawing ? (
              <>
                <button
                  aria-label="Hoàn tác"
                  style={dark}
                  className={btn}
                  onClick={() => {
                    strokes.current.pop();
                    paint();
                  }}
                >
                  <Undo2 />
                </button>
                <button
                  className={btn + " px-4 font-semibold"}
                  style={dark}
                  disabled={busy}
                  onClick={() =>
                    void action(async () => {
                      const b = await png(true);
                      if (b.size > 25 * 1024 * 1024) throw Error("Ảnh quá lớn");
                      close();
                      tools.attach?.(
                        new File([b], "ghi-chu.png", { type: b.type }),
                      );
                    }, "")
                  }
                >
                  Đính kèm
                </button>
              </>
            ) : (
              <>
                {tools.attach && (
                  <button
                    style={dark}
                    className={btn}
                    aria-label="Vẽ lên ảnh"
                    disabled={!ready || !local || loaded !== local}
                    onClick={() => panelShow("draw")}
                  >
                    <Pencil size={20} fill="currentColor" />
                  </button>
                )}
                <button
                  className={btn}
                  style={dark}
                  aria-label={saveLabel}
                  title={saveLabel}
                  disabled={saving || busy || saved || (!file && !note)}
                  onClick={() => {
                    panelTo("");
                    if (!file) {
                      tell("");
                      refresh((n) => n + 1);
                    } else void save();
                  }}
                >
                  {saved ? (
                    <Check />
                  ) : saving || (!file && !note) ? (
                    <LoaderCircle className="animate-spin" />
                  ) : saveLabel === "Chia sẻ" ? (
                    <Share />
                  ) : (
                    <Download size={23} strokeWidth={2.5} />
                  )}
                </button>
                <button
                  className={btn}
                  style={dark}
                  aria-label="Tùy chọn ảnh"
                  aria-expanded={panel === "more"}
                  disabled={busy}
                  onClick={() => panelShow("more")}
                >
                  <Ellipsis strokeWidth={3.5} />
                </button>
              </>
            )}
          </header>
          <footer className="flex items-center justify-between gap-2">
            {drawing ? (
              <div
                className="pointer-events-auto mx-auto flex gap-3 px-4 items-center"
                style={dark}
              >
                {[
                  "#ff4545",
                  "#ffcf22",
                  "#36dfab",
                  "#4095ff",
                  "#ffffff",
                  "#101010",
                ].map((c) => (
                  <button
                    key={c}
                    aria-label={"Màu " + c}
                    onClick={() => setInk(c)}
                    style={{
                      background: c,
                      outline: ink === c ? "2px solid white" : "none",
                      outlineOffset: 2,
                    }}
                    className="size-6 rounded-full"
                  />
                ))}
              </div>
            ) : (
              <>
                {tools.reply ? (
                  <button
                    className={
                      btn +
                      " pointer-events-auto gap-2 px-3 text-[15px] font-semibold"
                    }
                    style={dark}
                    onClick={() => {
                      close();
                      tools.reply?.();
                    }}
                  >
                    <Reply fill="currentColor" size={22} />
                    Trả lời
                  </button>
                ) : (
                  <span />
                )}
                {!mobile && (
                  <div
                    className="pointer-events-auto flex items-center px-1"
                    style={dark}
                  >
                    <button
                      className={btn}
                      aria-label="Thu nhỏ"
                      onClick={() => zoom(offset.current.z / 1.5)}
                    >
                      <Minus />
                    </button>
                    <button className="w-16" onClick={() => zoom(1)}>
                      {percent}%
                    </button>
                    <button
                      aria-label="Phóng to"
                      className={btn}
                      onClick={() => zoom(offset.current.z * 1.5)}
                    >
                      <Plus />
                    </button>
                  </div>
                )}
                {tools.emojis.length > 0 ? (
                  <button
                    className={btn + " pointer-events-auto"}
                    style={dark}
                    aria-label="Thả cảm xúc"
                    onClick={() => panelShow("emoji")}
                  >
                    {tools.selected || (
                      <SmilePlus size={24} strokeWidth={2.6} />
                    )}
                  </button>
                ) : (
                  <span />
                )}
              </>
            )}
          </footer>
        </div>
      )}
      {panel && !drawing && (
        <div className="absolute inset-0" onClick={() => panelTo("")}>
          {panel === "emoji" ? (
            <div
              className="absolute right-4 flex max-w-[92vw] flex-wrap justify-center gap-1 rounded-3xl bg-white p-2 shadow-xl"
              style={{ bottom: "calc(72px + env(safe-area-inset-bottom))" }}
            >
              {tools.emojis.map((v) => (
                <button
                  key={v}
                  className={
                    "rounded-full p-1 text-2xl " +
                    (tools.selected === v ? "bg-sky-100" : "")
                  }
                  onClick={() => {
                    close();
                    tools.react(v);
                  }}
                >
                  {v}
                </button>
              ))}
            </div>
          ) : (
            <div
              className="absolute right-3 divide-y divide-black/10 overflow-auto rounded-2xl bg-white text-black shadow-xl"
              style={{
                width: "min(264px,92vw)",
                top: "calc(72px + env(safe-area-inset-top))",
                maxHeight:
                  "calc(100dvh - 100px - env(safe-area-inset-top) - env(safe-area-inset-bottom))",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {panel === "rooms" ? (
                <>
                  <input
                    type="search"
                    placeholder="Tìm nơi chuyển tiếp"
                    value={query}
                    className="sticky top-0 w-full bg-white p-3 text-base"
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  {tools.rooms
                    .filter((r) =>
                      r.title
                        .toLowerCase()
                        .includes(query.trim().toLowerCase()),
                    )
                    .map((r) => (
                      <button
                        className={row}
                        key={r.id}
                        disabled={!ready}
                        onClick={() => {
                          if (
                            file &&
                            window.confirm("Chuyển ảnh đến " + r.title + "?")
                          ) {
                            panelTo("");
                            void action(
                              () => tools.forward(r.id, file),
                              "Đã chuyển ảnh đến " + r.title,
                            );
                          }
                        }}
                      >
                        {r.title}
                        <Forward size={18} />
                      </button>
                    ))}
                </>
              ) : (
                <>
                  {tools.attach && (
                    <button
                      className={row}
                      disabled={!ready}
                      onClick={() => {
                        if (file) {
                          close();
                          tools.attach?.(file);
                        }
                      }}
                    >
                      Thêm vào tin nhắn
                      <Paperclip size={20} />
                    </button>
                  )}
                  {canShare && (
                    <button
                      className={row}
                      disabled={!ready}
                      onClick={() => {
                        panelTo("");
                        if (file)
                          void action(
                            () => navigator.share({ files: [file] }),
                            "",
                          );
                      }}
                    >
                      Chia sẻ
                      <Share size={20} />
                    </button>
                  )}
                  {!!tools.rooms.length && (
                    <button
                      className={row}
                      disabled={!ready}
                      onClick={() => panelShow("rooms")}
                    >
                      Chuyển tiếp
                      <Forward size={20} />
                    </button>
                  )}
                  {typeof ClipboardItem !== "undefined" &&
                    navigator.clipboard && (
                      <button
                        className={row}
                        disabled={!ready || !local || loaded !== local}
                        onClick={() => {
                          panelTo("");
                          void action(
                            () =>
                              navigator.clipboard.write([
                                new ClipboardItem({ "image/png": png() }),
                              ]),
                            "Đã sao chép ảnh",
                          );
                        }}
                      >
                        Sao chép
                        <Copy size={20} />
                      </button>
                    )}
                  <button
                    className={row}
                    onClick={() => {
                      panelTo("");
                      zoom(percent === 100 ? 2.5 : 1);
                    }}
                  >
                    {percent === 100 ? "Phóng to" : "Vừa màn hình"}
                    <Maximize size={20} />
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
      <div
        role="status"
        className="pointer-events-none absolute inset-x-3 text-center"
        style={{ bottom: "calc(78px + env(safe-area-inset-bottom))" }}
      >
        {(busy || note) && (
          <span className="inline-block rounded-2xl bg-black/80 px-4 py-2 text-sm text-white">
            {busy ? "Đang xử lý…" : note}
          </span>
        )}
      </div>
    </dialog>,
    document.body,
  );
}
