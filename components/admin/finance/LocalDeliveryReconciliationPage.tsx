"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { apiJson } from "@/lib/api";
import {
  getCurrentUserFromStorage,
  getCurrentUserPermissions,
} from "@/lib/current-user";

type QuickRange = "latest" | "today" | "yesterday" | "7d" | "30d" | "custom";
type ActionScope = "selected" | "filtered" | "all";
type ShippingFeePayer = "SHOP" | "CUSTOMER";

function currency(n: number) {
  return new Intl.NumberFormat("vi-VN").format(Number(n || 0)) + "đ";
}

function toDateInput(d: Date) {
  // Lấy ngày theo giờ Việt Nam, không dùng UTC/toISOString (dễ lùi một ngày).
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const value = (type: string) =>
    parts.find((part) => part.type === type)?.value || "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

function getRange(type: QuickRange) {
  // Lấy ngày hiện tại ở Việt Nam, không phụ thuộc timezone của trình duyệt.
  const todayText = toDateInput(new Date());
  const [year, month, day] = todayText.split("-").map(Number);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  const shifted = (offset: number) => {
    const date = new Date(calendarDate);
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  };

  if (type === "yesterday") return { from: shifted(-1), to: shifted(-1) };
  if (type === "7d") return { from: shifted(-6), to: todayText };
  if (type === "30d") return { from: shifted(-29), to: todayText };
  return { from: todayText, to: todayText };
}

function formatDateTime(value?: string | Date | null) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
}

function statusClass(status: string) {
  const s = String(status || "").toUpperCase();
  if (["DELIVERED", "COMPLETED", "FULFILLED", "PAID"].includes(s)) {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }
  if (
    ["DELIVERING", "SHIPPING", "PACKING", "APPROVED", "CONFIRMED"].includes(s)
  ) {
    return "border-blue-200 bg-blue-50 text-blue-700";
  }
  if (["FAILED", "CANCELLED", "CANCELED"].includes(s)) {
    return "border-red-200 bg-red-50 text-red-700";
  }
  if (["DRAFT", "PENDING", "NEW", "PENDING_COD", "PARTIAL"].includes(s)) {
    return "border-amber-200 bg-amber-50 text-amber-700";
  }
  return "border-neutral-200 bg-neutral-50 text-neutral-600";
}

function reconciliationStatusClass(status: string) {
  const s = String(status || "").toUpperCase();
  if (s === "PAID") return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (s === "CONFIRMED") return "border-blue-200 bg-blue-50 text-blue-700";
  if (s === "CANCELLED") return "border-red-200 bg-red-50 text-red-700";
  if (s === "DRAFT") return "border-amber-200 bg-amber-50 text-amber-700";
  return "border-neutral-200 bg-neutral-50 text-neutral-500";
}

function orderStatusLabel(status: string) {
  const s = String(status || "").toUpperCase();
  const labels: Record<string, string> = {
    NEW: "Mới tạo",
    APPROVED: "Đã duyệt",
    PACKING: "Đang đóng hàng",
    SHIPPED: "Đang giao",
    COMPLETED: "Thành công",
    CANCELLED: "Đã huỷ",
    RETURNED: "Đã hoàn",
  };
  return labels[s] || status || "—";
}

function paymentStatusLabel(status: string) {
  const s = String(status || "").toUpperCase();
  const labels: Record<string, string> = {
    UNPAID: "Chưa thanh toán",
    PENDING_COD: "Chờ COD",
    PARTIAL: "Thanh toán một phần",
    PAID: "Đã thanh toán",
    REFUNDED: "Đã hoàn tiền",
    FAILED: "Lỗi thanh toán",
  };
  return labels[s] || status || "—";
}

function normalizeSourceText(value: unknown) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function branchAliasTokens(branch: any, row?: any) {
  const rawValues = [
    branch?.id,
    branch?.code,
    branch?.name,
    branch?.shortName,
    branch?.slug,
    row?.branchId,
    row?.branchCode,
    row?.branchName,
  ];

  const tokens = new Set<string>();

  rawValues.forEach((value) => {
    const normalized = normalizeSourceText(value);
    if (!normalized) return;

    tokens.add(normalized);

    normalized
      .split(/[^a-z0-9]+/g)
      .map((part) => part.trim())
      .filter(Boolean)
      .forEach((part) => tokens.add(part));

    const words = normalized
      .split(/[^a-z0-9]+/g)
      .map((part) => part.trim())
      .filter(Boolean);

    if (words.length > 1) {
      tokens.add(words.map((word) => word[0]).join(""));
    }
  });

  [
    ["quoc oai", "qo"],
    ["quoc-oai", "qo"],
    ["thai ha", "th"],
    ["thai-ha", "th"],
    ["chua lang", "cl"],
    ["chua-lang", "cl"],
    ["xa dan", "xd"],
    ["xa-dan", "xd"],
  ].forEach(([name, code]) => {
    const joinedText = rawValues
      .map((value) => normalizeSourceText(value))
      .filter(Boolean)
      .join(" ");
    if (joinedText.includes(name) || joinedText.includes(code)) {
      tokens.add(name.replace("-", " "));
      tokens.add(code);
    }
  });

  return Array.from(tokens).filter((token) => token.length >= 2);
}

function sourceMatchesOrderBranch(source: any, branch: any, row?: any) {
  if (!source) return false;

  const rowBranchId = String(row?.branchId || "").trim();
  const branchId = String(branch?.id || rowBranchId || "").trim();
  const sourceBranchId = String(source?.branchId || "").trim();

  // Nếu nguồn tiền đã gắn branchId thì bắt buộc phải đúng branchId của đơn.
  // Không cho admin/owner lấy nguồn tiền chi nhánh khác.
  if (sourceBranchId) {
    return Boolean(branchId) && sourceBranchId === branchId;
  }

  const sourceText = normalizeSourceText(
    [
      source?.name,
      source?.code,
      source?.description,
      source?.branchCode,
      source?.branchName,
    ]
      .filter(Boolean)
      .join(" "),
  );

  const sourceParts = new Set(
    sourceText
      .split(/[^a-z0-9]+/g)
      .map((part) => part.trim())
      .filter(Boolean),
  );

  const branchName = normalizeSourceText(branch?.name || row?.branchName || "");
  const branchCode = normalizeSourceText(branch?.code || row?.branchCode || "");
  const branchShortName = normalizeSourceText(
    branch?.shortName || row?.branchShortName || "",
  );
  const explicitTokens = [branchCode, branchShortName]
    .map((value) => value.trim())
    .filter(Boolean);

  // Match tên chi nhánh dạng đầy đủ: "tien mat thai ha" chứa "thai ha".
  if (branchName && sourceText.includes(branchName)) return true;

  // Match code chi nhánh bằng token rời, không dùng includes cho TH/CL/QO/XD
  // vì "th" có thể dính vào "other", "cl" có thể dính vào "local".
  if (explicitTokens.some((token) => sourceParts.has(token))) return true;

  const normalizedRowText = normalizeSourceText(
    [row?.branchName, row?.branchCode, row?.branchShortName]
      .filter(Boolean)
      .join(" "),
  );

  const branchAliases: Record<string, string[]> = {
    qo: ["qo", "quoc oai"],
    th: ["th", "thai ha"],
    cl: ["cl", "chua lang"],
    xd: ["xd", "xa dan"],
  };

  for (const [code, names] of Object.entries(branchAliases)) {
    const rowLooksLikeBranch = names.some((name) =>
      normalizedRowText.includes(name),
    );
    if (!rowLooksLikeBranch) continue;

    // Tên đầy đủ được phép includes, code 2 ký tự phải là token rời.
    if (names.some((name) => name.includes(" ") && sourceText.includes(name)))
      return true;
    if (sourceParts.has(code)) return true;
  }

  return false;
}

function paymentSourcesForOrderBranch(
  sources: any[],
  branches: any[],
  row?: any,
) {
  if (!row) return [];

  const branch =
    branches.find((item) => String(item?.id) === String(row?.branchId)) ||
    branches.find(
      (item) =>
        normalizeSourceText(item?.name) ===
        normalizeSourceText(row?.branchName),
    ) ||
    null;

  // Tuyệt đối không fallback sang tất cả nguồn tiền, kể cả admin/owner.
  // Popup thanh toán đối soát chỉ được dùng nguồn tiền thuộc chi nhánh tạo đơn.
  return sources.filter((source) =>
    sourceMatchesOrderBranch(source, branch, row),
  );
}

function isProblemRow(row: any) {
  const deliveryStatus = String(row.localStatus || "").toUpperCase();
  const orderStatus = String(row.orderStatus || "").toUpperCase();
  const reconciliationStatus = String(
    row.reconciliationStatus || "",
  ).toUpperCase();

  return (
    deliveryStatus === "FAILED" ||
    orderStatus === "CANCELLED" ||
    reconciliationStatus === "CANCELLED" ||
    (Number(row.reconciliationCodAmount || 0) !== 0 &&
      Number(row.needCollectAmount || 0) !== 0 &&
      Number(row.reconciliationCodAmount || 0) !==
        Number(row.needCollectAmount || 0))
  );
}

function DeliveryScroll({ children }: { children: React.ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(0);
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const measure = () => {
      setLimit(Math.max(0, el.scrollWidth - el.clientWidth));
      setOffset(el.scrollLeft);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    measure();
    return () => observer.disconnect();
  }, []);
  return (
    <div className="mt-4 min-w-0">
      {limit > 0 && (
        <label className="flex items-center gap-3 px-2 py-1 text-xs text-neutral-600">
          Kéo ngang
          <input
            type="range"
            min={0}
            max={limit}
            value={offset}
            className="h-6 min-w-0 flex-1 cursor-ew-resize accent-neutral-600"
            onChange={(e) => {
              if (viewport.current)
                viewport.current.scrollLeft = e.currentTarget.valueAsNumber;
              setOffset(e.currentTarget.valueAsNumber);
            }}
          />
        </label>
      )}
      <div
        ref={viewport}
        onScroll={(e) => setOffset(e.currentTarget.scrollLeft)}
        className="ld-scroll rounded-2xl border border-neutral-200"
      >
        {children}
      </div>
    </div>
  );
}

export default function LocalDeliveryReconciliationPage() {
  const currentUser = getCurrentUserFromStorage();
  const currentPermissions = getCurrentUserPermissions(currentUser);
  const canViewLocalDelivery =
    currentPermissions.includes("*") ||
    currentPermissions.includes("finance.local_delivery.view");
  const canConfirmLocalDelivery =
    currentPermissions.includes("*") ||
    currentPermissions.includes("finance.local_delivery.confirm");
  const currentBranchId =
    currentUser?.branchId ||
    currentUser?.workingBranchId ||
    currentUser?.branch?.id ||
    "";
  const isGlobalFinanceUser =
    currentPermissions.includes("*") ||
    currentPermissions.includes("finance.view");

  // Mặc định không giới hạn ngày: API trả tối đa 50 đơn mới nhất.
  const [quickRange, setQuickRange] = useState<QuickRange>("latest");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [branchId, setBranchId] = useState("ALL");
  const [carrier, setCarrier] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [reconciliationStatus, setReconciliationStatus] = useState("ALL");
  const [orderStatus, setOrderStatus] = useState("ALL");
  const [paymentStatus, setPaymentStatus] = useState("ALL");
  const [q, setQ] = useState("");
  const [paymentSourceId, setPaymentSourceId] = useState("");
  const [note, setNote] = useState("");
  const [branches, setBranches] = useState<any[]>([]);
  const [paymentSources, setPaymentSources] = useState<any[]>([]);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [syncingAhamove, setSyncingAhamove] = useState(false);
  const [syncingViettelPost, setSyncingViettelPost] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [bulkMessage, setBulkMessage] = useState("");
  const [actionScope, setActionScope] = useState<ActionScope>("selected");
  const [payingRow, setPayingRow] = useState<any>(null);
  const [verifiedPrepaid, setVerifiedPrepaid] = useState(false);
  const [paymentRows, setPaymentRows] = useState<
    Array<{ paymentSourceId: string; amount: string }>
  >([{ paymentSourceId: "", amount: "" }]);
  const [shippingFeePayer, setShippingFeePayer] =
    useState<ShippingFeePayer>("SHOP");
  const [shippingFeeAmount, setShippingFeeAmount] = useState("");
  const [voucherPage, setVoucherPage] = useState(1);
  const [voucherPageSize, setVoucherPageSize] = useState(50);
  const [voucherQuery, setVoucherQuery] = useState("");
  const [voucherList, setVoucherList] = useState<any>({
    items: [],
    total: 0,
    totalPages: 1,
  });
  const [voucherLoading, setVoucherLoading] = useState(false);
  const [voucherDetail, setVoucherDetail] = useState<any>(null);
  const [voucherDetailLoading, setVoucherDetailLoading] = useState(false);
  const [quickOrder, setQuickOrder] = useState<any>(null);
  const [quickOrderLoading, setQuickOrderLoading] = useState(false);

  const loadVoucherList = async () => {
    if (!canViewLocalDelivery) return;
    setVoucherLoading(true);
    try {
      const qp = new URLSearchParams({
        page: String(voucherPage),
        pageSize: String(voucherPageSize),
        q: voucherQuery,
        branchId:
          !isGlobalFinanceUser && currentBranchId ? currentBranchId : branchId,
      });
      const res = await apiJson<any>(
        `/finance/local-delivery-reconciliation/reconciliations/list?${qp}`,
      );
      setVoucherList(res);
    } catch (e) {
      console.error("Không tải được danh sách phiếu đối soát", e);
    } finally {
      setVoucherLoading(false);
    }
  };

  const openVoucher = async (id: string) => {
    setVoucherDetail({ id });
    setVoucherDetailLoading(true);
    try {
      const res = await apiJson<any>(
        `/finance/local-delivery-reconciliation/reconciliations/${encodeURIComponent(id)}/detail`,
      );
      setVoucherDetail(res);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Không tải được phiếu đối soát.");
      setVoucherDetail(null);
    } finally {
      setVoucherDetailLoading(false);
    }
  };

  const openQuickRow = async (row: any) => {
    if (row.reconciliationId) {
      await openVoucher(String(row.reconciliationId));
      return;
    }
    setQuickOrder({ ...row, payments: row.paymentSourcesBreakdown || [] });
    setQuickOrderLoading(true);
    try {
      const detail = await apiJson<any>(
        `/orders/${encodeURIComponent(row.orderId)}`,
      );
      setQuickOrder({
        ...row,
        ...detail,
        payments: Array.isArray(detail?.payments)
          ? detail.payments
          : row.paymentSourcesBreakdown || [],
      });
    } catch (err) {
      // Giữ dữ liệu hàng có sẵn; không làm mất popup nếu endpoint chi tiết lỗi.
      console.error("Không tải được chi tiết đơn", err);
    } finally {
      setQuickOrderLoading(false);
    }
  };

  const applyQuickRange = (range: QuickRange) => {
    setQuickRange(range);
    if (range === "latest") {
      setDateFrom("");
      setDateTo("");
      return;
    }
    if (range === "custom") return;
    const next = getRange(range);
    setDateFrom(next.from);
    setDateTo(next.to);
  };

  const loadMeta = async () => {
    const [branchRows, sourceRows] = await Promise.all([
      apiJson<any[]>("/branches").catch(() => []),
      apiJson<any[]>("/payment-sources").catch(() => []),
    ]);

    const nextBranches = Array.isArray(branchRows) ? branchRows : [];
    setBranches(
      isGlobalFinanceUser || !currentBranchId
        ? nextBranches
        : nextBranches.filter(
            (b: any) => String(b.id) === String(currentBranchId),
          ),
    );
    setPaymentSources(Array.isArray(sourceRows) ? sourceRows : []);

    if (!isGlobalFinanceUser && currentBranchId) setBranchId(currentBranchId);

    const codLike = Array.isArray(sourceRows)
      ? sourceRows.find((s: any) =>
          String(s?.type || s?.code || "")
            .toUpperCase()
            .includes("COD"),
        )
      : null;
    const cashLike = Array.isArray(sourceRows)
      ? sourceRows.find(
          (s: any) =>
            String(s?.code || s?.name || "")
              .toUpperCase()
              .includes("TIEN") ||
            String(s?.code || "")
              .toUpperCase()
              .includes("CASH"),
        )
      : null;

    setPaymentSourceId(
      String(codLike?.id || cashLike?.id || sourceRows?.[0]?.id || ""),
    );
  };

  const loadData = async () => {
    if (!canViewLocalDelivery) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        dateFrom,
        dateTo,
        branchId:
          !isGlobalFinanceUser && currentBranchId ? currentBranchId : branchId,
        carrier,
        status,
        reconciliationStatus,
        orderStatus,
        paymentStatus,
        q,
      });

      const result = await apiJson<any>(
        `/finance/local-delivery-reconciliation?${params.toString()}`,
      );
      setData(result);
      void loadVoucherList();
      setSelectedIds([]);
      setDeletedIds([]);
      setBulkMessage("");
    } finally {
      setLoading(false);
    }
  };

  const syncAhamoveNow = async () => {
    if (!canViewLocalDelivery || syncingAhamove) return;

    setSyncingAhamove(true);
    try {
      const result = await apiJson<any>(
        "/shipments/ahamove/tracking/cron/run-now",
        {
          method: "POST",
        },
      );

      const checked = Number(result?.checked || 0);
      const delivered = Number(result?.delivered || 0);
      const statusChanged = Number(result?.statusChanged || 0);
      const failed = Number(result?.failed || 0);
      setBulkMessage(
        `Đã đồng bộ AhaMove: kiểm tra ${checked} vận đơn, ${statusChanged} đổi trạng thái, ${delivered} đã giao${failed ? `, ${failed} lỗi` : ""}.`,
      );
      await loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Đồng bộ AhaMove thất bại.");
    } finally {
      setSyncingAhamove(false);
    }
  };

  const syncViettelPostNow = async () => {
    if (!canViewLocalDelivery || syncingViettelPost) return;

    setSyncingViettelPost(true);
    try {
      const result = await apiJson<any>(
        "/shipments/viettelpost/tracking/cron/run-now",
        {
          method: "POST",
        },
      );

      const checked = Number(result?.checked || 0);
      const delivered = Number(result?.delivered || 0);
      const statusChanged = Number(result?.statusChanged || 0);
      const failed = Number(result?.failed || 0);
      setBulkMessage(
        `Đã đồng bộ ViettelPost: kiểm tra ${checked} vận đơn, ${statusChanged} đổi trạng thái, ${delivered} đã giao${failed ? `, ${failed} lỗi` : ""}.`,
      );
      await loadData();
    } catch (err) {
      alert(
        err instanceof Error ? err.message : "Đồng bộ ViettelPost thất bại.",
      );
    } finally {
      setSyncingViettelPost(false);
    }
  };

  useEffect(() => {
    void loadMeta();
  }, [currentBranchId, isGlobalFinanceUser]);

  useEffect(() => {
    const timer = setTimeout(() => void loadData(), 250);
    return () => clearTimeout(timer);
  }, [
    dateFrom,
    dateTo,
    branchId,
    carrier,
    status,
    reconciliationStatus,
    orderStatus,
    paymentStatus,
    q,
    canViewLocalDelivery,
    currentBranchId,
    isGlobalFinanceUser,
  ]);

  useEffect(() => {
    void loadVoucherList();
  }, [
    voucherPage,
    voucherPageSize,
    voucherQuery,
    branchId,
    canViewLocalDelivery,
    currentBranchId,
    isGlobalFinanceUser,
  ]);

  const rawRows = Array.isArray(data?.rows) ? data.rows : [];
  const visibleRows = rawRows.filter(
    (row: any) => !deletedIds.includes(getLocalRowKey(row)),
  );

  const rows = visibleRows;
  const selectedRows = rows.filter((row: any) =>
    selectedIds.includes(getLocalRowKey(row)),
  );
  const allRowsSelected =
    rows.length > 0 &&
    rows.every((row: any) => selectedIds.includes(getLocalRowKey(row)));

  const scopeRows = useMemo(() => {
    if (actionScope === "selected") return selectedRows;
    if (actionScope === "filtered") return rows;
    return visibleRows;
  }, [actionScope, rows, selectedRows, visibleRows]);

  const summary = data?.summary || {};
  const clientProblemCount = visibleRows.filter(isProblemRow).length;
  const payingPaymentSources = useMemo(
    () => paymentSourcesForOrderBranch(paymentSources, branches, payingRow),
    [paymentSources, branches, payingRow],
  );

  function openOrder(row: any) {
    if (!row?.orderId) return;

    const detail = {
      orderId: row.orderId,
      orderCode: row.orderCode,
      title: row.orderCode,
      href: `/orders/${row.orderId}`,
      type: "order",
    };

    window.dispatchEvent(new CustomEvent("admin:open-order", { detail }));
    window.dispatchEvent(new CustomEvent("open-order-detail", { detail }));
    window.dispatchEvent(new CustomEvent("admin-open-tab", { detail }));

    window.open(`/orders/${row.orderId}`, "_blank", "noopener,noreferrer");
  }

  const toggleRow = (row: any) => {
    const key = getLocalRowKey(row);
    setSelectedIds((prev) =>
      prev.includes(key) ? prev.filter((id) => id !== key) : [...prev, key],
    );
  };

  const toggleAllRows = () => {
    const rowKeys = rows.map((row: any) => getLocalRowKey(row));
    setSelectedIds((prev) => {
      if (rowKeys.length > 0 && rowKeys.every((key) => prev.includes(key))) {
        return prev.filter((key) => !rowKeys.includes(key));
      }
      return Array.from(new Set([...prev, ...rowKeys]));
    });
  };

  const hideRows = (rowKeys: string[]) => {
    if (!rowKeys.length) return;
    if (!confirm(`Xóa ${rowKeys.length} dòng khỏi danh sách đang xem?`)) return;
    setDeletedIds((prev) => Array.from(new Set([...prev, ...rowKeys])));
    setSelectedIds((prev) => prev.filter((key) => !rowKeys.includes(key)));
    setBulkMessage(`Đã xóa ${rowKeys.length} dòng khỏi màn đối soát.`);
  };

  const createReconciliation = async (targetRows: any[]) => {
    if (!canConfirmLocalDelivery) {
      alert("Bạn không có quyền tạo đối soát nội thành.");
      return;
    }

    const rowsToCreate = targetRows.filter((row) => !row.reconciliationId);
    if (!rowsToCreate.length) {
      alert("Các đơn đã chọn đều đã có phiếu đối soát.");
      return;
    }

    setActionId("__create_reconciliation__");
    try {
      const result = await apiJson<any>(
        "/finance/local-delivery-reconciliation",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orderIds: rowsToCreate.map((row) => row.orderId).filter(Boolean),
            shipmentIds: rowsToCreate
              .map((row) => row.shipmentId)
              .filter(Boolean),
            note: note || undefined,
            createdById: currentUser?.id,
            createdByName: currentUser?.name || currentUser?.fullName,
          }),
        },
      );

      setBulkMessage(
        `Đã tạo ${result?.createdCount || rowsToCreate.length} phiếu đối soát nội thành.`,
      );
      await loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Tạo đối soát thất bại.");
    } finally {
      setActionId(null);
    }
  };

  const updateReconciliation = async (row: any) => {
    if (!row.reconciliationId) {
      await createReconciliation([row]);
      return;
    }

    const codText = prompt(
      "COD cần thu trên phiếu đối soát",
      String(
        row.reconciliationCodAmount ||
          row.needCollectAmount ||
          row.codAmount ||
          0,
      ),
    );
    if (codText === null) return;

    const feeText = prompt(
      "Phí ship nội thành",
      String(row.reconciliationShippingFee || row.shippingFee || 0),
    );
    if (feeText === null) return;

    const nextNote = prompt(
      "Ghi chú đối soát",
      row.reconciliationNote || note || "",
    );
    if (nextNote === null) return;

    setActionId(row.reconciliationId);
    try {
      await apiJson(
        `/finance/local-delivery-reconciliation/reconciliations/${row.reconciliationId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            codAmount: Number(codText || 0),
            shippingFee: Number(feeText || 0),
            note: nextNote || undefined,
          }),
        },
      );
      await loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Sửa đối soát thất bại.");
    } finally {
      setActionId(null);
    }
  };

  const confirmReconciliation = async (row: any) => {
    if (!row.reconciliationId) {
      alert("Cần tạo phiếu đối soát trước.");
      return;
    }

    setActionId(row.reconciliationId);
    try {
      await apiJson(
        `/finance/local-delivery-reconciliation/reconciliations/${row.reconciliationId}/confirm`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            confirmedById: currentUser?.id,
            confirmedByName: currentUser?.name || currentUser?.fullName,
            note: note || undefined,
          }),
        },
      );
      await loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Xác nhận đối soát thất bại.");
    } finally {
      setActionId(null);
    }
  };

  const cancelReconciliation = async (row: any) => {
    if (!row.reconciliationId) {
      alert("Đơn này chưa có phiếu đối soát.");
      return;
    }

    if (!confirm(`Huỷ phiếu đối soát ${row.reconciliationCode || ""}?`)) return;

    setActionId(row.reconciliationId);
    try {
      await apiJson(
        `/finance/local-delivery-reconciliation/reconciliations/${row.reconciliationId}/cancel`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cancelledById: currentUser?.id,
            cancelledByName: currentUser?.name || currentUser?.fullName,
            note: note || undefined,
          }),
        },
      );
      await loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Huỷ đối soát thất bại.");
    } finally {
      setActionId(null);
    }
  };

  const openPaymentModal = (row: any) => {
    if (!row.reconciliationId) {
      alert("Cần tạo phiếu đối soát trước khi thanh toán.");
      return;
    }

    const amount = Number(
      row.reconciliationCodAmount ?? row.needCollectAmount ?? 0,
    );
    const fee = Number(row.reconciliationShippingFee || row.shippingFee || 0);
    const branchSources = paymentSourcesForOrderBranch(
      paymentSources,
      branches,
      row,
    );
    const defaultSourceId = branchSources.some(
      (source) => String(source.id) === String(paymentSourceId),
    )
      ? paymentSourceId
      : String(branchSources[0]?.id || "");

    if (!branchSources.length) {
      alert(
        "Chi nhánh tạo đơn chưa có nguồn tiền phù hợp. Cần cấu hình nguồn tiền theo chi nhánh trước khi thanh toán đối soát.",
      );
      return;
    }

    setPayingRow(row);
    setVerifiedPrepaid(false);
    setPaymentRows([
      { paymentSourceId: defaultSourceId, amount: String(Math.max(0, amount)) },
    ]);
    setShippingFeePayer("SHOP");
    setShippingFeeAmount(fee ? String(fee) : "");
  };

  const submitReconciliationPayment = async () => {
    if (!payingRow?.reconciliationId) return;

    const cleanRows = paymentRows
      .map((row) => ({
        paymentSourceId: row.paymentSourceId,
        amount: Number(row.amount || 0),
      }))
      .filter((row) => row.paymentSourceId && row.amount >= 0);

    if (!cleanRows.length) {
      alert(
        "Chọn nguồn tiền thanh toán. Có thể nhập 0 nếu khách đã chuyển khoản trước.",
      );
      return;
    }

    const total = cleanRows.reduce((sum, row) => sum + row.amount, 0);
    const target = Number(
      payingRow.reconciliationCodAmount ?? payingRow.needCollectAmount ?? 0,
    );
    const shippingFeeValue = Number(
      String(shippingFeeAmount || "0").replace(/[^\d]/g, "") || 0,
    );

    if (
      target === 0 &&
      Number(payingRow.finalAmount || 0) > 0 &&
      !verifiedPrepaid
    ) {
      alert(
        "Hãy kiểm tra giao dịch chuyển khoản thực nhận và tích xác nhận trước khi hoàn tất đối soát COD 0đ.",
      );
      return;
    }
    if (target > 0 && total > target) {
      alert("Tổng tiền hàng thu của khách không được lớn hơn COD cần thu.");
      return;
    }

    if (
      shippingFeePayer === "SHOP" &&
      shippingFeeValue > 0 &&
      !cleanRows[0]?.paymentSourceId
    ) {
      alert("Chọn nguồn tiền để ghi phiếu chi phí ship.");
      return;
    }

    setActionId(payingRow.reconciliationId);
    try {
      await apiJson(
        `/finance/local-delivery-reconciliation/reconciliations/${payingRow.reconciliationId}/pay`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            payments: cleanRows,
            verifiedPrepaid,
            shippingFeeSettlement: {
              payer: shippingFeePayer,
              amount: shippingFeeValue,
              paymentSourceId: cleanRows[0]?.paymentSourceId || undefined,
            },
            note: note || undefined,
            paidById: currentUser?.id,
            paidByName: currentUser?.name || currentUser?.fullName,
          }),
        },
      );
      setPayingRow(null);
      await loadData();
    } catch (err) {
      alert(
        err instanceof Error ? err.message : "Thanh toán đối soát thất bại.",
      );
    } finally {
      setActionId(null);
    }
  };

  const bulkCreate = async () => {
    await createReconciliation(scopeRows);
  };

  const bulkConfirm = async () => {
    const candidates = scopeRows.filter((row) => row.reconciliationId);
    if (!candidates.length) {
      alert("Phạm vi đang chọn không có phiếu đối soát để xác nhận.");
      return;
    }

    if (!confirm(`Xác nhận ${candidates.length} phiếu đối soát nội thành?`))
      return;

    setActionId("__bulk_reconciliation__");
    try {
      for (const row of candidates) {
        await apiJson(
          `/finance/local-delivery-reconciliation/reconciliations/${row.reconciliationId}/confirm`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              confirmedById: currentUser?.id,
              confirmedByName: currentUser?.name || currentUser?.fullName,
              note: note || undefined,
            }),
          },
        );
      }
      setBulkMessage(`Đã xác nhận ${candidates.length} phiếu đối soát.`);
      await loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Xác nhận đối soát thất bại.");
    } finally {
      setActionId(null);
    }
  };

  if (!canViewLocalDelivery) {
    return (
      <div className="rounded-[28px] border border-red-200 bg-red-50 p-5 text-sm font-semibold text-red-700">
        Bạn chưa có quyền xem đối soát nội thành.
      </div>
    );
  }

  return (
    <div className="ld-list space-y-3">
      <style>{`
.ld-list{min-width:0;max-width:100%;contain:inline-size}
.ld-scroll{overflow-x:auto;scrollbar-color:#90949b #f1f2f4}
.ld-scroll::-webkit-scrollbar{height:13px}
.ld-scroll::-webkit-scrollbar-thumb{background:#90949b;border:3px solid white;border-radius:9px}
.ld-table{width:100%;min-width:1060px;table-layout:fixed;font-size:12px;line-height:1.45;font-variant-numeric:tabular-nums}
.ld-table :is(th,td){padding:10px 6px;overflow-wrap:anywhere}
.ld-table th{font-weight:600;background:#f6f7f8;color:#51545b}
.ld-table button,.ld-table span{max-width:100%;white-space:normal}
.ld-table span.inline-flex{padding:2px 6px;border-radius:8px}
.ld-table summary{list-style-position:inside;cursor:pointer;color:#525962;margin-top:5px;display:list-item}
.ld-table details:not([open]) .ld-preview{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.ld-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}
.ld-actions button,.ld-tools button{border:1px solid #dcdde1;border-radius:8px;background:linear-gradient(white,#f6f6f8);color:#26282d;font-size:12px;line-height:16px;font-weight:500;padding:5px 2px;box-shadow:0 1px 2px #0000000a}
.ld-tools button{padding:7px 11px}
.ld-actions button:first-child:last-child,.ld-actions button:nth-child(7){grid-column:1/-1}
.ld-list :is(.ld-actions,.ld-tools) button:enabled:hover{background:#eceef2;cursor:pointer}
.ld-list :is(.ld-actions,.ld-tools) button:disabled{opacity:.43;box-shadow:none}
.ld-table tbody tr:hover{background-color:#f7f9fb}

.ld-panel{container-type:inline-size;background:#f6f6f8;border:1px solid #dedee3;border-radius:14px;padding:10px;box-shadow:0 1px 3px #00000006}
.ld-bar{display:grid;align-items:center;gap:7px;grid-template-columns:minmax(0,1fr) 142px 136px 136px 11% 12% auto auto auto}
.ld-bar+.ld-bar{margin-top:8px;grid-template-columns:auto repeat(3,1fr) 1.1fr 1.4fr}
.ld-panel :is(input,select,button){appearance:auto;box-sizing:border-box;min-width:0;width:100%;height:34px;background:white;border:1px solid #dedee3;border-radius:9px;padding:0 9px;font:inherit;font-size:13px;color:#27272a;white-space:nowrap;text-overflow:ellipsis;box-shadow:0 1px 2px #00000006}
.ld-panel :is(button,select){cursor:pointer}
.ld-panel button:hover{background:#eeeef1}
.ld-panel button:disabled{opacity:.55}
.ld-panel .ld-apply{background:#303035;color:white;padding:0 16px}
.ld-panel .ld-apply:hover{background:#18181b}
.ld-segs{display:flex;padding:3px;background:#e7e7eb;border-radius:10px}
.ld-segs button{width:auto;background:transparent;border:0;height:28px;box-shadow:none;font-size:12px;padding:0 8px;color:#52525b}
.ld-segs button[aria-pressed=true]{background:white;box-shadow:0 1px 4px #0002;font-weight:600;color:#18181b}
.ld-panel .ld-ds{display:none}
@container (max-width:1470px){
.ld-segs{display:none}
.ld-panel .ld-ds{display:block}
.ld-bar+.ld-bar{grid-template-columns:repeat(5,1fr) 1.25fr}
.ld-panel :is(input,button,select){font-size:12px;padding:0 5px}
.ld-bar{grid-template-columns:1fr 128px 124px 124px 12% 12% auto auto auto}
}
@container (max-width:1120px){
.ld-bar,.ld-bar+.ld-bar{grid-template-columns:repeat(6,minmax(0,1fr))}
.ld-bar:first-child input:first-child{grid-column:span 3}
.ld-bar:first-child button:last-child{grid-column:span 2}
}
@container (max-width:900px){
.ld-bar,.ld-bar+.ld-bar{grid-template-columns:repeat(3,minmax(0,1fr))}
.ld-bar:first-child button:last-child{grid-column:auto}
}
@container (max-width:530px){
.ld-bar,.ld-bar+.ld-bar{grid-template-columns:repeat(2,minmax(0,1fr))}
.ld-bar:first-child input:first-child,.ld-bar:first-child select:first-of-type,.ld-apply{grid-column:1/-1}
}
`}</style>
      <h1 className="text-lg font-semibold tracking-tight">
        Đối soát vận chuyển nội thành
      </h1>
      <section className="ld-panel" aria-label="Bộ lọc đối soát">
        <div className="ld-bar">
          {" "}
          <input
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing)
                void loadData();
            }}
            aria-label="Tìm đơn, vận đơn, khách hoặc SĐT"
            title="Tìm đơn, vận đơn, khách hoặc SĐT"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm đơn, vận đơn, khách, SĐT…"
          />
          <select
            aria-label="Khoảng thời gian"
            value={quickRange}
            onChange={(e) => applyQuickRange(e.target.value as QuickRange)}
          >
            {" "}
            {[
              ["latest", "50 đơn mới nhất"],
              ["today", "Hôm nay"],
              ["yesterday", "Hôm qua"],
              ["7d", "7 ngày"],
              ["30d", "30 ngày"],
              ["custom", "Tuỳ chọn"],
            ].map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>{" "}
          <input
            aria-label="Từ ngày"
            title="Từ ngày"
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setQuickRange("custom");
              setDateFrom(e.target.value);
            }}
          />
          <input
            aria-label="Đến ngày"
            title="Đến ngày"
            type="date"
            value={dateTo}
            onChange={(e) => {
              setQuickRange("custom");
              setDateTo(e.target.value);
            }}
          />
          <select
            aria-label="Chi nhánh"
            title="Chi nhánh"
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
          >
            {isGlobalFinanceUser ? (
              <option value="ALL">Tất cả chi nhánh</option>
            ) : null}
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name || b.id}
              </option>
            ))}
          </select>
          <select
            aria-label="Hãng nội thành"
            title="Hãng nội thành"
            value={carrier}
            onChange={(e) => setCarrier(e.target.value)}
          >
            <option value="ALL">Tất cả nội thành</option>
            <option value="AHAMOVE">Ahamove</option>
            <option value="VIETTELPOST">ViettelPost</option>
            <option value="SHIPPER">Shipper nội bộ</option>
            <option value="GRAB">Grab</option>
          </select>
          <button className="ld-apply" onClick={() => void loadData()}>
            {loading ? "Đang lọc..." : "Lọc"}
          </button>
          <button
            type="button"
            onClick={() => void syncAhamoveNow()}
            disabled={syncingAhamove}

            title="Gọi AhaMove live để cập nhật nhanh các vận đơn nội thành đang giao"
          >
            {syncingAhamove ? "Đang sync Aha..." : "Đồng bộ AhaMove"}
          </button>
          <button
            type="button"
            onClick={() => void syncViettelPostNow()}
            disabled={syncingViettelPost}

            title="Gọi ViettelPost live để cập nhật nhanh các vận đơn nội thành đang giao"
          >
            {syncingViettelPost ? "Đang sync Viettel..." : "Đồng bộ Viettel"}
          </button>
        </div>
        <div className="ld-bar">
          <div className="ld-segs" role="group" aria-label="Đối soát">
            {" "}
            <Filter
              active={reconciliationStatus === "ALL"}
              onClick={() => setReconciliationStatus("ALL")}
            >
              Tất cả
            </Filter>
            <Filter
              active={reconciliationStatus === "NONE"}
              onClick={() => setReconciliationStatus("NONE")}
            >
              Chưa tạo ĐS
            </Filter>
            <Filter
              active={reconciliationStatus === "DRAFT"}
              onClick={() => setReconciliationStatus("DRAFT")}
            >
              Nháp
            </Filter>
            <Filter
              active={reconciliationStatus === "CONFIRMED"}
              onClick={() => setReconciliationStatus("CONFIRMED")}
            >
              Đã xác nhận
            </Filter>
            <Filter
              active={reconciliationStatus === "PAID"}
              onClick={() => setReconciliationStatus("PAID")}
            >
              Đã thanh toán
            </Filter>
            <Filter
              active={reconciliationStatus === "CANCELLED"}
              onClick={() => setReconciliationStatus("CANCELLED")}
            >
              Đã huỷ
            </Filter>{" "}
            <Filter
              active={status === "DELIVERED"}
              onClick={() =>
                setStatus(status === "DELIVERED" ? "ALL" : "DELIVERED")
              }
            >
              Đã giao
            </Filter>
            <Filter
              active={reconciliationStatus === "PROBLEM"}
              onClick={() => setReconciliationStatus("PROBLEM")}
            >
              Có vấn đề
            </Filter>
          </div>{" "}
          <select
            className="ld-ds"
            aria-label="Đối soát"
            title="Đối soát"
            value={reconciliationStatus}
            onChange={(e) => setReconciliationStatus(e.target.value)}
          >
            <option value="ALL">Tất cả đối soát</option>
            <option value="NONE">Chưa tạo đối soát</option>
            <option value="DRAFT">Nháp đối soát</option>
            <option value="CONFIRMED">Đã xác nhận</option>
            <option value="PAID">Đã thanh toán</option>
            <option value="CANCELLED">Đã huỷ đối soát</option>
            <option value="PROBLEM">Có vấn đề</option>
          </select>
          <select
            aria-label="Trạng thái giao"
            title="Trạng thái giao"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="ALL">Tất cả trạng thái giao</option>
            <option value="PENDING">Chờ giao / chờ xử lý</option>
            <option value="DELIVERING">Đang giao</option>
            <option value="DELIVERED">Đã giao thành công</option>
            <option value="FAILED">Giao thất bại / đã huỷ</option>
          </select>
          <select
            aria-label="Trạng thái đơn"
            title="Trạng thái đơn"
            value={orderStatus}
            onChange={(e) => setOrderStatus(e.target.value)}
          >
            <option value="ALL">Tất cả trạng thái đơn</option>
            <option value="NEW">Mới tạo</option>
            <option value="APPROVED">Đã duyệt</option>
            <option value="PACKING">Đang đóng hàng</option>
            <option value="SHIPPED">Đang giao</option>
            <option value="COMPLETED">Đơn thành công</option>
            <option value="CANCELLED">Đơn đã huỷ</option>
          </select>
          <select
            aria-label="Thanh toán"
            title="Thanh toán"
            value={paymentStatus}
            onChange={(e) => setPaymentStatus(e.target.value)}
          >
            <option value="ALL">Tất cả thanh toán</option>
            <option value="UNPAID">Chưa thanh toán</option>
            <option value="PENDING_COD">Chờ COD</option>
            <option value="PARTIAL">Thanh toán một phần</option>
            <option value="PAID">Đã thanh toán</option>
          </select>
          <select
            aria-label="Nguồn tiền"
            title="Nguồn tiền"
            value={paymentSourceId}
            onChange={(e) => setPaymentSourceId(e.target.value)}
          >
            <option value="">Chọn nguồn nhận COD</option>
            {paymentSources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <input
            aria-label="Ghi chú đối soát"
            title="Ghi chú đối soát"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ghi chú đối soát nội thành..."
          />
        </div>
      </section>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
        <Stat title="Tổng đơn" value={summary.totalRows || 0} />
        <Stat title="Chưa tạo ĐS" value={summary.reconciliationNone || 0} />
        <Stat title="Nháp ĐS" value={summary.reconciliationDraft || 0} />
        <Stat
          title="Đã xác nhận"
          value={summary.reconciliationConfirmed || 0}
        />
        <Stat
          title="Đã thanh toán"
          value={summary.reconciliationPaid || 0}
          ok
        />
        <Stat
          title="Có vấn đề"
          value={summary.problemRows ?? clientProblemCount}
          danger
        />
        <Stat
          title="COD cần thu"
          value={currency(summary.totalNeedCollect || 0)}
        />
        <Stat title="Phí ship" value={currency(summary.totalFee || 0)} />
      </div>

      <section className="rounded-xl border border-neutral-200 bg-white p-3">
        <div className="ld-tools flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-neutral-950">
              Danh sách đối soát nội thành
            </h2>
            <p className="mt-1 text-sm text-neutral-500">
              {quickRange === "latest" && !dateFrom && !dateTo
                ? "Mặc định hiển thị 50 đơn mới nhất, không giới hạn ngày. Chọn bộ lọc thời gian để xem đơn các ngày khác."
                : "Đang lọc theo điều kiện đã chọn. Click mã đơn để mở chi tiết."}
            </p>
          </div>
          <button
            onClick={() => void loadData()}
            className="rounded-xl border border-neutral-200 px-4 py-2 text-sm"
          >
            Làm mới
          </button>
        </div>

        <div className="ld-tools mt-2 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-neutral-50 p-2">
          <div className="text-sm text-neutral-600">
            Đã chọn <b>{selectedRows.length}</b> đơn · Đang hiển thị{" "}
            <b>{rows.length}</b> đơn · Tổng còn <b>{visibleRows.length}</b> dòng
            {bulkMessage ? (
              <span className="ml-3 font-medium text-emerald-700">
                {bulkMessage}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={actionScope}
              onChange={(e) => setActionScope(e.target.value as ActionScope)}
              className="h-10 rounded-xl border border-neutral-200 bg-white px-3 text-sm font-medium"
            >
              <option value="selected">Chỉ dòng đã tích</option>
              <option value="filtered">Tất cả dòng đang lọc</option>
              <option value="all">Toàn bộ phiên còn lại</option>
            </select>
            <button
              onClick={bulkCreate}
              disabled={
                !scopeRows.length || actionId === "__create_reconciliation__"
              }
              className="rounded-xl bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              Tạo đối soát
            </button>
            <button
              onClick={bulkConfirm}
              disabled={
                !scopeRows.length || actionId === "__bulk_reconciliation__"
              }
              className="rounded-xl border border-neutral-200 bg-white px-4 py-2 text-sm font-medium disabled:opacity-50"
            >
              Xác nhận ĐS
            </button>
            <button
              onClick={() => hideRows(selectedIds)}
              disabled={!selectedIds.length}
              className="rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-600 disabled:opacity-50"
            >
              Xóa dòng chọn
            </button>
          </div>
        </div>

        <DeliveryScroll>
          <table className="ld-table text-left">
            <colgroup>
              <col style={{ width: "30px" }} />
              <col style={{ width: "12%" }} />
              <col style={{ width: "13%" }} />
              <col style={{ width: "10%" }} />
              <col style={{ width: "14%" }} />
              <col style={{ width: "11%" }} />
              <col style={{ width: "10%" }} />
              <col style={{ width: "auto" }} />
              <col style={{ width: "174px" }} />
            </colgroup>
            <thead>
              <tr>
                <th>
                  {" "}
                  <input
                    type="checkbox"
                    checked={allRowsSelected}
                    onChange={toggleAllRows}
                  />
                </th>
                <th>Đơn / vận đơn</th>
                <th>Khách / địa chỉ</th>
                <th>Trạng thái</th>
                <th>Đối soát</th>
                <th>Tiền đơn</th>
                <th>Vận chuyển</th>
                <th>Nguồn tiền</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row: any) => {
                const rowKey = getLocalRowKey(row);
                const problem = isProblemRow(row);
                return (
                  <tr
                    key={rowKey}
                    className={`border-t align-top ${problem ? "bg-red-50/40" : "bg-white"}`}
                  >
                    <td className="px-2.5 py-2">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(rowKey)}
                        onChange={() => toggleRow(row)}
                      />
                    </td>
                    <td>
                      {" "}
                      <button
                        type="button"
                        onClick={() => openOrder(row)}
                        className="font-semibold text-blue-700 underline-offset-4 hover:underline"
                      >
                        {row.orderCode}
                      </button>
                      <div className="mt-1 text-xs text-neutral-400">
                        ID: {String(row.orderId || "").slice(0, 8)}
                      </div>
                      <div className="font-semibold">{row.carrierName}</div>
                      <div className="mt-1 font-medium text-purple-700">
                        {row.trackingCode}
                      </div>
                      <div className="mt-1 text-xs text-neutral-400">
                        {row.carrier || "—"}
                      </div>
                      <details>
                        <summary>Thời gian</summary>{" "}
                        <div className="font-medium text-neutral-900">
                          Tạo đơn:{" "}
                          {formatDateTime(row.orderCreatedAt || row.createdAt)}
                        </div>
                        <div className="mt-1 text-xs text-neutral-500">
                          Tạo vận đơn:{" "}
                          {formatDateTime(
                            row.shipmentCreatedAt || row.createdAt,
                          )}
                        </div>
                        <div className="mt-1 text-xs text-neutral-400">
                          Cập nhật: {formatDateTime(row.updatedAt)}
                        </div>
                      </details>
                    </td>
                    <td>
                      {" "}
                      <div className="font-medium">{row.customerName}</div>
                      <div className="text-xs text-neutral-500">
                        {row.customerPhone}
                      </div>
                      <div className="mt-1 text-xs text-neutral-400">
                        {row.branchName || row.branchId || "—"}
                      </div>
                      <details>
                        <summary>
                          <span className="text-neutral-500">Địa chỉ</span>
                          <span className="ld-preview">
                            {row.address || "—"}
                          </span>
                          {row.note && (
                            <span className="ld-preview text-neutral-500">
                              {row.note}
                            </span>
                          )}
                        </summary>
                      </details>{" "}
                      {problem ? (
                        <div className="mt-2 text-xs font-semibold text-red-600">
                          Cần kiểm tra
                        </div>
                      ) : null}
                    </td>
                    <td>
                      {" "}
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusClass(row.orderStatus)}`}
                      >
                        {orderStatusLabel(row.orderStatus)}
                      </span>
                      <div className="mt-2">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusClass(row.paymentStatus)}`}
                        >
                          {paymentStatusLabel(row.paymentStatus)}
                        </span>
                      </div>
                      <div className="mt-2">
                        {" "}
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusClass(row.localStatus)}`}
                        >
                          {row.localStatusLabel}
                        </span>
                        <div className="mt-1 text-xs text-neutral-400">
                          {row.shippingStatus ||
                            row.partnerStatus ||
                            row.ahamoveStatus ||
                            "—"}
                        </div>
                      </div>
                    </td>
                    <td>
                      {" "}
                      {row.reconciliationId ? (
                        <div>
                          <button
                            type="button"
                            onClick={() =>
                              void openVoucher(row.reconciliationId)
                            }
                            className="font-semibold text-blue-700 hover:underline"
                          >
                            {row.reconciliationCode}
                          </button>
                          <span
                            className={`mt-1 inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${reconciliationStatusClass(row.reconciliationStatus)}`}
                          >
                            {row.reconciliationStatusLabel}
                          </span>
                          <div className="mt-1 text-xs text-neutral-500">
                            Ngày tạo phiếu:{" "}
                            {formatDateTime(row.reconciliationCreatedAt)}
                          </div>
                          {row.reconciliationConfirmedAt ? (
                            <div className="text-xs text-neutral-500">
                              Ngày đối soát:{" "}
                              {formatDateTime(row.reconciliationConfirmedAt)}
                            </div>
                          ) : null}
                          {row.reconciliationPaidAt ? (
                            <div className="text-xs text-emerald-700">
                              TT: {formatDateTime(row.reconciliationPaidAt)}
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <span className="rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-xs font-semibold text-neutral-500">
                          Chưa tạo
                        </span>
                      )}
                    </td>
                    <td>
                      <b>{currency(row.finalAmount)}</b>
                      <div className="mt-1 text-neutral-500">Đã thu</div>
                      <b>{currency(row.paidAmount)}</b>
                      <div className="mt-1 text-neutral-500">COD còn thu</div>
                      <b>{currency(row.needCollectAmount)}</b>
                      <details>
                        <summary>Chi tiết</summary>
                        <div className="mt-1 text-neutral-500">Tiền hàng</div>
                        <b>{currency(row.goodsAmount)}</b>
                        <div className="mt-1 text-neutral-500">Giảm giá</div>
                        <b>{currency(row.discountAmount)}</b>
                      </details>
                    </td>
                    <td>
                      <div className="mt-1 text-neutral-500">Phí HVC</div>
                      <b>{currency(row.shippingFee)}</b>
                      <div className="mt-1 text-neutral-500">Khách trả</div>
                      <b>{currency(row.shippingFeeCustomer)}</b>
                      <div className="mt-1 text-neutral-500">
                        Shop nhận (ước tính)
                      </div>
                      <b>{currency(row.shopReceiveAfterShipping)}</b>
                    </td>
                    <td>
                      {" "}
                      {(row.paymentSourcesBreakdown || []).length ? (
                        row.paymentSourcesBreakdown.map((p: any) => (
                          <div key={p.id} className="mb-1 text-neutral-800">
                            {p.name}: <b>{currency(p.amount)}</b>
                          </div>
                        ))
                      ) : (row.reconciliationPaymentRows?.payments || [])
                          .length ? (
                        row.reconciliationPaymentRows.payments.map(
                          (p: any, i: number) => (
                            <div
                              key={`${p.paymentSourceId || "source"}-${i}`}
                              className="mb-1 text-neutral-800"
                            >
                              {p.paymentSourceName || "Nguồn tiền đối soát"}:{" "}
                              <b>{currency(p.amount)}</b>
                            </div>
                          ),
                        )
                      ) : (
                        <span className="text-amber-700">
                          Chưa có dữ liệu nguồn tiền trên dòng thanh toán
                        </span>
                      )}
                    </td>
                    <td>
                      {" "}
                      <div className="ld-actions">
                        <button
                          type="button"
                          onClick={() => void openQuickRow(row)}
                        >
                          Xem nhanh
                        </button>
                        <button
                          disabled={Boolean(row.reconciliationId)}
                          onClick={() => createReconciliation([row])}
                        >
                          Tạo ĐS
                        </button>
                        <button
                          disabled={
                            !row.reconciliationId ||
                            row.reconciliationStatus === "PAID" ||
                            row.reconciliationStatus === "CANCELLED"
                          }
                          onClick={() => updateReconciliation(row)}
                        >
                          Sửa
                        </button>
                        <button
                          disabled={
                            !row.reconciliationId ||
                            row.reconciliationStatus === "PAID" ||
                            row.reconciliationStatus === "CANCELLED"
                          }
                          onClick={() => confirmReconciliation(row)}
                        >
                          Xác nhận
                        </button>
                        <button
                          disabled={
                            !row.reconciliationId ||
                            row.reconciliationStatus === "PAID" ||
                            row.reconciliationStatus === "CANCELLED"
                          }
                          onClick={() => openPaymentModal(row)}
                        >
                          Thanh toán
                        </button>
                        <button
                          disabled={
                            !row.reconciliationId ||
                            row.reconciliationStatus !== "DRAFT"
                          }
                          onClick={() => cancelReconciliation(row)}
                        >
                          Huỷ
                        </button>
                        <button onClick={() => hideRows([rowKey])}>Ẩn</button>
                      </div>
                    </td>{" "}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </DeliveryScroll>

        {!rows.length ? (
          <p className="mt-5 rounded-2xl bg-neutral-50 p-4 text-sm text-neutral-500">
            Chưa có đơn vận chuyển nội thành trong bộ lọc hiện tại.
          </p>
        ) : null}

        {payingRow ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
            <div className="w-full max-w-2xl rounded-[28px] bg-white p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-neutral-400">
                    Thanh toán đối soát nội thành
                  </p>
                  <h3 className="mt-2 text-xl font-semibold text-neutral-950">
                    {payingRow.reconciliationCode} · {payingRow.orderCode}
                  </h3>
                  <p className="mt-1 text-sm text-neutral-500">
                    COD cần thu:{" "}
                    <b className="text-neutral-950">
                      {currency(
                        payingRow.reconciliationCodAmount ??
                          payingRow.needCollectAmount ??
                          0,
                      )}
                    </b>
                  </p>
                  <p className="mt-1 text-sm text-neutral-500">
                    Phí ship cần chi:{" "}
                    <b className="text-neutral-950">
                      {currency(
                        Number(
                          shippingFeeAmount ||
                            payingRow.reconciliationShippingFee ||
                            payingRow.shippingFee ||
                            0,
                        ),
                      )}
                    </b>
                  </p>
                </div>
                <button
                  onClick={() => setPayingRow(null)}
                  className="rounded-xl border border-neutral-200 px-3 py-2 text-sm"
                >
                  Đóng
                </button>
              </div>

              {Number(
                payingRow.reconciliationCodAmount ??
                  payingRow.needCollectAmount ??
                  0,
              ) === 0 && Number(payingRow.finalAmount || 0) > 0 ? (
                <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm">
                  <div className="font-bold text-amber-900">
                    Đơn COD 0đ — cần xác nhận tiền chuyển khoản trước
                  </div>
                  <div className="mt-1">
                    Tổng đơn: <b>{currency(payingRow.finalAmount)}</b> · Hệ
                    thống ghi nhận: <b>{currency(payingRow.paidAmount)}</b>
                  </div>
                  <p className="mt-1 text-amber-800">
                    Dòng thanh toán trong đơn không chứng minh ngân hàng đã nhận
                    tiền. Admin phải kiểm tra sao kê/nguồn tiền thực tế.
                  </p>
                  <label className="mt-3 flex cursor-pointer items-start gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={verifiedPrepaid}
                      onChange={(e) => setVerifiedPrepaid(e.target.checked)}
                      className="mt-1"
                    />
                    <span>
                      Tôi đã đối chiếu và xác nhận nhận đủ khoản chuyển khoản
                      trước của đơn này.
                    </span>
                  </label>
                </div>
              ) : null}

              <div className="mt-5 rounded-2xl border border-neutral-200 bg-neutral-50 p-4">
                <div className="grid gap-3 md:grid-cols-[180px_1fr]">
                  <div>
                    <label className="text-xs font-semibold uppercase tracking-[0.12em] text-neutral-400">
                      Tiền ship
                    </label>
                    <input
                      value={shippingFeeAmount}
                      onChange={(e) =>
                        setShippingFeeAmount(
                          e.target.value.replace(/[^\d]/g, ""),
                        )
                      }
                      placeholder="Phí ship"
                      className="mt-2 h-9 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm font-semibold text-neutral-950"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold uppercase tracking-[0.12em] text-neutral-400">
                      Người trả phí ship
                    </label>
                    <select
                      value={shippingFeePayer}
                      onChange={(e) =>
                        setShippingFeePayer(e.target.value as ShippingFeePayer)
                      }
                      className="mt-2 h-9 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm font-medium text-neutral-950"
                    >
                      <option value="SHOP">Shop trả · tự tạo phiếu chi</option>
                      <option value="CUSTOMER">
                        Khách trả · không tạo phiếu chi
                      </option>
                    </select>
                    <p className="mt-2 text-xs text-neutral-500">
                      {shippingFeePayer === "SHOP"
                        ? "Khi xác nhận: tiền COD vào phiếu thu, phí ship vào phiếu chi cùng nguồn tiền."
                        : "Khi xác nhận: chỉ ghi phiếu thu COD, không sinh phiếu chi phí ship."}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-5 space-y-3">
                {payingPaymentSources.length ? (
                  <p className="text-xs text-neutral-500">
                    Chỉ hiển thị nguồn tiền thuộc chi nhánh tạo đơn:{" "}
                    <b>{payingRow.branchName || payingRow.branchId || "—"}</b>.
                  </p>
                ) : (
                  <p className="rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-xs font-medium text-red-600">
                    Chưa tìm thấy nguồn tiền theo chi nhánh tạo đơn. Kiểm tra
                    tên/code nguồn tiền hoặc branchId của nguồn tiền.
                  </p>
                )}
                {paymentRows.map((row, index) => (
                  <div
                    key={index}
                    className="grid gap-3 md:grid-cols-[1fr_180px_auto]"
                  >
                    <select
                      value={row.paymentSourceId}
                      onChange={(e) =>
                        setPaymentRows((prev) =>
                          prev.map((item, i) =>
                            i === index
                              ? { ...item, paymentSourceId: e.target.value }
                              : item,
                          ),
                        )
                      }
                      className="h-9 rounded-xl border border-neutral-200 px-3 text-sm"
                    >
                      <option value="">Chọn nguồn tiền</option>
                      {payingPaymentSources.map((source) => (
                        <option key={source.id} value={source.id}>
                          {[source.name, source.code]
                            .filter(Boolean)
                            .join(" · ")}
                        </option>
                      ))}
                    </select>
                    <input
                      value={row.amount}
                      onChange={(e) =>
                        setPaymentRows((prev) =>
                          prev.map((item, i) =>
                            i === index
                              ? { ...item, amount: e.target.value }
                              : item,
                          ),
                        )
                      }
                      placeholder="Số tiền, có thể nhập 0"
                      className="h-9 rounded-xl border border-neutral-200 px-3 text-sm"
                    />
                    <button
                      onClick={() =>
                        setPaymentRows((prev) =>
                          prev.length === 1
                            ? prev
                            : prev.filter((_, i) => i !== index),
                        )
                      }
                      className="h-9 rounded-xl border border-red-200 px-3 text-sm text-red-600"
                    >
                      Xóa
                    </button>
                  </div>
                ))}
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <button
                  onClick={() =>
                    setPaymentRows((prev) =>
                      prev.length >= 3
                        ? prev
                        : [...prev, { paymentSourceId: "", amount: "" }],
                    )
                  }
                  disabled={paymentRows.length >= 3}
                  className="rounded-xl border border-neutral-200 px-4 py-2 text-sm font-medium disabled:opacity-50"
                >
                  + Thêm nguồn tiền
                </button>

                <div className="flex gap-2">
                  <button
                    onClick={() => setPayingRow(null)}
                    className="rounded-xl border border-neutral-200 px-4 py-2 text-sm font-medium"
                  >
                    Huỷ
                  </button>
                  <button
                    onClick={() => submitReconciliationPayment()}
                    disabled={actionId === payingRow.reconciliationId}
                    className="rounded-xl bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                  >
                    Xác nhận thanh toán
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </section>

      <section className="rounded-xl border border-neutral-200 bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">
              Danh sách phiếu đối soát đã tạo
            </h2>
            <p className="mt-1 text-sm text-neutral-500">
              {voucherList.total || 0} phiếu · Bấm mã phiếu để xem nhanh chi
              tiết
            </p>
          </div>
          <div className="flex gap-2">
            <input
              className="h-10 rounded-xl border border-neutral-200 px-3 text-sm"
              placeholder="Mã phiếu / mã đơn / vận đơn"
              value={voucherQuery}
              onChange={(e) => {
                setVoucherQuery(e.target.value);
                setVoucherPage(1);
              }}
            />
            <select
              className="h-10 rounded-xl border border-neutral-200 px-3 text-sm"
              value={voucherPageSize}
              onChange={(e) => {
                setVoucherPageSize(Number(e.target.value));
                setVoucherPage(1);
              }}
            >
              <option value={50}>50 phiếu/trang</option>
              <option value={100}>100 phiếu/trang</option>
            </select>
            <button
              onClick={() => void loadVoucherList()}
              className="rounded-xl border px-3 text-sm"
            >
              Làm mới
            </button>
          </div>
        </div>
        <DeliveryScroll>
          <table className="ld-table text-left">
            <thead className="bg-neutral-50 text-neutral-600">
              <tr>
                <th className="p-3">Mã phiếu</th>
                <th className="p-3">Đơn hàng / vận đơn</th>
                <th className="p-3">HVC</th>
                <th className="p-3">Ngày tạo phiếu</th>
                <th className="p-3">Ngày đối soát</th>
                <th className="p-3">Ngày thanh toán</th>
                <th className="p-3">Trạng thái</th>
                <th className="p-3 text-right">Tổng đơn / COD / ĐS thu</th>
                <th className="p-3 text-right">Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {(voucherList.items || []).map((v: any) => (
                <tr key={v.id} className="border-t">
                  <td className="p-3">
                    <button
                      className="font-semibold text-blue-700 hover:underline"
                      onClick={() => void openVoucher(v.id)}
                    >
                      {v.code || v.id}
                    </button>
                  </td>
                  <td className="p-3">
                    {v.orderCode || "—"}
                    <div className="text-xs text-neutral-500">
                      {v.trackingCode || "—"}
                    </div>
                  </td>
                  <td className="p-3">{v.carrier || "—"}</td>
                  <td className="p-3">{formatDateTime(v.createdAt)}</td>
                  <td className="p-3">{formatDateTime(v.confirmedAt)}</td>
                  <td className="p-3">{formatDateTime(v.paidAt)}</td>
                  <td className="p-3">{v.status || "—"}</td>
                  <td className="p-3 text-right">
                    Đơn {currency(v.finalAmount)}
                    <div className="text-xs">COD {currency(v.codAmount)}</div>
                    <div className="text-xs text-emerald-700">
                      ĐS thu thêm {currency(v.paidAmount)}
                    </div>
                  </td>
                  <td className="p-3 text-right">
                    <div
                      className="ld-actions"
                      style={{ gridTemplateColumns: "1fr" }}
                    >
                      <button
                        onClick={() => void openVoucher(v.id)}
                        className="rounded-lg border px-3 py-1.5 hover:bg-neutral-50"
                      >
                        Xem nhanh
                      </button>
                      {String(v.status || "").toUpperCase() === "DRAFT" ? (
                        <button
                          className="rounded-lg border border-red-200 px-3 py-1.5 text-red-600"
                          onClick={async () => {
                            if (
                              !confirm(
                                `Bỏ đơn ${v.orderCode || ""} khỏi đối soát nháp ${v.code || ""}? Thao tác này chỉ hủy phiếu, không xóa đơn gốc.`,
                              )
                            )
                              return;
                            try {
                              await apiJson(
                                `/finance/local-delivery-reconciliation/reconciliations/${v.id}/cancel`,
                                {
                                  method: "PATCH",
                                  headers: {
                                    "Content-Type": "application/json",
                                  },
                                  body: JSON.stringify({
                                    note: "Bỏ chọn nhầm khỏi phiếu đối soát",
                                    cancelledById: currentUser?.id,
                                    cancelledByName:
                                      currentUser?.name ||
                                      currentUser?.fullName,
                                  }),
                                },
                              );
                              await Promise.all([
                                loadData(),
                                loadVoucherList(),
                              ]);
                            } catch (err) {
                              alert(
                                err instanceof Error
                                  ? err.message
                                  : "Không thể bỏ phiếu.",
                              );
                            }
                          }}
                        >
                          Bỏ đơn
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
              {!voucherLoading && !(voucherList.items || []).length ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-neutral-400">
                    Chưa có phiếu
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </DeliveryScroll>
        <div className="mt-4 flex items-center justify-end gap-3 text-sm">
          <span>
            Trang {voucherList.page || voucherPage}/
            {voucherList.totalPages || 1}
          </span>
          <button
            className="rounded-lg border px-3 py-2 disabled:opacity-40"
            disabled={voucherLoading || voucherPage <= 1}
            onClick={() => setVoucherPage((p) => p - 1)}
          >
            Trang trước
          </button>
          <button
            className="rounded-lg border px-3 py-2 disabled:opacity-40"
            disabled={
              voucherLoading || voucherPage >= (voucherList.totalPages || 1)
            }
            onClick={() => setVoucherPage((p) => p + 1)}
          >
            Trang sau
          </button>
        </div>
      </section>

      {quickOrder ? (
        <div
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setQuickOrder(null);
          }}
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">
                  Xem nhanh đơn {quickOrder.orderCode || ""}
                </h2>
                <p className="mt-1 text-sm text-neutral-500">
                  {quickOrder.carrierName || quickOrder.carrier || "HVC"} ·{" "}
                  {quickOrder.trackingCode ||
                    quickOrder.shipment?.trackingCode ||
                    "—"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuickOrder(null)}
                className="rounded-xl border px-3 py-2 text-sm"
              >
                Đóng ✕
              </button>
            </div>
            {quickOrderLoading ? (
              <p className="mt-3 text-sm text-neutral-500">
                Đang tải chi tiết đơn...
              </p>
            ) : null}
            <div className="mt-5 grid gap-3 rounded-xl bg-neutral-50 p-4 text-sm sm:grid-cols-2">
              <div>
                Khách hàng: <b>{quickOrder.customerName || "—"}</b>
              </div>
              <div>
                SĐT: <b>{quickOrder.customerPhone || "—"}</b>
              </div>
              <div>
                Ngày tạo đơn:{" "}
                <b>
                  {formatDateTime(
                    quickOrder.orderCreatedAt || quickOrder.createdAt,
                  )}
                </b>
              </div>
              <div>
                Trạng thái thanh toán:{" "}
                <b>{paymentStatusLabel(quickOrder.paymentStatus || "")}</b>
              </div>
              <div>
                COD:{" "}
                <b>
                  {currency(
                    quickOrder.codAmount ?? quickOrder.shipment?.codAmount ?? 0,
                  )}
                </b>
              </div>
              <div>
                Phí ship:{" "}
                <b>
                  {currency(
                    quickOrder.shippingFee ??
                      quickOrder.shipment?.shippingFee ??
                      0,
                  )}
                </b>
              </div>
              <div>
                Phiếu đối soát: <b>Chưa tạo</b>
              </div>
            </div>
            <h3 className="mt-5 font-semibold">Chi tiết nguồn tiền đơn gốc</h3>
            <div className="mt-2 rounded-xl border text-sm">
              {(quickOrder.payments || [])
                .filter((p: any) =>
                  ["PAID", "PARTIAL"].includes(String(p.status || "PAID")),
                )
                .map((p: any, i: number) => (
                  <div
                    key={p.id || i}
                    className="flex justify-between gap-3 border-b p-3 last:border-0"
                  >
                    <span>
                      {p.paymentSource?.name ||
                        p.name ||
                        p.method ||
                        "Chưa xác định nguồn"}
                    </span>
                    <b>{currency(p.amount)}</b>
                  </div>
                ))}
              {!(quickOrder.payments || []).length ? (
                <div className="p-3 text-neutral-500">
                  Chưa có dòng thanh toán liên kết đơn
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => openOrder(quickOrder)}
              className="mt-4 rounded-xl bg-black px-4 py-2 text-sm text-white"
            >
              Mở đơn gốc
            </button>
          </div>
        </div>
      ) : null}

      {voucherDetail ? (
        <div
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setVoucherDetail(null);
          }}
        >
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold">
                  Phiếu đối soát {voucherDetail.code || ""}
                </h2>
                <p className="text-sm text-neutral-500">
                  {voucherDetail.carrier || "Hãng vận chuyển"} ·{" "}
                  {voucherDetail.status || ""}
                </p>
              </div>
              <button
                onClick={() => setVoucherDetail(null)}
                className="rounded-lg border px-3 py-1.5"
              >
                Đóng ✕
              </button>
            </div>
            {voucherDetailLoading ? (
              <p className="py-8 text-center">Đang tải phiếu...</p>
            ) : (
              <>
                <div className="mt-5 grid gap-3 rounded-2xl bg-neutral-50 p-4 text-sm sm:grid-cols-2">
                  <div>
                    Mã đơn: <b>{voucherDetail.orderCode || "—"}</b>
                  </div>
                  <div>
                    Mã vận đơn: <b>{voucherDetail.trackingCode || "—"}</b>
                  </div>
                  <div>
                    Khách hàng: <b>{voucherDetail.customerName || "—"}</b>
                  </div>
                  <div>
                    Người tạo phiếu:{" "}
                    <b>{voucherDetail.createdByName || "Chưa ghi nhận"}</b>
                  </div>
                  <div>
                    Người đối soát/xác nhận:{" "}
                    <b>
                      {voucherDetail.confirmedByName ||
                        (voucherDetail.confirmedAt
                          ? "Không có tên trong dữ liệu cũ"
                          : "Chưa xác nhận")}
                    </b>
                  </div>
                  <div>
                    Ngày tạo phiếu:{" "}
                    <b>{formatDateTime(voucherDetail.createdAt)}</b>
                  </div>
                  <div>
                    Ngày đối soát:{" "}
                    <b>{formatDateTime(voucherDetail.confirmedAt)}</b>
                  </div>
                  <div>
                    Ngày thanh toán:{" "}
                    <b>{formatDateTime(voucherDetail.paidAt)}</b>
                  </div>
                  <div>
                    Người thanh toán: <b>{voucherDetail.paidByName || "—"}</b>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
                  <div className="rounded-xl border p-3">
                    COD hệ thống
                    <div className="font-bold">
                      {currency(voucherDetail.codAmount)}
                    </div>
                  </div>
                  <div className="rounded-xl border p-3">
                    Đã thanh toán
                    <div className="font-bold text-emerald-700">
                      {currency(voucherDetail.paidAmount)}
                    </div>
                  </div>
                  <div className="rounded-xl border p-3">
                    Phí ship
                    <div className="font-bold">
                      {currency(voucherDetail.shippingFee)}
                    </div>
                  </div>
                </div>
                <h3 className="mt-5 font-semibold">
                  Phân bổ nguồn tiền trên phiếu đối soát
                </h3>
                <div className="mt-2 overflow-hidden rounded-xl border text-sm">
                  {(voucherDetail.paymentRows?.payments || []).map(
                    (p: any, i: number) => (
                      <div
                        key={`${p.paymentSourceId || i}`}
                        className="flex justify-between border-b p-3 last:border-0"
                      >
                        <span>{p.paymentSourceName || "Nguồn tiền"}</span>
                        <b>{currency(p.amount)}</b>
                      </div>
                    ),
                  )}
                  {!voucherDetail.paymentRows?.payments?.length ? (
                    <div className="p-3 text-neutral-500">
                      Chưa phân bổ nguồn tiền trên phiếu
                    </div>
                  ) : null}
                  {voucherDetail.paymentRows?.shippingFeeSettlement?.payer ===
                  "SHOP" ? (
                    <div className="flex justify-between bg-neutral-50 p-3">
                      <span>
                        Chi phí ship ·{" "}
                        {voucherDetail.paymentRows.shippingFeeSettlement
                          .paymentSourceName || "Nguồn chưa rõ"}
                      </span>
                      <b>
                        {currency(
                          voucherDetail.paymentRows.shippingFeeSettlement
                            .amount,
                        )}
                      </b>
                    </div>
                  ) : null}
                </div>
                <h3 className="mt-5 font-semibold">
                  Nguồn tiền đã ghi trên đơn gốc
                </h3>
                <div className="mt-2 overflow-hidden rounded-xl border text-sm">
                  {(voucherDetail.orderPayments || []).map((p: any) => (
                    <div
                      key={p.id}
                      className="flex justify-between gap-3 border-b p-3 last:border-0"
                    >
                      <span>
                        {p.name}
                        <span className="ml-2 text-xs text-neutral-500">
                          {formatDateTime(p.paidAt)}
                        </span>
                      </span>
                      <b>{currency(p.amount)}</b>
                    </div>
                  ))}
                  {!(voucherDetail.orderPayments || []).length ? (
                    <p className="p-3 text-neutral-500">
                      Chưa có dòng thanh toán liên kết đơn gốc
                    </p>
                  ) : null}
                </div>
                <div className="mt-4 rounded-xl bg-neutral-50 p-3 text-sm">
                  Ghi chú: {voucherDetail.note || "—"}
                </div>
                {voucherDetail.orderId ? (
                  <button
                    className="mt-4 rounded-xl bg-black px-4 py-2 text-sm text-white"
                    onClick={() =>
                      openOrder({
                        orderId: voucherDetail.orderId,
                        orderCode: voucherDetail.orderCode,
                      })
                    }
                  >
                    Mở đơn gốc
                  </button>
                ) : null}
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function getLocalRowKey(row: any) {
  return String(
    row?.shipmentId ||
      row?.orderId ||
      row?.trackingCode ||
      row?.orderCode ||
      "",
  );
}

function Filter({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button onClick={onClick} aria-pressed={active}>
      {children}
    </button>
  );
}

function Stat({
  title,
  value,
  ok,
  danger,
}: {
  title: string;
  value: any;
  ok?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-2.5">
      <p className="text-xs text-neutral-500">{title}</p>
      <p
        className={`mt-0.5 text-lg font-semibold tabular-nums ${
          danger ? "text-red-600" : ok ? "text-emerald-600" : "text-neutral-950"
        }`}
      >
        {value}
      </p>
    </div>
  );
}
