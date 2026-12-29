"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, type ReactNode } from "react";

/** Only text-editing fields may need a visual-viewport override for a soft keyboard.
 * Native date/time pickers, select controls and normal navigation must not shrink the shell. */
function isTextEditingField(element: Element | null): boolean {
  if (!(element instanceof HTMLElement)) return false;
  if (element.isContentEditable) return true;
  if (element instanceof HTMLTextAreaElement)
    return !element.disabled && !element.readOnly;
  if (
    !(element instanceof HTMLInputElement) ||
    element.disabled ||
    element.readOnly
  )
    return false;
  return [
    "text",
    "search",
    "email",
    "url",
    "tel",
    "password",
    "number",
  ].includes(element.type);
}

export default function MobileViewportShell({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname() || "";
  const ops =
    pathname.startsWith("/mobile/ops/") || pathname === "/mobile/work-schedule";
  // These root pages have ordinary spacing only. Keep the status bar
  // outside the scrolling area without doubling insets on self-padded pages.
  const insetTop = ["/mobile/orders", "/mobile/products", "/mobile/music", "/mobile/lich-am"]
    .includes(pathname.replace(/\/$/, ""));
  const shell = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = shell.current;
    if (!el) return;
    // Discard offsets inherited from the previous route, before paint only.
    if (ops) {
      el.scrollTop = 0;
      const outer = el.querySelector<HTMLElement>(".mobile-app-scroll");
      if (outer) outer.scrollTop = 0;
    }
    const vv = window.visualViewport;
    let frame = 0;
    let settle = 0;

    const clearKeyboardViewport = () => {
      el.style.removeProperty("--mobile-keyboard-height");
      el.style.removeProperty("--mobile-keyboard-top");
      el.removeAttribute("data-keyboard-open");
    };

    const measure = () => {
      // Normal app layout is anchored to all four viewport edges by CSS.
      // Never reuse the smaller/stale visualViewport height after navigating away.
      const active = document.activeElement;
      if (
        document.hidden ||
        !vv ||
        Math.abs(vv.scale - 1) >= 0.02 ||
        !el.contains(active) ||
        !isTextEditingField(active) ||
        vv.height <= 0
      ) {
        clearKeyboardViewport();
        return;
      }

      const layoutHeight = Math.max(
        window.innerHeight,
        document.documentElement.clientHeight,
      );
      // A small height difference (e.g. browser UI) is not a soft keyboard.
      // If the platform already resizes the layout viewport, CSS handles it.
      if (layoutHeight - vv.height < 120) {
        clearKeyboardViewport();
        return;
      }

      el.style.setProperty(
        "--mobile-keyboard-height",
        `${Math.floor(vv.height)}px`,
      );
      el.style.setProperty(
        "--mobile-keyboard-top",
        `${Math.max(0, Math.round(vv.offsetTop))}px`,
      );
      el.setAttribute("data-keyboard-open", "true");
    };

    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };

    const remeasure = () => {
      schedule();
      window.clearTimeout(settle);
      settle = window.setTimeout(schedule, 250);
    };

    // Clear the previous route's keyboard override before paint.
    clearKeyboardViewport();
    remeasure();
    window.addEventListener("resize", remeasure);
    window.addEventListener("orientationchange", remeasure);
    window.addEventListener("pageshow", remeasure);
    window.addEventListener("focus", remeasure);
    document.addEventListener("visibilitychange", remeasure);
    document.addEventListener("focusin", remeasure);
    document.addEventListener("focusout", remeasure);
    vv?.addEventListener("resize", remeasure);
    vv?.addEventListener("scroll", schedule);

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settle);
      window.removeEventListener("resize", remeasure);
      window.removeEventListener("orientationchange", remeasure);
      window.removeEventListener("pageshow", remeasure);
      window.removeEventListener("focus", remeasure);
      document.removeEventListener("visibilitychange", remeasure);
      document.removeEventListener("focusin", remeasure);
      document.removeEventListener("focusout", remeasure);
      vv?.removeEventListener("resize", remeasure);
      vv?.removeEventListener("scroll", schedule);
      clearKeyboardViewport();
    };
  }, [pathname, ops]);

  return (
    <div
      ref={shell}
      style={insetTop ? { paddingTop: "env(safe-area-inset-top, 0px)" } : undefined}
      data-ops-viewport={ops ? "true" : undefined}
      className="mobile-app-shell bg-neutral-100 text-neutral-950"
      data-report-route={
        pathname === "/mobile/reports" ||
        pathname.startsWith("/mobile/reports/")
      }
    >
      <div className="mobile-app-scroll">
        <div className="mobile-app-content">{children}</div>
      </div>
      <div id="mobile-bottom-nav-host" />
    </div>
  );
}
