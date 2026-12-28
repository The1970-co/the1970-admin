"use client";
import { apiFetch } from "@/lib/api-client";
import { createContext, useContext } from "react";
import { mobileTarget } from "@/lib/mobile-operations";
const MobileFrame = createContext(false);

import ScheduleApprovalBadge from "./work-schedule/ScheduleApprovalBadge";
import { ChatButton } from "./internal-chat/Chat";
import AppearanceMenu from "./AppearanceMenu";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import WorkspaceTabs from "@/components/admin/layout/WorkspaceTabs";
import BranchTransferNotifications from "@/components/admin/BranchTransferNotifications";
import { apiFetch as wsFetch } from "@/lib/api";
import { useAuth } from "@/components/admin/auth/AuthProvider";
import { getRequiredPermissionForPath } from "@/lib/route-permissions";
import {
  MENU,
  filterMenu,
  getWebsiteMenuPermission,
  canAccessWebsiteMenu,
  type MenuItem,
} from "@/lib/operations-menu";
import { inAppWorkspace } from "@/lib/mobile-workspace";
import CompactWorkspace from "@/components/mobile/CompactWorkspace";
import MobileBottomNav from "@/components/mobile/MobileBottomNav";
import MobilePushBootstrap from "@/components/mobile/MobilePushBootstrap";
import { ArrowLeft, Maximize2, Minimize2 } from "lucide-react";
import {
  getCurrentUserBranchOptions,
  getCurrentUserBranchLabel,
} from "@/lib/current-user";

function userRoles(user: any) {
  return [...(Array.isArray(user?.roles) ? user.roles : []), user?.role]
    .map((role) => String(role || "").toLowerCase())
    .filter(Boolean);
}

function isAdminUser(user: any) {
  const roles = userRoles(user);
  return roles.includes("admin") || roles.includes("owner");
}

function normalizeDisplayName(value?: string | null) {
  return String(value || "")
    .replace(/\s+-\s+[A-Za-z0-9À-ỹ]+\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function normalizeBranchCode(value?: string | null) {
  const raw = String(value || "")
    .trim()
    .toUpperCase();
  if (!raw) return "";
  if (/^[A-Z0-9]{1,4}$/.test(raw)) return raw;

  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/Đ/g, "D")
    .replace(/đ/g, "d")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0])
    .join("")
    .slice(0, 4)
    .toUpperCase();
}

function getHeaderStaffName(user: any) {
  const name = normalizeDisplayName(user?.name);
  const branchCode = normalizeBranchCode(
    user?.branchCode || user?.branchName || user?.branch || user?.branchId,
  );
  if (!name) return "Tài khoản";
  return branchCode ? `${name} - ${branchCode}` : name;
}

function getFirstHref(items: MenuItem[]): string {
  for (const item of items) {
    if (item.href) return item.href;
    const child = getFirstHref(item.children || []);
    if (child) return child;
  }
  return "";
}

function isMenuActive(pathname: string, href?: string) {
  if (!href) return false;

  // Payroll special-case:
  // /payroll is the list/detail area. It should NOT stay active when user is in
  // /payroll/config or /payroll/settings.
  if (href === "/payroll") {
    return (
      pathname === "/payroll" ||
      (pathname.startsWith("/payroll/") &&
        !pathname.startsWith("/payroll/config") &&
        !pathname.startsWith("/payroll/settings"))
    );
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

function SidebarContent({
  visibleMenu,
  pathname,
  onNavigate,
}: {
  visibleMenu: MenuItem[];
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <>
      <div>
        <p className="text-[11px] uppercase tracking-[0.30em] text-neutral-400">
          Admin panel
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-neutral-950">
          The 1970
        </h1>
        <p className="mt-1 text-sm text-neutral-500">
          Core operations dashboard
        </p>
      </div>

      <nav className="mt-8 space-y-3">
        {visibleMenu.map((item) => {
          if (item.children?.length) {
            const parentActive = item.children.some((child) =>
              isMenuActive(pathname, child.href),
            );
            return (
              <div
                key={item.label}
                className={`rounded-[26px] border px-3 py-3 transition ${parentActive ? "border-neutral-300 bg-neutral-50" : "border-neutral-200 bg-white"}`}
              >
                <div className="px-2 pb-2 text-sm font-semibold text-neutral-950">
                  {item.label}
                </div>
                <div className="space-y-1">
                  {item.children.map((child) => {
                    const isActive = isMenuActive(pathname, child.href);
                    return (
                      <Link
                        key={child.href}
                        href={child.href!}
                        prefetch={false}
                        onClick={onNavigate}
                        className={`block rounded-2xl px-3 py-2.5 text-sm transition ${isActive ? "bg-neutral-900 font-medium text-white shadow-sm" : "text-neutral-700 hover:bg-neutral-100"}`}
                      >
                        {child.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          }

          const isActive = isMenuActive(pathname, item.href);
          const isDashboard = item.href === "/control";
          return (
            <Link
              key={item.href}
              href={item.href!}
              prefetch={false}
              onClick={onNavigate}
              className={
                isDashboard
                  ? `block rounded-[26px] border px-4 py-4 text-sm transition ${
                      isActive
                        ? "border-neutral-900 bg-neutral-900 font-semibold text-white shadow-sm"
                        : "border-neutral-200 bg-white font-semibold text-neutral-950 hover:bg-neutral-50"
                    }`
                  : `block rounded-2xl px-4 py-3 text-sm transition ${
                      isActive
                        ? "bg-neutral-900 font-medium text-white shadow-sm"
                        : "text-neutral-800 hover:bg-neutral-100"
                    }`
              }
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}

export default function AdminShell(props: {
  children: React.ReactNode;
  title?: string;
}) {
  const nested = useContext(MobileFrame);
  return nested ? <>{props.children}</> : <ShellContent {...props} />;
}
function ShellContent({
  children,
  title,
}: {
  children: React.ReactNode;
  title?: string;
}) {
  const {
    user,
    loading,
    checked,
    error,
    can,
    logout,
    activeBranchId,
    setActiveBranchId,
  } = useAuth();
  const route = usePathname();
  const mobile =
    route.startsWith("/mobile/ops/") || route === "/mobile/work-schedule";
  const pathname =
    route === "/mobile/work-schedule"
      ? "/work-schedule"
      : mobile
        ? route.slice("/mobile/ops".length)
        : route;
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [widePath, setWidePath] = useState("");
  const wide = widePath === pathname;
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      const stored = window.localStorage.getItem("the1970.adminSidebarOpen");
      if (stored === "0") setDesktopSidebarOpen(false);
    } catch {
      // Ignore storage errors.
    }
  }, []);

  useEffect(() => {
    if (!mounted) return;
    try {
      window.localStorage.setItem(
        "the1970.adminSidebarOpen",
        desktopSidebarOpen ? "1" : "0",
      );
    } catch {
      // Ignore storage errors.
    }
  }, [desktopSidebarOpen, mounted]);

  useEffect(() => {
    const toggleSidebar = () => setDesktopSidebarOpen((current) => !current);

    window.addEventListener(
      "the1970:toggle-admin-sidebar",
      toggleSidebar as EventListener,
    );

    return () => {
      window.removeEventListener(
        "the1970:toggle-admin-sidebar",
        toggleSidebar as EventListener,
      );
    };
  }, []);

  const admin = useMemo(() => isAdminUser(user), [user]);

  const wsKey = JSON.stringify([user?.id, activeBranchId]);
  const [wsGlobalAccess, setWsGlobalAccess] = useState<{
    key: string;
    allowed: boolean;
  } | null>(null);
  const wsNeedsCheck =
    !!user && checked && !loading && !admin && !can("menu.work_schedule");
  useEffect(() => {
    if (!wsNeedsCheck) return;
    let live = true;
    wsFetch("/work-schedule/global-access", {
      method: "GET",
      redirectOnUnauthorized: false,
      timeoutMs: 10000,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((v) => {
        if (live)
          setWsGlobalAccess({ key: wsKey, allowed: v?.allowed === true });
      })
      .catch(() => {
        if (live) setWsGlobalAccess({ key: wsKey, allowed: false });
      });
    return () => {
      live = false;
    };
  }, [wsKey, wsNeedsCheck]);
  const wsAllowed =
    wsNeedsCheck && wsGlobalAccess?.key === wsKey && wsGlobalAccess.allowed;
  const wsWaiting =
    (pathname === "/work-schedule" || pathname === "/work-schedule/") &&
    wsNeedsCheck &&
    wsGlobalAccess?.key !== wsKey;
  const [usAccess,setUsAccess]=useState<{id:string;allowed:boolean}|null>(null);
  useEffect(()=>{
    if(!user?.id||loading||!checked)return;
    let active=true;
    apiFetch("/us/admin/access").then(r=>r.ok?r.json():null).then(v=>{if(active)setUsAccess({id:String(user.id),allowed:v?.allowed===true});}).catch(()=>{if(active)setUsAccess(null)});
    return()=>{active=false};
  },[user?.id,loading,checked,pathname]);
  const usAllowed=!!user?.id&&usAccess?.id===String(user.id)&&usAccess.allowed;
  const visibleMenu = useMemo(
    () => [
      ...filterMenu(MENU,(k) => (k === "menu.work_schedule" && wsAllowed) || can(k),admin),
      ...(usAllowed?[{href:"/us",label:"Thị trường US",permission:"menu.us_market"}]:[]),
    ],
    [can, admin, wsAllowed,usAllowed],
  );
  const requiredPermission = useMemo(
    () => getRequiredPermissionForPath(pathname),
    [pathname],
  );
  const websitePermission = getWebsiteMenuPermission(pathname);
  const adminOnlyRoute =
    pathname === "/control/music" ||
    pathname.startsWith("/control/music/") ||
    pathname === "/fabric-orders" ||
    pathname.startsWith("/fabric-orders/");
  // Website pages use their own permission, independent of the internal products menu.
  const canAccessCurrentRoute = websitePermission
    ? canAccessWebsiteMenu(websitePermission, can, admin)
    : (!requiredPermission ||
        can(requiredPermission) ||
        (requiredPermission === "menu.work_schedule" &&
          (wsAllowed || wsWaiting))) &&
      (!adminOnlyRoute || admin);

  useEffect(() => {
    if (!checked || loading || !user || canAccessCurrentRoute) return;
    if (mobile || inAppWorkspace(pathname)) {
      router.replace("/mobile");
      return;
    }
    const firstHref = getFirstHref(visibleMenu);
    if (firstHref && pathname !== firstHref) router.replace(firstHref);
  }, [
    checked,
    loading,
    user,
    canAccessCurrentRoute,
    visibleMenu,
    mobile,
    pathname,
    router,
  ]);

  const staffName = normalizeDisplayName(user?.name) || "Tài khoản";
  const initials = staffName
    .split(/\s+/)
    .map((part: string) => part[0])
    .join("")
    .slice(0, 2);

  const branchOptions = useMemo(
    () => getCurrentUserBranchOptions(user),
    [user],
  );
  const selectedBranch =
    branchOptions.find((option) => option.branchId === activeBranchId) ||
    branchOptions[0];
  const workingBranchName =
    selectedBranch?.branchName ||
    (activeBranchId ? getCurrentUserBranchLabel(user, activeBranchId) : "") ||
    (admin ? "Toàn hệ thống" : "Chưa chọn chi nhánh");

  if (!mounted || !checked || loading || wsWaiting) {
    return (
      <div className="flex h-screen items-center justify-center bg-neutral-50 text-sm text-neutral-500">
        Đang kiểm tra quyền từ hệ thống...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex h-screen items-center justify-center bg-neutral-50 text-sm text-neutral-500">
        {error || "Phiên đăng nhập không hợp lệ."}
      </div>
    );
  }

  if (mobile || inAppWorkspace(pathname)) {
    const section = visibleMenu
      .flatMap((x) => x.children || [x])
      .filter(
        (x) =>
          x.href && (pathname === x.href || pathname.startsWith(x.href + "/")),
      )
      .sort((a, b) => (b.href?.length || 0) - (a.href?.length || 0))[0];
    const menuRoute = MENU.flatMap((x) => x.children || [x])
      .filter(
        (x) =>
          x.href && (pathname === x.href || pathname.startsWith(x.href + "/")),
      )
      .sort((a, b) => (b.href?.length || 0) - (a.href?.length || 0))[0];
    const accessible =
      canAccessCurrentRoute &&
      (!menuRoute || (!!section && section.href === menuRoute.href));
    return (
      <MobileFrame.Provider value={mobile}>
        <div
          data-phone={mobile ? "true" : undefined}
          onClickCapture={(e) => {
            if (
              !mobile ||
              e.defaultPrevented ||
              e.button !== 0 ||
              e.metaKey ||
              e.ctrlKey ||
              e.altKey ||
              e.shiftKey
            )
              return;
            const a = (e.target as Element).closest<HTMLAnchorElement>(
              "a[href]",
            );
            if (
              !a ||
              a.hasAttribute("download") ||
              (a.target && a.target !== "_self")
            )
              return;
            const url = new URL(a.href, location.href);
            const to =
              url.origin === location.origin && mobileTarget(url.pathname);
            if (to) {
              e.preventDefault();
              e.stopPropagation();
              router.push(to + url.search + url.hash);
            }
          }}
          data-mobile-ops=""
          className="flex h-dvh min-w-0 flex-col overflow-hidden bg-[#f3f4f7] text-neutral-950"
          style={{ paddingTop: "env(safe-area-inset-top)" }}
        >
          {!mobile && <MobilePushBootstrap />}
          <header className="flex shrink-0 items-center gap-2 border-b border-black/5 bg-white/90 px-2 py-1">
            <Link
              href="/mobile"
              aria-label="Về trang chủ"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-neutral-100"
            >
              <ArrowLeft size={19} />
            </Link>
            <div className="min-w-0 flex-1">
              <strong className="block truncate text-[16px]">
                {title || section?.label || "The 1970"}
              </strong>
              {branchOptions.length > 1 ? (
                <select
                  className="block max-w-full truncate bg-transparent text-xs text-blue-700"
                  aria-label="Chi nhánh làm việc"
                  value={selectedBranch?.branchId || ""}
                  onChange={(e) => setActiveBranchId(e.target.value)}
                >
                  {branchOptions.map((o) => (
                    <option key={o.branchId} value={o.branchId}>
                      {o.branchName}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="block truncate text-xs text-neutral-500">
                  {workingBranchName}
                </span>
              )}
            </div>
            {(admin ||
              (can("menu.work_schedule") && can("work_schedule.approve"))) && (
              <ScheduleApprovalBadge key={wsKey} />
            )}
            <button
              type="button"
              className="grid size-10 place-items-center rounded-full bg-neutral-100"
              aria-label={wide ? "Vừa màn hình" : "Mở rộng bảng"}
              onClick={() => setWidePath(wide ? "" : pathname)}
            >
              {wide ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>
          </header>
          <div id="ops-music-player-host" className="shrink-0 empty:hidden" />
          <main
            key={pathname}
            data-ops-page=""
            className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain p-2 pb-6"
          >
            <CompactWorkspace path={pathname} wide={wide} phone={mobile}>
              {accessible ? children : <p>Tài khoản chưa có quyền truy cập.</p>}
            </CompactWorkspace>
          </main>
          {!mobile && (
            <div id="mobile-bottom-nav-host" className="relative shrink-0" />
          )}
          <MobileBottomNav />
        </div>
      </MobileFrame.Provider>
    );
  }
  return (
    <div data-ops-shell="" className="h-screen overflow-hidden bg-neutral-50">
      <div className="flex h-screen">
        <aside
          data-ops-nav=""
          className={`hidden h-screen shrink-0 overflow-y-auto border-r border-neutral-200 bg-white transition-[width,padding,opacity] duration-200 lg:block ${
            desktopSidebarOpen
              ? "w-[250px] px-5 py-6 opacity-100"
              : "w-0 overflow-hidden border-r-0 px-0 py-6 opacity-0"
          }`}
          aria-hidden={!desktopSidebarOpen}
        >
          <div className="w-[210px]">
            <SidebarContent visibleMenu={visibleMenu} pathname={pathname} />
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <header
            data-ops-top=""
            className="shrink-0 border-b border-neutral-200 bg-white px-3 py-3 md:px-6 md:py-4"
          >
            <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-neutral-200 bg-white text-lg text-neutral-900 lg:hidden"
                  aria-label="Mở menu"
                >
                  ☰
                </button>
                <button
                  type="button"
                  onClick={() => setDesktopSidebarOpen((current) => !current)}
                  className="mt-0.5 hidden h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-neutral-200 bg-white text-lg text-neutral-900 transition hover:bg-neutral-50 lg:inline-flex"
                  aria-label={
                    desktopSidebarOpen ? "Ẩn menu chính" : "Hiện menu chính"
                  }
                  title={
                    desktopSidebarOpen ? "Ẩn menu chính" : "Hiện menu chính"
                  }
                >
                  ☰
                </button>
                {can("menu.internal_chat") && pathname !== "/internal-chat" && (
                  <ChatButton
                    key={JSON.stringify([user?.id, activeBranchId])}
                  />
                )}
                <AppearanceMenu
                  key={String((user as any).id || getHeaderStaffName(user))}
                  canEdit={userRoles(user).includes("admin")}
                  account={String((user as any).id || getHeaderStaffName(user))}
                  path={pathname}
                  menu={visibleMenu}
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-neutral-500 md:text-[14px] md:tracking-[0.34em]">
                    The 1970 Operations
                  </p>
                  <h2 className="mt-1 truncate text-[18px] font-semibold tracking-tight text-neutral-900 md:text-[18px]">
                    {title || "Admin System"}
                  </h2>
                </div>
              </div>

              {/* Keep the global music player beside the working-branch controls. */}
              <div className="contents md:ml-auto md:flex md:min-w-0 md:max-w-full md:flex-wrap md:items-center md:justify-end md:gap-3">
                {(admin ||
                  (can("menu.work_schedule") &&
                    can("work_schedule.approve"))) && (
                  <ScheduleApprovalBadge
                    key={JSON.stringify([user?.id, activeBranchId])}
                  />
                )}
                <div
                  id="ops-music-player-host"
                  className="min-w-0 w-full max-w-[300px] empty:hidden md:w-[300px] md:text-right md:[&>aside]:text-left"
                />

                <div className="hidden min-w-0 max-w-full gap-2 md:flex md:flex-row md:flex-wrap md:items-center md:justify-end">
                  <div className="flex min-w-0 max-w-full items-center gap-2 rounded-xl border border-neutral-200 bg-white px-2.5 py-1.5">
                    <div
                      aria-hidden="true"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-xs font-semibold text-white"
                    >
                      {initials}
                    </div>
                    <div className="min-w-0 max-w-[180px]">
                      <div
                        title={staffName}
                        className="truncate text-xs font-semibold leading-4 text-neutral-900"
                      >
                        {staffName}
                      </div>
                      {branchOptions.length > 1 ? (
                        <select
                          value={selectedBranch?.branchId || ""}
                          onChange={(event) =>
                            setActiveBranchId(event.target.value)
                          }
                          className="block max-w-full cursor-pointer rounded border-0 bg-transparent py-0 pr-1 text-[11px] leading-4 text-neutral-500 focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-400"
                          aria-label="Chi nhánh làm việc"
                          title="Đổi chi nhánh làm việc"
                        >
                          {branchOptions.map((option) => (
                            <option
                              key={option.branchId}
                              value={option.branchId}
                            >
                              {option.branchName}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div
                          title={workingBranchName}
                          className="truncate text-[11px] leading-4 text-neutral-500"
                        >
                          {workingBranchName}
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={logout}
                    className="inline-flex h-8 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-white px-2.5 text-xs font-medium text-neutral-600 transition hover:bg-neutral-50"
                  >
                    Đăng xuất
                  </button>
                </div>
              </div>
            </div>
          </header>

          <WorkspaceTabs />

          <main
            data-ops-page=""
            className="min-h-0 min-w-0 flex-1 overflow-y-auto p-3 pb-24 md:p-6"
          >
            {canAccessCurrentRoute ? (
              children
            ) : (
              <div className="rounded-[28px] border border-neutral-200 bg-white p-6 text-sm text-neutral-600 shadow-sm">
                Tài khoản này chưa được cấp quyền truy cập màn này.
              </div>
            )}
          </main>
        </div>
      </div>

      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Đóng menu"
          />
          <aside
            data-ops-nav=""
            className="relative h-full w-[84vw] max-w-[330px] overflow-y-auto bg-white px-5 py-6 shadow-2xl"
          >
            <div className="mb-5 flex justify-end">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-full border border-neutral-200 px-3 py-1 text-sm text-neutral-600 hover:bg-neutral-50"
              >
                Đóng
              </button>
            </div>
            <SidebarContent
              visibleMenu={visibleMenu}
              pathname={pathname}
              onNavigate={() => setMobileMenuOpen(false)}
            />
          </aside>
        </div>
      ) : null}

      <BranchTransferNotifications />
    </div>
  );
}
