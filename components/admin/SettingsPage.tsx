"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import { apiJson } from "@/lib/api";
import { getCurrentUserFromStorage, isOwnerUser } from "@/lib/current-user";
import type { PickupCarrier, PickupLocation } from "@/lib/create-order-api";
import PrintTemplatesTab from "@/components/admin/settings/PrintTemplatesTab";

type SettingsTab =
  | "warehouses"
  | "shipping"
  | "mapping"
  | "printing"
  | "bankQr"
  | "paymentSources"
  | "retail"
  | "salesChannels"
  | "security";

type WarehouseItem = {
  id: string;
  code: string;
  name: string;
  type: "STORE" | "ONLINE" | "MAIN";
  address: string;
  manager: string;
  phone: string;
  isActive: boolean;
  allowRetailSale: boolean;
  allowOnlineAllocation: boolean;
  note: string;
  email?: string;
};

type ShippingProviderItem = {
  id: string;
  code: string;
  name: string;
  mode: "SANDBOX" | "PRODUCTION";
  apiKey: string;
  shopId: string;
  isConnected: boolean;
  isActive: boolean;
  note: string;
};

type PaymentSourceItem = {
  id: string;
  code: string;
  name: string;
  type: "CASH" | "BANK" | "CARD" | "COD" | "PARTIAL" | "EXCHANGE" | "OTHER";
  branchId?: string | null;
  isActive: boolean;
  sortOrder: number;
  note?: string | null;
};

type PosBankAccountItem = {
  id?: string;
  slot: number;
  label: string;
  bankCode: string;
  bankName: string;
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
  transferSupported: number;
};

function normalizeBankLookup(value: any) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function findVietQrBank(
  account: Pick<PosBankAccountItem, "bankCode" | "bankName">,
  banks: VietQrBankOption[],
) {
  const keys = [account.bankCode, account.bankName]
    .map(normalizeBankLookup)
    .filter(Boolean);

  return banks.find((bank) => {
    const bankKeys = [bank.bin, bank.code, bank.shortName, bank.name]
      .map(normalizeBankLookup)
      .filter(Boolean);
    return keys.some((key) => bankKeys.includes(key));
  });
}

const makeEmptyPosBankAccount = (slot: number): PosBankAccountItem => ({
  id: `pos-bank-${slot}`,
  slot,
  label: `Tài khoản ${slot}`,
  bankCode: "",
  bankName: "",
  accountNumber: "",
  accountName: "",
  isActive: true,
  sortOrder: slot * 10,
});

type SalesChannelItem = {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  sortOrder: number;
  note?: string;
};

const SALES_CHANNELS_STORAGE_KEY = "the1970_sales_channels";
const CARRIER_PICKUP_MAPPING_STORAGE_KEY = "the1970_carrier_pickup_mapping";
const CUSTOM_AHAMOVE_PICKUPS_STORAGE_KEY = "the1970_custom_ahamove_pickups";
const AHAMOVE_PAYMENT_METHOD_STORAGE_KEY = "the1970_ahamove_payment_method";
const PICKUP_SETTINGS_API = "/shipments/pickup-location-settings";

type AhamovePaymentMethod = "BALANCE" | "CASH" | "CASH_BY_RECIPIENT";

const AHAMOVE_PAYMENT_METHOD_OPTIONS: Array<{
  value: AhamovePaymentMethod;
  label: string;
  description: string;
}> = [
  {
    value: "BALANCE",
    label: "Trừ ví / công nợ AhaMove",
    description: "AhaMove trừ tiền từ ví hoặc hạn mức công nợ của shop.",
  },
  {
    value: "CASH",
    label: "Shop trả tiền mặt cho tài xế",
    description: "Tài xế thu phí ship từ shop lúc lấy hàng.",
  },
  {
    value: "CASH_BY_RECIPIENT",
    label: "Khách trả tiền ship",
    description: "Tài xế thu phí ship từ khách nhận hàng. COD tiền hàng vẫn tách riêng theo đơn.",
  },
];

function normalizeAhamovePaymentMethod(value?: string | null): AhamovePaymentMethod {
  const normalized = String(value || "").trim().toUpperCase();
  if (normalized === "CASH" || normalized === "CASH_BY_RECIPIENT" || normalized === "BALANCE") {
    return normalized as AhamovePaymentMethod;
  }
  return "BALANCE";
}

type CarrierPickupMapping = Record<
  string,
  {
    ghn?: string;
    viettelpost?: string;
    ahamove?: string;
    spx?: string;
  }
>;

type ManualAhamovePickupForm = {
  name: string;
  phone: string;
  address: string;
  note: string;
};

function safeJsonParse(value: string | null) {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function normalizeCustomAhamovePickups(value: unknown): PickupLocation[] {
  if (!Array.isArray(value)) return [];

  return value
    .map((item: any, index) => {
      const id = String(item?.id || `ahamove-custom-${index}-${Date.now()}`);
      const name = String(item?.name || item?.label || "").trim();
      const phone = String(item?.phone || "").trim();
      const address = String(item?.address || "").trim();
      const note = String(item?.note || "").trim();

      if (!name && !phone && !address) return null;

      return {
        id,
        carrier: "ahamove" as PickupCarrier,
        label: name || address || id,
        name: name || address || "Điểm lấy hàng AhaMove",
        phone,
        address,
        note,
        isCustom: true,
      } as PickupLocation & { note?: string; isCustom?: boolean };
    })
    .filter(Boolean) as PickupLocation[];
}

function readCustomAhamovePickups() {
  if (typeof window === "undefined") return [] as PickupLocation[];
  return normalizeCustomAhamovePickups(
    safeJsonParse(localStorage.getItem(CUSTOM_AHAMOVE_PICKUPS_STORAGE_KEY)),
  );
}

const defaultSalesChannels: SalesChannelItem[] = [
  {
    id: "facebook_manual",
    code: "FACEBOOK_MANUAL",
    name: "Facebook",
    isActive: true,
    sortOrder: 10,
    note: "Đơn chốt tay từ Facebook",
  },
  {
    id: "pos",
    code: "POS",
    name: "POS",
    isActive: true,
    sortOrder: 20,
    note: "Bán tại quầy",
  },
  {
    id: "showroom",
    code: "SHOWROOM",
    name: "Showroom",
    isActive: true,
    sortOrder: 30,
    note: "Đơn showroom",
  },
  {
    id: "vn_web",
    code: "VN_WEB",
    name: "Website VN",
    isActive: true,
    sortOrder: 40,
    note: "Website Việt Nam",
  },
];

function normalizeSalesChannelCode(value: string) {
  return String(value || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "_")
    .replace(/[^A-Z0-9_]/g, "");
}

type OperationMapping = {
  webDefaultWarehouseId: string;
  facebookDefaultWarehouseId: string;
  tiktokDefaultWarehouseId: string;
  defaultCodProviderId: string;
  defaultInnerCityProviderId: string;
};

function Panel({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-[28px] border border-neutral-200 bg-white shadow-sm ${className}`}
    >
      {children}
    </div>
  );
}

function Button({
  children,
  onClick,
  variant = "primary",
  disabled = false,
  className = "",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "danger";
  disabled?: boolean;
  className?: string;
}) {
  const base =
    "inline-flex items-center justify-center rounded-2xl px-4 py-2.5 text-sm font-medium transition";
  const tone =
    variant === "primary"
      ? "bg-neutral-900 text-white hover:bg-neutral-800"
      : variant === "danger"
        ? "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
        : "border border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-50";
  const state = disabled ? "cursor-not-allowed opacity-50" : "";

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`${base} ${tone} ${state} ${className}`}
    >
      {children}
    </button>
  );
}

function Badge({
  children,
  tone = "gray",
}: {
  children: React.ReactNode;
  tone?: "gray" | "green" | "amber" | "red" | "blue";
}) {
  const styles = {
    gray: "bg-neutral-100 text-neutral-600 border-neutral-200",
    green: "bg-green-50 text-green-700 border-green-200",
    amber: "bg-amber-50 text-amber-700 border-amber-200",
    red: "bg-red-50 text-red-700 border-red-200",
    blue: "bg-blue-50 text-blue-700 border-blue-200",
  };

  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${styles[tone]}`}
    >
      {children}
    </span>
  );
}

function StatCard({
  title,
  value,
  sub,
}: {
  title: string;
  value: string | number;
  sub: string;
}) {
  return (
    <Panel>
      <div className="p-5">
        <p className="text-sm text-neutral-500">{title}</p>
        <p className="mt-2 text-4xl font-semibold tracking-tight text-neutral-900">
          {value}
        </p>
        <p className="mt-2 text-sm text-neutral-400">{sub}</p>
      </div>
    </Panel>
  );
}

const PICKUP_CARRIER_META: Record<PickupCarrier, { label: string; code: string; accent: string; hint: string }> = {
  ghn: {
    label: "GHN",
    code: "GHN",
    accent: "border-amber-200 bg-amber-50 text-amber-700",
    hint: "Shop ID, quận/huyện gửi, phường/xã gửi",
  },
  viettelpost: {
    label: "ViettelPost",
    code: "VIETTELPOST",
    accent: "border-red-200 bg-red-50 text-red-700",
    hint: "Group address ID / kho gửi trên ViettelPost",
  },
  ahamove: {
    label: "AhaMove",
    code: "AHAMOVE",
    accent: "border-orange-200 bg-orange-50 text-orange-700",
    hint: "Tên, SĐT, địa chỉ điểm lấy hàng nội thành",
  },
  spx: {
    label: "Shopee Express",
    code: "SPX",
    accent: "border-orange-200 bg-orange-50 text-orange-700",
    hint: "User ID, Secret Key và kho lấy hàng SPX",
  },
};

function getPickupCode(item?: PickupLocation | null, carrier?: PickupCarrier) {
  if (!item) return "Dùng mặc định backend";

  if (carrier === "ghn") {
    return [
      item.ghnShopId ? `Shop ${item.ghnShopId}` : "GHN",
      item.ghnFromDistrictId ? `District ${item.ghnFromDistrictId}` : "",
      item.ghnFromWardCode ? `Ward ${item.ghnFromWardCode}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }

  if (carrier === "viettelpost") {
    return [
      item.groupAddressId || item.viettelGroupAddressId
        ? `Group ${item.groupAddressId || item.viettelGroupAddressId}`
        : "VTP",
      item.viettelProvinceId ? `P${item.viettelProvinceId}` : "",
      item.viettelDistrictId ? `D${item.viettelDistrictId}` : "",
      item.viettelWardId ? `W${item.viettelWardId}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }

  if (carrier === "spx") {
    return [
      (item as any).spxShopId || (item as any).spxUserId
        ? `User ${(item as any).spxShopId || (item as any).spxUserId}`
        : "SPX",
      (item as any).spxPickupAddressId
        ? `Pickup ${(item as any).spxPickupAddressId}`
        : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }

  return item.phone || item.id || "AhaMove";
}

const shippingSeed: ShippingProviderItem[] = [
  {
    id: "s1",
    code: "GHTK",
    name: "Giao Hàng Tiết Kiệm",
    mode: "SANDBOX",
    apiKey: "",
    shopId: "",
    isConnected: false,
    isActive: true,
    note: "Chưa nối token",
  },
  {
    id: "s2",
    code: "GHN",
    name: "Giao Hàng Nhanh",
    mode: "SANDBOX",
    apiKey: "",
    shopId: "",
    isConnected: false,
    isActive: true,
    note: "Chưa nối token",
  },
  {
    id: "s_spx",
    code: "SPX",
    name: "Shopee Express",
    mode: "PRODUCTION",
    apiKey: "",
    shopId: "",
    isConnected: false,
    isActive: true,
    note: "User ID và User Secret cài trong env backend",
  },
  {
    id: "s3",
    code: "AHAMOVE",
    name: "Ahamove",
    mode: "SANDBOX",
    apiKey: "",
    shopId: "",
    isConnected: false,
    isActive: false,
    note: "Để cho nội thành sau",
  },
  {
    id: "s4",
    code: "VIETTELPOST",
    name: "Viettel Post",
    mode: "PRODUCTION",
    apiKey: "",
    shopId: "",
    isConnected: true,
    isActive: true,
    note: "Dùng token và kho gửi từ backend",
  },
];

const mappingSeed: OperationMapping = {
  webDefaultWarehouseId: "",
  facebookDefaultWarehouseId: "",
  tiktokDefaultWarehouseId: "",
  defaultCodProviderId: "s1",
  defaultInnerCityProviderId: "s3",
};

type SavedQr = PosBankAccountItem & {id:string;bin:string;key:string};
type AccessRow = {branchId:string;revision:number;bin:string;accountNumber:string;allowed:string[]};
type PosChannelConfig = {bin:string;accountNumber:string;legacy:boolean};
function posPayosApi(path:string,body?:unknown) {
  return apiJson<any>("/orders/pos-payos/"+path, body===undefined?{cache:"no-store"}:{method:"POST",body:JSON.stringify(body)});
}
function BranchQrEditor({branch,current,accounts,linked,onSaved}:{
  branch:WarehouseItem;current?:AccessRow;accounts:SavedQr[];linked:(account:SavedQr)=>boolean|null;
  onSaved:(result:AccessRow)=>void
}){
  const [allowed,setAllowed]=useState<string[]>(current?.allowed||[]);
  const [primary,setPrimary]=useState(current?.accountNumber?current.bin+":"+current.accountNumber:"");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const missing=allowed.filter(k=>!accounts.some(a=>a.key===k));
  const dirty=JSON.stringify(current?.allowed||[])!==JSON.stringify(allowed) ||
    primary!==(current?.accountNumber?current.bin+":"+current.accountNumber:"");
  function toggle(key:string){
    const next=allowed.includes(key)?allowed.filter(k=>k!==key):[...allowed,key];
    setAllowed(next);
    if(!next.length) setPrimary("");
    else if(!next.includes(primary)) setPrimary(next.length===1?next[0]:"");
    setError("");
  }
  async function save(){
    if(busy || !dirty) return;
    if(!allowed.length && !window.confirm("Bỏ toàn bộ QR của "+branch.name+"?"))return;
    setBusy(true);setError("");
    try{
      const result=await posPayosApi("access",{branchId:branch.id,revision:current?.revision||0,allowed,primary});
      if(result?.branchId!==branch.id || !Array.isArray(result.allowed)) throw Error("Chưa xác nhận được cấu hình.");
      onSaved(result);
    }catch(e:any){setError(e?.message||"Chưa lưu được chi nhánh.");}finally{setBusy(false);}
  }
  const selected=accounts.find(a=>a.key===primary);
  return <fieldset disabled={busy} className="min-w-0 px-3">
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center gap-3 py-2.5 text-[13px] hover:text-blue-700 [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="text-neutral-400 group-open:rotate-90">›</span>
        <strong className="min-w-24 font-semibold">{branch.name}</strong>
        <span className="min-w-0 flex-1 truncate text-xs text-neutral-500">{selected ? "Mặc định · "+(selected.bankName||selected.bin)+" "+selected.accountNumber : allowed.length?"Chưa chọn mặc định":"Chưa cấp QR"}</span>
        <span className="text-xs text-neutral-600">{allowed.length} STK</span>
        {(dirty||missing.length>0)&&<span className="text-xs text-amber-700">{missing.length?"Kiểm tra STK":"Chưa lưu"}</span>}
      </summary>
    <div className="mt-2 divide-y divide-neutral-100">
      {accounts.map(a=>{
        const mode=linked(a);
        return <div key={a.id} className="flex items-center gap-2 py-2 text-xs">
          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
            <input type="checkbox" className="h-4 w-4 shrink-0" checked={allowed.includes(a.key)} onChange={()=>toggle(a.key)}/>
            <span className="min-w-0 break-words"><strong>{a.bankName||a.bin} · {a.accountNumber}</strong>
              <span className="mt-0.5 block text-neutral-500">{a.label} · {a.accountName}</span></span>
          </label>
          <span className={mode?"rounded-full bg-emerald-50 px-2 py-1 text-emerald-800":"text-neutral-500"}>{mode===null?"—":mode?"payOS":"VietQR"}</span>
          <label className={"flex items-center gap-1 "+(allowed.includes(a.key)?"":"opacity-40")}>
            <input type="radio" name={"qr-"+branch.id} checked={primary===a.key} disabled={!allowed.includes(a.key)} onChange={()=>setPrimary(a.key)}/>
            Mặc định
          </label>
        </div>;
      })}
    </div>
    {missing.map(k=><button key={k} type="button" className="my-1 text-xs text-red-700" onClick={()=>toggle(k)}>Bỏ tài khoản không còn tồn tại · {k}</button>)}
    {allowed.length>0 && !primary && <p className="text-xs text-amber-700">Chọn một STK mặc định.</p>}
    {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    <div className="mt-2 flex items-center justify-between gap-2 border-t border-neutral-100 py-2">
      <span className="text-xs text-neutral-500">{dirty?"Chưa lưu":allowed.length?"Đã lưu":"Chưa cấp QR"}</span>
      <button type="button" disabled={!dirty || !!missing.length || (!!allowed.length && !primary)}
        className="rounded-lg bg-[#0066cc] px-3 py-1.5 text-xs font-semibold text-white disabled:bg-neutral-200 disabled:text-neutral-500" onClick={()=>void save()}>
        {busy?"Đang lưu…":"Lưu chi nhánh"}
      </button>
    </div>
    </details>
  </fieldset>;
}

function QrManagement({branches,renderAccounts}:{branches:WarehouseItem[];renderAccounts:(channels:PosChannelConfig[]|null)=>import("react").ReactNode}) {
  const [accounts,setAccounts]=useState<SavedQr[]>([]);
  const [defaults,setDefaults]=useState<AccessRow[]>([]);
  const [accessError,setAccessError]=useState("");
  const [loaded,setLoaded]=useState(false);
  async function refresh(){
    setAccessError("");setLoaded(false);
    try{
      const data=await posPayosApi("access");
      if(!Array.isArray(data?.accounts)||!Array.isArray(data?.defaults))throw Error("Kiểm tra phiên bản Backend.");
      setAccounts(data.accounts);setDefaults(data.defaults);setLoaded(true);
    }catch(e:any){setAccessError(e?.message||"Không tải được quyền QR.");}
  }
  useEffect(()=>{void refresh();},[]);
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
  const accountMeta=(a:SavedQr)=>({bin:a.bin,accountNumber:String(a.accountNumber||"").replace(/\s/g,"")});
  const isLinked=(a:SavedQr)=>{const m=accountMeta(a);return configured.some(c=>c.bin===m.bin&&c.accountNumber===m.accountNumber);};
  const available=accounts.filter(a=>a.isActive&&!isLinked(a)&&/^\d{6}$/.test(accountMeta(a).bin));
  const save=async()=>{
    if(busy||!ready||!canAdd||!loaded)return;
    const account=available.find(a=>String(a.id)===accountId);
    if(!account){setError("Chọn tài khoản QR chưa cấu hình payOS.");return;}
    const clientId=clientRef.current?.value.trim()||"",apiKey=apiRef.current?.value.trim()||"",checksumKey=secretRef.current?.value.trim()||"";
    if(!clientId||!apiKey||!checksumKey){setError("Nhập đủ 3 khóa của kênh payOS.");return;}
    if(!window.confirm("Liên kết payOS và đăng ký webhook cho "+account.label+" · "+account.accountNumber+"?"))return;
    setBusy(true);setError("");setMessage("");
    try{
      apply(await posPayosApi("channels",{qrAccountId:account.id,...accountMeta(account),clientId,apiKey,checksumKey}));
      setAccountId("");setMessage("Đã lưu kênh và đăng ký webhook. Thử tạo QR kiểm tra đúng ngân hàng và tài khoản nhận trước khi bán thật.");
    }catch(e:any){setError(e?.message||"Không lưu được kênh payOS.");}
    finally{for(const ref of [clientRef,apiRef,secretRef])if(ref.current)ref.current.value="";setBusy(false);}
  };
  return <section className="space-y-2 text-neutral-900">
    {renderAccounts(ready?configured:null)}
    <div className="flex items-center justify-between gap-2"><h3 className="pt-2 text-sm font-semibold">Quyền sử dụng theo chi nhánh</h3><button type="button" disabled={busy||(!ready&&!error)} onClick={()=>{void refresh();void load();}} className="rounded-lg border bg-white px-3 py-1 text-xs">Tải lại</button></div>
    {accessError && <p role="alert" className="text-xs text-red-700">{accessError}</p>}
    {loaded && accounts.length>0 && <div className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-white shadow-sm">
      {branches.filter(b=>b.isActive).map(branch=>{
        const current=defaults.find(r=>r.branchId===branch.id);
        return <BranchQrEditor key={branch.id+":"+(current?.revision||0)} branch={branch} current={current}
          accounts={accounts} linked={a=>ready?isLinked(a):null}
          onSaved={row=>setDefaults(prev=>[...prev.filter(r=>r.branchId!==row.branchId),row])}/>;
      })}
    </div>}
    <details className="group rounded-xl border border-neutral-200 bg-white px-3 shadow-sm">
      <summary className="flex cursor-pointer list-none items-center gap-3 py-3 text-[13px] [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="text-neutral-400 group-open:rotate-90">›</span>
        <strong className="font-semibold">Liên kết payOS</strong>
        <span className="ml-auto text-xs text-neutral-500">{ready&&loaded ? accounts.filter(isLinked).length+"/"+accounts.length+" đã liên kết" : error||accessError?"Chưa tải được":"Đang tải…"}</span>
      </summary>
      <div className="border-t border-neutral-100 py-3">
    {ready&&!canAdd?<p className="text-xs text-amber-700">Cần thêm PAYOS_POS_CONFIG_KEY (64 ký tự hex) ở Railway Backend để lưu kênh mới. Kênh cũ vẫn giữ nguyên.</p>:null}
    {ready&&canAdd&&available.length>0?<div className="grid gap-3 sm:grid-cols-2 sm:[&>p]:col-span-2 sm:[&>button]:col-span-2">
      <label className="text-xs font-semibold">Tài khoản QR cần liên kết<select disabled={busy} value={accountId} onChange={e=>setAccountId(e.target.value)} className="mt-1 w-full rounded-lg border bg-white p-2 text-sm"><option value="">Chọn tài khoản</option>{available.map(a=><option key={a.id} value={a.id}>{a.label} · {a.bankName||a.bankCode} · {a.accountNumber}</option>)}</select></label>
      <label className="text-xs font-semibold">Client ID<input ref={clientRef} type="password" autoComplete="new-password" disabled={busy} className="mt-1 w-full rounded-lg border bg-white p-2 text-sm" /></label>
      <label className="text-xs font-semibold">API Key<input ref={apiRef} type="password" autoComplete="new-password" disabled={busy} className="mt-1 w-full rounded-lg border bg-white p-2 text-sm" /></label>
      <label className="text-xs font-semibold">Checksum Key<input ref={secretRef} type="password" autoComplete="new-password" disabled={busy} className="mt-1 w-full rounded-lg border bg-white p-2 text-sm" /></label>
      <button type="button" disabled={busy||!accountId} onClick={()=>void save()} className="rounded-lg bg-[#0066cc] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40">{busy?"Đang lưu...":"+ Liên kết & đăng ký webhook"}</button>
      <p className="text-xs text-neutral-500">Khóa chỉ nhập khi thêm mới, được mã hóa tại Backend. Không gửi khóa qua tin nhắn hoặc lưu trong trình duyệt. Chỉ dùng kênh mới dành riêng cho THE 1970: thao tác này sẽ đăng ký hoặc thay webhook của kênh đó. Tài khoản phải đúng với kênh trên payOS.</p>
    </div>:null}
    {ready&&canAdd&&!available.length?<p className="text-xs text-neutral-500">Chưa có tài khoản mới cần liên kết.</p>:null}
      </div>
    </details>
    {message?<p role="status" className="text-xs text-emerald-700">{message}</p>:null}{error?<p role="alert" className="text-xs text-red-700">{error}</p>:null}
  </section>;
}


type RetailPaymentRule = {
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

type RetailRuleBranch = { id: string; name: string; isActive?: boolean };

const RETAIL_RULE_REFRESH_KEY = "the1970-pos-rules-revision";
const retailRuleField = "mt-1 h-9 w-full min-w-0 rounded-lg border border-neutral-200 bg-white px-2.5 text-[13px] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:opacity-50";
const retailRuleButton = "rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-40";

function isRetailTransferSource(source?: PaymentSourceItem) {
  return !!source && source.isActive !== false &&
    !["CASH", "COD"].includes(String(source.type || "").trim().toUpperCase());
}

function retailRuleLabel(rule: RetailPaymentRule) {
  const op = rule.operator === "gte" ? "≥" : "≤";
  if (rule.kind === "amount") return `Hóa đơn ${op} ${rule.threshold.toLocaleString("vi-VN")}đ`;
  if (rule.kind === "purchase_count") return `Đã mua ${op} ${rule.threshold} lần`;
  return rule.kind === "first_purchase" ? "Mua lần đầu" : "Đã từng mua";
}

function retailRuleAccounts(branchId: string, accounts: SavedQr[], defaults: AccessRow[]) {
  const allowed = defaults.find(row => row.branchId === branchId)?.allowed ?? [];
  return accounts.filter(account => account.isActive === true &&
    /^\d{6}$/.test(account.bin) &&
    account.key === account.bin + ":" + String(account.accountNumber || "").replace(/\s/g, "") &&
    allowed.includes(account.key));
}

function parseRetailRules(data: unknown): RetailPaymentRule[] {
  if (!Array.isArray(data) || data.some(rule => !rule || typeof rule.id !== "string" ||
      typeof rule.branchId !== "string" || typeof rule.paymentSourceId !== "string" ||
      typeof rule.qrAccountId !== "string" ||
      !["amount", "purchase_count", "first_purchase", "returning"].includes(rule.kind) ||
      !["gte", "lte"].includes(rule.operator) || !Number.isSafeInteger(rule.threshold) ||
      !Number.isSafeInteger(rule.priority) || typeof rule.enabled !== "boolean")) {
    throw new Error("Phản hồi quy tắc không hợp lệ; không ghi đè cấu hình.");
  }
  return [...data].sort((a,b) => a.priority - b.priority);
}

function RetailPaymentRulesSettings() {
  const [rules, setRules] = useState<RetailPaymentRule[]>([]);
  const [branches, setBranches] = useState<RetailRuleBranch[]>([]);
  const [sources, setSources] = useState<PaymentSourceItem[]>([]);
  const [accounts, setAccounts] = useState<SavedQr[]>([]);
  const [defaults, setDefaults] = useState<AccessRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [accessReady, setAccessReady] = useState(false);
  const [accessLoading, setAccessLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);
  const loadVersion = useRef(0);
  const [error, setError] = useState("");
  const [accessError, setAccessError] = useState("");
  const [message, setMessage] = useState("");

  const [branchId, setBranchId] = useState("");
  const [kind, setKind] = useState<RetailPaymentRule["kind"]>("first_purchase");
  const [operator, setOperator] = useState<RetailPaymentRule["operator"]>("gte");
  const [threshold, setThreshold] = useState("1500000");
  const [sourceId, setSourceId] = useState("");
  const [qrKey, setQrKey] = useState("");
  const [editingId, setEditingId] = useState("");

  async function refresh() {
    if (saveLock.current) return;
    const version = ++loadVersion.current;
    setReady(false); setLoading(true); setError(""); setMessage("");
    setAccessReady(false); setAccessLoading(true); setAccessError("");
    // The rules and the allowed accounts are DB configuration, not a live payOS payment.
    const main = Promise.all([
      apiJson<unknown>("/payment-sources/pos-rules", { cache: "no-store" }),
      apiJson<RetailRuleBranch[]>("/branches", { cache: "no-store" }),
      apiJson<PaymentSourceItem[]>("/payment-sources", { cache: "no-store" }),
    ]).then(([data, branchRows, sourceRows]) => {
      const next = parseRetailRules(data);
      if (!Array.isArray(branchRows) || !Array.isArray(sourceRows))
        throw new Error("Không tải được danh sách chi nhánh hoặc nguồn tiền.");
      if (version !== loadVersion.current) return;
      setRules(next); setBranches(branchRows); setSources(sourceRows); setReady(true);
    }).catch((e: any) => {
      if (version === loadVersion.current) setError(e?.message || "Không tải được quy tắc nguồn tiền.");
    }).finally(() => {
      if (version === loadVersion.current) setLoading(false);
    });
    const access = posPayosApi("access").then(data => {
      if (!Array.isArray(data?.accounts) || !Array.isArray(data?.defaults))
        throw new Error("Không tải được danh sách STK đã gán chi nhánh.");
      if (version !== loadVersion.current) return;
      setAccounts(data.accounts); setDefaults(data.defaults); setAccessReady(true);
    }).catch((e: any) => {
      if (version === loadVersion.current) setAccessError(e?.message || "Không tải được quyền sử dụng QR.");
    }).finally(() => {
      if (version === loadVersion.current) setAccessLoading(false);
    });
    await Promise.all([main, access]);
  }

  useEffect(() => {
    void refresh();
    return () => { ++loadVersion.current; };
  }, []);

  function accountsForBranch(id: string) {
    return accessReady ? retailRuleAccounts(id, accounts, defaults) : [];
  }
  const eligibleSources = sources.filter(source =>
    !!branchId && source.isActive !== false && (!source.branchId || source.branchId === branchId));
  const source = eligibleSources.find(row => row.id === sourceId);
  const needsQr = isRetailTransferSource(source);
  const eligibleAccounts = accountsForBranch(branchId);
  const thresholdRequired = kind === "amount" || kind === "purchase_count";
  const busy = loading || saving || !ready;

  async function saveRules(next: RetailPaymentRule[]) {
    if (!ready || loading || saveLock.current) return false;
    saveLock.current = true; setSaving(true); setError(""); setMessage("");
    try {
      const data = await apiJson<unknown>("/payment-sources/pos-rules", {
        method: "PUT",
        body: JSON.stringify({ items: next.map((rule, index) => ({ ...rule, priority: index + 1 })) }),
      });
      setRules(parseRetailRules(data));
      setMessage("Đã lưu quy tắc. POS sẽ nhận cấu hình mới khi tải lại hoặc chuyển về tab POS.");
      // Only a revision signal, no bank information is saved in local storage.
      try { window.localStorage.setItem(RETAIL_RULE_REFRESH_KEY, String(Date.now())); } catch {}
      return true;
    } catch (e: any) {
      setError(e?.message || "Không lưu được quy tắc. Tải lại để kiểm tra trước khi thao tác tiếp.");
      // Never permit another write from a potentially stale list after an uncertain PUT.
      setReady(false);
      return false;
    } finally {
      saveLock.current = false; setSaving(false);
    }
  }

  function resetForm() {
    setEditingId(""); setKind("first_purchase"); setOperator("gte");
    setThreshold("1500000"); setSourceId(""); setQrKey("");
  }

  async function addOrUpdateRule() {
    if (busy) return;
    if (!branches.some(branch => branch.id === branchId && branch.isActive !== false) || !source) {
      setError("Chọn chi nhánh và nguồn tiền hợp lệ.");
      return;
    }
    const number = thresholdRequired ? Number(threshold.replace(/\D/g, "")) : 0;
    if (thresholdRequired && (!Number.isSafeInteger(number) || number <= 0 || number > 2147483647)) {
      setError("Ngưỡng quy tắc phải là số nguyên dương hợp lệ.");
      return;
    }
    if (needsQr && !eligibleAccounts.some(account => account.key === qrKey)) {
      setError("Chọn STK QR đã được cấp cho chi nhánh.");
      return;
    }
    if (rules.length >= 200 && !editingId) { setError("Tối đa 200 quy tắc."); return; }
    const existing = rules.find(rule => rule.id === editingId);
    const next: RetailPaymentRule = {
      id: existing?.id || `rule-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,
      branchId, kind, operator, threshold: number,
      paymentSourceId: source.id, qrAccountId: needsQr ? qrKey : "",
      priority: existing?.priority ?? rules.length + 1, enabled: existing?.enabled ?? true,
    };
    if (await saveRules(existing ? rules.map(row => row.id === existing.id ? next : row) : [...rules, next])) resetForm();
  }

  function editRule(rule: RetailPaymentRule) {
    setEditingId(rule.id); setBranchId(rule.branchId); setKind(rule.kind); setOperator(rule.operator);
    setThreshold(String(rule.threshold)); setSourceId(rule.paymentSourceId);
    setQrKey(rule.qrAccountId || ""); setError(""); setMessage("");
  }
  function moveRule(index: number, direction: -1 | 1) {
    const next = [...rules];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    void saveRules(next);
  }
  function deleteRule(rule: RetailPaymentRule) {
    if (!window.confirm(`Xóa quy tắc “${retailRuleLabel(rule)}”?`)) return;
    void saveRules(rules.filter(row => row.id !== rule.id)).then(ok => {
      if (ok && editingId === rule.id) resetForm();
    });
  }

  return (
    <div className="mx-auto max-w-5xl space-y-3 rounded-2xl bg-[#f5f5f7] p-3 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold tracking-tight">Quy tắc nguồn tiền</h3>
          <p className="mt-0.5 text-xs text-neutral-500">Ưu tiên quy tắc từ trên xuống. Điều kiện lần mua dùng lịch sử đơn theo SĐT của khách.</p>
        </div>
        <button type="button" className={retailRuleButton} disabled={saving || loading || accessLoading} onClick={() => void refresh()}>Tải lại</button>
      </div>
      {loading && <p role="status" className="text-xs text-neutral-500">Đang tải quy tắc...</p>}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
      {accessError && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">Chưa xác minh được STK chi nhánh: {accessError}. Kiểm tra QR chuyển khoản &amp; payOS rồi tải lại.</p>}
      {message && <p role="status" className="text-xs font-medium text-emerald-700">{message}</p>}
      <fieldset disabled={busy} className="min-w-0 rounded-xl border border-neutral-200 bg-white p-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-semibold">{editingId ? "Sửa quy tắc" : "Thêm quy tắc"}</h4>
          {editingId && <button type="button" onClick={resetForm} className={retailRuleButton}>Hủy sửa</button>}
        </div>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-xs font-medium">Chi nhánh
            <select className={retailRuleField} value={branchId}
              onChange={e => { setBranchId(e.target.value); setSourceId(""); setQrKey(""); }}>
              <option value="">Chọn chi nhánh</option>
              {branches.filter(branch => branch.isActive !== false).map(branch => <option key={branch.id} value={branch.id}>{branch.name || branch.id}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium">Điều kiện
            <select className={retailRuleField} value={kind} onChange={e => {
              const value = e.target.value as RetailPaymentRule["kind"];
              setKind(value); setThreshold(value === "amount" ? "1500000" : "3");
            }}>
              <option value="first_purchase">Khách mua lần đầu</option>
              <option value="purchase_count">Số lần đã mua</option>
              <option value="returning">Khách đã mua trước đây</option>
              <option value="amount">Tổng hóa đơn</option>
            </select>
          </label>
          {thresholdRequired && <div className="grid grid-cols-[0.8fr_1.2fr] gap-2">
            <label className="text-xs font-medium">So sánh
              <select className={retailRuleField} value={operator} onChange={e => setOperator(e.target.value as RetailPaymentRule["operator"])}>
                <option value="gte">Từ / ≥</option><option value="lte">Đến / ≤</option>
              </select>
            </label>
            <label className="text-xs font-medium">{kind === "amount" ? "Số tiền (đ)" : "Số lần mua"}
              <input className={retailRuleField} inputMode="numeric" value={threshold} onChange={e => setThreshold(e.target.value.replace(/\D/g, ""))} />
            </label>
          </div>}
          <label className="text-xs font-medium">Nguồn tiền
            <select className={retailRuleField} value={sourceId} disabled={!branchId}
              onChange={e => { setSourceId(e.target.value); setQrKey(""); }}>
              <option value="">Chọn nguồn tiền</option>
              {eligibleSources.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          {needsQr && <label className="text-xs font-medium sm:col-span-2">STK QR bắt buộc
            <select className={retailRuleField} disabled={!accessReady} value={eligibleAccounts.some(a => a.key === qrKey) ? qrKey : ""} onChange={e => setQrKey(e.target.value)}>
              <option value="">{accessLoading ? "Đang tải STK…" : !accessReady ? "Chưa tải được STK" : eligibleAccounts.length ? "Chọn STK của chi nhánh" : "Chi nhánh chưa được gán STK"}</option>
              {eligibleAccounts.map(account => <option key={account.key} value={account.key}>{account.label} · {account.bankName || account.bin} · {account.accountNumber}</option>)}
            </select>
          </label>}
        </div>
        <div className="mt-3 flex justify-end">
          <button type="button" onClick={() => void addOrUpdateRule()} disabled={!source || (needsQr && (!accessReady || !eligibleAccounts.some(account => account.key === qrKey)))}
            className="rounded-lg bg-[#0066cc] px-3 py-1.5 text-xs font-semibold text-white disabled:bg-neutral-200 disabled:text-neutral-500">
            {saving ? "Đang lưu…" : editingId ? "Lưu thay đổi" : "+ Thêm quy tắc"}
          </button>
        </div>
      </fieldset>

      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-2 border-b border-neutral-100 px-3 py-2.5">
          <h4 className="text-sm font-semibold">Danh sách quy tắc</h4>
          <span className="text-xs text-neutral-500">{rules.filter(rule => rule.enabled).length}/{rules.length} đang bật</span>
        </div>
        {ready && !rules.length && <p className="p-4 text-sm text-neutral-500">Chưa có quy tắc nguồn tiền.</p>}
        <div className="divide-y divide-neutral-100">
          {rules.map((rule, index) => {
            const branch = branches.find(item => item.id === rule.branchId);
            const payment = sources.find(item => item.id === rule.paymentSourceId);
            const transfer = isRetailTransferSource(payment);
            const available = accountsForBranch(rule.branchId);
            const validQr = available.some(account => account.key === rule.qrAccountId);
            return <div key={rule.id} className={"space-y-2 px-3 py-2.5 " + (editingId === rule.id ? "bg-blue-50/50" : "")}>
              <div className="flex flex-wrap items-center gap-2">
                <input type="checkbox" className="h-4 w-4 shrink-0" checked={rule.enabled} disabled={busy}
                  aria-label={`Bật/tắt quy tắc ${retailRuleLabel(rule)}`}
                  onChange={e => {
                    if (e.target.checked && transfer && !validQr) { setError("Gán STK hợp lệ trước khi bật quy tắc chuyển khoản."); return; }
                    void saveRules(rules.map(row => row.id === rule.id ? {...row, enabled: e.target.checked} : row));
                  }} />
                <div className="min-w-[160px] flex-1 text-[13px]">
                  <strong className="font-semibold">{branch?.name || rule.branchId}</strong>
                  <span className="mx-1.5 text-neutral-400">·</span>{retailRuleLabel(rule)}
                  <div className="mt-0.5 text-xs text-neutral-600">{payment?.name || "Nguồn tiền không còn tồn tại"}</div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" title="Tăng ưu tiên" aria-label="Tăng ưu tiên" className={retailRuleButton} disabled={busy || index === 0} onClick={() => moveRule(index, -1)}>↑</button>
                  <button type="button" title="Giảm ưu tiên" aria-label="Giảm ưu tiên" className={retailRuleButton} disabled={busy || index === rules.length - 1} onClick={() => moveRule(index, 1)}>↓</button>
                  <button type="button" className={retailRuleButton} disabled={busy} onClick={() => editRule(rule)}>Sửa</button>
                  <button type="button" className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-40" disabled={busy} onClick={() => deleteRule(rule)}>Xóa</button>
                </div>
              </div>
              {transfer && <label className="ml-6 block text-xs text-neutral-600">STK QR bắt buộc
                <select className={retailRuleField} disabled={busy || !accessReady} value={validQr ? rule.qrAccountId : ""}
                  onChange={e => {
                    const key = e.target.value;
                    if (available.some(account => account.key === key))
                      void saveRules(rules.map(row => row.id === rule.id ? {...row, qrAccountId: key} : row));
                  }}>
                  <option value="" disabled>{accessLoading ? "Đang tải STK…" : !accessReady ? "Chưa xác minh được STK" : "Chọn STK hợp lệ cho quy tắc"}</option>
                  {available.map(account => <option key={account.key} value={account.key}>{account.label} · {account.bankName || account.bin} · {account.accountNumber}</option>)}
                </select>
                {accessReady && !validQr && <span className="mt-1 block text-[11px] text-amber-700">{available.length ? "Quy tắc chưa được gán STK hợp lệ." : "Cấp STK cho chi nhánh trong mục QR chuyển khoản & payOS."}</span>}
              </label>}
            </div>;
          })}
        </div>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const [tab, setTab] = useState<SettingsTab>("warehouses");
  const [canManageRetailRules, setCanManageRetailRules] = useState(false);
  useEffect(() => {
    const user: any = getCurrentUserFromStorage();
    const roles = [user?.role, ...(Array.isArray(user?.roles) ? user.roles : [])];
    const admin = roles.some((role: any) =>
      ["ADMIN", "OWNER", "SUPER_ADMIN"].includes(String(role?.code || role?.name || role || "").trim().toUpperCase()));
    setCanManageRetailRules(Boolean(user && (isOwnerUser(user) || admin)));
  }, []);
  const [message, setMessage] = useState("");
  const [savingWarehouse, setSavingWarehouse] = useState(false);

  const [warehouses, setWarehouses] = useState<WarehouseItem[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>("");

  const [shippingProviders, setShippingProviders] =
    useState<ShippingProviderItem[]>(shippingSeed);
  const [selectedProviderId, setSelectedProviderId] = useState<string>(
    shippingSeed[0].id
  );
  const [pickupLocations, setPickupLocations] = useState<PickupLocation[]>([]);
  const [pickupLocationsLoading, setPickupLocationsLoading] = useState(false);
  const [selectedPickupCarrier, setSelectedPickupCarrier] =
    useState<PickupCarrier>("ghn");
  const [carrierPickupMapping, setCarrierPickupMapping] =
    useState<CarrierPickupMapping>({});
  const [carrierPickupMappingDraft, setCarrierPickupMappingDraft] =
    useState<CarrierPickupMapping>({});
  const [carrierPickupMappingDirty, setCarrierPickupMappingDirty] =
    useState(false);
  const [manualAhamovePickupForm, setManualAhamovePickupForm] =
    useState<ManualAhamovePickupForm>({
      name: "",
      phone: "",
      address: "",
      note: "",
    });
  const [ahamovePaymentMethod, setAhamovePaymentMethod] =
    useState<AhamovePaymentMethod>("BALANCE");

  const [mapping, setMapping] = useState<OperationMapping>(mappingSeed);

  const [posBankAccounts, setPosBankAccounts] = useState<PosBankAccountItem[]>([]);
  const [editingQr,setEditingQr]=useState<number|null>(null);
  const [bankRevision,setBankRevision]=useState(0);
  const [savingPosBankAccounts, setSavingPosBankAccounts] = useState(false);
  const [vietQrBanks, setVietQrBanks] = useState<VietQrBankOption[]>([]);

  const [paymentSources, setPaymentSources] = useState<PaymentSourceItem[]>([]);
  const [paymentSourceForm, setPaymentSourceForm] = useState({
    code: "",
    name: "",
    type: "CASH" as PaymentSourceItem["type"],
    branchId: "",
    sortOrder: 0,
    note: "",
  });
  const [editingPaymentSourceId, setEditingPaymentSourceId] = useState<string>("");
  const [savingPaymentSource, setSavingPaymentSource] = useState(false);

  const [salesChannels, setSalesChannels] = useState<SalesChannelItem[]>([]);
  const [salesChannelForm, setSalesChannelForm] = useState({
    code: "",
    name: "",
    sortOrder: 0,
    note: "",
  });

  const [totpSetupData, setTotpSetupData] = useState<any>(null);
  const [totpCode, setTotpCode] = useState("");
  const [totpLoading, setTotpLoading] = useState(false);
  const [totpMessage, setTotpMessage] = useState("");
  const [totpError, setTotpError] = useState("");

  const [newWarehouse, setNewWarehouse] = useState<Omit<WarehouseItem, "id">>({
    code: "",
    name: "",
    type: "STORE",
    address: "",
    manager: "",
    phone: "",
    isActive: true,
    allowRetailSale: true,
    allowOnlineAllocation: true,
    note: "",
  });

  const selectedWarehouse = useMemo(
    () => warehouses.find((w) => w.id === selectedWarehouseId) || warehouses[0],
    [warehouses, selectedWarehouseId]
  );

  const selectedProvider = useMemo(
    () =>
      shippingProviders.find((p) => p.id === selectedProviderId) ||
      shippingProviders[0],
    [shippingProviders, selectedProviderId]
  );

  const activeWarehouses = warehouses.filter((w) => w.isActive).length;
  const activeProviders = shippingProviders.filter((p) => p.isActive).length;
  const connectedProviders = shippingProviders.filter(
    (p) => p.isConnected
  ).length;

  const loadBranches = async () => {
    try {
      const data = await apiJson<any[]>("/branches");

      const mapped: WarehouseItem[] = Array.isArray(data)
        ? data.map((b) => ({
          id: String(b.id),
          code: String(b.id),
          name: String(b.name || b.id),
          type: "STORE",
          address: String(b.address || ""),
          manager: "",
          phone: String(b.phone || ""),
          isActive: Boolean(
            typeof b.isActive === "boolean" ? b.isActive : true
          ),
          allowRetailSale: true,
          allowOnlineAllocation: true,
          note: "",
        }))
        : [];

      setWarehouses(mapped);

      setSelectedWarehouseId((prev) => {
        if (prev && mapped.some((w) => w.id === prev)) return prev;
        return mapped[0]?.id || "";
      });

      setMapping((prev) => ({
        ...prev,
        webDefaultWarehouseId:
          prev.webDefaultWarehouseId || mapped[0]?.id || "",
        facebookDefaultWarehouseId:
          prev.facebookDefaultWarehouseId || mapped[0]?.id || "",
        tiktokDefaultWarehouseId:
          prev.tiktokDefaultWarehouseId || mapped[0]?.id || "",
      }));
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Không load được danh sách kho."
      );
    }
  };

  const loadVietQrBanks = async () => {
    try {
      const res = await fetch("https://api.vietqr.io/v2/banks", { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      const rows = Array.isArray(json?.data) ? json.data : [];
      const mapped: VietQrBankOption[] = rows
        .map((item: any) => ({
          bin: String(item?.bin || "").trim(),
          code: String(item?.code || "").trim(),
          shortName: String(item?.shortName || item?.short_name || "").trim(),
          name: String(item?.name || "").trim(),
          transferSupported: Number(item?.transferSupported ?? item?.isTransfer ?? 0),
        }))
        .filter((item: VietQrBankOption) => item.bin)
        .sort((a: VietQrBankOption, b: VietQrBankOption) => {
          if (a.transferSupported !== b.transferSupported) {
            return b.transferSupported - a.transferSupported;
          }
          return a.shortName.localeCompare(b.shortName, "vi");
        });
      setVietQrBanks(mapped);
    } catch {
      // Nếu VietQR tạm lỗi vẫn cho nhập tay mã BIN ở form bên dưới.
    }
  };

  useEffect(() => {
    void loadBranches();
    void loadPaymentSources();
    void loadPosBankAccounts();
    void loadVietQrBanks();
    void loadPickupLocationSettings();
    loadSalesChannels();
  }, []);

  useEffect(() => {
    if (!vietQrBanks.length) return;

    setPosBankAccounts((prev) =>
      prev.map((account) => {
        const matched = findVietQrBank(account, vietQrBanks);
        if (!matched) return account;
        if (account.bankCode === matched.bin && account.bankName === matched.shortName) {
          return account;
        }
        return {
          ...account,
          bankCode: matched.bin,
          bankName: matched.shortName || account.bankName,
        };
      }),
    );
  }, [vietQrBanks]);

  // Đọc/lưu cấu hình tập trung trong Railway PostgreSQL, không đọc localStorage khi vận hành.
  const getCustomAhamoveRows = (rows: PickupLocation[] = pickupLocations) =>
    normalizeCustomAhamovePickups(
      rows.filter((item) => item.carrier === "ahamove" && String(item.id).startsWith("ahamove-custom-")),
    );

  const persistPickupSettings = async (next: {
    carrierPickupMapping: CarrierPickupMapping;
    customAhamovePickups: PickupLocation[];
    ahamovePaymentMethod: AhamovePaymentMethod;
  }) => {
    return apiJson<typeof next>(PICKUP_SETTINGS_API, {
      method: "PUT",
      body: JSON.stringify(next),
    });
  };

  const saveCarrierPickupMapping = async () => {
    try {
      const saved = await persistPickupSettings({
        carrierPickupMapping: carrierPickupMappingDraft,
        customAhamovePickups: getCustomAhamoveRows(),
        ahamovePaymentMethod,
      });
      const next = saved.carrierPickupMapping || {};
      setCarrierPickupMapping(next);
      setCarrierPickupMappingDraft(next);
      setCarrierPickupMappingDirty(false);
      setMessage("Đã lưu mapping kho lấy hàng lên Railway PostgreSQL cho tất cả máy.");
    } catch (err) {
      setMessage(err instanceof Error ? `Không lưu được mapping lên Railway: ${err.message}` : "Không lưu được mapping lên Railway.");
    }
  };

  const saveAhamovePaymentMethod = async (method: AhamovePaymentMethod) => {
    const safeMethod = normalizeAhamovePaymentMethod(method);
    try {
      await persistPickupSettings({
        carrierPickupMapping: carrierPickupMappingDraft,
        customAhamovePickups: getCustomAhamoveRows(),
        ahamovePaymentMethod: safeMethod,
      });
      setAhamovePaymentMethod(safeMethod);
      setCarrierPickupMapping(carrierPickupMappingDraft);
      setCarrierPickupMappingDirty(false);
      setMessage(`Đã lưu thanh toán AhaMove lên Railway: ${safeMethod}.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Không lưu được thanh toán AhaMove.");
    }
  };

  // Chỉ chạy khi admin chủ động bấm nhập dữ liệu cũ trên chính máy từng cấu hình.
  // Không tự ghi đè cấu hình trung tâm từ localStorage.
  const importLegacyPickupSettings = async () => {
    try {
      const legacyMapping = safeJsonParse(localStorage.getItem(CARRIER_PICKUP_MAPPING_STORAGE_KEY));
      const legacyPickups = readCustomAhamovePickups();
      const legacyPayment = localStorage.getItem(AHAMOVE_PAYMENT_METHOD_STORAGE_KEY);
      const importedMapping = legacyMapping && typeof legacyMapping === "object" && !Array.isArray(legacyMapping)
        ? legacyMapping as CarrierPickupMapping : {};
      if (!Object.keys(importedMapping).length && !legacyPickups.length) {
        setMessage("Máy này không có cấu hình kho AhaMove cũ trong localStorage để nhập.");
        return;
      }
      const mergedMapping = { ...carrierPickupMappingDraft, ...importedMapping };
      const mergedPickups = [
        ...getCustomAhamoveRows().filter((item) => !legacyPickups.some((old) => String(old.id) === String(item.id))),
        ...legacyPickups,
      ];
      const saved = await persistPickupSettings({
        carrierPickupMapping: mergedMapping,
        customAhamovePickups: mergedPickups,
        ahamovePaymentMethod: normalizeAhamovePaymentMethod(legacyPayment || ahamovePaymentMethod),
      });
      setCarrierPickupMapping(saved.carrierPickupMapping || {});
      setCarrierPickupMappingDraft(saved.carrierPickupMapping || {});
      setCarrierPickupMappingDirty(false);
      setAhamovePaymentMethod(normalizeAhamovePaymentMethod(saved.ahamovePaymentMethod));
      await loadPickupLocationSettings();
      setMessage(`Đã nhập ${legacyPickups.length} kho AhaMove cũ và mapping lên Railway. Chưa xoá dữ liệu localStorage dự phòng.`);
    } catch (err) {
      setMessage(err instanceof Error ? `Nhập dữ liệu cũ thất bại: ${err.message}` : "Nhập dữ liệu cũ thất bại.");
    }
  };

  const resetCarrierPickupMappingDraft = () => {
    setCarrierPickupMappingDraft(carrierPickupMapping);
    setCarrierPickupMappingDirty(false);
    setMessage("Đã hoàn tác cấu hình kho lấy hàng chưa lưu.");
  };

  const updateCarrierPickupMapping = (
    warehouseId: string,
    carrier: PickupCarrier,
    pickupLocationId: string,
  ) => {
    setCarrierPickupMappingDraft((prev) => ({
      ...prev,
      [warehouseId]: {
        ...(prev[warehouseId] || {}),
        [carrier]: pickupLocationId || "",
      },
    }));
    setCarrierPickupMappingDirty(true);
  };

  const loadPickupLocationSettings = async () => {
    try {
      setPickupLocationsLoading(true);
      const [rows, settings] = await Promise.all([
        apiJson<PickupLocation[]>("/shipments/pickup-locations"),
        apiJson<{
          carrierPickupMapping?: CarrierPickupMapping;
          customAhamovePickups?: PickupLocation[];
          ahamovePaymentMethod?: AhamovePaymentMethod;
        }>(PICKUP_SETTINGS_API),
      ]);
      const backendRows = Array.isArray(rows) ? rows : [];
      const customRows = normalizeCustomAhamovePickups(settings.customAhamovePickups);
      const nextMapping = settings.carrierPickupMapping || {};
      setPickupLocations([
        ...backendRows.filter((item) => !String(item.id).startsWith("ahamove-custom-")),
        ...customRows,
      ]);
      setCarrierPickupMapping(nextMapping);
      setCarrierPickupMappingDraft(nextMapping);
      setCarrierPickupMappingDirty(false);
      setAhamovePaymentMethod(normalizeAhamovePaymentMethod(settings.ahamovePaymentMethod));
    } catch (err) {
      setMessage(err instanceof Error ? `Không tải được cấu hình kho từ Railway: ${err.message}` : "Không tải được cấu hình kho Railway.");
    } finally {
      setPickupLocationsLoading(false);
    }
  };

  const saveCustomAhamovePickups = async (items: PickupLocation[], mapping: CarrierPickupMapping = carrierPickupMappingDraft) => {
    const saved = await persistPickupSettings({
      carrierPickupMapping: mapping,
      customAhamovePickups: normalizeCustomAhamovePickups(items),
      ahamovePaymentMethod,
    });
    setCarrierPickupMapping(saved.carrierPickupMapping || {});
    setCarrierPickupMappingDraft(saved.carrierPickupMapping || {});
    setCarrierPickupMappingDirty(false);
  };

  const addManualAhamovePickup = async () => {
    const name = manualAhamovePickupForm.name.trim();
    const phone = manualAhamovePickupForm.phone.trim();
    const address = manualAhamovePickupForm.address.trim();
    const note = manualAhamovePickupForm.note.trim();

    if (!name || !phone || !address) {
      setMessage("Thiếu tên điểm lấy hàng, SĐT hoặc địa chỉ AhaMove.");
      return;
    }

    const next: PickupLocation & { note?: string; isCustom?: boolean } = {
      id: `ahamove-custom-${Date.now()}`,
      carrier: "ahamove",
      label: name,
      name,
      phone,
      address,
      note,
      isCustom: true,
    };

    const customRows = [...getCustomAhamoveRows(), next];
    try {
      await saveCustomAhamovePickups(customRows);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Không lưu được kho AhaMove lên Railway.");
      return;
    }
    setPickupLocations((prev) => [
      ...prev.filter((item) => String(item.id) !== String(next.id)),
      next,
    ]);
    setManualAhamovePickupForm({ name: "", phone: "", address: "", note: "" });
    setSelectedPickupCarrier("ahamove");
    setMessage("Đã thêm kho AhaMove vào Railway. Hãy map chi nhánh rồi bấm Lưu cấu hình.");
  };

  const deleteManualAhamovePickup = async (pickupId: string) => {
    const customRows = getCustomAhamoveRows().filter((item) => String(item.id) !== String(pickupId));
    const nextMapping: CarrierPickupMapping = {};
    Object.entries(carrierPickupMappingDraft).forEach(([warehouseId, value]) => {
      const row = (value || {}) as CarrierPickupMapping[string];
      nextMapping[warehouseId] = {
        ...row,
        ahamove: row.ahamove === pickupId ? "" : row.ahamove,
      };
    });
    try {
      await saveCustomAhamovePickups(customRows, nextMapping);
      setPickupLocations((prev) => prev.filter((item) => String(item.id) !== String(pickupId)));
      setMessage("Đã xoá kho AhaMove và mapping liên quan trên Railway.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Không xoá được kho AhaMove trên Railway.");
    }
  };

  const pickupOptionsByCarrier = (carrier: PickupCarrier) =>
    pickupLocations.filter((item) => item.carrier === carrier);

  const getSelectedPickupLocation = (warehouseId: string, carrier: PickupCarrier) => {
    const selectedId = carrierPickupMappingDraft[warehouseId]?.[carrier] || "";
    if (!selectedId) return null;
    return pickupLocations.find((item) => String(item.id) === String(selectedId)) || null;
  };

  const selectedPickupCarrierOptions = pickupOptionsByCarrier(selectedPickupCarrier);
  const selectedPickupCarrierMeta = PICKUP_CARRIER_META[selectedPickupCarrier];
  const selectedPickupProvider = shippingProviders.find(
    (provider) => provider.code.toUpperCase() === selectedPickupCarrierMeta.code,
  );
  const mappedPickupCount = warehouses.filter(
    (warehouse) => Boolean(carrierPickupMappingDraft[warehouse.id]?.[selectedPickupCarrier]),
  ).length;

  const loadSalesChannels = () => {
    try {
      const raw = localStorage.getItem(SALES_CHANNELS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      const list = Array.isArray(parsed) && parsed.length ? parsed : defaultSalesChannels;
      setSalesChannels(
        list
          .map((item: any, index: number) => ({
            id: String(item.id || item.code || `channel_${index}`),
            code: normalizeSalesChannelCode(item.code || item.id || ""),
            name: String(item.name || item.code || ""),
            isActive: typeof item.isActive === "boolean" ? item.isActive : true,
            sortOrder: Number(item.sortOrder || index + 1),
            note: String(item.note || ""),
          }))
          .filter((item: SalesChannelItem) => item.code && item.name)
          .sort((a: SalesChannelItem, b: SalesChannelItem) => a.sortOrder - b.sortOrder)
      );
    } catch {
      setSalesChannels(defaultSalesChannels);
    }
  };

  const saveSalesChannels = (items: SalesChannelItem[]) => {
    const cleaned = [...items]
      .map((item, index) => ({
        ...item,
        code: normalizeSalesChannelCode(item.code),
        name: String(item.name || "").trim(),
        sortOrder: Number(item.sortOrder || index + 1),
      }))
      .filter((item) => item.code && item.name)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    setSalesChannels(cleaned);
    localStorage.setItem(SALES_CHANNELS_STORAGE_KEY, JSON.stringify(cleaned));
    setMessage("Đã lưu kênh bán. Màn tạo đơn sẽ dùng danh sách này.");
  };

  const createSalesChannel = () => {
    const code = normalizeSalesChannelCode(salesChannelForm.code);
    const name = salesChannelForm.name.trim();

    if (!code || !name) {
      setMessage("Thiếu mã kênh bán hoặc tên hiển thị.");
      return;
    }

    if (salesChannels.some((item) => item.code === code)) {
      setMessage("Mã kênh bán đã tồn tại.");
      return;
    }

    const next: SalesChannelItem = {
      id: `${code.toLowerCase()}_${Date.now()}`,
      code,
      name,
      isActive: true,
      sortOrder: Number(salesChannelForm.sortOrder || salesChannels.length + 1),
      note: salesChannelForm.note.trim(),
    };

    saveSalesChannels([...salesChannels, next]);
    setSalesChannelForm({
      code: "",
      name: "",
      sortOrder: 0,
      note: "",
    });
  };

  const updateSalesChannel = (
    id: string,
    patch: Partial<SalesChannelItem>
  ) => {
    saveSalesChannels(
      salesChannels.map((item) =>
        item.id === id
          ? {
              ...item,
              ...patch,
              code:
                patch.code !== undefined
                  ? normalizeSalesChannelCode(patch.code)
                  : item.code,
            }
          : item
      )
    );
  };

  const deleteSalesChannel = (id: string) => {
    saveSalesChannels(salesChannels.filter((item) => item.id !== id));
  };
  const loadPosBankAccounts = async () => {
    try {
      const data = await apiJson<PosBankAccountItem[]>("/orders/pos-bank-accounts");
      const saved = Array.isArray(data) ? data : [];
      setPosBankAccounts(
        saved
          .slice()
          .sort((a, b) => Number(a.sortOrder || a.slot || 0) - Number(b.sortOrder || b.slot || 0)),
      );
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Không load được tài khoản QR POS.",
      );
    }
  };

  const updatePosBankAccount = (slot: number, patch: Partial<PosBankAccountItem>) => {
    setPosBankAccounts((prev) =>
      prev.map((item) => (item.slot === slot ? { ...item, ...patch } : item)),
    );
  };

  const addPosBankAccount = () => {
    setEditingQr(Math.max(0,...posBankAccounts.map(a=>Number(a.slot||0)))+1);
    setPosBankAccounts((prev) => {
      const nextSlot = prev.reduce((max, item) => Math.max(max, Number(item.slot || 0)), 0) + 1;
      return [...prev, makeEmptyPosBankAccount(nextSlot)];
    });
  };

  const removePosBankAccount = (slot: number) => {
    setEditingQr(null);
    setPosBankAccounts((prev) =>
      prev
        .filter((item) => item.slot !== slot)
        .map((item, index) => ({
          ...item,
          id: `pos-bank-${index + 1}`,
          slot: index + 1,
          sortOrder: (index + 1) * 10,
        })),
    );
  };

  const savePosBankAccounts = async () => {
    try {
      setSavingPosBankAccounts(true);
      setMessage("");
      const items = posBankAccounts.map((item, index) => {
        const matched = findVietQrBank(item, vietQrBanks);
        return {
          ...item,
          bankCode: matched?.bin || String(item.bankCode || "").trim(),
          bankName: matched?.shortName || String(item.bankName || "").trim(),
          id: `pos-bank-${index + 1}`,
          slot: index + 1,
          isActive: true,
          sortOrder: (index + 1) * 10,
        };
      });
      const saved = await apiJson<PosBankAccountItem[]>("/orders/pos-bank-accounts", {
        method: "PATCH",
        body: JSON.stringify({ items }),
      });
      const rows = Array.isArray(saved) ? saved : [];
      setPosBankAccounts(rows);
      setEditingQr(null);
      setBankRevision(n=>n+1);
      setMessage(`Đã lưu ${rows.length} tài khoản QR. Chọn chi nhánh được phép sử dụng ở bên dưới.`);
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Không lưu được tài khoản QR POS.",
      );
    } finally {
      setSavingPosBankAccounts(false);
    }
  };

  const loadPaymentSources = async () => {
    try {
      const data = await apiJson<PaymentSourceItem[]>("/payment-sources");
      setPaymentSources(Array.isArray(data) ? data : []);
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Không load được nguồn tiền."
      );
    }
  };

  const resetPaymentSourceForm = () => {
    setEditingPaymentSourceId("");
    setPaymentSourceForm({
      code: "",
      name: "",
      type: "CASH",
      branchId: "",
      sortOrder: 0,
      note: "",
    });
  };

  const startEditPaymentSource = (item: PaymentSourceItem) => {
    setEditingPaymentSourceId(item.id);
    setPaymentSourceForm({
      code: item.code || "",
      name: item.name || "",
      type: item.type || "CASH",
      branchId: item.branchId || "",
      sortOrder: Number(item.sortOrder || 0),
      note: item.note || "",
    });
    setMessage(`Đang sửa nguồn tiền: ${item.name || item.code}.`);
  };

  const updatePaymentSource = async () => {
    if (!editingPaymentSourceId) return;

    if (!paymentSourceForm.code.trim() || !paymentSourceForm.name.trim()) {
      setMessage("Thiếu mã nguồn tiền hoặc tên hiển thị.");
      return;
    }

    try {
      setSavingPaymentSource(true);
      setMessage("");

      await apiJson(`/payment-sources/${editingPaymentSourceId}`, {
        method: "PATCH",
        body: JSON.stringify({
          code: paymentSourceForm.code.trim(),
          name: paymentSourceForm.name.trim(),
          type: paymentSourceForm.type,
          branchId: paymentSourceForm.branchId || null,
          sortOrder: Number(paymentSourceForm.sortOrder || 0),
          note: paymentSourceForm.note.trim() || null,
        }),
      });

      await loadPaymentSources();
      resetPaymentSourceForm();
      setMessage("Đã cập nhật nguồn tiền.");
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Cập nhật nguồn tiền thất bại."
      );
    } finally {
      setSavingPaymentSource(false);
    }
  };

  const createPaymentSource = async () => {
    if (!paymentSourceForm.code.trim() || !paymentSourceForm.name.trim()) {
      setMessage("Thiếu mã nguồn tiền hoặc tên hiển thị.");
      return;
    }

    try {
      setSavingPaymentSource(true);
      setMessage("");

      await apiJson("/payment-sources", {
        method: "POST",
        body: JSON.stringify({
          code: paymentSourceForm.code.trim(),
          name: paymentSourceForm.name.trim(),
          type: paymentSourceForm.type,
          branchId: paymentSourceForm.branchId || null,
          sortOrder: Number(paymentSourceForm.sortOrder || 0),
          note: paymentSourceForm.note.trim() || null,
        }),
      });

      resetPaymentSourceForm();

      await loadPaymentSources();
      setMessage("Đã thêm nguồn tiền.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Tạo nguồn tiền thất bại.");
    } finally {
      setSavingPaymentSource(false);
    }
  };
  const saveWarehouseDetail = <K extends keyof WarehouseItem>(
    field: K,
    value: WarehouseItem[K]
  ) => {
    if (!selectedWarehouse) return;

    setWarehouses((prev) =>
      prev.map((w) =>
        w.id === selectedWarehouse.id ? { ...w, [field]: value } : w
      )
    );
    setMessage("");
  };

  const saveWarehouseToDb = async () => {
    if (!selectedWarehouseId) return;

    const latestWarehouse = warehouses.find((w) => w.id === selectedWarehouseId);
    if (!latestWarehouse) return;

    const newId = latestWarehouse.code.trim();
    const newName = latestWarehouse.name.trim();

    if (!newId) {
      setMessage("Thiếu mã kho.");
      return;
    }

    if (!newName) {
      setMessage("Thiếu tên kho.");
      return;
    }

    try {
      setSavingWarehouse(true);
      setMessage("");

      await apiJson(`/branches/${latestWarehouse.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          newId,
          name: newName,
          address: latestWarehouse.address?.trim() || "",
          phone: latestWarehouse.phone?.trim() || "",
          email: latestWarehouse.email?.trim() || "",
        }),
      });

      await loadBranches();
      setSelectedWarehouseId(newId);
      setMessage("Đã lưu thay đổi kho vào database.");
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Lưu thay đổi kho thất bại."
      );
    } finally {
      setSavingWarehouse(false);
    }
  };

const addWarehouse = async () => {
  if (!newWarehouse.code.trim() || !newWarehouse.name.trim()) {
    setMessage("Thiếu mã kho hoặc tên kho.");
    return;
  }

  try {
    await apiJson("/branches", {
      method: "POST",
      body: JSON.stringify({
        id: newWarehouse.code.trim(),
        name: newWarehouse.name.trim(),
        address: newWarehouse.address?.trim() || "",
        phone: newWarehouse.phone?.trim() || "",
      }),
    });

    await loadBranches();
    setSelectedWarehouseId(newWarehouse.code.trim());

    setNewWarehouse({
      code: "",
      name: "",
      type: "STORE",
      address: "",
      manager: "",
      phone: "",
      isActive: true,
      allowRetailSale: true,
      allowOnlineAllocation: true,
      note: "",
    });

    setMessage("Đã thêm kho mới vào database.");
  } catch (err) {
    setMessage(err instanceof Error ? err.message : "Tạo kho thất bại.");
  }
};

  const toggleWarehouse = async (warehouseId: string) => {
    try {
      await apiJson(`/branches/${warehouseId}/deactivate`, {
        method: "PATCH",
      });

      await loadBranches();
      setMessage("Đã đổi trạng thái kho.");
    } catch (err) {
      setMessage(
        err instanceof Error
          ? err.message
          : "Đổi trạng thái kho thất bại."
      );
    }
  };

  const deleteWarehouse = (warehouseId: string) => {
    const isUsedInMapping =
      mapping.webDefaultWarehouseId === warehouseId ||
      mapping.facebookDefaultWarehouseId === warehouseId ||
      mapping.tiktokDefaultWarehouseId === warehouseId;

    if (isUsedInMapping) {
      setMessage("Kho này đang được dùng trong mapping vận hành, chưa thể xóa.");
      return;
    }

    setMessage("Hiện chưa nối API xóa kho. Tạm dùng deactivate.");
  };

  const saveProviderDetail = <K extends keyof ShippingProviderItem>(
    field: K,
    value: ShippingProviderItem[K]
  ) => {
    if (!selectedProvider) return;
    setShippingProviders((prev) =>
      prev.map((p) =>
        p.id === selectedProvider.id ? { ...p, [field]: value } : p
      )
    );
    setMessage("Đã cập nhật hãng vận chuyển.");
  };

  const testProviderConnection = () => {
    if (!selectedProvider) return;
    setShippingProviders((prev) =>
      prev.map((p) =>
        p.id === selectedProvider.id
          ? { ...p, isConnected: !!p.apiKey && !!p.shopId }
          : p
      )
    );
    setMessage("Đã test kết nối local.");
  };

  const saveMapping = <K extends keyof OperationMapping>(
    key: K,
    value: OperationMapping[K]
  ) => {
    setMapping((prev) => ({ ...prev, [key]: value }));
    setMessage("Đã lưu mapping vận hành.");
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-neutral-900">
          Cấu hình
        </h2>
        <p className="mt-1 text-sm text-neutral-500">
          Quản lý kho, hãng vận chuyển, mapping vận hành và mẫu in mặc định.
        </p>
      </div>

      <div className="grid gap-4 xl:grid-cols-4">
        <StatCard
          title="Tổng kho"
          value={warehouses.length}
          sub="Bao gồm kho cửa hàng và kho online"
        />
        <StatCard
          title="Kho đang hoạt động"
          value={activeWarehouses}
          sub="Được dùng trong hệ thống"
        />
        <StatCard
          title="Hãng vận chuyển bật"
          value={activeProviders}
          sub="Có thể dùng để đẩy đơn"
        />
        <StatCard
          title="Đã kết nối"
          value={connectedProviders}
          sub="Test local token / shop id"
        />
      </div>

      {message ? (
        <Panel className="px-5 py-4">
          <p className="text-sm text-neutral-700">{message}</p>
        </Panel>
      ) : null}

      <Panel>
        <div className="flex flex-wrap gap-2 p-4">
          <button
            onClick={() => setTab("warehouses")}
            className={`rounded-full px-4 py-2 text-sm font-medium ${tab === "warehouses"
              ? "bg-neutral-900 text-white"
              : "border border-neutral-300 bg-white text-neutral-700"
              }`}
          >
            Kho hàng
          </button>
          <button
            onClick={() => setTab("shipping")}
            className={`rounded-full px-4 py-2 text-sm font-medium ${tab === "shipping"
              ? "bg-neutral-900 text-white"
              : "border border-neutral-300 bg-white text-neutral-700"
              }`}
          >
            Hãng vận chuyển
          </button>
          <button
            onClick={() => setTab("mapping")}
            className={`rounded-full px-4 py-2 text-sm font-medium ${tab === "mapping"
              ? "bg-neutral-900 text-white"
              : "border border-neutral-300 bg-white text-neutral-700"
              }`}
          >
            Mapping vận hành
          </button>
          <button
            onClick={() => setTab("printing")}
            className={`rounded-full px-4 py-2 text-sm font-medium ${tab === "printing"
              ? "bg-neutral-900 text-white"
              : "border border-neutral-300 bg-white text-neutral-700"
              }`}
          >
            Mẫu in
          </button>
          <button
            onClick={() => setTab("bankQr")}
            className={`rounded-full px-4 py-2 text-sm font-medium ${tab === "bankQr"
              ? "bg-neutral-900 text-white"
              : "border border-neutral-300 bg-white text-neutral-700"
              }`}
          >
            QR chuyển khoản & payOS
          </button>
          <button
            onClick={() => setTab("paymentSources")}
            className={`rounded-full px-4 py-2 text-sm font-medium ${tab === "paymentSources"
              ? "bg-neutral-900 text-white"
              : "border border-neutral-300 bg-white text-neutral-700"
              }`}
          >
            Nguồn tiền
          </button>

          {canManageRetailRules && (
            <button
              onClick={() => setTab("retail")}
              className={`rounded-full px-4 py-2 text-sm font-medium ${tab === "retail"
                ? "bg-neutral-900 text-white"
                : "border border-neutral-300 bg-white text-neutral-700"
                }`}
            >
              Bán lẻ
            </button>
          )}

          <button
            onClick={() => setTab("salesChannels")}
            className={`rounded-full px-4 py-2 text-sm font-medium ${tab === "salesChannels"
              ? "bg-neutral-900 text-white"
              : "border border-neutral-300 bg-white text-neutral-700"
              }`}
          >
            Kênh bán
          </button>

          <button
            onClick={() => setTab("security")}
            className={`rounded-full px-4 py-2 text-sm font-medium ${tab === "security"
              ? "bg-neutral-900 text-white"
              : "border border-neutral-300 bg-white text-neutral-700"
              }`}
          >
            Bảo mật
          </button>
        </div>

      </Panel>

      {tab === "warehouses" && (
        <div className="grid gap-6 xl:grid-cols-[1fr_1.05fr]">
          <Panel className="overflow-hidden">
            <div className="p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-xl font-semibold text-neutral-900">
                    Danh sách kho
                  </h3>
                  <p className="mt-1 text-sm text-neutral-500">
                    Chọn kho để chỉnh chi tiết và bật / tắt vai trò vận hành.
                  </p>
                </div>
                <Badge tone="blue">Warehouse config</Badge>
              </div>

              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-neutral-200 text-sm text-neutral-400">
                      <th className="pb-3 font-medium">Kho</th>
                      <th className="pb-3 font-medium">Loại</th>
                      <th className="pb-3 font-medium">Online</th>
                      <th className="pb-3 font-medium">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {warehouses.map((warehouse) => (
                      <tr
                        key={warehouse.id}
                        onClick={() => setSelectedWarehouseId(warehouse.id)}
                        className={`cursor-pointer border-b border-neutral-100 transition ${selectedWarehouseId === warehouse.id
                          ? "bg-neutral-50"
                          : "hover:bg-neutral-50"
                          }`}
                      >
                        <td className="py-4">
                          <div className="font-medium text-neutral-900">
                            {warehouse.name}
                          </div>
                          <div className="mt-1 text-xs text-neutral-400">
                            {warehouse.code}
                          </div>
                        </td>
                        <td className="py-4 text-sm text-neutral-700">
                          {warehouse.type}
                        </td>
                        <td className="py-4">
                          <Badge
                            tone={
                              warehouse.allowOnlineAllocation ? "blue" : "gray"
                            }
                          >
                            {warehouse.allowOnlineAllocation ? "Có" : "Không"}
                          </Badge>
                        </td>
                        <td className="py-4">
                          <Badge tone={warehouse.isActive ? "green" : "gray"}>
                            {warehouse.isActive ? "ACTIVE" : "INACTIVE"}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Panel>

          <div className="space-y-6">
            <Panel className="p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-xl font-semibold text-neutral-900">
                    Chi tiết kho
                  </h3>
                  <p className="mt-1 text-sm text-neutral-500">
                    Đây là nơi thay cho kho mặc định hard-code trước đó.
                  </p>
                </div>

                {selectedWarehouse && (
                  <div className="flex items-center gap-2">
                    <Button
                      onClick={() => void saveWarehouseToDb()}
                      disabled={savingWarehouse}
                    >
                      {savingWarehouse ? "Đang lưu..." : "Lưu thay đổi"}
                    </Button>

                    <Button
                      variant="secondary"
                      onClick={() => toggleWarehouse(selectedWarehouse.id)}
                    >
                      {selectedWarehouse.isActive ? "Tắt kho" : "Bật kho"}
                    </Button>
                    <Button
                      variant="danger"
                      onClick={() => deleteWarehouse(selectedWarehouse.id)}
                    >
                      Xóa kho
                    </Button>
                  </div>
                )}
              </div>

              {selectedWarehouse && (
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <input
                    className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                    value={selectedWarehouse.name}
                    onChange={(e) =>
                      saveWarehouseDetail("name", e.target.value)
                    }
                    placeholder="Tên kho"
                  />

                  <input
                    className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                    value={selectedWarehouse.code}
                    onChange={(e) =>
                      saveWarehouseDetail("code", e.target.value)
                    }
                    placeholder="Mã kho"
                  />

                  <select
                    className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                    value={selectedWarehouse.type}
                    onChange={(e) =>
                      saveWarehouseDetail(
                        "type",
                        e.target.value as WarehouseItem["type"]
                      )
                    }
                  >
                    <option value="STORE">STORE</option>
                    <option value="ONLINE">ONLINE</option>
                    <option value="MAIN">MAIN</option>
                  </select>

                  <input
                    className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                    value={selectedWarehouse.manager}
                    onChange={(e) =>
                      saveWarehouseDetail("manager", e.target.value)
                    }
                    placeholder="Người phụ trách"
                  />

                  <input
                    className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none md:col-span-2"
                    value={selectedWarehouse.address}
                    onChange={(e) =>
                      saveWarehouseDetail("address", e.target.value)
                    }
                    placeholder="Địa chỉ"
                  />

                  <input
                    className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                    value={selectedWarehouse.phone}
                    onChange={(e) =>
                      saveWarehouseDetail("phone", e.target.value)
                    }
                    placeholder="Số điện thoại"
                  />

                  <input
                    className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                    value={selectedWarehouse.note}
                    onChange={(e) =>
                      saveWarehouseDetail("note", e.target.value)
                    }
                    placeholder="Ghi chú"
                  />

                  <label className="flex items-center gap-3 rounded-2xl border border-neutral-200 px-4 py-3 text-sm text-neutral-700">
                    <input
                      type="checkbox"
                      checked={selectedWarehouse.allowRetailSale}
                      onChange={(e) =>
                        saveWarehouseDetail(
                          "allowRetailSale",
                          e.target.checked
                        )
                      }
                    />
                    Cho bán trực tiếp tại kho này
                  </label>

                  <label className="flex items-center gap-3 rounded-2xl border border-neutral-200 px-4 py-3 text-sm text-neutral-700">
                    <input
                      type="checkbox"
                      checked={selectedWarehouse.allowOnlineAllocation}
                      onChange={(e) =>
                        saveWarehouseDetail(
                          "allowOnlineAllocation",
                          e.target.checked
                        )
                      }
                    />
                    Cho phân bổ tồn online
                  </label>
                </div>
              )}
            </Panel>

            <Panel className="p-5">
              <h3 className="text-xl font-semibold text-neutral-900">
                Thêm kho mới
              </h3>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <input
                  className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                  value={newWarehouse.name}
                  onChange={(e) =>
                    setNewWarehouse((prev) => ({
                      ...prev,
                      name: e.target.value,
                    }))
                  }
                  placeholder="Tên kho"
                />

                <input
                  className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                  value={newWarehouse.code}
                  onChange={(e) =>
                    setNewWarehouse((prev) => ({
                      ...prev,
                      code: e.target.value,
                    }))
                  }
                  placeholder="Mã kho"
                />

                <select
                  className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                  value={newWarehouse.type}
                  onChange={(e) =>
                    setNewWarehouse((prev) => ({
                      ...prev,
                      type: e.target.value as WarehouseItem["type"],
                    }))
                  }
                >
                  <option value="STORE">STORE</option>
                  <option value="ONLINE">ONLINE</option>
                  <option value="MAIN">MAIN</option>
                </select>

                <input
                  className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                  value={newWarehouse.manager}
                  onChange={(e) =>
                    setNewWarehouse((prev) => ({
                      ...prev,
                      manager: e.target.value,
                    }))
                  }
                  placeholder="Người phụ trách"
                />

                <input
                  className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none md:col-span-2"
                  value={newWarehouse.address}
                  onChange={(e) =>
                    setNewWarehouse((prev) => ({
                      ...prev,
                      address: e.target.value,
                    }))
                  }
                  placeholder="Địa chỉ"
                />

                <input
                  className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                  value={newWarehouse.phone}
                  onChange={(e) =>
                    setNewWarehouse((prev) => ({
                      ...prev,
                      phone: e.target.value,
                    }))
                  }
                  placeholder="Số điện thoại"
                />

                <input
                  className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                  value={newWarehouse.note}
                  onChange={(e) =>
                    setNewWarehouse((prev) => ({
                      ...prev,
                      note: e.target.value,
                    }))
                  }
                  placeholder="Ghi chú"
                />

                <label className="flex items-center gap-3 rounded-2xl border border-neutral-200 px-4 py-3 text-sm text-neutral-700">
                  <input
                    type="checkbox"
                    checked={newWarehouse.allowRetailSale}
                    onChange={(e) =>
                      setNewWarehouse((prev) => ({
                        ...prev,
                        allowRetailSale: e.target.checked,
                      }))
                    }
                  />
                  Cho bán trực tiếp
                </label>

                <label className="flex items-center gap-3 rounded-2xl border border-neutral-200 px-4 py-3 text-sm text-neutral-700">
                  <input
                    type="checkbox"
                    checked={newWarehouse.allowOnlineAllocation}
                    onChange={(e) =>
                      setNewWarehouse((prev) => ({
                        ...prev,
                        allowOnlineAllocation: e.target.checked,
                      }))
                    }
                  />
                  Cho phân bổ online
                </label>
              </div>

              <div className="mt-4">
                <Button onClick={() => void addWarehouse()}>
                  Lưu kho mới
                </Button>
              </div>
            </Panel>
          </div>
        </div>
      )}

      {tab === "shipping" && (
        <div className="grid gap-6 xl:grid-cols-[1fr_1.05fr]">
          <Panel className="overflow-hidden">
            <div className="p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-xl font-semibold text-neutral-900">
                    Hãng vận chuyển
                  </h3>
                  <p className="mt-1 text-sm text-neutral-500">
                    Bật / tắt hãng và lưu token, shop id để chuẩn bị nối API thật.
                  </p>
                </div>
                <Badge tone="blue">Shipping providers</Badge>
              </div>

              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-neutral-200 text-sm text-neutral-400">
                      <th className="pb-3 font-medium">Hãng</th>
                      <th className="pb-3 font-medium">Mode</th>
                      <th className="pb-3 font-medium">Kết nối</th>
                      <th className="pb-3 font-medium">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shippingProviders.map((provider) => (
                      <tr
                        key={provider.id}
                        onClick={() => setSelectedProviderId(provider.id)}
                        className={`cursor-pointer border-b border-neutral-100 transition ${selectedProviderId === provider.id
                          ? "bg-neutral-50"
                          : "hover:bg-neutral-50"
                          }`}
                      >
                        <td className="py-4">
                          <div className="font-medium text-neutral-900">
                            {provider.name}
                          </div>
                          <div className="mt-1 text-xs text-neutral-400">
                            {provider.code}
                          </div>
                        </td>
                        <td className="py-4 text-sm text-neutral-700">
                          {provider.mode}
                        </td>
                        <td className="py-4">
                          <Badge tone={provider.isConnected ? "green" : "gray"}>
                            {provider.isConnected ? "Connected" : "Not connected"}
                          </Badge>
                        </td>
                        <td className="py-4">
                          <Badge tone={provider.isActive ? "blue" : "gray"}>
                            {provider.isActive ? "ACTIVE" : "INACTIVE"}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Panel>

          <Panel className="p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-xl font-semibold text-neutral-900">
                  Chi tiết kết nối
                </h3>
                <p className="mt-1 text-sm text-neutral-500">
                  Tạm thời mới lưu local. Hôm sau sẽ nối API thật.
                </p>
              </div>
              {selectedProvider && (
                <Badge tone={selectedProvider.isConnected ? "green" : "amber"}>
                  {selectedProvider.isConnected ? "Đã test OK" : "Chưa test"}
                </Badge>
              )}
            </div>

            {selectedProvider && (
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <input
                  className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                  value={selectedProvider.code}
                  onChange={(e) => saveProviderDetail("code", e.target.value)}
                  placeholder="Mã hãng"
                />
                <input
                  className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                  value={selectedProvider.name}
                  onChange={(e) => saveProviderDetail("name", e.target.value)}
                  placeholder="Tên hãng"
                />
                <select
                  className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                  value={selectedProvider.mode}
                  onChange={(e) =>
                    saveProviderDetail(
                      "mode",
                      e.target.value as ShippingProviderItem["mode"]
                    )
                  }
                >
                  <option value="SANDBOX">SANDBOX</option>
                  <option value="PRODUCTION">PRODUCTION</option>
                </select>
                <label className="flex items-center gap-3 rounded-2xl border border-neutral-200 px-4 py-3 text-sm text-neutral-700">
                  <input
                    type="checkbox"
                    checked={selectedProvider.isActive}
                    onChange={(e) =>
                      saveProviderDetail("isActive", e.target.checked)
                    }
                  />
                  Bật hãng này
                </label>

                <input
                  className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none md:col-span-2"
                  value={selectedProvider.apiKey}
                  onChange={(e) => saveProviderDetail("apiKey", e.target.value)}
                  placeholder="API key / token"
                />
                <input
                  className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none md:col-span-2"
                  value={selectedProvider.shopId}
                  onChange={(e) => saveProviderDetail("shopId", e.target.value)}
                  placeholder="Shop ID / Client ID"
                />
                <input
                  className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none md:col-span-2"
                  value={selectedProvider.note}
                  onChange={(e) => saveProviderDetail("note", e.target.value)}
                  placeholder="Ghi chú"
                />
              </div>
            )}

            <div className="mt-4 flex gap-3">
              <Button variant="secondary" onClick={testProviderConnection}>
                Test kết nối
              </Button>
            </div>
          </Panel>

          <Panel className="p-5 xl:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h3 className="text-xl font-semibold text-neutral-900">
                  Cấu hình kho lấy hàng mặc định
                </h3>
                <p className="mt-1 max-w-3xl text-sm text-neutral-500">
                  Thiết lập giống Sapo: mỗi chi nhánh nội bộ map với một kho gửi của từng hãng. Màn tạo đơn chỉ chọn hãng, hệ thống tự lấy đúng kho theo chi nhánh đang làm việc.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={pickupLocations.length ? "green" : "amber"}>
                  {pickupLocationsLoading
                    ? "Đang tải..."
                    : `${pickupLocations.length} kho hãng`}
                </Badge>
                <Button variant="secondary" onClick={() => void importLegacyPickupSettings()}>
                  Nhập cấu hình cũ từ máy này
                </Button>
                <Button variant="secondary" onClick={() => void loadPickupLocationSettings()}>
                  Tải lại kho hãng
                </Button>
                <Button
                  variant="secondary"
                  onClick={resetCarrierPickupMappingDraft}
                  disabled={!carrierPickupMappingDirty}
                >
                  Hoàn tác
                </Button>
                <Button
                  onClick={saveCarrierPickupMapping}
                  disabled={!carrierPickupMappingDirty}
                >
                  Lưu cấu hình
                </Button>
              </div>
            </div>

            <div className="mt-5 grid gap-3 md:grid-cols-4">
              {(["ghn", "spx", "viettelpost", "ahamove"] as PickupCarrier[]).map((carrier) => {
                const meta = PICKUP_CARRIER_META[carrier];
                const count = pickupOptionsByCarrier(carrier).length;
                const mapped = warehouses.filter(
                  (warehouse) => Boolean(carrierPickupMappingDraft[warehouse.id]?.[carrier]),
                ).length;

                return (
                  <button
                    key={carrier}
                    onClick={() => setSelectedPickupCarrier(carrier)}
                    className={`rounded-3xl border p-4 text-left transition ${
                      selectedPickupCarrier === carrier
                        ? meta.accent
                        : "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-lg font-semibold">{meta.label}</div>
                      <Badge tone={count ? "green" : "amber"}>{count} kho</Badge>
                    </div>
                    <div className="mt-2 text-xs opacity-80">{meta.hint}</div>
                    <div className="mt-3 text-sm font-medium">
                      Đã map {mapped}/{warehouses.length || 0} chi nhánh
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 rounded-3xl border border-orange-200 bg-orange-50 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h4 className="text-base font-semibold text-orange-950">
                    Thanh toán phí ship AhaMove mặc định
                  </h4>
                  <p className="mt-1 text-sm text-orange-800">
                    Cấu hình này áp dụng cho cả báo giá và tạo đơn AhaMove. Staging AhaMove yêu cầu gửi payment_method ngay từ bước báo giá.
                  </p>
                </div>
                <Badge tone="amber">{ahamovePaymentMethod}</Badge>
              </div>

              <div className="mt-4 grid gap-3 md:grid-cols-3">
                {AHAMOVE_PAYMENT_METHOD_OPTIONS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => saveAhamovePaymentMethod(item.value)}
                    className={`rounded-2xl border bg-white p-4 text-left transition ${
                      ahamovePaymentMethod === item.value
                        ? "border-orange-500 ring-2 ring-orange-200"
                        : "border-orange-100 hover:border-orange-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-sm font-semibold text-neutral-950">
                        {item.label}
                      </div>
                      <span
                        className={`h-3 w-3 rounded-full border ${
                          ahamovePaymentMethod === item.value
                            ? "border-orange-600 bg-orange-600"
                            : "border-orange-200 bg-white"
                        }`}
                      />
                    </div>
                    <div className="mt-2 text-xs leading-5 text-neutral-600">
                      {item.description}
                    </div>
                    <div className="mt-3 rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700">
                      payment_method: {item.value}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 grid gap-5 xl:grid-cols-[360px_1fr]">
              <div className="space-y-4">
                <div className={`rounded-3xl border p-5 ${selectedPickupCarrierMeta.accent}`}>
                  <div className="text-sm font-medium opacity-80">Hãng đang cấu hình</div>
                  <div className="mt-1 text-3xl font-semibold tracking-tight">
                    {selectedPickupCarrierMeta.label}
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                    <div className="rounded-2xl bg-white/70 p-3">
                      <div className="text-xs opacity-70">Kho lấy được</div>
                      <div className="mt-1 text-xl font-semibold">
                        {selectedPickupCarrierOptions.length}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-white/70 p-3">
                      <div className="text-xs opacity-70">Chi nhánh đã map</div>
                      <div className="mt-1 text-xl font-semibold">
                        {mappedPickupCount}/{warehouses.length || 0}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-3xl border border-neutral-200 bg-neutral-50 p-5">
                  <div className="text-sm font-semibold text-neutral-900">
                    Thông tin kết nối
                  </div>
                  <div className="mt-3 space-y-3 text-sm text-neutral-600">
                    <div className="flex justify-between gap-3">
                      <span>Mã hãng</span>
                      <span className="font-medium text-neutral-900">
                        {selectedPickupProvider?.code || selectedPickupCarrierMeta.code}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span>Mode</span>
                      <span className="font-medium text-neutral-900">
                        {selectedPickupProvider?.mode || "ENV"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span>Kết nối</span>
                      <Badge tone={selectedPickupProvider?.isConnected ? "green" : "amber"}>
                        {selectedPickupProvider?.isConnected ? "Connected" : "Dùng env/backend"}
                      </Badge>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span>Trạng thái</span>
                      <Badge tone={selectedPickupProvider?.isActive !== false ? "blue" : "gray"}>
                        {selectedPickupProvider?.isActive !== false ? "ACTIVE" : "INACTIVE"}
                      </Badge>
                    </div>
                  </div>
                </div>

                <div className="rounded-3xl border border-neutral-200 bg-white p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-sm font-semibold text-neutral-900">
                      Danh sách kho hãng đọc được
                    </div>
                    {selectedPickupCarrier === "ahamove" ? (
                      <Badge tone="blue">Có thể thêm thủ công</Badge>
                    ) : null}
                  </div>

                  {selectedPickupCarrier === "ahamove" ? (
                    <div className="mt-3 rounded-2xl border border-orange-200 bg-orange-50 p-3">
                      <div className="text-sm font-semibold text-orange-800">
                        Thêm điểm lấy hàng AhaMove thủ công
                      </div>
                      <div className="mt-3 grid gap-2">
                        <input
                          className="h-10 rounded-2xl border border-orange-200 bg-white px-3 text-sm outline-none"
                          value={manualAhamovePickupForm.name}
                          onChange={(e) =>
                            setManualAhamovePickupForm((prev) => ({
                              ...prev,
                              name: e.target.value,
                            }))
                          }
                          placeholder="Tên điểm lấy hàng, VD: The 1970 Thái Hà"
                        />
                        <input
                          className="h-10 rounded-2xl border border-orange-200 bg-white px-3 text-sm outline-none"
                          value={manualAhamovePickupForm.phone}
                          onChange={(e) =>
                            setManualAhamovePickupForm((prev) => ({
                              ...prev,
                              phone: e.target.value,
                            }))
                          }
                          placeholder="SĐT lấy hàng"
                        />
                        <textarea
                          className="min-h-[76px] rounded-2xl border border-orange-200 bg-white px-3 py-2 text-sm outline-none"
                          value={manualAhamovePickupForm.address}
                          onChange={(e) =>
                            setManualAhamovePickupForm((prev) => ({
                              ...prev,
                              address: e.target.value,
                            }))
                          }
                          placeholder="Địa chỉ lấy hàng đầy đủ"
                        />
                        <input
                          className="h-10 rounded-2xl border border-orange-200 bg-white px-3 text-sm outline-none"
                          value={manualAhamovePickupForm.note}
                          onChange={(e) =>
                            setManualAhamovePickupForm((prev) => ({
                              ...prev,
                              note: e.target.value,
                            }))
                          }
                          placeholder="Ghi chú nội bộ, không bắt buộc"
                        />
                        <Button onClick={addManualAhamovePickup}>
                          Thêm điểm AhaMove
                        </Button>
                      </div>
                      <div className="mt-2 text-xs text-orange-700">
                        Điểm thủ công sẽ được ưu tiên khi đã map chi nhánh. Nếu chưa map, backend vẫn fallback về env Railway.
                      </div>
                    </div>
                  ) : null}

                  <div className="mt-3 max-h-[360px] space-y-2 overflow-y-auto pr-1">
                    {selectedPickupCarrierOptions.length ? (
                      selectedPickupCarrierOptions.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-2xl border border-neutral-200 bg-neutral-50 p-3 text-sm"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-semibold text-neutral-900">
                                {item.name || item.label || item.id}
                              </div>
                              <div className="mt-1 text-xs text-neutral-500">
                                {item.address || "Chưa có địa chỉ"}
                              </div>
                              <div className="mt-2 text-xs font-medium text-neutral-700">
                                {getPickupCode(item, selectedPickupCarrier)}
                              </div>
                            </div>
                            {selectedPickupCarrier === "ahamove" && String(item.id).startsWith("ahamove-custom-") ? (
                              <button
                                type="button"
                                onClick={() => deleteManualAhamovePickup(String(item.id))}
                                className="rounded-full border border-red-200 bg-white px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                              >
                                Xoá
                              </button>
                            ) : null}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 p-4 text-sm text-neutral-500">
                        Chưa đọc được kho của hãng này. Kiểm tra token/env hoặc bấm tải lại kho hãng.
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="overflow-hidden rounded-3xl border border-neutral-200 bg-white">
                <div className="grid grid-cols-[190px_1.2fr_1.4fr_1fr] border-b border-neutral-200 bg-neutral-50 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-neutral-400">
                  <div>Chi nhánh Sapo</div>
                  <div>Địa chỉ chi nhánh</div>
                  <div>Kho {selectedPickupCarrierMeta.label}</div>
                  <div>Thông tin kho gửi</div>
                </div>

                <div className="divide-y divide-neutral-100">
                  {warehouses.map((warehouse) => {
                    const selected = getSelectedPickupLocation(warehouse.id, selectedPickupCarrier);
                    const selectedId =
                      carrierPickupMappingDraft[warehouse.id]?.[selectedPickupCarrier] || "";

                    return (
                      <div
                        key={`${selectedPickupCarrier}-${warehouse.id}`}
                        className="grid grid-cols-[190px_1.2fr_1.4fr_1fr] gap-4 px-4 py-4 text-sm"
                      >
                        <div>
                          <div className="font-semibold text-neutral-900">
                            {warehouse.name}
                          </div>
                          <div className="mt-1 text-xs text-neutral-400">
                            {warehouse.code}
                          </div>
                        </div>
                        <div className="text-neutral-600">
                          {warehouse.address || "Chưa có địa chỉ chi nhánh"}
                        </div>
                        <div>
                          <select
                            className="h-11 w-full rounded-2xl border border-neutral-300 bg-white px-3 text-sm outline-none"
                            value={selectedId}
                            onChange={(e) =>
                              updateCarrierPickupMapping(
                                warehouse.id,
                                selectedPickupCarrier,
                                e.target.value,
                              )
                            }
                          >
                            <option value="">Dùng mặc định backend</option>
                            {selectedPickupCarrierOptions.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.name || item.label || item.address || item.id}
                              </option>
                            ))}
                          </select>
                          <div className="mt-2 text-xs text-neutral-400">
                            {selected
                              ? getPickupCode(selected, selectedPickupCarrier)
                              : "Chưa map riêng, sẽ dùng env/backend fallback"}
                          </div>
                        </div>
                        <div>
                          {selected ? (
                            <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-600">
                              <div className="font-semibold text-neutral-900">
                                {selected.name || selected.label || "Kho hãng"}
                              </div>
                              <div className="mt-1">{selected.phone || "Chưa có SĐT"}</div>
                              <div className="mt-1 line-clamp-3">
                                {selected.address || "Chưa có địa chỉ"}
                              </div>
                            </div>
                          ) : (
                            <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 p-3 text-xs text-neutral-400">
                              Dùng mặc định backend
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="mt-4 rounded-3xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              Bấm <b>Lưu cấu hình</b> sau khi map kho. Với AhaMove, điểm lấy hàng thủ công sẽ ưu tiên hơn env Railway khi chi nhánh đã map vào điểm đó. Với SPX, hệ thống sẽ dùng kho SPX backend trả về hoặc fallback env SPX_USER_ID/SPX_USER_SECRET. Cấu hình hiện lưu tập trung trên Railway PostgreSQL. Nếu trước đây admin đã cài kho trên một máy khác, mở máy đó và bấm <b>Nhập cấu hình cũ từ máy này</b> một lần để chuyển các kho và mapping từ localStorage lên Railway. Không tự xoá bản cũ.
            </div>
          </Panel>

        </div>
      )}

      {tab === "mapping" && (
        <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
          <Panel className="p-5">
            <h3 className="text-xl font-semibold text-neutral-900">
              Kho mặc định theo nguồn đơn
            </h3>
            <div className="mt-4 space-y-4">
              <div>
                <p className="mb-2 text-sm text-neutral-500">Website</p>
                <select
                  className="h-12 w-full rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                  value={mapping.webDefaultWarehouseId}
                  onChange={(e) =>
                    saveMapping("webDefaultWarehouseId", e.target.value)
                  }
                >
                  {warehouses.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                      {warehouse.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <p className="mb-2 text-sm text-neutral-500">Facebook</p>
                <select
                  className="h-12 w-full rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                  value={mapping.facebookDefaultWarehouseId}
                  onChange={(e) =>
                    saveMapping("facebookDefaultWarehouseId", e.target.value)
                  }
                >
                  {warehouses.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                      {warehouse.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <p className="mb-2 text-sm text-neutral-500">TikTok</p>
                <select
                  className="h-12 w-full rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                  value={mapping.tiktokDefaultWarehouseId}
                  onChange={(e) =>
                    saveMapping("tiktokDefaultWarehouseId", e.target.value)
                  }
                >
                  {warehouses.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                      {warehouse.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </Panel>

          <Panel className="p-5">
            <h3 className="text-xl font-semibold text-neutral-900">
              Hãng vận chuyển mặc định
            </h3>
            <div className="mt-4 space-y-4">
              <div>
                <p className="mb-2 text-sm text-neutral-500">COD mặc định</p>
                <select
                  className="h-12 w-full rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                  value={mapping.defaultCodProviderId}
                  onChange={(e) =>
                    saveMapping("defaultCodProviderId", e.target.value)
                  }
                >
                  {shippingProviders.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <p className="mb-2 text-sm text-neutral-500">Nội thành mặc định</p>
                <select
                  className="h-12 w-full rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                  value={mapping.defaultInnerCityProviderId}
                  onChange={(e) =>
                    saveMapping("defaultInnerCityProviderId", e.target.value)
                  }
                >
                  {shippingProviders.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-3xl border border-neutral-200 bg-neutral-50 p-4">
                <p className="text-sm font-medium text-neutral-800">
                  Gợi ý vận hành
                </p>
                <div className="mt-2 space-y-1 text-sm text-neutral-500">
                  <p>• Web / Facebook / TikTok nên map về kho online trước.</p>
                  <p>• Kho cửa hàng chỉ bật online allocation khi muốn chia tồn.</p>
                  <p>• Hãng nội thành có thể để Ahamove hoặc Lalamove sau.</p>
                </div>
              </div>
            </div>
          </Panel>
        </div>
      )}
      {tab === "bankQr" && (
        <div className="mx-auto max-w-5xl rounded-2xl bg-[#f5f5f7] p-3 sm:p-5">
          <QrManagement key={bankRevision} branches={warehouses} renderAccounts={channels=><>
            <div className="flex flex-wrap items-center gap-2 pb-1">
              <h3 className="mr-auto text-base font-semibold tracking-tight">Tài khoản QR · {posBankAccounts.length}</h3>
              <button type="button" className="rounded-lg border border-black/10 bg-white px-3 py-1.5 text-xs font-medium shadow-sm hover:bg-neutral-50" disabled={savingPosBankAccounts} onClick={addPosBankAccount}>+ Thêm tài khoản</button>
              <button type="button" className="rounded-lg bg-[#0066cc] px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-blue-700 disabled:opacity-50" onClick={()=>void savePosBankAccounts()} disabled={savingPosBankAccounts}>{savingPosBankAccounts?"Đang lưu…":"Lưu tài khoản"}</button>
            </div>
            <div className="divide-y divide-neutral-100 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm">
              {!posBankAccounts.length && <p className="p-4 text-sm text-neutral-500">Chưa có tài khoản QR.</p>}
              {posBankAccounts.map(account=>{
                const open=editingQr===account.slot;
                const bin=findVietQrBank(account,vietQrBanks)?.bin||account.bankCode;
                const number=String(account.accountNumber||"").replace(/\s/g,"");
                const linked=channels?.some(c=>c.bin===bin&&c.accountNumber===number);
                return <div key={account.slot}>
                  <button type="button" aria-expanded={open} onClick={()=>setEditingQr(open?null:account.slot)}
                    className={"grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 px-3 py-1.5 text-left text-[13px] leading-4 focus-visible:outline-offset-[-2px] md:grid-cols-[1fr_1.2fr_88px_16px] "+(open?"bg-blue-50":"hover:bg-neutral-50")}>
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{account.label||"Tài khoản "+account.slot}</span>
                      <span className="block truncate text-xs text-neutral-500">{account.bankName||bin||"Chọn ngân hàng"}</span>
                    </span>
                    <span className="col-start-1 row-start-2 min-w-0 md:col-start-2 md:row-start-1">
                      <span className="block break-all font-medium tabular-nums">{number||"Chưa nhập STK"}</span>
                      <span className="block truncate text-xs text-neutral-500">{account.accountName}</span>
                    </span>
                    <span className={"justify-self-end rounded-full px-2 py-0.5 text-[11px] font-medium "+(linked?"bg-emerald-50 text-emerald-800":"bg-neutral-100 text-neutral-600")}>{!channels||!bin||!number?"—":linked?"payOS":"VietQR"}</span>
                    <span aria-hidden className={"justify-self-center text-base text-neutral-400 "+(open?"rotate-90":"")}>›</span>
                  </button>
                  {open&&<fieldset disabled={savingPosBankAccounts} className="min-w-0 bg-neutral-50 p-3">
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  <input aria-label="Tên gợi nhớ" className="h-8 w-full min-w-0 rounded-lg border border-neutral-200 bg-white px-2 text-[13px] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    value={account.label}
                    onChange={(e) => updatePosBankAccount(account.slot, { label: e.target.value })}
                    placeholder="Tên gợi nhớ, VD: VCB Hà Kiều Anh"
                  />
                  {vietQrBanks.length ? (
                    <select aria-label="Ngân hàng VietQR" className="h-8 w-full min-w-0 rounded-lg border border-neutral-200 bg-white px-2 text-[13px] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                      value={account.bankCode}
                      onChange={(e) => {
                        const bank = vietQrBanks.find((item) => item.bin === e.target.value);
                        updatePosBankAccount(account.slot, {
                          bankCode: bank?.bin || e.target.value,
                          bankName: bank?.shortName || account.bankName,
                        });
                      }}
                    >
                      <option value="">Chọn ngân hàng VietQR</option>
                      {!vietQrBanks.some((item) => item.bin === account.bankCode) && account.bankCode ? (
                        <option value={account.bankCode}>Mã đang lưu: {account.bankCode}</option>
                      ) : null}
                      {vietQrBanks
                        .filter((bank) => bank.transferSupported === 1)
                        .map((bank) => (
                          <option key={bank.bin} value={bank.bin}>
                            {bank.shortName} · {bank.bin}
                          </option>
                        ))}
                    </select>
                  ) : (
                    <input aria-label="Mã BIN" className="h-8 w-full min-w-0 rounded-lg border border-neutral-200 bg-white px-2 text-[13px] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                      value={account.bankCode}
                      onChange={(e) => updatePosBankAccount(account.slot, { bankCode: e.target.value.toUpperCase() })}
                      placeholder="Mã BIN VietQR, VD: 970436"
                    />
                  )}
                  <input aria-label="Tên ngân hàng" className="h-8 w-full min-w-0 rounded-lg border border-neutral-200 bg-white px-2 text-[13px] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    value={account.bankName}
                    onChange={(e) => updatePosBankAccount(account.slot, { bankName: e.target.value })}
                    placeholder="Tên ngân hàng"
                    readOnly={vietQrBanks.length > 0}
                  />
                  <input aria-label="Số tài khoản" className="h-8 w-full min-w-0 rounded-lg border border-neutral-200 bg-white px-2 text-[13px] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    value={account.accountNumber}
                    onChange={(e) => updatePosBankAccount(account.slot, { accountNumber: e.target.value.replace(/\s+/g, "") })}
                    placeholder="Số tài khoản"
                  />
                  <input aria-label="Chủ tài khoản" className="h-8 w-full min-w-0 rounded-lg border border-neutral-200 bg-white px-2 text-[13px] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    value={account.accountName}
                    onChange={(e) => updatePosBankAccount(account.slot, { accountName: e.target.value.toUpperCase() })}
                    placeholder="Tên chủ tài khoản"
                  />

                    </div>
                    <div className="mt-2 flex items-center justify-between gap-3 text-xs">
                      <span className="text-neutral-500">Bỏ gán chi nhánh trước khi đổi STK hoặc xoá. Bấm “Lưu tài khoản” để áp dụng.</span>
                      <button type="button" className="shrink-0 rounded-md px-2 py-1 text-red-600 hover:bg-red-50" onClick={()=>removePosBankAccount(account.slot)}>Xoá tài khoản</button>
                    </div>
                  </fieldset>}
                </div>;
              })}
            </div>
          </>}/>
        </div>
      )}

      {tab === "retail" && canManageRetailRules && <RetailPaymentRulesSettings />}

      {tab === "paymentSources" && (
        <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
          <Panel className="overflow-hidden">
            <div className="p-5">
              <h3 className="text-xl font-semibold text-neutral-900">
                Danh sách nguồn tiền
              </h3>
              <p className="mt-1 text-sm text-neutral-500">
                Các nguồn tiền này sẽ hiện trong màn tạo đơn.
              </p>

              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-neutral-200 text-sm text-neutral-400">
                      <th className="pb-3 font-medium">Nguồn tiền</th>
                      <th className="pb-3 font-medium">Loại</th>
                      <th className="pb-3 font-medium">Chi nhánh</th>
                      <th className="pb-3 font-medium">Trạng thái</th>
                      <th className="pb-3 font-medium">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paymentSources.map((item) => (
                      <tr
                        key={item.id}
                        className={`border-b border-neutral-100 ${
                          editingPaymentSourceId === item.id ? "bg-neutral-50" : ""
                        }`}
                      >
                        <td className="py-4">
                          <div className="font-medium text-neutral-900">
                            {item.name}
                          </div>
                          <div className="mt-1 text-xs text-neutral-400">
                            {item.code}
                          </div>
                        </td>
                        <td className="py-4 text-sm text-neutral-700">{item.type}</td>
                        <td className="py-4 text-sm text-neutral-700">
                          {warehouses.find((w) => w.id === item.branchId)?.name ||
                            item.branchId ||
                            "Tất cả"}
                        </td>
                        <td className="py-4">
                          <Badge tone={item.isActive ? "green" : "gray"}>
                            {item.isActive ? "ACTIVE" : "INACTIVE"}
                          </Badge>
                        </td>
                        <td className="py-4">
                          <Button
                            variant="secondary"
                            className="px-3 py-2 text-xs"
                            onClick={() => startEditPaymentSource(item)}
                          >
                            Sửa
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Panel>

          <Panel className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-semibold text-neutral-900">
                  {editingPaymentSourceId ? "Sửa nguồn tiền" : "Thêm nguồn tiền"}
                </h3>
                {editingPaymentSourceId ? (
                  <p className="mt-1 text-sm text-neutral-500">
                    Đang sửa nguồn đã chọn. Bấm lưu để cập nhật vào database.
                  </p>
                ) : null}
              </div>
              {editingPaymentSourceId ? (
                <Button variant="secondary" onClick={resetPaymentSourceForm}>
                  Huỷ sửa
                </Button>
              ) : null}
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <input
                className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                value={paymentSourceForm.code}
                onChange={(e) =>
                  setPaymentSourceForm((prev) => ({ ...prev, code: e.target.value }))
                }
                placeholder="Mã nguồn tiền, VD: BANK_QO"
              />

              <input
                className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                value={paymentSourceForm.name}
                onChange={(e) =>
                  setPaymentSourceForm((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="Tên hiển thị, VD: Quốc Oai - CK"
              />

              <select
                className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                value={paymentSourceForm.type}
                onChange={(e) =>
                  setPaymentSourceForm((prev) => ({
                    ...prev,
                    type: e.target.value as PaymentSourceItem["type"],
                  }))
                }
              >
                <option value="CASH">Tiền mặt</option>
                <option value="BANK">Chuyển khoản</option>
                <option value="CARD">Quẹt thẻ</option>
                <option value="COD">COD</option>
                <option value="PARTIAL">Thanh toán một phần</option>
                <option value="EXCHANGE">Đổi hàng</option>
                <option value="OTHER">Khác</option>
              </select>

              <select
                className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                value={paymentSourceForm.branchId}
                onChange={(e) =>
                  setPaymentSourceForm((prev) => ({
                    ...prev,
                    branchId: e.target.value,
                  }))
                }
              >
                <option value="">Tất cả chi nhánh</option>
                {warehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>
                    {warehouse.name}
                  </option>
                ))}
              </select>

              <input
                className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                value={paymentSourceForm.sortOrder}
                onChange={(e) =>
                  setPaymentSourceForm((prev) => ({
                    ...prev,
                    sortOrder: Number(e.target.value || 0),
                  }))
                }
                placeholder="Thứ tự"
              />

              <input
                className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                value={paymentSourceForm.note}
                onChange={(e) =>
                  setPaymentSourceForm((prev) => ({ ...prev, note: e.target.value }))
                }
                placeholder="Ghi chú"
              />
            </div>

            <div className="mt-4">
              <Button
                onClick={() =>
                  void (editingPaymentSourceId
                    ? updatePaymentSource()
                    : createPaymentSource())
                }
                disabled={savingPaymentSource}
              >
                {savingPaymentSource
                  ? editingPaymentSourceId
                    ? "Đang lưu..."
                    : "Đang thêm..."
                  : editingPaymentSourceId
                    ? "Lưu nguồn tiền"
                    : "Thêm nguồn tiền"}
              </Button>
            </div>
          </Panel>
        </div>
      )}

      {tab === "salesChannels" && (
        <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
          <Panel className="overflow-hidden">
            <div className="p-5">
              <h3 className="text-xl font-semibold text-neutral-900">
                Danh sách kênh bán
              </h3>
              <p className="mt-1 text-sm text-neutral-500">
                Các kênh này sẽ được dùng trong màn tạo đơn và danh sách đơn hàng.
              </p>

              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-neutral-200 text-sm text-neutral-400">
                      <th className="pb-3 font-medium">Kênh bán</th>
                      <th className="pb-3 font-medium">Mã lưu DB</th>
                      <th className="pb-3 font-medium">Thứ tự</th>
                      <th className="pb-3 font-medium">Trạng thái</th>
                      <th className="pb-3 font-medium">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {salesChannels.map((item) => (
                      <tr key={item.id} className="border-b border-neutral-100">
                        <td className="py-4">
                          <input
                            className="h-10 w-full rounded-2xl border border-neutral-300 px-3 text-sm outline-none"
                            value={item.name}
                            onChange={(e) =>
                              updateSalesChannel(item.id, { name: e.target.value })
                            }
                          />
                          <div className="mt-1 text-xs text-neutral-400">
                            {item.note || "—"}
                          </div>
                        </td>
                        <td className="py-4">
                          <input
                            className="h-10 w-full rounded-2xl border border-neutral-300 px-3 text-sm uppercase outline-none"
                            value={item.code}
                            onChange={(e) =>
                              updateSalesChannel(item.id, { code: e.target.value })
                            }
                          />
                        </td>
                        <td className="py-4">
                          <input
                            type="number"
                            className="h-10 w-24 rounded-2xl border border-neutral-300 px-3 text-sm outline-none"
                            value={item.sortOrder}
                            onChange={(e) =>
                              updateSalesChannel(item.id, {
                                sortOrder: Number(e.target.value || 0),
                              })
                            }
                          />
                        </td>
                        <td className="py-4">
                          <button
                            onClick={() =>
                              updateSalesChannel(item.id, {
                                isActive: !item.isActive,
                              })
                            }
                          >
                            <Badge tone={item.isActive ? "green" : "gray"}>
                              {item.isActive ? "ACTIVE" : "INACTIVE"}
                            </Badge>
                          </button>
                        </td>
                        <td className="py-4">
                          <Button
                            variant="danger"
                            onClick={() => deleteSalesChannel(item.id)}
                          >
                            Xoá
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Panel>

          <Panel className="p-5">
            <h3 className="text-xl font-semibold text-neutral-900">
              Thêm kênh bán
            </h3>
            <p className="mt-1 text-sm text-neutral-500">
              Ví dụ: Facebook, TikTok, Shopee, Zalo, Website, Showroom.
            </p>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <input
                className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                value={salesChannelForm.code}
                onChange={(e) =>
                  setSalesChannelForm((prev) => ({
                    ...prev,
                    code: e.target.value,
                  }))
                }
                placeholder="Mã, VD: FACEBOOK_MANUAL"
              />

              <input
                className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                value={salesChannelForm.name}
                onChange={(e) =>
                  setSalesChannelForm((prev) => ({
                    ...prev,
                    name: e.target.value,
                  }))
                }
                placeholder="Tên hiển thị, VD: Facebook"
              />

              <input
                type="number"
                className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                value={salesChannelForm.sortOrder}
                onChange={(e) =>
                  setSalesChannelForm((prev) => ({
                    ...prev,
                    sortOrder: Number(e.target.value || 0),
                  }))
                }
                placeholder="Thứ tự"
              />

              <input
                className="h-12 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                value={salesChannelForm.note}
                onChange={(e) =>
                  setSalesChannelForm((prev) => ({
                    ...prev,
                    note: e.target.value,
                  }))
                }
                placeholder="Ghi chú"
              />
            </div>

            <div className="mt-4 flex gap-3">
              <Button onClick={createSalesChannel}>Thêm kênh bán</Button>
              <Button
                variant="secondary"
                onClick={() => saveSalesChannels(defaultSalesChannels)}
              >
                Khôi phục mặc định
              </Button>
            </div>

            <div className="mt-5 rounded-3xl border border-neutral-200 bg-neutral-50 p-4 text-sm text-neutral-600">
              Mã kênh bán là giá trị lưu trong đơn hàng. Tên hiển thị là nhãn
              đẹp trên UI. Màn tạo đơn cần đọc cùng key localStorage:
              <span className="font-semibold"> the1970_sales_channels</span>.
            </div>
          </Panel>
        </div>
      )}

      {tab === "printing" && <PrintTemplatesTab />}

      {tab === "security" && (
        <Panel className="p-5">
          <h3 className="text-xl font-semibold text-neutral-900">Google Authenticator</h3>
          <p className="mt-1 text-sm text-neutral-500">
            Thêm điện thoại vào mã xác nhận COD đang sử dụng. Không tạo lại hoặc thay đổi mã cũ.
          </p>

          <div className="mt-5 grid gap-6 xl:grid-cols-[260px_1fr]">
            <div className="flex min-h-[260px] items-center justify-center rounded-3xl border border-dashed border-neutral-300 bg-neutral-50 p-4">
              {totpSetupData?.qrCodeDataUrl ? (
                <img
                  src={totpSetupData.qrCodeDataUrl}
                  alt="QR Authenticator hiện tại để thêm điện thoại"
                  className="h-56 w-56 rounded-2xl bg-white object-contain p-2"
                />
              ) : (
                <div className="text-center text-sm text-neutral-500">
                  Nhập mã Authenticator hiện tại để hiển thị QR cho điện thoại mới.
                </div>
              )}
            </div>

            <div className="space-y-4">
              <div className="rounded-3xl bg-neutral-50 p-4 text-sm text-neutral-600">
                <div className="font-semibold text-neutral-900">Thêm điện thoại</div>
                <p className="mt-2">
                  Nhập mã 6 số đang hiện trên điện thoại cũ, bấm “Hiển thị QR hiện tại”,
                  rồi dùng Google Authenticator ở điện thoại mới để quét.
                  Không cần bật Authenticator lại.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  value={totpCode}
                  onChange={(e) => {
                    setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                    setTotpSetupData(null);
                    setTotpMessage("");
                  }}
                  placeholder="Mã hiện tại 6 số"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  className="h-11 rounded-2xl border border-neutral-300 px-4 text-sm outline-none"
                />
                <Button
                  disabled={totpLoading || totpCode.length !== 6}
                  onClick={async () => {
                    try {
                      setTotpLoading(true);
                      setTotpError("");
                      setTotpMessage("");
                      setTotpSetupData(null);
                      const data = await apiJson("/auth/totp/existing-qr", {
                        method: "POST",
                        body: JSON.stringify({ code: totpCode }),
                      });
                      setTotpSetupData(data);
                      setTotpCode("");
                      setTotpMessage(data?.message || "Đã hiển thị QR hiện tại.");
                    } catch (err: any) {
                      setTotpError(err?.message || "Không lấy được QR hiện tại.");
                    } finally {
                      setTotpLoading(false);
                    }
                  }}
                >
                  {totpLoading ? "Đang xác thực..." : "Hiển thị QR hiện tại"}
                </Button>
                {totpSetupData?.qrCodeDataUrl ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setTotpSetupData(null);
                      setTotpMessage("");
                    }}
                  >
                    Ẩn QR
                  </Button>
                ) : null}
              </div>

              {totpMessage ? (
                <div className="rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
                  {totpMessage}
                </div>
              ) : null}
              {totpError ? (
                <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {totpError}
                </div>
              ) : null}
              <p className="text-xs text-neutral-500">
                QR chứa khóa bảo mật. Chỉ quét trên điện thoại tin cậy, không chụp hoặc chia sẻ QR.
              </p>
            </div>
          </div>
        </Panel>
      )}

    </div>
  );
}