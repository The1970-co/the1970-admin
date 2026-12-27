"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, Plus, Minus, Download } from "lucide-react";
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

export function PhotoViewer({
  src,
  endpoint,
  close,
}: {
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
    [bad, error] = useState(false),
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
      n = Math.min(6, Math.max(1, target)),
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
  const ctl =
    "grid size-11 shrink-0 place-items-center rounded-full bg-white/10 text-white";
  return createPortal(
    <dialog
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-black p-0 text-white backdrop:bg-black"
      aria-label="Xem ảnh"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div className="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        <header className="flex shrink-0 items-center gap-2 px-3 py-2">
          <button className={ctl} aria-label="Đóng ảnh" onClick={close}>
            <X />
          </button>
          <span className="flex-1" />
          <button
            className="flex min-h-11 items-center gap-2 rounded-full bg-white/15 px-4 text-sm disabled:opacity-60"
            disabled={saving || saved || (!file && !note)}
            onClick={() => {
              if (!file) {
                tell("");
                refresh((n) => n + 1);
              } else void save();
            }}
          >
            <Download size={18} />
            {saved
              ? "Đã lưu"
              : saving
                ? "Đang lưu…"
                : file
                  ? iosPhotos() || inIOSApp() || !mobile
                    ? "Lưu ảnh"
                    : "Chia sẻ"
                  : note
                    ? "Tải lại"
                    : "Đang tải…"}
          </button>
        </header>
        <div
          ref={stage}
          className="relative min-h-0 flex-1 overflow-hidden"
          style={{
            touchAction: "none",
            WebkitTouchCallout: "none",
            userSelect: "none",
          }}
          onContextMenu={(e) => {
            if (navigator.maxTouchPoints > 0) e.preventDefault();
          }}
          onWheel={(e) => {
            zoom(offset.current.z * Math.exp(-e.deltaY * 0.002), {
              x: e.clientX,
              y: e.clientY,
            });
          }}
          onPointerDown={(e) => {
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
            if (start.current && dist(start.current, p) > 7)
              start.current = null;
            const next = Array.from(pts.values()),
              { z, x, y } = offset.current;
            if (next.length === 2)
              zoom(
                (z * dist(next[0], next[1])) /
                  Math.max(1, dist(old[0], old[1])),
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
              } else tap.current = now;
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
            className="h-full w-full object-contain"
            style={{
              pointerEvents: "none",
              WebkitTouchCallout: "none",
            }}
            onError={() => error(true)}
            src={bad && local ? local : src}
          />
        </div>
        <div className="shrink-0 text-center text-sm">
          <span role="status">
            {note ||
              (mobile && !iosPhotos()
                ? inIOSApp()
                  ? updateText
                  : "Bản web · Chia sẻ → Lưu hình ảnh nếu có"
                : "Chạm hai lần hoặc dùng hai ngón để phóng to")}
          </span>
        </div>
        <div className="flex shrink-0 items-center justify-center gap-3 py-3">
          <button
            className={ctl}
            aria-label="Thu nhỏ"
            onClick={() => zoom(offset.current.z / 1.5)}
          >
            <Minus />
          </button>
          <button className="w-16 py-2 text-sm" onClick={() => zoom(1)}>
            {percent}%
          </button>
          <button
            className={ctl}
            aria-label="Phóng to"
            onClick={() => zoom(offset.current.z * 1.5)}
          >
            <Plus />
          </button>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
