"use client";

import { inAppWorkspace, leaveWorkspace } from "@/lib/mobile-workspace";
import { Capacitor } from "@capacitor/core";
import { mobileTarget } from "@/lib/mobile-operations";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

const MOBILE_HOME_URL = "https://operations.the1970.co/mobile";

function isNativeApp() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function shouldStayOnPath(pathname: string) {
  return pathname === "/mobile" || pathname.startsWith("/mobile/");
}

export default function MobileNativeRedirectGuard() {
  const pathname = usePathname();
  const prev = useRef(pathname);
  const router = useRouter();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const from = prev.current;
    prev.current = pathname;
    const to = mobileTarget(pathname);
    if (
      to &&
      (from.startsWith("/mobile/ops/") || from === "/mobile/work-schedule")
    ) {
      router.replace(to + location.search + location.hash);
      return;
    }
    if (shouldStayOnPath(pathname)) {
      leaveWorkspace();
      return;
    }
    if (!isNativeApp() || inAppWorkspace(pathname)) return;

    // Trong app iOS, nếu AuthProvider/login web lỡ đẩy sang /control, /login,
    // /orders, /products, /finance... thì kéo ngược về mobile shell ngay.
    try {
      localStorage.setItem("the1970_force_mobile", "1");
      localStorage.setItem("the1970_login_from", "mobile");
    } catch {}

    window.location.replace(MOBILE_HOME_URL);
  }, [pathname, router]);

  return null;
}
