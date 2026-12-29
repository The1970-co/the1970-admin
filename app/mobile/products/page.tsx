"use client";

import { API_BASE } from "@/lib/api-base";
import { apiJson } from "@/lib/api";
import { getMobileToken } from "@/lib/mobile-auth-token";
import MobileBottomNav from "@/components/mobile/MobileBottomNav";
import { ArrowLeft, List, LayoutGrid, Eye, RefreshCw, SlidersHorizontal, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

type BranchOption = {
  id: string;
  name: string;
};

type MobileProductVariant = {
  id: string;
  productId?: string;
  sku: string;
  color: string | null;
  size: string | null;
  status: string;
  price: number;
  costPrice: number;
  imageUrl?: string | null;
  availableQty: number;
  reservedQty: number;
  incomingQty: number;
};

type MobileProduct = {
  id: string;
  name: string;
  slug?: string;
  category: string | null;
  productType: string | null;
  brand: string | null;
  imageUrl: string | null;
  colorImages?: Record<string, string>;
  imagesByColor?: Record<string, string>;
  status: string;
  variantCount: number;
  totalAvailable: number;
  totalReserved: number;
  totalIncoming: number;
  minPrice: number;
  maxPrice: number;
  createdAt?: string | null;
  updatedAt?: string | null;
  soldQty?: number;
  soldCount?: number;
  totalSold?: number;
  orderItemsCount?: number;
  salesCount?: number;
  variants: MobileProductVariant[];
};

type MobileProductSortKey =
  | "name"
  | "category"
  | "color"
  | "size"
  | "sku"
  | "price"
  | "costPrice"
  | "stock"
  | "status"
  | "createdAt"
  | "sales";

type SortDirection = "asc" | "desc";
type ProductDisplayPreset = "default" | "newest" | "bestSelling" | "priceHigh";

const PRODUCT_DISPLAY_OPTIONS_STORAGE_KEY = "the1970.products.displayOptions";

function money(value: number) {
  return new Intl.NumberFormat("vi-VN").format(value || 0);
}

function absoluteImageUrl(value?: string | null) {
  const src = String(value || "").trim();
  if (!src) return "";
  return src.startsWith("http") ? src : `${API_BASE}${src}`;
}

function normalizeColorKey(value?: string | null) {
  return String(value || "").trim().toUpperCase();
}

function getProductColorRepresentatives(product: MobileProduct) {
  const seen = new Set<string>();
  const rawColorMap = product.colorImages || product.imagesByColor || {};
  const colorMap = Object.fromEntries(
    Object.entries(rawColorMap).map(([color, image]) => [
      normalizeColorKey(color),
      String(image || "").trim(),
    ]),
  );
  const output: Array<{ key: string; label: string; image: string }> = [];

  for (const variant of product.variants || []) {
    const label = String(variant.color || "Khác").trim() || "Khác";
    const key = normalizeColorKey(label) || "KHAC";
    if (seen.has(key)) continue;
    seen.add(key);

    // Ở API danh sách, variant.imageUrl có thể đang fallback về ảnh chính của sản phẩm
    // nên nếu ưu tiên nó trước sẽ làm mọi màu hiện cùng một ảnh.
    // Ảnh map theo màu mới là nguồn đúng; chỉ fallback variant/main khi màu chưa có ảnh riêng.
    const image = absoluteImageUrl(
      colorMap[key] || variant.imageUrl || product.imageUrl || "",
    );

    output.push({ key, label, image });
  }

  if (!output.length && product.imageUrl) {
    output.push({
      key: "DEFAULT",
      label: "Ảnh chính",
      image: absoluteImageUrl(product.imageUrl),
    });
  }

  return output;
}

function statusLabel(status: string) {
  const map: Record<string, string> = {
    ACTIVE: "Đang bán",
    INACTIVE: "Tạm ẩn",
    DRAFT: "Nháp",
  };
  return map[status] || status;
}

function getMobileProductSortValue(
  product: MobileProduct,
  key: MobileProductSortKey,
): string | number {
  const variants = product.variants || [];
  const uniqueText = (values: Array<string | null | undefined>) =>
    Array.from(
      new Set(values.map((value) => String(value || "").trim()).filter(Boolean)),
    );

  const colors = uniqueText(variants.map((variant) => variant.color)).join(", ");
  const sizes = uniqueText(variants.map((variant) => variant.size)).join(", ");
  const firstSku = variants
    .map((variant) => String(variant.sku || "").trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" }))[0] || "";

  const variantPrices = variants
    .map((variant) => Number(variant.price || 0))
    .filter((value) => Number.isFinite(value));
  const variantCosts = variants
    .map((variant) => Number(variant.costPrice || 0))
    .filter((value) => Number.isFinite(value));

  switch (key) {
    case "name":
      return product.name || "";
    case "category":
      return product.category || product.productType || "";
    case "color":
      return colors;
    case "size":
      return sizes;
    case "sku":
      return firstSku;
    case "price":
      return Number(
        product.minPrice ?? (variantPrices.length ? Math.min(...variantPrices) : 0),
      );
    case "costPrice":
      return variantCosts.length ? Math.min(...variantCosts) : 0;
    case "stock":
      return Number(product.totalAvailable || 0);
    case "status":
      return product.status || "";
    case "createdAt":
      return (
        new Date(product.createdAt || product.updatedAt || 0).getTime() || 0
      );
    case "sales":
      return Number(
        product.soldQty ??
          product.soldCount ??
          product.totalSold ??
          product.orderItemsCount ??
          product.salesCount ??
          0,
      );
    default:
      return product.name || "";
  }
}

function sortDirectionLabel(key: MobileProductSortKey, direction: SortDirection) {
  if (key === "stock") return direction === "desc" ? "Tồn nhiều → ít" : "Tồn ít → nhiều";
  if (key === "price" || key === "costPrice")
    return direction === "desc" ? "Giá cao → thấp" : "Giá thấp → cao";
  if (key === "createdAt") return direction === "desc" ? "Mới → cũ" : "Cũ → mới";
  if (key === "sales") return direction === "desc" ? "Bán nhiều → ít" : "Bán ít → nhiều";
  return direction === "asc" ? "A-Z / tăng dần" : "Z-A / giảm dần";
}

function extractRows(payload: any) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.items)) return payload.items;
  return [];
}

async function fetchWithAuth<T>(path: string): Promise<T> {
  // Native app có thể giữ token trong Preferences trong khi localStorage của WebView
  // chưa hydrate kịp. getMobileToken() sẽ phục hồi và đồng bộ token trước request.
  await getMobileToken();

  // Không bao giờ tự xóa token / redirect login chỉ vì một API sản phẩm trả 401.
  // apiJson vẫn thử refresh token; nếu refresh thất bại thì chỉ throw để màn hình báo lỗi.
  return apiJson<T>(path, {
    redirectOnUnauthorized: false,
    timeoutMs: 30000,
  } as any);
}

type MobileImagePreviewItem = {
  src: string;
  label: string;
};

type MobileImagePreviewState = {
  title: string;
  items: MobileImagePreviewItem[];
  index: number;
};

function getMobileProductImageGallery(product: MobileProduct) {
  const items: MobileImagePreviewItem[] = [];
  const seen = new Set<string>();
  const push = (src?: string | null, label = "Ảnh sản phẩm") => {
    const absolute = absoluteImageUrl(src);
    if (!absolute || seen.has(absolute)) return;
    seen.add(absolute);
    items.push({ src: absolute, label });
  };

  push(product.imageUrl, "Ảnh chính");
  getProductColorRepresentatives(product).forEach((item) =>
    push(item.image, item.label),
  );

  return items;
}

function MobileImagePreviewModal({
  preview,
  onClose,
  onIndexChange,
}: {
  preview: MobileImagePreviewState | null;
  onClose: () => void;
  onIndexChange: (index: number) => void;
}) {
  if (!preview || !preview.items.length) return null;

  const safeIndex = Math.max(0, Math.min(preview.index, preview.items.length - 1));
  const current = preview.items[safeIndex];
  const hasMany = preview.items.length > 1;
  const move = (step: number) => {
    onIndexChange((safeIndex + step + preview.items.length) % preview.items.length);
  };

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-black/90 p-3"
      onClick={onClose}
    >
      <div
        className="flex max-h-[96vh] w-full max-w-md flex-col overflow-hidden rounded-[2rem] bg-neutral-950 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 text-white">
          <div className="min-w-0">
            <div className="truncate text-sm font-black">{preview.title}</div>
            <div className="mt-0.5 text-xs text-white/45">
              {current.label} · {safeIndex + 1}/{preview.items.length}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-2xl leading-none text-white"
            aria-label="Đóng ảnh"
          >
            ×
          </button>
        </div>

        <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black p-2">
          <img
            src={current.src}
            alt={`${preview.title} - ${current.label}`}
            className="max-h-[72vh] max-w-full select-none object-contain"
          />
          {hasMany ? (
            <>
              <button
                type="button"
                onClick={() => move(-1)}
                className="absolute left-3 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-3xl text-white"
                aria-label="Ảnh trước"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={() => move(1)}
                className="absolute right-3 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-3xl text-white"
                aria-label="Ảnh sau"
              >
                ›
              </button>
            </>
          ) : null}
        </div>

        {hasMany ? (
          <div className="flex gap-2 overflow-x-auto border-t border-white/10 px-4 py-3">
            {preview.items.map((item, index) => (
              <button
                key={`${item.src}-${index}`}
                type="button"
                onClick={() => onIndexChange(index)}
                className={`h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 ${
                  index === safeIndex ? "border-white" : "border-transparent opacity-60"
                }`}
              >
                <img src={item.src} alt={item.label} className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}


function MobileProductColorPreview({ product, onOpenImage }: { product: MobileProduct; onOpenImage: (product: MobileProduct, startSrc?: string | null, startLabel?: string) => void }) {
  const colors = getProductColorRepresentatives(product);
  return <div className="mt-1 flex flex-wrap items-center gap-1">{colors.map(color => {
    const qty = (product.variants || []).filter(v => (normalizeColorKey(v.color) || "KHÁC") === color.key).reduce((sum,v)=>sum + Number(v.availableQty || 0),0);
    return <div key={color.key} className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-neutral-50 px-1 py-0.5 text-[11px] font-semibold text-neutral-800">
      {color.image ? <img src={color.image} alt={color.label} className="h-4 w-4 rounded-full object-cover" onClick={(e)=>{e.preventDefault();e.stopPropagation();onOpenImage(product,color.image,color.label);}} /> : null}
      <span>{color.label}: <b className={qty > 0 ? "text-emerald-700" : "text-amber-700"}>{color.key==="DEFAULT" ? product.totalAvailable : qty}</b></span>
    </div>;
  })}</div>;
}

export default function MobileProductsPage() {
  const [table, setTable] = useState(false);
  useEffect(()=>{try {setTable(localStorage.getItem("the1970.products.layout")==="table")} catch {}},[]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [products, setProducts] = useState<MobileProduct[]>([]);
  const [categoryOptions, setCategoryOptions] = useState<string[]>([]);
  const [branchId, setBranchId] = useState("all");
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [searchText, setSearchText] = useState("");
  const [quickProduct, setQuickProduct] = useState<MobileProduct | null>(null);
  const [quickLoading, setQuickLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [imagePreview, setImagePreview] = useState<MobileImagePreviewState | null>(null);
  const [displayOptionsOpen, setDisplayOptionsOpen] = useState(false);
  const [displayPreset, setDisplayPreset] =
    useState<ProductDisplayPreset>("default");
  const [draftDisplayPreset, setDraftDisplayPreset] =
    useState<ProductDisplayPreset>("default");
  const [sortKey, setSortKey] = useState<MobileProductSortKey>("name");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [displayMessage, setDisplayMessage] = useState("");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(PRODUCT_DISPLAY_OPTIONS_STORAGE_KEY);
      if (!raw) return;

      const parsed = JSON.parse(raw) as {
        preset?: ProductDisplayPreset;
        sortKey?: MobileProductSortKey;
        sortDirection?: SortDirection;
      };

      const validPresets: ProductDisplayPreset[] = [
        "default",
        "newest",
        "bestSelling",
        "priceHigh",
      ];
      const validSortKeys: MobileProductSortKey[] = [
        "name",
        "category",
        "color",
        "size",
        "sku",
        "price",
        "costPrice",
        "stock",
        "status",
        "createdAt",
        "sales",
      ];

      if (parsed.preset && validPresets.includes(parsed.preset)) {
        setDisplayPreset(parsed.preset);
        setDraftDisplayPreset(parsed.preset);
      }
      if (parsed.sortKey && validSortKeys.includes(parsed.sortKey)) {
        setSortKey(parsed.sortKey);
      }
      if (parsed.sortDirection === "asc" || parsed.sortDirection === "desc") {
        setSortDirection(parsed.sortDirection);
      }
    } catch {
      // Giữ mặc định nếu localStorage cũ/lỗi.
    }
  }, []);

  const applyDisplayPreset = (preset: ProductDisplayPreset) => {
    setDisplayPreset(preset);
    setDraftDisplayPreset(preset);

    if (preset === "newest") {
      setSortKey("createdAt");
      setSortDirection("desc");
      return;
    }

    if (preset === "bestSelling") {
      setSortKey("sales");
      setSortDirection("desc");
      return;
    }

    if (preset === "priceHigh") {
      setSortKey("price");
      setSortDirection("desc");
      return;
    }

    setSortKey("name");
    setSortDirection("asc");
  };

  const applyManualSort = (
    key: MobileProductSortKey,
    direction: SortDirection,
  ) => {
    setDisplayPreset("default");
    setDraftDisplayPreset("default");
    setSortKey(key);
    setSortDirection(direction);
  };

  const saveDisplayOptions = () => {
    try {
      localStorage.setItem(
        PRODUCT_DISPLAY_OPTIONS_STORAGE_KEY,
        JSON.stringify({
          preset: draftDisplayPreset,
          sortKey,
          sortDirection,
        }),
      );
      setDisplayMessage("Đã lưu tuỳ chọn hiển thị.");
    } catch {
      setDisplayMessage("Không lưu được tuỳ chọn trên thiết bị này.");
    }
    setDisplayOptionsOpen(false);
  };

  const resetDisplayOptions = () => {
    applyDisplayPreset("default");
    try {
      localStorage.removeItem(PRODUCT_DISPLAY_OPTIONS_STORAGE_KEY);
    } catch {
      // Không ảnh hưởng việc reset trên màn hình.
    }
    setDisplayMessage("Đã đưa về mặc định A-Z.");
  };

  const openImagePreview = (
    product: MobileProduct,
    startSrc?: string | null,
    startLabel?: string,
  ) => {
    const items = getMobileProductImageGallery(product);
    const absoluteStart = absoluteImageUrl(startSrc);
    let index = absoluteStart
      ? items.findIndex((item) => item.src === absoluteStart)
      : 0;

    if (absoluteStart && index < 0) {
      items.unshift({ src: absoluteStart, label: startLabel || "Ảnh sản phẩm" });
      index = 0;
    }

    if (!items.length) return;
    setImagePreview({ title: product.name, items, index: Math.max(0, index) });
  };

  async function openQuickProduct(product: MobileProduct) {
    setQuickProduct(product);
    setQuickLoading(true);
    try {
      const payload = await fetchWithAuth<any>(`/products/${encodeURIComponent(product.id)}`);
      const detail = payload?.data?.product || payload?.data || payload?.product || payload;
      if (detail?.id === product.id) setQuickProduct({ ...product, ...detail, variants: product.variants?.length ? product.variants : (detail.variants || []) });
    } catch { /* Keep data from product list. */ }
    finally { setQuickLoading(false); }
  }

  async function loadProducts() {
    try {
      setLoading(true);
      setError("");

      const params = new URLSearchParams();
      params.set("branchId", branchId);
      params.set("status", status);
      params.set("take", "500");
      if (query.trim()) params.set("q", query.trim());
      if (category !== "all") params.set("category", category);

      // Gọi 1 API nhẹ trước để nếu access token vừa hết hạn thì apiJson
      // chỉ refresh đúng 1 lần trước khi các request sản phẩm chạy song song.
      // Tránh 3 request cùng lúc đều ăn 401 và tạo race logout trên WebView.
      let nextBranches = branches;
      if (nextBranches.length === 0) {
        const branchPayload = await fetchWithAuth<any>("/mobile/branches");
        nextBranches = extractRows(branchPayload) as BranchOption[];
        setBranches(nextBranches);
      }

      const needCategories = categoryOptions.length === 0;

      const [productPayload, categoryPayload] = await Promise.all([
        fetchWithAuth<any>(`/mobile/products?${params.toString()}`),
        needCategories
          ? fetchWithAuth<any>("/products/category-options").catch(() => [])
          : Promise.resolve(null),
      ]);

      const productRows = extractRows(productPayload) as MobileProduct[];
      const apiCategories = categoryPayload
        ? extractRows(categoryPayload).map(String)
        : categoryOptions;

      setProducts(productRows);

      if (needCategories) {
        setCategoryOptions(
          Array.from(
            new Set(
              [
                ...apiCategories,
                ...productRows.map((product) => String(product.category || "").trim()),
              ].filter(Boolean),
            ),
          ).sort((a, b) => a.localeCompare(b, "vi")),
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Có lỗi xảy ra");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadProducts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchId, status, category, query]);

  const visibleProducts = useMemo(() => {
    // API mobile đã lọc danh mục ở database, không lọc lại trên dữ liệu giới hạn.
    return [...products].sort((a, b) => {
      const av = getMobileProductSortValue(a, sortKey);
      const bv = getMobileProductSortValue(b, sortKey);

      let result = 0;
      if (typeof av === "number" || typeof bv === "number") {
        result = Number(av || 0) - Number(bv || 0);
      } else {
        result = String(av || "").localeCompare(String(bv || ""), "vi", {
          numeric: true,
          sensitivity: "base",
        });
      }

      if (result !== 0) {
        return sortDirection === "asc" ? result : -result;
      }

      // Nếu giá trị chính bằng nhau thì luôn giữ tên A-Z để danh sách ổn định.
      return String(a.name || "").localeCompare(String(b.name || ""), "vi", {
        numeric: true,
        sensitivity: "base",
      });
    });
  }, [products, sortKey, sortDirection]);

  const summary = useMemo(() => {
    return visibleProducts.reduce(
      (acc, product) => {
        acc.totalProducts += 1;
        acc.totalVariants += Number(product.variantCount || product.variants?.length || 0);
        acc.totalAvailable += Number(product.totalAvailable || 0);
        return acc;
      },
      { totalProducts: 0, totalVariants: 0, totalAvailable: 0 },
    );
  }, [visibleProducts]);

  return (
    <div className="min-h-screen bg-neutral-100">
      <div className="mx-auto min-h-screen w-full max-w-lg bg-neutral-100 px-3 pt-2 pb-24">
        <section className="rounded-[20px] bg-neutral-950 px-2 py-1.5 text-white">
          <div className="flex items-center gap-1">
            <Link href="/mobile" aria-label="Trang chủ" className="grid h-10 w-10 place-items-center rounded-full bg-white/10">
              <ArrowLeft size={18} />
            </Link>
            <h1 className="ml-1 flex-1 text-lg font-bold tracking-tight">Sản phẩm</h1>
            <button type="button" aria-label={table?"Xem dạng thẻ":"Xem danh sách"} className="grid h-10 w-10 place-items-center rounded-full bg-white/10"
              onClick={()=>{setTable(!table);try{localStorage.setItem("the1970.products.layout", table?"card":"table")}catch{}}}>
              {table?<LayoutGrid size={17}/>:<List size={18}/>}
            </button>
            <button type="button" aria-label="Tuỳ chọn hiển thị" aria-expanded={displayOptionsOpen}
              title={sortDirectionLabel(sortKey, sortDirection)}
              onClick={() => {
                setDraftDisplayPreset(displayPreset);
                setDisplayOptionsOpen(current => !current);
                setDisplayMessage("");
              }}
              className={`grid h-10 w-10 place-items-center rounded-full ${displayOptionsOpen ? "bg-white text-neutral-950" : "bg-white/10"}`}>
              <SlidersHorizontal size={17} />
            </button>
            <button type="button" aria-label="Tải lại" disabled={loading} onClick={() => void loadProducts()} className="grid h-10 w-10 place-items-center rounded-full bg-white/10">
              <RefreshCw size={17} className={loading ? "animate-spin" : ""} />
            </button>
          </div>
          <div className="mt-1.5 flex flex-wrap justify-between gap-1 border-t border-white/15 px-2 pb-1 pt-1.5 text-[11px] text-white/75">
            <span><b className="text-white">{loading || error ? "—" : summary.totalProducts}</b> sản phẩm</span>
            <span><b className="text-white">{loading || error ? "—" : summary.totalVariants}</b> biến thể</span>
            <span><b className="text-white">{loading || error ? "—" : summary.totalAvailable}</b> tồn</span>
          </div>
        </section>

        <section className="my-2 space-y-2 rounded-2xl border border-neutral-200 bg-white p-2">
          <div className="flex gap-2">
            <input
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.currentTarget.blur();
                  setQuery(searchText.trim());
                }
              }}
              aria-label="Tên sản phẩm hoặc SKU" placeholder="Tên sản phẩm, SKU…"
              className="h-10 min-w-0 flex-1 rounded-2xl border border-neutral-200 bg-neutral-50 px-4 text-base outline-none"
            />
            <button
              type="button"
              onClick={() => {
                document.activeElement instanceof HTMLElement &&
                  document.activeElement.blur();
                setQuery(searchText.trim());
              }}
              className="h-10 rounded-2xl bg-neutral-950 px-4 text-sm font-semibold text-white"
            >
              Tìm
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1">
            {[
              { label: "Danh mục", value: category, set: setCategory, options: categoryOptions.map(name => ({id:name,name})) },
              { label: "Chi nhánh", value: branchId, set: setBranchId, options: branches },
              { label: "Trạng thái", value: status, set: setStatus, options: [
                {id:"ACTIVE", name:"Đang bán"}, {id:"INACTIVE", name:"Tạm ẩn"}, {id:"DRAFT", name:"Nháp"}
              ] }
            ].map(({label,value,set,options}) => (
              <label key={label} className={`relative flex h-10 min-w-0 items-center justify-between gap-0.5 rounded-xl px-1.5 text-xs font-semibold ${value==="all" ? "bg-neutral-100 text-neutral-700" : "bg-neutral-950 text-white"} focus-within:ring-2 focus-within:ring-blue-500`}>
                <span aria-hidden="true" className="truncate">{value==="all" ? label : options.find(option=>option.id===value)?.name || label}</span>
                <ChevronDown aria-hidden="true" size={13} className="shrink-0" />
                <select aria-label={label} value={value} onChange={event=>set(event.target.value)}
                  className="absolute inset-0 h-full w-full cursor-pointer text-base text-neutral-950 opacity-0">
                  <option value="all">Tất cả {label.toLowerCase()}</option>
                  {options.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
            ))}
          </div>

          {displayOptionsOpen ? (
            <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-3">
              <div className="text-xs font-black uppercase tracking-wide text-neutral-500">
                Sắp xếp nhanh
              </div>

              <div className="mt-2 grid grid-cols-2 gap-2">
                {[
                  {
                    id: "default",
                    label: "Mặc định A-Z",
                    active:
                      sortKey === "name" && sortDirection === "asc" && displayPreset === "default",
                    onSelect: () => applyDisplayPreset("default"),
                  },
                  {
                    id: "stockHigh",
                    label: "Tồn nhiều lên đầu",
                    active: sortKey === "stock" && sortDirection === "desc",
                    onSelect: () => applyManualSort("stock", "desc"),
                  },
                  {
                    id: "stockLow",
                    label: "Tồn ít lên đầu",
                    active: sortKey === "stock" && sortDirection === "asc",
                    onSelect: () => applyManualSort("stock", "asc"),
                  },
                  {
                    id: "newest",
                    label: "Mới tạo lên đầu",
                    active: sortKey === "createdAt" && sortDirection === "desc",
                    onSelect: () => applyDisplayPreset("newest"),
                  },
                  {
                    id: "bestSelling",
                    label: "Bán chạy lên đầu",
                    active: sortKey === "sales" && sortDirection === "desc",
                    onSelect: () => applyDisplayPreset("bestSelling"),
                  },
                  {
                    id: "priceHigh",
                    label: "Giá cao lên đầu",
                    active: sortKey === "price" && sortDirection === "desc",
                    onSelect: () => applyDisplayPreset("priceHigh"),
                  },
                ].map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={option.onSelect}
                    className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold ${
                      option.active
                        ? "border-neutral-950 bg-neutral-950 text-white"
                        : "border-neutral-200 bg-white text-neutral-800"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              <div className="mt-4 border-t border-neutral-200 pt-3">
                <div className="mb-2 text-xs font-black uppercase tracking-wide text-neutral-500">
                  Sắp xếp chi tiết như bản web
                </div>
                <div className="grid grid-cols-[1fr_auto] gap-2">
                  <select
                    value={sortKey}
                    onChange={(event) => {
                      const nextKey = event.target.value as MobileProductSortKey;
                      const defaultDirection: SortDirection =
                        nextKey === "stock" || nextKey === "createdAt" || nextKey === "sales"
                          ? "desc"
                          : "asc";
                      applyManualSort(nextKey, defaultDirection);
                    }}
                    className="h-11 min-w-0 rounded-xl border border-neutral-200 bg-white px-3 text-sm font-semibold outline-none"
                  >
                    <option value="name">Tên sản phẩm</option>
                    <option value="category">Danh mục</option>
                    <option value="color">Màu</option>
                    <option value="size">Size</option>
                    <option value="sku">SKU</option>
                    <option value="price">Giá bán</option>
                    <option value="costPrice">Giá nhập</option>
                    <option value="stock">Tồn kho</option>
                    <option value="status">Trạng thái</option>
                    <option value="createdAt">Ngày tạo</option>
                    <option value="sales">Bán chạy</option>
                  </select>

                  <button
                    type="button"
                    onClick={() =>
                      applyManualSort(
                        sortKey,
                        sortDirection === "asc" ? "desc" : "asc",
                      )
                    }
                    className="h-11 rounded-xl border border-neutral-200 bg-white px-3 text-xs font-bold text-neutral-800"
                  >
                    {sortDirection === "asc" ? "↑ Tăng" : "↓ Giảm"}
                  </button>
                </div>
                <div className="mt-2 text-xs text-neutral-500">
                  Hiện tại: {sortDirectionLabel(sortKey, sortDirection)}
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-neutral-200 pt-3">
                <button
                  type="button"
                  onClick={resetDisplayOptions}
                  className="rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-700"
                >
                  Về mặc định
                </button>
                <button
                  type="button"
                  onClick={saveDisplayOptions}
                  className="rounded-xl bg-neutral-950 px-3 py-2 text-xs font-semibold text-white"
                >
                  Lưu tuỳ chọn
                </button>
              </div>
            </div>
          ) : null}

          {displayMessage ? (
            <div className="rounded-xl bg-neutral-100 px-3 py-2 text-xs font-medium text-neutral-600">
              {displayMessage}
            </div>
          ) : null}
        </section>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="h-32 animate-pulse rounded-3xl bg-white" />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-3xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        ) : visibleProducts.length === 0 ? (
          <div className="rounded-3xl border border-neutral-200 bg-white p-6 text-center text-sm text-neutral-500 shadow-sm">
            Không có sản phẩm phù hợp.
          </div>
        ) : table ? (
          <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
            <table aria-label="Danh sách sản phẩm" className="w-full table-fixed text-left text-[11px] tabular-nums">
              <colgroup><col style={{width:"42%"}}/><col/><col style={{width:38}}/><col style={{width:38}}/></colgroup>
              <thead className="bg-neutral-50 text-neutral-600">
                <tr><th className="px-2 py-2">Sản phẩm</th><th>Màu · Tồn</th><th className="text-right">Tổng</th><th className="text-center">Xem</th></tr>
              </thead>
              <tbody>
                {visibleProducts.map(product=>(
                  <tr key={product.id} className="border-t border-neutral-200">
                    <td className="p-1.5 [overflow-wrap:anywhere]">
                      <Link href={`/mobile/products/${encodeURIComponent(product.id)}`} className="block text-xs font-semibold leading-4">{product.name}</Link>
                      <div className="text-neutral-600">{money(product.minPrice)} · {product.variantCount || product.variants?.length || 0} BT</div>
                      <div className="text-[10px] text-neutral-500">{product.category || product.productType || "Chưa phân loại"} · {statusLabel(product.status)}</div>
                    </td>
                    <td className="py-1 [overflow-wrap:anywhere]">
                      {getProductColorRepresentatives(product).map(color=>{
                        const count=(product.variants||[]).filter(v=>(normalizeColorKey(v.color)||"KHÁC")===color.key).reduce((n,v)=>n+Number(v.availableQty||0),0);
                        return <button key={color.key} type="button" disabled={!color.image} onClick={()=>openImagePreview(product,color.image,color.label)} className="flex w-full items-center gap-1 text-left leading-[18px]">
                          {color.image && <img src={color.image} alt="" className="h-4 w-4 rounded object-cover"/>}
                          <span className="min-w-0 flex-1">{color.label}</span><b className={count>0?"text-emerald-700":"text-amber-700"}>{color.key==="DEFAULT" ? product.totalAvailable : count}</b>
                        </button>
                      })}
                    </td>
                    <td className="text-right text-xs font-bold [overflow-wrap:anywhere]">{product.totalAvailable}</td>
                    <td><button type="button" aria-label={`Xem nhanh ${product.name}`} className="grid h-11 w-full place-items-center" onClick={()=>void openQuickProduct(product)}><Eye size={16}/></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-1.5">
            {visibleProducts.map((product) => {

              return (
                <div
                  key={product.id}
                  className="rounded-2xl border border-neutral-200 bg-white p-2 shadow-sm"
                >
                  <Link
                    href={`/mobile/products/${encodeURIComponent(product.id)}`}
                    onClick={() => {
                      document.activeElement instanceof HTMLElement &&
                        document.activeElement.blur();
                    }}
                    className="block w-full text-left"
                  >
                    <div className="flex items-start gap-2">
                      <div
                        className={`h-12 w-12 shrink-0 overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-100 ${absoluteImageUrl(product.imageUrl) ? "cursor-zoom-in" : ""}`}
                        onClick={(event) => {
                          if (!absoluteImageUrl(product.imageUrl)) return;
                          event.preventDefault();
                          event.stopPropagation();
                          openImagePreview(product, product.imageUrl, "Ảnh chính");
                        }}
                        title={absoluteImageUrl(product.imageUrl) ? "Bấm để xem nhanh ảnh" : undefined}
                      >
                        {absoluteImageUrl(product.imageUrl) ? (
                          <img
                            src={absoluteImageUrl(product.imageUrl)}
                            alt={product.name}
                            className="h-full w-full object-cover"
                          />
                        ) : null}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="line-clamp-2 text-sm font-bold leading-4 text-neutral-950">
                              {product.name}
                            </div>
                            <div className="text-xs text-neutral-500">
                              {product.category ||
                                product.productType ||
                                "Chưa phân loại"}
                            </div>
                          </div>
                          <div className="shrink-0 rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold text-neutral-700">
                            {statusLabel(product.status)}
                          </div>
                        </div>

                        <MobileProductColorPreview
                          product={product}
                          onOpenImage={openImagePreview}
                        />
                      </div>
                    </div>

                    <div className="mt-1.5 grid grid-cols-[1fr_1fr_1.3fr] gap-1 text-[11px]">
                      <div className="flex flex-wrap items-center justify-center gap-x-1 rounded-lg bg-neutral-50 px-1 py-1">
                        <div className="text-neutral-500">Tồn</div>
                        <div className="text-xs font-bold text-neutral-950">
                          {product.totalAvailable}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-x-1 rounded-lg bg-neutral-50 px-1 py-1">
                        <div className="text-neutral-500">Biến thể</div>
                        <div className="text-xs font-bold text-neutral-950">
                          {product.variantCount || product.variants?.length || 0}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-x-1 rounded-lg bg-neutral-50 px-1 py-1">
                        <div className="text-neutral-500">Giá</div>
                        <div className="text-xs font-bold text-neutral-950">
                          {money(product.minPrice)}
                        </div>
                      </div>
                    </div>
                  </Link>

                  <button
                    type="button"
                    onClick={() => void openQuickProduct(product)}
                    className="mt-1 w-full rounded-xl border border-neutral-200 py-1.5 text-xs font-semibold"
                  >
                    Xem nhanh sản phẩm
                  </button>


                </div>
              );
            })}
          </div>
        )}
      </div>

      {quickProduct ? <div className="fixed inset-0 z-[130] flex items-end justify-center bg-black/50" onMouseDown={(event)=>{if(event.target===event.currentTarget)setQuickProduct(null);}}>
        <div role="dialog" aria-modal="true" aria-label={`Xem nhanh ${quickProduct.name}`} className="flex max-h-[90vh] w-full max-w-md flex-col rounded-t-[2rem] bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b px-4 py-3"><div className="min-w-0"><div className="text-xs text-neutral-500">XEM NHANH</div><div className="truncate font-bold">{quickProduct.name}</div></div><button type="button" onClick={()=>setQuickProduct(null)} className="rounded-full border px-3 py-2">Đóng ×</button></div>
          <div className="space-y-4 overflow-y-auto p-4">
            <div className="flex items-center gap-3">{quickProduct.imageUrl ? <img src={absoluteImageUrl(quickProduct.imageUrl)} alt={quickProduct.name} className="h-20 w-20 rounded-xl object-cover"/> : null}<div><div className="text-xs text-neutral-500">{quickProduct.category || quickProduct.productType || "Sản phẩm"}</div><div className="text-xl font-black">{quickProduct.totalAvailable} tồn</div><div className="text-xs text-neutral-500">{quickLoading ? "Đang cập nhật chi tiết..." : `${quickProduct.variants?.length || 0} SKU`}</div></div></div>
            <div className="space-y-2">{Array.from(new Set((quickProduct.variants || []).map(v=>normalizeColorKey(v.color) || "KHÁC"))).map(color => {const rows=(quickProduct.variants || []).filter(v=>(normalizeColorKey(v.color) || "KHÁC")===color);const total=rows.reduce((s,v)=>s+Number(v.availableQty || 0),0);return <div key={color} className="rounded-xl border p-3"><div className="flex justify-between font-bold"><span>{color}</span><span className={total>0?"text-emerald-700":"text-amber-700"}>{total}</span></div><div className="mt-2 flex flex-wrap gap-1.5">{rows.map(v=><span key={v.id} className="rounded-full bg-neutral-100 px-2 py-1 text-xs">{v.size || "—"}: {v.availableQty || 0}</span>)}</div></div>;})}</div>
          </div>
          <div className="border-t p-4"><Link href={`/mobile/products/${encodeURIComponent(quickProduct.id)}`} className="block rounded-xl bg-neutral-950 py-3 text-center text-sm font-bold text-white">Xem chi tiết và lịch sử kho</Link></div>
        </div>
      </div> : null}
      <MobileImagePreviewModal
        preview={imagePreview}
        onClose={() => setImagePreview(null)}
        onIndexChange={(index) =>
          setImagePreview((current) => (current ? { ...current, index } : current))
        }
      />

      <MobileBottomNav />
    </div>
  );
}
