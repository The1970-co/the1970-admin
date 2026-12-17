"use client";

import { apiFetch } from "@/lib/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import {
  findCustomerByPhone,
  getProductsForOrder,
  type OrderProduct,
} from "@/lib/create-order-api";
import {
  getCurrentUserFromStorage,
  getUserBranchIds,
  getWorkingBranchId,
  isOwnerUser,
} from "@/lib/current-user";

type PosLine = {
  productId?: string | null;
  variantId: string;
  sku: string;
  productName: string;
  color?: string;
  size?: string;
  price: number;
  stock: number;
  qty: number;
  imageUrl?: string;
};

type ReturnLine = {
  id: string;
  variantId?: string;
  sku?: string;
  productName?: string;
  color?: string;
  size?: string;
  price: number;
  orderedQty: number;
  returnQty: number;
};

type PaymentRow = {
  id: string;
  paymentSourceId: string;
  amount: string;
  qrAccountId?: string;
};

type PosPayosReceipt = {
  orderCode?: string; createdAt:string; branchName:string; customerPhone:string; note:string;
  subtotal:number; discount:number;
  items:Array<{sku:string;productName:string;color:string;size:string;qty:number;price:number}>;
  payments:Array<{sourceName:string;amount:number}>;
};
type PosPayosSession = {
  receipt?:PosPayosReceipt|null;
  code:number; branchId:string; amount:number; total:number; amountPaid:number; state:string;
  sourceName:string; customerName:string; itemCount:number; otherPayments:Array<{amount:number;sourceId:string}>;
  qrUrl:string|null; checkoutUrl:string|null; description:string|null; accountNumber:string; accountName:string;
  review:string|null; orderId:string|null; orderCode:string|null;
};
// Chime dành riêng cho khoản payOS đã nhận đủ; không dùng tiếng quét barcode.
function isVerifiedPosPayment(session: PosPayosSession | null): boolean {
  return !!session && session.state === "PAID" && Number.isSafeInteger(session.code) &&
    Number.isSafeInteger(session.amount) && session.amount > 0 && session.amountPaid === session.amount;
}
function posPayosSoundKey(code: number) {
  return `the1970.pos.payos.chime.v1.${code}`;
}
function playPosPaymentChime(ctx: AudioContext): boolean {
  if (ctx.state !== "running") return false;
  const start = ctx.currentTime + 0.025;
  // Hai nốt cao, ngắn, có attack/decay để tránh tiếng lách tách.
  [1046.5, 1318.51].forEach((frequency, index) => {
    const t = start + index * 0.21;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(frequency, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.18, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    osc.start(t);
    osc.stop(t + 0.18);
  });
  return true;
}
async function posPayosApi(path:string, body?:unknown) {

  const res=await apiFetch(`/orders/pos-payos/${path}`,{method:body===undefined?"GET":"POST",headers:{"Content-Type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)}),cache:"no-store"});
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data)throw new Error(Array.isArray(data?.message)?data.message.join(", "):data?.message||"Không kết nối được thanh toán payOS.");
  return data;
}

type PosPaymentRule = {
  id: string;
  branchId: string;
  kind: "amount" | "purchase_count" | "first_purchase" | "returning";
  operator: "gte" | "lte";
  threshold: number;
  paymentSourceId: string;
  qrAccountId: string;
  priority: number;
  enabled: boolean;
};

type PosBankAccount = {
  id: string;
  slot: number;
  label: string;
  bankCode: string;
  bankName?: string | null;
  accountNumber: string;
  accountName: string;
  isActive: boolean;
  sortOrder: number;
};

type VietQrBankOption = {
  bin: string;
  code: string;
  shortName: string;
  name: string;
  transferSupported?: number;
};

// Owner/Admin only. Credentials are write-only, never restored into form fields.
type PosChannelConfig = {bin:string;accountNumber:string;legacy:boolean};
function PosPayosChannelSettings({accounts,banks,onSaved}:{accounts:PosBankAccount[];banks:VietQrBankOption[];onSaved:()=>void}) {
  const [configured,setConfigured]=useState<PosChannelConfig[]>([]);
  const [ready,setReady]=useState(false);
  const [canAdd,setCanAdd]=useState(false);
  const [busy,setBusy]=useState(false);
  const [accountId,setAccountId]=useState("");
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const clientRef=useRef<HTMLInputElement>(null),apiRef=useRef<HTMLInputElement>(null),secretRef=useRef<HTMLInputElement>(null);
  const apply=(data:any)=>{setConfigured(Array.isArray(data?.configured)?data.configured:[]);setCanAdd(data?.canAdd===true);setReady(true);};
  const load=async()=>{setReady(false);setError("");try{apply(await posPayosApi("channels"));}catch(e:any){setError(e?.message||"Không đọc được cấu hình payOS.");}};
  useEffect(()=>{void load();},[]);
  const accountMeta=(a:PosBankAccount)=>({bin:resolveVietQrBankId(a,banks),accountNumber:String(a.accountNumber||"").replace(/\s/g,"")});
  const isLinked=(a:PosBankAccount)=>{const m=accountMeta(a);return configured.some(c=>c.bin===m.bin&&c.accountNumber===m.accountNumber);};
  const available=accounts.filter(a=>a.isActive&&!isLinked(a)&&/^\d{6}$/.test(accountMeta(a).bin));
  const save=async()=>{
    if(busy||!ready||!canAdd)return;
    const account=available.find(a=>String(a.id)===accountId);
    if(!account){setError("Chọn tài khoản QR chưa cấu hình payOS.");return;}
    const clientId=clientRef.current?.value.trim()||"",apiKey=apiRef.current?.value.trim()||"",checksumKey=secretRef.current?.value.trim()||"";
    if(!clientId||!apiKey||!checksumKey){setError("Nhập đủ 3 khóa của kênh payOS.");return;}
    setBusy(true);setError("");setMessage("");
    try{
      apply(await posPayosApi("channels",{qrAccountId:account.id,...accountMeta(account),clientId,apiKey,checksumKey}));
      setAccountId("");setMessage("Đã lưu kênh và đăng ký webhook. Thử tạo QR kiểm tra đúng ngân hàng và tài khoản nhận trước khi bán thật.");onSaved();
    }catch(e:any){setError(e?.message||"Không lưu được kênh payOS.");}
    finally{for(const ref of [clientRef,apiRef,secretRef])if(ref.current)ref.current.value="";setBusy(false);}
  };
  return <section className="mt-5 rounded-2xl border border-neutral-200 bg-neutral-50 p-4 space-y-3">
    <div className="flex items-center justify-between gap-2"><h3 className="font-bold">Xác nhận tự động payOS · nhiều tài khoản</h3><button type="button" disabled={busy} onClick={()=>void load()} className="rounded-lg border bg-white px-3 py-1 text-xs">Tải lại</button></div>
    <p className="text-xs text-neutral-600">Tài khoản nào có kênh payOS thì tự xác nhận khi chọn QR đó. Quy tắc chi nhánh và nguồn tiền bên dưới không thay đổi.</p>
    {ready? <div className="space-y-1">{accounts.map(a=><div key={a.id} className="flex justify-between gap-2 rounded-lg border bg-white p-2 text-xs"><span>{a.label} · {a.bankName||a.bankCode} · {a.accountNumber}</span><strong className={isLinked(a)?"text-emerald-700":"text-neutral-500"}>{isLinked(a)?"Đã cấu hình payOS":"VietQR thủ công"}</strong></div>)}</div>:<p className="text-xs text-neutral-500">{error?"Chưa tải được kênh.":"Đang tải kênh..."}</p>}
    {ready&&!canAdd?<p className="text-xs text-amber-700">Cần thêm PAYOS_POS_CONFIG_KEY (64 ký tự hex) ở Railway Backend để lưu kênh mới. Kênh cũ vẫn giữ nguyên.</p>:null}
    {ready&&canAdd&&available.length>0?<div className="grid gap-2">
      <label className="text-xs font-semibold">Tài khoản QR cần liên kết<select disabled={busy} value={accountId} onChange={e=>setAccountId(e.target.value)} className="mt-1 w-full rounded-lg border bg-white p-2 text-sm"><option value="">Chọn tài khoản</option>{available.map(a=><option key={a.id} value={a.id}>{a.label} · {a.bankName||a.bankCode} · {a.accountNumber}</option>)}</select></label>
      <label className="text-xs font-semibold">Client ID<input ref={clientRef} type="password" autoComplete="new-password" disabled={busy} className="mt-1 w-full rounded-lg border bg-white p-2 text-sm" /></label>
      <label className="text-xs font-semibold">API Key<input ref={apiRef} type="password" autoComplete="new-password" disabled={busy} className="mt-1 w-full rounded-lg border bg-white p-2 text-sm" /></label>
      <label className="text-xs font-semibold">Checksum Key<input ref={secretRef} type="password" autoComplete="new-password" disabled={busy} className="mt-1 w-full rounded-lg border bg-white p-2 text-sm" /></label>
      <button type="button" disabled={busy||!accountId} onClick={()=>void save()} className="rounded-lg bg-black px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">{busy?"Đang lưu...":"+ Liên kết & đăng ký webhook"}</button>
      <p className="text-xs text-neutral-500">Khóa chỉ nhập khi thêm mới, được mã hóa tại Backend. Không gửi khóa qua tin nhắn hoặc lưu trong trình duyệt. Chỉ dùng kênh mới dành riêng cho THE 1970: thao tác này sẽ đăng ký hoặc thay webhook của kênh đó. Tài khoản phải đúng với kênh trên payOS.</p>
    </div>:null}
    {ready&&canAdd&&!available.length?<p className="text-xs text-neutral-500">Thêm tài khoản ở Settings → QR chuyển khoản trước khi liên kết kênh mới.</p>:null}
    {message?<p role="status" className="text-xs text-emerald-700">{message}</p>:null}{error?<p role="alert" className="text-xs text-red-700">{error}</p>:null}
  </section>;
}

type BranchOption = {
  value: string;
  label: string;
  code?: string;
  isActive?: boolean;
};

type PromotionRow = {
  id: string;
  name: string;
  type: "PRODUCT_DISCOUNT" | "ORDER_DISCOUNT";
  status: "ACTIVE" | "INACTIVE";
  discountType: "PERCENT" | "FIXED_AMOUNT";
  discountValue: string | number;
  minOrderAmount?: string | number | null;
  branchId?: string | null;
  salesChannel?: string | null;
  startAt?: string | null;
  endAt?: string | null;
  products?: Array<{
    productId?: string | null;
    product?: { id?: string | null } | null;
  }>;
  priority?: number | string | null;
};

function isPromotionActiveForContext(
  promotion: PromotionRow,
  input: { branchId?: string | null; salesChannel?: string | null },
) {
  if (promotion.status !== "ACTIVE") return false;

  const now = Date.now();
  if (promotion.startAt && new Date(promotion.startAt).getTime() > now)
    return false;
  if (promotion.endAt && new Date(promotion.endAt).getTime() < now)
    return false;

  if (
    promotion.branchId &&
    input.branchId &&
    String(promotion.branchId) !== String(input.branchId)
  )
    return false;
  if (promotion.branchId && !input.branchId) return false;

  if (
    promotion.salesChannel &&
    input.salesChannel &&
    String(promotion.salesChannel).toUpperCase() !==
      String(input.salesChannel).toUpperCase()
  ) {
    return false;
  }
  if (promotion.salesChannel && !input.salesChannel) return false;

  return true;
}

function calculatePromotionDiscount(input: {
  promotions: PromotionRow[];
  lines: Array<{ productId?: string | null; price: number; qty: number }>;
  branchId?: string | null;
  salesChannel?: string | null;
}) {
  const subtotal = input.lines.reduce(
    (sum, line) => sum + Number(line.price || 0) * Number(line.qty || 0),
    0,
  );

  const workingLines = input.lines.map((line) => ({
    ...line,
    discountAmount: 0,
  }));

  let productDiscount = 0;
  let orderDiscount = 0;
  const appliedNames: string[] = [];
  const discountedProductIds = new Set<string>();
  const breakdown: Array<{
    id: string;
    name: string;
    type: "PRODUCT_DISCOUNT" | "ORDER_DISCOUNT";
    discountAmount: number;
  }> = [];

  const activePromotions = input.promotions
    .filter((promotion) => isPromotionActiveForContext(promotion, input))
    .sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0));

  for (const promotion of activePromotions) {
    if (promotion.type === "PRODUCT_DISCOUNT") {
      const productIds = new Set(
        (promotion.products || [])
          .map((row) => String(row.productId || row.product?.id || ""))
          .filter(Boolean),
      );

      let discountForPromotion = 0;

      for (const line of workingLines) {
        if (!line.productId || !productIds.has(String(line.productId)))
          continue;

        const qty = Math.max(1, Number(line.qty || 0));
        const alreadyDiscountedPerUnit = Number(line.discountAmount || 0) / qty;
        const base = Math.max(
          0,
          Number(line.price || 0) - alreadyDiscountedPerUnit,
        );
        const discountPerUnit =
          promotion.discountType === "PERCENT"
            ? (base * Number(promotion.discountValue || 0)) / 100
            : Number(promotion.discountValue || 0);

        const safeDiscount = Math.min(base, Math.max(0, discountPerUnit)) * qty;
        line.discountAmount += safeDiscount;
        discountForPromotion += safeDiscount;
        discountedProductIds.add(String(line.productId));
      }

      if (discountForPromotion > 0) {
        productDiscount += discountForPromotion;
        appliedNames.push(promotion.name);
        breakdown.push({
          id: promotion.id,
          name: promotion.name,
          type: promotion.type,
          discountAmount: discountForPromotion,
        });
      }
    }

    if (promotion.type === "ORDER_DISCOUNT") {
      const minOrderAmount = Number(promotion.minOrderAmount || 0);
      if (subtotal < minOrderAmount) continue;

      const orderBase = Math.max(0, subtotal - productDiscount - orderDiscount);
      const discount =
        promotion.discountType === "PERCENT"
          ? (orderBase * Number(promotion.discountValue || 0)) / 100
          : Number(promotion.discountValue || 0);

      const safeDiscount = Math.min(orderBase, Math.max(0, discount));
      if (safeDiscount > 0) {
        orderDiscount += safeDiscount;
        appliedNames.push(promotion.name);
        breakdown.push({
          id: promotion.id,
          name: promotion.name,
          type: promotion.type,
          discountAmount: safeDiscount,
        });
      }
    }
  }

  return {
    productDiscount,
    orderDiscount,
    totalDiscount: productDiscount + orderDiscount,
    appliedNames: Array.from(new Set(appliedNames)),
    discountedProductIds: Array.from(discountedProductIds),
    breakdown,
  };
}

type OrderTab = {
  id: string;
  name: string;
};

function currency(n: number) {
  return new Intl.NumberFormat("vi-VN").format(Number(n || 0)) + "đ";
}

function moneyNumber(value: string | number) {
  return Number(String(value || "0").replace(/[^\d]/g, "") || 0);
}

function formatMoneyInput(value: string | number) {
  const n = moneyNumber(value);
  if (!n) return "";
  return new Intl.NumberFormat("vi-VN").format(n);
}

function normalize(value: any) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function getPermissionKeysFromUser(user: any) {
  const keys = new Set<string>();

  if (isOwnerUser(user)) keys.add("*");

  if (Array.isArray(user?.permissions)) {
    user.permissions.forEach((key: any) => {
      const value = String(key || "").trim();
      if (value) keys.add(value);
    });
  }

  if (Array.isArray(user?.permissionKeys)) {
    user.permissionKeys.forEach((key: any) => {
      const value = String(key || "").trim();
      if (value) keys.add(value);
    });
  }

  if (Array.isArray(user?.branchPermissions)) {
    user.branchPermissions.forEach((row: any) => {
      if (Array.isArray(row?.permissionKeys)) {
        row.permissionKeys.forEach((key: any) => {
          const value = String(key || "").trim();
          if (value) keys.add(value);
        });
      }

      if (Array.isArray(row?.extraPermissionKeys)) {
        row.extraPermissionKeys.forEach((key: any) => {
          const value = String(key || "").trim();
          if (value) keys.add(value);
        });
      }

      if (Array.isArray(row?.deniedPermissionKeys)) {
        row.deniedPermissionKeys.forEach((key: any) => {
          const value = String(key || "").trim();
          if (value) keys.delete(value);
        });
      }
    });
  }

  return keys;
}

function userHasPermission(user: any, permission: string) {
  const keys = getPermissionKeysFromUser(user);
  return keys.has("*") || keys.has(permission);
}

function normalizeBankLookup(value: any) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

const VIETQR_BANK_BIN_FALLBACK: Record<string, string> = {
  agribank: "970405",
  vba: "970405",
  vietcombank: "970436",
  vcb: "970436",
  vietinbank: "970415",
  icb: "970415",
  bidv: "970418",
  mb: "970422",
  mbbank: "970422",
  techcombank: "970407",
  tcb: "970407",
  acb: "970416",
  vpbank: "970432",
  vpb: "970432",
  tpbank: "970423",
  tpb: "970423",
  sacombank: "970403",
  stb: "970403",
  hdbank: "970437",
  hdb: "970437",
  vib: "970441",
  shb: "970443",
  msb: "970426",
  ocb: "970448",
  lpbank: "970449",
  lpb: "970449",
};

function resolveVietQrBankId(
  account: PosBankAccount | undefined,
  banks: VietQrBankOption[],
) {
  if (!account) return "";

  const rawCode = String(account.bankCode || "").trim();
  if (/^\d{6}$/.test(rawCode)) return rawCode;

  const keys = [account.bankCode, account.bankName]
    .map(normalizeBankLookup)
    .filter(Boolean);

  const matched = banks.find((bank) => {
    const bankKeys = [bank.bin, bank.code, bank.shortName, bank.name]
      .map(normalizeBankLookup)
      .filter(Boolean);
    return keys.some((key) => bankKeys.includes(key));
  });

  if (matched?.bin) return String(matched.bin);

  for (const key of keys) {
    if (VIETQR_BANK_BIN_FALLBACK[key]) return VIETQR_BANK_BIN_FALLBACK[key];
  }

  return rawCode;
}

function buildSafeTransferNote(value: any) {
  return (
    String(value || "POS")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/gi, "d")
      .replace(/[^a-zA-Z0-9 ]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 25) || "POS"
  );
}

function normalizeColorImageKey(value?: string | null) {
  return String(value || "")
    .trim()
    .toUpperCase();
}

function resolveVariantImageUrl(product: any, variant: any) {
  const directVariantImage = String(
    variant?.imageUrl || variant?.image || variant?.image_url || "",
  ).trim();

  if (directVariantImage) return directVariantImage;

  const colorKey = normalizeColorImageKey(variant?.color);
  const colorImages =
    product?.colorImages || product?.imagesByColor || product?.colorImageMap || {};

  if (colorKey && colorImages && typeof colorImages === "object" && !Array.isArray(colorImages)) {
    const matched = Object.entries(colorImages).find(
      ([key, value]) => normalizeColorImageKey(key) === colorKey && String(value || "").trim(),
    );

    if (matched) return String(matched[1] || "").trim();
  }

  return String(
    product?.imageUrl || product?.image || product?.thumbnailUrl || "",
  ).trim();
}

function branchLabelFromAny(row: any) {
  return (
    row?.displayName ||
    row?.name ||
    row?.branchName ||
    row?.warehouseName ||
    row?.title ||
    row?.label ||
    row?.code ||
    "Chi nhánh"
  );
}

function buildStockNotice(input: {
  selectedBranchStock: number;
  totalStock: number;
  otherBranchStock: number;
}) {
  const selectedBranchStock = Number(input.selectedBranchStock || 0);
  const totalStock = Number(input.totalStock || 0);
  const otherBranchStock = Number(input.otherBranchStock || 0);

  if (totalStock <= 0) {
    return {
      text: "Hết hàng toàn hệ thống · vẫn cho phép bán âm kho",
      className: "text-red-600",
      badgeClassName: "border-red-200 bg-red-50 text-red-700",
    };
  }

  if (selectedBranchStock <= 0 && otherBranchStock > 0) {
    return {
      text: `Chi nhánh này hết hàng · còn ${otherBranchStock} ở chi nhánh khác`,
      className: "text-orange-600",
      badgeClassName: "border-orange-200 bg-orange-50 text-orange-700",
    };
  }

  if (selectedBranchStock < 0) {
    return {
      text: `Tồn chi nhánh đang âm ${Math.abs(selectedBranchStock)} · vẫn cho phép bán`,
      className: "text-red-600",
      badgeClassName: "border-red-200 bg-red-50 text-red-700",
    };
  }

  return null;
}

export default function PosPageClient() {
  const router = useRouter();

  useEffect(() => {
    const handleActiveBranchChanged = () => {
      window.location.reload();
    };

    window.addEventListener("the1970:active-branch-changed", handleActiveBranchChanged);
    return () => {
      window.removeEventListener("the1970:active-branch-changed", handleActiveBranchChanged);
    };
  }, []);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const customerSearchVersionRef = useRef(0);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const barcodeBufferRef = useRef("");
  const barcodeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastVariantAddRef = useRef<{ variantId: string; at: number } | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraScanning, setCameraScanning] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [products, setProducts] = useState<OrderProduct[]>([]);
  const [promotions, setPromotions] = useState<PromotionRow[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [lines, setLines] = useState<PosLine[]>([]);
  const [branchId, setBranchId] = useState("");
  const [branchOptions, setBranchOptions] = useState<BranchOption[]>([]);

  const [orderTabs, setOrderTabs] = useState<OrderTab[]>([
    { id: "1", name: "Đơn 1" },
  ]);
  const [activeTabId, setActiveTabId] = useState("1");

  const [paymentSources, setPaymentSources] = useState<any[]>([]);
  const [posBankAccounts, setPosBankAccounts] = useState<PosBankAccount[]>([]);
  // Default for a row without a rule or an explicit selection; never a second UI selector.
  const [selectedPosBankAccountId, setSelectedPosBankAccountId] = useState("");
  const [printQrOnBill, setPrintQrOnBill] = useState(true);
  const [posBankAccountsError, setPosBankAccountsError] = useState("");
  const [vietQrBanks, setVietQrBanks] = useState<VietQrBankOption[]>([]);
  const [paymentRows, setPaymentRows] = useState<PaymentRow[]>([
    { id: "pay-1", paymentSourceId: "", amount: "0" },
  ]);

  const [paymentRules, setPaymentRules] = useState<PosPaymentRule[]>([]);
  const [paymentSettingsOpen, setPaymentSettingsOpen] = useState(false);
  const [ruleBranch, setRuleBranch] = useState("");
  const [ruleKind, setRuleKind] = useState<PosPaymentRule["kind"]>("amount");
  const [ruleOperator, setRuleOperator] = useState<"gte" | "lte">("gte");
  const [ruleThreshold, setRuleThreshold] = useState("1500000");
  const [ruleSource, setRuleSource] = useState("");
  const [ruleQrAccount, setRuleQrAccount] = useState("");
  const [customerPurchaseCount, setCustomerPurchaseCount] = useState<number | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerSuggestions, setCustomerSuggestions] = useState<any[]>([]);
  const [customerSearching, setCustomerSearching] = useState(false);

  const [paidAmount, setPaidAmount] = useState("0");
  const [discount, setDiscount] = useState("0");
  type ServiceLine = { id: number; amount: string; note: string; rowId: string };
  const [services, setServices] = useState<ServiceLine[]>([]);
  const serviceId = useRef(0);
  const serviceOpen = services.length > 0;
  const clearService = () => setServices([]);
  const addService = () => {
    const id = ++serviceId.current;
    const rowId = paymentRows.length === 1 ? paymentRows[0].id : "";
    setServices(prev => [...prev, { id, amount: "", note: "", rowId }]);
  };
  const editService = (id: number, patch: Partial<ServiceLine>) =>
    setServices(prev => prev.map(item => item.id === id ? { ...item, ...patch } : item));
  useEffect(() => { if (!lines.length) clearService(); }, [lines.length]);
  useEffect(() => { clearService(); }, [branchId]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [lastPosOrder, setLastPosOrder] = useState<any | null>(null);
  const [printSourcePickerOpen, setPrintSourcePickerOpen] = useState(false);
  const [posPayosConfig,setPosPayosConfig]=useState<{enabled:boolean;sourceIds:string[];bankConfigured:boolean;qrAccounts:{id:string;bin:string;accountNumber:string}[]}>({enabled:false,sourceIds:[],bankConfigured:false,qrAccounts:[]});
  const [posPayosSession,setPosPayosSession]=useState<PosPayosSession|null>(null);
  const [posPayosBusy,setPosPayosBusy]=useState(false);
  const [posPayosLoading,setPosPayosLoading]=useState(true);
  const [posPayosConfigReady,setPosPayosConfigReady]=useState(false);
  const [posPayosError,setPosPayosError]=useState("");
  const posPayosLockRef=useRef(true);
  const posPayosActionRef=useRef(false);
  const autoFinalizedPosRef=useRef(new Set<number>());
  const posPayosVersionRef=useRef(0);
  const legacyPayRef=useRef(false);
  const posPayosAudioRef = useRef<AudioContext | null>(null);
  const posPayosSoundedRef = useRef(new Set<number>());
  const [posPayosAudioReady, setPosPayosAudioReady] = useState(false);
  const [posPayosAudioRevision, setPosPayosAudioRevision] = useState(0);
  const [posPayosSoundBlocked, setPosPayosSoundBlocked] = useState(false);

  // Safari/Chrome cần thao tác thật của người dùng để mở khóa âm thanh.
  // Giữ một AudioContext để khi polling trả PAID vẫn phát được tiếng chuông.
  const unlockPosPayosAudio = useCallback(async (retry = false) => {
    try {
      let ctx = posPayosAudioRef.current;
      if (!ctx || ctx.state === "closed") {
        const AudioCtor = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtor) return;
        ctx = new AudioCtor() as AudioContext;
        posPayosAudioRef.current = ctx;
      }
      const wasRunning = ctx.state === "running";
      if (!wasRunning) await ctx.resume();
      if (posPayosAudioRef.current !== ctx || ctx.state !== "running") return;
      setPosPayosAudioReady(true);
      if (!wasRunning || retry) setPosPayosAudioRevision(n => n + 1);
    } catch {
      setPosPayosAudioReady(false);
    }
  }, []);

  useEffect(() => {
    if (!posPayosConfig.enabled && !posPayosSession) return;
    const activate = () => { void unlockPosPayosAudio(); };
    window.addEventListener("pointerdown", activate, true);
    window.addEventListener("keydown", activate, true);
    return () => {
      window.removeEventListener("pointerdown", activate, true);
      window.removeEventListener("keydown", activate, true);
    };
  }, [posPayosConfig.enabled, !!posPayosSession, unlockPosPayosAudio]);
  useEffect(() => () => {
    const ctx = posPayosAudioRef.current;
    posPayosAudioRef.current = null;
    if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
  }, []);

  useEffect(() => {
    setPosPayosSoundBlocked(false);
    if (!isVerifiedPosPayment(posPayosSession) || !posPayosSession) return;
    const code = posPayosSession.code;
    const key = posPayosSoundKey(code);
    if (posPayosSoundedRef.current.has(code)) return;
    try {
      if (localStorage.getItem(key) === "1") {
        posPayosSoundedRef.current.add(code);
        return;
      }
    } catch { /* Trình duyệt chặn storage: vẫn chống lặp trong phiên hiện tại. */ }
    const ctx = posPayosAudioRef.current;
    try {
      if (!ctx || !playPosPaymentChime(ctx)) {
        setPosPayosSoundBlocked(true);
        return;
      }
      posPayosSoundedRef.current.add(code);
      try { localStorage.setItem(key, "1"); } catch {}
    } catch {
      setPosPayosSoundBlocked(true);
    }
  }, [posPayosSession?.code, posPayosSession?.state, posPayosSession?.amount, posPayosSession?.amountPaid, posPayosAudioRevision]);
  const loadPosPayos=async()=>{
    const version=++posPayosVersionRef.current;
    setPosPayosLoading(true);setPosPayosConfigReady(false);posPayosLockRef.current=true;
    try{const data=await posPayosApi("active");if(version!==posPayosVersionRef.current)return;
      setPosPayosConfig({enabled:data.enabled===true,sourceIds:Array.isArray(data.sourceIds)?data.sourceIds:[],bankConfigured:data.bankConfigured===true,qrAccounts:Array.isArray(data.qrAccounts)?data.qrAccounts:[]});setPosPayosConfigReady(true);setPosPayosSession(data.active||null);posPayosLockRef.current=Boolean(data.active);setPosPayosError("");
    }catch(err:any){if(version!==posPayosVersionRef.current)return;setPosPayosError(err?.message||"Chưa kiểm tra được phiên payOS.");/* Unknown configuration: never silently fall back to a manual paid order. */posPayosLockRef.current=true;}
    finally{if(version===posPayosVersionRef.current)setPosPayosLoading(false);}
  };
  useEffect(()=>{void loadPosPayos();return()=>{++posPayosVersionRef.current;};},[]);
  const activePosPayosCode=posPayosSession?.code;
  const activePosPayosState=posPayosSession?.state;
  useEffect(()=>{
    if(!activePosPayosCode||["PAID","COMPLETED","CLOSED","SAVED_PENDING_FINANCE"].includes(activePosPayosState||""))return;
    let stopped=false,running=false;
    const tick=async()=>{if(stopped||running||posPayosActionRef.current)return;running=true;const version=posPayosVersionRef.current;try{const result=await posPayosApi(`${activePosPayosCode}/status`);if(!stopped&&version===posPayosVersionRef.current){setPosPayosSession(result);setPosPayosError("");}}catch(err:any){if(!stopped&&version===posPayosVersionRef.current)setPosPayosError(err?.message||"Đang mất kết nối; chưa xác nhận được tiền.");}finally{running=false;}};
    const onFocus=()=>{void tick();};
    const onVisible=()=>{if(document.visibilityState==="visible")void tick();};
    window.addEventListener("focus",onFocus);document.addEventListener("visibilitychange",onVisible);
    const timer=setInterval(()=>void tick(),5000);void tick();return()=>{stopped=true;clearInterval(timer);window.removeEventListener("focus",onFocus);document.removeEventListener("visibilitychange",onVisible);};
  },[activePosPayosCode,activePosPayosState]);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoType, setPromoType] = useState<"amount" | "percent">("amount");
  const [promoValue, setPromoValue] = useState("");

  const [cashVoucherOpen, setCashVoucherOpen] = useState(false);
  const [voucherType, setVoucherType] = useState<"income" | "expense">(
    "income",
  );
  const [voucherAmount, setVoucherAmount] = useState("");
  const [voucherReason, setVoucherReason] = useState("");

  const [returnPickerOpen, setReturnPickerOpen] = useState(false);
  const [returnFormOpen, setReturnFormOpen] = useState(false);
  const [returnSearch, setReturnSearch] = useState("");
  const [returnOrders, setReturnOrders] = useState<any[]>([]);
  const [selectedReturnOrder, setSelectedReturnOrder] = useState<any | null>(
    null,
  );
  const [returnLines, setReturnLines] = useState<ReturnLine[]>([]);
  const [exchangeLines, setExchangeLines] = useState<PosLine[]>([]);
  const [returnNote, setReturnNote] = useState("");
  const [returnReceived, setReturnReceived] = useState(true);
  const [exchangeSearch, setExchangeSearch] = useState("");

  const currentUser =
    typeof window !== "undefined" ? getCurrentUserFromStorage() : null;
  const userBranchIds = currentUser ? getUserBranchIds(currentUser) : [];
  const canPickAll = isOwnerUser(currentUser);
  const canManagePosSettings = canPickAll || ["ADMIN", "OWNER", "SUPER_ADMIN"]
    .includes(String(currentUser?.role?.code || currentUser?.role?.name || currentUser?.role || "").toUpperCase());

  const [rulesLoading, setRulesLoading] = useState(true);
  const [rulesSaving, setRulesSaving] = useState(false);
  const [rulesError, setRulesError] = useState("");
  const rulesLoadVersionRef = useRef(0);

  const loadPaymentRules = async () => {
    const version = ++rulesLoadVersionRef.current;
    setRulesLoading(true);
    try {

      const res = await apiFetch(`/payment-sources/pos-rules`, {
        cache: "no-store",
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.message || "Không tải được cấu hình thanh toán POS.");
      if (version === rulesLoadVersionRef.current) {
        setPaymentRules(Array.isArray(payload) ? payload : []);
        setRulesError("");
      }
    } catch (error: any) {
      if (version === rulesLoadVersionRef.current) setRulesError(error?.message || "Lỗi tải cấu hình từ máy chủ.");
    } finally {
      if (version === rulesLoadVersionRef.current) setRulesLoading(false);
    }
  };

  useEffect(() => { void loadPaymentRules(); }, []);
  useEffect(() => { if (paymentSettingsOpen) void loadPaymentRules(); }, [paymentSettingsOpen]);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") void loadPaymentRules(); };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, []);

  const savePaymentRules = async (next: PosPaymentRule[]) => {
    if (!canManagePosSettings || rulesSaving) return;
    setRulesSaving(true);
    setRulesError("");
    try {

      const res = await apiFetch(`/payment-sources/pos-rules`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: next }),
      });
      const result = await res.json().catch(() => null);
      if (!res.ok) throw new Error(result?.message || "Lưu cấu hình POS thất bại.");
      setPaymentRules(Array.isArray(result) ? result : []);
    } catch (error: any) {
      setRulesError(error?.message || "Không lưu được cấu hình thanh toán.");
      setError(error?.message || "Lưu cấu hình thất bại.");
      await loadPaymentRules();
    } finally { setRulesSaving(false); }
  };

  const canEditPosManualDiscount =
    userHasPermission(currentUser, "promotions.price_policy.pos_discount_only") ||
    userHasPermission(currentUser, "promotions.price_policy.pos_discount_price") ||
    userHasPermission(currentUser, "promotions.price_policy.all_channels_discount_only") ||
    userHasPermission(currentUser, "promotions.price_policy.all_channels_discount_price");

  const canEditPosLinePrice =
    userHasPermission(currentUser, "promotions.price_policy.pos_discount_price") ||
    userHasPermission(currentUser, "promotions.price_policy.all_channels_discount_price");

  useEffect(() => {
    if (canEditPosManualDiscount) return;
    setDiscount("0");
    setPromoOpen(false);
    setPromoValue("");
  }, [canEditPosManualDiscount]);

  const subtotal = useMemo(
    () => lines.reduce((sum, line) => sum + line.price * line.qty, 0),
    [lines],
  );

  const discountNumber = moneyNumber(discount);
  const promotionPreview = useMemo(
    () =>
      calculatePromotionDiscount({
        promotions,
        lines,
        branchId,
        salesChannel: "POS",
      }),
    [promotions, lines, branchId],
  );
  const autoPromotionDiscount = promotionPreview.totalDiscount;
  const discountedProductIdSet = useMemo(
    () => new Set(promotionPreview.discountedProductIds || []),
    [promotionPreview.discountedProductIds],
  );
  const totalDiscountNumber = discountNumber + autoPromotionDiscount;
  const goodsDue = Math.max(0, subtotal - totalDiscountNumber);
  const extraAmount = services.reduce((total, item) => total + moneyNumber(item.amount), 0);
  const mustPay = goodsDue + extraAmount;
  const totalPaid = useMemo(
    () => paymentRows.reduce((sum, row) => sum + moneyNumber(row.amount), 0),
    [paymentRows],
  );
  const change = Math.max(0, totalPaid - mustPay);

  const currentBranchLabel =
    branchOptions.find((item) => item.value === branchId)?.label || branchId;

  useEffect(() => {
    const run = async () => {

      const candidates = [
        `/branches`,
        `/settings/branches`,
        `/warehouses`,
        `/settings/warehouses`,
      ];

      let rows: any[] = [];

      for (const url of candidates) {
        try {
          const res = await apiFetch(url, {
            headers: {
              "Content-Type": "application/json",

            },
            cache: "no-store",
          });

          if (!res.ok) continue;

          const json = await res.json();
          const list = Array.isArray(json)
            ? json
            : Array.isArray(json?.items)
              ? json.items
              : Array.isArray(json?.data)
                ? json.data
                : [];

          if (list.length) {
            rows = list;
            break;
          }
        } catch {
          continue;
        }
      }

      const mapped: BranchOption[] = rows
        .map((row: any) => ({
          value: String(
            row?.id ?? row?.branchId ?? row?.warehouseId ?? row?.code ?? "",
          ),
          label: branchLabelFromAny(row),
          code: row?.code ? String(row.code) : undefined,
          isActive: row?.isActive !== false,
        }))
        .filter((item) => item.value && item.isActive !== false);

      const filtered = canPickAll
        ? mapped
        : mapped.filter(
            (item) =>
              userBranchIds.includes(item.value) ||
              (item.code && userBranchIds.includes(item.code)),
          );

      setBranchOptions(filtered);

      setBranchId((prev) => {
        if (prev && filtered.some((item) => item.value === prev)) return prev;
        return filtered[0]?.value || "";
      });
    };

    void run();
  }, []);

  useEffect(() => {
    const run = async () => {
      try {
        const data = await getProductsForOrder();
        setProducts(data);
      } catch {
        setError("Không tải được sản phẩm.");
      }
    };

    void run();
  }, []);

  useEffect(() => {
    const run = async () => {
      try {

        const res = await apiFetch(`/promotions`, {
          headers: {
            "Content-Type": "application/json",

          },
          cache: "no-store",
        });

        if (!res.ok) return;

        const json = await res.json();
        const rows = Array.isArray(json)
          ? json
          : Array.isArray(json?.data)
            ? json.data
            : Array.isArray(json?.items)
              ? json.items
              : [];

        setPromotions(rows);
      } catch {
        setPromotions([]);
      }
    };

    void run();
  }, []);

  useEffect(() => {
    const run = async () => {
      try {

      const res = await apiFetch(`/payment-sources`, {
        headers: {
          "Content-Type": "application/json",

        },
        cache: "no-store",
      });

      if (!res.ok) return;

      const json = await res.json();
      const rows = Array.isArray(json)
        ? json
        : Array.isArray(json?.items)
          ? json.items
          : [];

      setPaymentSources(rows);
      } catch (err: any) {
        setError(err?.message || "Không tải được nguồn tiền POS.");
      }
    };

    void run();
  }, []);

  useEffect(() => {
    const run = async () => {
      try {
        const res = await fetch("https://api.vietqr.io/v2/banks", {
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = await res.json();
        const rows = Array.isArray(json?.data) ? json.data : [];
        setVietQrBanks(
          rows
            .map((item: any) => ({
              bin: String(item?.bin || "").trim(),
              code: String(item?.code || "").trim(),
              shortName: String(item?.shortName || item?.short_name || "").trim(),
              name: String(item?.name || "").trim(),
              transferSupported: Number(item?.transferSupported ?? item?.isTransfer ?? 0),
            }))
            .filter((item: VietQrBankOption) => item.bin),
        );
      } catch {
        // POS vẫn có map BIN fallback cho các ngân hàng phổ biến nếu VietQR bank list lỗi.
      }
    };

    void run();
  }, []);

  useEffect(() => {
    const run = async () => {
      try {

        const res = await apiFetch(`/orders/pos-bank-accounts`, {
          headers: {
            "Content-Type": "application/json",

          },
          cache: "no-store",
        });
        if (!res.ok) {
          let detail = "";
          try {
            const body = await res.json();
            detail = String(body?.message || body?.error || "").trim();
          } catch {}
          setPosBankAccounts([]);
          setSelectedPosBankAccountId("");
          setPosBankAccountsError(
            `Không tải được tài khoản QR (${res.status})${detail ? `: ${detail}` : ""}`,
          );
          return;
        }
        const json = await res.json();
        const rows = Array.isArray(json)
          ? json
          : Array.isArray(json?.items)
            ? json.items
            : [];

        // Tài khoản QR là cấu hình dùng chung toàn hệ thống.
        // Không lọc theo chi nhánh và cũng không ẩn các tài khoản cũ chỉ vì
        // trường isActive trước đây mặc định false. Chỉ loại bản ghi chưa nhập đủ dữ liệu.
        const configuredRows = rows
          .filter((item: any) =>
            String(item?.bankCode || "").trim() &&
            String(item?.accountNumber || "").trim() &&
            String(item?.accountName || "").trim(),
          )
          .sort((a: any, b: any) => Number(a?.sortOrder || a?.slot || 0) - Number(b?.sortOrder || b?.slot || 0));

        setPosBankAccountsError("");
        setPosBankAccounts(configuredRows);
        setSelectedPosBankAccountId((prev) =>
          prev && configuredRows.some((item: any) => String(item.id) === String(prev))
            ? prev
            : configuredRows[0]?.id
              ? String(configuredRows[0].id)
              : "",
        );
      } catch (err: any) {
        setPosBankAccounts([]);
        setSelectedPosBankAccountId("");
        setPosBankAccountsError(err?.message || "Không kết nối được API tài khoản QR.");
      }
    };

    void run();
  }, []);

  const visiblePaymentSources = useMemo(() => {
    return paymentSources.filter((s) => {
      if (s.isActive === false) return false;

      const sourceBranch =
        s.branchId ||
        s.branch?.id ||
        s.branchCode ||
        s.branch?.code ||
        s.branchName ||
        s.branch?.name ||
        s.warehouseId ||
        s.storeId ||
        s.branch ||
        "";

      if (
        !sourceBranch ||
        normalize(sourceBranch) === "tat ca" ||
        normalize(sourceBranch) === "all" ||
        normalize(sourceBranch) === "all branches"
      ) {
        return true;
      }

      return (
        String(sourceBranch) === String(branchId) ||
        normalize(sourceBranch) === normalize(currentBranchLabel)
      );
    });
  }, [paymentSources, branchId, currentBranchLabel]);

  useEffect(() => {
    const first = visiblePaymentSources[0];

    setPaymentRows((prev) => {
      const rows = prev.length
        ? prev
        : [{ id: `pay-${Date.now()}`, paymentSourceId: "", amount: "0" }];

      return rows.map((row, index) => {
        const stillValid = visiblePaymentSources.some(
          (source) => String(source.id) === String(row.paymentSourceId),
        );

        if (row.paymentSourceId && stillValid) return row;

        return {
          ...row,
          paymentSourceId: index === 0 && first?.id ? String(first.id) : "",
        };
      });
    });
  }, [visiblePaymentSources]);

  useEffect(() => {
    setPaidAmount(String(mustPay));
    setPaymentRows((prev) => {
      if (prev.length === 1) return [{ ...prev[0], amount: String(mustPay) }];
      let remaining = mustPay;
      return prev.map((row, i) => {
        const amount = i === prev.length - 1 ? remaining : Math.min(moneyNumber(row.amount), remaining);
        remaining -= amount;
        return { ...row, amount: String(Math.max(0, amount)) };
      });
    });
  }, [mustPay]);

  useEffect(() => {
    if (!branchId || !visiblePaymentSources.length || rulesLoading || rulesError) return;
    const matching = paymentRules.filter((rule) => {
      if (!rule.enabled || String(rule.branchId) !== String(branchId)) return false;
      const value = rule.kind === "amount" ? goodsDue : customerPurchaseCount;
      if (value === null && rule.kind !== "amount") return false;
      if (rule.kind === "first_purchase") return value === 0;
      if (rule.kind === "returning") return Number(value) > 0;
      return rule.operator === "gte" ? Number(value) >= rule.threshold : Number(value) <= rule.threshold;
    }).sort((a, b) => a.priority - b.priority);
    const match = matching.find((rule) => visiblePaymentSources.some((source) => String(source.id) === String(rule.paymentSourceId)));
    if (!match) return;
    setPaymentRows((prev) => {
      if (prev.length !== 1 || (prev[0].paymentSourceId === match.paymentSourceId && (!match.qrAccountId || prev[0].qrAccountId === match.qrAccountId))) return prev;
      return [{ ...prev[0], paymentSourceId: match.paymentSourceId, qrAccountId: match.qrAccountId || undefined }];
    });
  }, [branchId, goodsDue, customerPurchaseCount, paymentRules, visiblePaymentSources, rulesLoading, rulesError]);

  const allVariants = useMemo(() => {
    return products.flatMap((product) =>
      product.variants.map((variant: any) => {
        const branchStocks: Record<string, number> = variant.branchStocks || {};
        const totalStock = Object.values(branchStocks).reduce(
          (a, b) => a + Number(b || 0),
          0,
        );
        const selectedBranchStock = branchId
          ? Number(branchStocks[branchId] || 0)
          : totalStock;
        const otherBranchStock = Math.max(0, totalStock - selectedBranchStock);
        const stockNotice = buildStockNotice({
          selectedBranchStock,
          totalStock,
          otherBranchStock,
        });

        return {
          ...variant,
          productId: (product as any).id,
          productName: product.name,
          productCode:
            variant.productCode ||
            (product as any).sku ||
            (product as any).code ||
            (product as any).productCode ||
            (product as any).mainSku ||
            product.slug ||
            "",
          imageUrl: resolveVariantImageUrl(product, variant),
          stock: selectedBranchStock,
          selectedBranchStock,
          totalStock,
          otherBranchStock,
          stockNotice,
        };
      }),
    );
  }, [products, branchId]);

  const filteredVariants = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return [];

    return allVariants
      .filter((v: any) => {
        return (
          String(v.sku || "")
            .toLowerCase()
            .includes(q) ||
          String(v.productCode || "")
            .toLowerCase()
            .includes(q) ||
          String(v.productName || "")
            .toLowerCase()
            .includes(q) ||
          String(v.color || "")
            .toLowerCase()
            .includes(q) ||
          String(v.size || "")
            .toLowerCase()
            .includes(q)
        );
      })
      .slice(0, 20);
  }, [allVariants, productSearch]);

  const exchangeFilteredVariants = useMemo(() => {
    const q = exchangeSearch.trim().toLowerCase();
    if (!q) return [];

    return allVariants
      .filter((v: any) => {
        return (
          String(v.sku || "")
            .toLowerCase()
            .includes(q) ||
          String(v.productCode || "")
            .toLowerCase()
            .includes(q) ||
          String(v.productName || "")
            .toLowerCase()
            .includes(q) ||
          String(v.color || "")
            .toLowerCase()
            .includes(q) ||
          String(v.size || "")
            .toLowerCase()
            .includes(q)
        );
      })
      .slice(0, 20);
  }, [allVariants, exchangeSearch]);

  const playScanSound = () => {
    try {
      const ctx = new (
        window.AudioContext || (window as any).webkitAudioContext
      )();
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();

      oscillator.type = "sine";
      oscillator.frequency.value = 880;
      gain.gain.value = 0.08;

      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start();
      oscillator.stop(ctx.currentTime + 0.08);
    } catch {}
  };

  const addVariant = (variant: any) => {
    const variantId = String(variant?.id || "");
    const now = Date.now();
    const last = lastVariantAddRef.current;

    // Máy quét barcode thường bắn chuỗi + Enter rất nhanh.
    // Trước đây POS có thể ăn cùng lúc: auto-match, onKeyDown input và keydown window,
    // nên lần quét sau bị cộng nhảy 3-4 sản phẩm. Chặn trùng trong cùng một nhịp quét.
    if (variantId && last?.variantId === variantId && now - last.at < 350) {
      setProductSearch("");
      setTimeout(() => searchRef.current?.focus(), 0);
      return;
    }

    if (variantId) {
      lastVariantAddRef.current = { variantId, at: now };
    }

    setLines((prev) => {
      const existed = prev.find((line) => line.variantId === variant.id);

      if (existed) {
        return prev.map((line) =>
          line.variantId === variant.id ? { ...line, qty: line.qty + 1 } : line,
        );
      }

      return [
        ...prev,
        {
          productId: variant.productId || variant.product?.id || null,
          variantId: variant.id,
          sku: variant.sku,
          productName: variant.productName,
          color: variant.color,
          size: variant.size,
          price: Number(variant.price || 0),
          stock: Number(variant.stock || 0),
          qty: 1,
          imageUrl: variant.imageUrl,
          selectedBranchStock: Number(
            variant.selectedBranchStock ?? variant.stock ?? 0,
          ),
          totalStock: Number(variant.totalStock ?? variant.stock ?? 0),
          otherBranchStock: Number(variant.otherBranchStock ?? 0),
          stockNotice: variant.stockNotice || null,
        } as any,
      ];
    });

    setProductSearch("");
    setError("");
    setHighlightId(variant.id);
    playScanSound();

    setTimeout(() => setHighlightId(null), 650);
    setTimeout(() => searchRef.current?.focus(), 0);
  };

  // Không auto-add khi text search khớp đúng SKU nữa.
  // Máy quét barcode đã gửi Enter sau mã, nên chỉ add ở handler Enter để tránh nhảy số lượng nhiều lần.

  const addExchangeVariant = (variant: any) => {
    setExchangeLines((prev) => {
      const existed = prev.find((line) => line.variantId === variant.id);

      if (existed) {
        return prev.map((line) =>
          line.variantId === variant.id ? { ...line, qty: line.qty + 1 } : line,
        );
      }

      return [
        ...prev,
        {
          productId: variant.productId || variant.product?.id || null,
          variantId: variant.id,
          sku: variant.sku,
          productName: variant.productName,
          color: variant.color,
          size: variant.size,
          price: Number(variant.price || 0),
          stock: Number(variant.stock || 0),
          qty: 1,
          imageUrl: variant.imageUrl,
        },
      ];
    });

    setExchangeSearch("");
  };

  const updateQty = (variantId: string, qty: number) => {
    setLines((prev) =>
      prev.map((line) =>
        line.variantId === variantId
          ? { ...line, qty: Math.max(1, Number(qty || 1)) }
          : line,
      ),
    );
  };

  const updateExchangeQty = (variantId: string, qty: number) => {
    setExchangeLines((prev) =>
      prev.map((line) =>
        line.variantId === variantId
          ? { ...line, qty: Math.max(1, Number(qty || 1)) }
          : line,
      ),
    );
  };

  const removeLine = (variantId: string) => {
    setLines((prev) => prev.filter((line) => line.variantId !== variantId));
  };

  const removeExchangeLine = (variantId: string) => {
    setExchangeLines((prev) =>
      prev.filter((line) => line.variantId !== variantId),
    );
  };

  useEffect(() => {
    const phone = customerPhone.replace(/\D/g, "");
    if (phone.length < 9) { setCustomerPurchaseCount(null); return; }
    let cancelled = false;
    const handle = setTimeout(async () => {
      try {

        const res = await apiFetch(`/payment-sources/pos-customer-history?phone=${encodeURIComponent(phone)}`, {
            cache: "no-store",
        });
        const result = await res.json().catch(() => null);
        if (!res.ok) throw new Error("Không tra cứu được lịch sử khách hàng.");
        if (!cancelled) setCustomerPurchaseCount(Number(result?.completedOrderCount ?? 0));
      } catch { if (!cancelled) setCustomerPurchaseCount(null); }
    }, 350);
    return () => { cancelled = true; clearTimeout(handle); };
  }, [customerPhone]);

  const clearOrder = () => {
    clearService();
    setLines([]);
    setCustomerName("");
    setCustomerPhone("");
    setCustomerSuggestions([]);
    setCustomerPurchaseCount(null);
    setPaidAmount("0");
    setPaymentRows([
      {
        id: "pay-1",
        paymentSourceId: visiblePaymentSources[0]?.id
          ? String(visiblePaymentSources[0].id)
          : "",
        amount: "0",
      },
    ]);
    setDiscount("0");
    setNote("");
    setLastPosOrder(null);
    setError("");
  };

  const createNewTab = () => {
    clearOrder();

    const nextNumber = orderTabs.length + 1;
    const next = {
      id: String(Date.now()),
      name: `Đơn ${nextNumber}`,
    };

    setOrderTabs((prev) => [...prev, next]);
    setActiveTabId(next.id);
  };

  const handleCustomerPhoneChange = async (value: string) => {
    const version = ++customerSearchVersionRef.current;
    setCustomerPhone(value);
    setCustomerPurchaseCount(null);

    const phone = value.replace(/\D/g, "");
    if (phone.length < 3) {
      setCustomerSuggestions([]);
      return;
    }

    try {
      setCustomerSearching(true);
      const result: any = await findCustomerByPhone(phone);

      if (version !== customerSearchVersionRef.current) return;

      const rows = Array.isArray(result)
        ? result
        : Array.isArray(result?.items)
          ? result.items
          : Array.isArray(result?.data)
            ? result.data
            : result
              ? [result]
              : [];

      setCustomerSuggestions(rows.slice(0, 8));
    } finally {
      if (version === customerSearchVersionRef.current) {
        setCustomerSearching(false);
      }
    }
  };

  const searchReturnOrders = async () => {
    if (!returnSearch.trim()) return;

    const res = await apiFetch(
      `/orders?search=${encodeURIComponent(returnSearch)}&limit=20&status=COMPLETED`,
      {
        headers: {
          "Content-Type": "application/json",

        },
        cache: "no-store",
      },
    );

    if (!res.ok) {
      setError("Không tải được danh sách đơn.");
      return;
    }

    const json = await res.json();
    const rows = Array.isArray(json)
      ? json
      : Array.isArray(json?.items)
        ? json.items
        : Array.isArray(json?.data)
          ? json.data
          : [];

    setReturnOrders(rows);
  };

  const pickReturnOrder = async (order: any) => {

    const res = await apiFetch(`/orders/${order.id}`, {
      headers: {
        "Content-Type": "application/json",

      },
      cache: "no-store",
    });

    const rawDetail = res.ok ? await res.json() : order;
    const detail = rawDetail?.data || rawDetail?.order || rawDetail;

    const items =
      (Array.isArray(detail?.items) && detail.items) ||
      (Array.isArray(detail?.orderItems) && detail.orderItems) ||
      (Array.isArray(detail?.lines) && detail.lines) ||
      (Array.isArray(rawDetail?.items) && rawDetail.items) ||
      (Array.isArray(rawDetail?.orderItems) && rawDetail.orderItems) ||
      (Array.isArray(rawDetail?.lines) && rawDetail.lines) ||
      [];

    console.log("RETURN DETAIL RAW:", rawDetail);
    console.log("RETURN DETAIL:", detail);
    console.log("RETURN ITEMS:", items);

    const mappedReturnLines = items.map((item: any) => {
      const variant = item.variant || item.productVariant || {};
      const product = item.product || variant.product || {};
      const orderedQty = Number(
        item.qty || item.quantity || item.orderedQty || 1,
      );

      return {
        id: String(
          item.id || item.variantId || variant.id || crypto.randomUUID(),
        ),
        variantId: item.variantId || variant.id,
        sku: item.sku || variant.sku || "",
        productName:
          item.productName ||
          item.name ||
          product.name ||
          variant.productName ||
          "Sản phẩm",
        color: item.color || variant.color || "",
        size: item.size || variant.size || "",
        price: Number(
          item.price ||
            item.unitPrice ||
            item.salePrice ||
            item.finalPrice ||
            item.priceAtSale ||
            0,
        ),
        orderedQty,
        returnQty: orderedQty,
      };
    });
    customerSearchVersionRef.current++;

    setSelectedReturnOrder(detail);
    setReturnLines(mappedReturnLines);
    setExchangeLines([]);
    setReturnNote("");
    setReturnReceived(true);

    setCustomerName(
      detail.customerName ||
        detail.customer?.fullName ||
        detail.customer?.name ||
        customerName,
    );

    setCustomerPhone(
      detail.customerPhone || detail.customer?.phone || customerPhone,
    );
    setCustomerSuggestions([]);
    setCustomerSearching(false);

    setReturnPickerOpen(false);
    setReturnFormOpen(true);
  };

  const quickAmounts = useMemo(() => {
    const base = mustPay;
    const roundUp = Math.ceil(base / 100000) * 100000;
    return Array.from(
      new Set([base, roundUp, 500000, 1000000, 2000000]),
    ).filter((n) => n > 0);
  }, [mustPay]);

  // Keep payment allocation capped at the actual amount due. The edited row has
  // priority; subsequent rows get the remaining balance in sequence.
  const allocatePaymentRows = (rows: PaymentRow[], preferredId?: string, desired?: number) => {
    const target = Math.max(0, mustPay);
    const adjusted = rows.map((row) => ({ ...row }));
    if (!adjusted.length) return adjusted;
    const preferredIndex = preferredId ? adjusted.findIndex((row) => row.id === preferredId) : -1;
    if (preferredIndex >= 0) {
      const fixed = Math.min(target, Math.max(0, desired ?? 0));
      adjusted[preferredIndex].amount = String(fixed);
      let remaining = target - fixed;
      const others = adjusted.map((_, i) => i).filter((i) => i !== preferredIndex);
      others.forEach((i, j) => {
        const value = j === others.length - 1 ? remaining : Math.min(moneyNumber(adjusted[i].amount), remaining);
        adjusted[i].amount = String(value);
        remaining -= value;
      });
      // A single row must always cover the full payable amount.
      if (!others.length) adjusted[preferredIndex].amount = String(target);
      return adjusted;
    }
    let remaining = target;
    adjusted.forEach((row, i) => {
      const value = i === adjusted.length - 1 ? remaining : Math.min(moneyNumber(row.amount), remaining);
      row.amount = String(value);
      remaining -= value;
    });
    return adjusted;
  };

  const updatePaymentRow = (id: string, patch: Partial<PaymentRow>) => {
    setPaymentRows((prev) => {
      const rows = prev.map((row) => (row.id === id ? { ...row, ...patch } : row));
      return patch.amount !== undefined
        ? allocatePaymentRows(rows, id, moneyNumber(patch.amount))
        : rows;
    });
  };

  const addPaymentRow = () => {
    setPaymentRows((prev) => {
      const rows = [...prev, {
        id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        paymentSourceId: "",
        amount: "0",
      }];
      return allocatePaymentRows(rows);
    });
  };

  const removePaymentRow = (id: string) => {
    setPaymentRows((prev) => prev.length <= 1 ? prev : allocatePaymentRows(prev.filter((row) => row.id !== id)));
  };

  const addPaymentRule = () => {
    if (!canManagePosSettings) return;
    if (!ruleBranch || !ruleSource) {
      setError("Chọn chi nhánh và nguồn tiền cho quy tắc.");
      return;
    }
    const threshold = Math.max(0, moneyNumber(ruleThreshold));
    if ((ruleKind === "amount" || ruleKind === "purchase_count") && !threshold) {
      setError("Ngưỡng điều kiện phải lớn hơn 0.");
      return;
    }
    void savePaymentRules([...paymentRules, {
      id: `rule-${Date.now()}`, branchId: ruleBranch, kind: ruleKind,
      operator: ruleOperator, threshold, paymentSourceId: ruleSource,
      qrAccountId: ruleQrAccount, priority: paymentRules.length + 1, enabled: true,
    }]);
    setError("");
  };

  const quickActions = [
    {
      label: "Thêm dịch vụ",
      action: addService,
    },
    {
      label: "Chiết khấu đơn",
      action: () =>
        canEditPosManualDiscount
          ? setPromoOpen(true)
          : setError("Bạn chưa có quyền sửa chiết khấu tại quầy POS."),
    },
    {
      label: "Khuyến mãi",
      action: () =>
        canEditPosManualDiscount
          ? setPromoOpen(true)
          : setError("Bạn chưa có quyền áp dụng chiết khấu tại quầy POS."),
    },
    {
      label: "Đổi quà",
      action: () => setError("Tính năng đổi quà sẽ làm sau."),
    },
    {
      label: "Đổi giá bán hàng",
      action: () =>
        canEditPosLinePrice
          ? setError("Tính năng đổi giá POS sẽ làm sau.")
          : setError("Bạn chưa có quyền sửa giá bán tại quầy POS."),
    },
    { label: "Phiếu thu/chi", action: () => setCashVoucherOpen(true) },
    {
      label: "Thông tin khách hàng",
      action: () => setError("Nhập SĐT để tìm khách hàng."),
    },
    { label: "Xoá toàn bộ", action: clearOrder },
    {
      label: "Đổi trả hàng",
      action: () => {
        setReturnSearch("");
        setReturnOrders([]);
        setReturnPickerOpen(true);
      },
    },
    { label: "Xem danh sách đơn", action: () => router.push("/orders") },
    ...(canManagePosSettings ? [{ label: "Cài đặt thanh toán POS", action: () => { setRuleBranch(branchId); setPaymentSettingsOpen(true); } }] : []),
    {
      label: "Tất cả thao tác",
      action: () => setError("Menu thao tác nâng cao sẽ làm sau."),
    },
  ];

  const stopCameraScan = () => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }

    setCameraScanning(false);
    setCameraOpen(false);
  };

  const startCameraScan = async () => {
    try {
      setError("");
      setCameraOpen(true);
      setCameraScanning(true);

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });

      cameraStreamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const BarcodeDetectorClass = (window as any).BarcodeDetector;

      if (!BarcodeDetectorClass) {
        setError(
          "Trình duyệt này chưa hỗ trợ camera scan. Dùng máy quét barcode hoặc nhập SKU.",
        );
        return;
      }

      const detector = new BarcodeDetectorClass({
        formats: [
          "qr_code",
          "code_128",
          "code_39",
          "ean_13",
          "ean_8",
          "upc_a",
          "upc_e",
        ],
      });

      const scanLoop = async () => {
        if (!videoRef.current || !cameraStreamRef.current) return;

        try {
          const codes = await detector.detect(videoRef.current);
          const rawValue = codes?.[0]?.rawValue;

          if (rawValue) {
            const code = String(rawValue).trim().toLowerCase();
            const found = allVariants.find(
              (v: any) =>
                String(v.sku || "").toLowerCase() === code ||
                String(v.productCode || "").toLowerCase() === code,
            );

            if (found) {
              addVariant(found);
              stopCameraScan();
              return;
            }

            setProductSearch(rawValue);
          }
        } catch {}

        requestAnimationFrame(scanLoop);
      };

      requestAnimationFrame(scanLoop);
    } catch {
      setCameraScanning(false);
      setError("Không mở được camera. Kiểm tra quyền camera của trình duyệt.");
    }
  };

  useEffect(() => {
    if (!products.length) return;

    try {
      localStorage.setItem(
        "the1970_pos_products_cache",
        JSON.stringify(products),
      );
      setOfflineReady(true);
    } catch {
      setOfflineReady(false);
    }
  }, [products]);

  useEffect(() => {
    if (products.length) return;

    try {
      const cached = localStorage.getItem("the1970_pos_products_cache");
      if (!cached) return;
      const rows = JSON.parse(cached);
      if (Array.isArray(rows) && rows.length) {
        setProducts(rows);
        setOfflineReady(true);
      }
    } catch {
      setOfflineReady(false);
    }
  }, [products.length]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if(posPayosLockRef.current || posPayosActionRef.current) { if(e.key==="F1"||e.key==="F2")e.preventDefault(); return; }
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT";

      if (e.key === "F1") {
        e.preventDefault();
        requestPayAndPrint();
        return;
      }

      if (e.key === "F2") {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }

      if (e.key === "Escape") {
        if (cameraOpen) {
          e.preventDefault();
          stopCameraScan();
          return;
        }
        if (returnFormOpen) {
          e.preventDefault();
          setReturnFormOpen(false);
          return;
        }
        if (returnPickerOpen) {
          e.preventDefault();
          setReturnPickerOpen(false);
          return;
        }
      }

      if (e.key === "Enter" && document.activeElement === searchRef.current) {
        // Input search tự xử lý Enter. Không cho window xử lý lần nữa.
        e.preventDefault();
        return;
      }

      // Khi đang gõ trong input/select/textarea thì không gom buffer barcode ở window.
      // Như vậy scanner đang focus ô SKU sẽ chỉ đi qua onKeyDown của chính input.
      if (isTyping) return;

      if (e.key.length === 1) {
        barcodeBufferRef.current += e.key;

        if (barcodeTimerRef.current) clearTimeout(barcodeTimerRef.current);

        barcodeTimerRef.current = setTimeout(() => {
          const code = barcodeBufferRef.current.trim().toLowerCase();
          barcodeBufferRef.current = "";

          if (code.length < 4) return;

          const found = allVariants.find(
            (v: any) =>
              String(v.sku || "").toLowerCase() === code ||
              String(v.productCode || "").toLowerCase() === code,
          );

          if (found) addVariant(found);
          else setProductSearch(code);
        }, 90);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    allVariants,
    filteredVariants,
    cameraOpen,
    returnPickerOpen,
    returnFormOpen,
    lines,
    branchId,
    paymentRows,
    selectedPosBankAccountId,
    printQrOnBill,
    posBankAccounts,
    paymentSources,
    visiblePaymentSources,
    vietQrBanks,
    totalPaid,
    discountNumber,
    note,
    customerName,
    customerPhone,
    posPayosConfig,
    posPayosLoading,
    posPayosConfigReady,
    posPayosBusy,
    saving,
    mustPay, services, extraAmount, goodsDue,
    autoPromotionDiscount,
    unlockPosPayosAudio,
  ]);

  useEffect(() => {
    return () => stopCameraScan();
  }, []);

  const handlePrintReceipt = (
    order?: any | null,
    preparedWindow?: Window | null,
    sourceRowId?: string,
    verifiedPos = false,
  ) => {
    if (!verifiedPos && routePosPayos(true)) { if (preparedWindow && !preparedWindow.closed) preparedWindow.close(); return; }
    if(!verifiedPos&&posPayosLockRef.current){if(preparedWindow&&!preparedWindow.closed)preparedWindow.close();setError("Đang có phiên payOS. Không in mã QR thủ công để tránh thu trùng tiền.");return;}
    const receiptLines: PosLine[] = verifiedPos && Array.isArray(order?.items) ? order.items.map((i:any)=>({variantId:String(i.variantId||""),sku:String(i.sku||""),productName:String(i.productName||""),color:i.color,size:i.size,price:Number(i.unitPrice||0),stock:0,qty:Number(i.qty||0)})) : lines;

    if (!receiptLines.length) {
      setError("Chưa có sản phẩm để in hoá đơn.");
      if (preparedWindow && !preparedWindow.closed) preparedWindow.close();
      return;
    }

    const printWindow =
      preparedWindow && !preparedWindow.closed
        ? preparedWindow
        : window.open("", "_blank", "width=420,height=720");

    if (!printWindow) {
      setError(
        "Trình duyệt đang chặn cửa sổ in. Hãy bật pop-up cho trang POS.",
      );
      return;
    }

    const escapeHtml = (value: any) =>
      String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");

    const orderCode =
      order?.orderCode ||
      order?.code ||
      order?.id ||
      lastPosOrder?.orderCode ||
      lastPosOrder?.code ||
      "POS";
    const paid = verifiedPos ? (Array.isArray(order?.payments)?order.payments.reduce((n:number,p:any)=>n+(p.status==="PAID"?Number(p.amount||0):0),0):0) : totalPaid;
    const printTime = new Date().toLocaleString("vi-VN");
    const printedSource = !extraAmount && printQrOnBill && !verifiedPos
      ? (sourceRowId ? printableQrRows.find(row => row.id === sourceRowId) : (printableQrRows.length === 1 ? printableQrRows[0] : undefined))
      : undefined;
    const printedSourceName = printedSource
      ? visiblePaymentSources.find((source) => String(source.id) === String(printedSource.paymentSourceId))
      : undefined;
    const selectedBankAccount = printedSource ? getPaymentQrAccount(printedSource) : undefined;
    const qrAmount = Math.max(0, Math.round(printedSource ? moneyNumber(printedSource.amount) : mustPay));
    const transferNote = buildSafeTransferNote(orderCode);
    const vietQrBankId = resolveVietQrBankId(selectedBankAccount, vietQrBanks);
    const rawBankAlias = String(
      selectedBankAccount?.bankName || selectedBankAccount?.bankCode || "",
    )
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "");
    const qrImageUrl = selectedBankAccount && vietQrBankId
      ? `https://img.vietqr.io/image/${encodeURIComponent(vietQrBankId)}-${encodeURIComponent(selectedBankAccount.accountNumber)}-qr_only.png?amount=${qrAmount}&addInfo=${encodeURIComponent(transferNote)}`
      : "";
    const qrFallbackUrl = selectedBankAccount && rawBankAlias && rawBankAlias !== String(vietQrBankId).toLowerCase()
      ? `https://img.vietqr.io/image/${encodeURIComponent(rawBankAlias)}-${encodeURIComponent(selectedBankAccount.accountNumber)}-qr_only.png?amount=${qrAmount}&addInfo=${encodeURIComponent(transferNote)}`
      : "";
    const qrHtml = printQrOnBill && !verifiedPos && selectedBankAccount
      ? `
        <div class="line"></div>
        <div class="qr-block center">
          <div class="qr-title">QUÉT MÃ CHUYỂN KHOẢN${printedSourceName ? ` — ${escapeHtml(printedSourceName.name || printedSourceName.label || printedSourceName.displayName || "Nguồn tiền")}` : ""}</div>
          ${qrImageUrl
            ? `<img id="payment-qr-image" class="qr-image" src="${escapeHtml(qrImageUrl)}" data-fallback-src="${escapeHtml(qrFallbackUrl)}" alt="QR chuyển khoản" />
               <div id="payment-qr-error" class="qr-error" style="display:none;">Không tải được mã QR. Kiểm tra mã ngân hàng/BIN trong Settings.</div>`
            : `<div class="qr-error">Chưa xác định được mã ngân hàng VietQR/BIN.</div>`}
          <div class="qr-bank"><strong>${escapeHtml(selectedBankAccount.bankName || selectedBankAccount.bankCode)}</strong></div>
          <div>${escapeHtml(selectedBankAccount.accountNumber)}</div>
          <div>${escapeHtml(selectedBankAccount.accountName)}</div>
          <div class="muted qr-note">Số tiền: ${currency(qrAmount)} · Nội dung: ${escapeHtml(transferNote)}</div>
        </div>`
      : "";
    const paymentSourceNames = verifiedPos ? (Array.isArray(order?.payments)?order.payments.map((p:any)=>`${escapeHtml(p.paymentSource?.name||p.sourceName||p.method||"Nguồn tiền")}: ${currency(Number(p.amount||0))}`).join("<br />"):"") : paymentRows
      .filter((row) => moneyNumber(row.amount) > 0)
      .map((row) => {
        const source = visiblePaymentSources.find(
          (item) => String(item.id) === String(row.paymentSourceId),
        );
        return `${source?.name || source?.label || source?.displayName || "Nguồn tiền"}: ${currency(
          moneyNumber(row.amount),
        )}`;
      })
      .join("<br />");

    const rowsHtml = receiptLines
      .map(
        (line, index) => `
        <tr>
          <td>${index + 1}</td>
          <td>
            <strong>${escapeHtml(line.productName)}</strong><br />
            <span>${escapeHtml(line.sku)} · ${escapeHtml(line.color || "-")} / ${escapeHtml(line.size || "-")}</span>
          </td>
          <td class="right">${line.qty}</td>
          <td class="right">${currency(line.price)}</td>
          <td class="right"><strong>${currency(line.price * line.qty)}</strong></td>
        </tr>`,
      )
      .join("");

    printWindow.document.open();
    printWindow.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>In hoá đơn ${escapeHtml(orderCode)}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; background: #fff; color: #111; font-family: Arial, sans-serif; font-size: 12px; }
    .receipt { width: 80mm; margin: 0 auto; padding: 10px; }
    .center { text-align: center; }
    .muted { color: #666; }
    .title { font-size: 18px; font-weight: 800; letter-spacing: .3px; }
    .line { border-top: 1px dashed #999; margin: 10px 0; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; border-bottom: 1px solid #ddd; padding: 6px 3px; font-size: 11px; }
    td { border-bottom: 1px dashed #ddd; padding: 6px 3px; vertical-align: top; }
    td span { color: #666; font-size: 11px; }
    .right { text-align: right; white-space: nowrap; }
    .summary-row { display: flex; justify-content: space-between; gap: 10px; margin: 5px 0; }
    .total { font-size: 16px; font-weight: 800; }
    .qr-block { break-inside: avoid; page-break-inside: avoid; padding: 2px 0 4px; }
    .qr-title { font-size: 12px; font-weight: 800; margin-bottom: 5px; }
    .qr-image { width: 38mm; height: 38mm; object-fit: contain; display: block; margin: 4px auto; }
    .qr-bank { margin-top: 3px; }
    .qr-note { font-size: 10px; margin-top: 4px; }
    .qr-error { margin: 8px 0; padding: 6px; border: 1px dashed #999; font-size: 10px; color: #666; }
    @media print {
      @page { size: 80mm auto; margin: 0; }
      body { width: 80mm; }
      .receipt { width: 80mm; padding: 8px; }
    }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="center">
      <div class="title">THE 1970</div>
      <div class="muted">Hoá đơn bán hàng POS</div>
    </div>

    <div class="line"></div>
    <div>Mã đơn: <strong>${escapeHtml(orderCode)}</strong></div>
    <div>Thời gian: ${escapeHtml(printTime)}</div>
    <div>Chi nhánh: ${escapeHtml(verifiedPos ? (branchOptions.find(b=>b.value===order?.branchId)?.label||order?.branchId||"") : currentBranchLabel)}</div>
    <div>Khách hàng: ${escapeHtml(verifiedPos ? order?.customerName||"Khách POS" : customerName.trim() || "Khách POS")}</div>
    <div>SĐT: ${escapeHtml(verifiedPos ? order?.customerPhone||"-" : customerPhone.trim() || "-")}</div>

    <div class="line"></div>
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Sản phẩm</th>
          <th class="right">SL</th>
          <th class="right">Giá</th>
          <th class="right">Tiền</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>

    <div class="line"></div>
    <div class="summary-row"><span>Tổng tiền</span><strong>${currency(verifiedPos?Number(order?.totalAmount||0):subtotal)}</strong></div>
    <div class="summary-row"><span>Giảm giá</span><strong>-${currency(verifiedPos?Number(order?.discountAmount||0):totalDiscountNumber)}</strong></div>
    ${!verifiedPos && extraAmount ? `<div class="summary-row"><span>Tiền hàng sau giảm</span><strong>${currency(goodsDue)}</strong></div>${services.map((item,i) => `<div class="summary-row"><span>Dịch vụ ${i+1} · ${escapeHtml(item.note.trim())}</span><strong>+${currency(moneyNumber(item.amount))}</strong></div>`).join("")}<div class="summary-row"><span>Tổng dịch vụ</span><strong>${currency(extraAmount)}</strong></div>` : ""}
    <div class="summary-row total"><span>${!verifiedPos && extraAmount ? "Tổng thực thu" : "Phải trả"}</span><strong>${currency(verifiedPos?Number(order?.finalAmount||0):mustPay)}</strong></div>
    <div class="summary-row"><span>Đã thanh toán</span><strong>${currency(paid)}</strong></div>
    ${printedSource && selectedBankAccount ? `<div class="summary-row"><span>Khoản thanh toán in QR</span><strong>${currency(qrAmount)}</strong></div>` : ""}
    <div class="summary-row"><span>Tiền thừa</span><strong>${currency(verifiedPos?0:change)}</strong></div>
    <div class="line"></div>
    <div><strong>Nguồn tiền</strong></div>
    <div>${paymentSourceNames || "-"}</div>
    ${qrHtml}
    ${verifiedPos ? `<div class="line"></div><div>Đã xác nhận chuyển khoản qua payOS.</div>` : note.trim() ? `<div class="line"></div><div><strong>Ghi chú:</strong> ${escapeHtml(note.trim())}</div>` : ""}
    <div class="line"></div>
    <div class="center muted">Cảm ơn quý khách!</div>
  </div>
  <script>
    function waitForPrintImage(img) {
      return new Promise(function(resolve) {
        var fallback = img.getAttribute("data-fallback-src") || "";
        var triedFallback = false;

        function finish(ok) {
          if (!ok && img.id === "payment-qr-image") {
            img.style.display = "none";
            var errorBox = document.getElementById("payment-qr-error");
            if (errorBox) errorBox.style.display = "block";
          }
          resolve();
        }

        function useFallbackOrFinish() {
          if (!triedFallback && fallback) {
            triedFallback = true;
            img.onload = function() { finish(true); };
            img.onerror = function() { finish(false); };
            img.src = fallback;
            return;
          }
          finish(false);
        }

        if (img.complete) {
          if (img.naturalWidth > 0) {
            finish(true);
          } else {
            useFallbackOrFinish();
          }
          return;
        }

        img.onload = function() { finish(true); };
        img.onerror = useFallbackOrFinish;
      });
    }

    window.onload = function() {
      var images = Array.prototype.slice.call(document.images || []);
      Promise.all(images.map(waitForPrintImage)).then(function() {
        window.focus();
        window.print();
        setTimeout(function() { window.close(); }, 500);
      });
    };
  </script>
</body>
</html>`);
    printWindow.document.close();
    setError("");
  };

  const activePrintSources = paymentRows.filter(
    (row) => row.paymentSourceId && moneyNumber(row.amount) > 0,
  );

  // Keep the same eligible ledger types as the server (all non-CASH/non-COD sources).
  // The QR account is selected per payment row in the single lower panel.
  const isQrPaymentSource = (row:PaymentRow) => {
    const source = paymentSources.find(s => String(s.id) === String(row.paymentSourceId));
    return !!source && source.isActive !== false && !["CASH", "COD"].includes(String(source.type || "").trim().toUpperCase());
  };
  const qrPaymentRows = activePrintSources.filter(isQrPaymentSource);
  const effectiveQrAccountId = (row:PaymentRow) => isQrPaymentSource(row) ? String(row.qrAccountId ?? selectedPosBankAccountId) : "";
  const getPaymentQrAccount = (row:PaymentRow) => posBankAccounts.find(a => String(a.id) === effectiveQrAccountId(row));
  const printableQrRows = qrPaymentRows.filter(row => !!getPaymentQrAccount(row));
  const isPosPayosSource = (row:PaymentRow) => isQrPaymentSource(row) && posPayosConfig.enabled && posPayosConfig.sourceIds.includes(row.paymentSourceId);
  const paymentQrMeta = (row:PaymentRow) => {
    const account=getPaymentQrAccount(row);
    return {qrAccountId:account?String(account.id):"",qrBankBin:resolveVietQrBankId(account,vietQrBanks),qrAccountNumber:String(account?.accountNumber||"").replace(/\s/g,"")};
  };
  const isPosPayosRow = (row:PaymentRow) => {
    if(!isPosPayosSource(row)||!posPayosConfig.bankConfigured)return false;
    const meta=paymentQrMeta(row);
    return posPayosConfig.qrAccounts.some(a=>a.id===meta.qrAccountId&&a.bin===meta.qrBankBin&&a.accountNumber===meta.qrAccountNumber);
  };
  const eligiblePosPayosRows = activePrintSources.filter(isPosPayosRow);
  const selectedQrPayosCandidates = qrPaymentRows.filter(row => isPosPayosSource(row) && Boolean(effectiveQrAccountId(row)));
  const posPayosRoutingError = selectedQrPayosCandidates.length>0 && !posPayosConfig.bankConfigured
    ? "Chưa cấu hình kênh nhận tiền payOS POS. Kiểm tra Cài đặt thanh toán POS hoặc Railway."
    : selectedQrPayosCandidates.some(row=>!getPaymentQrAccount(row)||!/^\d{6}$/.test(paymentQrMeta(row).qrBankBin))
      ? "Chọn tài khoản QR có mã ngân hàng hợp lệ cho nguồn chuyển khoản."
      : "";

  // All checkout/print paths must route configured transfers through payOS.
  // A single QR intent can be combined with cash or non-payOS sources.
  const routePosPayos = (autoPrint: boolean): boolean => {
    if (!posPayosConfigReady || posPayosLoading || posPayosLockRef.current || posPayosActionRef.current) return true;
    if (posPayosRoutingError) {setError(posPayosRoutingError);return true;}
    if (serviceOpen && eligiblePosPayosRows.length) {
      setError("Khoản thu riêng chưa hỗ trợ QR payOS tự động."); return true;
    }
    if (eligiblePosPayosRows.length === 0) return false;
    if (eligiblePosPayosRows.length > 1) {
      setError("Mỗi đơn chỉ dùng một khoản QR payOS. Gộp các khoản chuyển khoản payOS vào một nguồn tiền.");
      return true;
    }
    setPrintSourcePickerOpen(false);
    void startPosPayos(eligiblePosPayosRows[0], autoPrint);
    return true;
  };

  const requestPayAndPrint = () => {
    if (saving || legacyPayRef.current || posPayosLockRef.current || posPayosActionRef.current) return;
    if (routePosPayos(true)) return;
    if (!serviceOpen && printQrOnBill && printableQrRows.length > 1) {
      setPrintSourcePickerOpen(true);
      return;
    }
    void handlePay(printQrOnBill ? printableQrRows[0]?.id : undefined);
  };

  const handlePay = async (printSourceRowId?: string) => {
    if(legacyPayRef.current||posPayosLockRef.current||posPayosActionRef.current)return;
    if (routePosPayos(true)) return;
    if (!branchId) {
      setError("Chưa có chi nhánh.");
      return;
    }

    if (!lines.length) {
      setError("Chưa có sản phẩm trong đơn.");
      return;
    }

    if (!customerPhone.trim() && !customerName.trim()) {
      setError("Cần nhập SĐT hoặc tên khách hàng trước khi thanh toán.");
      return;
    }

    const rawValidPayments = paymentRows
      .map((row) => ({
        paymentSourceId: row.paymentSourceId,
        amount: moneyNumber(row.amount),
        ...paymentQrMeta(row),
      }))
      .filter((row) => row.paymentSourceId && row.amount > 0);

    if (!rawValidPayments.length) {
      setError("Chưa nhập nguồn tiền thanh toán.");
      return;
    }

    if (rawValidPayments.reduce((sum, row) => sum + row.amount, 0) !== mustPay) {
      setError("Tổng các nguồn tiền phải đúng bằng số khách phải trả.");
      return;
    }

    const fundedRows = paymentRows.filter(row => row.paymentSourceId && moneyNumber(row.amount) > 0);
    const balances = rawValidPayments.map(row => row.amount);
    const servicePayload: Array<{amount:number; note:string; index:number; sourceId:string}> = [];
    for (const [i,item] of services.entries()) {
      const amount = moneyNumber(item.amount);
      const index = paymentRows.length === 1 ? 0 : fundedRows.findIndex(row => row.id === item.rowId);
      if (!amount || !item.note.trim() || !goodsDue || index < 0) {
        setError(`Dịch vụ ${i+1}: nhập số tiền, ghi chú và chọn nguồn đã nhận tiền. Đơn cần có tiền hàng sau giảm.`);
        return;
      }
      if (balances[index] < amount) {
        setError(`Dịch vụ ${i+1}: tổng dịch vụ vượt số tiền đã phân bổ cho nguồn này.`);
        return;
      }
      balances[index] -= amount;
      servicePayload.push({amount, note:item.note.trim(), index, sourceId:fundedRows[index].paymentSourceId});
    }

    let remainingToCollect = mustPay;
    const validPayments = rawValidPayments
      .map((row) => {
        const amount = Math.min(row.amount, remainingToCollect);
        remainingToCollect = Math.max(0, remainingToCollect - amount);
        return { ...row, amount };
      })
      .filter((row) => row.amount > 0);

    let printWindow: Window | null = null;

    try {
      legacyPayRef.current=true;
      setSaving(true);
      setError("");
      setSuccessMessage("");

      printWindow = window.open("", "_blank", "width=420,height=720");

      const payload = {
        salesChannel: "POS" as any,
        isPosSale: true,
        branchId,
        customerName: customerName.trim() || "Khách POS",
        customerPhone: customerPhone.trim() || "",
        note: [
          "Đơn POS bán tại quầy",
          note.trim() ? `Ghi chú: ${note.trim()}` : "",
          discountNumber ? `Giảm giá POS nhập tay: ${discountNumber}` : "",
          autoPromotionDiscount
            ? `Khuyến mại tự động: ${autoPromotionDiscount}`
            : "",
        ]
          .filter(Boolean)
          .join(" | "),
        mode: "approve" as any,
        discountAmount: discountNumber,
        payments: validPayments,
        ...(serviceOpen ? { posService: servicePayload } : {}),
        paymentSourceId: validPayments[0]?.paymentSourceId || "",
        paidAmount: validPayments.reduce((sum, row) => sum + row.amount, 0),
        paymentNote: "Thanh toán POS",
        items: lines.map((line) => ({
          variantId: line.variantId,
          qty: Number(line.qty),
        })),
      };

      const posPayStartedAt = performance.now();

      const res = await apiFetch(`/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",

        },
        body: JSON.stringify(payload),
      });

      const created = await res.json().catch(() => null);

      console.log(
        "[POS PAY] /orders request ms:",
        Math.round(performance.now() - posPayStartedAt),
      );

      if (!res.ok) {
        throw new Error(created?.message || "Thanh toán thất bại.");
      }

      const createdOrder = created?.data || created?.order || created;
      setLastPosOrder(createdOrder);
      handlePrintReceipt(createdOrder, printWindow, printSourceRowId);
      setSuccessMessage("Tạo đơn POS thành công. Đã gửi lệnh in hoá đơn...");

      setTimeout(() => {
        router.push(
          `/orders/${encodeURIComponent(createdOrder.id)}?created=1&pos=1`,
        );
      }, 500);
    } catch (err: any) {
      if (printWindow && !printWindow.closed) printWindow.close();
      setError(err?.message || "Thanh toán thất bại.");
    } finally {
      legacyPayRef.current=false;
      setSaving(false);
    }
  };

  const startPosPayos=async(row:PaymentRow,autoPrint=false)=>{
    if(saving||legacyPayRef.current||posPayosLockRef.current||posPayosActionRef.current)return;
    if(!branchId||!lines.length||(!customerName.trim()&&!customerPhone.trim())){setError("Cần đủ chi nhánh, sản phẩm và thông tin khách hàng.");return;}
    const valid=paymentRows.filter(r=>r.paymentSourceId&&moneyNumber(r.amount)>0);
    if (posPayosRoutingError) {setError(posPayosRoutingError);return;}
    if (!isPosPayosRow(row)||valid.filter(isPosPayosRow).length !== 1) {setError("Mỗi đơn chỉ dùng một khoản QR payOS. Hãy gộp khoản chuyển khoản.");return;}
    const paymentIndex=valid.findIndex(r=>r.id===row.id);
    if(paymentIndex<0||valid.reduce((n,r)=>n+moneyNumber(r.amount),0)!==mustPay){setError("Tổng nguồn tiền phải bằng số tiền khách phải trả.");return;}
    const qrAccountId=effectiveQrAccountId(row);
    if(!qrAccountId){setError("Chọn tài khoản QR đã liên kết payOS.");return;}
    void unlockPosPayosAudio();
    const payload={branchId,customerName:customerName.trim()||"Khách POS",customerPhone:customerPhone.trim(),note:["Đơn POS bán tại quầy",note.trim()?`Ghi chú: ${note.trim()}`:"",discountNumber?`Giảm giá POS nhập tay: ${discountNumber}`:"",autoPromotionDiscount?`Khuyến mại tự động: ${autoPromotionDiscount}`:""].filter(Boolean).join(" | "),discountAmount:discountNumber,payments:valid.map(r=>({paymentSourceId:r.paymentSourceId,amount:moneyNumber(r.amount),...paymentQrMeta(r)})),items:lines.map(l=>({variantId:l.variantId,qty:Number(l.qty)}))};
    const printWindow = autoPrint ? window.open("", "_blank", "width=420,height=640") : null;
    posPayosActionRef.current=true;posPayosLockRef.current=true;++posPayosVersionRef.current;setPosPayosBusy(true);setError("");setPosPayosError("");
    try {
      const result=await posPayosApi("start",{order:payload,paymentIndex,qrAccountId});
      setPosPayosSession(result);
      // Remember the print choice for this intent only; the QR on screen stays active.
      try { localStorage.setItem(`the1970.pos.payos.printQr.${result.code}`, printQrOnBill ? "1" : "0"); } catch {}
      if(autoPrint && result.state==="PENDING" && result.qrUrl) {
        if (printWindow && !printWindow.closed) printPosPayosQr(result, printWindow, printQrOnBill);
        else setPosPayosError("Trình duyệt chặn cửa sổ in. Bấm In lại bill QR để in lại cùng mã.");
      } else if(printWindow && !printWindow.closed) printWindow.close();
    } catch(err:any){if(printWindow&&!printWindow.closed)printWindow.close();setError(err?.message||"Không tạo được QR payOS.");await loadPosPayos();}
    finally{posPayosActionRef.current=false;setPosPayosBusy(false);}
  };
  const printPosPayosQr=(session:PosPayosSession|null=posPayosSession,preparedWindow?:Window|null,includeQr?:boolean)=>{
    if(!session||session.state!=="PENDING"||!session.qrUrl||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(session.qrUrl)){if(preparedWindow&&!preparedWindow.closed)preparedWindow.close();return;}
    void unlockPosPayosAudio();
    const w=preparedWindow&&!preparedWindow.closed?preparedWindow:window.open("","_blank","width=420,height=640");
    if(!w){setPosPayosError("Trình duyệt chặn cửa sổ in. Hãy bật pop-up.");return;}
    const esc=(v:any)=>String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
    let shouldPrintQr = includeQr ?? printQrOnBill;
    if (includeQr === undefined) { try { const stored = localStorage.getItem(`the1970.pos.payos.printQr.${session.code}`); if (stored === "0" || stored === "1") shouldPrintQr = stored === "1"; } catch {} }
    const receipt=session.receipt;
    if(!receipt||!Array.isArray(receipt.items)||!receipt.items.length){w.close();setPosPayosError("Phiên QR cũ chưa có dữ liệu bill đầy đủ. Khách có thể quét QR trên màn hình; không tạo yêu cầu mới.");return;}
    const rows=receipt.items.map((line,index)=>`<tr><td>${index+1}</td><td><strong>${esc(line.productName)}</strong><br/><span>${esc(line.sku)} · ${esc(line.color||"-")} / ${esc(line.size||"-")}</span></td><td class="right">${line.qty}</td><td class="right">${currency(line.price)}</td><td class="right"><strong>${currency(line.price*line.qty)}</strong></td></tr>`).join("");
    const sources=receipt.payments.map(p=>`${esc(p.sourceName)}: ${currency(p.amount)}`).join("<br/>");
    w.document.open();w.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>In bill POS ${esc(receipt.orderCode||session.code)}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; background: #fff; color: #111; font-family: Arial, sans-serif; font-size: 12px; }
    .receipt { width: 80mm; margin: 0 auto; padding: 10px; }
    .center { text-align: center; }
    .muted { color: #666; }
    .title { font-size: 18px; font-weight: 800; letter-spacing: .3px; }
    .line { border-top: 1px dashed #999; margin: 10px 0; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; border-bottom: 1px solid #ddd; padding: 6px 3px; font-size: 11px; }
    td { border-bottom: 1px dashed #ddd; padding: 6px 3px; vertical-align: top; }
    td span { color: #666; font-size: 11px; }
    .right { text-align: right; white-space: nowrap; }
    .summary-row { display: flex; justify-content: space-between; gap: 10px; margin: 5px 0; }
    .total { font-size: 16px; font-weight: 800; }
    .qr-block { break-inside: avoid; page-break-inside: avoid; padding: 2px 0 4px; }
    .qr-title { font-size: 12px; font-weight: 800; margin-bottom: 5px; }
    .qr-image { width: 38mm; height: 38mm; object-fit: contain; display: block; margin: 4px auto; }
    .qr-bank { margin-top: 3px; }
    .qr-note { font-size: 10px; margin-top: 4px; }
    .qr-error { margin: 8px 0; padding: 6px; border: 1px dashed #999; font-size: 10px; color: #666; }
    @media print {
      @page { size: 80mm auto; margin: 0; }
      body { width: 80mm; }
      .receipt { width: 80mm; padding: 8px; }
    }
  </style>
</head><body><div class="receipt"><div class="center"><div class="title">THE 1970</div><div class="muted">Hoá đơn bán hàng POS · Chờ thanh toán</div></div>
<div class="line"></div><div>Mã đơn: <strong>${esc(receipt.orderCode||session.code)}</strong></div><div>Thời gian: ${esc(new Date(receipt.createdAt).toLocaleString("vi-VN"))}</div><div>Chi nhánh: ${esc(receipt.branchName)}</div><div>Khách hàng: ${esc(session.customerName||"Khách POS")}</div><div>SĐT: ${esc(receipt.customerPhone||"-")}</div>
<div class="line"></div><table><thead><tr><th>#</th><th>Sản phẩm</th><th class="right">SL</th><th class="right">Giá</th><th class="right">Tiền</th></tr></thead><tbody>${rows}</tbody></table>
<div class="line"></div><div class="summary-row"><span>Tổng tiền</span><strong>${currency(receipt.subtotal)}</strong></div><div class="summary-row"><span>Giảm giá</span><strong>-${currency(receipt.discount)}</strong></div><div class="summary-row total"><span>Phải trả</span><strong>${currency(session.total)}</strong></div><div class="summary-row"><span>Chuyển khoản chờ xác nhận</span><strong>${currency(session.amount)}</strong></div><div class="summary-row"><span>Đã nhận qua payOS</span><strong>${currency(session.amountPaid)}</strong></div>
<div class="line"></div><div><strong>Nguồn tiền dự kiến</strong></div><div>${sources}</div>${shouldPrintQr ? `<div class="line"></div><div class="qr-block center"><div class="qr-title">QUÉT MÃ CHUYỂN KHOẢN — ${esc(session.sourceName)}</div><img id="payment-qr-image" class="qr-image" src="${esc(session.qrUrl)}" alt="QR payOS"><div class="qr-bank"><strong>${esc(session.accountName)}</strong></div><div>${esc(session.accountNumber)}</div><div class="muted qr-note">Số tiền: ${currency(session.amount)} · Nội dung: ${esc(session.description||session.code)}</div><div class="muted qr-note">Quét một lần, chờ nhân viên xác nhận trên POS.</div></div>` : `<div class="line"></div><div class="center muted">Thanh toán qua mã QR trên màn hình POS.</div>`}<div class="line"></div><div class="center muted">Cảm ơn quý khách!</div></div>
<script>window.onload=function(){var img=document.getElementById('payment-qr-image');if(${shouldPrintQr ? 'true' : 'false'} && (!img||!img.naturalWidth)){document.body.textContent='Không tải được QR. Vui lòng in lại cùng mã trên POS.';return;}window.focus();window.print();setTimeout(function(){try{window.opener&&window.opener.focus()}catch(e){}window.close()},500);};</script></body></html>`);w.document.close();
  };
  const posPayosAction=async(action:"retry"|"cancel"|"finalize"|"ack")=>{
    const session=posPayosSession;if(!session||posPayosActionRef.current)return;
    posPayosActionRef.current=true;++posPayosVersionRef.current;setPosPayosBusy(true);setPosPayosError("");
    try{
      if(action==="finalize"){
        const result=await posPayosApi(`${session.code}/finalize`,{});const order=result?.data||result?.order||result;
        if(!order?.id)throw new Error("Chưa xác định được đơn đã lưu. Kiểm tra lại phiên, không thanh toán lần nữa.");
        setLastPosOrder(order);setPosPayosSession({...session,state:"COMPLETED",orderId:order.id,orderCode:order.orderCode});
        // Bill đầy đủ đã được in trước khi nhận tiền; không in lần hai.
        // Keep the verified payment visible, including the newly assigned order code.
        // Chỉ đóng thông báo khi nhân viên xác nhận.
        posPayosLockRef.current=true;
      }else if(action==="ack"){
        await posPayosApi(`${session.code}/ack`,{});setPosPayosSession(null);posPayosLockRef.current=Boolean(session.orderId);
        if(session.orderId){clearOrder();posPayosLockRef.current=false;setSuccessMessage("Đã hoàn tất đơn POS.");void getProductsForOrder().then(data=>{if(Array.isArray(data))setProducts(data);}).catch(()=>{});}
      }else{
        const result=await posPayosApi(`${session.code}/${action}`,{});setPosPayosSession(result);
      }
    }catch(err:any){setPosPayosError(err?.message||"Không thực hiện được. Không yêu cầu khách chuyển tiền lại.");try{const result=await posPayosApi(`${session.code}/status`);setPosPayosSession(result);}catch{/* preserve the last known state */}}
    finally{posPayosActionRef.current=false;setPosPayosBusy(false);}
  };

  // Toàn bộ tiền đến từ payOS: tự lưu đơn sau khi đã xác minh đủ tiền.
  // Thanh toán hỗn hợp vẫn yêu cầu nhân viên xác nhận các khoản ngoài payOS.
  useEffect(()=>{
    const session=posPayosSession;
    if(!session||posPayosActionRef.current||posPayosBusy||autoFinalizedPosRef.current.has(session.code))return;
    const resumeSaved = session.state === "SAVED_PENDING_FINANCE" && !!session.orderId && session.amount > 0 && session.amountPaid === session.amount;
    if(!resumeSaved && (!isVerifiedPosPayment(session)||session.otherPayments.length))return;
    autoFinalizedPosRef.current.add(session.code);
    void posPayosAction("finalize");
  },[posPayosSession?.code,posPayosSession?.state,posPayosSession?.amountPaid,posPayosBusy]);

  return (
    <div className="h-[calc(100vh-145px)] overflow-hidden rounded-[28px] border border-neutral-200 bg-[#f5f5f3] shadow-sm">
      <div className="grid h-full min-h-0 grid-rows-[minmax(0,1fr)] grid-cols-[minmax(0,1fr)_390px] overflow-hidden">
        <main className="flex min-h-0 min-w-0 flex-col overflow-hidden">
          <div className="shrink-0 border-b border-neutral-200 bg-white px-3 py-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  ref={searchRef}
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;

                    e.preventDefault();
                    e.stopPropagation();

                    if (filteredVariants[0]) {
                      addVariant(filteredVariants[0]);
                    }
                  }}
                  placeholder="Thêm sản phẩm vào đơn / quét SKU..."
                  className="h-12 w-full rounded-[20px] border border-neutral-300 bg-white px-5 text-[15px] font-medium text-neutral-900 outline-none transition focus:border-neutral-900 focus:ring-4 focus:ring-neutral-100"
                  autoFocus
                />

                {filteredVariants.length ? (
                  <div className="absolute left-0 right-0 top-12 z-30 max-h-96 overflow-auto rounded-2xl border border-neutral-200 bg-white text-neutral-900 shadow-2xl">
                    {filteredVariants.map((variant: any) => (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => addVariant(variant)}
                        className="flex w-full items-center justify-between gap-3 border-b border-neutral-100 px-4 py-3 text-left hover:bg-neutral-50"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-neutral-100">
                            {variant.imageUrl ? (
                              <img
                                {...productThumbnailProps(variant.imageUrl, 240)}
                                alt={variant.productName || variant.sku || "Sản phẩm"}
                                className="h-full w-full object-cover"
                              />
                            ) : null}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold">{variant.sku}</div>
                          <div className="text-sm text-neutral-500">
                            {variant.productName} · {variant.color} /{" "}
                            {variant.size}
                          </div>
                          {variant.stockNotice ? (
                            <div
                              className={`mt-1 text-xs font-bold ${variant.stockNotice.className}`}
                            >
                              {variant.stockNotice.text}
                            </div>
                          ) : null}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="font-semibold">
                            {currency(variant.price)}
                          </div>
                          <div className="text-xs text-neutral-500">
                            Tồn CN{" "}
                            {variant.selectedBranchStock ?? variant.stock}
                          </div>
                          {Number(variant.totalStock || 0) !==
                          Number(
                            variant.selectedBranchStock ?? variant.stock,
                          ) ? (
                            <div className="text-[11px] text-neutral-400">
                              Tổng {variant.totalStock}
                            </div>
                          ) : null}
                        </div>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              {canPickAll ? (
                <select
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="h-10 rounded-2xl border border-neutral-300 bg-white px-4 text-sm text-neutral-900"
                >
                  {branchOptions.map((branch) => (
                    <option key={branch.value} value={branch.value}>
                      {branch.label}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="flex h-10 items-center rounded-2xl border border-neutral-300 bg-white px-4 text-sm font-semibold">
                  {currentBranchLabel}
                </div>
              )}

              <div className="rounded-2xl border border-neutral-300 bg-white px-4 py-2 text-sm font-semibold">
                {orderTabs.find((tab) => tab.id === activeTabId)?.name ||
                  "Đơn 1"}
              </div>

              <button
                type="button"
                onClick={createNewTab}
                className="h-10 w-10 rounded-2xl bg-neutral-950 text-xl font-semibold text-white"
                title="Tạo tab đơn mới"
              >
                +
              </button>

              <button
                type="button"
                onClick={startCameraScan}
                className="h-10 rounded-2xl border border-neutral-300 bg-white px-4 text-sm font-semibold text-neutral-700 hover:bg-neutral-50"
                title="Scan bằng camera"
              >
                Camera
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-auto bg-white">
            <div className="grid grid-cols-[48px_64px_120px_1fr_100px_110px_120px_40px] border-b border-neutral-200 bg-neutral-50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">
              <div>STT</div>
              <div>Ảnh</div>
              <div>Mã SKU</div>
              <div>Tên sản phẩm</div>
              <div>SL</div>
              <div>Đơn giá</div>
              <div>Thành tiền</div>
              <div />
            </div>

            {!lines.length ? (
              <div className="flex h-full min-h-[360px] items-center justify-center text-sm text-neutral-400">
                Đơn hàng của bạn chưa có sản phẩm nào
              </div>
            ) : (
              lines.map((line, index) => (
                <div
                  key={line.variantId}
                  className={`grid grid-cols-[48px_64px_120px_1fr_100px_110px_120px_40px] items-center border-b border-neutral-100 px-4 py-2 text-sm transition ${
                    highlightId === line.variantId
                      ? "bg-amber-100"
                      : "hover:bg-neutral-50"
                  }`}
                >
                  <div className="text-neutral-500">{index + 1}</div>

                  <div>
                    {line.imageUrl ? (
                      <img
                        {...productThumbnailProps(line.imageUrl, 240)}
                        alt=""
                        className="h-10 w-10 rounded-xl object-cover"
                      />
                    ) : (
                      <div className="h-10 w-10 rounded-xl bg-neutral-100" />
                    )}
                  </div>

                  <div className="font-semibold">{line.sku}</div>

                  <div>
                    <div className="flex items-center gap-2">
                      <div className="font-medium">{line.productName}</div>
                      {line.productId &&
                      discountedProductIdSet.has(String(line.productId)) ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          Đang KM
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-1 text-xs text-neutral-500">
                      {line.color || "—"} / {line.size || "—"} · Tồn CN{" "}
                      {line.stock}
                    </div>
                    {(line as any).stockNotice ? (
                      <div
                        className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[11px] font-black ${(line as any).stockNotice.badgeClassName}`}
                      >
                        {(line as any).stockNotice.text}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex h-9 w-[90px] items-center rounded-xl border border-neutral-200">
                    <button
                      type="button"
                      onClick={() => updateQty(line.variantId, line.qty - 1)}
                      className="h-9 w-7 text-neutral-500"
                    >
                      -
                    </button>
                    <input
                      value={line.qty}
                      onChange={(e) =>
                        updateQty(line.variantId, Number(e.target.value || 1))
                      }
                      className="h-9 w-8 text-center outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => updateQty(line.variantId, line.qty + 1)}
                      className="h-9 w-7 text-neutral-500"
                    >
                      +
                    </button>
                  </div>

                  <div>{currency(line.price)}</div>

                  <div className="font-semibold">
                    {currency(line.price * line.qty)}
                  </div>

                  <button
                    type="button"
                    onClick={() => removeLine(line.variantId)}
                    className="h-8 w-8 rounded-xl text-neutral-400 hover:bg-red-50 hover:text-red-600"
                  >
                    ×
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="shrink-0 border-t border-neutral-200 bg-white p-3">
            <div className="grid grid-cols-5 gap-3">
              {quickActions.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.action}
                  className="h-11 rounded-2xl bg-neutral-100 px-3 text-[13px] font-semibold text-neutral-700 hover:bg-neutral-200"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </main>

        <aside aria-label="Thanh toán POS" style={{display:"flex", flexDirection:"column", minHeight:0, height:"100%"}}
          className="min-w-0 border-l border-neutral-200 bg-white tabular-nums">
          <div tabIndex={0} role="region" aria-label="Chi tiết thanh toán"
            style={{minHeight:0, flex:"1 1 0%", overflowY:"auto", overscrollBehaviorY:"contain", scrollPaddingBlock:12}}
            className="px-4 py-3 outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-blue-200">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <div className="text-lg font-semibold">Thanh toán POS</div>
              <div className="mt-1 text-xs text-neutral-500">
                Kênh bán: POS tại quầy
              </div>
            </div>

            <div className="flex items-center gap-2">
              {offlineReady ? (
                <div className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  Offline ready
                </div>
              ) : null}
              <div className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold text-neutral-600">
                F1
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="relative">
              <input
                value={customerPhone}
                onChange={(e) => void handleCustomerPhoneChange(e.target.value)}
                placeholder="SĐT khách hàng (F4)"
                className="h-9 w-full rounded-xl border border-neutral-200 px-4 text-sm outline-none focus:border-black"
              />

              {customerSuggestions.length > 0 ? (
                <div className="absolute left-0 right-0 top-11 z-20 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xl">
                  {customerSuggestions.map((customer) => (
                    <button
                      key={customer.id || customer.phone}
                      type="button"
                      onClick={() => {
                        customerSearchVersionRef.current++;
                        setCustomerName(
                          customer.fullName || customer.name || "",
                        );
                        setCustomerPhone(customer.phone || "");
                        setCustomerSuggestions([]);
                        setCustomerSearching(false);
                      }}
                      className="block w-full border-b border-neutral-100 px-4 py-3 text-left text-sm hover:bg-neutral-50"
                    >
                      <div className="font-semibold">
                        {customer.fullName || customer.name || "Khách hàng"}
                      </div>
                      <div className="text-xs text-neutral-500">
                        {customer.phone}
                      </div>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <input
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder={
                customerSearching ? "Đang tìm khách..." : "Tên khách hàng"
              }
              className="h-9 w-full rounded-xl border border-neutral-200 px-4 text-sm outline-none focus:border-black"
            />

          </div>

          <div className="my-3 border-t border-neutral-100" />

          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span>Tổng tiền ({lines.length} SP)</span>
              <strong>{currency(subtotal)}</strong>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span>Chiết khấu nhập tay</span>
              <input
                value={formatMoneyInput(discount)}
                disabled={!canEditPosManualDiscount}
                title={
                  canEditPosManualDiscount
                    ? "Được phép nhập chiết khấu POS"
                    : "Bạn chưa có quyền sửa chiết khấu tại quầy POS"
                }
                onChange={(e) => {
                  if (!canEditPosManualDiscount) return;
                  setDiscount(String(moneyNumber(e.target.value)));
                }}
                className={`h-9 w-32 rounded-xl border border-neutral-200 px-3 text-right outline-none ${
                  canEditPosManualDiscount ? "" : "cursor-not-allowed bg-neutral-100 text-neutral-500"
                }`}
              />
            </div>

            {autoPromotionDiscount > 0 ? (
              <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2 text-emerald-700">
                <div className="flex justify-between font-semibold">
                  <span>Khuyến mại tự động</span>
                  <span>-{currency(autoPromotionDiscount)}</span>
                </div>
                {promotionPreview.breakdown.length ? (
                  <div className="mt-1 space-y-0.5 text-xs">
                    {promotionPreview.breakdown.map((item) => (
                      <div key={item.id} className="flex justify-between gap-3">
                        <span>{item.name}</span>
                        <span>-{currency(item.discountAmount)}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {serviceOpen && <div className="flex justify-between text-[13px] text-neutral-600">
              <span>Tiền hàng sau giảm</span><strong>{currency(goodsDue)}</strong>
            </div>}
          </div>

          <div className="my-3 border-t border-neutral-100" />

          <div className="mt-3 flex items-center justify-between gap-3">
            <label className="text-sm font-semibold">Nguồn tiền</label>
            <button
              type="button"
              onClick={addPaymentRow}
              className="rounded-lg px-2 py-1 text-[13px] font-medium text-[#0066cc] hover:bg-blue-50"
            >
              + Thêm nguồn
            </button>
          </div>

          <div className="mt-2 space-y-2">
            {paymentRows.map((row, index) => (
              <div
                key={row.id}
                className="grid grid-cols-[minmax(0,1fr)_106px_24px] items-center gap-1.5"
              >
                <select
                  value={row.paymentSourceId}
                  onChange={(e) =>
                    updatePaymentRow(row.id, {
                      paymentSourceId: e.target.value,
                    })
                  }
                  className="h-9 min-w-0 rounded-xl border border-neutral-200 px-3 text-sm outline-none"
                >
                  <option value="">Chọn nguồn tiền</option>
                  {visiblePaymentSources.map((source) => (
                    <option key={source.id} value={source.id}>
                      {source.name ||
                        source.label ||
                        source.displayName ||
                        source.code}
                    </option>
                  ))}
                </select>

                <input
                  value={formatMoneyInput(row.amount)}
                  onChange={(e) =>
                    updatePaymentRow(row.id, {
                      amount: String(moneyNumber(e.target.value)),
                    })
                  }
                  placeholder="Số tiền"
                  className="h-9 rounded-xl border border-neutral-200 px-3 text-right text-sm font-semibold outline-none"
                />

                <button
                  type="button"
                  onClick={() => removePaymentRow(row.id)}
                  disabled={paymentRows.length <= 1}
                  className="h-9 rounded-xl text-neutral-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                  title={index === 0 ? "Nguồn chính" : "Xoá nguồn"}
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <div className="mt-2 grid grid-cols-3 gap-2">
            {quickAmounts.map((amount) => (
              <button
                key={amount}
                type="button"
                onClick={() =>
                  setPaymentRows((prev) => allocatePaymentRows(prev, prev[0]?.id, amount))
                }
                className="rounded-lg bg-neutral-100 px-2 py-1.5 text-xs font-medium hover:bg-neutral-200"
              >
                {currency(amount).replace("đ", "")}
              </button>
            ))}
          </div>

          <section aria-label="Dịch vụ" className="mt-3 border-t border-neutral-200/70 pt-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Dịch vụ{serviceOpen ? ` (${services.length})` : ""}</h3>
              <button type="button" disabled={saving || !!posPayosSession} onClick={addService}
                className="rounded-lg px-2 py-1 text-[13px] font-medium text-[#0066cc] hover:bg-blue-50 disabled:opacity-40">
                + Thêm dịch vụ
              </button>
            </div>
            {serviceOpen && (
              <fieldset disabled={saving || !!posPayosSession}
                className="mt-1 min-w-0 divide-y divide-neutral-200/70 rounded-xl border border-neutral-200/80 bg-[#f7f7f9] px-2">
                {services.map((item,index) => (
                  <div key={item.id} className="py-1.5">
                    <div className="grid grid-cols-[minmax(0,1fr)_106px_24px] items-center gap-1.5">
                      <input autoFocus aria-label={`Ghi chú dịch vụ ${index+1}`} placeholder="Ghi chú"
                        value={item.note} maxLength={200} onChange={e => editService(item.id,{note:e.target.value})}
                        className="h-8 min-w-0 rounded-lg border border-transparent bg-transparent px-2 text-[13px] outline-none hover:bg-white focus:bg-white focus:ring-2 focus:ring-blue-300" />
                      <input inputMode="numeric" aria-label={`Số tiền dịch vụ ${index+1}`} placeholder="Số tiền"
                        value={formatMoneyInput(item.amount)}
                        onChange={e => editService(item.id,{amount:e.target.value.replace(/\D/g,"").slice(0,12)})}
                        className="h-8 min-w-0 rounded-lg border border-neutral-200 bg-white px-2 text-right text-[13px] font-semibold outline-none focus:ring-2 focus:ring-blue-300" />
                      <button type="button" aria-label={`Xóa dịch vụ ${index+1}`} title="Xóa dịch vụ"
                        onClick={() => setServices(prev => prev.filter(s => s.id !== item.id))}
                        className="h-6 rounded-full text-lg leading-none text-neutral-500 hover:bg-red-100 hover:text-red-600">×</button>
                    </div>
                    {paymentRows.length > 1 && (
                      <select aria-label={`Nguồn nhận dịch vụ ${index+1}`}
                        value={paymentRows.some(r => r.id === item.rowId) ? item.rowId : ""}
                        onChange={e => editService(item.id,{rowId:e.target.value})}
                        className="mt-1 h-7 w-full min-w-0 rounded-lg border border-neutral-200 bg-white px-2 text-xs text-neutral-700">
                        <option value="">Chọn nguồn nhận dịch vụ</option>
                        {paymentRows.map((row,i) => <option key={row.id} value={row.id}>
                          {i+1}. {visiblePaymentSources.find(p => String(p.id) === row.paymentSourceId)?.name || "Nguồn tiền"} · {currency(moneyNumber(row.amount))}
                        </option>)}
                      </select>
                    )}
                  </div>
                ))}
                <div className="flex justify-between px-2 py-2 text-xs font-medium">
                  <span>Tổng dịch vụ</span><span>{currency(extraAmount)}</span>
                </div>
              </fieldset>
            )}
            {serviceOpen && eligiblePosPayosRows.length > 0 && <p className="mt-1 text-xs text-red-700">Dịch vụ chưa hỗ trợ QR payOS tự động.</p>}
          </section>

          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Nhập ghi chú đơn hàng"
            className="mt-3 h-12 resize-y w-full rounded-xl border border-neutral-200 px-3 py-2 text-[13px] outline-none"
          />

          {successMessage ? (
            <div className="mt-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
              {successMessage}
            </div>
          ) : null}

          {qrPaymentRows.length > 0 ? (
            <div className="mt-4 space-y-3 rounded-[20px] border border-neutral-200 bg-neutral-50 p-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">QR chuyển khoản trên bill</div>
              {qrPaymentRows.map(row => {
                const source = visiblePaymentSources.find(item => String(item.id) === String(row.paymentSourceId));
                const account = getPaymentQrAccount(row);
                const automatic = isPosPayosRow(row);
                const chosenId = effectiveQrAccountId(row);
                return <div key={row.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="min-w-0 truncate font-medium text-neutral-700">{source?.name || source?.code || "Nguồn chuyển khoản"}</span>
                    <strong className="shrink-0">{currency(moneyNumber(row.amount))}</strong>
                  </div>
                  <select
                    aria-label={`Tài khoản QR ${source?.name || row.id}`}
                    value={chosenId}
                    onChange={e => updatePaymentRow(row.id, { qrAccountId: e.target.value })}
                    disabled={saving || posPayosBusy || !!posPayosSession}
                    className="h-11 w-full min-w-0 rounded-xl border border-neutral-200 bg-white px-3 text-sm font-semibold outline-none"
                  >
                    <option value="">Không dùng QR · xác nhận thủ công</option>
                    {chosenId && !account ? <option value={chosenId} disabled>Tài khoản không còn khả dụng</option> : null}
                    {posBankAccounts.map(account => <option key={account.id} value={account.id}>
                      {account.label} · {account.bankName || account.bankCode} · {account.accountNumber}{posPayosConfig.qrAccounts.some(c => c.id === String(account.id) && c.bin === resolveVietQrBankId(account, vietQrBanks) && c.accountNumber === String(account.accountNumber).replace(/\s/g, "")) ? " · payOS" : ""}
                    </option>)}
                  </select>
                  {automatic ? <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-center text-xs font-bold text-emerald-800">payOS · Tự xác nhận {currency(moneyNumber(row.amount))}</div>
                    : account ? <p className="text-xs text-neutral-500">VietQR · Nhân viên tự kiểm tra tiền về</p>
                    : <p className="text-xs text-neutral-500">Không tạo QR cho khoản này.</p>}
                  {!serviceOpen && account && printQrOnBill && eligiblePosPayosRows.length === 0 ? <button type="button" disabled={saving || posPayosLoading || !posPayosConfigReady || !!posPayosSession || !lines.length || !!posPayosRoutingError} onClick={() => handlePrintReceipt(lastPosOrder, null, row.id)} className="text-xs font-semibold text-neutral-700 underline disabled:opacity-40">In bill QR khoản này</button> : null}
                </div>;
              })}
              {serviceOpen ? <p className="text-xs text-neutral-500">Đơn có dịch vụ sẽ không in QR.</p> :
                <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-neutral-700">
                  <input type="checkbox" checked={printQrOnBill} onChange={e => setPrintQrOnBill(e.target.checked)} disabled={saving || posPayosBusy || !!posPayosSession} className="h-4 w-4 accent-neutral-900" />
                  In mã QR chuyển khoản trên bill
                </label>}
              {!printQrOnBill && eligiblePosPayosRows.length > 0 ? <p className="text-xs text-neutral-500">Bill không in QR. Khách quét QR payOS trên màn hình, vẫn tự xác nhận tiền về.</p> : null}
              {eligiblePosPayosRows.length > 1 ? <p role="alert" className="text-xs font-semibold text-amber-700">Mỗi đơn hiện hỗ trợ một khoản payOS tự động. Gộp khoản chuyển khoản nếu cùng tài khoản, hoặc chọn một khoản để xác nhận thủ công.</p> : null}
              {eligiblePosPayosRows.length === 1 && printableQrRows.length > 1 ? <p className="text-xs text-neutral-500">Bill payOS chỉ chứa QR của khoản tự động. Các khoản khác nhân viên thu và xác nhận riêng.</p> : null}
              {posBankAccountsError ? <p className="text-xs font-semibold text-red-600">{posBankAccountsError}</p> : posBankAccounts.length === 0 ? <p className="text-xs text-amber-700">Chưa có tài khoản QR đã cấu hình. Vào Settings → QR chuyển khoản để thêm tài khoản.</p> : null}
            </div>
          ) : null}

          {posPayosError&&!posPayosSession?<div className="mt-2 text-xs text-amber-700">{posPayosError} <button type="button" className="underline" disabled={posPayosLoading||posPayosBusy||saving} onClick={()=>void loadPosPayos()}>Kiểm tra lại payOS</button></div>:null}
          {posPayosRoutingError?<p className="mt-2 text-xs font-semibold text-red-700">{posPayosRoutingError}</p>:null}
          </div>
          <div style={{flex:"0 0 auto"}} className="border-t border-neutral-200 bg-[#fafafc] px-4 py-3">
            {error && <div role="alert" className="mb-2 max-h-14 overflow-y-auto rounded-lg bg-red-50 px-2 py-1.5 text-xs font-medium text-red-700">{error}</div>}
            <div className="flex items-center justify-between gap-2 text-sm font-semibold">
              <span>{extraAmount ? "Tổng thực thu" : "Khách phải trả"}</span>
              <strong className="text-lg">{currency(mustPay)}</strong>
            </div>
            <div className="mt-0.5 flex justify-between text-xs text-neutral-500">
              <span>Đã phân bổ {currency(totalPaid)}</span>
              {totalPaid === mustPay ? <span className="text-emerald-700">Đã đủ</span> :
                <span className="text-red-600">{totalPaid > mustPay ? "Vượt" : "Thiếu"} {currency(Math.abs(mustPay-totalPaid))}</span>}
            </div>
          <button
            type="button"
            onClick={requestPayAndPrint}
            disabled={saving || posPayosBusy || posPayosLoading || !posPayosConfigReady || !!posPayosRoutingError || eligiblePosPayosRows.length > 1 || !!posPayosSession || !lines.length}
            className="mt-2 h-10 w-full rounded-xl bg-neutral-950 text-sm font-semibold text-white shadow-sm transition hover:bg-neutral-800 disabled:bg-neutral-300 disabled:shadow-none"
          >
            {saving ? "ĐANG LƯU..." : eligiblePosPayosRows.length ? "IN BILL PAYOS & CHỜ TIỀN (F1)" : "THANH TOÁN VÀ IN (F1)"}
          </button>

          <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handlePrintReceipt(lastPosOrder)}
            disabled={!lines.length}
            className="h-8 w-full rounded-lg border border-neutral-200 bg-white text-xs font-semibold text-neutral-900 transition hover:bg-neutral-50 disabled:border-neutral-200 disabled:text-neutral-300"
          >
            In hoá đơn
          </button>

          <button
            type="button"
            onClick={clearOrder}
            className="h-8 w-full rounded-lg border border-neutral-200 bg-white text-xs font-semibold text-neutral-600 transition hover:bg-neutral-50"
          >
            Reset
          </button>
          </div>
          </div>
        </aside>
      </div>

      {paymentSettingsOpen && canManagePosSettings ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xl font-bold">Cài đặt thanh toán POS</h2>
              {rulesLoading ? <p className="text-sm text-neutral-500">Đang đồng bộ cấu hình từ máy chủ...</p> : null}
              {rulesSaving ? <p className="text-sm text-neutral-500">Đang lưu trên máy chủ...</p> : null}
              {rulesError ? <p className="text-sm text-red-600">{rulesError}</p> : null}
              <button type="button" onClick={() => setPaymentSettingsOpen(false)} className="rounded-xl border px-3 py-2">Đóng</button>
            </div>
            <PosPayosChannelSettings accounts={posBankAccounts} banks={vietQrBanks} onSaved={()=>void loadPosPayos()} />
            <p className="mt-2 text-sm text-neutral-500">Ưu tiên số nhỏ áp dụng trước. Điều kiện lần mua chỉ chạy khi dữ liệu khách hàng có số đơn đã hoàn tất. Các quy tắc hiện lưu trong trình duyệt này, chưa đồng bộ toàn hệ thống.</p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <label className="text-sm">Chi nhánh
                <select value={ruleBranch} onChange={(e) => { setRuleBranch(e.target.value); setRuleSource(""); }} className="mt-1 w-full rounded-xl border p-3">
                  <option value="">Chọn chi nhánh</option>
                  {branchOptions.map((branch) => <option key={branch.value} value={branch.value}>{branch.label}</option>)}
                </select>
              </label>
              <label className="text-sm">Điều kiện
                <select value={ruleKind} onChange={(e) => setRuleKind(e.target.value as PosPaymentRule["kind"])} className="mt-1 w-full rounded-xl border p-3">
                  <option value="amount">Tổng hóa đơn</option>
                  <option value="purchase_count">Số lần đã mua</option>
                  <option value="first_purchase">Khách mua lần đầu</option>
                  <option value="returning">Khách đã mua trước đây</option>
                </select>
              </label>
              {(ruleKind === "amount" || ruleKind === "purchase_count") ? <div className="grid grid-cols-[1fr_2fr] gap-2">
                <label className="text-sm">So sánh
                  <select value={ruleOperator} onChange={(e) => setRuleOperator(e.target.value as "gte" | "lte")} className="mt-1 w-full rounded-xl border p-3">
                    <option value="gte">Từ / ≥</option><option value="lte">Đến / ≤</option>
                  </select>
                </label>
                <label className="text-sm">{ruleKind === "amount" ? "Số tiền (đ)" : "Số lần mua"}
                  <input value={ruleThreshold} onChange={(e) => setRuleThreshold(e.target.value)} className="mt-1 w-full rounded-xl border p-3" inputMode="numeric" />
                </label>
              </div> : <div />}
              <label className="text-sm">Nguồn tiền mặc định
                <select value={ruleSource} onChange={(e) => setRuleSource(e.target.value)} className="mt-1 w-full rounded-xl border p-3">
                  <option value="">Chọn nguồn tiền</option>
                  {paymentSources.filter((source) => source.isActive !== false && (
                    !source.branchId || String(source.branchId) === String(ruleBranch) ||
                    !source.branch?.id || String(source.branch.id) === String(ruleBranch)
                  )).map((source) => <option key={source.id} value={String(source.id)}>{source.name || source.label}</option>)}
                </select>
              </label>
              <label className="text-sm">Tài khoản QR mặc định
                <select value={ruleQrAccount} onChange={(e) => setRuleQrAccount(e.target.value)} className="mt-1 w-full rounded-xl border p-3">
                  <option value="">Theo QR đang chọn ở POS</option>
                  {posBankAccounts.map((account) => <option key={account.id} value={account.id}>{account.label} · {account.accountNumber}</option>)}
                </select>
              </label>
            </div>
            <button type="button" onClick={addPaymentRule} className="mt-4 rounded-xl bg-black px-5 py-3 font-semibold text-white">+ Lưu quy tắc</button>
            <div className="mt-6 space-y-2">
              <h3 className="font-bold">Danh sách quy tắc (ưu tiên theo thứ tự)</h3>
              {paymentRules.map((rule, index) => {
                const branch = branchOptions.find((b) => b.value === rule.branchId);
                const source = paymentSources.find((s) => String(s.id) === String(rule.paymentSourceId));
                const condition = rule.kind === "amount" ? `Hóa đơn ${rule.operator === "gte" ? "≥" : "≤"} ${currency(rule.threshold)}` : rule.kind === "purchase_count" ? `Đã mua ${rule.operator === "gte" ? "≥" : "≤"} ${rule.threshold} lần` : rule.kind === "first_purchase" ? "Mua lần đầu" : "Đã từng mua";
                return <div key={rule.id} className="flex flex-wrap items-center gap-2 rounded-xl border p-3 text-sm">
                  <input type="checkbox" checked={rule.enabled} onChange={(e) => void savePaymentRules(paymentRules.map((r) => r.id === rule.id ? { ...r, enabled: e.target.checked } : r))} aria-label="Bật tắt quy tắc" />
                  <span className="flex-1"><strong>{branch?.label || rule.branchId}</strong> · {condition} → <strong>{source?.name || source?.label || "Nguồn không còn tồn tại"}</strong></span>
                  <button type="button" disabled={index === 0} onClick={() => { const next = [...paymentRules]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; void savePaymentRules(next.map((r,i) => ({...r,priority:i+1}))); }} className="rounded-lg border px-2 py-1 disabled:opacity-30">↑</button>
                  <button type="button" disabled={index === paymentRules.length - 1} onClick={() => { const next = [...paymentRules]; [next[index + 1], next[index]] = [next[index], next[index + 1]]; void savePaymentRules(next.map((r,i) => ({...r,priority:i+1}))); }} className="rounded-lg border px-2 py-1 disabled:opacity-30">↓</button>
                  <button type="button" onClick={() => void savePaymentRules(paymentRules.filter((r) => r.id !== rule.id))} className="rounded-lg border px-2 py-1 text-red-600">Xóa</button>
                </div>;
              })}
            </div>
          </div>
        </div>
      ) : null}

      {typeof document !== "undefined" && posPayosBusy&&!posPayosSession ? createPortal(<div role="status" className="fixed inset-0 grid place-items-center bg-black/40" style={{zIndex:2147483646}}><div className="rounded-2xl bg-white p-6 font-semibold shadow-xl">Đang tạo yêu cầu payOS… Không bấm thanh toán lại.</div></div>,document.body):null}
      {typeof document !== "undefined" && posPayosSession ? createPortal(
        <div className="fixed inset-0 flex items-center justify-center bg-black/50 p-4" style={{zIndex:2147483646}} role="dialog" aria-modal="true" aria-label="Thanh toán POS payOS">
          <div className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-3xl bg-white p-6 shadow-2xl">
            <div className="text-center text-xs font-bold tracking-[0.25em] text-neutral-500">THE 1970 · POS · PAYOS</div>
            <h2 className={`mt-3 text-center text-xl font-bold ${["PAID","COMPLETED"].includes(posPayosSession.state)?"text-emerald-700":""}`}>{posPayosSession.state==="PAID"?"✓ Đã nhận đủ tiền":posPayosSession.state==="COMPLETED"?"✓ Đơn POS đã lưu":posPayosSession.state==="SAVED_PENDING_FINANCE"?"Đơn đã lưu · chờ đồng bộ phiếu thu":posPayosSession.state==="CLOSED"?"Yêu cầu đã đóng":posPayosSession.state==="REVIEW"?"Cần đối soát giao dịch":posPayosSession.state==="PARTIAL"?"Đã nhận một phần":posPayosSession.state==="EXPIRED_PENDING"?"QR hết hạn · đang xác minh":"CHƯA THANH TOÁN · CHỜ KHÁCH QUÉT QR"}</h2>
            <div className="mt-2 text-center text-3xl font-bold">{currency(posPayosSession.amount)}</div>
            <p className="mt-1 text-center text-sm text-neutral-600">{posPayosSession.sourceName} · {posPayosSession.branchId} · {posPayosSession.customerName} · {posPayosSession.itemCount} SP</p>
            {(isVerifiedPosPayment(posPayosSession) || ((posPayosSession.state === "COMPLETED" || posPayosSession.state === "SAVED_PENDING_FINANCE") && !!posPayosSession.orderId && posPayosSession.amount > 0 && posPayosSession.amountPaid === posPayosSession.amount)) ? (
              <div role="alert" aria-live="assertive" className="mt-4 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-6 text-center text-emerald-900">
                <div className="text-2xl" aria-hidden="true">✓</div>
                <div className="text-xl font-bold">THANH TOÁN THÀNH CÔNG</div>
                <div className="mt-2 text-5xl font-bold">+{currency(posPayosSession.amountPaid)}</div>
                <div className="mt-2 text-sm font-medium">{posPayosSession.customerName || "Khách POS"}</div>
                <div className="mt-2 break-all text-sm">Mã giao dịch payOS: {posPayosSession.code}</div>
                {posPayosSession.orderCode ? <div className="mt-1 text-sm font-bold">Mã đơn: {posPayosSession.orderCode}</div> : null}
                <div className="mt-1 text-xs">{posPayosSession.sourceName} · {posPayosSession.branchId}</div>
                {posPayosSoundBlocked ? <button type="button" onClick={() => void unlockPosPayosAudio(true)} className="mt-3 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold">Bật âm thanh nhận tiền</button> : null}
              </div>
            ) : null}
            {posPayosSession.state === "PENDING" && !posPayosAudioReady ? <button type="button" onClick={() => void unlockPosPayosAudio(true)} className="mx-auto mt-2 block text-xs font-medium text-neutral-600 underline">Bật tiếng chuông nhận tiền</button> : null}
            {posPayosSession.qrUrl?<img className="mx-auto mt-4 h-60 w-60 object-contain" src={posPayosSession.qrUrl} alt="QR payOS"/>:null}
            {posPayosSession.state==="PENDING"&&posPayosSession.qrUrl?<button type="button" disabled={posPayosBusy} onClick={()=>printPosPayosQr()} className="mx-auto mt-2 block rounded-xl border px-4 py-2 text-sm font-semibold">In lại bill</button>:null}
            {posPayosSession.checkoutUrl?<a className="mt-2 block text-center text-sm font-semibold text-emerald-800 underline" href={posPayosSession.checkoutUrl} target="_blank" rel="noopener noreferrer">Mở trang thanh toán payOS</a>:null}
            <div className="mt-4 space-y-2 rounded-xl border border-neutral-200 p-4 text-sm">
              <div className="flex justify-between gap-2"><span>Tổng đơn hàng</span><strong>{currency(posPayosSession.total)}</strong></div>
              <div className="flex justify-between gap-2"><span>Đã nhận qua payOS</span><strong className="text-emerald-700">{currency(posPayosSession.amountPaid)}</strong></div>
              {posPayosSession.description?<div className="flex justify-between gap-2"><span>Nội dung</span><strong>{posPayosSession.description}</strong></div>:null}
              {posPayosSession.otherPayments.map((p,i)=><div className="flex justify-between gap-2" key={i}><span>{paymentSources.find(s=>String(s.id)===p.sourceId)?.name||p.sourceId} (xác nhận tại quầy)</span><strong>{currency(p.amount)}</strong></div>)}
              {(posPayosSession.orderCode||posPayosSession.receipt?.orderCode)?<div className="flex justify-between gap-2"><span>Mã đơn</span><strong>{posPayosSession.orderCode||posPayosSession.receipt?.orderCode}</strong></div>:null}
            </div>
            {posPayosSession.state==="PARTIAL"?<p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Còn thiếu {currency(Math.max(0,posPayosSession.amount-posPayosSession.amountPaid))}. Không quét lại QR ban đầu vì có thể chuyển thừa. Kiểm tra yêu cầu trên payOS và báo quản lý.</p>:null}
            {posPayosSession.review?<p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{posPayosSession.review}</p>:null}
            {posPayosError?<p className="mt-3 text-sm text-red-700">{posPayosError}</p>:null}
            {["PENDING","PARTIAL","LINK_UNAVAILABLE","EXPIRED_PENDING","REVIEW"].includes(posPayosSession.state)?<p className="mt-3 text-center text-sm text-neutral-500">Tự kiểm tra mỗi 5 giây. Không yêu cầu khách chuyển khoản lần nữa nếu tiền đã về.</p>:null}
            {["PAID","SAVED_PENDING_FINANCE"].includes(posPayosSession.state)?<button type="button" disabled={posPayosBusy} onClick={()=>void posPayosAction("finalize")} className="mt-4 w-full rounded-xl bg-emerald-700 py-3 font-bold text-white disabled:opacity-50">{posPayosBusy?"Đang lưu…":posPayosSession.state==="SAVED_PENDING_FINANCE"?"THỬ ĐỒNG BỘ PHIẾU THU":posPayosSession.otherPayments.length?"ĐÃ THU CÁC KHOẢN CÒN LẠI · HOÀN TẤT":"HOÀN TẤT ĐƠN"}</button>:null}
            {["COMPLETED","CLOSED"].includes(posPayosSession.state)?<button type="button" disabled={posPayosBusy} onClick={()=>void posPayosAction("ack")} className="mt-4 w-full rounded-xl bg-black py-3 font-bold text-white disabled:opacity-50">{posPayosSession.orderId?"XONG · BÁN ĐƠN TIẾP":"QUAY LẠI POS"}</button>:null}
            {posPayosSession.state==="LINK_UNAVAILABLE"?<button type="button" disabled={posPayosBusy} onClick={()=>void posPayosAction("retry")} className="mt-3 w-full rounded-xl border py-3 font-semibold disabled:opacity-50">Thử tạo lại cùng mã thanh toán</button>:null}
            {!['PAID','CLOSED','COMPLETED','SAVED_PENDING_FINANCE'].includes(posPayosSession.state)&&posPayosSession.amountPaid===0?<button type="button" disabled={posPayosBusy} onClick={()=>void posPayosAction("cancel")} className="mt-3 w-full rounded-xl border border-neutral-300 py-3 font-semibold disabled:opacity-50">Hủy yêu cầu (chỉ khi chưa nhận tiền)</button>:null}
            <p className="mt-3 text-xs text-neutral-500">Phiên được lưu trên máy chủ. Nếu tải lại trang, phiên đang thanh toán sẽ mở lại. Không sửa giỏ trong khi đang thanh toán.</p>
          </div>
        </div>,document.body
      ):null}
      {printSourcePickerOpen ? (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl">
            <h3 className="text-lg font-bold">Chọn nguồn tiền để in QR</h3>
            <p className="mt-1 text-sm text-neutral-500">Đơn hàng vẫn thanh toán đủ tất cả nguồn tiền. Bill chỉ in QR và số tiền của nguồn được chọn.</p>
            <div className="mt-4 space-y-2">
              {printableQrRows.map((row) => {
                const source = visiblePaymentSources.find((item) => String(item.id) === String(row.paymentSourceId));
                return (
                  <button key={row.id} type="button" disabled={saving}
                    onClick={() => { setPrintSourcePickerOpen(false); void handlePay(row.id); }}
                    className="flex w-full items-center justify-between rounded-xl border border-neutral-200 px-4 py-3 text-left hover:bg-neutral-50"
                  >
                    <span className="font-semibold">{source?.name || source?.label || source?.displayName || "Nguồn tiền"}</span>
                    <strong>{currency(moneyNumber(row.amount))}</strong>
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={() => setPrintSourcePickerOpen(false)} className="mt-4 w-full rounded-xl bg-neutral-100 py-3 font-semibold">Huỷ</button>
          </div>
        </div>
      ) : null}

      {cameraOpen ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-3xl bg-white p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold">
                  Scan barcode bằng camera
                </h3>
                <p className="mt-1 text-xs text-neutral-500">
                  Đưa mã vạch/QR vào giữa khung. Nhấn Esc để đóng.
                </p>
              </div>
              <button
                type="button"
                onClick={stopCameraScan}
                className="rounded-full border border-neutral-200 px-3 py-1 text-sm text-neutral-600 hover:bg-neutral-50"
              >
                Đóng
              </button>
            </div>

            <div className="overflow-hidden rounded-2xl bg-black">
              <video
                ref={videoRef}
                className="h-[360px] w-full object-cover"
                muted
                playsInline
              />
            </div>

            <div className="mt-3 text-center text-xs text-neutral-500">
              {cameraScanning ? "Đang quét..." : "Đang chờ quyền camera..."}
            </div>
          </div>
        </div>
      ) : null}

      {promoOpen && canEditPosManualDiscount ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold">Khuyến mãi / chiết khấu</h3>
              <button onClick={() => setPromoOpen(false)}>×</button>
            </div>

            <select
              value={promoType}
              onChange={(e) => setPromoType(e.target.value as any)}
              className="h-11 w-full rounded-2xl border px-4"
            >
              <option value="amount">Giảm số tiền</option>
              <option value="percent">Giảm %</option>
            </select>

            <input
              value={formatMoneyInput(promoValue)}
              onChange={(e) =>
                setPromoValue(String(moneyNumber(e.target.value)))
              }
              placeholder="Nhập giá trị"
              className="mt-3 h-11 w-full rounded-2xl border px-4"
            />

            <button
              onClick={() => {
                if (!canEditPosManualDiscount) {
                  setError("Bạn chưa có quyền sửa chiết khấu tại quầy POS.");
                  setPromoOpen(false);
                  return;
                }

                const value = moneyNumber(promoValue);
                const nextDiscount =
                  promoType === "percent"
                    ? Math.floor((subtotal * value) / 100)
                    : value;

                setDiscount(String(nextDiscount));
                setNote((prev) =>
                  [
                    prev,
                    `Khuyến mãi POS: ${
                      promoType === "percent" ? `${value}%` : currency(value)
                    }`,
                  ]
                    .filter(Boolean)
                    .join(" | "),
                );
                setPromoOpen(false);
              }}
              className="mt-4 h-11 w-full rounded-2xl bg-black text-white"
            >
              Áp dụng
            </button>
          </div>
        </div>
      ) : null}

      {cashVoucherOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold">Phiếu thu / chi</h3>
              <button onClick={() => setCashVoucherOpen(false)}>×</button>
            </div>

            <select
              value={voucherType}
              onChange={(e) => setVoucherType(e.target.value as any)}
              className="h-11 w-full rounded-2xl border px-4"
            >
              <option value="income">Phiếu thu</option>
              <option value="expense">Phiếu chi</option>
            </select>

            <input
              value={formatMoneyInput(voucherAmount)}
              onChange={(e) =>
                setVoucherAmount(String(moneyNumber(e.target.value)))
              }
              placeholder="Số tiền"
              className="mt-3 h-11 w-full rounded-2xl border px-4"
            />

            <textarea
              value={voucherReason}
              onChange={(e) => setVoucherReason(e.target.value)}
              placeholder="Lý do"
              className="mt-3 min-h-[90px] w-full rounded-2xl border px-4 py-3"
            />

            <button
              onClick={() => {
                setNote((prev) =>
                  [
                    prev,
                    `${voucherType === "income" ? "Phiếu thu" : "Phiếu chi"} POS: ${currency(
                      moneyNumber(voucherAmount),
                    )} - ${voucherReason || "không có lý do"}`,
                  ]
                    .filter(Boolean)
                    .join(" | "),
                );
                setCashVoucherOpen(false);
              }}
              className="mt-4 h-11 w-full rounded-2xl bg-black text-white"
            >
              Lưu tạm vào ghi chú
            </button>
          </div>
        </div>
      ) : null}

      {returnPickerOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
          onClick={() => setReturnPickerOpen(false)}
        >
          <div
            className="w-full max-w-4xl max-h-[82vh] overflow-hidden rounded-3xl bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-xl font-semibold">Chọn đơn đổi trả</h3>
                <p className="mt-1 text-sm text-neutral-500">
                  Chọn đơn là tự tick trả toàn bộ. ESC hoặc click ngoài để đóng.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReturnPickerOpen(false)}
                className="h-10 w-10 rounded-full bg-neutral-100 text-lg font-semibold hover:bg-neutral-200"
                title="Đóng"
              >
                ×
              </button>
            </div>

            <div className="flex gap-3">
              <input
                value={returnSearch}
                onChange={(e) => setReturnSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void searchReturnOrders();
                }}
                placeholder="Nhập mã đơn / SĐT / tên khách..."
                className="h-11 flex-1 rounded-2xl border border-neutral-200 px-4 outline-none"
              />

              <button
                disabled={!returnSearch.trim()}
                onClick={searchReturnOrders}
                className={`h-11 rounded-2xl px-5 font-semibold ${
                  returnSearch.trim()
                    ? "bg-blue-600 text-white"
                    : "bg-neutral-200 text-neutral-400"
                }`}
              >
                Tìm kiếm
              </button>
            </div>

            <div className="mt-4 max-h-[58vh] overflow-auto rounded-2xl border border-neutral-200">
              <div className="grid grid-cols-[140px_140px_1fr_140px_110px] bg-neutral-50 px-4 py-3 text-xs font-semibold uppercase text-neutral-500">
                <div>Mã đơn</div>
                <div>Ngày tạo</div>
                <div>Khách hàng</div>
                <div>Tổng tiền</div>
                <div />
              </div>

              {returnOrders.map((order) => (
                <div
                  key={order.id}
                  className="grid grid-cols-[140px_140px_1fr_140px_110px] items-center border-t border-neutral-100 px-4 py-3 text-sm"
                >
                  <div className="font-semibold">
                    {order.orderCode || order.code || order.id}
                  </div>
                  <div>{String(order.createdAt || "").slice(0, 10)}</div>
                  <div>
                    {order.customerName ||
                      order.customer?.fullName ||
                      "Khách lẻ"}
                  </div>
                  <div>
                    {currency(
                      order.total || order.totalAmount || order.grandTotal || 0,
                    )}
                  </div>
                  <button
                    onClick={() => void pickReturnOrder(order)}
                    className="rounded-xl border border-blue-500 px-3 py-2 text-sm font-semibold text-blue-600"
                  >
                    Chọn đơn
                  </button>
                </div>
              ))}

              {!returnOrders.length ? (
                <div className="px-4 py-10 text-center text-sm text-neutral-400">
                  Nhập thông tin để tìm đơn đổi trả
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {returnFormOpen && selectedReturnOrder ? (
        <div
          className="fixed inset-0 z-50 overflow-auto bg-black/35 p-4"
          onClick={() => setReturnFormOpen(false)}
        >
          <div
            className="mx-auto w-full max-w-6xl rounded-3xl bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-xl font-semibold">
                  Tạo phiếu đổi trả hàng
                </h3>
                <p className="mt-1 text-sm text-neutral-500">
                  Đơn gốc:{" "}
                  {selectedReturnOrder.orderCode || selectedReturnOrder.code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReturnFormOpen(false)}
                className="h-10 w-10 rounded-full bg-neutral-100 text-lg font-semibold hover:bg-neutral-200"
                title="Đóng"
              >
                ×
              </button>
            </div>

            <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
              <div className="space-y-4">
                <div className="rounded-3xl border border-neutral-200 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h4 className="font-semibold">Sản phẩm trả</h4>
                      <p className="mt-1 text-xs text-neutral-500">
                        Mặc định đã chọn trả toàn bộ. Có thể chỉnh số lượng từng
                        dòng.
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setReturnLines((prev) =>
                            prev.map((line) => ({
                              ...line,
                              returnQty: line.orderedQty,
                            })),
                          )
                        }
                        className="rounded-2xl border border-neutral-200 px-3 py-2 text-xs font-semibold hover:bg-neutral-50"
                      >
                        Trả toàn bộ
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setReturnLines((prev) =>
                            prev.map((line) => ({ ...line, returnQty: 0 })),
                          )
                        }
                        className="rounded-2xl border border-neutral-200 px-3 py-2 text-xs font-semibold hover:bg-neutral-50"
                      >
                        Bỏ chọn
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 overflow-hidden rounded-2xl border border-neutral-200">
                    <div className="grid grid-cols-[1fr_100px_120px_120px] bg-neutral-50 px-4 py-3 text-xs font-semibold uppercase text-neutral-500">
                      <div>Sản phẩm</div>
                      <div>Đã mua</div>
                      <div>SL trả</div>
                      <div>Tiền trả</div>
                    </div>

                    {returnLines.map((line) => (
                      <div
                        key={line.id}
                        className="grid grid-cols-[1fr_100px_120px_120px] items-center border-t border-neutral-100 px-4 py-3 text-sm"
                      >
                        <div>
                          <div className="font-semibold">
                            {line.productName}
                          </div>
                          <div className="text-xs text-neutral-500">
                            {line.sku} · {line.color} / {line.size}
                          </div>
                        </div>
                        <div>{line.orderedQty}</div>
                        <input
                          value={line.returnQty}
                          onChange={(e) => {
                            const qty = Math.max(
                              0,
                              Math.min(
                                Number(e.target.value || 0),
                                line.orderedQty,
                              ),
                            );
                            setReturnLines((prev) =>
                              prev.map((x) =>
                                x.id === line.id ? { ...x, returnQty: qty } : x,
                              ),
                            );
                          }}
                          className="h-10 w-20 rounded-xl border border-neutral-200 px-3 text-center"
                        />
                        <div className="font-semibold">
                          {currency(line.price * line.returnQty)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-3xl border border-neutral-200 p-4">
                  <h4 className="font-semibold">Sản phẩm đổi</h4>

                  <div className="relative mt-3">
                    <input
                      value={exchangeSearch}
                      onChange={(e) => setExchangeSearch(e.target.value)}
                      placeholder="Tìm sản phẩm đổi / quét SKU..."
                      className="h-11 w-full rounded-2xl border border-neutral-200 px-4 outline-none"
                    />

                    {exchangeFilteredVariants.length > 0 ? (
                      <div className="absolute left-0 right-0 top-12 z-30 max-h-60 overflow-auto rounded-2xl border border-neutral-200 bg-white shadow-xl">
                        {exchangeFilteredVariants.map((variant: any) => (
                          <button
                            key={variant.id}
                            type="button"
                            onClick={() => addExchangeVariant(variant)}
                            className="flex w-full justify-between border-b px-4 py-3 text-left text-sm hover:bg-neutral-50"
                          >
                            <div>
                              <div className="font-semibold">{variant.sku}</div>
                              <div className="text-neutral-500">
                                {variant.productName} · {variant.color} /{" "}
                                {variant.size}
                              </div>
                            </div>
                            <div className="font-semibold">
                              {currency(variant.price)}
                            </div>
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-3 space-y-2">
                    {exchangeLines.map((line) => (
                      <div
                        key={line.variantId}
                        className="flex items-center justify-between rounded-2xl border border-neutral-200 px-4 py-3 text-sm"
                      >
                        <div>
                          <div className="font-semibold">
                            {line.productName}
                          </div>
                          <div className="text-xs text-neutral-500">
                            {line.sku} · {line.color} / {line.size}
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-[90px] items-center rounded-xl border border-neutral-200">
                            <button
                              type="button"
                              onClick={() =>
                                updateExchangeQty(line.variantId, line.qty - 1)
                              }
                              className="h-9 w-7"
                            >
                              -
                            </button>
                            <input
                              value={line.qty}
                              onChange={(e) =>
                                updateExchangeQty(
                                  line.variantId,
                                  Number(e.target.value || 1),
                                )
                              }
                              className="h-9 w-8 text-center outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateExchangeQty(line.variantId, line.qty + 1)
                              }
                              className="h-9 w-7"
                            >
                              +
                            </button>
                          </div>

                          <div className="w-24 text-right font-semibold">
                            {currency(line.price * line.qty)}
                          </div>

                          <button
                            type="button"
                            onClick={() => removeExchangeLine(line.variantId)}
                            className="text-neutral-400 hover:text-red-600"
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-3xl border border-neutral-200 p-4">
                  <h4 className="font-semibold">Nhận hàng trả lại</h4>
                  <div className="mt-3 flex gap-3">
                    <button
                      onClick={() => setReturnReceived(true)}
                      className={`rounded-2xl border px-4 py-2 text-sm font-semibold ${
                        returnReceived
                          ? "border-blue-600 text-blue-600"
                          : "border-neutral-200"
                      }`}
                    >
                      Đã nhận và nhập kho
                    </button>
                    <button
                      onClick={() => setReturnReceived(false)}
                      className={`rounded-2xl border px-4 py-2 text-sm font-semibold ${
                        !returnReceived
                          ? "border-blue-600 text-blue-600"
                          : "border-neutral-200"
                      }`}
                    >
                      Chưa nhận hàng
                    </button>
                  </div>
                </div>
              </div>

              <aside className="rounded-3xl border border-neutral-200 p-4">
                <h4 className="font-semibold">Tự tính hoàn tiền / bù tiền</h4>
                <p className="mt-1 text-xs text-neutral-500">
                  POS tự ghi chú hoàn tiền hoặc khách bù thêm theo chênh lệch.
                </p>

                {(() => {
                  const returnTotal = returnLines.reduce(
                    (sum, line) => sum + line.price * line.returnQty,
                    0,
                  );
                  const exchangeTotal = exchangeLines.reduce(
                    (sum, line) => sum + line.price * line.qty,
                    0,
                  );
                  const diff = returnTotal - exchangeTotal;

                  return (
                    <div className="mt-4 space-y-3 text-sm">
                      <div className="flex justify-between">
                        <span>Tiền hàng trả</span>
                        <strong>{currency(returnTotal)}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Tiền hàng đổi</span>
                        <strong>{currency(exchangeTotal)}</strong>
                      </div>
                      <div className="border-t pt-3" />
                      <div className="flex justify-between text-base">
                        <span className="font-semibold">
                          {diff >= 0 ? "Cần hoàn khách" : "Khách trả thêm"}
                        </span>
                        <strong>{currency(Math.abs(diff))}</strong>
                      </div>
                    </div>
                  );
                })()}

                <textarea
                  value={returnNote}
                  onChange={(e) => setReturnNote(e.target.value)}
                  placeholder="Ghi chú đổi trả"
                  className="mt-5 min-h-[90px] w-full rounded-2xl border border-neutral-200 px-4 py-3 text-sm"
                />

                <button
                  onClick={() => {
                    const returnedItems = returnLines.filter(
                      (line) => line.returnQty > 0,
                    );

                    if (!returnedItems.length) {
                      setError("Chưa chọn sản phẩm trả.");
                      return;
                    }

                    const returnTotal = returnedItems.reduce(
                      (sum, line) => sum + line.price * line.returnQty,
                      0,
                    );
                    const exchangeTotal = exchangeLines.reduce(
                      (sum, line) => sum + line.price * line.qty,
                      0,
                    );
                    const diff = returnTotal - exchangeTotal;

                    const refundText =
                      diff > 0
                        ? `Tự động hoàn khách: ${currency(diff)}`
                        : diff < 0
                          ? `Khách cần bù thêm: ${currency(Math.abs(diff))}`
                          : "Đổi ngang: không phát sinh hoàn/bù";

                    setNote((prev) =>
                      [
                        prev,
                        `Đổi trả đơn ${selectedReturnOrder.orderCode || selectedReturnOrder.code}`,
                        returnReceived
                          ? "Đã nhận hàng trả"
                          : "Chưa nhận hàng trả",
                        `Sản phẩm trả: ${returnedItems.map((line) => `${line.sku || line.productName} x${line.returnQty}`).join(", ")}`,
                        exchangeLines.length
                          ? `Sản phẩm đổi: ${exchangeLines.map((line) => `${line.sku || line.productName} x${line.qty}`).join(", ")}`
                          : "Không có sản phẩm đổi",
                        `Tiền hàng trả: ${currency(returnTotal)}`,
                        `Tiền hàng đổi: ${currency(exchangeTotal)}`,
                        refundText,
                        returnNote ? `Ghi chú: ${returnNote}` : "",
                      ]
                        .filter(Boolean)
                        .join(" | "),
                    );

                    clearService();
                    setLines(exchangeLines);

                    if (diff > 0) {
                      setDiscount(String(exchangeTotal));
                      setPaidAmount("0");
                      setPaymentRows((prev) =>
                        prev.length
                          ? [{ ...prev[0], amount: "0" }, ...prev.slice(1)]
                          : prev,
                      );
                    } else if (diff < 0) {
                      setDiscount(String(returnTotal));
                      setPaidAmount(String(Math.abs(diff)));
                      setPaymentRows((prev) =>
                        prev.length
                          ? [
                              { ...prev[0], amount: String(Math.abs(diff)) },
                              ...prev.slice(1),
                            ]
                          : [
                              {
                                id: "pay-1",
                                paymentSourceId: "",
                                amount: String(Math.abs(diff)),
                              },
                            ],
                      );
                    } else {
                      setDiscount(String(exchangeTotal));
                      setPaidAmount("0");
                      setPaymentRows((prev) =>
                        prev.length
                          ? [{ ...prev[0], amount: "0" }, ...prev.slice(1)]
                          : prev,
                      );
                    }

                    setReturnFormOpen(false);
                    setError(
                      diff > 0
                        ? `Đã áp dụng đổi trả. Cần hoàn khách ${currency(diff)}.`
                        : diff < 0
                          ? `Đã áp dụng đổi trả. Khách cần bù ${currency(Math.abs(diff))}.`
                          : "Đã áp dụng đổi ngang.",
                    );
                  }}
                  className="mt-5 h-12 w-full rounded-2xl bg-neutral-950 font-semibold text-white hover:bg-neutral-800"
                >
                  Áp dụng 1 click
                </button>
              </aside>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// Use a few stable thumbnail sizes across pages to reuse browser/CDN caches.
// Original URLs remain in product data and in the full-size image viewer.
function productThumbnailProps(original: string, size: 240 | 640 = 240) {
  let src = original;
  try {
    const url = new URL(original);
    const match = url.pathname.match(/^\/([^/]+)\/image\/upload\/(.+)$/);
    if (
      url.hostname === "res.cloudinary.com" &&
      !url.search &&
      match &&
      !match[2].startsWith("s--")
    ) {
      const first = match[2].split("/")[0];
      // Leave existing transformations and signed URLs untouched.
      const hasTransformation = first.includes(",") ||
        /^(?:c|w|h|q|f|e|t|ar|dpr|g|fl|l|u|a|b|bo|r|x|y|z|o|d)_/.test(first);
      if (!hasTransformation) {
        url.pathname = "/" + match[1] + "/image/upload/" +
          "c_limit,w_" + size + ",h_" + size + ",q_auto,f_auto/" + match[2];
        src = url.toString();
      }
    }
  } catch {
    // Local, blob, data, and non-Cloudinary URLs keep their existing behavior.
  }
  return {
    src,
    loading: "lazy" as const,
    decoding: "async" as const,
    onError: (event: { currentTarget: HTMLImageElement }) => {
      const image = event.currentTarget;
      // If transforms are restricted/unavailable, retry the original only once.
      if (src !== original && image.getAttribute("src") === src) {
        image.src = original;
      }
    },
  };
}

