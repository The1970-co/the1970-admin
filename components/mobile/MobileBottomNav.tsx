"use client";

import {
  getCurrentUserFromStorage,
  getCurrentUserPermissions,
} from "@/lib/current-user";
import {
  BarChart3,
  Bot,
  ClipboardCheck,
  ClipboardList,
  Home,
  ShoppingBag,
  User,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

const FULL_NAV_ITEMS = [
  {
    label: "Home",
    href: "/mobile",
    icon: Home,
    match: ["/mobile"],
    permissionKey: "mobile.nav.home",
  },
  {
    label: "Báo cáo",
    href: "/mobile/reports/overview",
    icon: BarChart3,
    match: ["/mobile/reports"],
    permissionKey: "mobile.nav.reports",
  },
  {
    label: "Auto",
    href: "/mobile/autopilot",
    icon: Bot,
    match: ["/mobile/autopilot"],
    permissionKey: "mobile.nav.autopilot",
    autopilotOnly: true,
  },
  {
    label: "Đơn",
    href: "/mobile/orders",
    icon: ShoppingBag,
    match: ["/mobile/orders"],
    permissionKey: "mobile.nav.orders",
  },
  {
    label: "Kiểm",
    href: "/mobile/stocktake",
    icon: ClipboardCheck,
    match: ["/mobile/stocktake"],
    permissionKey: "mobile.nav.stocktake",
  },
  {
    label: "Lịch sử",
    href: "/mobile/stocktake-history",
    icon: ClipboardList,
    match: ["/mobile/stocktake-history"],
    permissionKey: "mobile.nav.history",
  },
  {
    label: "Tôi",
    href: "/mobile/profile",
    icon: User,
    match: ["/mobile/profile", "/mobile/account"],
    permissionKey: "mobile.nav.profile",
  },
];

const STOCKTAKE_ONLY_NAV_ITEMS = [
  {
    label: "Kiểm",
    href: "/mobile/stocktake",
    icon: ClipboardCheck,
    match: ["/mobile/stocktake", "/mobile"],
  },
  {
    label: "Lịch sử",
    href: "/mobile/stocktake-history",
    icon: ClipboardList,
    match: ["/mobile/stocktake-history"],
  },
  {
    label: "Tôi",
    href: "/mobile/profile",
    icon: User,
    match: ["/mobile/profile", "/mobile/account"],
  },
];

function roleOf(user: any) {
  return [
    ...(Array.isArray(user?.roles) ? user.roles : []),
    user?.role,
    user?.roleCode,
    user?.staffRole,
  ]
    .map((item) => String(item || "").toLowerCase())
    .filter(Boolean);
}

function isOwnerOrAdmin(user: any) {
  const roles = roleOf(user);
  return roles.includes("owner") || roles.includes("admin");
}

function canSeeAutopilot(user: any) {
  if (!user) return false;
  if (isOwnerOrAdmin(user)) return true;

  const keys = getCurrentUserPermissions(
    user,
    user?.activeBranchId || user?.branchId,
  );
  return keys.includes("*") || keys.includes("autopilot.view");
}

function getMobileNavItems(user: any) {
  if (!user) return [];
  if (isOwnerOrAdmin(user)) return FULL_NAV_ITEMS;

  const keys = getCurrentUserPermissions(
    user,
    user?.activeBranchId || user?.branchId,
  );
  if (keys.includes("*")) return FULL_NAV_ITEMS;

  const hasExplicitMobileNavConfig = keys.some((key) =>
    String(key).startsWith("mobile.nav."),
  );

  // Backward compatible: tài khoản cũ chưa được gán bộ quyền mobile.nav.*
  // vẫn dùng menu cũ. Khi đã có ít nhất 1 mobile.nav.* thì chỉ hiện đúng các mục được cấp.
  if (!hasExplicitMobileNavConfig) {
    return FULL_NAV_ITEMS.filter(
      (item) => !item.autopilotOnly || canSeeAutopilot(user),
    );
  }

  return FULL_NAV_ITEMS.filter((item) => {
    if (!keys.includes(item.permissionKey)) return false;
    if (item.autopilotOnly && !canSeeAutopilot(user)) return false;
    return true;
  });
}

function hasAny(keys: string[], candidates: string[]) {
  return candidates.some((key) => keys.includes(key));
}

function isStocktakeOnlyUser(user: any) {
  if (!user || isOwnerOrAdmin(user)) return false;
  const keys = getCurrentUserPermissions(
    user,
    user?.activeBranchId || user?.branchId,
  );
  if (keys.includes("*")) return false;

  const hasStocktake = hasAny(keys, [
    "stocktake.view",
    "stocktake.scan",
    "stocktake.create",
    "stocktake.apply",
    "stocktake.edit",
    "inventory.stocktake",
  ]);

  const hasOtherMobileArea = hasAny(keys, [
    "dashboard.view",
    "reports.view",
    "orders.view",
    "orders.create",
    "finance.view",
    "cash_voucher.view",
    "products.view",
    "inventory.view",
    "marketing.view",
  ]);

  const roles = roleOf(user).join(" ");
  return (
    (hasStocktake && !hasOtherMobileArea) ||
    roles.includes("stocktake") ||
    roles.includes("kiemkho") ||
    roles.includes("kiểm kho")
  );
}

function isActive(pathname: string, item: (typeof FULL_NAV_ITEMS)[number]) {
  if (item.href === "/mobile")
    return pathname === "/mobile" || pathname === "/mobile/home";
  return item.match.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export default function MobileBottomNav() {
  const pathname = usePathname() || "";
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setPortalTarget(document.getElementById("mobile-bottom-nav-host"));
  }, []);
  const user =
    typeof window === "undefined" ? null : getCurrentUserFromStorage();
  const stocktakeOnly = useMemo(() => isStocktakeOnlyUser(user), [user]);
  const items = useMemo(
    () => (stocktakeOnly ? STOCKTAKE_ONLY_NAV_ITEMS : getMobileNavItems(user)),
    [stocktakeOnly, user],
  );
  useEffect(() => {
    if (!portalTarget || !items.length) return;
    window.dispatchEvent(
      new CustomEvent("ops:chat-slot", {
        detail: portalTarget.querySelector("[data-ops-chat-slot]"),
      }),
    );
    return () => {
      window.dispatchEvent(new CustomEvent("ops:chat-slot", { detail: null }));
    };
  }, [portalTarget, items.length]);

  if (!items.length || !portalTarget) return null;

  return createPortal(
    <nav className="mobile-app-bottom-nav z-50 border-t border-neutral-200 bg-white px-1 pb-[calc(10px+env(safe-area-inset-bottom))] pt-2 shadow-[0_-12px_32px_rgba(0,0,0,0.08)]">
      <div
        className={`mx-auto grid max-w-md grid-flow-col auto-cols-fr rounded-[1.5rem] bg-neutral-100 p-0.5`}
      >
        {items.map((item) => {
          const active = isActive(pathname, item as any);
          const Icon = item.icon;

          return (
            <Link
              style={item.href === "/mobile/profile" ? { order: 1 } : undefined}
              key={item.href}
              href={item.href}
              className={`flex min-w-0 min-h-[54px] flex-col items-center justify-center rounded-[1.15rem] px-0.5 text-[10px] font-bold transition active:scale-[0.96] ${
                active
                  ? "bg-neutral-950 text-white shadow-sm"
                  : "text-neutral-500"
              }`}
            >
              <Icon className="mb-1 h-5 w-5" />
              <span className="leading-none whitespace-nowrap text-[clamp(9px,2.55vw,10px)]">
                {item.label}
              </span>
            </Link>
          );
        })}
        <div data-ops-chat-slot="" style={{ display: "contents" }} />
      </div>
    </nav>,
    portalTarget,
  );
}
