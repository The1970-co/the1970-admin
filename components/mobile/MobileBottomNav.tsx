"use client";

import { getCurrentUserFromStorage, getCurrentUserPermissions } from "@/lib/current-user";
import { BarChart3, Bot, ClipboardCheck, ClipboardList, Home, Music2, ShoppingBag, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

const FULL_NAV_ITEMS = [
  { label: "Home", href: "/mobile", icon: Home, match: ["/mobile"], permissionKey: "mobile.nav.home" },
  { label: "Báo cáo", href: "/mobile/reports/overview", icon: BarChart3, match: ["/mobile/reports"], permissionKey: "mobile.nav.reports" },
  { label: "Auto", href: "/mobile/autopilot", icon: Bot, match: ["/mobile/autopilot"], permissionKey: "mobile.nav.autopilot", autopilotOnly: true },
  { label: "Music", href: "/mobile/music", icon: Music2, match: ["/mobile/music"], permissionKey: "menu.music", adminOnly: true },
  { label: "Đơn", href: "/mobile/orders", icon: ShoppingBag, match: ["/mobile/orders"], permissionKey: "mobile.nav.orders" },
  { label: "Kiểm", href: "/mobile/stocktake", icon: ClipboardCheck, match: ["/mobile/stocktake"], permissionKey: "mobile.nav.stocktake" },
  { label: "Lịch sử", href: "/mobile/stocktake-history", icon: ClipboardList, match: ["/mobile/stocktake-history"], permissionKey: "mobile.nav.history" },
  { label: "Tôi", href: "/mobile/profile", icon: User, match: ["/mobile/profile", "/mobile/account"], permissionKey: "mobile.nav.profile" },
];

const STOCKTAKE_ONLY_NAV_ITEMS = [
  { label: "Kiểm", href: "/mobile/stocktake", icon: ClipboardCheck, match: ["/mobile/stocktake", "/mobile"] },
  { label: "Lịch sử", href: "/mobile/stocktake-history", icon: ClipboardList, match: ["/mobile/stocktake-history"] },
  { label: "Tôi", href: "/mobile/profile", icon: User, match: ["/mobile/profile", "/mobile/account"] },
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

  const keys = getCurrentUserPermissions(user, user?.activeBranchId || user?.branchId);
  return keys.includes("*") || keys.includes("autopilot.view");
}

function getMobileNavItems(user: any) {
  if (!user) return [];
  if (isOwnerOrAdmin(user)) return FULL_NAV_ITEMS;

  const permittedItems=FULL_NAV_ITEMS.filter(item=>!item.adminOnly);
  const keys = getCurrentUserPermissions(user, user?.activeBranchId || user?.branchId);
  if (keys.includes("*")) return permittedItems;

  const hasExplicitMobileNavConfig = keys.some((key) => String(key).startsWith("mobile.nav."));

  // Backward compatible: tài khoản cũ chưa được gán bộ quyền mobile.nav.*
  // vẫn dùng menu cũ. Khi đã có ít nhất 1 mobile.nav.* thì chỉ hiện đúng các mục được cấp.
  if (!hasExplicitMobileNavConfig) {
    return permittedItems.filter(
      (item) => !item.autopilotOnly || canSeeAutopilot(user),
    );
  }

  return permittedItems.filter((item) => {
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
  const keys = getCurrentUserPermissions(user, user?.activeBranchId || user?.branchId);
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
  return (hasStocktake && !hasOtherMobileArea) || roles.includes("stocktake") || roles.includes("kiemkho") || roles.includes("kiểm kho");
}

function isActive(pathname: string, item: (typeof FULL_NAV_ITEMS)[number]) {
  if (item.href === "/mobile") return pathname === "/mobile" || pathname === "/mobile/home";
  return item.match.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export default function MobileBottomNav() {
  const pathname = usePathname() || "";
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [user,setUser]=useState<any>(null);
  useLayoutEffect(() => {
    const syncUser=()=>setUser(getCurrentUserFromStorage());
    setPortalTarget(document.getElementById("mobile-bottom-nav-host"));
    syncUser();
    window.addEventListener("the1970:auth-changed",syncUser);
    window.addEventListener("storage",syncUser);
    window.addEventListener("focus",syncUser);
    return()=>{window.removeEventListener("the1970:auth-changed",syncUser);window.removeEventListener("storage",syncUser);window.removeEventListener("focus",syncUser);};
  }, []);
  const stocktakeOnly = useMemo(() => isStocktakeOnlyUser(user), [user]);
  const items = useMemo(
    () => (stocktakeOnly ? STOCKTAKE_ONLY_NAV_ITEMS : getMobileNavItems(user)),
    [stocktakeOnly, user],
  );
  const gridCols =
    items.length <= 1
      ? "grid-cols-1"
      : items.length === 2
        ? "grid-cols-2"
        : items.length === 3
          ? "grid-cols-3"
          : items.length === 4
            ? "grid-cols-4"
            : items.length === 5
              ? "grid-cols-5"
              : items.length === 6
                ? "grid-cols-6"
                : items.length === 7 ? "grid-cols-7" : "grid-cols-8";
  const compact=items.length>7;

  if (!items.length || !portalTarget) return null;

  return createPortal(
    <nav aria-label="Điều hướng app" className={`mobile-app-bottom-nav z-50 border-t border-neutral-200 bg-white pt-2 shadow-[0_-12px_32px_rgba(0,0,0,0.08)] ${compact?"px-2":"px-3"}`}>
      <div className={`mx-auto grid max-w-md ${gridCols} ${compact?"gap-0.5":"gap-1"} rounded-[1.5rem] bg-neutral-100 p-1`}>
        {items.map((item) => {
          const active = isActive(pathname, item as any);
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active?"page":undefined}
              className={`flex min-h-[54px] min-w-0 flex-col items-center justify-center rounded-[1.15rem] px-0.5 font-bold transition active:scale-[0.96] ${compact?"text-[9px]":"text-[10px]"} ${
                active ? "bg-neutral-950 text-white shadow-sm" : "text-neutral-500"
              }`}
            >
              <Icon className={compact?"mb-1 h-[18px] w-[18px]":"mb-1 h-5 w-5"} />
              <span className="whitespace-nowrap leading-none">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>,
    portalTarget,
  );
}
