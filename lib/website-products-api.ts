import type { Spin360 } from "@/components/ProductSpin360";
import { API_BASE } from "@/lib/api-base";
import type { ProductDetailInfo, SizeGuide, SizeTemplate } from "@/lib/size-guide";

function token() {
  if (typeof window === "undefined") return "";
  return (
    localStorage.getItem("token") ||
    localStorage.getItem("accessToken") ||
    localStorage.getItem("the1970_token") ||
    ""
  );
}

async function request(path: string, init?: RequestInit) {
  const t = token();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(t ? { Authorization: `Bearer ${t}` } : {}),
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const message = Array.isArray(json?.message)
      ? json.message.join(", ")
      : json?.message;
    throw new Error(message || `API error ${res.status}`);
  }
  return json?.data || json;
}

export type WebsiteImageDraft = {
  url: string;
  altVi?: string;
  altEn?: string;
  sortOrder?: number;
};

export type WebsiteProductPayload = {
  productId: string;
  colorKey?: string;
  slug: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED" | "SCHEDULED";
  scheduledAt?: string | null;
  launchDate?: string | null;
  marketVn: boolean;
  marketInternational: boolean;
  featured: boolean;
  sortOrder: number;
  websiteCategorySlugs: string[];
  titleVi: string;
  titleEn?: string;
  shortDescriptionVi?: string;
  shortDescriptionEn?: string;
  descriptionVi?: string;
  descriptionEn?: string;
  coverImageUrl?: string;
  seoTitleVi?: string;
  seoTitleEn?: string;
  seoDescriptionVi?: string;
  seoDescriptionEn?: string;
  spin360?: Spin360 | null;
  detailInfo?: ProductDetailInfo;
  images: WebsiteImageDraft[];
};

export function getWebsiteProducts(q = "") {
  return request(`/website/products?q=${encodeURIComponent(q)}`);
}
export function createWebsiteProduct(body: WebsiteProductPayload) {
  return request("/website/products", { method: "POST", body: JSON.stringify(body) });
}
export function updateWebsiteProduct(id: string, body: WebsiteProductPayload) {
  return request(`/website/products/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}
export function deleteWebsiteProduct(id: string) {
  return request(`/website/products/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function getMasterProductCategories(): Promise<string[]> {
  const data = await request("/products/category-options");
  if (!Array.isArray(data)) throw new Error("Danh sách danh mục nội bộ không hợp lệ.");
  return data.filter((value: unknown): value is string => typeof value === "string" && !!value.trim());
}

export async function searchMasterProductsPage(q: string, category = "", page = 1) {
  const params = new URLSearchParams({ q, page: String(page), limit: "30" });
  if (category) params.set("category", category);
  const t = token();
  const res = await fetch(`${API_BASE}/products?${params}`, {
    headers: { Accept: "application/json", ...(t ? {Authorization: `Bearer ${t}`} : {}) },
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.message || "Không tìm được sản phẩm nội bộ.");
  const payload = Array.isArray(json?.data) ? json : json?.data || json;
  const items = Array.isArray(payload) ? payload : Array.isArray(payload?.data) ? payload.data : Array.isArray(payload?.items) ? payload.items : [];
  const total = Number(payload?.total ?? json?.total ?? items.length);
  return {items, total: Number.isFinite(total) ? Math.max(items.length,total) : items.length};
}

export async function searchMasterProducts(q: string) {
  return (await searchMasterProductsPage(q)).items;
}

export async function uploadWebsiteImage(file: File) {
  const t = token();
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_BASE}/products/upload-image`, {
    method: "POST",
    headers: t ? { Authorization: `Bearer ${t}` } : undefined,
    body: form,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.message || "Upload ảnh thất bại.");
  const url = String(json?.url || json?.secure_url || json?.data?.url || "").trim();
  if (!url) throw new Error("Backend không trả URL ảnh.");
  return url;
}

export async function uploadWebsiteSpinFrame(file: File): Promise<string[]> {
  const t = token();
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_BASE}/website/products/upload-360`, {
    method: "POST", headers: t ? {Authorization: `Bearer ${t}`} : undefined, body: form,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(Array.isArray(json?.message) ? json.message.join(", ") : json?.message || "Upload ảnh 360° thất bại.");
  const urls = json?.data?.frameUrls || json?.frameUrls;
  if (!Array.isArray(urls) || !urls.length || !urls.every((url: unknown) => typeof url === "string")) throw new Error("Backend không trả bộ ảnh 360°.");
  return urls;
}

export function getWebsiteCollectionOrder() {
  return request("/website/collection-order");
}
export function saveWebsiteCollectionOrder(body: {slug:string;mode:import("@/lib/collection-order").CollectionOrderMode;dates:Array<{id:string;launchDate:string|null}>}) {
  return request("/website/collection-order", {method:"PATCH", body:JSON.stringify(body)});
}

export async function getSizeTemplates(): Promise<SizeTemplate[]> {
  const rows = await request("/website/size-templates");
  if (!Array.isArray(rows)) throw new Error("Không tải được bảng size mẫu.");
  return rows;
}
export function saveSizeTemplate(name:string,guide:SizeGuide):Promise<SizeTemplate> {
  return request("/website/size-templates",{method:"POST",body:JSON.stringify({name,guide})});
}
