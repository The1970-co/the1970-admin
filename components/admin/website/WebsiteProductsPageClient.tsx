"use client";

import ProductSpin360, { type Spin360 } from "@/components/ProductSpin360";
import { useEffect, useMemo, useState } from "react";
import {
  createWebsiteProduct,
  deleteWebsiteProduct,
  getWebsiteProducts,
  getMasterProductCategories,
  searchMasterProductsPage,
  updateWebsiteProduct,
  uploadWebsiteImage,
  uploadWebsiteSpinFrame,
  type WebsiteImageDraft,
  type WebsiteProductPayload,
} from "@/lib/website-products-api";
import {
  getWebsiteNavigation,
  type WebsiteNavigationConfig,
} from "@/lib/website-navigation-api";

import { collectionGroups } from "@/lib/website-collection-tree";
import { launchDateInput } from "@/lib/collection-order";
import WebsiteProductTimeline from "./WebsiteProductTimeline";
import WebsiteProductDetailEditor from "./WebsiteProductDetailEditor";
import { sizeGuideError, type ProductDetailInfo } from "@/lib/size-guide";

type MasterProduct = {
  id: string;
  name?: string;
  slug?: string;
  category?: string;
  categoryRel?: { name?: string } | null;
  variants?: Array<{
    id?: string;
    sku?: string;
    color?: string | null;
    status?: string;
    size?: string;
    price?: number | string;
    inventoryItems?: Array<{
      availableQty?: number | string;
      reservedQty?: number | string;
    }>;
  }>;
};

type WebsiteRow = {
  id: string;
  productId: string;
  colorKey?: string;
  colorDisplayMode?: "GROUPED" | "SEPARATE";
  publishedAt?: string | null;
  scheduledAt?: string | null;
  launchAt?: string | null;
  slug: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED" | "SCHEDULED";
  marketVn?: boolean;
  featured?: boolean;
  sortOrder?: number;
  websiteCategorySlugs?: string[];
  titleVi?: string;
  titleEn?: string|null;
  marketInternational?: boolean;
  shortDescriptionVi?: string | null;
  descriptionVi?: string | null;
  coverImageUrl?: string | null;
  images?: Array<{
    id?: string;
    url: string;
    altVi?: string | null;
    sortOrder?: number;
  }>;
  spin360?: Spin360 | null;
  detailInfo?: ProductDetailInfo;
  product?: MasterProduct;
};

type FormState = {
  id?: string;
  productId: string;
  master?: MasterProduct;
  colorKey: string;
  slugManual: boolean;
  slugLocked: boolean;
  titleVi: string;
  titleEn: string;
  marketInternational: boolean;
  slug: string;
  shortDescriptionVi: string;
  descriptionVi: string;
  status: "DRAFT" | "PUBLISHED" | "SCHEDULED";
  scheduledLocal: string;
  launchDate: string;
  publishedAt?: string | null;
  featured: boolean;
  sortOrder: number;
  websiteCategorySlugs: string[];
  coverImageUrl: string;
  images: WebsiteImageDraft[];
  spin360: Spin360;
  detailInfo?: ProductDetailInfo;
};

const emptySpin = (): Spin360 => ({frameUrls: [], enabled: true, autoplay: true, manual: true, autoZoom: true, durationMs: 8000});

const emptyForm = (): FormState => ({
  productId: "",
  colorKey: "",
  slugManual: false,
  slugLocked: false,
  titleVi: "",
  titleEn: "",
  marketInternational: false,
  slug: "",
  shortDescriptionVi: "",
  descriptionVi: "",
  status: "DRAFT",
  scheduledLocal: "",
  launchDate: "",
  featured: false,
  sortOrder: 0,
  websiteCategorySlugs: [],
  coverImageUrl: "",
  images: [],
  spin360: emptySpin(),
});

// Datetime-local explicitly uses Vietnam time, independent of workstation timezone.
function scheduleLocal(iso?:string|null){if(!iso)return "";const t=Date.parse(iso);return Number.isFinite(t)?new Date(t+7*3600000).toISOString().slice(0,16):"";}
function scheduleLabel(iso?:string|null){return iso?new Intl.DateTimeFormat("vi-VN",{dateStyle:"short",timeStyle:"short",timeZone:"Asia/Ho_Chi_Minh"}).format(new Date(iso)):"";}
function websiteTitleFromMaster(name: string) {
  return name.normalize("NFC").trim().replace(/[^\s–—]+/gu, (token) => {
    // Preserve codes like AKD905, QKK966, SM970-B and 100%.
    if (/\p{L}/u.test(token) && /\d/u.test(token)) return token;
    return token.toLocaleLowerCase("vi-VN").replace(/(^|[-/])([^\p{L}]*)(\p{L})/gu,
      (_, prefix: string, punctuation: string, letter: string) =>
        prefix + punctuation + letter.toLocaleUpperCase("vi-VN"));
  });
}

function slugify(input: string) {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function variantColorKey(color: unknown) {
  return `color:${String(color ?? "").trim().normalize("NFC").toLowerCase()}`;
}

function masterColors(p?: MasterProduct) {
  const colors = new Map<string, string>();
  for (const v of p?.variants || []) {
    if (v.status && v.status !== "ACTIVE") continue;
    const key = variantColorKey(v.color);
    if (!colors.has(key)) colors.set(key, String(v.color ?? "").trim());
  }
  return [...colors].map(([key, label]) => ({ key, label }));
}

function colorLabel(p: MasterProduct | undefined, key: string) {
  if (!key) return "";
  return masterColors(p).find(c => c.key === key)?.label || key.slice(6) || "";
}

function automaticSlug(form: Pick<FormState, "titleVi" | "master" | "colorKey">) {
  const base = slugify(form.titleVi) || slugify(form.master?.name || form.master?.slug || "");
  const color = slugify(colorLabel(form.master, form.colorKey));
  return color && base !== color && !base.endsWith(`-${color}`)
    ? [base, color].filter(Boolean).join("-") : base;
}

function displayedVariants(p?: MasterProduct, key = "") {
  return (p?.variants || []).filter(v => (!v.status || v.status === "ACTIVE") && (!key || variantColorKey(v.color) === key));
}

function money(value: unknown) {
  const n = Number(value || 0);
  return Number.isFinite(n)
    ? new Intl.NumberFormat("vi-VN", {
        style: "currency",
        currency: "VND",
        maximumFractionDigits: 0,
      }).format(n)
    : "—";
}

function masterCategory(p?: MasterProduct) {
  return p?.categoryRel?.name || p?.category || "Chưa có danh mục";
}

function masterPrice(p?: MasterProduct, key = "") {
  const prices = displayedVariants(p, key)
    .map((v) => Number(v.price || 0))
    .filter((x) => Number.isFinite(x) && x > 0);
  if (!prices.length) return "Chưa có giá";
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return min === max ? money(min) : `${money(min)} – ${money(max)}`;
}

function masterStockState(p?: MasterProduct, key = "") {
  const variants = displayedVariants(p, key);
  if (!variants.length) return "Chưa có biến thể";
  let available = 0;
  for (const v of variants) {
    const qty = (v.inventoryItems || []).reduce((sum, x) => {
      const a = Number(x.availableQty || 0);
      const r = Number(x.reservedQty || 0);
      return sum + Math.max(0, a - r);
    }, 0);
    if (qty > 0) available += 1;
  }
  return available > 0
    ? `${available}/${variants.length} biến thể còn hàng`
    : "Hết hàng";
}


// Follow the same normalized category comparison used by ProductService.
function internalCategoryKey(value: string) {
  return value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[*:]/g, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

function sortedWebsiteRows(items: WebsiteRow[]) {
  return [...items].sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0) ||
    String(a.titleVi || a.product?.name || "").localeCompare(String(b.titleVi || b.product?.name || ""), "vi"));
}

type ListingGroup = { key: string; name: string; items: WebsiteRow[]; parentKey?: string };

function groupWebsiteRows(rows: WebsiteRow[], menus: ReturnType<typeof collectionGroups>, navReady: boolean): ListingGroup[] {
  if (!navReady) return rows.length ? [{key:"unavailable", name:"Danh mục website chưa tải được", items:sortedWebsiteRows(rows)}] : [];
  const groups: ListingGroup[] = [];
  const assigned = new Set<string>();
  const known = new Set<string>();
  for (const [index, menu] of menus.entries()) {
    const parentKey = `menu:${index}:${menu.id}`;
    const parentSlug = menu.parent?.slug;
    if (parentSlug) known.add(parentSlug);
    for (const child of menu.children) known.add(child.slug);
    const belongs = (row: WebsiteRow, slug: string) => (row.websiteCategorySlugs || []).includes(slug);
    // A child membership already implies the parent collection. Do not repeat it in the parent's direct section.
    const direct = parentSlug ? rows.filter(row => belongs(row,parentSlug) && !menu.children.some(child=>belongs(row,child.slug))) : [];
    if (direct.length) groups.push({key:parentKey, name:menu.children.length ? `${menu.label} / Danh mục chính` : menu.label, items:sortedWebsiteRows(direct), parentKey});
    direct.forEach(row=>assigned.add(row.id));
    for (const child of menu.children) {
      const items = rows.filter(row=>belongs(row,child.slug));
      if (items.length) groups.push({key:`${parentKey}:${child.slug}`, name:`${menu.label} / ${child.label}`, items:sortedWebsiteRows(items), parentKey});
      items.forEach(row=>assigned.add(row.id));
    }
  }
  // Keep old/unmapped listings visible, without guessing the correct website category.
  const unknown = rows.filter(row=>(row.websiteCategorySlugs || []).some(slug=>!known.has(slug)));
  if (unknown.length) groups.push({key:"unknown", name:"Danh mục không còn trong menu", items:sortedWebsiteRows(unknown)});
  unknown.forEach(row=>assigned.add(row.id));
  const rest = rows.filter(row=>!assigned.has(row.id));
  if (rest.length) groups.push({key:"unassigned", name:"Chưa gán danh mục website", items:sortedWebsiteRows(rest)});
  return groups;
}

function Badge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "green" | "amber" | "neutral";
}) {
  const cls =
    tone === "green"
      ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
      : tone === "amber"
        ? "bg-amber-50 text-amber-700 ring-amber-200"
        : "bg-zinc-100 text-zinc-700 ring-zinc-200";
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${cls}`}
    >
      {children}
    </span>
  );
}

export default function WebsiteProductsPageClient() {
  const [rows, setRows] = useState<WebsiteRow[]>([]);
  const [deepLinkHandled,setDeepLinkHandled]=useState(false);
  const [colorModeBusy,setColorModeBusy]=useState<string|null>(null);
  const [draftSelected,setDraftSelected]=useState<string[]>([]);
  const [draftPublishing,setDraftPublishing]=useState(false);
  const [draftProgress,setDraftProgress]=useState('');
  const [draftPreview,setDraftPreview]=useState<WebsiteRow|null>(null);
  const [previewIndex,setPreviewIndex]=useState(0);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [groupMode, setGroupMode] = useState<"website" | "internal">("website");
  const [websiteFilter, setWebsiteFilter] = useState("");
  const [internalFilter, setInternalFilter] = useState("");
  const [masterCategories, setMasterCategories] = useState<string[]>([]);
  const [masterCategoryError, setMasterCategoryError] = useState("");
  const [masterCategoriesLoading, setMasterCategoriesLoading] = useState(false);
  const [masterCategoryFilter, setMasterCategoryFilter] = useState("");
  const [masterPage, setMasterPage] = useState(1);
  const [masterTotal, setMasterTotal] = useState(0);
  const [masterSearchError, setMasterSearchError] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [spinProgress, setSpinProgress] = useState("");
  const [error, setError] = useState("");

  const [masterQuery, setMasterQuery] = useState("");
  const [masterResults, setMasterResults] = useState<MasterProduct[]>([]);
  const [searchingMaster, setSearchingMaster] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [websiteNav, setWebsiteNav] = useState<WebsiteNavigationConfig | null>(null);
  const [navLoading, setNavLoading] = useState(false);
  const [navError, setNavError] = useState("");

  async function load() {
    try {
      setLoading(true);
      setError("");
      const data = await getWebsiteProducts(query.trim());
      setRows(Array.isArray(data) ? data : data?.items || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được sản phẩm website.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(()=>{
    if(loading||deepLinkHandled)return;
    const params=new URLSearchParams(window.location.search);const edit=params.get('edit'),preview=params.get('preview');
    if(!edit&&!preview){setDeepLinkHandled(true);return;}
    const row=rows.find(x=>x.id===(edit||preview));setDeepLinkHandled(true);
    if(!row){setError('Không tìm thấy sản phẩm website đã liên kết.');return;}
    if(edit)openEdit(row);else{setPreviewIndex(0);setDraftPreview(row);}
  },[rows,loading,deepLinkHandled]);

  async function reloadWebsiteNavigation() {
    setNavLoading(true);
    setNavError("");
    try {
      const row = await getWebsiteNavigation("VN");
      const config = row?.draftConfig || row?.publishedConfig || row;
      if (!Array.isArray(config?.items)) throw new Error("Không nhận được danh sách menu.");
      setWebsiteNav(config as WebsiteNavigationConfig);
    } catch (e) {
      setNavError(e instanceof Error ? e.message : "Không tải được menu website.");
    } finally {
      setNavLoading(false);
    }
  }

  async function reloadMasterCategories() {
    setMasterCategoriesLoading(true);
    setMasterCategoryError("");
    try { setMasterCategories(await getMasterProductCategories()); }
    catch (e) { setMasterCategoryError(e instanceof Error ? e.message : "Không tải được danh mục nội bộ."); }
    finally { setMasterCategoriesLoading(false); }
  }

  useEffect(() => { void reloadWebsiteNavigation(); void reloadMasterCategories(); }, []);
  useEffect(() => {
    if (editorOpen) void reloadWebsiteNavigation();
  }, [editorOpen]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  useEffect(() => {
    const q = masterQuery.trim();
    if (!editorOpen || form.id || (!masterCategoryFilter && q.length < 2) || (form.master && masterQuery === websiteTitleFromMaster(form.master.name || ""))) {
      setMasterResults([]); setMasterTotal(0); setSearchingMaster(false); setMasterSearchError("");
      return;
    }
    let active = true;
    setMasterResults([]); setSearchingMaster(true); setMasterSearchError("");
    const t = setTimeout(async () => {
      try {
        const result = await searchMasterProductsPage(q, masterCategoryFilter, masterPage);
        if (active) { setMasterResults(result.items); setMasterTotal(result.total); }
      } catch (e) {
        if (active) { setMasterSearchError(e instanceof Error ? e.message : "Không tìm được sản phẩm nội bộ."); setMasterTotal(0); }
      } finally { if (active) setSearchingMaster(false); }
    }, 300);
    return () => { active = false; clearTimeout(t); };
  }, [masterQuery, masterCategoryFilter, masterPage, editorOpen, form.id, form.master]);

  function openCreate() {
    setError("");
    setForm(emptyForm());
    setMasterQuery("");
    setMasterCategoryFilter(""); setMasterPage(1); setMasterTotal(0); setMasterSearchError("");
    setMasterResults([]);
    setEditorOpen(true);
  }

  function openEdit(row: WebsiteRow) {
    const imgs: WebsiteImageDraft[] = (row.images || []).map((x, index) => ({
      url: x.url,
      altVi: x.altVi || "",
      sortOrder: index,
    }));
    setError("");
    setForm({
      id: row.id,
      productId: row.productId,
      master: row.product,
      colorKey: row.colorKey || "",
      slugManual: !!row.slug,
      slugLocked: !!row.slug && (!!row.publishedAt || row.status === "PUBLISHED"),
      titleEn: row.titleEn||"",
      marketInternational: row.marketInternational===true,
      titleVi: row.titleVi || websiteTitleFromMaster(row.product?.name || ""),
      slug: row.slug || "",
      shortDescriptionVi: row.shortDescriptionVi || "",
      descriptionVi: row.descriptionVi || "",
      status: row.status === "PUBLISHED" ? "PUBLISHED" : row.status === "SCHEDULED" ? "SCHEDULED" : "DRAFT",
      scheduledLocal: scheduleLocal(row.scheduledAt),
      launchDate: launchDateInput(row.launchAt),
      publishedAt: row.publishedAt,
      featured: row.featured === true,
      sortOrder: Number(row.sortOrder || 0),
      websiteCategorySlugs: Array.isArray(row.websiteCategorySlugs) ? row.websiteCategorySlugs : [],
      coverImageUrl: row.coverImageUrl || imgs[0]?.url || "",
      images: imgs,
      detailInfo: row.detailInfo,
      spin360: {...emptySpin(), ...(row.spin360 && Array.isArray(row.spin360.frameUrls) ? row.spin360 : {})},
    });
    setMasterQuery(row.product?.name || "");
    setMasterResults([]);
    setEditorOpen(true);
  }

  function chooseMaster(p: MasterProduct) {
    if (uploading || saving) return;
    const title = websiteTitleFromMaster(p.name || "");
    const colors = masterColors(p);
    setForm((old) => {
      const changed = old.productId !== p.id;
      const next = { ...old, productId: p.id, master: p,
        titleEn: changed ? "" : old.titleEn,
        titleVi: changed ? title : old.titleVi || title,
        colorKey: changed ? (colors.length === 1 ? colors[0].key : "") : old.colorKey,
        slugManual: changed ? false : old.slugManual,
        spin360: changed ? emptySpin() : old.spin360,
        detailInfo: changed ? undefined : old.detailInfo,
      };
      return { ...next, slug: next.slugManual ? next.slug : automaticSlug(next) };
    });
    setMasterQuery(title);
    setMasterResults([]);
  }

  function chooseColor(key: string) {
    setForm(old => {
      const next = { ...old, colorKey: key, spin360: key !== old.colorKey ? emptySpin() : old.spin360 };
      return { ...next, slug: next.slugLocked || next.slugManual ? next.slug : automaticSlug(next) };
    });
  }

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((old) => ({ ...old, [key]: value }));
  }

  async function onUpload(files: FileList | null) {
    if (!files?.length || uploading || saving) return;
    try {
      setUploading(true);
      setError("");
      const uploaded: WebsiteImageDraft[] = [];
      for (const file of Array.from(files)) {
        const url = await uploadWebsiteImage(file);
        uploaded.push({ url, altVi: form.titleVi || "", sortOrder: 0 });
      }
      setForm((old) => {
        const next = [...old.images, ...uploaded].map((x, index) => ({
          ...x,
          sortOrder: index,
        }));
        return {
          ...old,
          images: next,
          coverImageUrl: old.coverImageUrl || uploaded[0]?.url || "",
        };
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload ảnh thất bại.");
    } finally {
      setUploading(false);
    }
  }

  function setSpin(patch: Partial<Spin360>) { setForm(old => ({...old, spin360: {...old.spin360, ...patch}})); }

  async function onSpinUpload(files: File[]) {
    if (!files.length || uploading || saving) return;
    if (files.length > 72) return setError("Tối đa 72 khung hình.");
    if (files.some(file => file.size > 12 * 1024 * 1024)) return setError("Tối đa 12 MB mỗi file 360°.");
    try {
      setUploading(true); setError("");
      const urls: string[] = [];
      // Natural file-name order: 1, 2, 10 (not 1, 10, 2).
      const ordered = [...files].sort((a,b) => a.name.localeCompare(b.name, undefined, {numeric:true, sensitivity:"base"}));
      for (let i = 0; i < ordered.length; i++) {
        setSpinProgress(`Đang xử lý file ${i + 1}/${ordered.length}...`);
        urls.push(...await uploadWebsiteSpinFrame(ordered[i]));
        if (urls.length > 72) throw new Error("Tối đa 72 khung hình. Hãy chọn lại bộ ảnh.");
      }
      if (urls.length < 2) throw new Error("Cần GIF động hoặc ít nhất 2 ảnh góc quay.");
      setSpin({frameUrls: urls, enabled: true});
    } catch (e) { setError(e instanceof Error ? e.message : "Upload 360° thất bại."); }
    finally { setUploading(false); setSpinProgress(""); }
  }

  function removeImage(index: number) {
    setForm((old) => {
      const removed = old.images[index]?.url;
      const images = old.images
        .filter((_, i) => i !== index)
        .map((x, i) => ({ ...x, sortOrder: i }));
      const coverImageUrl =
        old.coverImageUrl === removed ? images[0]?.url || "" : old.coverImageUrl;
      return { ...old, images, coverImageUrl };
    });
  }

  function moveImage(index: number, direction: -1 | 1) {
    setForm((old) => {
      const to = index + direction;
      if (to < 0 || to >= old.images.length) return old;
      const images = [...old.images];
      [images[index], images[to]] = [images[to], images[index]];
      return {
        ...old,
        images: images.map((x, i) => ({ ...x, sortOrder: i })),
      };
    });
  }

  function makeCover(url: string) {
    setForm((old) => ({ ...old, coverImageUrl: url }));
  }

  const payload = useMemo<WebsiteProductPayload>(
    () => ({
      productId: form.productId,
      colorKey: form.colorKey,
      slug: form.slugLocked ? form.slug : slugify(form.slug) || automaticSlug(form),
      status: form.status,
      launchDate: form.launchDate || null,
      marketVn: true,
      marketInternational: form.marketInternational,
      featured: form.featured,
      sortOrder: Number(form.sortOrder || 0),
      websiteCategorySlugs: form.websiteCategorySlugs,
      titleVi: form.titleVi.trim(),
      titleEn: form.titleEn.trim(),
      shortDescriptionVi: form.shortDescriptionVi.trim() || undefined,
      descriptionVi: form.descriptionVi.trim() || undefined,
      coverImageUrl: form.coverImageUrl || undefined,
      spin360: form.spin360.frameUrls.length >= 2 ? form.spin360 : null,
      detailInfo: form.detailInfo,
      images: form.images.map((x, index) => ({
        ...x,
        altVi: x.altVi || form.titleVi,
        sortOrder: index,
      })),
    }),
    [form],
  );

  async function save(status?: "DRAFT" | "PUBLISHED" | "SCHEDULED") {
    const nextStatus=status || form.status;
    const date=nextStatus==="SCHEDULED"?new Date(`${form.scheduledLocal}:00+07:00`):null;
    if(nextStatus==="SCHEDULED"&&(!date||!Number.isFinite(date.getTime())||date.getTime()<=Date.now()))return setError("Chọn ngày giờ đăng trong tương lai (giờ Việt Nam).");
    const body:WebsiteProductPayload = { ...payload, status: nextStatus, scheduledAt:date?date.toISOString():null };
    if (!body.productId) return setError("Chưa chọn sản phẩm nội bộ.");
    if (!body.titleVi) return setError("Chưa nhập tên sản phẩm trên website.");
    if (!form.id && !body.colorKey) return setError("Chưa chọn màu cho bài đăng.");
    // Backend also generates a nonempty unique slug if the title cannot be transliterated.
    if (!body.images.length) return setError("Phải upload ít nhất 1 ảnh cho website.");
    if (form.spin360.frameUrls.length === 1) return setError("Cần ít nhất 2 khung hình hoặc xóa bộ 360°.");
    if (!body.coverImageUrl) return setError("Chưa chọn ảnh đại diện.");
    if (form.detailInfo?.sizeGuide) { const err=sizeGuideError(form.detailInfo.sizeGuide); if(err) return setError(err); }

    try {
      setSaving(true);
      setError("");
      if (form.id) await updateWebsiteProduct(form.id, body);
      else await createWebsiteProduct(body);
      setEditorOpen(false);
      setForm(emptyForm());
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được sản phẩm.");
    } finally {
      setSaving(false);
    }
  }

  async function changeColorMode(row: WebsiteRow, mode: "GROUPED" | "SEPARATE") {
    if(colorModeBusy) return;
    setColorModeBusy(row.productId);setError("");
    try {
      await updateWebsiteProduct(row.id,{colorDisplayMode:mode} as unknown as WebsiteProductPayload);
      setRows(old=>old.map(item=>item.productId===row.productId?{...item,colorDisplayMode:mode}:item));
      await load();
    } catch(e) {setError(e instanceof Error?e.message:"Không lưu được chế độ hiển thị màu.");}
    finally {setColorModeBusy(null);}
  }

  async function publishSelectedDrafts() {
    const targets=rows.filter(row=>row.status==='DRAFT'&&draftSelected.includes(row.id));
    if(!targets.length||draftPublishing)return;
    const invalid=targets.filter(row=>!row.titleVi?.trim()||!row.images?.length||!row.coverImageUrl||!row.websiteCategorySlugs?.length);
    if(invalid.length){setError('Bổ sung tên, ảnh, ảnh đại diện và danh mục trước khi đăng: '+invalid.map(row=>row.titleVi||row.slug).join(', '));return;}
    if(!window.confirm(`Xuất bản ${targets.length} sản phẩm nháp đã chọn?`))return;
    setDraftPublishing(true);setError('');const succeeded:string[]=[];const failures:string[]=[];
    try{for(const row of targets){setDraftProgress(`Đang xuất bản ${succeeded.length+failures.length+1}/${targets.length}: ${row.titleVi||row.slug}`);try{await updateWebsiteProduct(row.id,{status:'PUBLISHED'} as WebsiteProductPayload);succeeded.push(row.id);}catch(e){failures.push((row.titleVi||row.slug)+': '+(e instanceof Error?e.message:'Lỗi xuất bản'));}}
    setDraftSelected(old=>old.filter(id=>!succeeded.includes(id)));await load();setDraftProgress(`Đã xuất bản ${succeeded.length}/${targets.length} sản phẩm · ${failures.length} lỗi`);if(failures.length)setError(failures.join(' | '));}finally{setDraftPublishing(false);}
  }

  async function remove(row: WebsiteRow) {
    if (!confirm(`Xóa bài đăng "${row.titleVi || row.product?.name || ""}"?`)) return;
    try {
      setError("");
      await deleteWebsiteProduct(row.id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xóa được.");
    }
  }

  const websiteCategoryGroups = useMemo(() => collectionGroups(websiteNav), [websiteNav]);
  const websiteGroups = useMemo(() => groupWebsiteRows(rows, websiteCategoryGroups, !!websiteNav), [rows, websiteCategoryGroups, websiteNav]);
  const internalOptions = useMemo(() => {
    const byKey = new Map<string,string>();
    for (const name of [...(internalFilter ? [internalFilter] : []), ...rows.map(row=>masterCategory(row.product)), ...masterCategories]) {
      const key = internalCategoryKey(name);
      if (!byKey.has(key)) byKey.set(key,name);
    }
    return [...byKey.values()].sort((a,b)=>a.localeCompare(b,"vi"));
  }, [rows, masterCategories, internalFilter]);
  const websiteMatches = useMemo(() => new Set(websiteGroups.filter(group=>!websiteFilter || group.key===websiteFilter || group.parentKey===websiteFilter).flatMap(group=>group.items.map(row=>row.id))), [websiteGroups, websiteFilter]);
  const filteredRows = useMemo(() => rows.filter(row => (!internalFilter || internalCategoryKey(masterCategory(row.product))===internalCategoryKey(internalFilter)) && (!websiteFilter || websiteMatches.has(row.id))), [rows, internalFilter, websiteFilter, websiteMatches]);
  const filteredIds = useMemo(()=>new Set(filteredRows.map(row=>row.id)),[filteredRows]);
  const groupedRows = useMemo((): ListingGroup[] => {
    if (groupMode === "website") return websiteGroups.filter(group=>!websiteFilter || group.key===websiteFilter || group.parentKey===websiteFilter)
      .map(group=>({...group,items:group.items.filter(row=>filteredIds.has(row.id))})).filter(group=>group.items.length);
    const groups = new Map<string, ListingGroup>();
    for (const row of filteredRows) {
      const name = masterCategory(row.product), key = `internal:${internalCategoryKey(name)}`;
      if (!groups.has(key)) groups.set(key,{key,name,items:[]});
      groups.get(key)!.items.push(row);
    }
    return [...groups.values()].map(group=>({...group,items:sortedWebsiteRows(group.items)})).sort((a,b)=>a.name.localeCompare(b.name,"vi"));
  }, [groupMode, websiteGroups, websiteFilter, filteredIds, filteredRows]);

  const knownCategorySlugs = useMemo(() => new Set(websiteCategoryGroups.flatMap(group => [
    ...(group.parent ? [group.parent.slug] : []), ...group.children.map(child => child.slug),
  ])), [websiteCategoryGroups]);
  const oldCategorySlugs = form.websiteCategorySlugs.filter(slug => !knownCategorySlugs.has(slug));

  function toggleWebsiteCategory(slug: string, checked: boolean) {
    setForm(old => ({ ...old, websiteCategorySlugs: checked
      ? Array.from(new Set([...old.websiteCategorySlugs, slug]))
      : old.websiteCategorySlugs.filter(value => value !== slug) }));
  }

  return (
    <div className="min-h-screen bg-[#f6f6f4]">
      <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">
              Website / Việt Nam
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
              Sản phẩm website
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              Ảnh và nội dung ở đây là nội dung khách nhìn thấy. Giá và tồn kho lấy từ hệ thống nội bộ.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
          <button type="button" onClick={()=>setTimelineOpen(v=>!v)} className="h-11 rounded-xl border border-zinc-300 bg-white px-4 text-sm font-semibold">{timelineOpen ? "Đóng timeline" : "Timeline & thứ tự hiển thị"}</button>
          <button
            onClick={openCreate}
            className="h-11 rounded-xl bg-zinc-950 px-5 text-sm font-semibold text-white shadow-sm hover:bg-zinc-800"
          >
            + Đăng sản phẩm
          </button>
          </div>
        </div>

        {timelineOpen ? <WebsiteProductTimeline onSaved={()=>void load()} /> : null}

        {error && !editorOpen ? (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        <div className="mb-4 rounded-2xl border border-zinc-200 bg-white p-3 shadow-sm">
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
          <input
            aria-label="Tìm bài đăng"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo tên, mã SP, slug..."
            className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-4 text-sm outline-none focus:border-zinc-400 focus:bg-white"
          />
          <select aria-label="Cách xếp nhóm" value={groupMode} onChange={e=>setGroupMode(e.target.value as "website"|"internal")} className="h-11 min-w-0 rounded-xl border border-zinc-200 bg-white px-3 text-sm">
            <option value="website">Xếp theo danh mục Website</option><option value="internal">Xếp theo danh mục nội bộ</option>
          </select>
          <select aria-label="Lọc danh mục Website" value={websiteFilter} onChange={e=>setWebsiteFilter(e.target.value)} className="h-11 min-w-0 rounded-xl border border-zinc-200 bg-white px-3 text-sm" disabled={!websiteNav}>
            <option value="">Tất cả danh mục Website</option>
            {websiteCategoryGroups.map((group,index)=>{const key=`menu:${index}:${group.id}`;return <optgroup key={key} label={group.label}><option value={key}>{group.label} — tất cả</option>{group.children.map(child=><option key={child.slug} value={`${key}:${child.slug}`}>↳ {child.label}</option>)}</optgroup>})}
            <option value="unassigned">Chưa gán danh mục website</option><option value="unknown">Danh mục không còn trong menu</option>
          </select>
          <select aria-label="Lọc danh mục nội bộ" value={internalFilter} onChange={e=>setInternalFilter(e.target.value)} className="h-11 min-w-0 rounded-xl border border-zinc-200 bg-white px-3 text-sm">
            <option value="">Tất cả danh mục nội bộ</option>{internalOptions.map(name=><option key={name} value={name}>{name}</option>)}
          </select>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-zinc-500">
            <span>Danh mục Website lấy theo cấu hình Menu website hiện tại (ưu tiên bản nháp).</span>
            <button type="button" onClick={()=>{setQuery("");setWebsiteFilter("");setInternalFilter("");}} className="underline">Xóa bộ lọc</button>
            <button type="button" disabled={navLoading} onClick={()=>{setWebsiteFilter("");void reloadWebsiteNavigation();}} className="underline disabled:opacity-50">{navLoading?"Đang tải menu...":"Làm mới menu"}</button>
            {navError?<span className="text-red-700">{navError}</span>:null}
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-white p-3 text-xs">
          <strong>Xuất bản hàng loạt</strong><span className="text-zinc-500">Đã chọn {rows.filter(r=>r.status==='DRAFT'&&draftSelected.includes(r.id)).length} bản nháp</span>
          <button disabled={draftPublishing} className="rounded-lg border px-3 py-2" onClick={()=>setDraftSelected(old=>[...new Set([...old,...filteredRows.filter(r=>r.status==='DRAFT').map(r=>r.id)])])}>Chọn tất cả nháp trong bộ lọc</button>
          <button disabled={draftPublishing} className="rounded-lg border px-3 py-2" onClick={()=>setDraftSelected([])}>Bỏ chọn</button>
          <button disabled={draftPublishing||!draftSelected.length} className="rounded-lg bg-zinc-950 px-3 py-2 text-white disabled:opacity-40" onClick={()=>void publishSelectedDrafts()}>Xuất bản đã chọn</button>
          {draftProgress&&<span role="status" className="text-zinc-600">{draftProgress}</span>}
        </div>
        {draftPreview&&<div role="dialog" aria-modal="true" className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"><div className="max-h-[92vh] w-full max-w-5xl overflow-auto rounded-2xl bg-white p-5 shadow-xl"><div className="mb-4 flex justify-between items-center"><h2 className="font-semibold">Xem trước sản phẩm · {draftPreview.status==='DRAFT'?'Nháp':'Website'}</h2><button className="rounded-lg border px-3 py-2 text-xs" onClick={()=>setDraftPreview(null)}>Đóng ×</button></div><div className="grid gap-5 md:grid-cols-2"><div>{(draftPreview.images?.[previewIndex]?.url||draftPreview.coverImageUrl)&&<img className="max-h-[62vh] w-full object-contain bg-zinc-50" src={draftPreview.images?.[previewIndex]?.url||draftPreview.coverImageUrl||''} alt={draftPreview.titleVi||''}/>}<div className="mt-2 flex flex-wrap gap-2">{(draftPreview.images||[]).map((im,i)=><button key={i} onClick={()=>setPreviewIndex(i)} className={'rounded border p-1 '+(previewIndex===i?'border-zinc-900':'border-zinc-200')}><img src={im.url} className="h-16 w-12 object-cover" alt={'Ảnh '+(i+1)}/></button>)}</div><p className="mt-2 text-xs text-zinc-500">{draftPreview.images?.length||0} ảnh đã lưu · bấm từng ảnh để xem</p></div><div className="space-y-4"><h3 className="text-xl font-semibold">{draftPreview.titleVi}</h3><p>{masterPrice(draftPreview.product,draftPreview.colorKey)}</p><p className="text-sm">Màu: {colorLabel(draftPreview.product,draftPreview.colorKey||'')}</p><div className="flex flex-wrap gap-2">{[...new Set(displayedVariants(draftPreview.product,draftPreview.colorKey).map(v=>v.size).filter(Boolean))].map(size=><span key={size} className="rounded border px-4 py-2 text-xs">{size}</span>)}</div><p className="whitespace-pre-wrap text-sm leading-relaxed">{draftPreview.descriptionVi||draftPreview.shortDescriptionVi}</p><p className="text-xs text-zinc-500">Xem trước dữ liệu bài đăng trong Admin, không phải trang Storefront trực tiếp.</p></div></div></div></div>}
        <section className="rounded-2xl border border-zinc-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-zinc-200 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-semibold text-zinc-950">Sản phẩm đã đăng trên website</h2>
              <p className="mt-1 text-xs text-zinc-500">
                {groupMode === "website" ? "Xếp theo thứ tự menu cha / menu con. Một bài thuộc nhiều menu có thể xuất hiện ở nhiều nhóm." : "Xếp theo danh mục chính xác của sản phẩm nội bộ."}
              </p>
            </div>
            <div className="text-xs font-medium text-zinc-500">
              {filteredRows.length} / {rows.length} bài đăng · {groupedRows.length} nhóm
            </div>
          </div>

          {loading ? (
            <div className="p-10 text-center text-sm text-zinc-500">Đang tải...</div>
          ) : groupedRows.length === 0 ? (
            <div className="p-12 text-center">
              <div className="text-base font-medium text-zinc-900">{query || internalFilter || websiteFilter ? "Không có sản phẩm phù hợp" : "Chưa có sản phẩm website"}</div>
              <div className="mt-1 text-sm text-zinc-500">{query || internalFilter || websiteFilter ? "Thử thay đổi hoặc xóa bộ lọc." : "Bấm “Đăng sản phẩm” để tạo bài đầu tiên."}</div>
            </div>
          ) : (
            <div className="divide-y divide-zinc-200">
              {groupedRows.map((group) => {
                const opened = openGroups[group.key] !== false;
                const publishedCount = group.items.filter((row) => row.status === "PUBLISHED").length;

                return (
                  <div key={group.key}>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenGroups((old) => ({
                          ...old,
                          [group.key]: !opened,
                        }))
                      }
                      className="flex w-full items-center justify-between gap-4 px-4 py-4 text-left hover:bg-zinc-50"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-sm font-semibold text-zinc-700">
                          {opened ? "−" : "+"}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-zinc-950">{group.name}</div>
                          <div className="mt-0.5 text-xs text-zinc-500">
                            {group.items.length} sản phẩm · {publishedCount} đang đăng
                          </div>
                        </div>
                      </div>
                      <div className="flex max-w-[55%] flex-wrap justify-end gap-1.5">
                        {group.items.slice(0, 5).map((row) => (
                          <span
                            key={row.id}
                            className="max-w-[170px] truncate rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] text-zinc-600"
                          >
                            {row.titleVi || row.product?.name || "Chưa có tên"}
                          </span>
                        ))}
                        {group.items.length > 5 ? (
                          <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] text-zinc-500">
                            +{group.items.length - 5}
                          </span>
                        ) : null}
                      </div>
                    </button>

                    {opened ? (
                      <div className="border-t border-zinc-100 bg-[#fafafa] px-3 py-2">
                        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                          {group.items.map((row) => {
                            const cover = row.coverImageUrl || row.images?.[0]?.url || "";
                            return (
                              <article
                                key={row.id}
                                className="flex min-w-0 gap-3 rounded-xl border border-zinc-200 bg-white p-3"
                              >
                                {row.status==='DRAFT'&&<input type="checkbox" aria-label={'Chọn '+(row.titleVi||row.slug)} className="mt-1 self-start accent-zinc-900" checked={draftSelected.includes(row.id)} disabled={draftPublishing} onChange={e=>setDraftSelected(old=>e.target.checked?[...new Set([...old,row.id])]:old.filter(id=>id!==row.id))}/>}
                                <div className="h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-zinc-100">
                                  {cover ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={cover} alt="" className="h-full w-full object-cover" />
                                  ) : null}
                                </div>

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="truncate text-sm font-semibold text-zinc-950">
                                        {row.titleVi || row.product?.name || "Chưa có tên"}
                                      </div>
                                      <div className="mt-0.5 truncate text-[11px] text-zinc-400">
                                        {masterCategory(row.product)} · {row.colorKey ? colorLabel(row.product, row.colorKey) || "Không phân màu" : "Tất cả màu (bài cũ)"}
                                      </div>
                                      {groupMode === "internal" ? <div className="mt-0.5 text-[11px] text-zinc-600">Website: {websiteGroups.filter(g=>g.items.some(item=>item.id===row.id)).map(g=>g.name).join(" · ") || "Chưa gán"}</div> : null}
                                      <div className="mt-0.5 truncate text-[11px] text-zinc-500" title={`/products/${row.slug}`}>/products/{row.slug}</div>
                                    </div>
                                    {row.status === "PUBLISHED" ? (
                                      <Badge tone="green">Đăng</Badge>
                                    ) : row.status === "SCHEDULED" ? (
                                      <div className="text-right"><Badge tone="amber">Đã lên lịch</Badge><div className="mt-1 text-[10px] text-zinc-500">{scheduleLabel(row.scheduledAt)}</div></div>
                                    ) : row.status === "ARCHIVED" ? (
                                      <Badge>Lưu trữ</Badge>
                                    ) : (
                                      <Badge tone="amber">Nháp</Badge>
                                    )}
                                  </div>

                                  <div className="mt-2 flex items-center justify-between gap-2">
                                    <div className="truncate text-xs font-medium text-zinc-700">
                                      {masterPrice(row.product, row.colorKey)}
                                    </div>
                                    {row.featured ? (
                                      <span className="text-[11px] text-zinc-500">★ Nổi bật</span>
                                    ) : null}
                                  </div>

                                  {row.colorKey && <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-zinc-600">
                                    <label className="flex items-center gap-2">Hiển thị màu <select aria-label="Hiển thị các màu của mã sản phẩm" value={row.colorDisplayMode||"GROUPED"} disabled={colorModeBusy!==null} onChange={e=>void changeColorMode(row,e.target.value as "GROUPED"|"SEPARATE")} className="max-w-full rounded-md border border-zinc-200 bg-white px-2 py-1 text-zinc-800"><option value="GROUPED">Gộp thành một sản phẩm</option><option value="SEPARATE">Tách từng màu thành thẻ riêng</option></select></label>
                                    <span>{colorModeBusy===row.productId?"Đang lưu...":`${rows.filter(item=>item.productId===row.productId&&item.status==="PUBLISHED").length} bài đang đăng`}</span>
                                  </div>}
                                  <div className="mt-3 flex flex-wrap gap-2">
                                    <button className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs" onClick={()=>{setPreviewIndex(0);setDraftPreview(row);}}>Xem trước · {row.images?.length||0} ảnh</button>
                                    <button
                                      onClick={() => openEdit(row)}
                                      className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium hover:bg-zinc-50"
                                    >
                                      Sửa
                                    </button>
                                    <button
                                      onClick={() => void remove(row)}
                                      className="rounded-lg px-2 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                                    >
                                      Xóa
                                    </button>
                                  </div>
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {editorOpen ? (
        <div className="fixed inset-0 z-[100] bg-black/35 p-0 sm:p-6">
          <div className="mx-auto flex h-full max-w-[1320px] flex-col overflow-hidden bg-[#f7f7f5] sm:rounded-2xl sm:border sm:border-white/20 sm:shadow-2xl">
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-zinc-200 bg-white px-5">
              <div>
                <div className="font-semibold text-zinc-950">
                  {form.id ? "Sửa sản phẩm website" : "Đăng sản phẩm mới"}
                </div>
                <div className="text-xs text-zinc-500">Website Việt Nam · VND</div>
              </div>
              <button
                disabled={saving || uploading}
                onClick={() => setEditorOpen(false)}
                className="rounded-lg px-3 py-2 text-sm text-zinc-500 hover:bg-zinc-100"
              >
                Đóng
              </button>
            </div>

            <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[1fr_370px] lg:overflow-hidden">
              <div className="space-y-5 p-5 lg:overflow-y-auto lg:p-6">
                {error ? (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {error}
                  </div>
                ) : null}

                <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
                  <div className="mb-4">
                    <h2 className="font-semibold text-zinc-950">1. Sản phẩm nội bộ</h2>
                    <p className="mt-1 text-sm text-zinc-500">
                      Chỉ dùng liên kết này để lấy giá, biến thể và trạng thái còn/hết hàng.
                    </p>
                  </div>

                  {!form.id ? (
                    <div className="space-y-2">
                      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                      <select aria-label="Danh mục sản phẩm nội bộ" value={masterCategoryFilter} onChange={e=>{setMasterCategoryFilter(e.target.value);if(form.master && masterQuery===websiteTitleFromMaster(form.master.name || "")) setMasterQuery("");setMasterPage(1);}} className="h-12 min-w-0 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm" disabled={masterCategoriesLoading}>
                        <option value="">{masterCategoriesLoading?"Đang tải danh mục...":"Tất cả danh mục nội bộ"}</option>
                        {masterCategories.map(name=><option key={name} value={name}>{name}</option>)}
                      </select>
                      <input
                        value={masterQuery}
                        onChange={(e) => {setMasterQuery(e.target.value);setMasterPage(1);}}
                        placeholder="Gõ tên hoặc mã sản phẩm..."
                        className="h-12 w-full rounded-xl border border-zinc-200 px-4 text-sm outline-none focus:border-zinc-500"
                      />
                      </div>
                      {masterCategoryError ? <div className="text-xs text-red-700">{masterCategoryError} <button type="button" className="underline" onClick={()=>void reloadMasterCategories()}>Tải lại</button></div> : null}
                      {masterSearchError ? <div className="text-xs text-red-700">{masterSearchError}</div> : null}
                      {searchingMaster ? <div className="text-xs text-zinc-500">Đang tìm sản phẩm...</div> : null}
                      {masterResults.length ? (
                        <div className="rounded-xl border border-zinc-200 bg-white">
                        <div className="max-h-80 overflow-y-auto p-1">
                          {masterResults.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => chooseMaster(p)}
                              className="flex w-full items-center justify-between rounded-lg px-3 py-3 text-left hover:bg-zinc-50"
                            >
                              <div>
                                <div className="text-sm font-medium text-zinc-900">{p.name}</div>
                                <div className="mt-1 text-xs text-zinc-500">
                                  {masterCategory(p)} · {(p.variants || []).map((v) => v.sku).filter(Boolean).slice(0, 3).join(", ")}
                                </div>
                              </div>
                              <div className="text-xs font-medium text-zinc-600">{masterPrice(p)}</div>
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center justify-between gap-2 border-t border-zinc-100 p-2 text-xs text-zinc-600">
                          <span>{(masterPage-1)*30+1}–{(masterPage-1)*30+masterResults.length} / {masterTotal} sản phẩm</span>
                          <div className="flex gap-2"><button type="button" disabled={masterPage<=1||searchingMaster} onClick={()=>setMasterPage(p=>p-1)} className="rounded-lg border px-3 py-1.5 disabled:opacity-40">Trước</button><button type="button" disabled={masterPage*30>=masterTotal||searchingMaster} onClick={()=>setMasterPage(p=>p+1)} className="rounded-lg border px-3 py-1.5 disabled:opacity-40">Sau</button></div>
                        </div>
                        </div>
                      ) : !searchingMaster && !masterSearchError && (masterCategoryFilter || masterQuery.trim().length>=2) && !(form.master && masterQuery===websiteTitleFromMaster(form.master.name||"")) ? <p className="text-xs text-zinc-500">Không tìm thấy sản phẩm phù hợp.</p> : null}
                    </div>
                  ) : null}

                  {form.master ? (
                    <div className={`${form.id ? "" : "mt-4 "}grid gap-3 sm:grid-cols-3`}>
                      <div className="rounded-xl bg-zinc-50 p-3">
                        <div className="text-xs text-zinc-500">Danh mục</div>
                        <div className="mt-1 text-sm font-medium">{masterCategory(form.master)}</div>
                      </div>
                      <div className="rounded-xl bg-zinc-50 p-3">
                        <div className="text-xs text-zinc-500">Giá bán</div>
                        <div className="mt-1 text-sm font-medium">{masterPrice(form.master, form.colorKey)}</div>
                      </div>
                      <div className="rounded-xl bg-zinc-50 p-3">
                        <div className="text-xs text-zinc-500">Tình trạng</div>
                        <div className="mt-1 text-sm font-medium">{masterStockState(form.master, form.colorKey)}</div>
                      </div>
                    </div>
                  ) : null}
                  {form.master ? (
                    <div className="mt-4 space-y-2">
                      <label className="block text-sm font-medium text-zinc-800">Màu của bài đăng</label>
                      <select value={form.colorKey} onChange={e => chooseColor(e.target.value)} disabled={saving || uploading}
                        className="h-12 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm">
                        <option value="" disabled={!!form.colorKey || !form.id}>{form.id && !form.colorKey ? "Tất cả màu (bài cũ)" : "Chọn một màu"}</option>
                        {form.colorKey && !masterColors(form.master).some(c => c.key === form.colorKey) ? <option value={form.colorKey}>{colorLabel(form.master, form.colorKey) || "Không phân màu"} (không còn biến thể hoạt động)</option> : null}
                        {masterColors(form.master).map(c => {
                          const posted = rows.some(row => row.productId === form.productId && row.colorKey === c.key && row.id !== form.id);
                          return <option key={c.key} value={c.key} disabled={posted && c.key !== form.colorKey}>{c.label || "Không phân màu"}{posted ? " — Đã có bài" : ""}</option>;
                        })}
                      </select>
                      <p className="text-xs text-zinc-500">Mỗi màu một bài riêng, chỉ lấy giá, size và tồn kho của màu đã chọn. Bài cũ có thể giữ tất cả màu hoặc chuyển sang một màu.</p>
                      {!masterColors(form.master).length ? <p className="text-xs text-amber-700">Không tìm thấy biến thể đang hoạt động trong dữ liệu sản phẩm nội bộ.</p> : null}
                    </div>
                  ) : null}
                </section>

                <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
                  <div className="mb-4">
                    <h2 className="font-semibold text-zinc-950">2. Ảnh sản phẩm trên website</h2>
                    <p className="mt-1 text-sm text-zinc-500">
                      Chỉ ảnh upload ở đây được dùng trên website. Không lấy ảnh từ sản phẩm nội bộ.
                    </p>
                  </div>

                  <label className="flex cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-zinc-200 bg-zinc-50 px-5 py-8 text-center hover:border-zinc-400 hover:bg-white">
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploading || saving}
                      multiple
                      className="hidden"
                      onChange={(e) => void onUpload(e.target.files)}
                    />
                    <div>
                      <div className="text-sm font-semibold text-zinc-900">
                        {uploading ? "Đang upload ảnh..." : "+ Chọn ảnh để upload"}
                      </div>
                      <div className="mt-1 text-xs text-zinc-500">Có thể chọn nhiều ảnh cùng lúc</div>
                    </div>
                  </label>

                  {form.images.length ? (
                    <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                      {form.images.map((img, index) => {
                        const isCover = img.url === form.coverImageUrl;
                        return (
                          <div
                            key={`${img.url}-${index}`}
                            className={`overflow-hidden rounded-xl border bg-white ${isCover ? "border-zinc-950 ring-1 ring-zinc-950" : "border-zinc-200"}`}
                          >
                            <div className="relative aspect-[4/5] bg-zinc-100">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={img.url} alt="" className="h-full w-full object-cover" />
                              {isCover ? (
                                <div className="absolute left-2 top-2 rounded-full bg-zinc-950 px-2 py-1 text-[10px] font-semibold text-white">
                                  ẢNH ĐẠI DIỆN
                                </div>
                              ) : null}
                            </div>
                            <div className="grid grid-cols-2 gap-1 p-2">
                              <button
                                type="button"
                                onClick={() => makeCover(img.url)}
                                className="col-span-2 rounded-md bg-zinc-100 px-2 py-1.5 text-[11px] font-medium hover:bg-zinc-200"
                              >
                                Đặt làm ảnh chính
                              </button>
                              <button
                                type="button"
                                disabled={index === 0}
                                onClick={() => moveImage(index, -1)}
                                className="rounded-md border border-zinc-200 px-2 py-1 text-xs disabled:opacity-30"
                              >
                                ←
                              </button>
                              <button
                                type="button"
                                disabled={index === form.images.length - 1}
                                onClick={() => moveImage(index, 1)}
                                className="rounded-md border border-zinc-200 px-2 py-1 text-xs disabled:opacity-30"
                              >
                                →
                              </button>
                              <button
                                type="button"
                                onClick={() => removeImage(index)}
                                className="col-span-2 rounded-md px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
                              >
                                Xóa ảnh
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </section>

                <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
                  <h2 className="font-semibold text-zinc-950">Ảnh sản phẩm 360°</h2>
                  <p className="mt-1 text-sm text-zinc-500">Riêng cho bài đăng/màu này. GIF/WebP động hoặc bộ JPG/PNG/WebP đánh số theo góc quay. Tối đa 72 góc, 12 MB/file. Không trộn vào album ảnh chính.</p>
                  <label className="mt-4 block cursor-pointer rounded-xl border-2 border-dashed border-zinc-200 bg-zinc-50 p-5 text-center text-sm font-medium">
                    <input type="file" accept="image/gif,image/webp,image/png,image/jpeg" multiple disabled={uploading || saving} className="hidden" onChange={e => {const files=Array.from(e.target.files || []); e.target.value=""; void onSpinUpload(files);}} />
                    {spinProgress || (form.spin360.frameUrls.length ? "Thay bộ ảnh 360°" : "+ Tải ảnh 360°")}
                  </label>
                  {form.spin360.frameUrls.length > 0 ? <>
                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <span className="text-sm font-medium">{form.spin360.frameUrls.length} khung hình</span>
                      <ProductSpin360 spin={{...form.spin360, enabled:true}} name={form.titleVi || "Sản phẩm"} label="Xem trước 360°" />
                      <button type="button" disabled={uploading || saving} className="text-sm text-red-600 underline" onClick={() => setField("spin360", emptySpin())}>Xóa bộ ảnh</button>
                      <button type="button" disabled={uploading || saving} className="text-sm underline" onClick={() => setSpin({frameUrls:[...form.spin360.frameUrls].reverse()})}>Đảo chiều</button>
                    </div>
                    <div className="mt-3 flex gap-2 overflow-x-auto pb-2">
                      {form.spin360.frameUrls.map((url,i) => <div key={url} className="w-20 shrink-0 text-center text-xs"><img src={url} alt={`Góc ${i+1}`} loading="lazy" className="h-20 w-20 rounded border object-contain"/><div>{i+1}</div><div className="flex justify-center gap-2"><button type="button" disabled={i===0 || uploading || saving} onClick={()=>{const f=[...form.spin360.frameUrls];[f[i-1],f[i]]=[f[i],f[i-1]];setSpin({frameUrls:f});}}>←</button><button type="button" disabled={i===form.spin360.frameUrls.length-1 || uploading || saving} onClick={()=>{const f=[...form.spin360.frameUrls];[f[i],f[i+1]]=[f[i+1],f[i]];setSpin({frameUrls:f});}}>→</button></div></div>)}
                    </div>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      {([['enabled','Hiển thị nút 360° trên website'],['autoplay','Tự xoay khi mở'],['manual','Cho phép khách kéo xoay'],['autoZoom','Tự zoom gần – xa']] as const).map(([key,label])=><label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.spin360[key]} onChange={e=>setSpin({[key]:e.target.checked})}/>{label}</label>)}
                      <label className="text-sm">Thời gian mỗi vòng (giây)<input type="number" min={3} max={20} step={1} value={form.spin360.durationMs/1000} onChange={e=>setSpin({durationMs: Math.max(3,Math.min(20,Number(e.target.value)||8))*1000})} className="ml-2 w-20 rounded border p-2"/></label>
                    </div>
                  </> : null}
                </section>

                <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
                  <h2 className="mb-4 font-semibold text-zinc-950">3. Nội dung khách nhìn thấy</h2>

                  <div className="grid gap-4">
                    <label>
                      <div className="mb-1.5 text-sm font-medium text-zinc-700">Tên sản phẩm</div>
                      <input
                        value={form.titleVi}
                        onChange={(e) => {
                          const title = e.target.value;
                          setForm((old) => {
                            const next = { ...old, titleVi: title };
                            return { ...next, slug: old.slugLocked || old.slugManual ? old.slug : automaticSlug(next) };
                          });
                        }}
                        placeholder="Ví dụ: Vintage Flannel Shirt"
                        className="h-12 w-full rounded-xl border border-zinc-200 px-4 text-sm outline-none focus:border-zinc-500"
                      />
                    </label>

                    <label className="text-sm">Tên sản phẩm tiếng Anh
                      <input className="h-12 w-full rounded-xl border border-zinc-200 px-4" value={form.titleEn} onChange={e=>setField("titleEn",e.target.value)} placeholder="Để trống để dùng bản dịch theo từ điển"/>
                    </label>
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.marketInternational} onChange={e=>setField("marketInternational",e.target.checked)}/>Cho bán ở thị trường quốc tế</label>

                    <label>
                      <div className="mb-1.5 text-sm font-medium text-zinc-700">Đường dẫn</div>
                      <div className="flex h-12 overflow-hidden rounded-xl border border-zinc-200">
                        <span className="flex items-center bg-zinc-50 px-3 text-sm text-zinc-400">/products/</span>
                        <input
                          value={form.slug}
                          readOnly={form.slugLocked}
                          onChange={(e) => {
                            const slug = e.target.value;
                            setForm(old => ({ ...old, slug, slugManual: true }));
                          }}
                          onBlur={() => setForm(old => ({ ...old, slug: old.slugLocked ? old.slug : slugify(old.slug) || automaticSlug(old) }))}
                          placeholder="Tự động tạo từ tên và màu"
                          className="min-w-0 flex-1 px-3 text-sm outline-none read-only:bg-zinc-50"
                        />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
                        <span>{form.slugLocked ? "Giữ nguyên link đã xuất bản." : "Tự tạo từ tên và màu. Nếu trùng, hệ thống tự thêm hậu tố."}</span>
                        {!form.slugLocked ? <button type="button" className="underline" onClick={() => setForm(old => ({ ...old, slugManual: false, slug: automaticSlug(old) }))}>Tạo lại tự động</button> : null}
                      </div>
                    </label>

                    <div>
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-medium text-zinc-700">Danh mục trên website</div>
                        <button type="button" disabled={navLoading} onClick={() => void reloadWebsiteNavigation()} className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs hover:bg-zinc-50 disabled:opacity-50">
                          {navLoading ? "Đang tải..." : "Làm mới menu"}
                        </button>
                      </div>
                      <p className="mb-3 text-xs leading-relaxed text-zinc-500">Chọn menu chính hoặc nhiều menu con. Sản phẩm thuộc menu con cũng xuất hiện trong danh mục chính sau khi menu được xuất bản. Danh sách lấy từ Menu website, không tạo danh mục riêng.</p>
                      {navError ? <p className="mb-2 text-sm text-red-700">{navError}</p> : null}
                      <div className="grid gap-3 sm:grid-cols-2">
                        {websiteCategoryGroups.map(group => {
                          const inherited = group.children.some(child => form.websiteCategorySlugs.includes(child.slug));
                          return (
                            <div key={group.id} className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
                              {group.parent ? (() => {
                                const option = group.parent;
                                const checked = form.websiteCategorySlugs.includes(option.slug);
                                return <label className={`flex cursor-pointer items-center gap-2 px-3 py-3 ${checked ? "bg-zinc-950 text-white" : "bg-zinc-50 text-zinc-900"}`}>
                                  <input type="checkbox" checked={checked} onChange={e => toggleWebsiteCategory(option.slug, e.target.checked)} className="h-4 w-4 shrink-0 accent-zinc-950" />
                                  <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{group.label}</div><div className={`break-all text-[11px] ${checked ? "text-white/60" : "text-zinc-500"}`}>/collections/{option.slug}</div></div>
                                  {inherited && !checked ? <span className="max-w-24 text-right text-[10px] text-zinc-500">Có SP từ menu con</span> : null}
                                </label>;
                              })() : <div className="bg-zinc-50 px-3 py-3 text-sm font-semibold">{group.label}</div>}
                              {group.children.length ? <div className="space-y-1 p-2">
                                {group.children.map(option => {
                                  const checked = form.websiteCategorySlugs.includes(option.slug);
                                  return <label key={option.slug} className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 ${checked ? "bg-zinc-950 text-white" : "text-zinc-700 hover:bg-zinc-100"}`}>
                                    <input type="checkbox" checked={checked} onChange={e => toggleWebsiteCategory(option.slug, e.target.checked)} className="h-4 w-4 shrink-0 accent-zinc-950" />
                                    <span className="min-w-0"><span className="block text-sm">↳ {option.label}</span><span className={`block break-all text-[11px] ${checked ? "text-white/60" : "text-zinc-400"}`}>/collections/{option.slug}</span></span>
                                  </label>;
                                })}
                              </div> : <p className="px-3 py-2 text-xs text-zinc-400">Chưa có danh mục con riêng.</p>}
                              {group.ignored.length ? <p className="border-t border-zinc-100 px-3 py-2 text-[11px] text-zinc-500">Link trùng hoặc chưa có URL danh mục riêng: {group.ignored.join(", ")}. Chỉnh trong Menu website.</p> : null}
                            </div>
                          );
                        })}
                      </div>
                      {!navLoading && !websiteCategoryGroups.length && !navError ? <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Chưa có danh mục website. Tạo link /collections/ten-danh-muc trong Menu website.</div> : null}
                      {!navLoading && !navError && oldCategorySlugs.length ? <div className="mt-3 rounded-xl border border-zinc-200 p-3 text-xs text-zinc-600">
                        <div className="mb-2 font-medium">Danh mục đã lưu nhưng không còn trong menu (giữ nguyên nếu không bỏ chọn)</div>
                        {oldCategorySlugs.map(slug => <label key={slug} className="flex items-center gap-2 py-1"><input type="checkbox" checked onChange={e => toggleWebsiteCategory(slug, e.target.checked)} /> /collections/{slug}</label>)}
                      </div> : null}
                    </div>

                    <WebsiteProductDetailEditor legacyIntroduction={form.descriptionVi || form.shortDescriptionVi} productSlug={form.slug} key={form.id || form.productId || "new"} value={form.detailInfo || {}} onChange={value=>setField("detailInfo",value)} variantSizes={displayedVariants(form.master, form.colorKey).map(v=>v.size || "")} disabled={saving || uploading} />
                  </div>
                </section>
              </div>

              <aside className="border-t border-zinc-200 bg-white p-5 lg:overflow-y-auto lg:border-l lg:border-t-0">
                <div className="sticky top-0 space-y-5">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-[0.15em] text-zinc-400">Xem trước</div>

                    <div className="mt-3 overflow-hidden rounded-2xl border border-zinc-200">
                      <div className="aspect-[4/5] bg-zinc-100">
                        {form.coverImageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={form.coverImageUrl} alt="" className="h-full w-full object-cover" />
                        ) : null}
                      </div>
                      <div className="p-4">
                        <div className="font-medium text-zinc-950">{form.titleVi || "Tên sản phẩm"}</div>
                        <div className="mt-2 text-sm font-medium text-zinc-950">{masterPrice(form.master, form.colorKey)}</div>
                        <div className="mt-2 text-xs text-zinc-500">{masterCategory(form.master)}</div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-zinc-200 p-4">
                    <label className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-medium text-zinc-900">Sản phẩm nổi bật</div>
                        <div className="mt-0.5 text-xs text-zinc-500">Hiện ở khu vực nổi bật trang chủ</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={form.featured}
                        onChange={(e) => setField("featured", e.target.checked)}
                        className="h-5 w-5 accent-zinc-950"
                      />
                    </label>
                  </div>

                  <div className="rounded-xl bg-zinc-50 p-4 text-xs leading-5 text-zinc-600">
                    <b>Quy tắc tồn kho:</b> website chỉ dùng dữ liệu nội bộ để biết màu/size nào còn hay hết.
                    Khách không nhìn thấy số lượng tồn cụ thể.
                  </div>

                  <div className="rounded-xl border border-zinc-200 p-4 text-sm">
                    <label className="grid gap-2">
                      <span className="font-semibold">Ngày ra mắt sản phẩm · Timeline</span>
                      <input type="date" min="1900-01-01" value={form.launchDate} onChange={e=>setField("launchDate",e.target.value)} disabled={saving || uploading} className="w-full rounded-lg border border-zinc-300 p-2" />
                      <span className="text-xs text-zinc-500">Để trống = tự lấy ngày đăng thật{form.publishedAt ? ` (${launchDateInput(form.publishedAt)})` : ""}. Nhập ngày cũ nếu đăng bổ sung sản phẩm đã ra mắt trước đây. Không ảnh hưởng lịch xuất bản.</span>
                    </label>
                    {form.launchDate ? <button type="button" onClick={()=>setField("launchDate","")} className="mt-2 text-xs underline">Dùng ngày đăng thật</button> : null}
                  </div>
                  <div className="grid gap-2 pt-2">
                    <button
                      disabled={saving || uploading}
                      onClick={() => void save("PUBLISHED")}
                      className="h-12 rounded-xl bg-zinc-950 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                    >
                      {saving ? "Đang lưu..." : "Đăng bán"}
                    </button>
                    <label className="grid gap-1 rounded-xl border border-zinc-200 p-3 text-sm">
                      <span className="font-semibold">Lên lịch đăng (giờ Việt Nam, GMT+7)</span>
                      <input type="datetime-local" value={form.scheduledLocal} min={scheduleLocal(new Date(Date.now()+60000).toISOString())} onChange={e=>setField("scheduledLocal",e.target.value)} disabled={saving || uploading} className="w-full rounded-lg border border-zinc-300 p-2" />
                      <span className="text-xs text-zinc-500">Bài đăng không xuất hiện công khai trước thời gian này.</span>
                      <button type="button" disabled={saving || uploading || !form.scheduledLocal} onClick={()=>void save("SCHEDULED")} className="h-10 rounded-lg bg-zinc-100 font-semibold disabled:opacity-50">{form.status==="SCHEDULED"?"Cập nhật lịch đăng":"Lên lịch đăng"}</button>
                    </label>
                    <button
                      disabled={saving || uploading}
                      onClick={() => void save("DRAFT")}
                      className="h-11 rounded-xl border border-zinc-300 bg-white text-sm font-semibold text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
                    >
                      {form.status === "SCHEDULED" ? "Hủy lịch · Lưu bản nháp" : "Lưu bản nháp"}
                    </button>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
