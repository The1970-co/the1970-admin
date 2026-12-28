import { PERMISSIONS } from "@/lib/permissions";
type MenuItem = {
  href?: string;
  label: string;
  permission: string;
  adminOnly?: boolean;
  children?: MenuItem[];
};

const MENU: MenuItem[] = [
  {
    href: "/internal-chat",
    label: "Trao đổi nội bộ",
    permission: "menu.internal_chat",
  },
  {
    href: "/control/music",
    label: "Âm nhạc",
    permission: PERMISSIONS.MENU_MUSIC,
    adminOnly: true,
  },
  {
    href: "/control",
    label: "Tổng quan",
    permission: PERMISSIONS.MENU_DASHBOARD,
  },
  {
    label: "Đơn hàng",
    permission: PERMISSIONS.MENU_ORDERS,
    children: [
      {
        href: "/orders",
        label: "Danh sách",
        permission: PERMISSIONS.MENU_ORDERS,
      },
      {
        href: "/create-order",
        label: "Tạo đơn",
        permission: PERMISSIONS.MENU_CREATE_ORDER,
      },
      {
        href: "/pos",
        label: "POS bán tại quầy",
        permission: PERMISSIONS.MENU_POS,
      },
      {
        href: "/returns",
        label: "Đơn trả hàng",
        permission: PERMISSIONS.MENU_RETURNS,
      },
    ],
  },
  {
    href: "/us",
    label: "Thị trường US",
    permission: "menu.us_market",
  },
  {
    label: "Sản phẩm",
    permission: PERMISSIONS.MENU_PRODUCTS,
    children: [
      {
        href: "/products",
        label: "Danh sách",
        permission: PERMISSIONS.MENU_PRODUCTS,
      },
      {
        href: "/promotions",
        label: "Khuyến mại",
        permission: PERMISSIONS.MENU_PROMOTIONS,
      },
      {
        href: "/control/product-categories",
        label: "Danh mục",
        permission: PERMISSIONS.MENU_PRODUCT_CATEGORIES,
      },
      {
        href: "/control/suppliers",
        label: "Nhà cung cấp",
        permission: PERMISSIONS.MENU_SUPPLIERS,
      },
    ],
  },
  {
    label: "Website",
    permission: PERMISSIONS.MENU_WEBSITE,
    children: [
      {
        href: "/website/homepage",
        label: "Trang chủ",
        permission: PERMISSIONS.MENU_WEBSITE_HOMEPAGE,
      },
      {
        href: "/website/navigation",
        label: "Menu website",
        permission: PERMISSIONS.MENU_WEBSITE_NAVIGATION,
      },
      {
        href: "/website/collections",
        label: "Trang danh mục",
        permission: PERMISSIONS.MENU_WEBSITE_NAVIGATION,
      },
      {
        href: "/website/product-detail",
        label: "Chi tiết sản phẩm",
        permission: PERMISSIONS.MENU_WEBSITE_HOMEPAGE,
      },
      {
        href: "/website/landing",
        label: "Landing Page",
        permission: PERMISSIONS.MENU_WEBSITE_HOMEPAGE,
      },
      {
        href: "/website/inspiration",
        label: "Style Inspiration",
        permission: PERMISSIONS.MENU_WEBSITE_HOMEPAGE,
      },
      {
        href: "/website/fonts",
        label: "Thư viện font",
        permission: PERMISSIONS.MENU_WEBSITE_SETTINGS,
      },
      {
        href: "/website/settings",
        label: "Cài đặt website",
        permission: PERMISSIONS.MENU_WEBSITE_SETTINGS,
      },
      {
        href: "/website/products",
        label: "Sản phẩm website",
        permission: PERMISSIONS.MENU_WEBSITE_PRODUCTS,
      },
    ],
  },
  {
    label: "Mẫu mã & Vải",
    permission: PERMISSIONS.MENU_SAMPLE_FABRIC,
    children: [
      {
        href: "/fabric-library",
        label: "Bảng vải",
        permission: PERMISSIONS.MENU_FABRIC_LIBRARY,
      },
      {
        href: "/design-samples",
        label: "Triển khai mẫu",
        permission: PERMISSIONS.MENU_DESIGN_SAMPLES,
      },
      {
        href: "/measurement-library",
        label: "Bảng thông số",
        permission: PERMISSIONS.MENU_MEASUREMENT_LIBRARY,
      },
      {
        href: "/fabric-receipts",
        label: "Vải về",
        permission: PERMISSIONS.MENU_FABRIC_RECEIPTS,
      },
      {
        href: "/fabric-orders",
        label: "Lệnh đặt vải",
        permission: PERMISSIONS.MENU_FABRIC_LIBRARY,
        adminOnly: true,
      },
      {
        href: "/production",
        label: "Sản xuất",
        permission: PERMISSIONS.MENU_PRODUCTION,
      },
      {
        href: "/accessories",
        label: "Nguyên phụ liệu",
        permission: PERMISSIONS.MENU_ACCESSORIES,
      },
    ],
  },
  {
    label: "Kho",
    permission: PERMISSIONS.MENU_INVENTORY,
    children: [
      {
        href: "/inventory",
        label: "Kho hàng",
        permission: PERMISSIONS.MENU_INVENTORY,
      },
      {
        href: "/inventory-logs",
        label: "Lịch sử kho",
        permission: PERMISSIONS.MENU_INVENTORY_LOGS,
      },
      {
        href: "/control/purchase-receipts",
        label: "Phiếu nhập",
        permission: PERMISSIONS.MENU_PURCHASE_RECEIPT,
      },
      {
        href: "/control/stock-transfers",
        label: "Phiếu chuyển kho",
        permission: PERMISSIONS.MENU_STOCK_TRANSFER,
      },
      {
        href: "/stocktake",
        label: "Kiểm kho",
        permission: PERMISSIONS.MENU_STOCKTAKE,
      },
      {
        href: "/stocktake-sessions",
        label: "Lịch sử kiểm kho",
        permission: PERMISSIONS.MENU_STOCKTAKE,
      },
      {
        href: "/control/warehouse-map",
        label: "Sơ đồ kho 3D",
        permission: PERMISSIONS.MENU_WAREHOUSE_MAP,
      },
    ],
  },
  {
    label: "Tài chính",
    permission: PERMISSIONS.MENU_FINANCE,
    children: [
      {
        href: "/finance/daily",
        label: "Tổng quan dòng tiền",
        permission: PERMISSIONS.MENU_FINANCE,
      },
      {
        href: "/finance/cash-receipts",
        label: "Phiếu thu",
        permission: PERMISSIONS.MENU_CASH_VOUCHER,
      },
      {
        href: "/finance/cash-payments",
        label: "Phiếu chi",
        permission: PERMISSIONS.MENU_CASH_VOUCHER,
      },
      {
        href: "/finance/ghn-reconciliation",
        label: "Đối soát COD GHN",
        permission: PERMISSIONS.MENU_FINANCE_GHN_RECONCILIATION,
      },
      {
        href: "/finance/local-delivery",
        label: "Đối soát nội thành",
        permission: PERMISSIONS.MENU_FINANCE_LOCAL_DELIVERY,
      },
      {
        href: "/finance/revenue",
        label: "Báo cáo tài chính",
        permission: PERMISSIONS.MENU_REPORTS,
      },
      {
        href: "/finance/supplier-payments",
        label: "Thanh toán nhà cung cấp",
        permission: PERMISSIONS.MENU_SUPPLIER_PAYMENTS,
      },
    ],
  },
  {
    label: "Nhân sự",
    permission: "menu.payroll",
    children: [
      {
        href: "/work-schedule",
        label: "Lịch làm việc",
        permission: "menu.work_schedule",
      },
      { href: "/payroll", label: "Sổ lương", permission: "menu.payroll" },
      {
        href: "/payroll/config",
        label: "Cấu hình lương",
        permission: "payroll.config",
      },
      {
        href: "/payroll/settings",
        label: "Cài đặt tự động",
        permission: "payroll.config",
      },
      {
        href: "/staff-transfer",
        label: "Chuyển chi nhánh nhân viên",
        permission: PERMISSIONS.MENU_STAFF_TRANSFER,
      },
    ],
  },
  {
    label: "Vận hành nâng cao",
    permission: PERMISSIONS.MENU_AUTOPILOT,
    children: [
      {
        href: "/control/autopilot",
        label: "Autopilot",
        permission: PERMISSIONS.MENU_AUTOPILOT,
      },
      {
        href: "/control/marketing/meta-ads",
        label: "Meta Ads Operating Center",
        permission: PERMISSIONS.MENU_AUTOPILOT,
      },
      {
        href: "/control/marketing/meta-products",
        label: "Sản phẩm từ Ads",
        permission: PERMISSIONS.MENU_AUTOPILOT,
      },
      {
        href: "/control/marketing/meta-war-room",
        label: "Meta War Room",
        permission: PERMISSIONS.MENU_AUTOPILOT,
      },
      {
        href: "/control/ai-content",
        label: "AI Content",
        permission: PERMISSIONS.MENU_AI_CONTENT,
      },
    ],
  },
  {
    label: "Bán hàng đa kênh",
    permission: PERMISSIONS.MENU_OMNI_INBOX,
    children: [
      {
        href: "/messages",
        label: "Tin nhắn",
        permission: PERMISSIONS.MENU_OMNI_MESSAGES,
      },
      {
        href: "/comments",
        label: "Bình luận",
        permission: PERMISSIONS.MENU_OMNI_COMMENTS,
      },
      {
        href: "/livestream",
        label: "Livestream",
        permission: PERMISSIONS.MENU_OMNI_LIVESTREAM,
      },
    ],
  },
  {
    label: "Hệ thống",
    permission: "menu.system_group",
    children: [
      {
        href: "/permissions",
        label: "Phân quyền",
        permission: PERMISSIONS.MENU_PERMISSIONS,
      },
      {
        href: "/settings",
        label: "Cấu hình",
        permission: PERMISSIONS.MENU_SETTINGS,
      },
      {
        href: "/dashboard/notifications",
        label: "Báo cáo & cảnh báo",
        permission: PERMISSIONS.MENU_SETTINGS,
        adminOnly: true,
      },
      {
        href: "/print-center",
        label: "Trung tâm in ấn",
        permission: PERMISSIONS.MENU_PRINT_CENTER,
      },
    ],
  },
  {
    label: "Khách hàng",
    permission: PERMISSIONS.MENU_CUSTOMERS,
    children: [
      {
        href: "/control/customers",
        label: "Danh sách khách hàng",
        permission: PERMISSIONS.MENU_CUSTOMERS,
      },
    ],
  },
];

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
  return (
    WEBSITE_MENU_ROUTES.find(
      ([href]) => pathname === href || pathname.startsWith(`${href}/`),
    )?.[1] || null
  );
}

function canAccessWebsiteMenu(
  permission: string,
  can: (permission?: string | null) => boolean,
  admin: boolean,
) {
  return (
    admin ||
    (can(PERMISSIONS.MENU_WEBSITE) &&
      can(PERMISSIONS.WEBSITE_VIEW) &&
      can(permission))
  );
}

function filterMenu(
  items: MenuItem[],
  can: (permission?: string | null) => boolean,
  admin: boolean,
  usAllowed = false,
): MenuItem[] {
  return items
    .map((item) => {
      if (item.permission === "menu.us_market")
        return admin || usAllowed ? item : null;
      if (item.adminOnly && !admin) return null;

      if (item.children?.length) {
        const children = filterMenu(item.children, can, admin, usAllowed);
        if (!children.length) return null;
        return { ...item, children };
      }

      const websitePermission = item.href
        ? getWebsiteMenuPermission(item.href)
        : null;
      if (websitePermission) {
        return canAccessWebsiteMenu(websitePermission, can, admin)
          ? item
          : null;
      }
      return can(item.permission) ? item : null;
    })
    .filter(Boolean) as MenuItem[];
}

export { MENU, filterMenu, getWebsiteMenuPermission, canAccessWebsiteMenu };
export type { MenuItem };
