"use client";

import {
  isOwnerUser,
  getActiveBranchIdFromStorage,
  getCurrentUserBranchOptions,
  getCurrentUserPermissions,
} from "@/lib/current-user";
import {
  Music2,
  LayoutGrid,
  Search,
  X,
  ChevronRight,
  Wallet,
  Users,
  ShieldCheck,
  CalendarDays,
  Package,
  Store,
  Globe,
  Layers3,
  ChartNoAxesCombined,
  MessagesSquare,
  Settings2,
  ContactRound,
  Boxes,
  NotebookTabs,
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
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { MENU, filterMenu } from "@/lib/operations-menu";
import "./compact-operations.css";

import { apiFetch } from "@/lib/api";
import { getRequiredPermissionForPath } from "@/lib/route-permissions";
import { useAuth } from "@/components/admin/auth/AuthProvider";
const FULL_NAV_ITEMS = [
  {
    label: "Trang chủ",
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
    getActiveBranchIdFromStorage(user),
  );
  return keys.includes("*") || keys.includes("autopilot.view");
}

function getMobileNavItems(user: any) {
  if (!user) return [];
  if (isOwnerOrAdmin(user)) return FULL_NAV_ITEMS;

  const keys = getCurrentUserPermissions(
    user,
    getActiveBranchIdFromStorage(user),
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
    getActiveBranchIdFromStorage(user),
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
    "menu.payroll",
    "menu.work_schedule",
    "menu.permissions",
    "menu.finance",
  ]);

  const roles = roleOf(user).join(" ");
  return (
    (hasStocktake && !hasOtherMobileArea) ||
    roles.includes("stocktake") ||
    roles.includes("kiemkho") ||
    roles.includes("kiểm kho")
  );
}

function isActive(pathname: string, item: Entry) {
  if (item.href === "/mobile")
    return pathname === "/mobile" || pathname === "/mobile/home";
  return item.match.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

type Entry = {
  source?: string;
  full?: string;
  href: string;
  label: string;
  icon: typeof Home;
  match: string[];
};
type Group = {
  name: string;
  icon: typeof Home;
  accent: string;
  entries: Entry[];
};
const lunar: Entry = {
  href: "/mobile/lich-am",
  label: "Lịch âm",
  match: ["/mobile/lich-am"],
  icon: CalendarDays,
};
const music: Entry = {
  href: "/mobile/music",
  label: "Âm nhạc",
  match: ["/mobile/music"],
  icon: Music2,
};
const look: Record<string, [typeof Home, string]> = {
  "Nhân sự": [Users, "#7653c5"],
  "Tài chính": [Wallet, "#138562"],
  "Hệ thống": [Settings2, "#526781"],
  "Đơn hàng": [ShoppingBag, "#c06a24"],
  "Sản phẩm": [Package, "#a95c3c"],
  Kho: [Boxes, "#177e8f"],
  Website: [Globe, "#376bc1"],
  "Khách hàng": [ContactRound, "#ac4872"],
  "Mẫu mã & Vải": [Layers3, "#8658a5"],
  "Bán hàng đa kênh": [MessagesSquare, "#007f9f"],
  "Vận hành nâng cao": [ChartNoAxesCombined, "#455aba"],
};
const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim();

const mobileRoutes: Record<string, string> = {
  "/products": "/mobile/products",
  "/fabric-library": "/mobile/fabric-library",
  "/design-samples": "/mobile/samples",
  "/measurement-library": "/mobile/measurement-library",
  "/fabric-receipts": "/mobile/fabric",
  "/fabric-orders": "/mobile/fabric-orders",
  "/accessories": "/mobile/accessories",
  "/production": "/mobile/production/orders",
  "/work-schedule": "/mobile/work-schedule",
  "/finance/daily": "/mobile/finance/daily",
  "/orders": "/mobile/orders",
  "/control/autopilot": "/mobile/autopilot",
  "/stocktake": "/mobile/stocktake",
  "/stocktake-sessions": "/mobile/stocktake-history",
  "/dashboard/notifications": "/mobile/reports/notifications",
};
const destinations: Record<string, [string, string]> = {
  "/mobile": ["Tiện ích", "Trang chủ"],
  "/mobile/profile": ["Tiện ích", "Tài khoản của tôi"],
  "/mobile/music": ["Tiện ích", "Âm nhạc"],
  "/mobile/reports/overview": ["Báo cáo", "Tổng quan báo cáo"],
  "/mobile/autopilot": ["Vận hành nâng cao", "Autopilot"],
  "/mobile/orders": ["Đơn hàng", "Danh sách đơn hàng"],
  "/mobile/stocktake": ["Kho", "Kiểm kho"],
  "/mobile/stocktake-history": ["Kho", "Lịch sử kiểm kho"],
};
const shortcuts = [
  "/work-schedule",
  "/finance/daily",
  "/payroll",
  "/permissions",
];
const preferred = ["Nhân sự", "Tài chính", "Hệ thống", "Tiện ích"];
function Menu({
  groups,
  close,
  person,
  branch,
}: {
  groups: Group[];
  close: () => void;
  person: string;
  branch: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [search, find] = useState(""),
    [tab, select] = useState("");
  const q = normalize(search);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      el.close();
      document.body.style.overflow = old;
    };
  }, []);
  const shown = groups
    .filter((g) => q || !tab || g.name === tab)
    .map((g) => ({
      ...g,
      entries: g.entries.filter((x) =>
        normalize(
          g.name +
            " " +
            x.label +
            " " +
            x.href +
            (x.source === "/finance/daily" ? " dòng tiền" : ""),
        ).includes(q),
      ),
    }))
    .filter((g) => g.entries.length);
  const fast = shortcuts
    .map((h) =>
      groups
        .flatMap((g) => g.entries)
        .find((x) => x.href === h || x.source === h),
    )
    .filter((x): x is Entry => !!x);
  function visit() {
    close();
  }
  return createPortal(
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-label="Menu vận hành"
      className="fixed inset-0 m-auto h-dvh max-h-none w-screen max-w-md overflow-hidden border-0 bg-[#f3f4f8] p-0 text-[#191b22] backdrop:bg-black/35 sm:h-[92dvh] sm:rounded-[28px]"
      style={{
        fontFamily: "-apple-system,BlinkMacSystemFont,system-ui,sans-serif",
      }}
    >
      <div
        className="flex h-full flex-col"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <header className="shrink-0 border-b border-black/5 bg-[#fafafc]/95 px-3 pt-2 pb-2">
          <div className="flex items-center gap-3">
            <div className="min-w-0 grow">
              <div className="text-[10px] font-semibold tracking-[0.25em] text-neutral-500">
                THE 1970
              </div>
              <h1 className="text-[19px] font-bold tracking-tight">Vận hành</h1>
            </div>
            <div className="max-w-[45%] text-right">
              <b className="block truncate text-sm">{person}</b>
              <span className="block truncate text-xs text-neutral-500">
                {branch}
              </span>
            </div>
            <button
              type="button"
              aria-label="Đóng menu"
              onClick={close}
              className="grid size-10 place-items-center rounded-full bg-black/5"
            >
              <X size={19} />
            </button>
          </div>
          <label className="mt-2 flex h-10 items-center gap-2 rounded-xl bg-[#eaeaf0] px-3 text-neutral-500">
            <Search size={17} />
            <input
              value={search}
              type="search"
              placeholder="Tìm chức năng"
              onChange={(e) => {
                find(e.target.value);
                select("");
              }}
              className="min-w-0 flex-1 bg-transparent text-base text-black outline-none"
            />
          </label>
          {!q && (
            <div className="mt-2 flex gap-2 overflow-x-auto [scrollbar-width:none]">
              {["", ...groups.map((g) => g.name)].map((t) => (
                <button
                  type="button"
                  key={t}
                  aria-pressed={t === tab}
                  onClick={() => select(t)}
                  className={
                    "shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold " +
                    (t === tab
                      ? "bg-[#202127] text-white"
                      : "bg-black/5 text-neutral-700")
                  }
                >
                  {t || "Tất cả"}
                </button>
              ))}
            </div>
          )}
        </header>
        <div
          key={tab + q}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-2"
          style={{ paddingBottom: "calc(32px + env(safe-area-inset-bottom))" }}
        >
          {!tab && !q && fast.length > 0 && (
            <div className="mb-3 grid grid-cols-2 gap-2">
              {fast.map((x, i) => (
                <Link
                  prefetch={false}
                  key={x.href}
                  href={x.href}
                  onClick={() => visit()}
                  className="flex min-h-11 items-center gap-2 rounded-xl bg-white px-2 text-[13px] font-semibold shadow-[0_1px_4px_#1516300a] active:bg-neutral-100"
                >
                  <span
                    className="grid size-7 shrink-0 place-items-center rounded-[10px] text-white"
                    style={{
                      background: ["#6366cf", "#158362", "#bc6a33", "#3e6dbb"][
                        i
                      ],
                    }}
                  >
                    <x.icon size={18} />
                  </span>
                  {(x.source || x.href) === "/finance/daily"
                    ? "Dòng tiền"
                    : x.label}
                </Link>
              ))}
            </div>
          )}
          {!shown.length && (
            <p className="p-5 text-center text-sm text-neutral-500">
              Không tìm thấy chức năng.
            </p>
          )}
          {shown.map((g) => (
            <section key={g.name} className="mb-3">
              <h2 className="mb-2 pl-1 text-[13px] font-semibold text-[#656977]">
                {g.name}
              </h2>
              <div className="overflow-hidden rounded-[14px] bg-white pl-3 shadow-[0_1px_4px_#15163008]">
                {g.entries.map((x) => (
                  <div
                    key={x.href}
                    className="flex items-center border-b border-black/5 last:border-0"
                  >
                    <Link
                      prefetch={false}
                      href={x.href}
                      className="flex min-h-[42px] min-w-0 flex-1 items-center gap-2 pr-2 text-[13px] font-medium active:bg-neutral-100"
                      onClick={() => visit()}
                    >
                      <span
                        className="grid size-7 shrink-0 place-items-center rounded-[10px]"
                        style={{ color: g.accent, background: g.accent + "12" }}
                      >
                        <x.icon size={18} />
                      </span>
                      <span className="flex-1">{x.label}</span>
                      {!x.full && (
                        <ChevronRight
                          className="shrink-0 text-neutral-400"
                          size={16}
                        />
                      )}
                    </Link>
                    {x.full && (
                      <Link
                        prefetch={false}
                        href={x.full}
                        aria-label={"Mở bản đầy đủ · " + x.label}
                        onClick={() => visit()}
                        className="flex min-h-[42px] items-center px-3 text-xs font-medium text-blue-700"
                      >
                        Nâng cao
                      </Link>
                    )}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
export default function MobileBottomNav() {
  const pathname = usePathname() || "";
  const { user, activeBranchId, checked, loading } = useAuth();
  const [host, setHost] = useState<HTMLElement | null>(null),
    [open, setOpen] = useState(false),
    [grant, setGrant] = useState("");
  useEffect(() => {
    const shell = document.querySelector<HTMLElement>(".mobile-app-shell");
    if (shell) shell.dataset.opsRoute = pathname;
    setHost(document.getElementById("mobile-bottom-nav-host"));
    setOpen(false);
    return () => {
      if (shell?.dataset.opsRoute === pathname) delete shell.dataset.opsRoute;
    };
  }, [pathname, user?.id, activeBranchId]);
  const admin = isOwnerUser(user),
    keys = getCurrentUserPermissions(user, activeBranchId);
  const stock = isStocktakeOnlyUser(user);
  const identity = JSON.stringify([user?.id, activeBranchId]);
  const can = (k?: string | null) =>
    !!user && (!k || admin || keys.includes("*") || keys.includes(k));
  const needs = !!user && !stock && !can("menu.work_schedule");
  useEffect(() => {
    let live = true;
    if (open && needs) {
      setGrant("");
      void apiFetch("/work-schedule/global-access", {
        method: "GET",
        redirectOnUnauthorized: false,
        timeoutMs: 10000,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((v) => {
          if (live && v?.allowed === true) setGrant(identity);
        })
        .catch(() => {});
    }
    return () => {
      live = false;
    };
  }, [identity, open, needs]);
  const allowed = (k?: string | null) =>
    can(k) || (k === "menu.work_schedule" && needs && grant === identity);
  const legacy: Entry[] = stock
    ? STOCKTAKE_ONLY_NAV_ITEMS
    : getMobileNavItems(user);
  const primary: Entry[] = stock
    ? legacy
    : [
        ...legacy.filter(
          (x) => x.href === "/mobile" || x.href === "/mobile/orders",
        ),
        ...(admin ? [music] : []),
        ...legacy.filter(
          (x) => x.href !== "/mobile" && x.href !== "/mobile/orders",
        ),
      ].slice(0, 3);
  const top = [...primary];
  if (
    !stock &&
    can("products.view") &&
    allowed(getRequiredPermissionForPath("/products"))
  ) {
    const at = top.findIndex((x) => x.href === music.href);
    top.splice(at < 0 ? Math.min(2, top.length) : at, 0, {
      href: mobileRoutes["/products"],
      label: "Sản phẩm",
      icon: Package,
      match: ["/mobile/products", "/mobile/ops/products"],
    });
  }
  const display = !!host && !!user && checked && !loading;
  useEffect(() => {
    if (!display || !host) return;
    window.dispatchEvent(
      new CustomEvent("ops:chat-slot", {
        detail: host.querySelector("[data-ops-chat-slot]"),
      }),
    );
    return () => {
      window.dispatchEvent(new CustomEvent("ops:chat-slot", { detail: null }));
    };
  }, [host, display]);
  if (!host || !display) return null;
  const groups: Group[] = [];
  if (open) {
    const quick = [...legacy, ...(admin ? [music] : [])];
    const add = (name: string, x: Entry) => {
      let group = groups.find((g) => g.name === name);
      if (!group) {
        const [icon, accent] = look[name] || [Home, "#2667bd"];
        group = { name, accent, icon, entries: [] };
        groups.push(group);
      }
      if (!group.entries.some((e) => e.href === x.href)) group.entries.push(x);
    };
    for (const group of stock ? [] : filterMenu(MENU, allowed, admin)) {
      for (const x of group.children || [group]) {
        const href = x.href;
        if (
          !href ||
          href === "/control/music" ||
          href === "/internal-chat" ||
          !allowed(getRequiredPermissionForPath(href))
        )
          continue;
        const mobile = mobileRoutes[href];
        const useMobile =
          !!mobile &&
          (![
            "/orders",
            "/control/autopilot",
            "/stocktake",
            "/stocktake-sessions",
          ].includes(href) ||
            href === "/dashboard/notifications" ||
            quick.some((e) => e.href === mobile));
        const target = useMobile ? mobile : "/mobile/ops" + href;
        const icon =
          href === "/work-schedule"
            ? CalendarDays
            : href === "/permissions"
              ? ShieldCheck
              : href === "/payroll"
                ? NotebookTabs
                : look[group.label]?.[0] || Store;
        const label =
          href === "/finance/daily"
            ? "Tổng quan nguồn tiền"
            : href === "/control"
              ? "Tổng quan quản trị"
              : x.label === "Danh sách"
                ? "Danh sách " + group.label.toLowerCase()
                : x.label;
        add(group.children ? group.label : "Tiện ích", {
          href: target,
          source: href,
          full:
            useMobile && href !== "/work-schedule"
              ? "/mobile/ops" + href
              : undefined,
          match: [target],
          icon,
          label,
        });
      }
    }
    if (!stock) add("Tiện ích", lunar);
    for (const x of quick) {
      const [name, label] = destinations[x.href] || ["Tiện ích", x.label];
      add(name, { ...x, label });
    }
    const rank = (v: string) =>
      preferred.includes(v) ? preferred.indexOf(v) : 10;
    groups.sort((a, b) => rank(a.name) - rank(b.name));
  }
  const branch =
    getCurrentUserBranchOptions(user).find((x) => x.branchId === activeBranchId)
      ?.branchName ||
    user.branchName ||
    (admin ? "Toàn hệ thống" : "");
  return createPortal(
    <>
      <nav
        aria-label="Điều hướng ứng dụng"
        className="mobile-app-bottom-nav z-50 border-t border-black/5 bg-white/95 px-2 pt-1 backdrop-blur-xl"
        style={{
          padding:
            "4px max(3px,env(safe-area-inset-right)) max(4px,calc(env(safe-area-inset-bottom, 0px) - 9px)) max(3px,env(safe-area-inset-left))",
          background: "#f4f5f8",
        }}
      >
        <style>{`
        .ops67bar{margin:auto;max-width:540px;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);align-items:center}
        .ops67bar>a,.ops67bar>button,.ops67bar>[data-ops-chat-slot]>*{min-width:0;max-width:100%;height:46px;padding:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;white-space:nowrap;font-size:clamp(9px,2.38vw,11px);line-height:1.2;letter-spacing:-.18px}
        .ops67bar .short67{display:none}
        @media(max-width:369px){.ops67bar .short67{display:inline}.ops67bar .long67{display:none}}
        `}</style>
        <div className="ops67bar">
          {[...top, null, ...(stock ? [] : [lunar])].map((x) => {
            if (!x)
              return (
                <div
                  key="chat"
                  data-ops-chat-slot=""
                  style={{ display: "contents" }}
                />
              );
            const active = !open && isActive(pathname, x);
            return (
              <Link
                key={x.href}
                prefetch={x.href === "/mobile/orders" ? undefined : false}
                aria-label={x.label}
                href={x.href}
                aria-current={active ? "page" : undefined}
                className={
                  "flex min-h-[45px] min-w-0 flex-col items-center justify-center gap-1 rounded-[14px] text-[10px] font-semibold " +
                  (active
                    ? "bg-black text-white shadow-sm"
                    : "text-neutral-600")
                }
              >
                <x.icon size={20} />
                {x.label === "Trang chủ" || x.label === "Sản phẩm" ? (
                  <>
                    <span className="long67">{x.label}</span>
                    <span className="short67">
                      {x.label === "Trang chủ" ? "Trang chủ" : "SP"}
                    </span>
                  </>
                ) : (
                  x.label
                )}
              </Link>
            );
          })}

          <button
            type="button"
            aria-label="Mở menu vận hành"
            aria-expanded={open}
            onClick={() => setOpen(true)}
            className={
              "flex min-h-[45px] flex-col items-center justify-center gap-1 rounded-[14px] text-[10px] font-semibold " +
              (open ||
              !(stock ? top : [...top, lunar]).some((x) =>
                isActive(pathname, x),
              )
                ? "bg-black text-white shadow-sm"
                : "text-neutral-600")
            }
          >
            <LayoutGrid size={20} />
            Menu
          </button>
        </div>
      </nav>
      {open && (
        <Menu
          groups={groups}
          close={() => setOpen(false)}
          person={user.name || "Tài khoản"}
          branch={branch}
        />
      )}
    </>,
    host,
  );
}
