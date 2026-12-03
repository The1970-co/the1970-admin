"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, type ReactNode } from "react";

export default function MobileViewportShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "";
  const shell = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = shell.current;
    if (!el) return;
    const vv = window.visualViewport;
    let frame = 0;
    let settle = 0;
    const measure = () => {
      // Do not resize the application to a user's intentional pinch zoom.
      const normalScale = !vv || Math.abs(vv.scale - 1) < 0.02;
      const height = normalScale && vv && vv.height > 0 ? vv.height : window.innerHeight;
      const top = normalScale && vv ? Math.max(0, vv.offsetTop) : 0;
      if (height > 0) el.style.setProperty("--mobile-viewport-height", `${Math.round(height)}px`);
      el.style.setProperty("--mobile-viewport-top", `${Math.round(top)}px`);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const remeasure = () => {
      schedule();
      window.clearTimeout(settle);
      // WKWebView can report its old viewport during a route transition/resume.
      settle = window.setTimeout(schedule, 250);
    };
    measure();
    remeasure();
    window.addEventListener("resize", remeasure);
    window.addEventListener("orientationchange", remeasure);
    window.addEventListener("pageshow", remeasure);
    window.addEventListener("focus", remeasure);
    document.addEventListener("visibilitychange", remeasure);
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
      vv?.removeEventListener("resize", remeasure);
      vv?.removeEventListener("scroll", schedule);
    };
  }, [pathname]);

  return (
    <div ref={shell} className="mobile-app-shell bg-neutral-100 text-neutral-950" data-report-route={pathname === "/mobile/reports" || pathname.startsWith("/mobile/reports/")}>
      <div className="mobile-app-scroll">
        <div className="mobile-app-content">{children}</div>
      </div>
      <div id="mobile-bottom-nav-host" />
    </div>
  );
}
