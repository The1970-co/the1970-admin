import type {
  HomepageConfig,
  HomepageImage,
  HomepageItem,
  HomepageBlock,
  HomepageBlockType,
} from "./website-homepage-types";

export type {
  HomepageConfig,
  HomepageImage,
  HomepageItem,
  HomepageBlock,
  HomepageBlockType,
};

const PROD_CORE =
  "https://the1970-core-api-production.up.railway.app";

function base() {
  if (typeof window !== "undefined") {
    const host = window.location.hostname.toLowerCase();

    if (
      host === "localhost" ||
      host === "127.0.0.1"
    ) {
      return (
        process.env.NEXT_PUBLIC_CORE_API_URL ||
        process.env.NEXT_PUBLIC_API_URL ||
        "http://localhost:3001"
      ).replace(/\/$/, "");
    }

    if (
      host === "operations.the1970.co"
    ) {
      return PROD_CORE;
    }
  }

  return (
    process.env.NEXT_PUBLIC_CORE_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    PROD_CORE
  ).replace(/\/$/, "");
}

function token() {
  if (typeof window === "undefined") return "";
  return (
    localStorage.getItem("token") ||
    localStorage.getItem("accessToken") ||
    localStorage.getItem("the1970_token") ||
    ""
  );
}

async function request(
  path: string,
  init?: RequestInit,
) {
  const t = token();

  const res = await fetch(`${base()}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body
        ? { "Content-Type": "application/json" }
        : {}),
      ...(t
        ? { Authorization: `Bearer ${t}` }
        : {}),
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });

  const json = await res.json().catch(() => null);

  if (!res.ok) {
    throw new Error(
      json?.message || `API error ${res.status}`,
    );
  }

  return json?.data || json;
}

export function getHomepageAdmin(
  market = "VN",
) {
  return request(
    `/website/homepage?market=${encodeURIComponent(
      market,
    )}`,
  );
}

export function saveHomepageDraft(
  config: HomepageConfig,
  market = "VN",
) {
  return request(
    `/website/homepage?market=${encodeURIComponent(
      market,
    )}`,
    {
      method: "PATCH",
      body: JSON.stringify({ config }),
    },
  );
}

export function publishHomepage(
  market = "VN",
) {
  return request(
    `/website/homepage/publish?market=${encodeURIComponent(
      market,
    )}`,
    {
      method: "POST",
    },
  );
}

export async function uploadHomepageVideo(file: File): Promise<string> {
  if (file.size > 50 * 1024 * 1024) throw new Error("Video tối đa 50 MB.");
  if (!["video/mp4", "video/webm", "image/gif"].includes(file.type)) throw new Error("Chọn file MP4, WebM hoặc GIF.");
  const form = new FormData();
  form.append("file", file);
  const t = token();
  const res = await fetch(`${base()}/website/homepage/upload-video`, { method: "POST", headers: t ? { Authorization: `Bearer ${t}` } : {}, body: form });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(Array.isArray(json?.message) ? json.message.join(", ") : json?.message || `Upload video thất bại (${res.status})`);
  const url = json?.data?.url || json?.url;
  if (typeof url !== "string" || !url.startsWith("https://")) throw new Error("Backend không trả URL video hợp lệ.");
  return url;
}

export const listLandingPages=()=>request("/website/homepage/landing");
export const createLandingPage=(slug:string,title:string)=>request("/website/homepage/landing",{method:"POST",body:JSON.stringify({slug,title})});
export const getLandingPage=(slug:string)=>request(`/website/homepage/landing/${encodeURIComponent(slug)}`);
export const saveLandingPage=(slug:string,config:HomepageConfig)=>request(`/website/homepage/landing/${encodeURIComponent(slug)}`,{method:"PATCH",body:JSON.stringify({config})});
export const publishLandingPage=(slug:string)=>request(`/website/homepage/landing/${encodeURIComponent(slug)}/publish`,{method:"POST"});
export const saveProductDetailSettings=(config:unknown,publish=false)=>request(`/website/homepage/detail${publish?"/publish":""}?market=VN`,{method:publish?"POST":"PATCH",body:JSON.stringify({config})});
