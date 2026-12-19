"use client";

import Link from "next/link";
import { API_BASE } from "@/lib/api-base";
import { useEffect, useMemo, useState } from "react";

const ISSUE_LABELS: Record<string, string> = {
  NOT_FOUND_INTERNAL_ORDER: "Không tìm thấy đơn",
  PARTIAL_RETURN: "Có mã hoàn _PR",
  MISSING_PARTIAL_DELIVERY_RECORD: "Thiếu phiếu giao 1 phần",
  PARTIAL_DELIVERY_AMOUNT_MISMATCH: "Lệch tiền giao 1 phần",
  MATCHED_BY_PARTIAL_DELIVERY: "Khớp qua giao 1 phần",
  PARTIAL_RETURN_NOT_RECEIVED: "Chưa nhập kho hoàn",
  COD_MISMATCH: "Lệch COD",
  UNKNOWN_ORIGINAL_COD: "Chưa xác định COD gốc",
  FEE_MISMATCH: "Lệch phí",
};

const ACTION_ISSUES = new Set([
  "BATCH_SAVED",
  "USER_CONFIRMED",
  "COD_RECONCILIATION_PAID",
]);

type HistoryIssueSummary = {
  code: string;
  label: string;
  count: number;
};

type HistoryBatch = {
  id: string;
  fileName?: string | null;
  transferCode?: string | null;
  transferDate?: string | null;
  sourceType?: string | null;
  parserMode?: string | null;
  status?: string | null;
  note?: string | null;
  totalRows?: number;
  matchedRows?: number;
  mismatchRows?: number;
  paidRows?: number;
  confirmedRows?: number;
  savedRows?: number;
  notFoundRows?: number;
  codMismatchRows?: number;
  feeMismatchRows?: number;
  issueSummary?: HistoryIssueSummary[];
  totalCodAmount?: number;
  totalFeeAmount?: number;
  totalNetAmount?: number;
  createdAt?: string | null;
  savedAt?: string | null;
  confirmedAt?: string | null;
  paidAt?: string | null;
};

type HistoryRow = {
  id: string;
  batchId?: string | null;
  orderId?: string | null;
  orderCode?: string | null;
  shipmentId?: string | null;
  ghnCode?: string | null;
  customerOrderCode?: string | null;
  ghnStatus?: string | null;
  codAmount?: number | null;
  systemCodAmount?: number | null;
  shipmentCodAmount?: number | null;
  codReferenceSource?: string;
  legacyCodReference?: boolean;
  orderTotal?: number | null;
  orderPaymentStatus?: string | null;
  recordedPrepayment?: number | null;
  outstandingAmount?: number | null;
  customerShippingFee?: number | null;
  systemShippingFee?: number | null;
  serviceFee?: number | null;
  totalReconcileAmount?: number | null;
  reconciliationStatus?: string | null;
  issues?: string[] | string | null;
  actionStatus?: string | null;
  sourceType?: string | null;
  savedAt?: string | null;
  confirmedAt?: string | null;
  paidAt?: string | null;
  createdAt?: string | null;
};

type HistoryDetailResponse = {
  batch: HistoryBatch;
  rows: HistoryRow[];
};

export default function GhnCodReconciliationHistoryDetailPageClient({
  batchId,
}: {
  batchId: string;
}) {
  const [data, setData] = useState<HistoryDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [issueFilter, setIssueFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [codEdits, setCodEdits] = useState<Record<string, string>>({});
  const [savingAllCod, setSavingAllCod] = useState(false);
  const [confirmingBatch, setConfirmingBatch] = useState(false);
  const [deletingRowId, setDeletingRowId] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{ title: string; detail: string; confirmLabel: string; tone: "green" | "red"; onConfirm: () => void | Promise<void> } | null>(null);

  async function removeDraftRow(row: HistoryRow) {
    if (!batchId || !row.id || deletingRowId || isConfirmedRow(row) || isPaidRow(row)) return;
    setConfirmDialog({ title: "Bỏ đơn khỏi phiên?", detail: `Bỏ ${row.orderCode || row.ghnCode || row.id} khỏi phiên nháp. Đơn gốc không bị xóa.`, confirmLabel: "Bỏ đơn", tone: "red", onConfirm: () => void executeRemoveDraftRow(row) });
  }

  async function executeRemoveDraftRow(row: HistoryRow) {
    setDeletingRowId(row.id);
    setMessage("");
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_BASE}/finance/ghn-cod-reconciliation/rows/delete`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ batchId, rowIds: [row.id] }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.message || "Không bỏ được đơn khỏi phiên.");
      await loadDetail();
      setMessage("Đã bỏ đơn khỏi phiên đối soát. Đơn gốc không bị xóa.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Không bỏ được đơn khỏi phiên.");
    } finally {
      setDeletingRowId(null);
    }
  }

  async function confirmReconciliation() {
    if (!batchId || !data?.rows?.length || confirmingBatch || savingAllCod) return;
    if (pendingCodRows.length) {
      setMessage(`Còn ${pendingCodRows.length} dòng COD HVC chưa lưu. Bấm “Lưu tất cả COD” trước khi xác nhận.`);
      return;
    }
    const eligible = data.rows.filter((row) => !isConfirmedRow(row) && !isPaidRow(row));
    const unresolved = eligible.filter((row) => {
      const issues = normalizeIssues(row.issues);
      return (issues.includes("MISSING_PARTNER_COD") && !(row.systemCodAmount === 0 && row.shipmentCodAmount === 0)) || issues.includes("NOT_FOUND_INTERNAL_ORDER");
    });
    if (!eligible.length) {
      setMessage("Tất cả dòng trong phiên đã được xác nhận hoặc thanh toán.");
      return;
    }
    if (unresolved.length) {
      setMessage(`Còn ${unresolved.length} dòng chưa có COD HVC hoặc chưa tìm thấy đơn nội bộ. Cần xử lý trước khi xác nhận.`);
      return;
    }
    setConfirmDialog({
      title: `Xác nhận đối soát ${eligible.length} đơn?`,
      detail: "Xác nhận trạng thái đối soát COD. Với COD > 0, hệ thống có thể ghi nhận khoản COD thực nhận. COD 0đ không tạo thêm tiền thu; tiền khách chuyển khoản trước phải được kiểm tra riêng trên sao kê.",
      confirmLabel: "Xác nhận đối soát",
      tone: "green",
      onConfirm: () => void executeConfirmReconciliation(eligible.map((row) => row.id)),
    });
  }

  async function executeConfirmReconciliation(rowIds: string[]) {
    setConfirmingBatch(true);
    setMessage("");
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
      const res = await fetch(`${API_BASE}/finance/ghn-cod-reconciliation/${encodeURIComponent(batchId)}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ rowIds }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(Array.isArray(json?.message) ? json.message.join(", ") : json?.message || "Xác nhận đối soát thất bại.");
      await loadDetail();
      setMessage(`Đã xác nhận ${Number(json?.affectedRows ?? rowIds.length)} dòng đối soát. Kiểm tra trạng thái thanh toán trên đơn gốc.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Không xác nhận được phiên đối soát.");
    } finally {
      setConfirmingBatch(false);
    }
  }

  // Giữ bản nhập ở client. COD 0đ chỉ được ghi DB sau khi bấm Lưu tất cả.
  // Ghi tuần tự để recalculateBatchTotals ở backend không bị tranh chấp giữa các request.
  async function saveAllPartnerCod() {
    if (savingAllCod || !batchId || !data?.rows?.length) return;
    const targets = pendingCodRows;
    if (!targets.length) {
      setMessage("Không có số COD HVC nào cần lưu.");
      return;
    }
    const amounts = new Map<string, number>();
    for (const row of targets) {
      const raw = getCodInputValue(row).trim().replace(/[.,\s]/g, "");
      if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) {
        setMessage(`COD HVC của đơn ${row.orderCode || row.ghnCode || row.id} phải là số nguyên từ 0 trở lên.`);
        return;
      }
      amounts.set(row.id, Number(raw));
    }
    setSavingAllCod(true);
    setMessage("");
    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
    let saved = 0;
    const failures: string[] = [];
    const successes = new Map<string, any>();
    try {
      for (const row of targets) {
        try {
          const res = await fetch(`${API_BASE}/finance/ghn-cod-reconciliation/rows/${encodeURIComponent(row.id)}/partner-cod`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            body: JSON.stringify({ codAmount: amounts.get(row.id) }),
          });
          const json = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(Array.isArray(json?.message) ? json.message.join(", ") : json?.message || "Không lưu được COD");
          successes.set(row.id, json);
          saved++;
        } catch (err) {
          failures.push(`${row.orderCode || row.ghnCode || row.id}: ${err instanceof Error ? err.message : "Lỗi lưu"}`);
        }
      }
      // Không bật trạng thái loading và không unmount bảng: giữ nguyên vị trí cuộn.
      if (successes.size) {
        setData((current) => current ? ({
          ...current,
          rows: current.rows.map((row) => {
            const savedRow = successes.get(row.id);
            return savedRow ? {
              ...row,
              codAmount: savedRow.codAmount,
              totalReconcileAmount: savedRow.totalReconcileAmount,
              reconciliationStatus: savedRow.reconciliationStatus,
              issues: savedRow.issueTypes,
              systemCodAmount: savedRow.systemCodAmount,
              shipmentCodAmount: savedRow.shipmentCodAmount,
              codReferenceSource: savedRow.codReferenceSource,
              legacyCodReference: savedRow.legacyCodReference,
            } : row;
          }),
        }) : current);
        setCodEdits((prev) => {
          const next = { ...prev };
          for (const id of successes.keys()) delete next[id];
          return next;
        });
      }
      setMessage(failures.length
        ? `Đã lưu ${saved}/${targets.length} dòng. Còn ${failures.length} dòng lỗi: ${failures.slice(0, 3).join(" | ")}`
        : `Đã lưu COD HVC cho ${saved} dòng. Không thay đổi trạng thái xác nhận/thanh toán.`);
    } finally {
      setSavingAllCod(false);
    }
  }

  async function loadDetail() {
    if (!batchId) return;

    setLoading(true);
    setMessage("");

    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
      const res = await fetch(
        `${API_BASE}/finance/ghn-cod-reconciliation/history/${encodeURIComponent(batchId)}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          cache: "no-store",
        },
      );

      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(json?.message || "Không tải được chi tiết phiên đối soát GHN.");
      }

      setData(json);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Không tải được chi tiết phiên đối soát GHN.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDetail();
  }, [batchId]);

  const batch = data?.batch;
  const rows = Array.isArray(data?.rows) ? data.rows : [];
  const isMissingCod = (row: HistoryRow) => normalizeIssues(row.issues).includes("MISSING_PARTNER_COD") && !(row.systemCodAmount === 0 && row.shipmentCodAmount === 0);
  const getCodInputValue = (row: HistoryRow) => codEdits[row.id] ?? (isMissingCod(row) ? "" : String(row.codAmount ?? 0));
  const pendingCodRows = rows.filter((row) => {
    if (isConfirmedRow(row) || isPaidRow(row)) return false;
    const candidate = codEdits[row.id];
    if (candidate !== undefined) {
      const formatted = candidate.trim().replace(/[.,\s]/g, "");
      if (!row.legacyCodReference && !isMissingCod(row) && /^\d+$/.test(formatted) && Number(formatted) === Number(row.codAmount ?? 0)) return false;
      return true;
    }
    return false;
  });

  const visibleBusinessIssues = (row: HistoryRow) => getBusinessIssues(row).filter(
    (issue) => !(issue === "MISSING_PARTNER_COD" && (row.systemCodAmount === 0 && row.shipmentCodAmount === 0)),
  );

  const issueOptions = useMemo(() => {
    const counts = new Map<string, number>();

    rows.forEach((row) => {
      const issues = visibleBusinessIssues(row);
      if (!issues.length) {
        counts.set("MATCHED", (counts.get("MATCHED") || 0) + 1);
        return;
      }

      issues.forEach((issue) => {
        counts.set(issue, (counts.get(issue) || 0) + 1);
      });
    });

    return Array.from(counts.entries())
      .map(([code, count]) => ({
        code,
        label: code === "MATCHED" ? "Khớp" : ISSUE_LABELS[code] || code,
        count,
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "vi"));
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();

    return rows.filter((row) => {
      const blob = [
        row.orderCode,
        row.ghnCode,
        row.customerOrderCode,
        row.ghnStatus,
        row.reconciliationStatus,
        row.actionStatus,
      ]
        .map((value) => String(value || "").toLowerCase())
        .join(" ");

      if (q && !blob.includes(q)) return false;

      const businessIssues = visibleBusinessIssues(row);
      const actionStatus = String(row.actionStatus || "").toUpperCase();
      const reconciliationStatus = String(row.reconciliationStatus || "").toUpperCase();

      if (issueFilter !== "ALL") {
        if (issueFilter === "MATCHED") {
          if (businessIssues.length) return false;
        } else if (issueFilter === "COD_CHANGED") {
          if (!hasCodChange(row)) return false;
        } else if (!businessIssues.includes(issueFilter)) {
          return false;
        }
      }

      if (statusFilter !== "ALL") {
        if (statusFilter === "PAID" && !isPaidRow(row)) return false;
        if (statusFilter === "CONFIRMED" && !isConfirmedRow(row)) return false;
        if (statusFilter === "DRAFT" && (isConfirmedRow(row) || isPaidRow(row) || actionStatus === "SAVED")) return false;
        if (
          !["PAID", "CONFIRMED", "DRAFT"].includes(statusFilter) &&
          actionStatus !== statusFilter &&
          reconciliationStatus !== statusFilter
        ) {
          return false;
        }
      }

      return true;
    });
  }, [rows, query, issueFilter, statusFilter]);

  const summary = useMemo(() => {
    const issueRows = rows.filter((row) => visibleBusinessIssues(row).length > 0);
    const paidRows = rows.filter(isPaidRow);
    const confirmedRows = rows.filter(isConfirmedRow);
    const cod = rows.reduce((sum, row) => sum + Number(row.codAmount || 0), 0);
    const fee = rows.reduce((sum, row) => sum + Number(row.serviceFee || 0), 0);
    const net = rows.reduce((sum, row) => sum + Number(row.totalReconcileAmount || 0), 0);

    return {
      totalRows: rows.length,
      paidRows: paidRows.length,
      confirmedRows: confirmedRows.length,
      issueRows: issueRows.length,
      cod,
      fee,
      net,
    };
  }, [rows]);

  return (
    <div className="space-y-3">
      {confirmDialog ? (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/45 p-4" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setConfirmDialog(null); }}>
          <div role="dialog" aria-modal="true" aria-label={confirmDialog.title} className="w-full max-w-md rounded-3xl border border-neutral-200 bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-extrabold text-neutral-950">{confirmDialog.title}</h3>
            <p className="mt-3 whitespace-pre-line text-sm leading-6 text-neutral-600">{confirmDialog.detail}</p>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" className="rounded-xl border border-neutral-200 px-4 py-2.5 text-sm font-semibold text-neutral-700" onClick={() => setConfirmDialog(null)}>Hủy</button>
              <button type="button" className={`rounded-xl px-4 py-2.5 text-sm font-bold text-white ${confirmDialog.tone === "red" ? "bg-red-600" : "bg-emerald-700"}`} onClick={() => { const action = confirmDialog.onConfirm; setConfirmDialog(null); void action(); }}>{confirmDialog.confirmLabel}</button>
            </div>
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-neutral-500">
            Tài chính / Đối soát COD GHN / Chi tiết phiên
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-neutral-950">
            {batch?.transferCode || batch?.fileName || "Chi tiết phiên đối soát"}
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            Xem toàn bộ đơn đã được lưu/xác nhận/thanh toán trong phiên đối soát này.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void saveAllPartnerCod()}
            disabled={loading || savingAllCod || confirmingBatch || !pendingCodRows.length}
            className="rounded-xl bg-neutral-950 px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {savingAllCod ? "Đang lưu COD..." : `Lưu tất cả COD (${pendingCodRows.length})`}
          </button>
          <button
            type="button"
            onClick={() => void confirmReconciliation()}
            disabled={loading || savingAllCod || confirmingBatch || !rows.some((row) => !isConfirmedRow(row) && !isPaidRow(row))}
            className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {confirmingBatch ? "Đang xác nhận..." : "Xác nhận đối soát"}
          </button>
          <Link
            href="/finance/ghn-reconciliation"
            className="rounded-xl border border-neutral-200 bg-white px-4 py-2 text-sm font-bold text-neutral-700 hover:bg-neutral-50"
          >
            ← Về đối soát GHN
          </Link>
          <button
            onClick={() => void loadDetail()}
            disabled={loading}
            className="rounded-xl bg-neutral-950 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
          >
            {loading ? "Đang tải..." : "Làm mới"}
          </button>
        </div>
      </div>

      {message ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-2.5 py-2 text-sm font-semibold text-amber-800">
          {message}
        </div>
      ) : null}

      <section className="rounded-xl border border-neutral-200 bg-white p-3">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-8">
          <Stat title="Tổng dòng" value={formatNumber(summary.totalRows)} />
          <Stat title="Đã thanh toán" value={formatNumber(summary.paidRows)} ok />
          <Stat title="Đã xác nhận" value={formatNumber(summary.confirmedRows)} />
          <Stat title="Có vấn đề" value={formatNumber(summary.issueRows)} danger={summary.issueRows > 0} />
          <Stat title="COD" value={money(summary.cod)} />
          <Stat title="Phí" value={money(summary.fee)} danger={summary.fee < 0} />
          <Stat title="Thực nhận" value={money(summary.net)} />
          <Stat title="Nguồn" value={batch?.sourceType === "MANUAL_INPUT" ? "Nhập tay" : "Excel GHN"} />
        </div>

        <div className="mt-2 grid gap-2 rounded-lg border border-neutral-100 bg-neutral-50 p-2 md:grid-cols-3">
          <Info label="Mã phiên" value={batch?.id} mono />
          <Info label="Tên file / ghi chú" value={batch?.fileName || batch?.note || "Đối soát nhập tay"} />
          <Info label="Trạng thái phiên" value={statusLabel(batch?.status)} />
          <Info label="Tạo phiên" value={formatDateTime(batch?.createdAt)} />
          <Info label="Xác nhận" value={formatDateTime(batch?.confirmedAt)} />
          <Info label="Thanh toán" value={formatDateTime(batch?.paidAt)} />
        </div>

        {Array.isArray(batch?.issueSummary) && batch.issueSummary.filter((item) => item.code !== "MISSING_PARTNER_COD" || rows.some((row) => visibleBusinessIssues(row).includes("MISSING_PARTNER_COD"))).length ? (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-2.5 py-2">
            <div className="text-sm font-extrabold text-amber-900">Lý do cần kiểm tra trong phiên</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {batch.issueSummary.filter((item) => item.code !== "MISSING_PARTNER_COD" || rows.some((row) => visibleBusinessIssues(row).includes("MISSING_PARTNER_COD"))).map((item) => (
                <span
                  key={item.code}
                  className="rounded-full border border-amber-200 bg-white px-3 py-1 text-xs font-bold text-amber-800"
                >
                  {item.label}: {formatNumber(item.count)}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      <section className="rounded-xl border border-neutral-200 bg-white p-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-neutral-950">Danh sách đơn trong phiên</h2>
            <p className="mt-1 text-xs text-amber-700">“Đã ghi nhận” là tiền trả trước ngoài COD trên hệ thống, chưa chứng minh đã vào tài khoản ngân hàng. “Chưa trả trước” không phải công nợ cuối cùng của đơn. COD 0đ không tự ghi nhận thêm tiền.</p>
            <p className="mt-1 text-sm text-neutral-500">
              Đang hiển thị <b>{formatNumber(filteredRows.length)}</b> / <b>{formatNumber(rows.length)}</b> dòng. <span className="ml-2">Các ô viền vàng chưa lưu; sửa nhiều dòng rồi bấm <b>Lưu tất cả COD</b> một lần.</span>
            </p>
          </div>

          <div className="grid w-full gap-2 md:w-auto md:grid-cols-[320px_220px_220px]">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm mã đơn, mã GHN, mã KH/file..."
              className="h-9 rounded-lg border border-neutral-200 px-3 text-sm outline-none focus:border-neutral-500"
            />
            <select
              value={issueFilter}
              onChange={(e) => setIssueFilter(e.target.value)}
              className="h-9 rounded-lg border border-neutral-200 px-3 text-sm outline-none focus:border-neutral-500"
            >
              <option value="ALL">Tất cả kết quả</option>
              <option value="COD_CHANGED">COD đã sửa ({rows.filter(hasCodChange).length})</option>
              {issueOptions.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label} ({option.count})
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-lg border border-neutral-200 px-3 text-sm outline-none focus:border-neutral-500"
            >
              <option value="ALL">Tất cả trạng thái ĐS</option>
              <option value="PAID">Đã thanh toán</option>
              <option value="CONFIRMED">Đã xác nhận</option>
              <option value="SAVED">Đã lưu</option>
              <option value="DRAFT">Nháp/chưa chốt</option>
            </select>
          </div>
        </div>

        <div className="mt-4 overflow-auto rounded-2xl border border-neutral-200">
          <table className="w-full min-w-[1950px] text-xs">
            <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wide text-neutral-500">
              <tr>
                <th className="px-2.5 py-2">Đơn nội bộ</th>
                <th className="px-2.5 py-2">Mã HVC</th>
                <th className="px-2.5 py-2">Trạng thái GHN</th>
                <th className="px-2.5 py-2 text-right">Tổng đơn</th>
                <th className="px-2.5 py-2 text-right">Đã ghi nhận</th>
                <th className="px-2.5 py-2 text-right">Chưa trả trước</th>
                <th className="px-2.5 py-2 text-right" title="COD gốc, tại thời điểm gửi vận đơn">COD hệ thống (gốc)</th>
                <th className="px-2.5 py-2 text-right">COD đã sửa</th>
                <th className="px-2.5 py-2 text-right">COD GHN thực tế</th>
                <th className="px-2.5 py-2 text-right" title="COD GHN trừ COD gốc">Tiền lệch</th>
                <th className="px-2.5 py-2 text-right">Phí</th>
                <th className="px-2.5 py-2 text-right">Ship khách trả</th>
                <th className="px-2.5 py-2 text-right">Ship HVC</th>
                <th className="px-2.5 py-2 text-right">Thực nhận HVC</th>
                <th className="px-2.5 py-2">Đối soát</th>
                <th className="px-2.5 py-2">Vấn đề</th>
                <th className="px-2.5 py-2">Thời gian</th>
                <th className="px-2.5 py-2 text-right">Thao tác</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={18} className="px-4 py-10 text-center text-neutral-500">
                    Đang tải chi tiết phiên đối soát...
                  </td>
                </tr>
              ) : filteredRows.length ? (
                filteredRows.map((row) => (
                  <tr key={row.id} className="border-t align-top hover:bg-neutral-50/70">
                    <td className="px-2.5 py-2">
                      <div className="font-semibold text-neutral-950">{row.orderCode || "Chưa có"}</div>
                      {row.customerOrderCode ? (
                        <div className="mt-1 text-xs text-neutral-400">KH/file: {row.customerOrderCode}</div>
                      ) : null}
                    </td>
                    <td className="px-2.5 py-2 font-semibold text-purple-700">
                      {row.ghnCode || "—"}
                    </td>
                    <td className="px-2.5 py-2">
                      {formatGhnStatus(row.ghnStatus)}
                    </td>
                    <td className="px-2.5 py-2 text-right font-semibold">{row.orderTotal == null ? "—" : money(row.orderTotal)}</td>
                    <td className="px-2.5 py-2 text-right text-emerald-700">{row.recordedPrepayment == null ? "—" : money(row.recordedPrepayment)}</td>
                    <td className="px-2.5 py-2 text-right">{row.outstandingAmount == null ? "—" : money(row.outstandingAmount)}</td>
                    <td className="px-2.5 py-2 whitespace-nowrap text-right tabular-nums">
                        <div className="font-semibold">{row.systemCodAmount == null ? "—" : money(row.systemCodAmount)}</div>
                        {row.codReferenceSource === "ORDER_ESTIMATE" && <div className="text-[10px] text-amber-700">Ước tính</div>}
                        {row.codReferenceSource === "PARTIAL_RECORD" && <div className="text-[10px] text-neutral-500">Theo phiếu giao 1 phần</div>}
                        {row.legacyCodReference && <div className="text-[10px] text-neutral-500" title="Phiên cũ chưa lưu snapshot đối soát; tham chiếu từ dữ liệu hiện có">Phiên cũ</div>}
                    </td>
                    <td className="px-2.5 py-2 whitespace-nowrap text-right tabular-nums">
                      {hasCodChange(row) ? <span className="font-semibold text-amber-700">{money(row.shipmentCodAmount)}</span> : row.systemCodAmount == null && row.shipmentCodAmount != null ? money(row.shipmentCodAmount) : "—"}
                    </td>
                    <td className="px-2.5 py-2 text-right font-semibold">
                      {!isConfirmedRow(row) && !isPaidRow(row) ? (
                        <input
                          aria-label={`COD đối tác HVC cho ${row.orderCode || row.ghnCode || row.id}`}
                          inputMode="numeric"
                          value={getCodInputValue(row)}
                          disabled={savingAllCod || confirmingBatch}
                          onChange={(e) => setCodEdits((prev) => ({ ...prev, [row.id]: e.target.value }))}
                          className={`h-9 w-32 rounded-lg border px-2 text-right text-sm disabled:opacity-50 ${pendingCodRows.some((item) => item.id === row.id) ? "border-amber-400 bg-amber-50" : "border-neutral-300 bg-white"}`}
                          placeholder="Nhập số thực tế"
                        />
                      ) : (
                        <span>{money(row.codAmount)}</span>
                      )}
                    </td>
                    <td className={`px-2.5 py-2 whitespace-nowrap text-right font-semibold tabular-nums ${row.systemCodAmount != null && Number(row.codAmount) !== Number(row.systemCodAmount) ? "text-rose-600" : "text-neutral-700"}`}>
                      {isMissingCod(row) || row.systemCodAmount == null || row.codAmount == null ? "—" : money(Number(row.codAmount) - Number(row.systemCodAmount))}
                    </td>
                    <td className="px-2.5 py-2 text-right">{money(row.serviceFee)}</td>
                    <td className="px-2.5 py-2 text-right">{row.customerShippingFee == null ? "—" : money(row.customerShippingFee)}</td>
                    <td className="px-2.5 py-2 text-right">{row.systemShippingFee == null ? "—" : money(row.systemShippingFee)}</td>
                    <td className="px-2.5 py-2 text-right font-semibold">{money(row.totalReconcileAmount)}</td>
                    <td className="px-2.5 py-2">
                      <StatusPill status={row.actionStatus || row.reconciliationStatus} />
                    </td>
                    <td className="max-w-[300px] px-2.5 py-2">
                      {visibleBusinessIssues(row).length ? formatHistoryIssues(visibleBusinessIssues(row)) : (
                        <span className="text-xs text-emerald-700">{(row.systemCodAmount === 0 && row.shipmentCodAmount === 0) ? "COD 0đ · không cần thu hộ" : "Khớp"}</span>
                      )}
                    </td>
                    <td className="px-2.5 py-2 text-xs text-neutral-500">
                      <div>Lưu: {formatDateTime(row.savedAt)}</div>
                      {row.confirmedAt ? <div>Xác nhận: {formatDateTime(row.confirmedAt)}</div> : null}
                      {row.paidAt ? <div>TT: {formatDateTime(row.paidAt)}</div> : null}
                    </td>
                    <td className="px-2.5 py-2 text-right">
                      <div className="flex items-center justify-end gap-2">
                      {row.orderId ? (
                        <Link
                          href={`/orders/${row.orderId}`}
                          className="rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs font-bold text-neutral-700 hover:bg-neutral-50"
                        >
                          Chi tiết đơn
                        </Link>
                      ) : (
                        <span className="text-xs font-semibold text-neutral-400">—</span>
                      )}
                      {!isConfirmedRow(row) && !isPaidRow(row) ? (
                        <button type="button" disabled={Boolean(deletingRowId) || confirmingBatch || savingAllCod}
                          onClick={() => void removeDraftRow(row)}
                          className="rounded-xl border border-red-200 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-40">
                          {deletingRowId === row.id ? "Đang bỏ..." : "Bỏ đơn"}
                        </button>
                      ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={18} className="px-4 py-10 text-center text-neutral-500">
                    Không có dòng nào phù hợp bộ lọc.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function hasCodChange(row: HistoryRow) {
  return row.systemCodAmount != null && row.shipmentCodAmount != null && Number(row.systemCodAmount) !== Number(row.shipmentCodAmount);
}

function Stat({
  title,
  value,
  ok,
  danger,
}: {
  title: string;
  value: string;
  ok?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-white p-2.5">
      <div className="text-xs font-semibold uppercase tracking-wide text-neutral-400">{title}</div>
      <div className={`mt-0.5 text-lg font-semibold tabular-nums ${danger ? "text-red-600" : ok ? "text-emerald-600" : "text-neutral-950"}`}>
        {value}
      </div>
    </div>
  );
}

function Info({
  label,
  value,
  mono,
}: {
  label: string;
  value?: string | number | null;
  mono?: boolean;
}) {
  return (
    <div>
      <div className="text-xs font-bold uppercase tracking-wide text-neutral-400">{label}</div>
      <div className={`mt-1 text-sm font-semibold text-neutral-800 ${mono ? "font-mono" : ""}`}>
        {value || "—"}
      </div>
    </div>
  );
}

function StatusPill({ status }: { status?: string | null }) {
  const s = String(status || "").toUpperCase();
  const label = statusLabel(s);

  if (["PAID", "COD_RECONCILIATION_PAID"].includes(s)) {
    return <span className="rounded-full bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">{label}</span>;
  }

  if (["CONFIRMED", "USER_CONFIRMED"].includes(s)) {
    return <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700">{label}</span>;
  }

  if (["SAVED", "BATCH_SAVED"].includes(s)) {
    return <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-bold text-neutral-700">{label}</span>;
  }

  if (["MISMATCH", "NOT_FOUND"].includes(s)) {
    return <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700">{label}</span>;
  }

  return <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-bold text-neutral-600">{label}</span>;
}

function statusLabel(status?: string | null) {
  const s = String(status || "").toUpperCase();

  const labels: Record<string, string> = {
    PAID: "Đã thanh toán",
    COD_RECONCILIATION_PAID: "Đã thanh toán",
    CONFIRMED: "Đã xác nhận",
    USER_CONFIRMED: "Đã xác nhận",
    SAVED: "Đã lưu",
    BATCH_SAVED: "Đã lưu",
    DRAFT: "Nháp",
    MATCHED: "Khớp",
    MATCHED_BY_PARTIAL_DELIVERY: "Khớp qua giao 1 phần",
    MISMATCH: "Lệch",
    NOT_FOUND: "Không tìm thấy",
  };

  return labels[s] || status || "—";
}

function getBusinessIssues(row: HistoryRow) {
  const issues = normalizeIssues(row.issues).filter((issue) => !ACTION_ISSUES.has(issue));
  return issues.filter((issue) => issue !== "MATCHED_BY_PARTIAL_DELIVERY");
}

function normalizeIssues(value: HistoryRow["issues"]) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item || "").trim()).filter(Boolean);
  }

  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function formatHistoryIssues(value: HistoryRow["issues"]) {
  const issues = normalizeIssues(value).filter((issue) => !ACTION_ISSUES.has(issue));

  if (!issues.length) return "Khớp";

  return (
    <div className="flex flex-wrap gap-1">
      {issues.map((issue) => (
        <span
          key={issue}
          className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800"
        >
          {ISSUE_LABELS[issue] || issue}
        </span>
      ))}
    </div>
  );
}

function isPaidRow(row: HistoryRow) {
  const status = String(row.actionStatus || row.reconciliationStatus || "").toUpperCase();
  return Boolean(row.paidAt) || ["PAID", "COD_RECONCILIATION_PAID"].includes(status);
}

function isConfirmedRow(row: HistoryRow) {
  const status = String(row.actionStatus || row.reconciliationStatus || "").toUpperCase();
  return Boolean(row.confirmedAt) || Boolean(row.paidAt) || ["CONFIRMED", "PAID", "USER_CONFIRMED", "COD_RECONCILIATION_PAID"].includes(status);
}

function formatGhnStatus(value?: string | null) {
  const raw = String(value || "").trim();
  const text = raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (!raw) return "—";
  if (
    text === "delivered" ||
    text.includes("giao thanh cong") ||
    text.includes("da giao") ||
    text.includes("delivery success") ||
    text.includes("completed")
  ) {
    return "Giao hàng thành công";
  }
  if (text.includes("giao hang khong thanh cong") || text.includes("failed")) {
    return "Giao hàng không thành công";
  }
  if (text.includes("return") || text.includes("hoan")) {
    return "Đang hoàn / đã hoàn";
  }

  return raw;
}

function formatDateTime(value?: string | Date | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
}

function formatNumber(value?: number | null) {
  return Number(value || 0).toLocaleString("vi-VN");
}

function money(value?: number | null) {
  return `${new Intl.NumberFormat("vi-VN").format(Number(value || 0))}đ`;
}
