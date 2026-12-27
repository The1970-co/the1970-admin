"use client";

import ScheduleApprovalBadge from "./work-schedule/ScheduleApprovalBadge";
import { ChatButton } from "./internal-chat/Chat";
import AppearanceMenu from "./AppearanceMenu";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import WorkspaceTabs from "@/components/admin/layout/WorkspaceTabs";
import BranchTransferNotifications from "@/components/admin/BranchTransferNotifications";
import {apiFetch as wsFetch} from "@/lib/api";
import { useAuth } from "@/components/admin/auth/AuthProvider";
import { getRequiredPermissionForPath } from "@/lib/route-permissions";
import { PERMISSIONS } from "@/lib/permissions";
import { getCurrentUserBranchOptions, getCurrentUserBranchLabel } from "@/lib/current-user";

type MenuItem = {
  href?: string;
  label: string;
  permission: string;
  adminOnly?: boolean;
  children?: MenuItem[];
};

const MENU: MenuItem[] = [
  { href: "/internal-chat", label: "Trao đổi nội bộ", permission: "menu.internal_chat" },
  { href: "/control/music", label: "Âm nhạc", permission: PERMISSIONS.MENU_MUSIC, adminOnly: true },
  { href: "/control", label: "Tổng quan", permission: PERMISSIONS.MENU_DASHBOARD },
  {
    label: "Đơn hàng",
    permission: PERMISSIONS.MENU_ORDERS,
    children: [
      { href: "/orders", label: "Danh sách", permission: PERMISSIONS.MENU_ORDERS },
      { href: "/create-order", label: "Tạo đơn", permission: PERMISSIONS.MENU_CREATE_ORDER },
      { href: "/pos", label: "POS bán tại quầy", permission: PERMISSIONS.MENU_POS },
      { href: "/returns", label: "Đơn trả hàng", permission: PERMISSIONS.MENU_RETURNS },
    ],
  },
  {
    label: "Sản phẩm",
    permission: PERMISSIONS.MENU_PRODUCTS,
    children: [
      { href: "/products", label: "Danh sách", permission: PERMISSIONS.MENU_PRODUCTS },
      { href: "/promotions", label: "Khuyến mại", permission: PERMISSIONS.MENU_PROMOTIONS },
      { href: "/control/product-categories", label: "Danh mục", permission: PERMISSIONS.MENU_PRODUCT_CATEGORIES },
      { href: "/control/suppliers", label: "Nhà cung cấp", permission: PERMISSIONS.MENU_SUPPLIERS },
    ],
  },
  {
    label: "Website",
    permission: PERMISSIONS.MENU_WEBSITE,
    children: [
      { href: "/website/homepage", label: "Trang chủ", permission: PERMISSIONS.MENU_WEBSITE_HOMEPAGE },
      { href: "/website/navigation", label: "Menu website", permission: PERMISSIONS.MENU_WEBSITE_NAVIGATION },
      { href: "/website/collections", label: "Trang danh mục", permission: PERMISSIONS.MENU_WEBSITE_NAVIGATION },
      { href: "/website/product-detail", label: "Chi tiết sản phẩm", permission: PERMISSIONS.MENU_WEBSITE_HOMEPAGE },
      { href: "/website/landing", label: "Landing Page", permission: PERMISSIONS.MENU_WEBSITE_HOMEPAGE },
      { href: "/website/inspiration", label: "Style Inspiration", permission: PERMISSIONS.MENU_WEBSITE_HOMEPAGE },
      { href: "/website/fonts", label: "Thư viện font", permission: PERMISSIONS.MENU_WEBSITE_SETTINGS },
      { href: "/website/settings", label: "Cài đặt website", permission: PERMISSIONS.MENU_WEBSITE_SETTINGS },
      { href: "/website/products", label: "Sản phẩm website", permission: PERMISSIONS.MENU_WEBSITE_PRODUCTS },
    ],
  },
  {
    label: "Mẫu mã & Vải",
    permission: PERMISSIONS.MENU_SAMPLE_FABRIC,
    children: [
      { href: "/fabric-library", label: "Bảng vải", permission: PERMISSIONS.MENU_FABRIC_LIBRARY },
      { href: "/design-samples", label: "Triển khai mẫu", permission: PERMISSIONS.MENU_DESIGN_SAMPLES },
      { href: "/measurement-library", label: "Bảng thông số", permission: PERMISSIONS.MENU_MEASUREMENT_LIBRARY },
      { href: "/fabric-receipts", label: "Vải về", permission: PERMISSIONS.MENU_FABRIC_RECEIPTS },
      { href: "/fabric-orders", label: "Lệnh đặt vải", permission: PERMISSIONS.MENU_FABRIC_LIBRARY, adminOnly: true },
      { href: "/production", label: "Sản xuất", permission: PERMISSIONS.MENU_PRODUCTION },
      { href: "/accessories", label: "Nguyên phụ liệu", permission: PERMISSIONS.MENU_ACCESSORIES },
    ],
  },
  {
    label: "Kho",
    permission: PERMISSIONS.MENU_INVENTORY,
    children: [
      { href: "/inventory", label: "Kho hàng", permission: PERMISSIONS.MENU_INVENTORY },
      { href: "/inventory-logs", label: "Lịch sử kho", permission: PERMISSIONS.MENU_INVENTORY_LOGS },
      { href: "/control/purchase-receipts", label: "Phiếu nhập", permission: PERMISSIONS.MENU_PURCHASE_RECEIPT },
      { href: "/control/stock-transfers", label: "Phiếu chuyển kho", permission: PERMISSIONS.MENU_STOCK_TRANSFER },
      { href: "/stocktake", label: "Kiểm kho", permission: PERMISSIONS.MENU_STOCKTAKE },
      { href: "/stocktake-sessions", label: "Lịch sử kiểm kho", permission: PERMISSIONS.MENU_STOCKTAKE },
      { href: "/control/warehouse-map", label: "Sơ đồ kho 3D", permission: PERMISSIONS.MENU_WAREHOUSE_MAP },
    ],
  },
  {
    label: "Tài chính",
    permission: PERMISSIONS.MENU_FINANCE,
    children: [
      { href: "/finance/daily", label: "Tổng quan dòng tiền", permission: PERMISSIONS.MENU_FINANCE },
      { href: "/finance/cash-receipts", label: "Phiếu thu", permission: PERMISSIONS.MENU_CASH_VOUCHER },
      { href: "/finance/cash-payments", label: "Phiếu chi", permission: PERMISSIONS.MENU_CASH_VOUCHER },
      { href: "/finance/ghn-reconciliation", label: "Đối soát COD GHN", permission: PERMISSIONS.MENU_FINANCE_GHN_RECONCILIATION },
      { href: "/finance/local-delivery", label: "Đối soát nội thành", permission: PERMISSIONS.MENU_FINANCE_LOCAL_DELIVERY },
      { href: "/finance/revenue", label: "Báo cáo tài chính", permission: PERMISSIONS.MENU_REPORTS },
      { href: "/finance/supplier-payments", label: "Thanh toán nhà cung cấp", permission: PERMISSIONS.MENU_SUPPLIER_PAYMENTS },
    ],
  },
  {
    label: "Nhân sự",
    permission: "menu.payroll",
    children: [
      { href: "/work-schedule", label: "Lịch làm việc", permission: "menu.work_schedule" },
      { href: "/payroll", label: "Sổ lương", permission: "menu.payroll" },
      { href: "/payroll/config", label: "Cấu hình lương", permission: "payroll.config" },
      { href: "/payroll/settings", label: "Cài đặt tự động", permission: "payroll.config" },
      { href: "/staff-transfer", label: "Chuyển chi nhánh nhân viên", permission: PERMISSIONS.MENU_STAFF_TRANSFER },
    ],
  },
  {
    label: "Vận hành nâng cao",
    permission: PERMISSIONS.MENU_AUTOPILOT,
    children: [
      { href: "/control/autopilot", label: "Autopilot", permission: PERMISSIONS.MENU_AUTOPILOT },
      { href: "/control/marketing/meta-ads", label: "Meta Ads Operating Center", permission: PERMISSIONS.MENU_AUTOPILOT },
      { href: "/control/marketing/meta-products", label: "Sản phẩm từ Ads", permission: PERMISSIONS.MENU_AUTOPILOT },
      { href: "/control/marketing/meta-war-room", label: "Meta War Room", permission: PERMISSIONS.MENU_AUTOPILOT },
      { href: "/control/ai-content", label: "AI Content", permission: PERMISSIONS.MENU_AI_CONTENT },
    ],
  },
  {
    label: "Bán hàng đa kênh",
    permission: PERMISSIONS.MENU_OMNI_INBOX,
    children: [
      { href: "/messages", label: "Tin nhắn", permission: PERMISSIONS.MENU_OMNI_MESSAGES },
      { href: "/comments", label: "Bình luận", permission: PERMISSIONS.MENU_OMNI_COMMENTS },
      { href: "/livestream", label: "Livestream", permission: PERMISSIONS.MENU_OMNI_LIVESTREAM },
    ],
  },
  {
    label: "Hệ thống",
    permission: "menu.system_group",
    children: [
      { href: "/permissions", label: "Phân quyền", permission: PERMISSIONS.MENU_PERMISSIONS },
      { href: "/settings", label: "Cấu hình", permission: PERMISSIONS.MENU_SETTINGS },
      { href: "/dashboard/notifications", label: "Báo cáo & cảnh báo", permission: PERMISSIONS.MENU_SETTINGS, adminOnly: true },
      { href: "/print-center", label: "Trung tâm in ấn", permission: PERMISSIONS.MENU_PRINT_CENTER },
    ],
  },
  {
    label: "Khách hàng",
    permission: PERMISSIONS.MENU_CUSTOMERS,
    children: [
      { href: "/control/customers", label: "Danh sách khách hàng", permission: PERMISSIONS.MENU_CUSTOMERS },
    ],
  },
];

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
  const raw = String(value || "").trim().toUpperCase();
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
  const branchCode = normalizeBranchCode(user?.branchCode || user?.branchName || user?.branch || user?.branchId);
  if (!name) return "Tài khoản";
  return branchCode ? `${name} - ${branchCode}` : name;
}

const WEBSITE_MENU_ROUTES: ReadonlyArray<readonly [string, string]> = [
  ["/website/homepage", PERMISSIONS.MENU_WEBSITE_HOMEPAGE],
  ["/website/navigation", PERMISSIONS.MENU_WEBSITE_NAVIGATION],
  ["/website/collections", PERMISSIONS.MENU_WEBSITE_NAVIGATION],
  ["/website/product-detail", PERMISSIONS.MENU_WEBSITE_HOMEPAGE],
  ["/website/landing", PERMISSIONS.MENU_WEBSITE_HOMEPAGE],
  ["/website/inspiration", PERMISSIONS.MENU_WEBSITE_HOMEPAGE],
  ["/website/fonts", PERMISSIONS.MENU_WEBSITE_SETTINGS],
  ["/website/settings", PERMISSIONS.MENU_WEBSITE_SETTINGS],
  ["/website/products", PERMISSIONS.MENU_WEBSITE_PRODUCTS],
];

function getWebsiteMenuPermission(pathname: string) {
  return WEBSITE_MENU_ROUTES.find(([href]) =>
    pathname === href || pathname.startsWith(`${href}/`),
  )?.[1] || null;
}

function canAccessWebsiteMenu(
  permission: string,
  can: (permission?: string | null) => boolean,
  admin: boolean,
) {
  return admin || (
    can(PERMISSIONS.MENU_WEBSITE) &&
    can(PERMISSIONS.WEBSITE_VIEW) &&
    can(permission)
  );
}

function filterMenu(
  items: MenuItem[],
  can: (permission?: string | null) => boolean,
  admin: boolean,
): MenuItem[] {
  return items
    .map((item) => {
      if (item.adminOnly && !admin) return null;

      if (item.children?.length) {
        const children = filterMenu(item.children, can, admin);
        if (!children.length) return null;
        return { ...item, children };
      }

      const websitePermission = item.href ? getWebsiteMenuPermission(item.href) : null;
      if (websitePermission) {
        return canAccessWebsiteMenu(websitePermission, can, admin) ? item : null;
      }
      return can(item.permission) ? item : null;
    })
    .filter(Boolean) as MenuItem[];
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
        <p className="text-[11px] uppercase tracking-[0.30em] text-neutral-400">Admin panel</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-neutral-950">The 1970</h1>
        <p className="mt-1 text-sm text-neutral-500">Core operations dashboard</p>
      </div>

      <nav className="mt-8 space-y-3">
        {visibleMenu.map((item) => {
          if (item.children?.length) {
            const parentActive = item.children.some((child) => isMenuActive(pathname, child.href));
            return (
              <div key={item.label} className={`rounded-[26px] border px-3 py-3 transition ${parentActive ? "border-neutral-300 bg-neutral-50" : "border-neutral-200 bg-white"}`}>
                <div className="px-2 pb-2 text-sm font-semibold text-neutral-950">{item.label}</div>
                <div className="space-y-1">
                  {item.children.map((child) => {
                    const isActive = isMenuActive(pathname, child.href);
                    return (
                      <Link key={child.href} href={child.href!} prefetch={false} onClick={onNavigate} className={`block rounded-2xl px-3 py-2.5 text-sm transition ${isActive ? "bg-neutral-900 font-medium text-white shadow-sm" : "text-neutral-700 hover:bg-neutral-100"}`}>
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

export default function AdminShell({ children, title }: { children: React.ReactNode; title?: string }) {
  const { user, loading, checked, error, can, logout, activeBranchId, setActiveBranchId } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      const stored = window.localStorage.getItem(
        "the1970.adminSidebarOpen",
      );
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
    const toggleSidebar = () =>
      setDesktopSidebarOpen((current) => !current);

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
  
  const wsKey = JSON.stringify([user?.id,activeBranchId]);
  const [wsGlobalAccess,setWsGlobalAccess] = useState<{key:string;allowed:boolean}|null>(null);
  const wsNeedsCheck = !!user && checked && !loading && !admin && !can("menu.work_schedule");
  useEffect(()=>{
    if(!wsNeedsCheck)return;
    let live=true;
    wsFetch("/work-schedule/global-access",{method:"GET",redirectOnUnauthorized:false,timeoutMs:10000})
      .then(r=>r.ok?r.json():null).then(v=>{if(live)setWsGlobalAccess({key:wsKey,allowed:v?.allowed===true})})
      .catch(()=>{if(live)setWsGlobalAccess({key:wsKey,allowed:false})});
    return ()=>{live=false};
  },[wsKey,wsNeedsCheck]);
  const wsAllowed=wsNeedsCheck && wsGlobalAccess?.key===wsKey && wsGlobalAccess.allowed;
  const wsWaiting=(pathname==="/work-schedule" || pathname==="/work-schedule/") && wsNeedsCheck && wsGlobalAccess?.key!==wsKey;
  const visibleMenu = useMemo(() => filterMenu(MENU, k=>(k==="menu.work_schedule" && wsAllowed)||can(k), admin), [can, admin,wsAllowed]);
  const requiredPermission = useMemo(() => getRequiredPermissionForPath(pathname), [pathname]);
  const websitePermission = getWebsiteMenuPermission(pathname);
  const adminOnlyRoute =
    pathname === "/control/music" || pathname.startsWith("/control/music/") ||
    pathname === "/fabric-orders" ||
    pathname.startsWith("/fabric-orders/");
  // Website pages use their own permission, independent of the internal products menu.
  const canAccessCurrentRoute = websitePermission
    ? canAccessWebsiteMenu(websitePermission, can, admin)
    : (!requiredPermission || can(requiredPermission) || (requiredPermission==="menu.work_schedule" && (wsAllowed||wsWaiting))) && (!adminOnlyRoute || admin);

  useEffect(() => {
    if (!checked || loading || !user || canAccessCurrentRoute) return;
    const firstHref = getFirstHref(visibleMenu);
    if (firstHref && pathname !== firstHref) router.replace(firstHref);
  }, [checked, loading, user, canAccessCurrentRoute, visibleMenu, pathname, router]);

  const staffName = normalizeDisplayName(user?.name) || "Tài khoản";
  const initials = staffName.split(/\s+/).map((part: string) => part[0]).join("").slice(0, 2);

  const branchOptions = useMemo(() => getCurrentUserBranchOptions(user), [user]);
  const selectedBranch = branchOptions.find((option) => option.branchId === activeBranchId)
    || branchOptions[0];
  const workingBranchName = selectedBranch?.branchName
    || (activeBranchId ? getCurrentUserBranchLabel(user, activeBranchId) : "")
    || (admin ? "Toàn hệ thống" : "Chưa chọn chi nhánh");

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

  return (
    <div data-ops-shell="" className="h-screen overflow-hidden bg-neutral-50">
      <div className="flex h-screen">
        <aside data-ops-nav=""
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
          <header data-ops-top="" className="shrink-0 border-b border-neutral-200 bg-white px-3 py-3 md:px-6 md:py-4">
            <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <button type="button" onClick={() => setMobileMenuOpen(true)} className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-neutral-200 bg-white text-lg text-neutral-900 lg:hidden" aria-label="Mở menu">
                  ☰
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDesktopSidebarOpen((current) => !current)
                  }
                  className="mt-0.5 hidden h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-neutral-200 bg-white text-lg text-neutral-900 transition hover:bg-neutral-50 lg:inline-flex"
                  aria-label={
                    desktopSidebarOpen
                      ? "Ẩn menu chính"
                      : "Hiện menu chính"
                  }
                  title={
                    desktopSidebarOpen
                      ? "Ẩn menu chính"
                      : "Hiện menu chính"
                  }
                >
                  ☰
                </button>
                {can("menu.internal_chat") && pathname !== "/internal-chat" && <ChatButton key={JSON.stringify([user?.id,activeBranchId])} />}
                <AppearanceMenu key={String((user as any).id || getHeaderStaffName(user))}
                  canEdit={userRoles(user).includes("admin")} account={String((user as any).id || getHeaderStaffName(user))}
                  path={pathname} menu={visibleMenu} />
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-neutral-500 md:text-[14px] md:tracking-[0.34em]">The 1970 Operations</p>
                  <h2 className="mt-1 truncate text-[18px] font-semibold tracking-tight text-neutral-900 md:text-[18px]">{title || "Admin System"}</h2>
                </div>
              </div>

              {/* Keep the global music player beside the working-branch controls. */}
              <div className="contents md:ml-auto md:flex md:min-w-0 md:max-w-full md:flex-wrap md:items-center md:justify-end md:gap-3">
                {(admin || (can("menu.work_schedule") && can("work_schedule.approve"))) && <ScheduleApprovalBadge key={JSON.stringify([user?.id,activeBranchId])} />}
                <div id="ops-music-player-host" className="min-w-0 w-full max-w-[300px] empty:hidden md:w-[300px] md:text-right md:[&>aside]:text-left" />

                <div className="hidden min-w-0 max-w-full gap-2 md:flex md:flex-row md:flex-wrap md:items-center md:justify-end">
                  <div className="flex min-w-0 max-w-full items-center gap-2 rounded-xl border border-neutral-200 bg-white px-2.5 py-1.5">
                    <div aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-xs font-semibold text-white">{initials}</div>
                    <div className="min-w-0 max-w-[180px]">
                      <div title={staffName} className="truncate text-xs font-semibold leading-4 text-neutral-900">{staffName}</div>
                      {branchOptions.length > 1 ? (
                        <select
                          value={selectedBranch?.branchId || ""}
                          onChange={(event) => setActiveBranchId(event.target.value)}
                          className="block max-w-full cursor-pointer rounded border-0 bg-transparent py-0 pr-1 text-[11px] leading-4 text-neutral-500 focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-400"
                          aria-label="Chi nhánh làm việc"
                          title="Đổi chi nhánh làm việc"
                        >
                          {branchOptions.map((option) => (
                            <option key={option.branchId} value={option.branchId}>{option.branchName}</option>
                          ))}
                        </select>
                      ) : (
                        <div title={workingBranchName} className="truncate text-[11px] leading-4 text-neutral-500">{workingBranchName}</div>
                      )}
                    </div>
                  </div>

                  <button type="button" onClick={logout} className="inline-flex h-8 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-white px-2.5 text-xs font-medium text-neutral-600 transition hover:bg-neutral-50">
                    Đăng xuất
                  </button>
                </div>
              </div>
            </div>
          </header>

          <WorkspaceTabs />

          <main data-ops-page="" className="min-h-0 min-w-0 flex-1 overflow-y-auto p-3 pb-24 md:p-6">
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
          <button type="button" className="absolute inset-0 bg-black/40" onClick={() => setMobileMenuOpen(false)} aria-label="Đóng menu" />
          <aside data-ops-nav="" className="relative h-full w-[84vw] max-w-[330px] overflow-y-auto bg-white px-5 py-6 shadow-2xl">
            <div className="mb-5 flex justify-end">
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="rounded-full border border-neutral-200 px-3 py-1 text-sm text-neutral-600 hover:bg-neutral-50">Đóng</button>
            </div>
            <SidebarContent visibleMenu={visibleMenu} pathname={pathname} onNavigate={() => setMobileMenuOpen(false)} />
          </aside>
        </div>
      ) : null}

      <BranchTransferNotifications />
    </div>
  );
}
