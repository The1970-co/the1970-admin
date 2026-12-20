"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Bell,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock3,
  Filter,
  ImageIcon,
  Loader2,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
  MoreHorizontal,
  Paperclip,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Tag,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import FacebookPostsPanelBase from "./FacebookPostsPanel";
const FacebookPostsPanel = () => <FacebookPostsPanelBase language="vi" />;
import { apiJson } from "@/lib/api";
import { PERMISSIONS } from "@/lib/permissions";
import { useAuth } from "@/components/admin/auth/AuthProvider";
import {
  assignOmniConversation,
  createOmniConversationNote,
  updateOmniConversationNote,
  deleteOmniConversationNote,
  listOmniNoteTemplates,
  createOmniNoteTemplate,
  updateOmniNoteTemplate,
  deleteOmniNoteTemplate,
  createOmniQuickOrder,
  cancelOmniQuickOrder,
  deleteOmniQuickOrder,
  getOmniConversation,
  listOmniConversations,
  markOmniConversationRead,
  markOmniConversationUnread,
  openOmniInboxEventSource,
  sendOmniMessage,
  uploadOmniAttachment,
  updateOmniConversationStatus,
  updateOmniConversationTags,
  type OmniChannel,
  type OmniConversation,
  type OmniConversationStatus,
  type OmniMessage,
  type OmniNoteTemplate,
  type OmniTagTemplate,
  type OmniQuickOrder,
  type OmniQuickReplyTemplate,
  type OmniAssignmentSettings,
  type OmniAssignmentReport,
  getOmniAssignmentSettings,
  getOmniAssignmentReport,
  updateOmniAssignmentSettings,
  listOmniAssignmentHistory,
  sendOmniHeartbeat,
  listOmniQuickReplies,
  createOmniQuickReply,
  updateOmniQuickReply,
  deleteOmniQuickReply,
  deleteAllOmniQuickReplies,
  listOmniTagTemplates,
  createOmniTagTemplate,
  updateOmniTagTemplate,
  deleteOmniTagTemplate,
} from "@/lib/omni-inbox-api";
import {
  getProductsForOrder,
  resolveGhnAddress,
  type OrderProduct,
} from "@/lib/create-order-api";
import { uploadProductImage } from "@/lib/products-api";
import {
  getProvinces,
  getDistricts,
  getWards,
  type ProvinceItem,
  type DistrictItem,
  type WardItem,
} from "@/lib/address-api";
import * as XLSX from "xlsx";

type InboxFilter = "LATEST" | "UNREAD" | "READ_UNANSWERED";
type WorkspaceKey =
  | "inbox"
  | "facebook"
  | "instagram"
  | "comments"
  | "posts"
  | "livestream"
  | "customers"
  | "tags"
  | "assignments"
  | "orders"
  | "quickReplies"
  | "reports"
  | "settings"
  | "noteSettings"
  | "assignmentSettings";

const WORKSPACE_TITLES: Record<WorkspaceKey, string> = {
  inbox: "Hộp thư đến",
  facebook: "Facebook Messenger",
  instagram: "Instagram Direct",
  comments: "Bình luận",
  posts: "Bài viết",
  livestream: "Livestream",
  customers: "Khách hàng",
  tags: "Nhãn hội thoại",
  assignments: "Phân công nhân viên",
  orders: "Đơn nháp từ hội thoại",
  quickReplies: "Mẫu trả lời nhanh",
  reports: "Báo cáo inbox",
  settings: "Cài đặt kết nối",
  noteSettings: "Cài đặt ghi chú",
  assignmentSettings: "Cài đặt chia tin nhắn",
};

const INBOX_FILTERS: { key: InboxFilter; label: string }[] = [
  { key: "LATEST", label: "Mới nhất" },
  { key: "UNREAD", label: "Chưa đọc" },
  { key: "READ_UNANSWERED", label: "Đã đọc chưa trả lời" },
];


// The server filters the workspace before pagination.
async function unreadPage(args: { q: string; channel: string; assigneeId: string; tag: string; limit: number }, workspace: string, page: number) {
  const params = new URLSearchParams({ status: "ALL", unread: "1", limit: String(args.limit), page: String(page), workspace });
  if (args.q) params.set("q", args.q);
  if (args.channel && args.channel !== "ALL") params.set("channel", args.channel);
  if (args.assigneeId) params.set("assigneeId", args.assigneeId);
  if (args.tag) params.set("tag", args.tag);
  const data = await apiJson(`/omni-inbox/conversations?${params.toString()}`, {
    redirectOnUnauthorized: false, timeoutMs: 30000,
  } as any) as { items: OmniConversation[]; hasNext: boolean; page: number };
  if (!Array.isArray(data?.items) || Number(data.page) !== page) throw new Error("Không tải được trang hội thoại chưa đọc.");
  return data;
}

async function listReadUnansweredConversations(args: {
  q?: string;
  channel?: string;
  assigneeId?: string;
  tag?: string;
  page: number;
  limit: number;
}) {
  const params = new URLSearchParams({
    status: "ALL",
    readUnanswered: "1",
    page: String(args.page),
    limit: String(args.limit),
  });
  if (args.q) params.set("q", args.q);
  if (args.channel && args.channel !== "ALL") params.set("channel", args.channel);
  if (args.assigneeId) params.set("assigneeId", args.assigneeId);
  if (args.tag) params.set("tag", args.tag);
  return apiJson(`/omni-inbox/conversations?${params.toString()}`, {
    redirectOnUnauthorized: false,
    timeoutMs: 30000,
  } as any);
}

const CHANNEL_OPTIONS: { key: OmniChannel | "ALL"; label: string }[] = [
  { key: "ALL", label: "Tất cả kênh" },
  { key: "FACEBOOK", label: "Facebook" },
  { key: "INSTAGRAM", label: "Instagram" },
  { key: "SYSTEM", label: "Hệ thống" },
];

const QUICK_REPLIES = [
  "Dạ shop chào mình ạ, em hỗ trợ mình ngay nhé.",
  "Dạ mẫu này hiện còn hàng, mình cho em xin size/màu cần lấy ạ.",
  "Dạ bên em có hỗ trợ đổi size trong 3 ngày nếu sản phẩm còn nguyên tag ạ.",
  "Dạ mình cho em xin SĐT, địa chỉ nhận hàng và mã sản phẩm để em lên đơn nhé.",
];

type AssigneeOption = { id: string; name: string };
type BranchOption = { id: string; name: string; code?: string };

type SendQueueJob = {
  id: string;
  conversationId: string;
  text: string;
  imageUrls: string[];
  optimisticPrefix: string;
  isCommentReply: boolean;
  imageOffset?: number;
  traversalIndex?: number | null;
};

type MetaConnectionStatus = {
  pageId?: string;
  pageName?: string;
  channel?: OmniChannel;
  webhookPath?: string;
  subscribedFields?: string[];
  tokenConfigured?: boolean;
  graphVerified?: boolean;
  subscriptionVerified?: boolean;
  lastWebhookAt?: string | null;
  graphError?: string;
  subscriptionError?: string;
};

const UNASSIGNED_ASSIGNEE: AssigneeOption = { id: "", name: "Chưa gán" };
const DEFAULT_META_PAGE_ID = "1435304586691707";
const DEFAULT_META_PAGE_NAME = "The 1970";
const DEFAULT_WEBHOOK_PATH = "/webhooks/meta/inbox";
const DEFAULT_SUBSCRIBED_FIELDS = [
  "messages",
  "message_echoes",
  "message_reads",
  "message_deliveries",
  "message_reactions",
  "messaging_postbacks",
  "feed",
];

function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

const OMNI_IMAGE_PREVIEW_EVENT = "omni-image-preview";

function openOmniImagePreview(src?: string | null, alt = "Ảnh trong hội thoại") {
  const url = String(src || "").trim();
  if (!url || typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(OMNI_IMAGE_PREVIEW_EVENT, {
      detail: { src: url, alt },
    }),
  );
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("vi-VN").format(value || 0) + "đ";
}

function getUploadedQuickReplyImageUrl(result: any) {
  if (typeof result === "string") return result;
  return String(
    result?.url ||
      result?.imageUrl ||
      result?.secure_url ||
      result?.secureUrl ||
      result?.data?.url ||
      result?.data?.imageUrl ||
      result?.file?.url ||
      "",
  ).trim();
}

function loadQuickReplyImageForResize(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const objectUrl = URL.createObjectURL(file);

    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(image);
    };

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Không đọc được ảnh để nén."));
    };

    image.src = objectUrl;
  });
}

// Only rewrite known static assets; signed/external/unknown transformation URLs stay intact.
function omniOriginalImageUrl(value: string): string {
  const original = String(value || "").trim();
  try {
    const url = new URL(original);
    if (url.protocol !== "https:" || url.hostname !== "res.cloudinary.com" ||
        url.port || url.username || url.password || url.search || url.hash) return original;
    const match = url.pathname.match(
      /^(\/[^/]+\/image\/upload\/)(?:c_limit,w_(?:1600,h_1600|1200,h_1200|480,h_480|240,h_240)\/(?:q_auto|q_65)\/f_(?:jpg|png|auto)\/)?(v\d+\/the1970\/(?:products|omni-inbox)\/.+\.(?:jpe?g|png))$/i,
    );
    if (!match) return original;
    url.pathname = match[1] + match[2];
    return url.toString();
  } catch { return original; }
}

function omniPreviewImageUrl(value: string, side: 240 | 480): string {
  const original = omniOriginalImageUrl(value);
  try {
    const url = new URL(original);
    if (url.protocol !== "https:" || url.hostname !== "res.cloudinary.com" ||
        url.port || url.username || url.password || url.search || url.hash) return value;
    const match = url.pathname.match(
      /^(\/[^/]+\/image\/upload\/)(v\d+\/the1970\/(?:products|omni-inbox)\/.+\.(?:jpe?g|png))$/i,
    );
    if (!match) return value;
    url.pathname = match[1] + `c_limit,w_${side},h_${side}/q_65/f_auto/` + match[2];
    return url.toString();
  } catch { return value; }
}

function OmniThumbnail({ src, alt, className }: {
  src: string; alt: string; className?: string;
}) {
  const [fallback, setFallback] = useState(false);
  useEffect(() => setFallback(false), [src]);
  return <img src={fallback ? src : omniPreviewImageUrl(src, 240)} alt={alt}
    className={className} loading="lazy" decoding="async"
    onError={() => setFallback(true)} />;
}

async function resizeQuickReplyImageBeforeUpload(file: File) {
  // Preserve animated formats; only static JPEG/PNG photos use the chat budget.
  if (!/^image\/(jpeg|png)$/i.test(file.type)) return file;
  const maxBytes = 250 * 1024;
  const maxSide = 1200;
  const image = await loadQuickReplyImageForResize(file);
  if (file.size <= maxBytes && Math.max(image.width, image.height) <= maxSide) return file;
  let side = Math.min(maxSide, Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Không nén được ảnh. Vui lòng thử lại.");
  let blob: Blob | null = null;
  while (true) {
    const ratio = Math.min(1, side / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * ratio));
    canvas.height = Math.max(1, Math.round(image.height * ratio));
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.76, 0.68, 0.60, 0.52]) {
      blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (!blob) throw new Error("Không nén được ảnh. Vui lòng thử lại.");
      if (blob.size <= maxBytes) break;
    }
    if (blob && blob.size <= maxBytes) break;
    if (side <= 640) throw new Error("Ảnh vẫn quá nặng sau khi nén. Hãy chọn ảnh nhỏ hơn.");
    side = Math.max(640, Math.floor(side * 0.8));
  }
  const baseName = file.name.replace(/\.[^.]+$/, "");
  return new File([blob!], `${baseName}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
}


function formatTime(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  });
}

function conversationDate(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const fmt = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" });
  return fmt.format(date) === fmt.format(new Date()) ? "" : fmt.format(date);
}

function formatDateTime(value?: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
  });
}

function formatMessageDateTime(value?: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function channelBadge(channel: OmniChannel) {
  if (channel === "FACEBOOK") {
    return (
      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 text-[10px] font-black text-white">
        f
      </span>
    );
  }
  if (channel === "INSTAGRAM") {
    return (
      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-pink-500 text-[10px] font-black text-white">
        ◎
      </span>
    );
  }
  return <MessageCircle className="h-4 w-4 text-neutral-500" />;
}

function channelLabel(channel?: OmniChannel) {
  if (channel === "FACEBOOK") return "Facebook Messenger";
  if (channel === "INSTAGRAM") return "Instagram";
  if (channel === "SYSTEM") return "Hệ thống";
  return "-";
}

function statusLabel(status?: string) {
  if (status === "OPEN") return "Chưa trả lời";
  if (status === "PROCESSING") return "Đang xử lý";
  if (status === "PENDING") return "Cần theo dõi";
  if (status === "CLOSED") return "Đã chốt";
  if (status === "SPAM") return "Spam";
  return status || "-";
}

function customerName(conversation?: OmniConversation | null) {
  return conversation?.customer?.name || "Khách chưa rõ tên";
}

function customerAvatar(conversation?: OmniConversation | null) {
  return conversation?.customer?.avatarUrl || "";
}

// SSE profile updates may arrive while an older conversations request is still in flight.
// Preserve the newest customer record instead of letting an old list response
// overwrite a freshly archived avatar or restored customer name.
function mergeNewestCustomerProfile(
  previous: OmniConversation | null | undefined,
  incoming: OmniConversation,
): OmniConversation {
  if (!previous?.customer || !incoming.customer) return incoming;
  const oldCustomer = previous.customer;
  const newCustomer = incoming.customer;
  if (oldCustomer.id !== newCustomer.id) return incoming;
  const oldAt = new Date((oldCustomer as any).updatedAt || 0).getTime();
  const newAt = new Date((newCustomer as any).updatedAt || 0).getTime();
  // Preserve a newer SSE profile if a slower request resolves afterwards.
  if (Number.isFinite(oldAt) && Number.isFinite(newAt) && oldAt > newAt) {
    return { ...incoming, customer: oldCustomer };
  }
  // Partial SSE payloads must not erase a known name/avatar.
  return {
    ...incoming,
    customer: {
      ...oldCustomer,
      ...newCustomer,
      name: newCustomer.name || oldCustomer.name,
      avatarUrl: newCustomer.avatarUrl || oldCustomer.avatarUrl,
    },
  };
}

function parseEventPayload(event: MessageEvent) {
  try {
    return JSON.parse(event.data);
  } catch {
    return event.data;
  }
}

function isOptimisticOmniMessage(message?: OmniMessage | null) {
  return String(message?.id || "").startsWith("optimistic-");
}

function isMatchingOptimisticOmniMessage(
  optimistic: OmniMessage,
  incoming: OmniMessage,
) {
  if (!isOptimisticOmniMessage(optimistic)) return false;
  if (optimistic.conversationId !== incoming.conversationId) return false;
  if (optimistic.direction !== incoming.direction) return false;
  if (optimistic.type !== incoming.type) return false;

  const optimisticText = String(optimistic.text || "").trim();
  const incomingText = String(incoming.text || "").trim();
  const optimisticAttachment = omniOriginalImageUrl(optimistic.attachmentUrl || "");
  const incomingAttachment = omniOriginalImageUrl(incoming.attachmentUrl || "");

  if (
    optimisticText !== incomingText ||
    optimisticAttachment !== incomingAttachment
  ) {
    return false;
  }

  const optimisticAt = new Date(optimistic.sentAt || 0).getTime();
  const incomingAt = new Date(incoming.sentAt || 0).getTime();
  if (!Number.isFinite(optimisticAt) || !Number.isFinite(incomingAt)) {
    return true;
  }

  // Chỉ ghép optimistic gần thời điểm response thật để không nuốt hai câu giống
  // nhau mà nhân viên chủ động gửi ở hai thời điểm khác nhau.
  return Math.abs(incomingAt - optimisticAt) <= 60_000;
}

function reconcileOmniMessage(
  messages: OmniMessage[] | undefined,
  incoming: OmniMessage,
) {
  const incomingProviderId = String(
    (incoming as any)?.providerMessageId || "",
  ).trim();

  const next = (messages || []).filter((item) => {
    if (item.id === incoming.id) return false;

    const itemProviderId = String(
      (item as any)?.providerMessageId || "",
    ).trim();
    if (
      incomingProviderId &&
      itemProviderId &&
      incomingProviderId === itemProviderId
    ) {
      return false;
    }

    return !isMatchingOptimisticOmniMessage(item, incoming);
  });

  return [...next, incoming].sort((a, b) => {
    const aa = new Date(a.sentAt || 0).getTime();
    const bb = new Date(b.sentAt || 0).getTime();
    return aa - bb;
  });
}

// One timeline for messages AND referral-only threads. Use createdAt only
// when there is no message; never use updatedAt for sort priority.
function messageActivityAt(row: OmniConversation): number {
  const value = new Date(row.lastMessageAt || row.createdAt || 0).getTime();
  return Number.isFinite(value) ? value : 0;
}

function sortConversationsByLastMessage(rows: OmniConversation[]): OmniConversation[] {
  return [...rows].sort((a, b) => {
    const byActivity = messageActivityAt(b) - messageActivityAt(a);
    if (byActivity) return byActivity;
    // Stable deterministic tie-breaker without promoting metadata-only changes.
    return String(a.id).localeCompare(String(b.id));
  });
}

function preserveNewestMessagePreview(
  previous: OmniConversation | undefined,
  incoming: OmniConversation,
): OmniConversation {
  if (!previous) return incoming;
  const prevAt = messageActivityAt(previous);
  const nextAt = messageActivityAt(incoming);
  if (prevAt > nextAt) {
    return {
      ...incoming,
      lastMessageAt: previous.lastMessageAt,
      lastMessageText: previous.lastMessageText,
      lastMessageDirection: (previous as any).lastMessageDirection,
    } as OmniConversation;
  }
  if (prevAt === nextAt && previous.lastMessageText && !incoming.lastMessageText) {
    return { ...incoming, lastMessageText: previous.lastMessageText };
  }
  return incoming;
}

function promoteUnreadConversation(rows: OmniConversation[], incoming: OmniConversation) {
  // Compatibility for other update paths; unreadCount no longer controls rank.
  const previous = rows.find((item) => item.id === incoming.id);
  const merged = preserveNewestMessagePreview(previous, incoming);
  return sortConversationsByLastMessage([
    merged,
    ...rows.filter((item) => item.id !== incoming.id),
  ]);
}

function normalizeApiList(data: any): any[] {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.users)) return data.users;
  if (Array.isArray(data?.staff)) return data.staff;
  return [];
}

function normalizeName(value?: string | null) {
  return String(value || "").trim();
}

function getUserDisplayName(user: any) {
  return (
    normalizeName(user?.name) ||
    normalizeName(user?.fullName) ||
    normalizeName(user?.username) ||
    normalizeName(user?.email) ||
    "Tài khoản"
  );
}

function getUserRoleLabel(user: any) {
  const raw = String(
    user?.role || user?.roleName || user?.activeRole || "",
  ).trim();
  if (!raw) return "Người dùng";
  const upper = raw.toUpperCase();
  if (upper === "OWNER") return "Chủ sở hữu";
  if (upper === "ADMIN") return "Quản trị viên";
  if (upper === "MANAGER") return "Quản lý";
  if (upper === "STAFF") return "Nhân viên";
  return raw;
}

function isAdminUser(user: any) {
  const roles = [
    user?.role,
    user?.roleName,
    user?.activeRole,
    ...(Array.isArray(user?.roles) ? user.roles : []),
  ]
    .map((value) => String(value || "").trim().toUpperCase())
    .filter(Boolean);

  return roles.includes("OWNER") || roles.includes("ADMIN");
}

function hasUserPermission(
  user: any,
  permission: string,
  fallbackPermissions: string[] = [],
) {
  if (isAdminUser(user)) return true;

  const keys = new Set(
    [
      ...(Array.isArray(user?.permissions) ? user.permissions : []),
      ...(Array.isArray(user?.permissionKeys) ? user.permissionKeys : []),
      ...(Array.isArray(user?.extraPermissionKeys)
        ? user.extraPermissionKeys
        : []),
    ]
      .map((value) => String(value || "").trim())
      .filter(Boolean),
  );

  return (
    keys.has("*") ||
    keys.has(permission) ||
    fallbackPermissions.some((key) => keys.has(key))
  );
}

function normalizeBranchCode(value?: string | null) {
  const raw = String(value || "")
    .trim()
    .toUpperCase();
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

function getActiveBranchName(user: any, activeBranchId?: string) {
  const branches = Array.isArray(user?.branchRoles)
    ? user.branchRoles
    : Array.isArray(user?.branches)
      ? user.branches
      : [];
  const activeBranch = branches.find((item: any) => {
    const id = item?.branchId || item?.branch?.id || item?.id;
    return id && activeBranchId && id === activeBranchId;
  });

  return (
    normalizeName(activeBranch?.branchName) ||
    normalizeName(activeBranch?.branch?.name) ||
    normalizeName(user?.branchName) ||
    normalizeName(user?.branch?.name) ||
    normalizeName(user?.branchCode) ||
    "Chi nhánh làm việc"
  );
}

function getUserBranchOptions(user: any): BranchOption[] {
  const sources = [
    ...(Array.isArray(user?.branchRoles) ? user.branchRoles : []),
    ...(Array.isArray(user?.branches) ? user.branches : []),
    ...(Array.isArray(user?.branchPermissions) ? user.branchPermissions : []),
  ];

  const map = new Map<string, BranchOption>();

  for (const item of sources) {
    const id = normalizeName(item?.branchId || item?.branch?.id || item?.id);
    if (!id) continue;

    const name =
      normalizeName(item?.branchName) ||
      normalizeName(item?.branch?.name) ||
      normalizeName(item?.name) ||
      normalizeName(item?.branchCode) ||
      normalizeName(item?.branch?.code) ||
      id;

    const code =
      normalizeName(item?.branchCode) ||
      normalizeName(item?.branch?.code) ||
      undefined;

    map.set(id, { id, name, code });
  }

  const directBranchId = normalizeName(user?.branchId || user?.branch?.id);
  if (directBranchId && !map.has(directBranchId)) {
    map.set(directBranchId, {
      id: directBranchId,
      name:
        normalizeName(user?.branchName) ||
        normalizeName(user?.branch?.name) ||
        normalizeName(user?.branchCode) ||
        directBranchId,
      code:
        normalizeName(user?.branchCode) ||
        normalizeName(user?.branch?.code) ||
        undefined,
    });
  }

  return Array.from(map.values()).sort((a, b) =>
    a.name.localeCompare(b.name, "vi"),
  );
}

function getInitials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "U"
  );
}

function normalizeStaffOption(item: any): AssigneeOption | null {
  const id = String(item?.id || item?.staffId || item?.userId || "").trim();
  const name =
    normalizeName(item?.name) ||
    normalizeName(item?.fullName) ||
    normalizeName(item?.username) ||
    normalizeName(item?.email);
  if (!id || !name) return null;
  return { id, name };
}

function normalizeMetaConnectionStatus(data: any): MetaConnectionStatus | null {
  const source = data?.data || data?.connection || data;
  if (!source || typeof source !== "object") return null;
  return {
    pageId: normalizeName(source.pageId || source.providerPageId || source.id),
    pageName: normalizeName(source.pageName || source.name),
    channel: source.channel || "FACEBOOK",
    webhookPath: normalizeName(source.webhookPath || source.webhookUrl),
    subscribedFields: Array.isArray(source.subscribedFields)
      ? source.subscribedFields.map((item: any) => String(item)).filter(Boolean)
      : undefined,
    tokenConfigured: Boolean(source.tokenConfigured),
    graphVerified: Boolean(source.graphVerified),
    subscriptionVerified: Boolean(source.subscriptionVerified),
    lastWebhookAt: source.lastWebhookAt || null,
    graphError: normalizeName(source.graphError),
    subscriptionError: normalizeName(source.subscriptionError),
  };
}

function getPageName(
  connection?: MetaConnectionStatus | null,
  conversation?: OmniConversation | null,
) {
  return (
    normalizeName(connection?.pageName) ||
    normalizeName((conversation as any)?.page?.pageName) ||
    DEFAULT_META_PAGE_NAME
  );
}

function getPageId(
  connection?: MetaConnectionStatus | null,
  conversation?: OmniConversation | null,
) {
  return (
    normalizeName(connection?.pageId) ||
    normalizeName((conversation as any)?.page?.providerPageId) ||
    DEFAULT_META_PAGE_ID
  );
}

function getConnectionFields(connection?: MetaConnectionStatus | null) {
  const fields = connection?.subscribedFields?.length
    ? connection.subscribedFields
    : DEFAULT_SUBSCRIBED_FIELDS;
  return fields.join(", ");
}


function isFacebookCommentConversation(conversation?: OmniConversation | null) {
  const providerThreadId = normalizeName(conversation?.providerThreadId);
  const lastMessageText = normalizeName(conversation?.lastMessageText);
  return (
    providerThreadId.startsWith("FACEBOOK_COMMENT:") ||
    lastMessageText.startsWith("[Bình luận]") ||
    Boolean(
      conversation?.tags?.some((tag) =>
        ["bình luận", "facebook_comment", "comment"].includes(
          normalizeName(tag.tag).toLowerCase(),
        ),
      ),
    )
  );
}


type QuickReplyImportMetaView = {
  imageUrls: string[];
  sourceUpdatedAt: string | null;
};

function normalizeQuickReplyImportDateValue(value: unknown) {
  if (value === null || value === undefined || value === "") return null;

  if (typeof value === "number" && Number.isFinite(value)) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) {
      return new Date(
        Date.UTC(parsed.y, parsed.m - 1, parsed.d, parsed.H, parsed.M, parsed.S),
      ).toISOString();
    }
  }

  const text = String(value).trim();
  const vietnameseDate = text.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  if (vietnameseDate) {
    const [, day, month, year] = vietnameseDate;
    return new Date(
      Date.UTC(Number(year), Number(month) - 1, Number(day)),
    ).toISOString();
  }

  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function parseQuickReplyImportMeta(
  category?: string | null,
): QuickReplyImportMetaView {
  const empty: QuickReplyImportMetaView = {
    imageUrls: [],
    sourceUpdatedAt: null,
  };
  if (!category) return empty;

  try {
    const parsed = JSON.parse(category);
    if (parsed?.type !== "QUICK_REPLY_IMPORT") return empty;
    return {
      imageUrls: Array.isArray(parsed.imageUrls)
        ? parsed.imageUrls
            .map((item: unknown) => String(item).trim())
            .filter(Boolean)
        : [],
      sourceUpdatedAt: normalizeQuickReplyImportDateValue(
        parsed.sourceUpdatedAt,
      ),
    };
  } catch {
    return empty;
  }
}

function formatQuickReplyImportDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("vi-VN");
}

function FacebookCommentSourceCard({ conversation }: { conversation: OmniConversation }) {
  const source = (conversation as any)?.commentSource;
  if (!source) return null;

  const hasDetails = Boolean(
    source.message || source.imageUrl || source.permalinkUrl || source.createdTime,
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-blue-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-blue-100 bg-blue-50 px-4 py-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-blue-600">
            Nguồn bình luận
          </p>
          <p className="mt-0.5 text-sm font-bold text-neutral-900">
            {source.pageName || "The 1970"} · Bài viết Facebook
          </p>
        </div>
        {source.permalinkUrl ? (
          <a
            href={source.permalinkUrl}
            target="_blank"
            rel="noreferrer"
            className="rounded-xl border border-blue-200 bg-white px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50"
          >
            Xem bài viết
          </a>
        ) : null}
      </div>

      <div className="flex gap-4 p-4">
        {source.imageUrl ? (
          <button
            type="button"
            onClick={() =>
              openOmniImagePreview(
                source.imageUrl,
                "Ảnh bài viết Facebook",
              )
            }
            className="h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100 text-left"
            title="Bấm để xem nhanh ảnh"
          >
            <img
              src={source.imageUrl}
              alt="Ảnh bài viết Facebook"
              className="h-full w-full object-cover"
            />
          </button>
        ) : null}

        <div className="min-w-0 flex-1">
          {source.message ? (
            <p className="line-clamp-4 whitespace-pre-wrap text-sm leading-6 text-neutral-700">
              {source.message}
            </p>
          ) : (
            <p className="text-sm text-neutral-500">
              {hasDetails
                ? "Bài viết không có nội dung chữ."
                : "Không tải được chi tiết bài viết; vẫn có thể trả lời bình luận bên dưới."}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-neutral-400">
            {source.createdTime ? (
              <span>Đăng {formatDateTime(source.createdTime)}</span>
            ) : null}
            {source.postId ? <span>ID bài: {String(source.postId).slice(-12)}</span> : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function MessagesPageClient({
  initialWorkspace = "inbox",
}: {
  initialWorkspace?: WorkspaceKey;
} = {}) {
  const { user, activeBranchId } = useAuth();
  const [clientReady, setClientReady] = useState(false);
  const currentUserName = getUserDisplayName(user);
  const currentUserRole = getUserRoleLabel(user);
  const currentBranchName = getActiveBranchName(user, activeBranchId);
  const quickOrderBranchOptions = useMemo(
    () => getUserBranchOptions(user),
    [user],
  );

  // AuthProvider may restore the user from browser storage before hydration.
  // Keep the server render and the first client render identical, then reveal
  // admin-only navigation after React has mounted.
  const canManageOmniSettings =
    clientReady &&
    hasUserPermission(user, PERMISSIONS.OMNI_INBOX_SETTINGS);

  const canViewConversationTags =
    clientReady &&
    hasUserPermission(user, "omni_inbox.tags.manage");

  const canViewQuickReplies =
    clientReady &&
    hasUserPermission(user, PERMISSIONS.OMNI_QUICK_REPLIES_VIEW, [
      PERMISSIONS.OMNI_INBOX_VIEW,
    ]);
  const canCreateQuickReplies =
    clientReady &&
    hasUserPermission(user, PERMISSIONS.OMNI_QUICK_REPLIES_CREATE, [
      PERMISSIONS.OMNI_INBOX_SETTINGS,
    ]);
  const canEditQuickReplies =
    clientReady &&
    hasUserPermission(user, PERMISSIONS.OMNI_QUICK_REPLIES_EDIT, [
      PERMISSIONS.OMNI_INBOX_SETTINGS,
    ]);
  const canDeleteQuickReplies =
    clientReady &&
    hasUserPermission(user, PERMISSIONS.OMNI_QUICK_REPLIES_DELETE, [
      PERMISSIONS.OMNI_INBOX_SETTINGS,
    ]);
  const canDeleteAllQuickReplies =
    clientReady &&
    hasUserPermission(user, PERMISSIONS.OMNI_QUICK_REPLIES_DELETE_ALL, [
      PERMISSIONS.OMNI_INBOX_SETTINGS,
    ]);
  const canImportQuickReplies =
    clientReady &&
    hasUserPermission(user, PERMISSIONS.OMNI_QUICK_REPLIES_IMPORT, [
      PERMISSIONS.OMNI_INBOX_SETTINGS,
    ]);
  const canViewAssignmentSettings =
    clientReady &&
    hasUserPermission(user, PERMISSIONS.OMNI_ASSIGNMENT_VIEW, [
      PERMISSIONS.OMNI_INBOX_SETTINGS,
    ]);
  const canManageAssignmentSettings =
    clientReady &&
    hasUserPermission(user, PERMISSIONS.OMNI_ASSIGNMENT_MANAGE, [
      PERMISSIONS.OMNI_INBOX_SETTINGS,
    ]);
  const canViewOmniReports =
    clientReady &&
    hasUserPermission(user, PERMISSIONS.OMNI_REPORTS_VIEW, [
      PERMISSIONS.OMNI_INBOX_SETTINGS,
    ]);

  useEffect(() => {
    setClientReady(true);
  }, []);

  useEffect(() => {
    const handlePreview = (event: Event) => {
      const detail = (event as CustomEvent<{ src?: string; alt?: string }>).detail;
      const src = String(detail?.src || "").trim();
      if (!src) return;
      setImagePreview({
        src,
        alt: String(detail?.alt || "Ảnh trong hội thoại"),
      });
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setImagePreview(null);
    };

    window.addEventListener(OMNI_IMAGE_PREVIEW_EVENT, handlePreview);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener(OMNI_IMAGE_PREVIEW_EVENT, handlePreview);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const handleLogout = useCallback(() => {
    if (typeof window === "undefined") return;

    const shouldRemoveKey = (key: string) => {
      const normalized = key.toLowerCase();
      return (
        normalized.includes("token") ||
        normalized.includes("auth") ||
        normalized.includes("user") ||
        normalized.includes("session") ||
        normalized.includes("admin") ||
        normalized.includes("the1970")
      );
    };

    try {
      Object.keys(window.localStorage || {}).forEach((key) => {
        if (shouldRemoveKey(key)) window.localStorage.removeItem(key);
      });
    } catch {
      // Ignore storage errors in private mode.
    }

    try {
      Object.keys(window.sessionStorage || {}).forEach((key) => {
        if (shouldRemoveKey(key)) window.sessionStorage.removeItem(key);
      });
    } catch {
      // Ignore storage errors in private mode.
    }

    try {
      document.cookie.split(";").forEach((cookie) => {
        const name = cookie.split("=")[0]?.trim();
        if (!name) return;
        document.cookie = `${name}=; Max-Age=0; path=/`;
      });
    } catch {
      // Ignore cookie cleanup errors.
    }

    window.location.href = "/login";
  }, []);

  const [conversations, setConversations] = useState<OmniConversation[]>([]);
  const [activeConversation, setActiveConversation] =
    useState<OmniConversation | null>(null);
  const [activeId, setActiveId] = useState("");
  // SSE giữ một kết nối khi chuyển A -> B -> C; callback đọc khách hiện tại qua ref.
  const activeIdForSseRef = useRef("");
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>("LATEST");
  const [channel, setChannel] = useState<OmniChannel | "ALL">("ALL");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [tagFilterOpen, setTagFilterOpen] = useState(false);
  const [tagFilterSearch, setTagFilterSearch] = useState("");
  const [tagManagerOpen, setTagManagerOpen] = useState(false);
  const [tagManagerSearch, setTagManagerSearch] = useState("");
  const [staffOptions, setStaffOptions] = useState<AssigneeOption[]>([]);
  const [metaConnection, setMetaConnection] =
    useState<MetaConnectionStatus | null>(null);
  const [loadingConnection, setLoadingConnection] = useState(false);
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingMoreConversations, setLoadingMoreConversations] = useState(false);
  const [conversationPage, setConversationPage] = useState(1);
  const [hasMoreConversations, setHasMoreConversations] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [sending, setSending] = useState(false);
  const [pendingSendCount, setPendingSendCount] = useState(0);
  const sendQueueRef = useRef<SendQueueJob[]>([]);
  const sendQueueProcessingRef = useRef(false);
  const draftComposingRef = useRef(false);
  const [draft, setDraftPreview] = useState("");
  const draftValueRef = useRef("");
  const composerResizeFrame = useRef<number | null>(null);
  const resizeComposer = useCallback(() => {
    if (composerResizeFrame.current !== null) return;
    composerResizeFrame.current = requestAnimationFrame(() => {
      composerResizeFrame.current = null;
      const el = composerInputRef.current;
      if (!el) return;
      const max = Math.max(44, (inboxViewportRef.current?.clientHeight || window.innerHeight) * 0.4);
      el.style.height = "auto";
      const height = Math.min(max, Math.max(44, el.scrollHeight));
      el.style.height = `${height}px`;
      el.style.overflowY = el.scrollHeight > el.clientHeight ? "auto" : "hidden";
    });
  }, []);
  const setDraft = useCallback((value: string | ((current: string) => string)) => {
    const next = typeof value === "function" ? value(draftValueRef.current) : value;
    draftValueRef.current = next;
    const el = composerInputRef.current;
    if (el && el.value !== next) el.value = next;
    setDraftPreview(next);
    resizeComposer();
  }, [resizeComposer]);
  const [draftImageUrls, setDraftImageUrls] = useState<string[]>([]);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const [appliedQuickReply, setAppliedQuickReply] = useState<{
    title: string; previousText: string; previousImages: string[];
    text: string; images: string[];
  } | null>(null);
  const quickReplyIsPristine = !!appliedQuickReply && draft === appliedQuickReply.text &&
    draftImageUrls.length === appliedQuickReply.images.length &&
    draftImageUrls.every((url, index) => url === appliedQuickReply.images[index]);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const conversationListRef = useRef<HTMLDivElement | null>(null);
  // Chặn response cũ ghi đè hội thoại vừa được người dùng chọn.
  const detailRequestSeqRef = useRef(0);
  const orderHistoryRequestSeqRef = useRef(0);
  const [uploadingChatAttachment, setUploadingChatAttachment] = useState(false);
  const [quickReplyPickerOpen, setQuickReplyPickerOpen] = useState(false);
  const [quickReplyPickerLimit, setQuickReplyPickerLimit] = useState(30);
  const [quickReplyPickerQuery, setQuickReplyPickerQuery] = useState("");
  useEffect(() => { setQuickReplyPickerOpen(false); setQuickReplyPickerQuery(""); }, [activeId]);
  const [quickReplySuggestionIndex, setQuickReplySuggestionIndex] = useState(0);
  const [noteDraft, setNoteDraft] = useState("");
  const [noteTemplates, setNoteTemplates] = useState<OmniNoteTemplate[]>([]);
  const [tagTemplates, setTagTemplates] = useState<OmniTagTemplate[]>([]);
  const [newTagTemplateName, setNewTagTemplateName] = useState("");
  const [newNoteTemplateName, setNewNoteTemplateName] = useState("");
  const [quickReplyTemplates, setQuickReplyTemplates] = useState<OmniQuickReplyTemplate[]>([]);
  const [newQuickReplyShortcut, setNewQuickReplyShortcut] = useState("");
  const [newQuickReply, setNewQuickReply] = useState("");
  const [newQuickReplyImageUrls, setNewQuickReplyImageUrls] = useState("");
  const [uploadingQuickReplyImages, setUploadingQuickReplyImages] = useState(false);
  const [uploadingQuickReplyTemplateId, setUploadingQuickReplyTemplateId] = useState("");
  const [editingQuickReply, setEditingQuickReply] = useState<OmniQuickReplyTemplate | null>(null);
  const [editingQuickReplyShortcut, setEditingQuickReplyShortcut] = useState("");
  const [editingQuickReplyContent, setEditingQuickReplyContent] = useState("");
  const [savingQuickReplyEdit, setSavingQuickReplyEdit] = useState(false);
  const [editingQuickReplyImageUrls, setEditingQuickReplyImageUrls] = useState<string[]>([]);
  const [uploadingQuickReplyEditImages, setUploadingQuickReplyEditImages] = useState(false);
  const [importingQuickReplies, setImportingQuickReplies] = useState(false);
  const [quickReplyImportResult, setQuickReplyImportResult] = useState("");
  const [quickReplySearch, setQuickReplySearch] = useState("");
  const [deletingAllQuickReplies, setDeletingAllQuickReplies] = useState(false);
  const [assignmentSettings, setAssignmentSettings] = useState<OmniAssignmentSettings | null>(null);
  const [savedAssignmentSettings, setSavedAssignmentSettings] = useState<OmniAssignmentSettings | null>(null);
  const [assignmentHistory, setAssignmentHistory] = useState<any[]>([]);
  const [assignmentReport, setAssignmentReport] = useState<OmniAssignmentReport | null>(null);
  const [assignmentReportLoading, setAssignmentReportLoading] = useState(false);
  const [assignmentReportDays, setAssignmentReportDays] = useState<1 | 7 | 30>(7);
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [assignmentSaveState, setAssignmentSaveState] = useState<"idle" | "saved" | "error">("idle");
  const [assignmentSavedAt, setAssignmentSavedAt] = useState<string | null>(null);

  const [orderProducts, setOrderProducts] = useState<OrderProduct[]>([]);
  const [quickOrderOpen, setQuickOrderOpen] = useState(false);
  const [quickOrderSaving, setQuickOrderSaving] = useState(false);
  const [rightPanelTab, setRightPanelTab] = useState<
    "info" | "orders" | "notes"
  >("info");
  const [quickOrderSuccess, setQuickOrderSuccess] = useState("");
  const [customerOrderHistory, setCustomerOrderHistory] = useState<
    OmniQuickOrder[]
  >([]);
  const [loadingCustomerOrders, setLoadingCustomerOrders] = useState(false);
  const [tagDraft, setTagDraft] = useState("");
  const [error, setError] = useState("");
  const [sseStatus, setSseStatus] = useState<
    "connecting" | "online" | "offline"
  >("connecting");
  const [workspace, setWorkspace] = useState<WorkspaceKey>(initialWorkspace);
  const listRequestId = useRef(0);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const [omniNavCollapsed, setOmniNavCollapsed] = useState(true);
  const replyTraversalRef = useRef<{ conversationId: string; index: number } | null>(null);
  // Giữ hội thoại hiện tại ổn định trong lúc text/ảnh đang gửi nền.
  // Không để status SSE hoặc lỗi ảnh tự nhảy sang khách khác.
  const [pendingReplyConversationIds, setPendingReplyConversationIds] = useState<string[]>([]);
  const [imagePreview, setImagePreview] = useState<{
    src: string;
    alt: string;
  } | null>(null);

  useEffect(() => {
    if (!clientReady) return;
    if (
      ((workspace === "settings" || workspace === "noteSettings") &&
        !canManageOmniSettings) ||
      (workspace === "assignmentSettings" &&
        !canViewAssignmentSettings &&
        !canManageAssignmentSettings) ||
      (workspace === "reports" && !canViewOmniReports) ||
      (workspace === "quickReplies" && !canViewQuickReplies)
    ) {
      setWorkspace("inbox");
    }
  }, [
    clientReady,
    canManageOmniSettings,
    canViewAssignmentSettings,
    canManageAssignmentSettings,
    canViewOmniReports,
    canViewQuickReplies,
    workspace,
  ]);

  useEffect(() => {
    let cancelled = false;

    async function loadStaff() {
      setLoadingStaff(true);
      try {
        const data = await apiJson("/staff", {
          redirectOnUnauthorized: false,
          timeoutMs: 10000,
        } as any);
        if (cancelled) return;
        const options = normalizeApiList(data)
          .map(normalizeStaffOption)
          .filter(Boolean) as AssigneeOption[];
        setStaffOptions(options);
      } catch {
        if (!cancelled) setStaffOptions([]);
      } finally {
        if (!cancelled) setLoadingStaff(false);
      }
    }

    void loadStaff();

    return () => {
      cancelled = true;
    };
  }, []);

  const loadMetaConnection = useCallback(async () => {
    setLoadingConnection(true);
    try {
      const data = await apiJson("/omni-inbox/meta/connection", {
        redirectOnUnauthorized: false,
        timeoutMs: 10000,
      } as any);
      setMetaConnection(normalizeMetaConnectionStatus(data));
    } catch {
      setMetaConnection(null);
    } finally {
      setLoadingConnection(false);
    }
  }, []);

  useEffect(() => {
    void loadMetaConnection();
  }, [loadMetaConnection]);

  useEffect(() => {
    let cancelled = false;
    const ping = () => {
      if (cancelled || document.visibilityState === "hidden") return;
      void sendOmniHeartbeat({ activeBranchId: activeBranchId || undefined }).catch(() => undefined);
    };
    ping();
    const timer = window.setInterval(ping, 30000);
    const onVisibility = () => ping();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [activeBranchId]);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      listOmniNoteTemplates(),
      getProductsForOrder(),
      listOmniQuickReplies(),
      listOmniTagTemplates(),
    ])
      .then(([templates, products, replies, tagTemplateRows]) => {
        if (cancelled) return;
        setNoteTemplates(Array.isArray(templates) ? templates : []);
        setOrderProducts(Array.isArray(products) ? products : []);
        setQuickReplyTemplates(Array.isArray(replies) ? replies : []);
        setTagTemplates(
          Array.isArray(tagTemplateRows) ? tagTemplateRows : [],
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Không tải được dữ liệu Omni Inbox.");
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (
      !clientReady ||
      (!canViewAssignmentSettings &&
        !canManageAssignmentSettings &&
        !canViewOmniReports)
    )
      return;

    let cancelled = false;
    setError("");

    const initialFrom = new Date();
    initialFrom.setDate(initialFrom.getDate() - 6);
    initialFrom.setHours(0, 0, 0, 0);

    Promise.all([
      getOmniAssignmentSettings(),
      listOmniAssignmentHistory(100),
      getOmniAssignmentReport({
        from: initialFrom.toISOString(),
        to: new Date().toISOString(),
      }),
    ])
      .then(([assignment, history, report]) => {
        if (cancelled) return;
        setAssignmentSettings(assignment || null);
        setSavedAssignmentSettings(assignment || null);
        setAssignmentSaveState("idle");
        setAssignmentHistory(Array.isArray(history) ? history : []);
        setAssignmentReport(report || null);
      })
      .catch((err) => {
        if (cancelled) return;
        setAssignmentSettings(null);
        setAssignmentHistory([]);
        setAssignmentReport(null);
        setError(
          err instanceof Error
            ? err.message
            : "Không tải được cài đặt chia tin nhắn.",
        );
      });

    return () => {
      cancelled = true;
    };
  }, [
    clientReady,
    canViewAssignmentSettings,
    canManageAssignmentSettings,
    canViewOmniReports,
  ]);

  const loadAssignmentReport = useCallback(async (days: 1 | 7 | 30) => {
    setAssignmentReportLoading(true);
    try {
      const from = new Date();
      from.setDate(from.getDate() - (days - 1));
      from.setHours(0, 0, 0, 0);
      const report = await getOmniAssignmentReport({
        from: from.toISOString(),
        to: new Date().toISOString(),
      });
      setAssignmentReport(report || null);
      setAssignmentReportDays(days);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không tải được báo cáo phân công.",
      );
    } finally {
      setAssignmentReportLoading(false);
    }
  }, []);

  const assigneeOptions = useMemo(() => {
    const map = new Map<string, AssigneeOption>();
    map.set(UNASSIGNED_ASSIGNEE.id, UNASSIGNED_ASSIGNEE);

    staffOptions.forEach((item) => map.set(item.id, item));

    if (user?.id) {
      map.set(String(user.id), { id: String(user.id), name: currentUserName });
    }

    conversations.forEach((conversation) => {
      if (conversation.assigneeId && conversation.assigneeName) {
        map.set(conversation.assigneeId, {
          id: conversation.assigneeId,
          name: conversation.assigneeName,
        });
      }
    });

    return Array.from(map.values());
  }, [conversations, currentUserName, staffOptions, user?.id]);

  async function handleSyncMetaConnection() {
    setLoadingConnection(true);
    setError("");
    try {
      const data = await apiJson("/omni-inbox/meta/subscribe-page", {
        method: "POST",
        redirectOnUnauthorized: false,
        timeoutMs: 20000,
      } as any);
      setMetaConnection(normalizeMetaConnectionStatus(data));
      await loadList();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không đồng bộ được kết nối Facebook Page.",
      );
    } finally {
      setLoadingConnection(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);

  const unreadKey = JSON.stringify([workspace, channel, assigneeFilter, tagFilter, debouncedSearch]);
  const [loadedUnreadKey, setLoadedUnreadKey] = useState("");
  const unreadReady = inboxFilter !== "UNREAD" || loadedUnreadKey === unreadKey;
  const rowsRef = useRef(conversations);
  rowsRef.current = conversations;
  const pageRef = useRef(conversationPage);
  pageRef.current = conversationPage;
  const listBusy = useRef(false);
  const loadList = useCallback(async (options?: { silent?: boolean; more?: boolean }) => {
    if (listBusy.current && options?.silent) return;
    listBusy.current = true;
    const requestId = ++listRequestId.current;
    if (options?.more) setLoadingMoreConversations(true);
    else if (!options?.silent) {
      setLoadingList(true);
      setError("");
    }

    try {
      const listArgs = {
        q: debouncedSearch,
        status: "ALL" as const,
        channel,
        assigneeId: assigneeFilter,
        tag: tagFilter,
        unread: inboxFilter === "UNREAD" ? true : undefined,
        page: 1,
        limit: workspace === "comments" ? 100 : 40,
      };
      const before = rowsRef.current;
      const oldest = options?.silent && before.length
        ? messageActivityAt(before[before.length - 1]) || Infinity : Infinity;
      const data = inboxFilter === "UNREAD"
        ? await unreadPage(listArgs, workspace, 1)
        : inboxFilter === "READ_UNANSWERED"
          ? await listReadUnansweredConversations(listArgs)
          : await listOmniConversations(listArgs);

      if (requestId !== listRequestId.current || !data) return;
      const items: OmniConversation[] = [...(data.items || [])];
      let page = Number(data.page || 1);
      let hasNext = Boolean(data.hasNext);
      // Revalidate the previously loaded range, including rows pushed down by arrivals.
      if (options?.silent) {
        const maxPage = pageRef.current + 3;
        while (hasNext && items.length && page < maxPage &&
          (page < pageRef.current || messageActivityAt(items[items.length - 1]) > oldest)) {
          const args = { ...listArgs, page: page + 1 };
          const next = inboxFilter === "UNREAD"
            ? await unreadPage(args, workspace, page + 1)
            : inboxFilter === "READ_UNANSWERED"
            ? await listReadUnansweredConversations(args)
            : await listOmniConversations(args);
          if (requestId !== listRequestId.current || !next?.items?.length) return;
          items.push(...next.items);
          page++;
          hasNext = Boolean(next.hasNext);
        }
      }
      const fresh = new Map(items.map(row => [row.id, row]));
      const snapshot = new Map(before.map(row => [row.id, row]));
      setConversations((previous) => {
        const byId = new Map(previous.map((row) => [row.id, row]));
        const mergedRows = Array.from(fresh.values()).map((row) => {
          const live = byId.get(row.id);
          if (options?.silent && live && live !== snapshot.get(row.id) &&
              messageActivityAt(live) >= messageActivityAt(row)) return live;
          const previousRow = byId.get(row.id);
          const merged = mergeNewestCustomerProfile(previousRow, row);
          const result = preserveNewestMessagePreview(previousRow, merged);
          if (previousRow && (row as any).lastMessageDirection === undefined) {
            (result as any).lastMessageDirection = (previousRow as any).lastMessageDirection;
          }
          return result;
        });
        if (options?.silent) {
          const end = items.length ? messageActivityAt(items[items.length - 1]) : Infinity;
          for (const row of previous) {
            if (fresh.has(row.id)) continue;
            if (row !== snapshot.get(row.id) || (hasNext && messageActivityAt(row) <= end))
              mergedRows.push(row);
          }
        }
        return sortConversationsByLastMessage(mergedRows);
      });
      setLoadedUnreadKey(inboxFilter === "UNREAD" ? unreadKey : "");
      setConversationPage(page);
      setHasMoreConversations(hasNext);
      if (options?.silent || options?.more) return;

      setActiveId((currentId) => {
        // Không tự đổi khách chỉ vì current conversation nằm ngoài page 1 / filter hiện tại.
        // Chỉ chọn dòng đầu khi chưa có hội thoại nào đang mở.
        if (currentId || inboxFilter === "UNREAD") return currentId;
        return items[0]?.id || "";
      });

      if (!items.length) {
        setActiveConversation(null);
      }
    } catch (err) {
      if (requestId === listRequestId.current && !options?.silent) {
        setError(
          err instanceof Error
            ? err.message
            : "Không tải được danh sách hội thoại.",
        );
      }
    } finally {
      if (requestId === listRequestId.current) {
        listBusy.current = false;
        setLoadingList(false);
        setLoadingMoreConversations(false);
      }
    }
  }, [assigneeFilter, channel, debouncedSearch, inboxFilter, tagFilter, workspace, unreadKey]);

  useEffect(() => {
    setLoadedUnreadKey("");
    setHasMoreConversations(false);
    setConversations([]);
    if (conversationListRef.current) conversationListRef.current.scrollTop = 0;
    void loadList();
    return () => { listRequestId.current++; };
  }, [loadList]);

  const loadMoreConversations = useCallback(async () => {
    if (
      loadingList ||
      loadingMoreConversations ||
      !hasMoreConversations
    ) {
      return;
    }

    if (listBusy.current) return;
    listBusy.current = true;
    const requestId = ++listRequestId.current;
    setLoadingMoreConversations(true);
    setError("");

    try {
      const nextPage = conversationPage + 1;
      const listArgs = {
        q: debouncedSearch,
        status: "ALL" as const,
        channel,
        assigneeId: assigneeFilter,
        tag: tagFilter,
        page: nextPage,
        limit: workspace === "comments" ? 100 : 40,
      };
      const data = inboxFilter === "UNREAD"
        ? await unreadPage(listArgs, workspace, nextPage)
        : inboxFilter === "READ_UNANSWERED"
        ? await listReadUnansweredConversations(listArgs)
        : await listOmniConversations(listArgs);

      if (requestId !== listRequestId.current) return;
      const items = data?.items || [];

      setConversations((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        return sortConversationsByLastMessage([
          ...prev,
          ...items.filter((item) => !seen.has(item.id)),
        ]);
      });

      setConversationPage(data?.page || nextPage);
      setHasMoreConversations(Boolean(data?.hasNext));
    } catch (err) {
      if (requestId !== listRequestId.current) return;
      setError(
        err instanceof Error
          ? err.message
          : "Không tải thêm được hội thoại.",
      );
    } finally {
      if (requestId === listRequestId.current) {
        listBusy.current = false;
        setLoadingMoreConversations(false);
      }
    }
  }, [
    assigneeFilter,
    channel,
    loadList,
    conversationPage,
    debouncedSearch,
    hasMoreConversations,
    loadingList,
    loadingMoreConversations,
    inboxFilter,
    tagFilter,
    workspace,
  ]);

  const handleConversationListScroll = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      const element = event.currentTarget;
      const remaining =
        element.scrollHeight - element.scrollTop - element.clientHeight;

      if (remaining <= 240) {
        void loadMoreConversations();
      }
    },
    [loadMoreConversations],
  );

  const loadDetail = useCallback(async (id: string) => {
    const requestSeq = ++detailRequestSeqRef.current;

    if (!id) {
      setActiveConversation(null);
      setLoadingDetail(false);
      return;
    }

    setLoadingDetail(true);
    setError("");

    try {
      const data = await getOmniConversation(id);
      // Người dùng có thể bấm khách khác trước khi request cũ xong.
      // Chỉ request mới nhất được phép thay nội dung ô chat.
      if (requestSeq !== detailRequestSeqRef.current) return;
      setActiveConversation((previous) =>
        previous?.id === id ? mergeNewestCustomerProfile(previous, data) : data,
      );
      void markOmniConversationRead(id).catch(() => undefined);
      setConversations((prev) =>
        sortConversationsByLastMessage(prev.map((item) => {
          if (item.id !== id) return item;
          const latest = (data.messages || []).at(-1);
          const latestPreview = String(latest?.text || "").trim() ||
            (latest?.type === "IMAGE" ? "[Ảnh]" :
             latest?.type === "STICKER" ? "[Nhãn dán]" :
             latest?.type === "FILE" ? "[Tệp đính kèm]" : "");
          return preserveNewestMessagePreview(item, {
            ...item,
            unreadCount: 0,
            lastMessageText: latestPreview || data.lastMessageText || item.lastMessageText,
            lastMessageAt: latest?.sentAt || data.lastMessageAt || item.lastMessageAt,
          });
        })),
      );
    } catch (err) {
      if (requestSeq !== detailRequestSeqRef.current) return;
      setError(
        err instanceof Error ? err.message : "Không tải được hội thoại.",
      );
    } finally {
      if (requestSeq === detailRequestSeqRef.current) {
        setLoadingDetail(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!activeId) return;
    void loadDetail(activeId);
  }, [activeId, loadDetail]);

  // Recovery when the browser suspends an inactive tab OR local development
  // connects to a different NestJS instance than the public Meta webhook.
  // SSE remains the fast path; this is a bounded safety net, not per-second polling.
  useEffect(() => {
    let disposed = false;
    let checking = false;
    let lastCheck = 0;
    let pendingFocus = false;

    const reconcile = async (refreshOpenedChat = false) => {
      const now = Date.now();
      if (disposed) return;
      if (checking) {
        if (refreshOpenedChat) pendingFocus = true;
        return;
      }
      if (!refreshOpenedChat && now - lastCheck < 1500) return;
      checking = true;
      lastCheck = now;
      try {
        await loadList({ silent: true });
        if (refreshOpenedChat && !disposed && activeIdForSseRef.current) {
          // Also recover content of the active conversation if events were missed.
          const id = activeIdForSseRef.current;
          const seq = detailRequestSeqRef.current;
          const detail = await getOmniConversation(id).catch(() => null);
          if (!detail || disposed || seq !== detailRequestSeqRef.current ||
              activeIdForSseRef.current !== id) return;
          setActiveConversation(prev => {
            if (!prev || prev.id !== id) return prev;
            const known = new Set((prev.messages || []).map(m => m.id));
            const missing = (detail.messages || []).filter((m: OmniMessage) => !known.has(m.id));
            if (!missing.length) return prev;
            return { ...prev, messages: missing.reduce(
              (acc: OmniMessage[], m: OmniMessage) => reconcileOmniMessage(acc, m),
              prev.messages || [],
            ) };
          });
        }
      } finally {
        checking = false;
        if (pendingFocus && !disposed) {
          pendingFocus = false;
          if (!refreshOpenedChat) void reconcile(true);
        }
      }
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") void reconcile(true);
    };
    const onFocus = () => {
      if (document.visibilityState === "visible") void reconcile(true);
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);

    // Local/prod may use separate API processes sharing one DB: their in-memory
    // SSE subjects do not propagate events between processes.
    const timer = window.setInterval(() => {
      void reconcile(false);
    }, 30000);

    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
    };
  }, [loadList, loadDetail]);


  const followChat = useRef(true);
  useEffect(() => { followChat.current = true; }, [activeId]);
  const scrollChatToBottom = useCallback((behavior: ScrollBehavior = "auto") => {
    const element = chatScrollRef.current;
    if (!element || !followChat.current) return;
    element.scrollTo({ top: element.scrollHeight, behavior });
  }, []);

  // Khi mở một hội thoại hoặc lịch sử tin nhắn vừa tải xong, luôn đưa người dùng
  // tới tin mới nhất. Chạy thêm vài nhịp để ảnh đính kèm tải xong không làm lệch vị trí.
  useEffect(() => {
    if (!activeId || loadingDetail) return;

    const frame = window.requestAnimationFrame(() => scrollChatToBottom("auto"));
    const timer1 = window.setTimeout(() => scrollChatToBottom("auto"), 120);
    const timer2 = window.setTimeout(() => scrollChatToBottom("auto"), 500);

    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
    };
  }, [
    activeId,
    loadingDetail,
    activeConversation?.messages?.length,
    scrollChatToBottom,
  ]);

  const composerConversationIdRef = useRef("");

  useEffect(() => {
    // Chỉ reset composer khi THỰC SỰ chuyển từ khách A sang khách B.
    // activeId đôi lúc có thể tạm thành rỗng trong lúc list/filter/SSE refresh;
    // nếu reset theo mọi thay đổi activeId thì thao tác xoá hết chữ có thể làm
    // ảnh đính kèm biến mất dù người dùng không hề bấm xoá ảnh.
    if (!activeId) return;

    const previousConversationId = composerConversationIdRef.current;
    const didSwitchConversation =
      Boolean(previousConversationId) && previousConversationId !== activeId;

    composerConversationIdRef.current = activeId;

    // Hủy quyền cập nhật của request lịch sử đơn của khách trước.
    orderHistoryRequestSeqRef.current += 1;
    setRightPanelTab("info");
    setQuickOrderSuccess("");
    setCustomerOrderHistory([]);

    if (didSwitchConversation) {
      setAppliedQuickReply(null);
      setDraft("");
      setDraftImageUrls([]);
    }
  }, [activeId]);

  const loadCustomerOrderHistory = useCallback(async () => {
    if (!activeConversation) return;
    const targetConversationId = activeConversation.id;
    const requestSeq = ++orderHistoryRequestSeqRef.current;

    const normalizeOrderForHistory = (order: any): OmniQuickOrder => ({
      id: String(order?.id || ""),
      orderCode: String(order?.orderCode || ""),
      status: String(order?.status || ""),
      source: order?.source || order?.salesChannel || null,
      customerName: order?.customerName || null,
      customerPhone: order?.customerPhone || order?.shippingPhone || null,
      shippingAddressLine1: order?.shippingAddressLine1 || null,
      shippingAddressLine2: order?.shippingAddressLine2 || null,
      shippingProvince: order?.shippingProvince || null,
      shippingDistrict: order?.shippingDistrict || null,
      shippingWard: order?.shippingWard || null,
      carrier:
        order?.shipment?.carrier ||
        (Array.isArray(order?.shipments) ? order.shipments[0]?.carrier : null) ||
        order?.carrier ||
        null,
      trackingCode:
        order?.shipment?.trackingCode ||
        order?.shipment?.tracking_code ||
        (Array.isArray(order?.shipments)
          ? order.shipments[0]?.trackingCode || order.shipments[0]?.tracking_code
          : null) ||
        order?.trackingCode ||
        order?.tracking_code ||
        order?.ghnTrackingCode ||
        null,
      shippingStatus:
        order?.shipment?.shippingStatus ||
        (Array.isArray(order?.shipments) ? order.shipments[0]?.shippingStatus : null) ||
        order?.shippingStatus ||
        null,
      finalAmount: Number(order?.finalAmount || 0),
      createdAt: order?.createdAt || null,
      items: Array.isArray(order?.items) ? order.items : [],
    } as OmniQuickOrder);

    // Lịch sử đơn trong Omni chỉ được lấy từ liên kết conversation -> order.
    // Không merge activeConversation.orders, state cũ hay /orders?q=phone vì các nguồn
    // đó có thể chứa đơn không thuộc hội thoại hiện tại (đặc biệt đơn do Admin tạo).
    const replaceLinkedOrders = (rows: OmniQuickOrder[]) => {
      if (requestSeq !== orderHistoryRequestSeqRef.current) return;
      setCustomerOrderHistory((prev) => {
        const previousById = new Map(prev.map((order) => [String(order.id), order]));
        const map = new Map<string, OmniQuickOrder>();

        rows.forEach((order) => {
          if (!order?.id) return;
          const existed = previousById.get(String(order.id)) as any;
          map.set(String(order.id), {
            ...(order as any),
            // Chỉ kế thừa tracking của CHÍNH order này nếu response mới thiếu shipment.
            trackingCode: (order as any)?.trackingCode || existed?.trackingCode || null,
            carrier: (order as any)?.carrier || existed?.carrier || null,
            shippingStatus: (order as any)?.shippingStatus || existed?.shippingStatus || null,
          } as OmniQuickOrder);
        });

        return Array.from(map.values()).sort((a, b) => {
          const aa = new Date(a.createdAt || 0).getTime();
          const bb = new Date(b.createdAt || 0).getTime();
          return bb - aa;
        });
      });
    };

    // Xóa ngay dữ liệu của hội thoại trước để không giữ đơn cũ trong lúc request mới chạy.
    setCustomerOrderHistory([]);
    setLoadingCustomerOrders(true);

    try {
      const linkedResponse: any = await apiJson(
        `/omni-inbox/conversations/${encodeURIComponent(targetConversationId)}/quick-orders`,
        { redirectOnUnauthorized: false, timeoutMs: 10000 } as any,
      );

      if (requestSeq !== orderHistoryRequestSeqRef.current) return;

      const linkedRows = Array.isArray(linkedResponse)
        ? linkedResponse
        : Array.isArray(linkedResponse?.items)
          ? linkedResponse.items
          : Array.isArray(linkedResponse?.data)
            ? linkedResponse.data
            : [];

      const enriched = linkedRows.map(normalizeOrderForHistory);
      const missing = enriched
        .map((order, index) => ({ order, index }))
        .filter(({ order }) => Boolean(order.id) && !String((order as any).trackingCode || "").trim());

      // Chỉ fallback timeline cho đúng các order đã được backend xác nhận thuộc conversation này.
      const CONCURRENCY = 6;
      for (let start = 0; start < missing.length; start += CONCURRENCY) {
        const batch = missing.slice(start, start + CONCURRENCY);
        const results = await Promise.allSettled(
          batch.map(({ order }) =>
            apiJson(`/shipments/order/${encodeURIComponent(String(order.id))}/timeline`, {
              redirectOnUnauthorized: false,
              timeoutMs: 8000,
            } as any),
          ),
        );

        results.forEach((result, i) => {
          if (result.status !== "fulfilled") return;
          const shipment = (result.value as any)?.shipment;
          const target = batch[i]?.index;
          if (!shipment || typeof target !== "number") return;
          enriched[target] = {
            ...(enriched[target] as any),
            carrier: shipment.carrier || (enriched[target] as any)?.carrier || null,
            trackingCode: shipment.trackingCode || (enriched[target] as any)?.trackingCode || null,
            shippingStatus: shipment.shippingStatus || (enriched[target] as any)?.shippingStatus || null,
          } as OmniQuickOrder;
        });
      }

      replaceLinkedOrders(enriched);
    } catch (error) {
      if (requestSeq === orderHistoryRequestSeqRef.current) {
        setCustomerOrderHistory([]);
      }
      throw error;
    } finally {
      if (requestSeq === orderHistoryRequestSeqRef.current) {
        setLoadingCustomerOrders(false);
      }
    }
  }, [activeConversation]);

  useEffect(() => {
    if (rightPanelTab !== "orders" || !activeConversation) return;
    void loadCustomerOrderHistory();
  }, [activeConversation, loadCustomerOrderHistory, rightPanelTab]);

  // update synchronously on each render, independent of SSE subscription lifecycle
  activeIdForSseRef.current = activeId;

  useEffect(() => {
    let source: EventSource | null = null;
    let hasConnectedOnce = false;

    try {
      source = openOmniInboxEventSource((event) => {
        setSseStatus("online");
        const payload = parseEventPayload(event);

        if (!payload) return;

        if (event.type === "conversation.history_synced") {
          const syncedId = String(payload?.conversationId || "");
          if (syncedId && syncedId === activeIdForSseRef.current) {
            // Silent refresh: keep current chat visible while missing history arrives.
            const currentSeq = detailRequestSeqRef.current;
            void getOmniConversation(syncedId).then((detail) => {
              if (currentSeq !== detailRequestSeqRef.current) return;
              setActiveConversation((prev) =>
                prev?.id === syncedId
                  ? { ...detail, messages: (detail.messages || []).reduce(
                      (acc: OmniMessage[], message: OmniMessage) =>
                        reconcileOmniMessage(acc, message),
                      prev.messages || [],
                    ) }
                  : prev,
              );
            }).catch(() => undefined);
          }
          return;
        }

        if (event.type === "message.created") {
          const message = payload as OmniMessage;

          if (message?.conversationId === activeIdForSseRef.current) {
            setActiveConversation((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                messages: reconcileOmniMessage(prev.messages, message),
              };
            });
          }

          // Tin IN/OUT từ backend vừa được lưu: đẩy đúng dòng lên đầu ngay,
          // không chờ conversation.updated. Backfill tin cũ không được đẩy sai.
          if (message?.conversationId && message.sentAt) {
            setConversations((prev) => {
              const existing = prev.find((item) => item.id === message.conversationId);
              if (!existing || messageActivityAt(existing) >= new Date(message.sentAt).getTime()) return prev;
              const preview = String(message.text || "").trim() ||
                (message.type === "IMAGE" ? "[Ảnh]" :
                 message.type === "FILE" ? "[Tệp đính kèm]" :
                 message.type === "STICKER" ? "[Nhãn dán]" : "[Tin nhắn]");
              return promoteUnreadConversation(prev, {
                ...existing,
                lastMessageAt: message.sentAt,
                lastMessageText: preview,
                lastMessageDirection: message.direction,
              } as OmniConversation);
            });
          }
          return;
        }

        if (
          event.type === "conversation.updated" ||
          event.type === "conversation.assigned" ||
          event.type === "conversation.tagged"
        ) {
          const conversation = payload as OmniConversation;
          setConversations((prev) => {
            const existedRow = prev.find((item) => item.id === conversation.id);
            const existed = Boolean(existedRow);

            // Khi đang tìm kiếm, giữ nguyên tập kết quả hiện tại.
            // Tin nhắn/hội thoại mới từ SSE không được chen vào danh sách search.
            // Nếu hội thoại đã nằm trong kết quả thì vẫn cập nhật unread/tên/avatar/nội dung mới.
            if (!existed && debouncedSearch.trim()) return prev;

            const merged = existedRow
              ? mergeNewestCustomerProfile(existedRow, { ...existedRow, ...conversation })
              : conversation;

            const safeMerged = preserveNewestMessagePreview(existedRow, merged);
            if (existedRow && (conversation as any).lastMessageDirection === undefined) {
              (safeMerged as any).lastMessageDirection = (existedRow as any).lastMessageDirection;
            }
            // A/B/C: bất kỳ tin IN hoặc OUT mới hơn đều tự lên đầu.
            // Metadata-only update vẫn giữ thứ tự theo lastMessageAt.
            // New referral-only threads are also legitimate conversations.
            return sortConversationsByLastMessage([
              safeMerged,
              ...prev.filter((item) => item.id !== safeMerged.id),
            ]);
          });

          if (conversation.id === activeIdForSseRef.current) {
            setActiveConversation((prev) =>
              prev
                ? { ...mergeNewestCustomerProfile(prev, { ...prev, ...conversation }), messages: prev.messages }
                : conversation,
            );
          }
        }
      });

      source.onopen = () => {
        setSseStatus("online");
        // Recover messages missed while disconnected; first connection already loads list.
        if (hasConnectedOnce) void loadList({ silent: true });
        hasConnectedOnce = true;
      };
      source.onerror = () => setSseStatus("offline");
    } catch {
      setSseStatus("offline");
    }

    return () => {
      source?.close();
    };
  }, [debouncedSearch, loadList]);

  const visibleConversations = useMemo(() => {
    // Bình luận Facebook dùng chung channel FACEBOOK ở backend, nên phải
    // tách bằng providerThreadId/tag thay vì chỉ lọc theo channel.
    if (!unreadReady) return [];
    let items = conversations;
    if (workspace === "comments") {
      items = conversations.filter(isFacebookCommentConversation);
    } else if (workspace === "inbox" || workspace === "facebook") {
      // Bình luận đã có màn riêng, không để lẫn vào Hộp thư đến hoặc
      // Facebook Messenger nữa.
      items = conversations.filter(
        (item) => !isFacebookCommentConversation(item),
      );
    }

    items = sortConversationsByLastMessage(items);

    // Read but unanswered = unreadCount is zero and the last persisted message
    // was sent by the customer. Referral-only threads do not qualify.
    // Pending outgoing sends must not be presented as needing a reply.
    if (inboxFilter === "READ_UNANSWERED") {
      return items.filter(
        (item) =>
          Number(item.unreadCount || 0) === 0 &&
          (item as any).lastMessageDirection === "IN" &&
          !pendingReplyConversationIds.includes(item.id),
      );
    }

    // Chưa đọc là bộ lọc theo unreadCount, không phụ thuộc status nghiệp vụ.
    if (inboxFilter === "UNREAD") {
      return items.filter((item) => Number(item.unreadCount || 0) > 0);
    }

    return items;
  }, [conversations, inboxFilter, pendingReplyConversationIds, workspace, unreadReady]);

  const listAnchor = useRef<{ id: string; y: number }[]>([]);
  const rememberPosition = useCallback((el: HTMLDivElement) => {
    listAnchor.current = [];
    if (el.scrollTop < 2) return;
    const box = el.getBoundingClientRect();
    for (const node of Array.from(el.querySelectorAll<HTMLElement>("[data-conversation-id]"))) {
      const rect = node.getBoundingClientRect();
      if (rect.bottom <= box.top) continue;
      if (rect.top >= box.bottom) break;
      listAnchor.current.push({ id: node.dataset.conversationId || "", y: rect.top - box.top });
    }
  }, []);
  React.useLayoutEffect(() => { listAnchor.current = []; }, [loadList]);
  React.useLayoutEffect(() => {
    const el = conversationListRef.current;
    if (!el || !listAnchor.current.length) return;
    const nodes = new Map(Array.from(el.querySelectorAll<HTMLElement>("[data-conversation-id]"),
      node => [node.dataset.conversationId, node] as const));
    const top = el.getBoundingClientRect().top;
    const shifts = listAnchor.current.flatMap(({ id, y }) => {
      const node = nodes.get(id);
      return node ? [node.getBoundingClientRect().top - top - y] : [];
    }).sort((a, b) => a - b);
    if (shifts.length) el.scrollTop += shifts[Math.floor(shifts.length / 2)];
    rememberPosition(el);
  }, [visibleConversations, rememberPosition]);

  useEffect(() => {
    const isConversationWorkspace =
      workspace === "inbox" ||
      workspace === "facebook" ||
      workspace === "instagram" ||
      workspace === "comments";
    if (!isConversationWorkspace) return;

    if (!visibleConversations.length) return;

    // Khi hội thoại vừa trả lời biến mất khỏi tab "Đợi phản hồi",
    // tiếp tục ở đúng vị trí đang check thay vì nhảy về dòng đầu tiên.
    if (!visibleConversations.some((item) => item.id === activeId)) {
      const traversal = replyTraversalRef.current;
      if (traversal?.conversationId === activeId) {
        const nextIndex = Math.min(
          Math.max(0, traversal.index),
          visibleConversations.length - 1,
        );
        const nextId = visibleConversations[nextIndex]?.id || visibleConversations[0].id;
        replyTraversalRef.current = null;
        setActiveId(nextId);
        window.requestAnimationFrame(() => {
          const el = conversationListRef.current?.querySelector(
            `[data-conversation-id="${nextId}"]`,
          ) as HTMLElement | null;
          el?.scrollIntoView({ block: "nearest" });
        });
      } else {
        // Không tự nhảy sang khách đầu danh sách khi current conversation biến khỏi
        // filter/page do SSE, ảnh gửi lỗi hoặc khách mới vừa nhắn. Nhân viên vẫn được
        // quyền bấm sang khách khác ngay cả khi job ảnh đang chạy nền.
        return;
      }
    }
  }, [activeId, visibleConversations, workspace]);

  const selectedSummary = useMemo(() => {
    const unread = visibleConversations.reduce(
      (sum, item) => sum + Number(item.unreadCount || 0),
      0,
    );
    const open = visibleConversations.filter((item) => item.status === "OPEN").length;
    const processing = visibleConversations.filter(
      (item) => item.status === "PROCESSING",
    ).length;
    const closed = visibleConversations.filter(
      (item) => item.status === "CLOSED",
    ).length;
    return { unread, open, processing, closed };
  }, [visibleConversations]);

  const GENDER_TAGS = ["__GENDER_MALE", "__GENDER_FEMALE", "__GENDER_NEUTRAL"] as const;

  function getCustomerPronoun(conversation?: OmniConversation | null) {
    const tags = conversation?.tags?.map((item) => String(item.tag || "")) || [];
    if (tags.includes("__GENDER_FEMALE")) return "Chị";
    if (tags.includes("__GENDER_NEUTRAL")) return "Bạn";
    if (tags.includes("__GENDER_MALE")) return "Anh";

    // Chỉ nhận diện khi khách tự xưng rất rõ trong tin nhắn đến.
    const incomingText = (conversation?.messages || [])
      .filter((message) => message.direction === "IN")
      .slice(-20)
      .map((message) => String(message.text || "").toLocaleLowerCase("vi-VN"))
      .join(" ");

    if (/\b(chị|em gái|mình là nữ|nữ mặc|chị mặc|chị cao|chị nặng)\b/i.test(incomingText)) {
      return "Chị";
    }
    if (/\b(anh|em trai|mình là nam|nam mặc|anh mặc|anh cao|anh nặng)\b/i.test(incomingText)) {
      return "Anh";
    }

    // Tệp khách của shop chủ yếu là nam nên mặc định là Anh.
    return "Anh";
  }

  function replaceQuickReplyVariables(content: string) {
    const pronoun = getCustomerPronoun(activeConversation);
    return String(content || "")
      .replace(/\{\{\s*Gender-Anh\|Chị\|Bạn\s*\}\}/gi, pronoun)
      .replace(/\{\{\s*Gender\s*\}\}/gi, pronoun);
  }

  function preloadQuickReplyImages(urls: string[]) {
    if (typeof window === "undefined") return;
    urls.filter(Boolean).forEach((url) => {
      const image = new window.Image();
      image.decoding = "async";
      image.src = url;
    });
  }

  function applyQuickReplyTemplate(template: OmniQuickReplyTemplate) {
    const meta = parseQuickReplyImportMeta(template.category);
    const text = replaceQuickReplyVariables(template.content || "");
    const previousText = appliedQuickReply?.previousText ?? ((draftValueRef.current.trim().startsWith("/") || draftValueRef.current.trim().toLowerCase() === String(template.title || "").trim().toLowerCase()) ? "" : draftValueRef.current);
    const previousImages = appliedQuickReply?.previousImages ?? draftImageUrls;
    setAppliedQuickReply({ title: template.title || "Mẫu trả lời", previousText, previousImages: [...previousImages], text, images: [...meta.imageUrls] });
    setDraft(text);
    setDraftImageUrls(meta.imageUrls);
    requestAnimationFrame(() => {
      composerInputRef.current?.focus();
      composerInputRef.current?.setSelectionRange(text.length, text.length);
    });
    // Nạp ảnh ngay lúc chọn mẫu để khi bấm Gửi không phải chờ trình duyệt tải từng ảnh.
    preloadQuickReplyImages(meta.imageUrls);
  }


  function cancelAppliedQuickReply() {
    if (!appliedQuickReply) return;
    setDraft(appliedQuickReply.previousText);
    setDraftImageUrls(appliedQuickReply.previousImages);
    setAppliedQuickReply(null);
    requestAnimationFrame(() => composerInputRef.current?.focus());
  }

  const quickReplySuggestionQuery = useMemo(() => {
    const currentLine = String(draft || "").split("\n").pop() || "";
    const trimmed = currentLine.trim();
    if (!trimmed.startsWith("/")) return "";
    return trimmed.slice(1).trim().toLocaleLowerCase("vi-VN");
  }, [draft]);

  useEffect(() => {
    setQuickReplySuggestionIndex(0);
  }, [quickReplySuggestionQuery]);

  const quickReplySuggestions = useMemo(() => {
    if (!quickReplyPickerOpen && !String(draft || "").trim().startsWith("/")) return [];

    const query = quickReplyPickerOpen ? quickReplyPickerQuery.trim().toLocaleLowerCase("vi-VN") : quickReplySuggestionQuery;
    const templates = quickReplyTemplates.length ? quickReplyTemplates : QUICK_REPLIES.map((content, index) => ({ id: `default-${index}`, title: "", content } as OmniQuickReplyTemplate));
    return templates
      .filter((template) => {
        const shortcut = String(template.title || "")
          .trim()
          .toLocaleLowerCase("vi-VN");
        const content = String(template.content || "")
          .trim()
          .toLocaleLowerCase("vi-VN");

        if (!query) return true;
        return shortcut.includes(query) || content.includes(query);
      })
      .sort((a, b) => { const rank = (t: OmniQuickReplyTemplate) => { const title = String(t.title || "").trim().toLocaleLowerCase("vi-VN"); return !query ? 0 : title === query ? 0 : title.startsWith(query) ? 1 : title.includes(query) ? 2 : 3; }; return rank(a) - rank(b); })
      .slice(0, quickReplyPickerOpen ? undefined : 8);
  }, [draft, quickReplySuggestionQuery, quickReplyTemplates, quickReplyPickerOpen, quickReplyPickerQuery]);

  const quickReplySuggestionsOpen =
    !isFacebookCommentConversation(activeConversation) &&
    (quickReplyPickerOpen || (quickReplySuggestions.length > 0 &&
    String(draft || "").trim().startsWith("/")));

  function chooseQuickReplySuggestion(template: OmniQuickReplyTemplate) {
    applyQuickReplyTemplate(template);
    setQuickReplyPickerOpen(false);
    setQuickReplyPickerQuery("");
    setQuickReplySuggestionIndex(0);
  }

  async function handleSetCustomerPronoun(pronoun: "Anh" | "Chị" | "Bạn") {
    if (!activeConversation?.id) return;

    const tagByPronoun = {
      Anh: "__GENDER_MALE",
      Chị: "__GENDER_FEMALE",
      Bạn: "__GENDER_NEUTRAL",
    } as const;

    const visibleTags = (activeConversation.tags || [])
      .map((item) => String(item.tag || ""))
      .filter((tag) => !GENDER_TAGS.includes(tag as any));

    try {
      const updated = await updateOmniConversationTags(activeConversation.id, {
        tags: [...visibleTags, tagByPronoun[pronoun]],
      });
      setActiveConversation((prev) =>
        prev ? { ...prev, ...updated, messages: prev.messages } : updated,
      );
      setConversations((prev) =>
        prev.map((item) =>
          item.id === updated.id ? { ...item, ...updated } : item,
        ),
      );

      // Nếu mẫu đang nằm trong ô soạn thì đổi xưng hô ngay, không cần chọn lại mẫu.
      setDraft((current) =>
        current
          .replace(/\bAnh\b/g, pronoun)
          .replace(/\bChị\b/g, pronoun)
          .replace(/\bBạn\b/g, pronoun),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không lưu được cách xưng hô.");
    }
  }

  const handleLocalChatAttachments = useCallback(async (
    files?: FileList | File[] | null,
    requestedType?: "image" | "file",
  ) => {
    const selected = Array.from(files || []);
    if (!selected.length || !activeConversation?.id) return;
    if (isFacebookCommentConversation(activeConversation)) {
      setError("Bình luận công khai chỉ hỗ trợ nội dung chữ.");
      return;
    }

    const allowed = selected.slice(0, 6);
    const conversationId = activeConversation.id;
    setUploadingChatAttachment(true);
    setError("");

    try {
      // Upload song song; ảnh được giảm kích thước trước để giảm thời gian upload.
      const uploaded = await Promise.all(
        allowed.map(async (file) => {
          const uploadFile = file.type.startsWith("image/")
            ? await resizeQuickReplyImageBeforeUpload(file)
            : file;
          const result = await uploadOmniAttachment(uploadFile);
          return {
            url: String(result?.url || "").trim(),
            fileName: result?.fileName || file.name,
            attachmentType:
              requestedType === "image" || file.type.startsWith("image/")
                ? ("image" as const)
                : ("file" as const),
          };
        }),
      );

      const valid = uploaded.filter((item) => item.url);
      if (!valid.length) throw new Error("Upload xong nhưng không có URL tệp.");

      const nowIso = new Date().toISOString();
      const optimisticIds = valid.map(
        (_, index) => `optimistic-upload-${Date.now()}-${index}`,
      );
      const optimistic = valid.map((item, index) => ({
        id: optimisticIds[index],
        conversationId,
        direction: "OUT",
        type: item.attachmentType === "file" ? "FILE" : "IMAGE",
        text: item.attachmentType === "file" ? item.fileName : "",
        attachmentUrl: item.url,
        senderName: currentUserName,
        sentAt: nowIso,
        sendStatus: "QUEUED",
      })) as any[];

      setActiveConversation((prev) =>
        prev?.id === conversationId
          ? { ...prev, messages: [...(prev.messages || []), ...optimistic] }
          : prev,
      );

      // Gửi tối đa 3 attachment song song, rồi thay optimistic bằng response thật.
      const CONCURRENCY = 3;
      let cursor = 0;
      for (let offset = 0; offset < valid.length; offset += CONCURRENCY) {
        const batch = valid.slice(offset, offset + CONCURRENCY);
        const results = await Promise.allSettled(
          batch.map((item) =>
            sendOmniMessage(conversationId, {
              text: "",
              attachmentUrl: item.url,
              attachmentType: item.attachmentType,
              fileName: item.fileName,
            }),
          ),
        );

        results.forEach((result) => {
          const optimisticId = optimisticIds[cursor++];
          if (result.status === "fulfilled") {
            setActiveConversation((prev) => {
              if (!prev || prev.id !== conversationId) return prev;
              const withoutOptimistic = (prev.messages || []).filter(
                (message: any) => message.id !== optimisticId,
              );
              return {
                ...prev,
                messages: reconcileOmniMessage(withoutOptimistic, result.value),
                lastMessageText:
                  result.value.type === "FILE"
                    ? `[Tệp] ${result.value.text || ""}`.trim()
                    : "[Ảnh]",
                lastMessageAt: result.value.sentAt || prev.lastMessageAt,
              };
            });
          } else {
            setActiveConversation((prev) =>
              prev?.id === conversationId
                ? {
                    ...prev,
                    messages: (prev.messages || []).filter(
                      (message: any) => message.id !== optimisticId,
                    ),
                  }
                : prev,
            );
          }
        });

        const failed = results.filter((item) => item.status === "rejected").length;
        if (failed) setError(`Có ${failed} tệp gửi không thành công.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không gửi được tệp đính kèm.");
    } finally {
      setUploadingChatAttachment(false);
      if (imageInputRef.current) imageInputRef.current.value = "";
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }, [activeConversation, currentUserName]);

  const processSendQueue = useCallback(async () => {
    if (sendQueueProcessingRef.current) return;
    sendQueueProcessingRef.current = true;
    setSending(true);

    try {
      while (sendQueueRef.current.length) {
        const job = sendQueueRef.current.shift()!;
        setPendingSendCount(sendQueueRef.current.length + 1);

        let jobFailed = false;
        try {
          // Ưu tiên gửi text trước để nhân viên có thể tư vấn liên tục,
          // ảnh còn lại được đưa về cuối hàng đợi và gửi nền từng đợt.
          if (job.text) {
            const sentText = await sendOmniMessage(job.conversationId, {
              text: job.text,
            });
            setActiveConversation((prev) => {
              if (!prev || prev.id !== job.conversationId) return prev;
              const messages = reconcileOmniMessage(
                prev.messages,
                sentText,
              );
              return {
                ...prev,
                messages,
                lastMessageText: job.isCommentReply
                  ? `[Trả lời bình luận] ${job.text}`
                  : job.text,
                lastMessageAt: sentText.sentAt || prev.lastMessageAt,
              };
            });
          }

          if (job.imageUrls.length) {
            const IMAGE_CONCURRENCY = 3;
            const batch = job.imageUrls.slice(0, IMAGE_CONCURRENCY);
            const remaining = job.imageUrls.slice(IMAGE_CONCURRENCY);
            const batchStartedAt = Date.now();
            const results = await Promise.allSettled(
              batch.map((attachmentUrl) =>
                sendOmniMessage(job.conversationId, {
                  text: "",
                  attachmentUrl,
                }),
              ),
            );

            const rejectedImages: Array<{
              url: string;
              optimisticId: string;
            }> = [];

            results.forEach((result, batchIndex) => {
              const optimisticId = `${job.optimisticPrefix}-image-${Number(job.imageOffset || 0) + batchIndex}`;
              if (result.status === "fulfilled") {
                setActiveConversation((prev) => {
                  if (!prev || prev.id !== job.conversationId) return prev;
                  return {
                    ...prev,
                    messages: reconcileOmniMessage(
                      (prev.messages || []).filter(
                        (message: any) => message.id !== optimisticId,
                      ),
                      result.value,
                    ),
                    lastMessageText: "[Ảnh]",
                    lastMessageAt: result.value.sentAt || prev.lastMessageAt,
                  };
                });
              } else {
                rejectedImages.push({
                  url: batch[batchIndex],
                  optimisticId,
                });
              }
            });

            // Nếu browser bị mất response sau khi backend/Meta đã gửi thành công,
            // Promise vẫn có thể rejected. Trước khi báo lỗi và giữ ảnh để gửi lại,
            // đọc lại thread một lần; nếu DB đã có đúng URL ảnh vừa gửi thì coi là OK
            // để tránh nhân viên bấm gửi lại và khách nhận ảnh trùng.
            const failedImageUrls: string[] = [];
            if (rejectedImages.length) {
              let refreshed: OmniConversation | null = null;
              try {
                refreshed = await getOmniConversation(job.conversationId);
              } catch {
                // Không verify được thì giữ hành vi an toàn cũ: coi là chưa gửi.
              }

              const usedMessageIds = new Set<string>();
              const recentOutboundImages = (refreshed?.messages || []).filter(
                (message) => {
                  if (message.direction !== "OUT" || message.type !== "IMAGE") {
                    return false;
                  }
                  const sentAt = new Date(message.sentAt || 0).getTime();
                  return (
                    Number.isFinite(sentAt) &&
                    sentAt >= batchStartedAt - 30_000
                  );
                },
              );

              rejectedImages.forEach(({ url, optimisticId }) => {
                const confirmed = recentOutboundImages.find(
                  (message) =>
                    !usedMessageIds.has(message.id) &&
                    omniOriginalImageUrl(message.attachmentUrl || "") === omniOriginalImageUrl(url),
                );

                if (confirmed) {
                  usedMessageIds.add(confirmed.id);
                  setActiveConversation((prev) => {
                    if (!prev || prev.id !== job.conversationId) return prev;
                    return {
                      ...prev,
                      messages: reconcileOmniMessage(
                        (prev.messages || []).filter(
                          (message: any) => message.id !== optimisticId,
                        ),
                        confirmed,
                      ),
                      lastMessageText: "[Ảnh]",
                      lastMessageAt: confirmed.sentAt || prev.lastMessageAt,
                    };
                  });
                } else {
                  failedImageUrls.push(url);
                }
              });
            }

            // Đưa phần ảnh còn lại xuống cuối queue. Tin text mới được bấm sau đó
            // sẽ chen lên trước và không phải chờ toàn bộ ảnh tải xong.
            if (remaining.length) {
              sendQueueRef.current.push({
                ...job,
                id: `${job.id}-more-${remaining.length}`,
                text: "",
                imageUrls: remaining,
                optimisticPrefix: job.optimisticPrefix,
                imageOffset: Number(job.imageOffset || 0) + batch.length,
              });
            }

            if (failedImageUrls.length) {
              jobFailed = true;
              setError(
                `Có ${failedImageUrls.length} ảnh chưa xác nhận gửi thành công, đã giữ lại để gửi lại.`,
              );
              setDraftImageUrls((current) => [
                ...current,
                ...failedImageUrls.filter((url) => !current.includes(url)),
              ]);
            }
          }
        } catch (err) {
          jobFailed = true;
          setError(err instanceof Error ? err.message : "Không gửi được tin nhắn.");
        } finally {
          const stillQueuedForThisSend = sendQueueRef.current.some(
            (queued) => queued.optimisticPrefix === job.optimisticPrefix,
          );

          if (!stillQueuedForThisSend) {
            setPendingReplyConversationIds((current) =>
              current.filter((id) => id !== job.conversationId),
            );

            // Chỉ auto đi tiếp khi job hoàn tất KHÔNG lỗi. Nếu ảnh lỗi thì giữ nguyên
            // khách hiện tại để nhân viên nhìn thấy và gửi lại, tuyệt đối không nhảy.
            if (!jobFailed && job.traversalIndex != null) {
              replyTraversalRef.current = {
                conversationId: job.conversationId,
                index: job.traversalIndex,
              };
            } else if (jobFailed) {
              replyTraversalRef.current = null;
            }
          }

          setPendingSendCount(sendQueueRef.current.length);
          // Nhường một nhịp cho UI để ô nhập và thao tác tiếp theo luôn phản hồi ngay.
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        }
      }
    } finally {
      sendQueueProcessingRef.current = false;
      setSending(false);
      setPendingSendCount(0);
    }
  }, []);

  function handleSend() {
    const text = draftValueRef.current.trim();
    const imageUrls = draftImageUrls.filter(Boolean);
    if (!activeConversation?.id || (!text && !imageUrls.length)) return;

    const isCommentReply = isFacebookCommentConversation(activeConversation);
    if (isCommentReply && imageUrls.length) {
      setError(
        "Trả lời bình luận công khai hiện chỉ hỗ trợ nội dung chữ. Hãy bỏ ảnh hoặc chuyển sang nhắn riêng.",
      );
      return;
    }

    const conversationId = activeConversation.id;
    // Chỉ chuyển sang khách kế tiếp SAU KHI toàn bộ job gửi thành công.
    // Trước đây set traversal ngay tại đây nên text gửi xong làm status OPEN -> PROCESSING
    // trong khi ảnh còn đang gửi, khiến UI tự nhảy sang khách khác.
    const traversalIndex =
      inboxFilter === "READ_UNANSWERED"
        ? Math.max(
            0,
            visibleConversations.findIndex((item) => item.id === conversationId),
          )
        : null;
    replyTraversalRef.current = null;
    setPendingReplyConversationIds((current) =>
      current.includes(conversationId) ? current : [...current, conversationId],
    );

    const optimisticPrefix = `optimistic-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    const nowIso = new Date().toISOString();
    const optimisticMessages: OmniMessage[] = [
      ...(text
        ? ([
            {
              id: `${optimisticPrefix}-text`,
              conversationId,
              direction: "OUT",
              type: "TEXT",
              text,
              attachmentUrl: null,
              senderName: currentUserName,
              sentAt: nowIso,
              sendStatus: "QUEUED",
            },
          ] as any[])
        : []),
      ...imageUrls.map(
        (attachmentUrl, index) =>
          ({
            id: `${optimisticPrefix}-image-${index}`,
            conversationId,
            direction: "OUT",
            type: "IMAGE",
            text: "",
            attachmentUrl,
            senderName: currentUserName,
            sentAt: nowIso,
            sendStatus: "QUEUED",
          }) as any,
      ),
    ];

    // Giao diện phản hồi ngay và mở ô soạn cho tin tiếp theo.
    setError("");
    setAppliedQuickReply(null);
    setDraft("");
    setDraftImageUrls([]);
    setActiveConversation((prev) =>
      prev
        ? {
            ...prev,
            messages: [...(prev.messages || []), ...optimisticMessages],
            lastMessageText: isCommentReply
              ? `[Trả lời bình luận] ${text}`
              : imageUrls.length
                ? "[Ảnh]"
                : text,
            lastMessageAt: nowIso,
          }
        : prev,
    );
    setConversations((prev) =>
      sortConversationsByLastMessage(prev.map((item) =>
        item.id === conversationId
          ? {
              ...item,
              lastMessageText: isCommentReply
                ? `[Trả lời bình luận] ${text}`
                : imageUrls.length
                  ? "[Ảnh]"
                  : text,
              lastMessageAt: nowIso,
              status: item.status === "OPEN" ? "PROCESSING" : item.status,
            }
          : item,
      )),
    );

    sendQueueRef.current.push({
      id: optimisticPrefix,
      conversationId,
      text,
      imageUrls,
      optimisticPrefix,
      isCommentReply,
      imageOffset: 0,
      traversalIndex,
    });
    setPendingSendCount(sendQueueRef.current.length);
    void processSendQueue();
  }

  async function handleToggleReadState() {
    if (!activeConversation?.id) return;

    try {
      const currentlyUnread = Number(activeConversation.unreadCount || 0) > 0;
      const updated = currentlyUnread
        ? await markOmniConversationRead(activeConversation.id)
        : await markOmniConversationUnread(activeConversation.id);

      setActiveConversation((prev) =>
        prev?.id === updated.id ? { ...prev, ...updated, messages: prev.messages } : prev,
      );
      setConversations((prev) => {
        const existedRow = prev.find((item) => item.id === updated.id);
        const merged = existedRow ? { ...existedRow, ...updated } : updated;
        if (Number(merged.unreadCount || 0) > 0) {
          return promoteUnreadConversation(prev, merged);
        }
        return prev.map((item) =>
          item.id === updated.id ? merged : item,
        );
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không đổi được trạng thái đã đọc/chưa đọc.",
      );
    }
  }

  async function handleToggleImportantTag() {
    if (!activeConversation?.id) return;
    const importantTag = "LƯU Ý";
    const currentTags = activeConversation.tags?.map((item) => item.tag) || [];
    const exists = currentTags.includes(importantTag);
    try {
      const updated = await updateOmniConversationTags(activeConversation.id, {
        tags: exists
          ? currentTags.filter((item) => item !== importantTag)
          : [...currentTags, importantTag],
      });
      setActiveConversation((prev) =>
        prev?.id === updated.id ? { ...prev, ...updated, messages: prev.messages } : prev,
      );
      setConversations((prev) =>
        prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không cập nhật được nhãn LƯU Ý.");
    }
  }

  function focusAssigneeSelect() {
    document.getElementById("omni-assignee-select")?.focus();
  }

  function focusTagSection() {
    setRightPanelTab("info");
    window.setTimeout(() => {
      document.getElementById("omni-tag-section")?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      document.getElementById("omni-tag-input")?.focus();
    }, 0);
  }

  async function handleAssign(assigneeId: string) {
    if (!activeConversation?.id) return;
    const assignee = assigneeOptions.find((item) => item.id === assigneeId);
    if (!assignee || !assignee.id) return;

    try {
      const updated = await assignOmniConversation(activeConversation.id, {
        assigneeId: assignee.id,
        assigneeName: assignee.name,
      });
      setActiveConversation((prev) =>
        prev ? { ...prev, ...updated, messages: prev.messages } : updated,
      );
      setConversations((prev) =>
        prev.map((item) =>
          item.id === updated.id ? { ...item, ...updated } : item,
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không gán được nhân viên.",
      );
    }
  }

  async function handleCloseConversation() {
    if (!activeConversation?.id) return;
    try {
      const updated = await updateOmniConversationStatus(
        activeConversation.id,
        { status: "CLOSED" },
      );
      setActiveConversation((prev) =>
        prev ? { ...prev, ...updated, messages: prev.messages } : updated,
      );
      setConversations((prev) =>
        prev.map((item) =>
          item.id === updated.id ? { ...item, ...updated } : item,
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không cập nhật được trạng thái.",
      );
    }
  }

  async function handleSpamConversation() {
    if (!activeConversation?.id) return;
    const id = activeConversation.id;
    const isSpam = activeConversation.status === "SPAM";
    if (!window.confirm(isSpam ? "Bỏ đánh dấu Spam?" : "Đánh dấu hội thoại này là Spam trong hệ thống nội bộ?")) return;
    try {
      const updated = await updateOmniConversationStatus(
        id,
        { status: isSpam ? "PROCESSING" : "SPAM" },
      );
      setActiveConversation((prev) =>
        prev?.id === id ? { ...prev, ...updated, messages: prev.messages } : prev,
      );
      setConversations((prev) =>
        prev.map((item) =>
          item.id === updated.id ? { ...item, ...updated } : item,
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không cập nhật được trạng thái.",
      );
    }
  }

  async function handleAddNote() {
    const note = noteDraft.trim();
    if (!activeConversation?.id || !note) return;

    try {
      const created = await createOmniConversationNote(activeConversation.id, {
        note,
      });
      setNoteDraft("");
      setActiveConversation((prev) =>
        prev ? { ...prev, notes: [created, ...(prev.notes || [])] } : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không lưu được ghi chú.");
    }
  }

  async function handleEditNote(noteId: string, currentNote: string) {
    if (!activeConversation?.id) return;
    const nextNote = window.prompt("Sửa ghi chú", currentNote)?.trim();
    if (!nextNote || nextNote === currentNote) return;

    try {
      const updated = await updateOmniConversationNote(activeConversation.id, noteId, { note: nextNote });
      setActiveConversation((prev) =>
        prev
          ? {
              ...prev,
              notes: (prev.notes || []).map((item) =>
                item.id === noteId ? { ...item, ...updated } : item,
              ),
            }
          : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không sửa được ghi chú.");
    }
  }

  async function handleDeleteNote(noteId: string) {
    if (!activeConversation?.id) return;
    if (!window.confirm("Xóa ghi chú này?")) return;

    try {
      await deleteOmniConversationNote(activeConversation.id, noteId);
      setActiveConversation((prev) =>
        prev
          ? { ...prev, notes: (prev.notes || []).filter((item) => item.id !== noteId) }
          : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không xóa được ghi chú.");
    }
  }

  async function handleCreateNoteTemplate() {
    const name = newNoteTemplateName.trim();
    if (!name) return;
    try {
      const created = await createOmniNoteTemplate({ name });
      setNoteTemplates((prev) => [...prev, created].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "vi")));
      setNewNoteTemplateName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tạo được mẫu ghi chú.");
    }
  }

  async function handleRenameNoteTemplate(template: OmniNoteTemplate) {
    const nextName = window.prompt("Tên ghi chú mới", template.name)?.trim();
    if (!nextName || nextName === template.name) return;
    try {
      const updated = await updateOmniNoteTemplate(template.id, { name: nextName });
      setNoteTemplates((prev) => prev.map((item) => item.id === template.id ? updated : item));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không sửa được mẫu ghi chú.");
    }
  }

  async function handleDeleteNoteTemplate(template: OmniNoteTemplate) {
    try {
      await deleteOmniNoteTemplate(template.id);
      setNoteTemplates((prev) => prev.filter((item) => item.id !== template.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không ẩn được mẫu ghi chú.");
    }
  }

  async function handleApplyNoteTemplate(template: OmniNoteTemplate) {
    if (!activeConversation?.id) return;
    try {
      const created = await createOmniConversationNote(activeConversation.id, {
        note: template.name,
        templateId: template.id,
      });
      setActiveConversation((prev) =>
        prev ? { ...prev, notes: [created, ...(prev.notes || [])] } : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không áp dụng được ghi chú.");
    }
  }

  async function handleQuickOrderCreated(order: OmniQuickOrder) {
    setQuickOrderOpen(false);
    setQuickOrderSuccess(
      `Đã tạo đơn nháp ${order.orderCode || ""} thành công.`,
    );
    setRightPanelTab("orders");
    setActiveConversation((prev) =>
      prev ? { ...prev, orders: [order, ...(prev.orders || []).filter((item) => item.id !== order.id)] } : prev,
    );
    setCustomerOrderHistory((prev) => [
      order,
      ...prev.filter((item) => item.id !== order.id),
    ]);
    window.setTimeout(() => setQuickOrderSuccess(""), 5000);
    await loadList();
  }

  async function handleCancelQuickOrder(orderId: string) {
    if (!activeConversation?.id) return;
    try {
      const updated = await cancelOmniQuickOrder(activeConversation.id, orderId);
      setActiveConversation((prev) => prev ? { ...prev, orders: (prev.orders || []).map((item) => item.id === orderId ? { ...item, ...updated } : item) } : prev);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không huỷ được đơn nháp.");
    }
  }

  async function handleDeleteQuickOrder(orderId: string) {
    if (!activeConversation?.id) return;
    try {
      await deleteOmniQuickOrder(activeConversation.id, orderId);
      setActiveConversation((prev) => prev ? { ...prev, orders: (prev.orders || []).filter((item) => item.id !== orderId) } : prev);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không xoá được đơn nháp.");
    }
  }

  async function handleCreateTagTemplate() {
    const name = newTagTemplateName.trim();
    if (!name) return;
    try {
      const created = await createOmniTagTemplate({ name });
      setTagTemplates((prev) =>
        [created, ...prev.filter((item) => item.id !== created.id)].sort(
          (a, b) =>
            Number(a.sortOrder || 0) - Number(b.sortOrder || 0) ||
            a.name.localeCompare(b.name, "vi"),
        ),
      );
      setNewTagTemplateName("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không tạo được nhãn hội thoại.",
      );
    }
  }

  async function handleRenameTagTemplate(template: OmniTagTemplate) {
    const nextName = window.prompt("Tên nhãn mới", template.name)?.trim();
    if (!nextName || nextName === template.name) return;
    try {
      const updated = await updateOmniTagTemplate(template.id, {
        name: nextName,
      });
      setTagTemplates((prev) =>
        prev.map((item) => (item.id === template.id ? updated : item)),
      );
      await loadList();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không sửa được nhãn hội thoại.",
      );
    }
  }

  async function handleDeleteTagTemplate(template: OmniTagTemplate) {
    const count = Number(template.conversationCount || 0);
    const confirmed = window.confirm(
      count > 0
        ? `Nhãn "${template.name}" đang gắn cho ${count} hội thoại. Xoá nhãn sẽ gỡ khỏi toàn bộ hội thoại. Tiếp tục?`
        : `Xoá nhãn "${template.name}"?`,
    );
    if (!confirmed) return;

    try {
      await deleteOmniTagTemplate(template.id);
      setTagTemplates((prev) =>
        prev.filter((item) => item.id !== template.id),
      );
      await loadList();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không xoá được nhãn hội thoại.",
      );
    }
  }

  async function handleAddTag() {
    const tag = tagDraft.trim();
    if (!activeConversation?.id || !tag) return;

    const currentTags = activeConversation.tags?.map((item) => item.tag) || [];
    if (currentTags.includes(tag)) {
      setTagDraft("");
      return;
    }

    try {
      const updated = await updateOmniConversationTags(activeConversation.id, {
        tags: [...currentTags, tag],
      });
      setTagDraft("");
      setActiveConversation((prev) =>
        prev ? { ...prev, ...updated, messages: prev.messages } : updated,
      );
      setConversations((prev) =>
        prev.map((item) =>
          item.id === updated.id ? { ...item, ...updated } : item,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thêm được nhãn.");
    }
  }

  async function handleRemoveTag(tag: string) {
    if (!activeConversation?.id) return;
    const currentTags =
      activeConversation.tags
        ?.map((item) => item.tag)
        .filter((item) => item !== tag) || [];

    try {
      const updated = await updateOmniConversationTags(activeConversation.id, {
        tags: currentTags,
      });
      setActiveConversation((prev) =>
        prev ? { ...prev, ...updated, messages: prev.messages } : updated,
      );
      setConversations((prev) =>
        prev.map((item) =>
          item.id === updated.id ? { ...item, ...updated } : item,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không xoá được nhãn.");
    }
  }

  async function handleQuickTagToggle(tag: string) {
    if (!activeConversation?.id) return;
    const normalizedTag = tag.trim();
    if (!normalizedTag) return;

    const currentTags =
      activeConversation.tags?.map((item) => item.tag).filter(Boolean) || [];
    const exists = currentTags.includes(normalizedTag);
    const nextTags = exists
      ? currentTags.filter((item) => item !== normalizedTag)
      : [...currentTags, normalizedTag];

    try {
      const updated = await updateOmniConversationTags(activeConversation.id, {
        tags: nextTags,
      });
      setActiveConversation((prev) =>
        prev ? { ...prev, ...updated, messages: prev.messages } : updated,
      );
      setConversations((prev) =>
        prev.map((item) =>
          item.id === updated.id ? { ...item, ...updated } : item,
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không cập nhật được nhãn.",
      );
    }
  }


  function normalizeQuickReplyText(value: unknown) {
    return String(value ?? "")
      .replace(/\r\n/g, "\n")
      .replace(/[ \t]+/g, " ")
      .trim()
      .toLowerCase();
  }

  type QuickReplyImportMeta = {
    imageUrls: string[];
    sourceUpdatedAt: string | null;
  };

  function splitQuickReplyImageUrls(value: unknown) {
    return String(value ?? "")
      .split(/[\n,;]+/)
      .map((item) => item.trim())
      .filter(Boolean)
      .filter((item, index, array) => array.indexOf(item) === index);
  }

  function normalizeQuickReplyImportDate(value: unknown) {
    if (value === null || value === undefined || value === "") return null;

    if (typeof value === "number" && Number.isFinite(value)) {
      const parsed = XLSX.SSF.parse_date_code(value);
      if (parsed) {
        return new Date(
          Date.UTC(parsed.y, parsed.m - 1, parsed.d, parsed.H, parsed.M, parsed.S),
        ).toISOString();
      }
    }

    const text = String(value).trim();
    const vietnameseDate = text.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
    if (vietnameseDate) {
      const [, day, month, year] = vietnameseDate;
      return new Date(
        Date.UTC(Number(year), Number(month) - 1, Number(day)),
      ).toISOString();
    }

    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }

  function parseQuickReplyImportMeta(category?: string | null): QuickReplyImportMeta {
    const empty: QuickReplyImportMeta = { imageUrls: [], sourceUpdatedAt: null };
    if (!category) return empty;

    try {
      const parsed = JSON.parse(category);
      if (parsed?.type !== "QUICK_REPLY_IMPORT") return empty;
      return {
        imageUrls: Array.isArray(parsed.imageUrls)
          ? parsed.imageUrls.map((item: unknown) => String(item).trim()).filter(Boolean)
          : [],
        sourceUpdatedAt: normalizeQuickReplyImportDate(parsed.sourceUpdatedAt),
      };
    } catch {
      return empty;
    }
  }

  function stringifyQuickReplyImportMeta(meta: QuickReplyImportMeta) {
    return JSON.stringify({
      type: "QUICK_REPLY_IMPORT",
      imageUrls: meta.imageUrls,
      sourceUpdatedAt: meta.sourceUpdatedAt,
    });
  }

  function formatQuickReplyImportDate(value?: string | null) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return date.toLocaleDateString("vi-VN");
  }

  function handleDownloadQuickReplyTemplate() {
    const rows = [
      {
        "Từ viết tắt": "tl",
        "Nội dung": "Dạ em gửi anh các mẫu thắt lưng bên em giá 400k-450k/c ạ",
        "Ảnh đính kèm": "https://social.dktcdn.net/facebook/quick_reply/the1970/anh-1.jpg,\nhttps://social.dktcdn.net/facebook/quick_reply/the1970/anh-2.jpg",
        "Ngày cập nhật": "22/07/2026",
      },
      {
        "Từ viết tắt": "838",
        "Nội dung": "Quần Kaki QKK838 THE1970 giá 540k/1c ạ",
        "Ảnh đính kèm": "",
        "Ngày cập nhật": "20/07/2026",
      },
    ];

    const worksheet = XLSX.utils.json_to_sheet(rows);
    worksheet["!cols"] = [
      { wch: 22 },
      { wch: 80 },
      { wch: 80 },
      { wch: 18 },
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "MauTraLoiNhanh");
    XLSX.writeFile(workbook, "mau-tra-loi-nhanh.xlsx");
  }

  async function handleImportQuickReplyExcel(file?: File | null) {
    if (!file || importingQuickReplies) return;

    setImportingQuickReplies(true);
    setQuickReplyImportResult("");
    setError("");

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) throw new Error("File Excel không có sheet dữ liệu.");

      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        workbook.Sheets[firstSheetName],
        { defval: "", raw: true },
      );

      const existingByShortcut = new Map(
        quickReplyTemplates
          .filter((item) => normalizeQuickReplyText(item.title))
          .map((item) => [normalizeQuickReplyText(item.title), item]),
      );
      const existingByContent = new Map(
        quickReplyTemplates.map((item) => [normalizeQuickReplyText(item.content), item]),
      );
      const fileShortcuts = new Set<string>();
      const importRows: Array<{
        content: string;
        shortcut: string;
        imageUrls: string[];
        sourceUpdatedAt: string | null;
        sourceRow: number;
        existing?: OmniQuickReplyTemplate;
      }> = [];
      let emptyCount = 0;
      let duplicateCount = 0;
      let unchangedCount = 0;

      rows.forEach((row, index) => {
        const entries = Object.entries(row);
        const findRawValue = (...aliases: string[]) => {
          const normalizedAliases = aliases.map(normalizeQuickReplyText);
          return entries.find(([key]) =>
            normalizedAliases.includes(normalizeQuickReplyText(key)),
          )?.[1];
        };
        const findValue = (...aliases: string[]) =>
          String(findRawValue(...aliases) ?? "").trim();

        const content =
          findValue("Nội dung", "Noi dung", "Content", "Mẫu trả lời", "Mau tra loi", "Câu trả lời", "Cau tra loi") ||
          String(entries[0]?.[1] ?? "").trim();
        const shortcut = findValue("Từ viết tắt", "Tu viet tat", "Viết tắt", "Viet tat", "Shortcut", "Mã", "Ma", "Tiêu đề", "Tieu de", "Title");
        const imageUrls = splitQuickReplyImageUrls(
          findRawValue("Ảnh đính kèm", "Anh dinh kem", "Ảnh", "Anh", "Image", "Images", "Image URLs", "Image URL"),
        );
        const sourceUpdatedAt = normalizeQuickReplyImportDate(
          findRawValue("Ngày cập nhật", "Ngay cap nhat", "Updated at", "UpdatedAt", "Update date"),
        );

        if (!content || !shortcut) {
          emptyCount += 1;
          return;
        }

        const normalizedShortcut = normalizeQuickReplyText(shortcut);
        const normalizedContent = normalizeQuickReplyText(content);
        if (fileShortcuts.has(normalizedShortcut)) {
          duplicateCount += 1;
          return;
        }
        fileShortcuts.add(normalizedShortcut);

        const existing = existingByShortcut.get(normalizedShortcut);
        const sameContentTemplate = existingByContent.get(normalizedContent);
        if (!existing && sameContentTemplate) {
          duplicateCount += 1;
          return;
        }

        if (existing) {
          const currentMeta = parseQuickReplyImportMeta(existing.category);
          const incomingMeta = stringifyQuickReplyImportMeta({ imageUrls, sourceUpdatedAt });
          const currentMetaText = stringifyQuickReplyImportMeta(currentMeta);
          const incomingTime = sourceUpdatedAt ? new Date(sourceUpdatedAt).getTime() : 0;
          const currentTime = currentMeta.sourceUpdatedAt
            ? new Date(currentMeta.sourceUpdatedAt).getTime()
            : 0;
          const changed =
            normalizeQuickReplyText(existing.content) !== normalizedContent ||
            incomingMeta !== currentMetaText;

          if (!changed || (incomingTime > 0 && currentTime > incomingTime)) {
            unchangedCount += 1;
            return;
          }
        }

        importRows.push({
          content,
          shortcut: shortcut.trim(),
          imageUrls,
          sourceUpdatedAt,
          sourceRow: index + 2,
          existing,
        });
      });

      if (!importRows.length) {
        setQuickReplyImportResult(
          `Không có dữ liệu mới để cập nhật. Bỏ qua ${unchangedCount} dòng không đổi, ${duplicateCount} dòng trùng và ${emptyCount} dòng thiếu dữ liệu.`,
        );
        return;
      }

      const results: Array<{
        row: (typeof importRows)[number];
        template?: OmniQuickReplyTemplate;
        mode?: "created" | "updated";
      }> = new Array(importRows.length);
      let cursor = 0;
      const workerCount = Math.min(8, importRows.length);

      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (true) {
            const index = cursor++;
            if (index >= importRows.length) return;
            const row = importRows[index];
            const category = stringifyQuickReplyImportMeta({
              imageUrls: row.imageUrls,
              sourceUpdatedAt: row.sourceUpdatedAt,
            });
            try {
              const template = row.existing
                ? await updateOmniQuickReply(row.existing.id, {
                    content: row.content,
                    title: row.shortcut,
                    category,
                  })
                : await createOmniQuickReply({
                    content: row.content,
                    title: row.shortcut,
                    category,
                    sortOrder: quickReplyTemplates.length + index,
                  });
              results[index] = {
                row,
                template,
                mode: row.existing ? "updated" : "created",
              };
            } catch {
              results[index] = { row };
            }
          }
        }),
      );

      const successful = results.filter((item) => item?.template);
      const failedRows = results.filter((item) => !item?.template).map((item) => item.row.sourceRow);
      const createdCount = successful.filter((item) => item.mode === "created").length;
      const updatedCount = successful.filter((item) => item.mode === "updated").length;

      if (successful.length) {
        setQuickReplyTemplates((prev) => {
          const map = new Map(prev.map((item) => [item.id, item]));
          successful.forEach((item) => {
            if (item.template) map.set(item.template.id, item.template);
          });
          return Array.from(map.values()).sort(
            (a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0),
          );
        });
      }

      const parts = [`Đã thêm ${createdCount} mẫu`, `cập nhật ${updatedCount} mẫu`];
      if (unchangedCount) parts.push(`bỏ qua ${unchangedCount} dòng không đổi`);
      if (duplicateCount) parts.push(`bỏ qua ${duplicateCount} dòng trùng`);
      if (emptyCount) parts.push(`bỏ qua ${emptyCount} dòng thiếu dữ liệu`);
      if (failedRows.length) parts.push(`lỗi tại dòng ${failedRows.join(", ")}`);
      setQuickReplyImportResult(parts.join(" · "));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Không đọc được file Excel.";
      setError(message);
      setQuickReplyImportResult("");
    } finally {
      setImportingQuickReplies(false);
    }
  }

  async function handleUploadQuickReplyImages(files?: FileList | File[] | null) {
    const selectedFiles = Array.from(files || []).filter((file) =>
      file.type.startsWith("image/"),
    );
    if (!selectedFiles.length) return;

    const existingUrls = splitQuickReplyImageUrls(newQuickReplyImageUrls);
    const remainingSlots = Math.max(0, 8 - existingUrls.length);
    if (!remainingSlots) {
      setError("Mỗi mẫu chỉ nên đính kèm tối đa 8 ảnh.");
      return;
    }

    const filesToUpload = selectedFiles.slice(0, remainingSlots);
    setUploadingQuickReplyImages(true);
    setError("");
    setQuickReplyImportResult(
      `Đang upload 0/${filesToUpload.length} ảnh lên cloud...`,
    );

    try {
      const uploadedUrls: string[] = [];
      for (let index = 0; index < filesToUpload.length; index += 1) {
        const uploadFile = await resizeQuickReplyImageBeforeUpload(
          filesToUpload[index],
        );
        const result = await uploadProductImage(uploadFile);
        const uploadedUrl = getUploadedQuickReplyImageUrl(result);
        if (!uploadedUrl) {
          throw new Error(
            `Ảnh ${index + 1} upload xong nhưng backend không trả về link.`,
          );
        }
        uploadedUrls.push(uploadedUrl);
        setQuickReplyImportResult(
          `Đang upload ${index + 1}/${filesToUpload.length} ảnh lên cloud...`,
        );
      }

      const nextUrls = [...existingUrls, ...uploadedUrls];
      setNewQuickReplyImageUrls(nextUrls.join("\n"));
      setQuickReplyImportResult(
        `Đã upload ${uploadedUrls.length} ảnh lên cloud của hệ thống.`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Upload ảnh gõ tắt thất bại.",
      );
    } finally {
      setUploadingQuickReplyImages(false);
    }
  }

  async function handleCreateQuickReply() {
    const shortcut = newQuickReplyShortcut.trim();
    const content = newQuickReply.trim();
    const imageUrls = splitQuickReplyImageUrls(newQuickReplyImageUrls);
    if (!shortcut || !content) {
      setError("Phải nhập đủ từ viết tắt và nội dung mẫu.");
      return;
    }
    const duplicateShortcut = quickReplyTemplates.some(
      (item) =>
        normalizeQuickReplyText(item.title) ===
        normalizeQuickReplyText(shortcut),
    );
    if (duplicateShortcut) {
      setError(`Từ viết tắt "${shortcut}" đã tồn tại.`);
      return;
    }
    try {
      const firstSortOrder = quickReplyTemplates.reduce(
        (minimum, item) => Math.min(minimum, Number(item.sortOrder || 0)),
        0,
      );
      const created = await createOmniQuickReply({
        title: shortcut,
        content,
        category: stringifyQuickReplyImportMeta({
          imageUrls,
          sourceUpdatedAt: new Date().toISOString(),
        }),
        sortOrder: firstSortOrder - 1,
      });
      setQuickReplyTemplates((prev) => [
        created,
        ...prev.filter((item) => item.id !== created.id),
      ]);
      setNewQuickReplyShortcut("");
      setNewQuickReply("");
      setNewQuickReplyImageUrls("");
      setQuickReplySearch("");
      setQuickReplyImportResult(
        `Đã tạo mẫu "${shortcut}"${imageUrls.length ? ` kèm ${imageUrls.length} ảnh` : ""}. Mẫu mới đã được đưa lên đầu danh sách.`,
      );
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tạo được mẫu trả lời.");
    }
  }

  async function handleAddImagesToQuickReply(
    template: OmniQuickReplyTemplate,
    files?: FileList | File[] | null,
  ) {
    const selectedFiles = Array.from(files || []).filter((file) =>
      file.type.startsWith("image/"),
    );
    if (!selectedFiles.length) return;

    const currentMeta = parseQuickReplyImportMeta(template.category);
    const currentUrls = currentMeta.imageUrls;
    const remainingSlots = Math.max(0, 8 - currentUrls.length);

    if (!remainingSlots) {
      setError("Mẫu này đã đủ 8 ảnh.");
      return;
    }

    const filesToUpload = selectedFiles.slice(0, remainingSlots);
    setUploadingQuickReplyTemplateId(template.id);
    setError("");
    setQuickReplyImportResult(
      `Đang thêm 0/${filesToUpload.length} ảnh vào mẫu "${template.title || ""}"...`,
    );

    try {
      const uploadedUrls: string[] = [];

      for (let index = 0; index < filesToUpload.length; index += 1) {
        const uploadFile = await resizeQuickReplyImageBeforeUpload(
          filesToUpload[index],
        );
        const result = await uploadProductImage(uploadFile);
        const uploadedUrl = getUploadedQuickReplyImageUrl(result);

        if (!uploadedUrl) {
          throw new Error(
            `Ảnh ${index + 1} upload xong nhưng backend không trả về link.`,
          );
        }

        uploadedUrls.push(uploadedUrl);
        setQuickReplyImportResult(
          `Đang thêm ${index + 1}/${filesToUpload.length} ảnh vào mẫu "${template.title || ""}"...`,
        );
      }

      const mergedUrls = Array.from(
        new Set([...currentUrls, ...uploadedUrls]),
      ).slice(0, 8);

      const updated = await updateOmniQuickReply(template.id, {
        category: stringifyQuickReplyImportMeta({
          imageUrls: mergedUrls,
          sourceUpdatedAt: new Date().toISOString(),
        }),
      });

      setQuickReplyTemplates((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setQuickReplyImportResult(
        `Đã thêm ${uploadedUrls.length} ảnh vào mẫu "${template.title || ""}". Hiện có ${mergedUrls.length} ảnh.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thêm được ảnh vào mẫu trả lời.",
      );
    } finally {
      setUploadingQuickReplyTemplateId("");
    }
  }

  function handleEditQuickReply(template: OmniQuickReplyTemplate) {
    const meta = parseQuickReplyImportMeta(template.category);
    setEditingQuickReply(template);
    setEditingQuickReplyShortcut(String(template.title || ""));
    setEditingQuickReplyContent(String(template.content || ""));
    setEditingQuickReplyImageUrls(meta.imageUrls);
    setError("");
  }

  async function handleUploadQuickReplyEditImages(
    files?: FileList | File[] | null,
  ) {
    const selectedFiles = Array.from(files || []).filter((file) =>
      file.type.startsWith("image/"),
    );
    if (!selectedFiles.length) return;

    const remainingSlots = Math.max(0, 8 - editingQuickReplyImageUrls.length);
    if (!remainingSlots) {
      setError("Mẫu này đã đủ 8 ảnh.");
      return;
    }

    const filesToUpload = selectedFiles.slice(0, remainingSlots);
    setUploadingQuickReplyEditImages(true);
    setError("");

    try {
      const uploadedUrls: string[] = [];
      for (let index = 0; index < filesToUpload.length; index += 1) {
        const uploadFile = await resizeQuickReplyImageBeforeUpload(
          filesToUpload[index],
        );
        const result = await uploadProductImage(uploadFile);
        const uploadedUrl = getUploadedQuickReplyImageUrl(result);

        if (!uploadedUrl) {
          throw new Error(
            `Ảnh ${index + 1} upload xong nhưng backend không trả về link.`,
          );
        }
        uploadedUrls.push(uploadedUrl);
      }

      setEditingQuickReplyImageUrls((prev) =>
        Array.from(new Set([...prev, ...uploadedUrls])).slice(0, 8),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không upload được ảnh.",
      );
    } finally {
      setUploadingQuickReplyEditImages(false);
    }
  }

  async function handleSaveQuickReplyEdit() {
    if (!editingQuickReply) return;

    const shortcut = editingQuickReplyShortcut.trim();
    const content = editingQuickReplyContent.trim();

    if (!shortcut) {
      setError("Từ viết tắt không được để trống.");
      return;
    }
    if (!content) {
      setError("Cụm từ thay thế không được để trống.");
      return;
    }

    const duplicateShortcut = quickReplyTemplates.some(
      (item) =>
        item.id !== editingQuickReply.id &&
        normalizeQuickReplyText(item.title) ===
          normalizeQuickReplyText(shortcut),
    );
    if (duplicateShortcut) {
      setError(`Từ viết tắt "${shortcut}" đã tồn tại.`);
      return;
    }

    const originalImageUrls = parseQuickReplyImportMeta(editingQuickReply.category).imageUrls;
    const imagesUnchanged =
      originalImageUrls.length === editingQuickReplyImageUrls.length &&
      originalImageUrls.every((url, index) => url === editingQuickReplyImageUrls[index]);
    if (
      shortcut === String(editingQuickReply.title || "") &&
      content === String(editingQuickReply.content || "") &&
      imagesUnchanged
    ) {
      setEditingQuickReply(null);
      return;
    }

    setSavingQuickReplyEdit(true);
    setError("");
    try {
      const currentMeta = parseQuickReplyImportMeta(
        editingQuickReply.category,
      );
      const updated = await updateOmniQuickReply(editingQuickReply.id, {
        title: shortcut,
        content,
        category: stringifyQuickReplyImportMeta({
          imageUrls: editingQuickReplyImageUrls,
          sourceUpdatedAt:
            currentMeta.sourceUpdatedAt || new Date().toISOString(),
        }),
      });
      setQuickReplyTemplates((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setEditingQuickReply(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không sửa được mẫu trả lời.",
      );
    } finally {
      setSavingQuickReplyEdit(false);
    }
  }

  async function handleDeleteQuickReply(template: OmniQuickReplyTemplate) {
    const shortcut = String(template.title || "").trim();
    if (
      !window.confirm(
        `Xóa vĩnh viễn mẫu${shortcut ? ` “${shortcut}”` : ""}? Thao tác này không thể hoàn tác.`,
      )
    ) {
      return;
    }

    try {
      await deleteOmniQuickReply(template.id);
      setQuickReplyTemplates((prev) =>
        prev.filter((item) => item.id !== template.id),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không xóa được mẫu trả lời.",
      );
    }
  }

  async function handleDeleteAllQuickReplies() {
    if (!quickReplyTemplates.length || deletingAllQuickReplies) return;

    const confirmed = window.confirm(
      `Xóa vĩnh viễn toàn bộ ${quickReplyTemplates.length} mẫu trả lời nhanh? Thao tác này không thể hoàn tác.`,
    );
    if (!confirmed) return;

    const typed = window.prompt(
      'Nhập chính xác chữ "XOA HET" để xác nhận xóa toàn bộ mẫu cũ.',
    );
    if (String(typed || "").trim().toUpperCase() !== "XOA HET") return;

    setDeletingAllQuickReplies(true);
    setError("");
    try {
      const result = await deleteAllOmniQuickReplies();
      setQuickReplyTemplates([]);
      setQuickReplyImportResult(
        `Đã xóa toàn bộ ${Number(result?.deletedCount || 0)} mẫu trả lời.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không xóa được toàn bộ mẫu trả lời.",
      );
    } finally {
      setDeletingAllQuickReplies(false);
    }
  }

  async function handleSaveAssignmentSettings(next?: OmniAssignmentSettings) {
    if (!canManageAssignmentSettings) {
      setError("Bạn chỉ có quyền xem cấu hình chia tin nhắn.");
      return;
    }
    const payload = next || assignmentSettings;
    if (!payload || savingAssignment) return;
    setSavingAssignment(true);
    setAssignmentSaveState("idle");
    try {
      const saved = await updateOmniAssignmentSettings(payload);
      setAssignmentSettings(saved);
      setSavedAssignmentSettings(saved);
      setAssignmentSavedAt(new Date().toISOString());
      setAssignmentSaveState("saved");
      setAssignmentHistory(await listOmniAssignmentHistory(100));
    } catch (err) {
      setAssignmentSaveState("error");
      setError(err instanceof Error ? err.message : "Không lưu được cài đặt chia tin nhắn.");
    } finally {
      setSavingAssignment(false);
    }
  }

  const openWorkspace = useCallback((key: WorkspaceKey) => {
    setWorkspace(key);

    if (key === "facebook") {
      setChannel("FACEBOOK");
      setInboxFilter("LATEST");
      return;
    }

    if (key === "instagram") {
      setChannel("INSTAGRAM");
      setInboxFilter("LATEST");
      return;
    }

    if (key === "comments") {
      setChannel("FACEBOOK");
      setInboxFilter("LATEST");
      return;
    }

    if (key === "inbox") {
      setChannel("ALL");
      setInboxFilter("LATEST");
    }
  }, []);

  const isInboxWorkspace =
    workspace === "inbox" ||
    workspace === "facebook" ||
    workspace === "instagram" ||
    workspace === "comments";

  const inboxViewportRef = useRef<HTMLElement | null>(null);
  React.useLayoutEffect(() => {
    if (!isInboxWorkspace) return;
    const el = inboxViewportRef.current;
    if (!el) return;
    const fit = () => {
      const viewport = window.visualViewport;
      const bottom = viewport ? viewport.height + viewport.offsetTop : window.innerHeight;
      el.style.height = `${Math.max(0, Math.floor(bottom - el.getBoundingClientRect().top - 2))}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    window.visualViewport?.addEventListener("resize", fit);
    const observer = new ResizeObserver(fit);
    if (el.parentElement?.parentElement) observer.observe(el.parentElement.parentElement);
    return () => { observer.disconnect(); window.removeEventListener("resize", fit); window.visualViewport?.removeEventListener("resize", fit); };
  }, [isInboxWorkspace, workspace, omniNavCollapsed]);

  React.useLayoutEffect(() => {
    if (!isInboxWorkspace) return;
    resizeComposer();
    window.addEventListener("resize", resizeComposer);
    return () => {
      window.removeEventListener("resize", resizeComposer);
      if (composerResizeFrame.current !== null) cancelAnimationFrame(composerResizeFrame.current);
      composerResizeFrame.current = null;
    };
  }, [activeId, Boolean(activeConversation), isInboxWorkspace, omniNavCollapsed, resizeComposer]);

  return (
    <div className={cx("bg-[#f6f6f4] text-neutral-950", !isInboxWorkspace && "min-h-screen")}>
      <div className={cx("flex", isInboxWorkspace ? "min-h-0" : "min-h-screen")}>
        <aside className={cx(
          "hidden w-[218px] shrink-0 border-r border-neutral-200 bg-white xl:flex xl:flex-col",
          isInboxWorkspace && omniNavCollapsed && "xl:hidden",
        )}>
          <div className="border-b border-neutral-200 px-3 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.32em] text-neutral-400">
              The 1970
            </p>
            <h1 className="mt-1 text-lg font-semibold tracking-tight">
              Omni Inbox
            </h1>
            <div className="mt-2 rounded-lg border border-emerald-100 bg-emerald-50 p-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                {metaConnection?.graphVerified
                  ? "Meta Connected"
                  : "Meta Configured"}
              </div>
              <p className="mt-0.5 text-[11px] font-medium text-emerald-700">
                Facebook Page · {getPageName(metaConnection)}
              </p>
              <p className="mt-0.5 text-[11px] text-emerald-700/80">
                {metaConnection?.lastWebhookAt
                  ? `Webhook ${formatDateTime(metaConnection.lastWebhookAt)}`
                  : "Messenger webhook configured"}
              </p>
            </div>
          </div>

          <nav className="flex-1 space-y-3 overflow-y-auto p-2 text-[13px]">
            <OmniNavSection
              title="Inbox"
              activeKey={workspace}
              onSelect={openWorkspace}
              items={[
                {
                  key: "inbox",
                  label: "Hộp thư đến",
                  icon: <MessageCircle className="h-4 w-4" />,
                  badge: selectedSummary.open,
                },
                {
                  key: "facebook",
                  label: "Facebook Messenger",
                  icon: channelBadge("FACEBOOK"),
                  badge: selectedSummary.unread,
                },
                {
                  key: "instagram",
                  label: "Instagram Direct",
                  icon: channelBadge("INSTAGRAM"),
                },
                {
                  key: "comments",
                  label: "Bình luận",
                  icon: <Mail className="h-4 w-4" />,
                },
                {
                  key: "posts",
                  label: "Bài viết",
                  icon: <ImageIcon className="h-4 w-4" />,
                },
                {
                  key: "livestream",
                  label: "Livestream",
                  icon: <Sparkles className="h-4 w-4" />,
                },
              ]}
            />

            <OmniNavSection
              title="Quản lý khách"
              activeKey={workspace}
              onSelect={openWorkspace}
              items={[
                {
                  key: "customers",
                  label: "Khách hàng",
                  icon: <Users className="h-4 w-4" />,
                },
                {
                  key: "tags",
                  label: "Nhãn hội thoại",
                  icon: <Tag className="h-4 w-4" />,
                },
                {
                  key: "assignments",
                  label: "Phân công nhân viên",
                  icon: <UserPlus className="h-4 w-4" />,
                },
              ]}
            />

            <OmniNavSection
              title="Vận hành"
              activeKey={workspace}
              onSelect={openWorkspace}
              items={[
                {
                  key: "orders",
                  label: "Đơn nháp từ hội thoại",
                  icon: <ShoppingBag className="h-4 w-4" />,
                },
                ...(canViewQuickReplies
                  ? [
                      {
                        key: "quickReplies" as WorkspaceKey,
                        label: "Mẫu trả lời nhanh",
                        icon: <Sparkles className="h-4 w-4" />,
                      },
                    ]
                  : []),
                ...(canViewOmniReports
                  ? [
                      {
                        key: "reports" as WorkspaceKey,
                        label: "Báo cáo inbox",
                        icon: <CheckCircle2 className="h-4 w-4" />,
                      },
                    ]
                  : []),
                ...(canViewAssignmentSettings || canManageAssignmentSettings
                  ? [
                      {
                        key: "assignmentSettings" as WorkspaceKey,
                        label: "Cài đặt chia tin nhắn",
                        icon: <Users className="h-4 w-4" />,
                      },
                    ]
                  : []),
                ...(canManageOmniSettings
                  ? [
                      {
                        key: "noteSettings" as WorkspaceKey,
                        label: "Cài đặt ghi chú",
                        icon: <Tag className="h-4 w-4" />,
                      },
                      {
                        key: "settings" as WorkspaceKey,
                        label: "Cài đặt kết nối",
                        icon: <Settings className="h-4 w-4" />,
                      },
                    ]
                  : []),
              ]}
            />
          </nav>
        </aside>

        <main className="min-w-0 flex-1">
          <header className={cx(
            "sticky top-0 z-20 h-20 items-center gap-4 border-b border-neutral-200 bg-white/95 px-6 backdrop-blur",
            isInboxWorkspace ? "hidden" : "flex",
          )}>
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent("the1970:toggle-admin-sidebar"),
                )
              }
              className="rounded-full p-2 text-neutral-500 hover:bg-neutral-100"
              title="Bật/tắt menu chính"
              aria-label="Bật/tắt menu chính"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.34em] text-neutral-400">
                The 1970 Omni Inbox
              </p>
              <div className="mt-1 flex items-center gap-3">
                <h2 className="text-xl font-bold">
                  {WORKSPACE_TITLES[workspace]}
                </h2>
                <span
                  className={cx(
                    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
                    sseStatus === "online" && "bg-emerald-50 text-emerald-700",
                    sseStatus === "connecting" && "bg-amber-50 text-amber-700",
                    sseStatus === "offline" && "bg-red-50 text-red-700",
                  )}
                >
                  <span
                    className={cx(
                      "h-2 w-2 rounded-full",
                      sseStatus === "online" && "bg-emerald-500",
                      sseStatus === "connecting" && "bg-amber-500",
                      sseStatus === "offline" && "bg-red-500",
                    )}
                  />
                  {sseStatus === "online"
                    ? "Meta Configured"
                    : sseStatus === "connecting"
                      ? "Đang đồng bộ"
                      : "Đang đồng bộ"}
                </span>
              </div>
            </div>

            <div className="mx-auto hidden w-full max-w-xl items-center gap-3 rounded-2xl border border-neutral-200 bg-white px-4 py-3 shadow-sm lg:flex">
              <Search className="h-4 w-4 text-neutral-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="w-full bg-transparent text-sm outline-none placeholder:text-neutral-400"
                placeholder="Tìm tên, SĐT, địa chỉ, nội dung tin, ghi chú, nhãn, nhân viên..."
              />
              {search ? (
                <button
                  onClick={() => setSearch("")}
                  className="rounded-full p-1 text-neutral-400 hover:bg-neutral-100"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : (
                <kbd className="rounded-lg border border-neutral-200 px-2 py-1 text-[11px] text-neutral-400">
                  Ctrl K
                </kbd>
              )}
            </div>

            <div className="ml-auto flex items-center gap-3">
              <button className="relative rounded-full border border-neutral-200 bg-white p-3 shadow-sm">
                <Bell className="h-4 w-4" />
                {selectedSummary.unread > 0 && (
                  <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white" />
                )}
              </button>
              <div className="hidden items-center gap-3 rounded-2xl border border-neutral-200 bg-white px-3 py-2 shadow-sm md:flex">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-950 text-sm font-bold text-white">
                  {getInitials(currentUserName)}
                </div>
                <div>
                  <p className="text-sm font-bold">{currentUserName}</p>
                  <p className="text-xs text-neutral-500">
                    {currentUserRole} · {currentBranchName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-2 rounded-2xl border border-neutral-200 bg-white px-4 py-3 text-sm font-bold text-neutral-700 shadow-sm transition hover:bg-neutral-50"
              >
                <LogOut className="h-4 w-4" />
                Đăng xuất
              </button>
            </div>
          </header>

          {isInboxWorkspace ? (
            <section ref={inboxViewportRef} className="grid h-[calc(100dvh-72px)] min-h-0 grid-cols-1 gap-3 overflow-hidden p-3 2xl:grid-cols-[340px_minmax(650px,1fr)_300px]">
              <aside className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
                <div className="shrink-0 border-b border-neutral-200 px-3 pt-3 pb-2">
                  <div className="mb-2 flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-bold">Hội thoại</h3>
                      <p className="text-[10px] text-neutral-500">
                        {workspace === "comments" ? "Bình luận Facebook" : "Messenger · The 1970"}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => setOmniNavCollapsed((value) => !value)}
                        className={cx(
                          "rounded-full border p-1.5 text-neutral-600 hover:bg-neutral-50",
                          !omniNavCollapsed
                            ? "border-blue-200 bg-blue-50 text-blue-700"
                            : "border-neutral-200",
                        )}
                        title={omniNavCollapsed ? "Hiện menu Omni Inbox" : "Ẩn menu Omni Inbox"}
                        aria-label={omniNavCollapsed ? "Hiện menu Omni Inbox" : "Ẩn menu Omni Inbox"}
                      >
                        <Menu className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => void loadList()}
                        className="rounded-full border border-neutral-200 p-1.5 text-neutral-600 hover:bg-neutral-50"
                      >
                        <RefreshCw
                          className={cx(
                            "h-4 w-4",
                            loadingList && "animate-spin",
                          )}
                        />
                      </button>

                    </div>
                  </div>

                  <div className="mb-1.5 flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5">
                    <Search className="h-4 w-4 shrink-0 text-neutral-400" />
                    <input
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-neutral-400"
                      placeholder="Tìm kiếm hội thoại..."
                    />
                    {search ? (
                      <button
                        type="button"
                        onClick={() => setSearch("")}
                        className="rounded-full p-1 text-neutral-400 hover:bg-white"
                        aria-label="Xóa tìm kiếm"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>

                  <div className="flex gap-1 overflow-x-auto py-1">
                    {INBOX_FILTERS.map((item) => (
                      <button
                        key={item.key}
                        onClick={() => setInboxFilter(item.key)}
                        className={cx(
                          "whitespace-nowrap rounded-md px-2 py-1.5 text-[11px] font-medium transition",
                          inboxFilter === item.key
                            ? item.key === "UNREAD"
                              ? "bg-blue-600 text-white shadow-sm"
                              : "bg-neutral-950 text-white"
                            : item.key === "UNREAD" && inboxFilter === "UNREAD" && selectedSummary.unread > 0
                              ? "bg-blue-100 text-blue-700 hover:bg-blue-200"
                              : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200",
                        )}
                      >
                        {item.label}
                        {item.key === "UNREAD" && inboxFilter === "UNREAD" && selectedSummary.unread > 0 ? (
                          <span className="ml-1.5 rounded-full bg-white/20 px-1.5 py-0.5 text-[10px]">
                            {selectedSummary.unread}{hasMoreConversations ? "+" : ""}
                          </span>
                        ) : null}
                      </button>
                    ))}
                  </div>

                  <div className="mt-1 grid grid-cols-3 gap-1">
                    <select
                      value={channel}
                      onChange={(event) =>
                        setChannel(event.target.value as OmniChannel | "ALL")
                      }
                      className="min-w-0 w-full rounded-lg border border-neutral-200 bg-white px-1.5 py-1.5 text-[10px] font-medium outline-none"
                    >
                      {CHANNEL_OPTIONS.map((item) => (
                        <option key={item.key} value={item.key}>
                          {item.label}
                        </option>
                      ))}
                    </select>

                    <select
                      value={assigneeFilter}
                      onChange={(event) =>
                        setAssigneeFilter(event.target.value)
                      }
                      className="min-w-0 w-full rounded-lg border border-neutral-200 bg-white px-1.5 py-1.5 text-[10px] font-medium outline-none"
                    >
                      <option value="">Tất cả nhân viên</option>
                      {assigneeOptions
                        .filter((item) => item.id)
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => { setTagFilterSearch(""); setTagFilterOpen(true); }}
                      title={tagFilter || "Lọc theo nhãn"}
                      className="flex min-w-0 w-full items-center justify-between gap-1 rounded-lg border border-neutral-200 bg-white px-1.5 py-1.5 text-left text-[10px] font-medium outline-none hover:border-blue-300"
                    >
                      <span className="min-w-0 truncate">{tagFilter || "Tất cả nhãn"}</span>
                      <ChevronDown className="h-3 w-3 shrink-0" />
                    </button>
                    {tagFilterOpen ? (
                      <div
                        className="fixed inset-0 z-[120] flex items-center justify-center bg-black/45 p-3 sm:p-6"
                        onMouseDown={(event) => { if (event.target === event.currentTarget) setTagFilterOpen(false); }}
                      >
                        <div role="dialog" aria-modal="true" aria-label="Bộ lọc nhãn hội thoại" className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
                          <div className="flex items-center justify-between border-b px-4 py-3">
                            <div>
                              <h3 className="text-sm font-bold">Bộ lọc nhãn hội thoại</h3>
                              <p className="text-[11px] text-neutral-500">Chọn một nhãn để lọc danh sách</p>
                            </div>
                            <button type="button" className="rounded-lg p-2 hover:bg-neutral-100" onClick={() => setTagFilterOpen(false)} aria-label="Đóng bộ lọc"><X className="h-4 w-4" /></button>
                          </div>
                          <div className="border-b px-4 py-3">
                            <div className="flex items-center gap-2 rounded-lg border border-neutral-200 px-3 py-2">
                              <Search className="h-4 w-4 text-neutral-400" />
                              <input autoFocus value={tagFilterSearch} onChange={(event) => setTagFilterSearch(event.target.value)} placeholder="Tìm nhãn..." className="w-full bg-transparent text-sm outline-none" />
                            </div>
                          </div>
                          <div className="min-h-0 flex-1 overflow-y-auto p-3">
                            <button type="button" onClick={() => { setTagFilter(""); setTagFilterOpen(false); }} className={cx("mb-2 flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-neutral-100", !tagFilter && "bg-blue-50 font-bold text-blue-700")}>
                              Tất cả nhãn {!tagFilter ? <CheckCircle2 className="h-4 w-4" /> : null}
                            </button>
                            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                              {tagTemplates.filter((item) => item.isActive !== false).filter((item) => String((item as any).name || (item as any).tag || "").toLocaleLowerCase("vi-VN").includes(tagFilterSearch.trim().toLocaleLowerCase("vi-VN"))).sort((a, b) => String((a as any).name || (a as any).tag || "").localeCompare(String((b as any).name || (b as any).tag || ""), "vi")).map((item) => {
                                const tagName = String((item as any).name || (item as any).tag || "").trim();
                                if (!tagName) return null;
                                const selected = tagName === tagFilter;
                                return <button key={item.id} type="button" onClick={() => { setTagFilter(tagName); setTagFilterOpen(false); }} className={cx("flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs hover:border-blue-300 hover:bg-blue-50", selected ? "border-blue-400 bg-blue-50 text-blue-700" : "border-neutral-100")}><span className="truncate">{tagName}</span>{selected ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : null}</button>;
                              })}
                            </div>
                          </div>
                          <div className="flex items-center justify-between border-t px-4 py-3">
                            <span className="text-xs text-neutral-500">{tagTemplates.filter((x) => x.isActive !== false).length} nhãn</span>
                            <button type="button" onClick={() => { setTagFilter(""); setTagFilterOpen(false); }} className="rounded-lg border px-3 py-2 text-xs font-semibold hover:bg-neutral-50">Xóa bộ lọc</button>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>

                {error && (
                  <div className="mx-4 mt-4 shrink-0 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
                    {error}
                  </div>
                )}

                {inboxFilter === "UNREAD" && (
                  <div className="flex shrink-0 items-center justify-between gap-2 border-b border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-900">
                    <span aria-live="polite" className="font-medium">
                      {!unreadReady ? (loadingList ? "Đang tìm tin chưa đọc…" : "Chưa tải được danh sách") :
                        <>{visibleConversations.length} hội thoại · {selectedSummary.unread} tin{hasMoreConversations ? " đã tải" : ""}</>}
                    </span>
                    <button type="button" disabled={loadingList || loadingMoreConversations}
                      onClick={() => void (unreadReady && hasMoreConversations ? loadMoreConversations() : loadList())}
                      className="shrink-0 rounded-lg bg-blue-600 px-3 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
                      {loadingMoreConversations || loadingList ? "Đang tải…" : !unreadReady ? "Thử lại" : hasMoreConversations ? "Tải thêm ↓" : "Kiểm tra lại"}
                    </button>
                  </div>
                )}

                <div
                  ref={conversationListRef}
                  className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
                  onScroll={event => {
                    rememberPosition(event.currentTarget);
                    handleConversationListScroll(event);
                  }}
                >
                  {!unreadReady && !loadingList ? (
                    <p className="p-4 text-center text-sm text-neutral-500">Chưa có kết quả từ máy chủ.</p>
                  ) : loadingList && !visibleConversations.length && !debouncedSearch ? (
                    <ListSkeleton />
                  ) : loadingList && debouncedSearch ? (
                    <div className="flex min-h-40 items-center justify-center gap-2 px-6 text-sm font-bold text-neutral-500">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Đang tìm hội thoại theo “{debouncedSearch}”...
                    </div>
                  ) : visibleConversations.length ? (
                    <>
                      {visibleConversations.map((item) => (
                        <ConversationRow
                          key={item.id}
                          item={item}
                          active={activeId === item.id}
                          onClick={() => {
                            // Đổi khung bên phải NGAY khi click, không chờ API detail.
                            // Request detail sau đó chỉ bổ sung messages/orders đầy đủ.
                            detailRequestSeqRef.current += 1;
                            orderHistoryRequestSeqRef.current += 1;
                            setActiveId(item.id);
                            // Chỉ dòng được bấm có highlight; giữ dòng đó trong vùng nhìn.
                            window.requestAnimationFrame(() => {
                              const row = Array.from(
                                conversationListRef.current?.querySelectorAll<HTMLElement>("[data-conversation-id]") || [],
                              ).find((node) => node.dataset.conversationId === item.id);
                              row?.scrollIntoView({ block: "nearest" });
                            });
                            setActiveConversation((prev) =>
                              prev?.id === item.id
                                ? prev
                                : ({ ...item, messages: [], orders: [], notes: [] } as OmniConversation),
                            );
                            setCustomerOrderHistory([]);
                            setLoadingDetail(true);
                          }}
                        />
                      ))}

                      {loadingMoreConversations ? (
                        <div className="flex items-center justify-center gap-2 border-t border-neutral-100 px-4 py-4 text-xs font-bold text-neutral-500">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Đang tải thêm hội thoại...
                        </div>
                      ) : hasMoreConversations ? (
                        <button
                          type="button"
                          onClick={() => void loadMoreConversations()}
                          className="my-2 w-full rounded-lg bg-blue-600 px-4 py-3 text-sm font-bold text-white hover:bg-blue-700"
                        >
                          Tải thêm hội thoại
                        </button>
                      ) : (
                        <div className="border-t border-neutral-100 px-4 py-4 text-center text-xs font-semibold text-neutral-400">
                          {inboxFilter === "UNREAD" ? "Đã tải hết hội thoại chưa đọc theo bộ lọc" : "Đã tải hết hội thoại"}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="p-8 text-center">
                      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-3xl bg-neutral-100">
                        <MessageCircle className="h-6 w-6 text-neutral-400" />
                      </div>
                      <p className="mt-4 font-bold">Chưa có hội thoại</p>
                      <p className="mt-1 text-sm text-neutral-500">
                        Khi Facebook gửi sự kiện mới, hội thoại sẽ
                        xuất hiện tại đây.
                      </p>
                    </div>
                  )}
                </div>
              </aside>

              <section className="flex min-h-0 flex-col overflow-hidden rounded-[28px] border border-neutral-200 bg-white shadow-sm">
                {activeConversation ? (
                  <>
                    <div className="shrink-0 border-b border-neutral-200">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <Avatar
                            src={customerAvatar(activeConversation)}
                            name={customerName(activeConversation)}
                            size="sm"
                          />
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <h3 className="max-w-[180px] truncate text-sm font-bold">
                              {customerName(activeConversation)}
                            </h3>
                            <div className="flex items-center gap-1">
                              <span className="mr-1 text-[11px] font-semibold text-neutral-400">Xưng hô:</span>
                              {(["Anh", "Chị", "Bạn"] as const).map((pronoun) => {
                                const selected = getCustomerPronoun(activeConversation) === pronoun;
                                return (
                                  <button
                                    key={pronoun}
                                    type="button"
                                    onClick={() => void handleSetCustomerPronoun(pronoun)}
                                    className={cx(
                                      "rounded-md border px-1.5 py-0.5 text-[11px] font-bold transition",
                                      selected
                                        ? "border-blue-600 bg-blue-600 text-white"
                                        : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50",
                                    )}
                                  >
                                    {pronoun}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                      <div className="ml-auto flex flex-wrap items-center gap-1">
                        <select
                          id="omni-assignee-select"
                          value={activeConversation.assigneeId || ""}
                          onChange={(event) =>
                            void handleAssign(event.target.value)
                          }
                          className="max-w-[160px] rounded-md border border-neutral-200 bg-white px-2 py-1.5 text-xs font-medium outline-none"
                        >
                          {assigneeOptions.map((item) => (
                            <option key={item.id || "none"} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </select>

                        <button
                          onClick={handleCloseConversation}
                          className="rounded-md border border-neutral-200 px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                        >
                          Đánh dấu đã chốt
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleToggleReadState()}
                          className={cx(
                            "rounded-md border px-2.5 py-1.5 text-xs font-medium transition",
                            Number(activeConversation.unreadCount || 0) > 0
                              ? "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                              : "border-neutral-200 text-neutral-700 hover:bg-neutral-50",
                          )}
                        >
                          {Number(activeConversation.unreadCount || 0) > 0
                            ? "Đánh dấu đã đọc"
                            : "Đánh dấu chưa đọc"}
                        </button>
                      </div>
                        <div className="flex items-center gap-1 text-neutral-600">
                          <InboxAction label="Chọn người phụ trách" onClick={focusAssigneeSelect}><UserPlus className="h-4 w-4" /></InboxAction>
                          <InboxAction label="Gắn hoặc gỡ nhãn" onClick={focusTagSection}><Tag className="h-4 w-4" /></InboxAction>
                          <InboxAction label="Đánh dấu LƯU Ý" active={activeConversation.tags?.some((item) => item.tag === "LƯU Ý")} onClick={() => void handleToggleImportantTag()}><Star className="h-4 w-4" /></InboxAction>
                          <InboxAction label={Number(activeConversation.unreadCount || 0) > 0 ? "Đánh dấu đã đọc" : "Đánh dấu chưa đọc"} active={Number(activeConversation.unreadCount || 0) > 0} onClick={() => void handleToggleReadState()}><Mail className="h-4 w-4" /></InboxAction>
                          <InboxAction label={activeConversation.status === "SPAM" ? "Bỏ đánh dấu Spam" : "Đánh dấu Spam nội bộ"} active={activeConversation.status === "SPAM"} onClick={() => void handleSpamConversation()}><AlertTriangle className="h-4 w-4" /></InboxAction>
                        </div>
                      </div>
                    </div>

                    <div ref={chatScrollRef} onScroll={event => {
                      const el = event.currentTarget;
                      followChat.current = el.scrollHeight - el.clientHeight - el.scrollTop < 64;
                    }} className="min-h-0 flex-1 overflow-y-auto bg-[#fbfbfa] px-4 py-3">
                      {loadingDetail ? (
                        <ChatSkeleton />
                      ) : (
                        <div className="space-y-1.5">

                          {isFacebookCommentConversation(activeConversation) ? (
                            <FacebookCommentSourceCard conversation={activeConversation} />
                          ) : null}

                          {activeConversation.messages?.length ? (
                            (() => {
                              const hasAdReferral = Boolean(
                                activeConversation.adId ||
                                  activeConversation.adPostId ||
                                  activeConversation.adTitle ||
                                  activeConversation.adBody ||
                                  activeConversation.adImageUrl ||
                                  activeConversation.referralSource,
                              );
                              const adSeenAtRaw = (activeConversation as any).adFirstSeenAt;
                              const adSeenAt = adSeenAtRaw ? new Date(adSeenAtRaw).getTime() : Number.NaN;
                              const messages = activeConversation.messages || [];
                              let adInserted = false;
                              const imageOnly = (m: OmniMessage) => m.type === "IMAGE" && !!m.attachmentUrl && !m.text?.trim();
                              const sameImageRun = (a: OmniMessage, b: OmniMessage) => imageOnly(a) && imageOnly(b) && a.direction === b.direction && (a as any).senderName === (b as any).senderName && conversationDate(a.sentAt) === conversationDate(b.sentAt) && Math.abs(new Date(b.sentAt || 0).getTime() - new Date(a.sentAt || 0).getTime()) <= 60000 && !(hasAdReferral && !Number.isNaN(adSeenAt) && new Date(a.sentAt || 0).getTime() < adSeenAt && new Date(b.sentAt || 0).getTime() >= adSeenAt);
                              let groupedUntil = -1;

                              return (
                                <>
                                  {messages.map((message, index) => {
                                    if (index <= groupedUntil) return null;
                                    const images: OmniMessage[] = [];
                                    if (imageOnly(message)) {
                                      for (let j = index + 1; j < messages.length && sameImageRun(messages[j - 1], messages[j]); j++) images.push(messages[j]);
                                      if (images.length) groupedUntil = index + images.length;
                                    }
                                    const messageAt = new Date(message.sentAt || 0).getTime();
                                    const shouldInsertAd =
                                      hasAdReferral &&
                                      !adInserted &&
                                      (Number.isNaN(adSeenAt) || messageAt >= adSeenAt);
                                    if (shouldInsertAd) adInserted = true;

                                    return (
                                      <React.Fragment key={message.id}>
                                        {(index === 0 || (conversationDate(message.sentAt) || "Hôm nay") !== (conversationDate(messages[index - 1].sentAt) || "Hôm nay")) && <div className="py-1 text-center text-[11px] text-neutral-400">{conversationDate(message.sentAt) || "Hôm nay"}</div>}
                                        {shouldInsertAd ? (
                                          <MetaAdReferralCard conversation={activeConversation} />
                                        ) : null}
                                        <MessageBubble
                                          message={message}
                                          groupedImages={images}
                                          avatar={customerAvatar(activeConversation)}
                                          name={customerName(activeConversation)}
                                        />
                                      </React.Fragment>
                                    );
                                  })}
                                  {hasAdReferral && !adInserted ? (
                                    <MetaAdReferralCard conversation={activeConversation} />
                                  ) : null}
                                </>
                              );
                            })()
                          ) : (
                            <div className="flex min-h-56 items-center justify-center text-center">
                              <div>
                                <MessageCircle className="mx-auto h-10 w-10 text-neutral-300" />
                                <p className="mt-3 font-bold text-neutral-700">
                                  Chưa có tin nhắn
                                </p>
                                <p className="text-sm text-neutral-500">
                                  Hội thoại đã được tạo nhưng chưa có lịch sử
                                  message.
                                </p>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="shrink-0 border-t border-neutral-200 bg-white p-2">
                      {isFacebookCommentConversation(activeConversation) ? (
                        <div className="mb-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3">
                          <p className="text-sm font-bold text-blue-900">Trả lời bình luận công khai</p>
                          <p className="mt-1 text-xs leading-5 text-blue-700">
                            Nội dung gửi ở đây sẽ xuất hiện ngay dưới bình luận của khách trên Facebook, không gửi vào Messenger.
                          </p>
                        </div>
                      ) : null}

                      <div
                        className="relative rounded-xl border border-neutral-200 bg-white p-2"
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) => {
                          event.preventDefault();
                          if (event.dataTransfer?.files?.length) {
                            void handleLocalChatAttachments(event.dataTransfer.files);
                          }
                        }}
                      >
                        {quickReplySuggestionsOpen ? (
                          <div className="absolute bottom-[calc(100%+10px)] left-0 right-0 z-40 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl">
                            <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
                              <div>
                                <p className="text-xs font-black uppercase tracking-[0.14em] text-neutral-400">
                                  {quickReplyPickerOpen ? "Danh sách gõ tắt" : "Gợi ý gõ tắt"}
                                </p>
                                <p className="mt-0.5 text-xs text-neutral-500">
                                  ↑ ↓ để chọn · Enter để dùng · Esc để đóng
                                </p>
                              </div>
                              <div className="flex items-center gap-2"><span className="text-xs text-neutral-500">{quickReplySuggestions.length} mẫu</span>{quickReplyPickerOpen && <button type="button" aria-label="Đóng danh sách" onClick={() => setQuickReplyPickerOpen(false)} className="rounded-md p-1 hover:bg-neutral-100"><X className="h-4 w-4" /></button>}</div>
                            </div>

                            {quickReplyPickerOpen && <div className="border-b border-neutral-100 p-2"><input autoFocus value={quickReplyPickerQuery} onChange={(e) => { setQuickReplyPickerQuery(e.target.value); setQuickReplyPickerLimit(30); setQuickReplySuggestionIndex(0); }} placeholder="Tìm mã hoặc nội dung gõ tắt..." className="w-full rounded-md border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-blue-500" onKeyDown={(e) => { if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return; if (e.key === "Escape") { e.preventDefault(); setQuickReplyPickerOpen(false); } else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setQuickReplySuggestionIndex(i => Math.max(0, Math.min(Math.min(quickReplySuggestions.length, quickReplyPickerLimit) - 1, i + (e.key === "ArrowDown" ? 1 : -1)))); } else if (e.key === "Enter") { e.preventDefault(); const item = quickReplySuggestions[quickReplySuggestionIndex]; if (item) chooseQuickReplySuggestion(item); } }} /></div>}
                            <div className="max-h-80 overflow-y-auto p-2">
                              {!quickReplySuggestions.length && <p className="p-3 text-sm text-neutral-500">Không tìm thấy mẫu phù hợp.</p>}
                              {quickReplySuggestions.slice(0, quickReplyPickerOpen ? quickReplyPickerLimit : 8).map((template, index) => {
                                const meta = parseQuickReplyImportMeta(
                                  template.category,
                                );
                                const selected =
                                  index === quickReplySuggestionIndex;

                                return (
                                  <button
                                    key={template.id}
                                    type="button"
                                    onMouseEnter={() =>
                                      setQuickReplySuggestionIndex(index)
                                    }
                                    onMouseDown={(event) =>
                                      event.preventDefault()
                                    }
                                    onClick={() =>
                                      chooseQuickReplySuggestion(template)
                                    }
                                    className={cx(
                                      "flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition",
                                      selected
                                        ? "bg-blue-50"
                                        : "hover:bg-neutral-50",
                                    )}
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-2">
                                        <span
                                          className={cx(
                                            "rounded-lg px-2 py-1 text-sm font-black",
                                            selected
                                              ? "bg-blue-600 text-white"
                                              : "bg-neutral-100 text-neutral-700",
                                          )}
                                        >
                                          /{template.title || "mẫu"}
                                        </span>
                                      </div>
                                      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-5 text-neutral-700">
                                        {template.content}
                                      </p>
                                    </div>

                                    {meta.imageUrls.length ? (
                                      <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100">
                                        <OmniThumbnail
                                          src={meta.imageUrls[0]}
                                          alt="Ảnh mẫu trả lời"
                                          className="h-full w-full object-cover"
                                        />
                                        {meta.imageUrls.length > 1 ? (
                                          <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-black text-white">
                                            +{meta.imageUrls.length - 1}
                                          </span>
                                        ) : null}
                                      </div>
                                    ) : null}
                                  </button>
                                );
                              })}
                              {quickReplyPickerOpen && quickReplySuggestions.length > quickReplyPickerLimit && <button type="button" className="w-full p-2 text-sm text-blue-600 hover:bg-blue-50" onClick={() => setQuickReplyPickerLimit(n => n + 30)}>Xem thêm mẫu</button>}
                            </div>
                          </div>
                        ) : null}

                        {appliedQuickReply && (
                          <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
                            <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-1 font-semibold text-blue-700">
                              <Sparkles className="h-3 w-3" /> /{appliedQuickReply.title.replace(/^\//, "")}
                              <button type="button" aria-label="Hủy gõ tắt" title="Hủy gõ tắt" onClick={cancelAppliedQuickReply} className="rounded p-0.5 hover:bg-blue-100"><X className="h-3.5 w-3.5" /></button>
                            </span>
                            {quickReplyIsPristine && <span className="text-neutral-400">Bấm Backspace để hủy</span>}
                          </div>
                        )}
                        <textarea
                          ref={composerInputRef}
                          defaultValue={draftValueRef.current}
                          onChange={(event) => {
                            // Text và ảnh là 2 phần độc lập của draft:
                            // xoá hết chữ không được xoá ảnh đã đính kèm.
                            const next = event.currentTarget.value;
                            draftValueRef.current = next;
                            resizeComposer();
                            // Native textarea paints immediately; only derived UI needs React.
                            const preview = next.trim().startsWith("/") || appliedQuickReply ? next : next.trim() ? "_" : "";
                            if (Boolean(draft.trim()) !== Boolean(next.trim())) setDraftPreview(preview);
                            else React.startTransition(() => setDraftPreview(preview));
                          }}
                          onCompositionStart={() => {
                            draftComposingRef.current = true;
                          }}
                          onCompositionEnd={() => {
                            draftComposingRef.current = false;
                          }}
                          onPaste={(event) => {
                            const files = Array.from(event.clipboardData?.files || []);
                            if (files.length) {
                              event.preventDefault();
                              void handleLocalChatAttachments(files);
                            }
                          }}
                          onKeyDown={(event) => {
                            const nativeEvent = event.nativeEvent as KeyboardEvent;
                            if (
                              draftComposingRef.current ||
                              nativeEvent.isComposing ||
                              nativeEvent.keyCode === 229
                            ) {
                              return;
                            }

                            if (event.key === "Backspace" && quickReplyIsPristine && !quickReplySuggestionsOpen && event.currentTarget.selectionStart === event.currentTarget.selectionEnd && event.currentTarget.selectionEnd === draftValueRef.current.length && draftValueRef.current === appliedQuickReply?.text) {
                              event.preventDefault();
                              cancelAppliedQuickReply();
                              return;
                            }

                            if (draftValueRef.current.trim().startsWith("/") && draft !== draftValueRef.current && event.key === "Enter" && !event.shiftKey) {
                              event.preventDefault();
                              const query = draftValueRef.current.trim().slice(1).trim().toLowerCase();
                              const exact = quickReplyTemplates.find(t => String(t.title || "").trim().toLowerCase().replace(/^\//, "") === query);
                              if (exact) chooseQuickReplySuggestion(exact);
                              else setDraftPreview(draftValueRef.current);
                              return;
                            }
                            if (quickReplySuggestionsOpen && (quickReplyPickerOpen || draft === draftValueRef.current)) {
                              if (event.key === "ArrowDown") {
                                event.preventDefault();
                                setQuickReplySuggestionIndex((current) =>
                                  Math.min(
                                    current + 1,
                                    quickReplySuggestions.length - 1,
                                  ),
                                );
                                return;
                              }

                              if (event.key === "ArrowUp") {
                                event.preventDefault();
                                setQuickReplySuggestionIndex((current) =>
                                  Math.max(current - 1, 0),
                                );
                                return;
                              }

                              if (
                                event.key === "Enter" &&
                                !event.shiftKey
                              ) {
                                event.preventDefault();
                                const selected =
                                  quickReplySuggestions[
                                    quickReplySuggestionIndex
                                  ];
                                if (selected) {
                                  chooseQuickReplySuggestion(selected);
                                }
                                return;
                              }

                              if (event.key === "Escape") {
                                event.preventDefault();
                                setDraft("");
                                setQuickReplySuggestionIndex(0);
                                return;
                              }
                            }

                            const keyTriggersExpansion =
                              event.key === " " ||
                              event.key === "Tab" ||
                              (event.key === "Enter" && !event.shiftKey);

                            if (keyTriggersExpansion) {
                              const typedShortcut = draftValueRef.current.trim().toLowerCase();
                              const matchedTemplate =
                                quickReplyTemplates.find(
                                  (item) =>
                                    String(item.title || "")
                                      .trim()
                                      .toLowerCase() === typedShortcut,
                                );

                              if (matchedTemplate) {
                                event.preventDefault();
                                applyQuickReplyTemplate(matchedTemplate);
                                return;
                              }
                            }

                            if (event.key === "Enter" && !event.shiftKey) {
                              event.preventDefault();
                              void handleSend();
                            }
                          }}
                          rows={2}
                          className="block w-full resize-none overflow-y-auto bg-transparent text-sm outline-none placeholder:text-neutral-400"
                          placeholder={
                            isFacebookCommentConversation(activeConversation)
                              ? "Nhập nội dung trả lời công khai... Enter để trả lời"
                              : "Nhập tin nhắn hoặc gõ / để tìm mẫu trả lời... Enter để gửi"
                          }
                        />

                        {draftImageUrls.length ? (
                          <div className="mb-3 flex max-h-28 flex-wrap gap-2 overflow-y-auto border-t border-neutral-100 pt-3">
                            {draftImageUrls.map((url, index) => (
                              <div
                                key={`${url}-${index}`}
                                className="group relative h-24 w-24 overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50"
                              >
                                <OmniThumbnail
                                  src={url}
                                  alt={`Ảnh đính kèm ${index + 1}`}
                                  className="h-full w-full object-cover"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDraftImageUrls((prev) =>
                                      prev.filter((_, itemIndex) => itemIndex !== index),
                                    )
                                  }
                                  className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white opacity-0 transition group-hover:opacity-100"
                                  title="Bỏ ảnh"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        ) : null}

                        <div className="flex items-center justify-between border-t border-neutral-100 pt-3">
                          {isFacebookCommentConversation(activeConversation) ? (
                            <span className="text-xs font-semibold text-neutral-500">Chế độ bình luận công khai · chỉ hỗ trợ chữ</span>
                          ) : (
                            <div className="flex items-center gap-1 text-neutral-500">
                              <button type="button" aria-expanded={quickReplyPickerOpen} onClick={() => { setQuickReplyPickerOpen(v => !v); setQuickReplyPickerQuery(""); setQuickReplyPickerLimit(30); setQuickReplySuggestionIndex(0); }} className={cx("inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold hover:bg-neutral-100", quickReplyPickerOpen && "bg-blue-50 text-blue-700")}><Sparkles className="h-4 w-4" /> Gõ tắt <ChevronDown className="h-3 w-3" /></button>
                              <input
                                ref={imageInputRef}
                                type="file"
                                accept="image/*"
                                multiple
                                className="hidden"
                                onChange={(event) =>
                                  void handleLocalChatAttachments(event.target.files, "image")
                                }
                              />
                              <input
                                ref={fileInputRef}
                                type="file"
                                multiple
                                className="hidden"
                                onChange={(event) =>
                                  void handleLocalChatAttachments(event.target.files, "file")
                                }
                              />
                              <button
                                type="button"
                                onClick={() => imageInputRef.current?.click()}
                                className="rounded-full p-2 hover:bg-neutral-100 disabled:opacity-40"
                                title="Gửi ảnh từ máy"
                              >
                                <ImageIcon className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="rounded-full p-2 hover:bg-neutral-100 disabled:opacity-40"
                                title="Gửi tệp từ máy"
                              >
                                <Paperclip className="h-4 w-4" />
                              </button>
                            </div>
                          )}

                          <button
                            onClick={() => void handleSend()}
                            disabled={!draft.trim() && !draftImageUrls.length}
                            className="inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Send className="h-4 w-4" />
                            {isFacebookCommentConversation(activeConversation)
                              ? "Trả lời bình luận"
                              : pendingSendCount > 0
                                ? `Gửi (${pendingSendCount} chờ)`
                                : "Gửi"}
                          </button>
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex h-full items-center justify-center text-center">
                    <div>
                      <MessageCircle className="mx-auto h-12 w-12 text-neutral-300" />
                      <p className="mt-4 text-lg font-bold">
                        Chọn một hội thoại
                      </p>
                      <p className="text-sm text-neutral-500">
                        Danh sách bên trái hiển thị khách từ Facebook Messenger.
                      </p>
                    </div>
                  </div>
                )}
              </section>

              <aside className="min-h-0 overflow-hidden rounded-[28px] border border-neutral-200 bg-white shadow-sm">
                {activeConversation ? (
                  <>
                    <div className="flex border-b border-neutral-200 px-5">
                      {[
                        { key: "info", label: "Thông tin" },
                        {
                          key: "orders",
                          label: `Đơn hàng${
                            (activeConversation.orders || []).length
                              ? ` (${(activeConversation.orders || []).length})`
                              : ""
                          }`,
                        },
                        { key: "notes", label: "Ghi chú" },
                      ].map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() =>
                            setRightPanelTab(
                              item.key as "info" | "orders" | "notes",
                            )
                          }
                          className={cx(
                            "border-b-2 px-3 py-5 text-sm font-bold",
                            rightPanelTab === item.key
                              ? "border-blue-600 text-blue-600"
                              : "border-transparent text-neutral-500 hover:text-neutral-800",
                          )}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>

                    <div className="h-[calc(100%-64px)] overflow-y-auto p-5">
                      {quickOrderSuccess ? (
                        <div className="mb-4 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">
                          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <p className="font-black">Tạo đơn nháp thành công</p>
                            <p className="mt-1 text-sm">{quickOrderSuccess}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setQuickOrderSuccess("")}
                            className="rounded-lg p-1 hover:bg-emerald-100"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ) : null}

                      {rightPanelTab === "info" ? (
                        <>
                      <div className="flex items-center gap-3">
                        <Avatar
                          src={customerAvatar(activeConversation)}
                          name={customerName(activeConversation)}
                          size="xl"
                        />
                        <div>
                          <h3 className="text-xl font-bold">
                            {customerName(activeConversation)}
                          </h3>
                          <span className="mt-1 inline-flex rounded-full bg-pink-50 px-2 py-1 text-xs font-bold text-pink-600">
                            Khách mới
                          </span>
                        </div>
                      </div>

                      <div className="mt-6 space-y-3 border-b border-neutral-200 pb-5">
                        <InfoRow
                          icon={<MessageCircle className="h-4 w-4" />}
                          label="Kênh"
                          value={channelLabel(activeConversation.channel)}
                        />
                        <InfoRow
                          icon={<ShieldCheck className="h-4 w-4" />}
                          label="Facebook Page"
                          value={getPageName(
                            metaConnection,
                            activeConversation,
                          )}
                        />
                        <InfoRow
                          icon={<Users className="h-4 w-4" />}
                          label="Page ID"
                          value={getPageId(metaConnection, activeConversation)}
                        />
                        <InfoRow
                          icon={<Phone className="h-4 w-4" />}
                          label="SĐT"
                          value={activeConversation.customer?.phone || "-"}
                        />
                        <InfoRow
                          icon={<Circle className="h-4 w-4" />}
                          label="Địa chỉ"
                          value={activeConversation.customer?.address || "-"}
                        />
                        <InfoRow
                          icon={<Clock3 className="h-4 w-4" />}
                          label="Lần tương tác"
                          value={formatDateTime(
                            activeConversation.lastMessageAt,
                          )}
                        />
                      </div>

                      <div id="omni-tag-section">
                      <Panel title="Nhãn">
                        <div className="flex flex-wrap gap-2">
                          {(activeConversation.tags || [])
                            .filter((tag) => !String(tag.tag || "").startsWith("__GENDER_"))
                            .map((tag) => (
                            <button
                              key={tag.id || tag.tag}
                              onClick={() => void handleRemoveTag(tag.tag)}
                              className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700"
                            >
                              {tag.tag}
                              <X className="h-3 w-3" />
                            </button>
                          ))}
                        </div>
                        {canViewConversationTags ? (
                          <>
                          <div className="mt-3 flex gap-2">
                            <input
                              id="omni-tag-input"
                              value={tagDraft}
                              onChange={(event) =>
                                setTagDraft(event.target.value)
                              }
                              onKeyDown={(event) => {
                                if (event.key === "Enter") void handleAddTag();
                              }}
                              className="min-w-0 flex-1 rounded-2xl border border-neutral-200 px-3 py-2 text-sm outline-none"
                              placeholder="Thêm nhãn..."
                            />
                            <button
                              type="button"
                              onClick={() => void handleAddTag()}
                              className="rounded-2xl bg-neutral-950 px-3 py-2 text-sm font-bold text-white"
                            >
                              Thêm
                            </button>
                          </div>
                          {tagTemplates.some((item) => item.isActive !== false) ? (
                            <div className="mt-3 border-t border-neutral-100 pt-3">
                              <div className="mb-2 flex items-center justify-between gap-2">
                                <span className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500">Gắn nhãn nhanh</span>
                                <button type="button" onClick={() => { setTagManagerSearch(""); setTagManagerOpen(true); }} className="text-[11px] font-semibold text-blue-600 hover:underline">Xem tất cả ({tagTemplates.filter((item) => item.isActive !== false).length})</button>
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                {tagTemplates
                                  .filter((item) => item.isActive !== false && String(item.name || "").trim())
                                  .sort((a, b) => {
                                    const priority = ["CHỐT", "CỬA HÀNG", "ĐÃ CK/CỌC", "đã tạo", "ĐỢI CHỐT", "ĐỢI CK", "ĐỔI HÀNG", "ĐỢI ĐỔI HÀNG", "ĐƠN NỘI", "HÀNG"];
                                    const ai = priority.findIndex((name) => name.toLocaleLowerCase("vi-VN") === String(a.name).toLocaleLowerCase("vi-VN"));
                                    const bi = priority.findIndex((name) => name.toLocaleLowerCase("vi-VN") === String(b.name).toLocaleLowerCase("vi-VN"));
                                    return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi) || String(a.name).localeCompare(String(b.name), "vi");
                                  })
                                  .slice(0, 10)
                                  .map((item) => {
                                    const name = String(item.name || "").trim();
                                    const selected = Boolean(activeConversation.tags?.some((tag) => tag.tag === name));
                                    return (
                                      <button
                                        key={item.id}
                                        type="button"
                                        aria-pressed={selected}
                                        title={name}
                                        onClick={() => void handleQuickTagToggle(name)}
                                        className={cx("flex min-w-0 items-center justify-between gap-1 rounded-lg border px-2 py-1.5 text-left text-[10px] font-semibold transition-colors", selected ? "border-blue-300 bg-blue-50 text-blue-700" : "border-neutral-200 text-neutral-600 hover:border-blue-300 hover:bg-blue-50")}
                                      >
                                        <span className="min-w-0 break-words">{name}</span>
                                        {selected ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : <Plus className="h-3 w-3 shrink-0 opacity-50" />}
                                      </button>
                                    );
                                  })}
                              </div>
                              <button type="button" onClick={() => { setTagManagerSearch(""); setTagManagerOpen(true); }} className="mt-2 flex w-full items-center justify-between rounded-xl border border-neutral-200 px-3 py-2 text-left text-xs font-semibold text-blue-700 hover:bg-blue-50">
                                <span>Mở danh sách toàn bộ nhãn</span><ChevronDown className="h-4 w-4" />
                              </button>
                              {tagManagerOpen ? (
                                <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/45 p-3 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setTagManagerOpen(false); }}>
                                  <div role="dialog" aria-modal="true" aria-label="Danh sách nhãn khách hàng" className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
                                    <div className="flex items-center justify-between border-b px-4 py-3">
                                      <div><h3 className="text-sm font-bold">Gắn nhãn khách hàng</h3><p className="text-[11px] text-neutral-500">Bấm nhãn để gắn hoặc bỏ, có thể chọn nhiều nhãn</p></div>
                                      <button type="button" onClick={() => setTagManagerOpen(false)} className="rounded-lg p-2 hover:bg-neutral-100" aria-label="Đóng danh sách nhãn"><X className="h-4 w-4" /></button>
                                    </div>
                                    <div className="border-b px-4 py-3"><div className="flex items-center gap-2 rounded-lg border border-neutral-200 px-3 py-2"><Search className="h-4 w-4 text-neutral-400" /><input autoFocus value={tagManagerSearch} onChange={(event) => setTagManagerSearch(event.target.value)} placeholder="Tìm nhãn..." className="w-full text-sm outline-none" /></div></div>
                                    <div className="min-h-0 flex-1 overflow-y-auto p-3">
                                      <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                                      {tagTemplates.filter((item) => item.isActive !== false).filter((item) => String(item.name || "").toLocaleLowerCase("vi-VN").includes(tagManagerSearch.trim().toLocaleLowerCase("vi-VN"))).sort((a,b) => String(a.name || "").localeCompare(String(b.name || ""), "vi")).map((item) => {
                                        const name = String(item.name || "").trim();
                                        if (!name) return null;
                                        const selected = Boolean(activeConversation.tags?.some((tag) => tag.tag === name));
                                        return <button key={item.id} type="button" onClick={() => void handleQuickTagToggle(name)} className={cx("flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs hover:border-blue-300", selected ? "border-blue-400 bg-blue-50 text-blue-700" : "border-neutral-100 hover:bg-neutral-50")}><span className="truncate">{name}</span>{selected ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : null}</button>;
                                      })}
                                      </div>
                                    </div>
                                    <div className="flex justify-end border-t px-4 py-3"><button type="button" onClick={() => setTagManagerOpen(false)} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white">Hoàn tất</button></div>
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                          </>
                        ) : null}
                      </Panel>
                      </div>

                      <Panel title="Người phụ trách">
                        <select
                          value={activeConversation.assigneeId || ""}
                          onChange={(event) =>
                            void handleAssign(event.target.value)
                          }
                          className="w-full rounded-2xl border border-neutral-200 bg-white px-3 py-2.5 text-sm font-semibold outline-none"
                        >
                          {assigneeOptions.map((item) => (
                            <option
                              key={item.id || "none-right"}
                              value={item.id}
                            >
                              {item.name}
                            </option>
                          ))}
                        </select>
                      </Panel>

                      </>
                      ) : rightPanelTab === "orders" ? (
                        <>
                          <div className="mb-4 flex items-center justify-between gap-3">
                            <div>
                              <h3 className="text-lg font-black">
                                Lịch sử đơn hàng
                              </h3>
                              <p className="mt-1 text-xs text-neutral-500">
                                Ưu tiên đơn liên kết trực tiếp với hội thoại; đơn cũ chỉ được ghép khi SĐT khớp chính xác.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void loadCustomerOrderHistory()}
                              className="rounded-xl border border-neutral-200 px-3 py-2 text-xs font-bold hover:bg-neutral-50"
                            >
                              Làm mới
                            </button>
                          </div>

                          {loadingCustomerOrders ? (
                            <div className="flex items-center justify-center gap-2 rounded-2xl bg-neutral-50 p-5 text-sm font-bold text-neutral-500">
                              <Loader2 className="h-4 w-4 animate-spin" />
                              Đang tải lịch sử đơn...
                            </div>
                          ) : customerOrderHistory.length ? (
                            <div className="space-y-3">
                              {customerOrderHistory.map((order) => (
                                <div
                                  key={order.id}
                                  className="rounded-2xl border border-neutral-200 bg-neutral-50 p-3"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <p className="truncate font-black text-neutral-900">
                                        {order.orderCode}
                                      </p>
                                      <p className="mt-1 text-xs text-neutral-500">
                                        {formatDateTime(order.createdAt)}
                                      </p>
                                    </div>
                                    <span
                                      className={cx(
                                        "shrink-0 rounded-full px-2 py-1 text-[11px] font-bold",
                                        order.status === "NEW"
                                          ? "bg-amber-100 text-amber-700"
                                          : order.status === "CANCELLED"
                                            ? "bg-red-100 text-red-700"
                                            : "bg-emerald-100 text-emerald-700",
                                      )}
                                    >
                                      {order.status === "NEW"
                                        ? "Đơn nháp"
                                        : order.status === "CANCELLED"
                                          ? "Đã huỷ"
                                          : order.status || "—"}
                                    </span>
                                  </div>

                                  <p className="mt-2 line-clamp-2 text-xs text-neutral-500">
                                    {[
                                      order.shippingAddressLine1,
                                      order.shippingWard,
                                      order.shippingDistrict,
                                      order.shippingProvince,
                                    ]
                                      .filter(Boolean)
                                      .join(", ") || "Chưa có địa chỉ"}
                                  </p>

                                  <div className="mt-2 flex items-center justify-between gap-3">
                                    <span className="text-sm font-black">
                                      {formatCurrency(
                                        Number(order.finalAmount || 0),
                                      )}
                                    </span>
                                    <span className="text-xs font-semibold text-neutral-500">
                                      {Array.isArray(order.items)
                                        ? `${order.items.reduce(
                                            (sum, item) =>
                                              sum + Number(item.qty || 0),
                                            0,
                                          )} sản phẩm`
                                        : ""}
                                    </span>
                                  </div>

                                  {order.trackingCode ? (
                                    <div className="mt-3 rounded-xl border border-blue-100 bg-blue-50 px-3 py-2">
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="min-w-0">
                                          <p className="text-[10px] font-black uppercase tracking-wide text-blue-600">
                                            {String(order.carrier || "")
                                              .toUpperCase()
                                              .includes("GHN")
                                              ? "Mã đơn GHN"
                                              : "Mã vận đơn"}
                                          </p>
                                          <p className="mt-0.5 break-all font-mono text-xs font-black text-blue-900">
                                            {order.trackingCode}
                                          </p>
                                          {order.shippingStatus ? (
                                            <p className="mt-0.5 text-[10px] font-semibold text-blue-700">
                                              {order.shippingStatus}
                                            </p>
                                          ) : null}
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void navigator.clipboard
                                              ?.writeText(String(order.trackingCode || ""))
                                              .catch(() => undefined)
                                          }
                                          className="shrink-0 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-[11px] font-black text-blue-700 hover:bg-blue-100"
                                          title="Sao chép mã vận đơn"
                                        >
                                          Sao chép
                                        </button>
                                      </div>
                                    </div>
                                  ) : null}

                                  <div className="mt-3 flex flex-wrap gap-2">
                                    <a
                                      href={`/orders/${order.id}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="rounded-xl border border-neutral-200 bg-white px-3 py-1.5 text-xs font-bold"
                                    >
                                      Mở đơn
                                    </a>
                                    {order.status === "NEW" ? (
                                      <>
                                        <button
                                          onClick={() =>
                                            void handleCancelQuickOrder(order.id)
                                          }
                                          className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-700"
                                        >
                                          Huỷ
                                        </button>
                                        <button
                                          onClick={() =>
                                            void handleDeleteQuickOrder(order.id)
                                          }
                                          className="rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700"
                                        >
                                          Xoá
                                        </button>
                                      </>
                                    ) : null}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="rounded-2xl bg-neutral-50 p-5 text-center text-sm text-neutral-500">
                              Chưa tìm thấy đơn hàng nào của khách này.
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          <Panel title="Ghi chú nội bộ">
                            <div className="mb-3 flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-neutral-500">
                                Mẫu ghi chú dùng chung
                              </span>
                              {canManageOmniSettings ? (
                                <button
                                  type="button"
                                  onClick={() => openWorkspace("noteSettings")}
                                  className="rounded-xl border border-neutral-200 px-2.5 py-1.5 text-xs font-bold"
                                >
                                  Cài đặt ghi chú
                                </button>
                              ) : null}
                            </div>
                            {noteTemplates.length ? (
                              <div className="mb-3 flex flex-wrap gap-2">
                                {noteTemplates.map((template) => (
                                  <button
                                    key={template.id}
                                    type="button"
                                    onClick={() =>
                                      void handleApplyNoteTemplate(template)
                                    }
                                    className="rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-bold text-neutral-700 hover:bg-neutral-50"
                                  >
                                    {template.name}
                                  </button>
                                ))}
                              </div>
                            ) : null}
                            <textarea
                              value={noteDraft}
                              onChange={(event) =>
                                setNoteDraft(event.target.value)
                              }
                              rows={4}
                              className="w-full resize-none rounded-2xl border border-neutral-200 p-3 text-sm outline-none placeholder:text-neutral-400"
                              placeholder="Nhập ghi chú nội bộ..."
                            />
                            <div className="mt-2 text-right">
                              <button
                                onClick={() => void handleAddNote()}
                                className="rounded-2xl bg-neutral-950 px-4 py-2 text-sm font-bold text-white"
                              >
                                Lưu
                              </button>
                            </div>
                            <div className="mt-4 space-y-2">
                              {(activeConversation.notes || []).map((note) => (
                                <div
                                  key={note.id}
                                  className="rounded-2xl bg-neutral-50 p-3"
                                >
                                  <p className="text-sm text-neutral-700">
                                    {note.note}
                                  </p>
                                  <div className="mt-2 flex items-center justify-between gap-2">
                                    <p className="text-xs text-neutral-400">
                                      {note.staffName || "-"} ·{" "}
                                      {formatDateTime(note.createdAt)}
                                    </p>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => void handleEditNote(note.id, note.note)}
                                        className="rounded-lg px-2 py-1 text-xs font-bold text-blue-600 hover:bg-blue-50"
                                      >
                                        Sửa
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleDeleteNote(note.id)}
                                        className="rounded-lg px-2 py-1 text-xs font-bold text-red-600 hover:bg-red-50"
                                      >
                                        Xóa
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </Panel>
                        </>
                      )}

                      {rightPanelTab === "info" && quickOrderOpen ? (
                        <QuickOrderForm
                          conversation={activeConversation}
                          products={orderProducts}
                          branchId={activeConversation.branchId || activeBranchId || ""}
                          branchOptions={quickOrderBranchOptions}
                          saving={quickOrderSaving}
                          onCancel={() => setQuickOrderOpen(false)}
                          onSaving={setQuickOrderSaving}
                          onCreated={handleQuickOrderCreated}
                          onError={setError}
                        />
                      ) : rightPanelTab === "info" ? (
                        <button onClick={() => setQuickOrderOpen(true)} className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 py-3 text-sm font-bold text-white hover:bg-blue-700">
                          <ShoppingBag className="h-4 w-4" />
                          Chốt đơn nhanh
                        </button>
                      ) : null}

                      <button
                        onClick={handleCloseConversation}
                        className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-neutral-200 px-4 py-3 text-sm font-bold text-neutral-700 hover:bg-neutral-50"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        Đánh dấu đã xử lý
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex h-full items-center justify-center p-8 text-center text-sm text-neutral-500">
                    Chọn hội thoại để xem thông tin khách.
                  </div>
                )}
              </aside>
            </section>
          ) : workspace === "posts" ? (
            <FacebookPostsPanel />
          ) : (
            <WorkspacePanel
              workspace={workspace}
              conversations={visibleConversations}
              quickReplies={quickReplyTemplates.length ? quickReplyTemplates.map((item) => item.content) : QUICK_REPLIES}
              assignees={assigneeOptions}
              selectedSummary={selectedSummary}
              connectionStatus={metaConnection}
              connectionLoading={loadingConnection}
              onSyncConnection={() => void handleSyncMetaConnection()}
              onReloadConnection={() => void loadMetaConnection()}
              onOpenInbox={() => openWorkspace("inbox")}
              noteTemplates={noteTemplates}
          tagTemplates={tagTemplates}
          newTagTemplateName={newTagTemplateName}
          onNewTagTemplateNameChange={setNewTagTemplateName}
          onCreateTagTemplate={handleCreateTagTemplate}
          onRenameTagTemplate={handleRenameTagTemplate}
          onDeleteTagTemplate={handleDeleteTagTemplate}
              quickReplyTemplates={quickReplyTemplates}
              newQuickReplyShortcut={newQuickReplyShortcut}
              onNewQuickReplyShortcutChange={setNewQuickReplyShortcut}
              newQuickReply={newQuickReply}
              onNewQuickReplyChange={setNewQuickReply}
              newQuickReplyImageUrls={newQuickReplyImageUrls}
              onNewQuickReplyImageUrlsChange={setNewQuickReplyImageUrls}
              uploadingQuickReplyImages={uploadingQuickReplyImages}
              onUploadQuickReplyImages={(files) =>
                void handleUploadQuickReplyImages(files)
              }
              onCreateQuickReply={handleCreateQuickReply}
              onEditQuickReply={handleEditQuickReply}
              onAddImagesToQuickReply={(template, files) =>
                void handleAddImagesToQuickReply(template, files)
              }
              uploadingQuickReplyTemplateId={uploadingQuickReplyTemplateId}
              onDeleteQuickReply={handleDeleteQuickReply}
              onDeleteAllQuickReplies={() => void handleDeleteAllQuickReplies()}
              deletingAllQuickReplies={deletingAllQuickReplies}
              quickReplySearch={quickReplySearch}
              onQuickReplySearchChange={setQuickReplySearch}
              onImportQuickReplyExcel={(file) => void handleImportQuickReplyExcel(file)}
              onDownloadQuickReplyTemplate={handleDownloadQuickReplyTemplate}
              importingQuickReplies={importingQuickReplies}
              quickReplyImportResult={quickReplyImportResult}
              assignmentSettings={assignmentSettings}
              savedAssignmentSettings={savedAssignmentSettings}
              activeBranchId={activeBranchId}
              assignmentHistory={assignmentHistory}
              assignmentReport={assignmentReport}
              assignmentReportLoading={assignmentReportLoading}
              assignmentReportDays={assignmentReportDays}
              onLoadAssignmentReport={(days) => void loadAssignmentReport(days)}
              staffOptions={staffOptions}
              savingAssignment={savingAssignment}
              assignmentSaveState={assignmentSaveState}
              assignmentSavedAt={assignmentSavedAt}
              canManageOmniSettings={canManageOmniSettings}
              canCreateQuickReplies={canCreateQuickReplies}
              canEditQuickReplies={canEditQuickReplies}
              canDeleteQuickReplies={canDeleteQuickReplies}
              canDeleteAllQuickReplies={canDeleteAllQuickReplies}
              canImportQuickReplies={canImportQuickReplies}
              canManageAssignmentSettings={canManageAssignmentSettings}
              canManageConversationTags={canViewConversationTags}
              onAssignmentChange={setAssignmentSettings}
              onSaveAssignment={() => void handleSaveAssignmentSettings()}
              newNoteTemplateName={newNoteTemplateName}
              onNewNoteTemplateNameChange={setNewNoteTemplateName}
              onCreateNoteTemplate={() => void handleCreateNoteTemplate()}
              onRenameNoteTemplate={(template) =>
                void handleRenameNoteTemplate(template)
              }
              onDeleteNoteTemplate={(template) =>
                void handleDeleteNoteTemplate(template)
              }
            />
          )}
        </main>
      </div>

      {editingQuickReply ? (
        <div
          className="fixed inset-0 z-[210] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Sửa mẫu trả lời nhanh"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !savingQuickReplyEdit
            ) {
              if (!uploadingQuickReplyEditImages) {
                setEditingQuickReply(null);
              }
            }
          }}
        >
          <div className="w-full max-w-2xl overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-neutral-200 px-6 py-5">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.18em] text-neutral-400">
                  Mẫu trả lời nhanh
                </p>
                <h3 className="mt-1 text-xl font-black text-neutral-950">
                  Sửa từ viết tắt
                </h3>
                <p className="mt-1 text-sm text-neutral-500">
                  Cập nhật từ gõ tắt và cụm từ sẽ tự động thay thế trong khung chat.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingQuickReply(null)}
                disabled={savingQuickReplyEdit}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 text-neutral-500 hover:bg-neutral-50 disabled:opacity-50"
                aria-label="Đóng"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 px-6 py-6">
              <label className="block">
                <span className="mb-2 block text-sm font-black text-neutral-800">
                  Từ viết tắt hiện tại
                </span>
                <input
                  autoFocus
                  value={editingQuickReplyShortcut}
                  onChange={(event) =>
                    setEditingQuickReplyShortcut(event.target.value)
                  }
                  placeholder="Ví dụ: qddh"
                  className="h-12 w-full rounded-2xl border border-neutral-200 px-4 text-sm font-bold outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-50"
                />
                <span className="mt-2 block text-xs text-neutral-500">
                  Nhân viên gõ cụm này trong ô chat để gọi mẫu.
                </span>
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-black text-neutral-800">
                  Cụm từ thay thế khi gõ tắt
                </span>
                <textarea
                  value={editingQuickReplyContent}
                  onChange={(event) =>
                    setEditingQuickReplyContent(event.target.value)
                  }
                  placeholder="Nhập nội dung đầy đủ sẽ thay thế từ gõ tắt..."
                  className="min-h-40 w-full resize-y rounded-2xl border border-neutral-200 px-4 py-3 text-sm leading-6 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-50"
                />
                <span className="mt-2 block text-xs text-neutral-500">
                  Nội dung này sẽ được đưa vào khung soạn khi chọn hoặc gõ đúng từ viết tắt.
                </span>
              </label>

              <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-black text-neutral-800">
                      Ảnh đính kèm
                    </p>
                    <p className="mt-1 text-xs text-neutral-500">
                      {editingQuickReplyImageUrls.length}/8 ảnh · Ảnh 1 được gửi trước. Dùng mũi tên để đổi vị trí.
                    </p>
                  </div>

                  <label
                    className={cx(
                      "cursor-pointer rounded-xl bg-blue-600 px-4 py-2 text-xs font-black text-white hover:bg-blue-500",
                      (uploadingQuickReplyEditImages ||
                        editingQuickReplyImageUrls.length >= 8) &&
                        "pointer-events-none opacity-50",
                    )}
                  >
                    {uploadingQuickReplyEditImages
                      ? "Đang upload..."
                      : "Thêm ảnh"}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      disabled={
                        uploadingQuickReplyEditImages ||
                        editingQuickReplyImageUrls.length >= 8
                      }
                      onChange={(event) => {
                        void handleUploadQuickReplyEditImages(
                          event.target.files,
                        );
                        event.currentTarget.value = "";
                      }}
                    />
                  </label>
                </div>

                {editingQuickReplyImageUrls.length ? (
                  <div className="mt-4 grid grid-cols-4 gap-3 sm:grid-cols-6">
                    {editingQuickReplyImageUrls.map((url, index) => (
                      <div
                        key={`${url}-${index}`}
                        className="group relative aspect-square overflow-hidden rounded-xl border border-neutral-200 bg-white"
                      >
                        <OmniThumbnail
                          src={url}
                          alt={`Ảnh đính kèm ${index + 1}`}
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute left-1 top-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {index + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingQuickReplyImageUrls((prev) =>
                              prev.filter((_, itemIndex) => itemIndex !== index),
                            )
                          }
                          className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/75 text-white"
                          aria-label={`Xoá ảnh ${index + 1}`}
                          title="Xoá ảnh khỏi mẫu"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        <div className="absolute inset-x-1 bottom-1 flex justify-between gap-1">
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => setEditingQuickReplyImageUrls((prev) => {
                              if (index <= 0 || index >= prev.length) return prev;
                              const next = [...prev];
                              [next[index - 1], next[index]] = [next[index], next[index - 1]];
                              return next;
                            })}
                            className="flex h-7 flex-1 items-center justify-center rounded-md bg-black/75 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-30"
                            aria-label={`Đưa ảnh ${index + 1} lên trước`}
                            title="Chuyển lên trước"
                          >
                            ←
                          </button>
                          <button
                            type="button"
                            disabled={index === editingQuickReplyImageUrls.length - 1}
                            onClick={() => setEditingQuickReplyImageUrls((prev) => {
                              if (index < 0 || index >= prev.length - 1) return prev;
                              const next = [...prev];
                              [next[index], next[index + 1]] = [next[index + 1], next[index]];
                              return next;
                            })}
                            className="flex h-7 flex-1 items-center justify-center rounded-md bg-black/75 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-30"
                            aria-label={`Đưa ảnh ${index + 1} ra sau`}
                            title="Chuyển ra sau"
                          >
                            →
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-4 rounded-xl border border-dashed border-neutral-300 bg-white px-4 py-5 text-center text-xs text-neutral-500">
                    Mẫu này chưa có ảnh. Bấm Thêm ảnh để chọn ảnh từ máy.
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-neutral-200 bg-neutral-50 px-6 py-4">
              <button
                type="button"
                onClick={() => setEditingQuickReply(null)}
                disabled={savingQuickReplyEdit}
                className="rounded-2xl border border-neutral-200 bg-white px-5 py-2.5 text-sm font-black text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
              >
                Huỷ
              </button>
              <button
                type="button"
                onClick={() => void handleSaveQuickReplyEdit()}
                disabled={
                  savingQuickReplyEdit ||
                  uploadingQuickReplyEditImages ||
                  !editingQuickReplyShortcut.trim() ||
                  !editingQuickReplyContent.trim()
                }
                className="rounded-2xl bg-neutral-950 px-5 py-2.5 text-sm font-black text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {savingQuickReplyEdit ? "Đang lưu..." : "Lưu thay đổi"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {imagePreview ? (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Xem ảnh"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setImagePreview(null);
          }}
        >
          <div className="relative flex max-h-[94vh] max-w-[96vw] items-center justify-center">
            <button
              type="button"
              onClick={() => setImagePreview(null)}
              className="absolute right-2 top-2 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/65 text-white shadow-lg hover:bg-black"
              aria-label="Đóng ảnh"
              title="Đóng"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={imagePreview.src}
              alt={imagePreview.alt}
              className="max-h-[94vh] max-w-[96vw] rounded-2xl bg-black object-contain shadow-2xl"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}


function quickOrderNormalizeSpaces(value?: string | null) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function quickOrderRemoveVietnameseTones(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

function quickOrderNormalizeAddressToken(value?: string | null) {
  return quickOrderRemoveVietnameseTones(String(value || ""))
    .toLowerCase()
    .replace(/[,.;|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function quickOrderStripProvincePrefix(value?: string | null) {
  return quickOrderNormalizeAddressToken(value)
    .replace(/^(tinh|thanh pho|tp)\s+/, "")
    .trim();
}

function quickOrderStripDistrictPrefix(value?: string | null) {
  return quickOrderNormalizeAddressToken(value)
    .replace(/^(quan|huyen|thi xa|thanh pho|tp)\s+/, "")
    .trim();
}

function quickOrderStripWardPrefix(value?: string | null) {
  return quickOrderNormalizeAddressToken(value)
    .replace(/^(xa|phuong|thi tran)\s+/, "")
    .trim();
}

function quickOrderExtractPhone(raw: string) {
  const match = String(raw || "").match(/(?:\+?84|0)[\d.\s-]{8,14}\d/);
  if (!match) return { phone: "", cleaned: raw };
  const digits = match[0].replace(/\D/g, "").replace(/^84/, "0");
  return {
    phone: digits,
    cleaned: raw.replace(match[0], " ").replace(/\s+/g, " ").trim(),
  };
}

function quickOrderExtractRecipientName(raw: string) {
  const normalized = String(raw || "").trim();
  if (!normalized) return { recipientName: "", cleaned: raw };

  for (const splitter of [" - ", " – ", "\n", ",", ";", "|"]) {
    if (!normalized.includes(splitter)) continue;
    const [first, ...rest] = normalized.split(splitter);
    const firstPart = first.trim();
    if (
      firstPart &&
      !/\d/.test(firstPart) &&
      firstPart.length <= 50 &&
      firstPart.split(/\s+/).length <= 7
    ) {
      return {
        recipientName: firstPart,
        cleaned: rest.join(splitter).trim(),
      };
    }
  }

  return { recipientName: "", cleaned: raw };
}

function quickOrderParseSmartAddress(raw: string) {
  let working = String(raw || "").trim();
  const phoneResult = quickOrderExtractPhone(working);
  working = phoneResult.cleaned;
  const nameResult = quickOrderExtractRecipientName(working);
  working = nameResult.cleaned;

  return {
    recipientName: nameResult.recipientName,
    phone: phoneResult.phone,
    addressText: quickOrderNormalizeSpaces(
      working
        .replace(
          /\b(sdt|số điện thoại|so dien thoai|điện thoại|dien thoai|phone)\b[:\-]?\s*/gi,
          " ",
        )
        .replace(
          /\b(người nhận|nguoi nhan|tên|ten|khách hàng|khach hang)\b[:\-]?\s*/gi,
          " ",
        ),
    ),
  };
}

function quickOrderFindProvince(
  raw: string,
  options: ProvinceItem[],
): ProvinceItem | null {
  const token = quickOrderNormalizeAddressToken(raw);
  return (
    options
      .map((item) => ({
        item,
        keys: [
          quickOrderNormalizeAddressToken(item.name),
          quickOrderStripProvincePrefix(item.name),
        ].filter(Boolean),
      }))
      .sort((a, b) => Math.max(...b.keys.map((k) => k.length)) - Math.max(...a.keys.map((k) => k.length)))
      .find((row) => row.keys.some((key) => token.includes(key)))?.item || null
  );
}

function quickOrderFindDistrict(
  raw: string,
  options: DistrictItem[],
): DistrictItem | null {
  const token = quickOrderNormalizeAddressToken(raw);
  return (
    options
      .map((item) => ({
        item,
        keys: [
          quickOrderNormalizeAddressToken(item.name),
          quickOrderStripDistrictPrefix(item.name),
        ].filter(Boolean),
      }))
      .sort((a, b) => Math.max(...b.keys.map((k) => k.length)) - Math.max(...a.keys.map((k) => k.length)))
      .find((row) => row.keys.some((key) => token.includes(key)))?.item || null
  );
}

function quickOrderFindWard(
  raw: string,
  options: WardItem[],
): WardItem | null {
  const token = quickOrderNormalizeAddressToken(raw);
  return (
    options
      .map((item) => ({
        item,
        keys: [
          quickOrderNormalizeAddressToken(item.name),
          quickOrderStripWardPrefix(item.name),
        ].filter(Boolean),
      }))
      .sort((a, b) => Math.max(...b.keys.map((k) => k.length)) - Math.max(...a.keys.map((k) => k.length)))
      .find((row) => row.keys.some((key) => token.includes(key)))?.item || null
  );
}

function quickOrderRemoveAddressParts(raw: string, parts: string[]) {
  let result = String(raw || "");
  for (const part of parts.filter(Boolean)) {
    const escaped = part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    result = result.replace(new RegExp(escaped, "ig"), " ");
  }
  return result
    .replace(/\b(tỉnh|thành phố|tp|quận|huyện|thị xã|xã|phường|thị trấn)\b/gi, " ")
    .replace(/\s+/g, " ")
    .replace(/\s*,\s*/g, ", ")
    .replace(/^,\s*|,\s*$/g, "")
    .trim();
}

function QuickOrderForm({
  conversation,
  products,
  branchId,
  branchOptions,
  saving,
  onCancel,
  onSaving,
  onCreated,
  onError,
}: {
  conversation: OmniConversation;
  products: OrderProduct[];
  branchId: string;
  branchOptions: BranchOption[];
  saving: boolean;
  onCancel: () => void;
  onSaving: (value: boolean) => void;
  onCreated: (order: OmniQuickOrder) => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const defaultBranchId =
    branchId || (branchOptions.length === 1 ? branchOptions[0].id : "");
  const [selectedBranchId, setSelectedBranchId] = useState(defaultBranchId);
  const [customerNameValue, setCustomerNameValue] = useState(customerName(conversation));
  const [phone, setPhone] = useState(conversation.customer?.phone || "");
  const [address, setAddress] = useState(conversation.customer?.address || "");
  const [smartAddressInput, setSmartAddressInput] = useState("");
  const [smartAddressHint, setSmartAddressHint] = useState("");
  const [smartAddressLoading, setSmartAddressLoading] = useState(false);
  const [provinceOptions, setProvinceOptions] = useState<ProvinceItem[]>([]);
  const [districtOptions, setDistrictOptions] = useState<DistrictItem[]>([]);
  const [wardOptions, setWardOptions] = useState<WardItem[]>([]);
  const [province, setProvince] = useState("");
  const [district, setDistrict] = useState("");
  const [ward, setWard] = useState("");
  const [addressLine2, setAddressLine2] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [ghnDistrictId, setGhnDistrictId] = useState<number | undefined>();
  const [ghnWardCode, setGhnWardCode] = useState<string | undefined>();
  const [note, setNote] = useState("");
  const [searchValue, setSearchValue] = useState("");
  const [items, setItems] = useState<Array<{ variantId: string; qty: number; label: string }>>([]);

  useEffect(() => {
    if (branchId) {
      setSelectedBranchId(branchId);
      return;
    }
    if (!selectedBranchId && branchOptions.length === 1) {
      setSelectedBranchId(branchOptions[0].id);
    }
  }, [branchId, branchOptions, selectedBranchId]);

  useEffect(() => {
    void getProvinces()
      .then((rows) => setProvinceOptions(Array.isArray(rows) ? rows : []))
      .catch(() => setProvinceOptions([]));
  }, []);

  const applySmartAddress = async (rawValue: string) => {
    const raw = String(rawValue || "").trim();
    setSmartAddressInput(raw);
    if (!raw) {
      setSmartAddressHint("");
      return;
    }

    setSmartAddressLoading(true);
    setSmartAddressHint("");
    onError("");

    try {
      const parsed = quickOrderParseSmartAddress(raw);
      if (parsed.recipientName) setCustomerNameValue(parsed.recipientName);
      if (parsed.phone) setPhone(parsed.phone);

      const addressText = parsed.addressText || raw;
      const matchedProvince = quickOrderFindProvince(
        addressText,
        provinceOptions,
      );

      if (!matchedProvince?.id) {
        setAddress(addressText);
        setProvince("");
        setDistrict("");
        setWard("");
        setGhnDistrictId(undefined);
        setGhnWardCode(undefined);
        setSmartAddressHint(
          "Đã lấy tên/SĐT nhưng chưa nhận ra tỉnh thành. Hãy chọn lại bên dưới.",
        );
        return;
      }

      setProvince(matchedProvince.name);
      const districts = await getDistricts(matchedProvince.id);
      setDistrictOptions(Array.isArray(districts) ? districts : []);

      const matchedDistrict = quickOrderFindDistrict(addressText, districts);
      if (!matchedDistrict?.id) {
        setAddress(addressText);
        setDistrict("");
        setWard("");
        setGhnDistrictId(undefined);
        setGhnWardCode(undefined);
        setSmartAddressHint(
          "Đã nhận ra tỉnh thành nhưng chưa chắc quận huyện. Hãy chọn lại bên dưới.",
        );
        return;
      }

      setDistrict(matchedDistrict.name);
      const wards = await getWards(matchedDistrict.id);
      setWardOptions(Array.isArray(wards) ? wards : []);

      const matchedWard = quickOrderFindWard(addressText, wards);
      setWard(matchedWard?.name || "");

      const detailAddress =
        quickOrderRemoveAddressParts(addressText, [
          matchedProvince.name,
          matchedDistrict.name,
          matchedWard?.name || "",
        ]) || addressText;
      setAddress(detailAddress);

      let resolved: any = null;
      if (matchedWard?.name) {
        resolved = await resolveGhnAddress({
          province: matchedProvince.name,
          district: matchedDistrict.name,
          ward: matchedWard.name,
        });
      }

      setGhnDistrictId(
        Number(resolved?.districtId || 0) || undefined,
      );
      setGhnWardCode(
        String(resolved?.wardCode || "").trim() || undefined,
      );

      setSmartAddressHint(
        matchedWard?.name && resolved?.districtId && resolved?.wardCode
          ? "Đã tách tên, SĐT, địa chỉ và map đủ mã GHN."
          : matchedWard?.name
            ? "Đã tách tỉnh/huyện/xã nhưng chưa map được mã GHN. Hãy kiểm tra lại."
            : "Đã nhận ra tỉnh/huyện nhưng chưa chắc phường/xã.",
      );
    } catch (error) {
      setSmartAddressHint(
        error instanceof Error
          ? error.message
          : "Không phân tích được địa chỉ.",
      );
    } finally {
      setSmartAddressLoading(false);
    }
  };

  const handleProvinceChange = async (value: string) => {
    setProvince(value);
    setDistrict("");
    setWard("");
    setGhnDistrictId(undefined);
    setGhnWardCode(undefined);
    const item = provinceOptions.find((row) => row.name === value);
    if (!item?.id) {
      setDistrictOptions([]);
      setWardOptions([]);
      return;
    }
    const rows = await getDistricts(item.id);
    setDistrictOptions(Array.isArray(rows) ? rows : []);
    setWardOptions([]);
  };

  const handleDistrictChange = async (value: string) => {
    setDistrict(value);
    setWard("");
    setGhnDistrictId(undefined);
    setGhnWardCode(undefined);
    const item = districtOptions.find((row) => row.name === value);
    if (!item?.id) {
      setWardOptions([]);
      return;
    }
    const rows = await getWards(item.id);
    setWardOptions(Array.isArray(rows) ? rows : []);
  };

  const handleWardChange = async (value: string) => {
    setWard(value);
    setGhnDistrictId(undefined);
    setGhnWardCode(undefined);
    if (!province || !district || !value) return;
    try {
      const resolved = await resolveGhnAddress({
        province,
        district,
        ward: value,
      });
      setGhnDistrictId(
        Number(resolved?.districtId || 0) || undefined,
      );
      setGhnWardCode(
        String(resolved?.wardCode || "").trim() || undefined,
      );
      setSmartAddressHint(
        resolved?.districtId && resolved?.wardCode
          ? "Địa chỉ đã có đủ mã GHN."
          : "Chưa map được mã GHN, hãy kiểm tra lại địa chỉ.",
      );
    } catch {
      setSmartAddressHint(
        "Chưa map được mã GHN, hãy kiểm tra lại địa chỉ.",
      );
    }
  };

  const variants = useMemo(() => products.flatMap((product) => product.variants.map((variant) => ({
    ...variant,
    label: `${variant.sku} · ${product.name}${variant.color || variant.size ? ` · ${[variant.color, variant.size].filter(Boolean).join(" / ")}` : ""}`,
  }))), [products]);
  const filtered = useMemo(() => {
    const q = searchValue.trim().toLocaleLowerCase("vi-VN");
    if (!q) return variants.slice(0, 12);
    return variants.filter((item) => item.label.toLocaleLowerCase("vi-VN").includes(q)).slice(0, 12);
  }, [searchValue, variants]);

  const addItem = (variantId: string, label: string) => {
    setItems((prev) => {
      const existed = prev.find((item) => item.variantId === variantId);
      if (existed) return prev.map((item) => item.variantId === variantId ? { ...item, qty: item.qty + 1 } : item);
      return [...prev, { variantId, qty: 1, label }];
    });
    setSearchValue("");
  };

  const submit = async () => {
    if (!selectedBranchId)
      return onError("Hãy chọn chi nhánh tạo đơn.");
    if (!phone.trim() || !address.trim() || !items.length)
      return onError("Cần nhập SĐT, địa chỉ và ít nhất một sản phẩm.");
    if (!province || !district || !ward)
      return onError(
        "Địa chỉ chưa đủ Tỉnh/Thành, Quận/Huyện và Phường/Xã.",
      );
    if (!ghnDistrictId || !ghnWardCode)
      return onError(
        "Địa chỉ chưa map được mã GHN. Hãy chọn lại Quận/Huyện và Phường/Xã.",
      );
    onSaving(true);
    onError("");
    try {
      const order = await createOmniQuickOrder(conversation.id, {
        customerName: customerNameValue.trim(),
        phone,
        address: [address, addressLine2, ward, district, province]
          .filter(Boolean)
          .join(", "),
        addressLine1: address,
        addressLine2,
        province,
        district,
        ward,
        postalCode,
        ghnDistrictId,
        ghnWardCode,
        branchId: selectedBranchId,
        note,
        requestId: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
        items: items.map(({ variantId, qty }) => ({ variantId, qty })),
      });
      await onCreated(order);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không tạo được đơn nháp.");
    } finally {
      onSaving(false);
    }
  };

  return (
    <div className="mt-4 rounded-3xl border border-blue-200 bg-blue-50/50 p-4">
      <div className="flex items-center justify-between"><h4 className="font-black">Chốt đơn nhanh</h4><button onClick={onCancel}><X className="h-4 w-4" /></button></div>
      <div className="mt-3 space-y-2">
        <select
          value={selectedBranchId}
          onChange={(event) => {
            setSelectedBranchId(event.target.value);
            onError("");
          }}
          className={cx(
            "w-full rounded-2xl border bg-white px-3 py-2 text-sm font-bold",
            selectedBranchId
              ? "border-neutral-200 text-neutral-900"
              : "border-red-300 text-red-600",
          )}
        >
          <option value="">Chọn chi nhánh tạo đơn *</option>
          {branchOptions.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.code ? `${branch.code} · ` : ""}
              {branch.name}
            </option>
          ))}
        </select>
        {!selectedBranchId ? (
          <p className="px-1 text-xs font-semibold text-red-600">
            Tài khoản đang ở chế độ Tất cả chi nhánh, cần chọn chi nhánh cho đơn này.
          </p>
        ) : null}
        <div className="rounded-2xl border border-blue-200 bg-white p-3">
          <p className="mb-2 text-xs font-black uppercase tracking-wide text-blue-700">
            Địa chỉ thông minh
          </p>
          <textarea
            value={smartAddressInput}
            onChange={(event) => setSmartAddressInput(event.target.value)}
            onBlur={(event) => void applySmartAddress(event.target.value)}
            placeholder={"Paste nguyên thông tin khách:\nTrần Thành 0948123496\n222 ấp Đồng Thành, xã Thạnh Đông A, huyện Tân Hiệp, Kiên Giang"}
            rows={4}
            className="w-full resize-none rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none"
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="text-xs text-neutral-500">
              {smartAddressLoading
                ? "Đang phân tích địa chỉ..."
                : smartAddressHint ||
                  "Dán nguyên tên, SĐT và địa chỉ; hệ thống sẽ tự tách."}
            </p>
            <button
              type="button"
              disabled={smartAddressLoading || !smartAddressInput.trim()}
              onClick={() => void applySmartAddress(smartAddressInput)}
              className="shrink-0 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-black text-white disabled:opacity-40"
            >
              Phân tích
            </button>
          </div>
        </div>

        <input value={customerNameValue} onChange={(e) => setCustomerNameValue(e.target.value)} placeholder="Tên khách" className="w-full rounded-2xl border border-neutral-200 bg-white px-3 py-2 text-sm" />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Số điện thoại *" className="w-full rounded-2xl border border-neutral-200 bg-white px-3 py-2 text-sm" />
        <textarea value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Địa chỉ dòng 1 *" rows={2} className="w-full resize-none rounded-2xl border border-neutral-200 bg-white px-3 py-2 text-sm" />
        <input value={addressLine2} onChange={(e) => setAddressLine2(e.target.value)} placeholder="Địa chỉ dòng 2" className="w-full rounded-2xl border border-neutral-200 bg-white px-3 py-2 text-sm" />

        <div className="grid gap-2">
          <select
            value={province}
            onChange={(event) => void handleProvinceChange(event.target.value)}
            className="w-full rounded-2xl border border-neutral-200 bg-white px-3 py-2 text-sm"
          >
            <option value="">Chọn tỉnh / thành *</option>
            {provinceOptions.map((item) => (
              <option key={item.id} value={item.name}>
                {item.name}
              </option>
            ))}
          </select>

          <select
            value={district}
            onChange={(event) => void handleDistrictChange(event.target.value)}
            disabled={!province}
            className="w-full rounded-2xl border border-neutral-200 bg-white px-3 py-2 text-sm disabled:opacity-50"
          >
            <option value="">Chọn quận / huyện *</option>
            {districtOptions.map((item) => (
              <option key={item.id} value={item.name}>
                {item.name}
              </option>
            ))}
          </select>

          <select
            value={ward}
            onChange={(event) => void handleWardChange(event.target.value)}
            disabled={!district}
            className="w-full rounded-2xl border border-neutral-200 bg-white px-3 py-2 text-sm disabled:opacity-50"
          >
            <option value="">Chọn phường / xã *</option>
            {wardOptions.map((item) => (
              <option key={item.code} value={item.name}>
                {item.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <input
            value={postalCode}
            onChange={(event) => setPostalCode(event.target.value)}
            placeholder="Mã bưu chính"
            className="w-full rounded-2xl border border-neutral-200 bg-white px-3 py-2 text-sm"
          />
          <div
            className={cx(
              "rounded-2xl border px-3 py-2 text-xs font-bold",
              ghnDistrictId && ghnWardCode
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-amber-200 bg-amber-50 text-amber-700",
            )}
          >
            {ghnDistrictId && ghnWardCode
              ? `GHN: ${ghnDistrictId} · ${ghnWardCode}`
              : "Chưa có mã GHN"}
          </div>
        </div>
        <div className="relative">
          <input value={searchValue} onChange={(e) => setSearchValue(e.target.value)} placeholder="Tìm SKU hoặc sản phẩm" className="w-full rounded-2xl border border-neutral-200 bg-white px-3 py-2 text-sm" />
          {searchValue ? <div className="absolute left-0 right-0 z-20 mt-1 max-h-56 overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-1 shadow-xl">{filtered.map((item) => <button key={item.id} type="button" onClick={() => addItem(item.id, item.label)} className="block w-full rounded-xl px-3 py-2 text-left text-xs hover:bg-neutral-50">{item.label}</button>)}</div> : null}
        </div>
        {items.map((item) => <div key={item.variantId} className="flex items-center gap-2 rounded-2xl bg-white p-2 text-xs"><span className="min-w-0 flex-1 truncate">{item.label}</span><input type="number" min={1} value={item.qty} onChange={(e) => setItems((prev) => prev.map((row) => row.variantId === item.variantId ? { ...row, qty: Math.max(1, Number(e.target.value || 1)) } : row))} className="w-14 rounded-lg border px-2 py-1" /><button onClick={() => setItems((prev) => prev.filter((row) => row.variantId !== item.variantId))}><X className="h-4 w-4" /></button></div>)}

        <div className="flex items-center justify-between rounded-2xl border border-neutral-200 bg-white px-3 py-3">
          <div>
            <p className="text-sm font-bold text-neutral-700">
              Phí ship mặc định
            </p>
            <p className="text-xs text-neutral-400">
              Có thể sửa lại trong danh sách đơn hàng
            </p>
          </div>
          <span className="text-base font-black text-neutral-900">
            30.000đ
          </span>
        </div>

        <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú đơn" rows={2} className="w-full resize-none rounded-2xl border border-neutral-200 bg-white px-3 py-2 text-sm" />
      </div>
      <div className="mt-3 flex gap-2"><button onClick={onCancel} className="flex-1 rounded-2xl border border-neutral-200 bg-white px-3 py-2 text-sm font-bold">Đóng</button><button disabled={saving} onClick={() => void submit()} className="flex-1 rounded-2xl bg-blue-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{saving ? "Đang tạo..." : "Tạo đơn nháp"}</button></div>
    </div>
  );
}

function OmniNavSection({
  title,
  items,
  activeKey,
  onSelect,
}: {
  title: string;
  activeKey: WorkspaceKey;
  onSelect: (key: WorkspaceKey) => void;
  items: Array<{
    key: WorkspaceKey;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }>;
}) {
  return (
    <div>
      <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
        {title}
      </p>
      <div className="space-y-0.5">
        {items.map((item) => {
          const isActive = activeKey === item.key;
          return (
            <button
              key={item.key}
              type="button"
              title={item.label}
              onClick={() => onSelect(item.key)}
              className={cx(
                "flex w-full items-center gap-2 rounded-lg px-2 h-9 text-left text-[13px] font-medium transition",
                isActive
                  ? "bg-neutral-900 text-white"
                  : "text-neutral-600 hover:bg-neutral-50 hover:text-neutral-950",
              )}
            >
              <span
                className={cx(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-md",
                  isActive ? "text-white" : "text-neutral-500",
                )}
              >
                {item.icon}
              </span>
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {!!item.badge && (
                <span
                  className={cx(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                    isActive
                      ? "bg-white text-neutral-950"
                      : "bg-blue-600 text-white",
                  )}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function WorkspacePanel({
  workspace,
  conversations,
  quickReplies,
  assignees,
  selectedSummary,
  connectionStatus,
  connectionLoading,
  onSyncConnection,
  onReloadConnection,
  onOpenInbox,
  noteTemplates,
  tagTemplates,
  newTagTemplateName,
  onNewTagTemplateNameChange,
  onCreateTagTemplate,
  onRenameTagTemplate,
  onDeleteTagTemplate,
  newNoteTemplateName,
  onNewNoteTemplateNameChange,
  onCreateNoteTemplate,
  onRenameNoteTemplate,
  onDeleteNoteTemplate,
  quickReplyTemplates,
  newQuickReplyShortcut,
  onNewQuickReplyShortcutChange,
  newQuickReply,
  onNewQuickReplyChange,
  newQuickReplyImageUrls,
  onNewQuickReplyImageUrlsChange,
  uploadingQuickReplyImages,
  onUploadQuickReplyImages,
  onCreateQuickReply,
  onEditQuickReply,
  onAddImagesToQuickReply,
  uploadingQuickReplyTemplateId,
  onDeleteQuickReply,
  onDeleteAllQuickReplies,
  deletingAllQuickReplies,
  quickReplySearch,
  onQuickReplySearchChange,
  onImportQuickReplyExcel,
  onDownloadQuickReplyTemplate,
  importingQuickReplies,
  quickReplyImportResult,
  assignmentSettings,
  savedAssignmentSettings,
  activeBranchId,
  assignmentHistory,
  assignmentReport,
  assignmentReportLoading,
  assignmentReportDays,
  onLoadAssignmentReport,
  staffOptions,
  savingAssignment,
  assignmentSaveState,
  assignmentSavedAt,
  canManageOmniSettings,
  canCreateQuickReplies,
  canEditQuickReplies,
  canDeleteQuickReplies,
  canDeleteAllQuickReplies,
  canImportQuickReplies,
  canManageAssignmentSettings,
  canManageConversationTags,
  onAssignmentChange,
  onSaveAssignment,
}: {
  workspace: WorkspaceKey;
  conversations: OmniConversation[];
  quickReplies: string[];
  assignees: AssigneeOption[];
  selectedSummary: {
    unread: number;
    open: number;
    processing: number;
    closed: number;
  };
  connectionStatus: MetaConnectionStatus | null;
  connectionLoading: boolean;
  onSyncConnection: () => void;
  onReloadConnection: () => void;
  onOpenInbox: () => void;
  noteTemplates: OmniNoteTemplate[];
  tagTemplates: OmniTagTemplate[];
  newTagTemplateName: string;
  onNewTagTemplateNameChange: (value: string) => void;
  onCreateTagTemplate: () => void;
  onRenameTagTemplate: (template: OmniTagTemplate) => void;
  onDeleteTagTemplate: (template: OmniTagTemplate) => void;
  quickReplyTemplates: OmniQuickReplyTemplate[];
  newQuickReplyShortcut: string;
  onNewQuickReplyShortcutChange: (value: string) => void;
  newQuickReply: string;
  onNewQuickReplyChange: (value: string) => void;
  newQuickReplyImageUrls: string;
  onNewQuickReplyImageUrlsChange: (value: string) => void;
  uploadingQuickReplyImages: boolean;
  onUploadQuickReplyImages: (files?: FileList | File[] | null) => void;
  onCreateQuickReply: () => void;
  onEditQuickReply: (template: OmniQuickReplyTemplate) => void;
  onAddImagesToQuickReply: (
    template: OmniQuickReplyTemplate,
    files?: FileList | File[] | null,
  ) => void;
  uploadingQuickReplyTemplateId: string;
  onDeleteQuickReply: (template: OmniQuickReplyTemplate) => void;
  onDeleteAllQuickReplies: () => void;
  deletingAllQuickReplies: boolean;
  quickReplySearch: string;
  onQuickReplySearchChange: (value: string) => void;
  onImportQuickReplyExcel: (file?: File | null) => void;
  onDownloadQuickReplyTemplate: () => void;
  importingQuickReplies: boolean;
  quickReplyImportResult: string;
  assignmentSettings: OmniAssignmentSettings | null;
  savedAssignmentSettings: OmniAssignmentSettings | null;
  activeBranchId?: string;
  assignmentHistory: any[];
  assignmentReport: OmniAssignmentReport | null;
  assignmentReportLoading: boolean;
  assignmentReportDays: 1 | 7 | 30;
  onLoadAssignmentReport: (days: 1 | 7 | 30) => void;
  staffOptions: AssigneeOption[];
  savingAssignment: boolean;
  assignmentSaveState: "idle" | "saved" | "error";
  assignmentSavedAt: string | null;
  canManageOmniSettings: boolean;
  canCreateQuickReplies: boolean;
  canEditQuickReplies: boolean;
  canDeleteQuickReplies: boolean;
  canDeleteAllQuickReplies: boolean;
  canImportQuickReplies: boolean;
  canManageAssignmentSettings: boolean;
  canManageConversationTags: boolean;
  onAssignmentChange: (value: OmniAssignmentSettings) => void;
  onSaveAssignment: () => void;
  newNoteTemplateName: string;
  onNewNoteTemplateNameChange: (value: string) => void;
  onCreateNoteTemplate: () => void;
  onRenameNoteTemplate: (template: OmniNoteTemplate) => void;
  onDeleteNoteTemplate: (template: OmniNoteTemplate) => void;
}) {
  const title = WORKSPACE_TITLES[workspace];
  const total = conversations.length;
  const tagged = conversations.reduce(
    (sum, item) => sum + (item.tags?.length || 0),
    0,
  );

  if (workspace === "customers") {
    return (
      <WorkspaceShell
        title={title}
        description="Danh sách khách nhắn tin qua Facebook Messenger và các kênh bán hàng đa kênh."
      >
        <div className="grid gap-4 lg:grid-cols-3">
          <StatCard label="Tổng khách hội thoại" value={total} />
          <StatCard label="Khách chưa trả lời" value={selectedSummary.open} />
          <StatCard
            label="Đã phân công"
            value={conversations.filter((item) => item.assigneeId).length}
          />
        </div>
        <div className="mt-5 overflow-hidden rounded-3xl border border-neutral-200 bg-white">
          {conversations.map((item) => (
            <button
              key={item.id}
              onClick={onOpenInbox}
              className="flex w-full items-center justify-between border-b border-neutral-100 px-5 py-4 text-left hover:bg-neutral-50"
            >
              <div className="flex items-center gap-3">
                <Avatar
                  src={item.customer?.avatarUrl || ""}
                  name={customerName(item)}
                  size="md"
                />
                <div>
                  <p className="font-black">{customerName(item)}</p>
                  <p className="text-sm text-neutral-500">
                    {channelLabel(item.channel)} ·{" "}
                    {formatDateTime(item.lastMessageAt)}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-bold text-neutral-600">
                {statusLabel(item.status)}
              </span>
            </button>
          ))}
        </div>
      </WorkspaceShell>
    );
  }

  if (workspace === "tags") {
    return (
      <WorkspaceShell
        title={title}
        description="Tạo và quản lý danh mục nhãn dùng chung. Đổi tên sẽ cập nhật toàn bộ hội thoại; xoá sẽ gỡ nhãn khỏi các hội thoại đang dùng."
      >
        {canManageConversationTags ? (
          <div className="mb-5 flex flex-col gap-3 rounded-3xl border border-neutral-200 bg-white p-5 md:flex-row">
            <input
              value={newTagTemplateName}
              onChange={(event) =>
                onNewTagTemplateNameChange(event.target.value)
              }
              onKeyDown={(event) => {
                if (event.key === "Enter") onCreateTagTemplate();
              }}
              placeholder="Nhập tên nhãn mới..."
              className="min-h-12 flex-1 rounded-2xl border border-neutral-200 px-4 text-sm outline-none focus:border-neutral-400"
            />
            <button
              type="button"
              onClick={onCreateTagTemplate}
              disabled={!newTagTemplateName.trim()}
              className="min-h-12 rounded-2xl bg-neutral-950 px-5 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              Thêm nhãn
            </button>
          </div>
        ) : null}

        {tagTemplates.length ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {tagTemplates.map((template) => (
              <div
                key={template.id}
                className="rounded-3xl border border-neutral-200 bg-white p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-black text-blue-700">
                    {template.name}
                  </span>
                  <Tag className="h-4 w-4 shrink-0 text-neutral-400" />
                </div>

                <p className="mt-4 text-2xl font-black">
                  {Number(template.conversationCount || 0)}
                </p>
                <p className="text-sm text-neutral-500">hội thoại đang dùng</p>

                {canManageConversationTags ? (
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onRenameTagTemplate(template)}
                      className="rounded-xl border border-neutral-200 px-3 py-2 text-sm font-bold hover:bg-neutral-50"
                    >
                      Sửa
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTagTemplate(template)}
                      className="rounded-xl border border-red-200 px-3 py-2 text-sm font-bold text-red-600 hover:bg-red-50"
                    >
                      Xoá
                    </button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-3xl border border-dashed border-neutral-300 bg-white p-10 text-center">
            <Tag className="mx-auto h-8 w-8 text-neutral-300" />
            <p className="mt-3 font-black">Chưa có nhãn hội thoại</p>
            <p className="mt-1 text-sm text-neutral-500">
              Nhập tên phía trên và bấm Thêm nhãn.
            </p>
          </div>
        )}
      </WorkspaceShell>
    );
  }

  if (workspace === "assignments") {
    return (
      <WorkspaceShell
        title={title}
        description="Theo dõi hội thoại theo nhân viên phụ trách để chia việc CSKH rõ ràng."
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {assignees.map((staff) => (
            <div
              key={staff.id || "none"}
              className="rounded-3xl border border-neutral-200 bg-white p-5"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-neutral-950 font-black text-white">
                  {staff.name.charAt(0)}
                </div>
                <div>
                  <p className="font-black">{staff.name}</p>
                  <p className="text-xs text-neutral-500">
                    Phụ trách hội thoại
                  </p>
                </div>
              </div>
              <p className="mt-5 text-3xl font-black">
                {
                  conversations.filter((item) =>
                    staff.id ? item.assigneeId === staff.id : !item.assigneeId,
                  ).length
                }
              </p>
            </div>
          ))}
        </div>
      </WorkspaceShell>
    );
  }

  if (workspace === "quickReplies") {
    const normalizedQuickReplySearch = quickReplySearch.trim().toLowerCase();
    const visibleQuickReplyTemplates = normalizedQuickReplySearch
      ? quickReplyTemplates.filter((template) =>
          [template.title, template.content, template.category].some((value) =>
            String(value || "")
              .toLowerCase()
              .includes(normalizedQuickReplySearch),
          ),
        )
      : quickReplyTemplates;

    return (
      <WorkspaceShell
        title={title}
        description="Tạo và quản lý mã gõ tắt dùng chung trong ô chat."
      >
        <div className="rounded-3xl border border-neutral-200 bg-white p-5">
          {canCreateQuickReplies || canImportQuickReplies || canDeleteAllQuickReplies ? (
            <>
              {canCreateQuickReplies ? (
              <div className="grid gap-2 lg:grid-cols-[220px_minmax(0,1fr)_110px]">
                <input
                  value={newQuickReplyShortcut}
                  onChange={(e) =>
                    onNewQuickReplyShortcutChange(e.target.value)
                  }
                  placeholder="Từ viết tắt, ví dụ qddh"
                  className="h-12 rounded-xl border border-neutral-200 px-4 text-sm font-black outline-none"
                />
                <textarea
                  value={newQuickReply}
                  onChange={(e) => onNewQuickReplyChange(e.target.value)}
                  placeholder="Nội dung đầy đủ..."
                  className="min-h-12 resize-y rounded-xl border border-neutral-200 px-4 py-3 text-sm outline-none"
                />
                <button
                  type="button"
                  onClick={onCreateQuickReply}
                  className="h-12 rounded-xl bg-neutral-950 px-4 text-sm font-black text-white"
                >
                  Thêm mẫu
                </button>
                <div className="lg:col-span-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      className={cx(
                        "cursor-pointer rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-black text-white",
                        uploadingQuickReplyImages &&
                          "pointer-events-none opacity-60",
                      )}
                    >
                      {uploadingQuickReplyImages
                        ? "Đang upload ảnh..."
                        : "Chọn ảnh từ máy"}
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        disabled={uploadingQuickReplyImages}
                        onChange={(event) => {
                          onUploadQuickReplyImages(event.target.files);
                          event.currentTarget.value = "";
                        }}
                      />
                    </label>
                    <span className="text-xs text-neutral-500">
                      Chọn nhiều ảnh, hệ thống tự nén và upload lên cloud. Tối đa 8 ảnh/mẫu.
                    </span>
                  </div>

                  {newQuickReplyImageUrls.trim() ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {String(newQuickReplyImageUrls)
                        .split(/[\n,;]+/)
                        .map((item) => item.trim())
                        .filter(Boolean)
                        .slice(0, 8)
                        .map((url, index) => (
                          <div
                            key={`${url}-${index}`}
                            className="group relative h-20 w-20 overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50"
                          >
                            <OmniThumbnail
                              src={url}
                              alt={`Ảnh mẫu ${index + 1}`}
                              className="h-full w-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const nextUrls = String(
                                  newQuickReplyImageUrls,
                                )
                                  .split(/[\n,;]+/)
                                  .map((item) => item.trim())
                                  .filter(Boolean)
                                  .filter((_, itemIndex) => itemIndex !== index);
                                onNewQuickReplyImageUrlsChange(
                                  nextUrls.join("\n"),
                                );
                              }}
                              className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white opacity-0 transition group-hover:opacity-100"
                              aria-label={`Xoá ảnh ${index + 1}`}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                    </div>
                  ) : null}

                  <details className="mt-3">
                    <summary className="cursor-pointer text-xs font-bold text-neutral-500">
                      Nhập link ảnh thủ công
                    </summary>
                    <textarea
                      value={newQuickReplyImageUrls}
                      onChange={(e) =>
                        onNewQuickReplyImageUrlsChange(e.target.value)
                      }
                      placeholder="Mỗi link một dòng hoặc ngăn cách bằng dấu phẩy"
                      className="mt-2 min-h-20 w-full resize-y rounded-xl border border-neutral-200 px-4 py-3 text-sm outline-none"
                    />
                  </details>
                </div>
              </div>
              ) : null}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {canImportQuickReplies ? (
                <label
                  className={cx(
                    "cursor-pointer rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-black text-white",
                    importingQuickReplies && "pointer-events-none opacity-60",
                  )}
                >
                  {importingQuickReplies ? "Đang nhập..." : "Upload Excel"}
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                    disabled={importingQuickReplies}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      onImportQuickReplyExcel(file);
                      event.currentTarget.value = "";
                    }}
                  />
                </label>
                ) : null}
                {canImportQuickReplies ? (
                <button
                  type="button"
                  onClick={onDownloadQuickReplyTemplate}
                  className="rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm font-black"
                >
                  Tải file mẫu
                </button>
                ) : null}
                {canDeleteAllQuickReplies ? (
                <button
                  type="button"
                  disabled={
                    !quickReplyTemplates.length || deletingAllQuickReplies
                  }
                  onClick={onDeleteAllQuickReplies}
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-black text-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {deletingAllQuickReplies
                    ? "Đang xóa..."
                    : `Xóa toàn bộ (${quickReplyTemplates.length})`}
                </button>
                ) : null}
                <p className="text-xs text-neutral-500">
                  Excel gồm 4 cột: <b>Từ viết tắt</b>, <b>Nội dung</b>, <b>Ảnh đính kèm</b> và <b>Ngày cập nhật</b>. Mã đã có sẽ được cập nhật thay vì tạo trùng.
                </p>
              </div>

              {quickReplyImportResult ? (
                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
                  {quickReplyImportResult}
                </div>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-neutral-500">
              Nhân viên được dùng mẫu; chỉ Admin/Owner được thêm, sửa và xóa.
            </p>
          )}
        </div>

        <div className="mt-4 overflow-hidden rounded-3xl border border-neutral-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3">
            <div>
              <p className="font-black">Danh sách mẫu trả lời</p>
              <p className="text-xs text-neutral-500">
                Hiển thị {visibleQuickReplyTemplates.length}/
                {quickReplyTemplates.length} mẫu
              </p>
            </div>
            <input
              value={quickReplySearch}
              onChange={(event) =>
                onQuickReplySearchChange(event.target.value)
              }
              placeholder="Tìm mã hoặc nội dung..."
              className="h-10 w-full rounded-xl border border-neutral-200 px-4 text-sm outline-none sm:w-80"
            />
          </div>

          <div className="max-h-[620px] overflow-auto">
            <table className="w-full min-w-[1180px] table-fixed text-left text-sm">
              <thead className="sticky top-0 z-10 bg-neutral-50 text-xs uppercase tracking-wide text-neutral-400">
                <tr>
                  <th className="w-14 px-4 py-3 text-center">STT</th>
                  <th className="w-40 px-3 py-3">Từ viết tắt</th>
                  <th className="px-3 py-3">Nội dung</th>
                  <th className="w-72 px-3 py-3">Ảnh đính kèm</th>
                  <th className="w-36 px-3 py-3">Ngày cập nhật</th>
                  <th className="w-36 px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {visibleQuickReplyTemplates.map((template, index) => (
                  <tr
                    key={template.id}
                    className="border-t border-neutral-100 align-top hover:bg-neutral-50"
                  >
                    <td className="px-4 py-3 text-center text-xs font-bold text-neutral-400">
                      {index + 1}
                    </td>
                    <td className="px-3 py-3">
                      <span className="inline-flex max-w-full rounded-lg bg-neutral-950 px-2.5 py-1 text-xs font-black text-white">
                        <span className="truncate">
                          {template.title || "—"}
                        </span>
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <p
                        className="line-clamp-2 whitespace-pre-wrap font-semibold leading-5 text-neutral-800"
                        title={template.content}
                      >
                        {template.content}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      {parseQuickReplyImportMeta(template.category).imageUrls.length ? (
                        <div className="space-y-1">
                          {parseQuickReplyImportMeta(template.category).imageUrls
                            .slice(0, 2)
                            .map((url) => (
                              <a
                                key={url}
                                href={url}
                                target="_blank"
                                rel="noreferrer"
                                className="block truncate text-xs font-semibold text-blue-600 hover:underline"
                                title={url}
                              >
                                {url}
                              </a>
                            ))}
                          {parseQuickReplyImportMeta(template.category).imageUrls.length > 2 ? (
                            <p className="text-xs font-bold text-neutral-400">
                              +{parseQuickReplyImportMeta(template.category).imageUrls.length - 2} ảnh
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-neutral-300">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs font-semibold text-neutral-600">
                      {formatQuickReplyImportDate(
                        parseQuickReplyImportMeta(template.category).sourceUpdatedAt ||
                          (template as any).updatedAt,
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {canEditQuickReplies || canDeleteQuickReplies ? (
                        <div className="flex flex-wrap justify-end gap-2">
                          {canEditQuickReplies ? (
                            <>
                              <label
                                className={cx(
                                  "cursor-pointer rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-black text-blue-700 hover:bg-blue-100",
                                  uploadingQuickReplyTemplateId === template.id &&
                                    "pointer-events-none opacity-60",
                                )}
                              >
                                {uploadingQuickReplyTemplateId === template.id
                                  ? "Đang thêm ảnh..."
                                  : "Thêm ảnh"}
                                <input
                                  type="file"
                                  accept="image/*"
                                  multiple
                                  className="hidden"
                                  disabled={
                                    uploadingQuickReplyTemplateId === template.id
                                  }
                                  onChange={(event) => {
                                    onAddImagesToQuickReply(
                                      template,
                                      event.target.files,
                                    );
                                    event.currentTarget.value = "";
                                  }}
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => onEditQuickReply(template)}
                                className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-black hover:bg-neutral-100"
                              >
                                Sửa
                              </button>
                            </>
                          ) : null}
                          {canDeleteQuickReplies ? (
                          <button
                            type="button"
                            onClick={() => onDeleteQuickReply(template)}
                            className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-black text-red-700 hover:bg-red-100"
                          >
                            Xóa
                          </button>
                          ) : null}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
                {!visibleQuickReplyTemplates.length ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-5 py-12 text-center text-neutral-400"
                    >
                      {quickReplySearch
                        ? "Không tìm thấy mẫu phù hợp."
                        : "Chưa có mẫu trả lời nhanh."}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      </WorkspaceShell>
    );
  }

  if (workspace === "reports") {
    const reportRows = assignmentReport?.rows || [];
    return (
      <WorkspaceShell
        title={title}
        description="Theo dõi số hội thoại được chia, tỷ lệ mục tiêu theo trọng số và tỷ lệ thực tế của từng nhân viên."
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex rounded-2xl border border-neutral-200 bg-white p-1">
            {([1, 7, 30] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => onLoadAssignmentReport(days)}
                className={cx(
                  "rounded-xl px-4 py-2 text-sm font-black",
                  assignmentReportDays === days
                    ? "bg-neutral-950 text-white"
                    : "text-neutral-500 hover:bg-neutral-100",
                )}
              >
                {days === 1 ? "Hôm nay" : `${days} ngày`}
              </button>
            ))}
          </div>
          <p className="text-sm font-semibold text-neutral-500">
            {assignmentReportLoading
              ? "Đang tải báo cáo..."
              : assignmentReport
                ? `${formatDateTime(assignmentReport.from)} – ${formatDateTime(assignmentReport.to)}`
                : "Chưa có dữ liệu"}
          </p>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Tổng lượt phân công" value={assignmentReport?.totalAssigned || 0} />
          <StatCard label="Tự động" value={assignmentReport?.totalAutoAssigned || 0} />
          <StatCard label="Gán thủ công" value={assignmentReport?.totalManualAssigned || 0} />
          <StatCard label="Phân công lại" value={assignmentReport?.totalReassigned || 0} />
        </div>

        <section className="mt-5 overflow-hidden rounded-3xl border border-neutral-200 bg-white">
          <div className="border-b border-neutral-200 p-5">
            <h4 className="text-lg font-black">Phân bổ theo nhân viên</h4>
            <p className="mt-1 text-sm text-neutral-500">
              Tỷ lệ mục tiêu được tính từ trọng số. Ví dụ A=1, B=2, C=3 tương ứng khoảng 16,7% · 33,3% · 50%.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-[1050px] w-full text-left text-sm">
              <thead className="bg-neutral-50 text-xs uppercase tracking-wide text-neutral-400">
                <tr>
                  <th className="px-5 py-4">Nhân viên</th>
                  <th className="px-4 py-4 text-right">Trọng số</th>
                  <th className="px-4 py-4 text-right">Mục tiêu</th>
                  <th className="px-4 py-4 text-right">Đã chia</th>
                  <th className="px-4 py-4 text-right">Thực tế</th>
                  <th className="px-4 py-4 text-right">Chênh lệch</th>
                  <th className="px-4 py-4 text-right">Tự động</th>
                  <th className="px-4 py-4 text-right">Gán tay</th>
                  <th className="px-5 py-4 text-right">Gán lại</th>
                </tr>
              </thead>
              <tbody>
                {reportRows.map((row) => (
                  <tr key={row.staffId} className="border-t border-neutral-100">
                    <td className="px-5 py-4">
                      <p className="font-black">{row.staffName}</p>
                      <p className="mt-0.5 text-xs text-neutral-400">
                        {row.branchName || "Chưa gán chi nhánh"}
                      </p>
                    </td>
                    <td className="px-4 py-4 text-right font-black">{row.weight}</td>
                    <td className="px-4 py-4 text-right font-bold">
                      {row.targetPercent.toFixed(1)}%
                    </td>
                    <td className="px-4 py-4 text-right text-base font-black">
                      {row.assignedCount}
                    </td>
                    <td className="px-4 py-4 text-right font-bold">
                      {row.actualPercent.toFixed(1)}%
                    </td>
                    <td
                      className={cx(
                        "px-4 py-4 text-right font-black",
                        Math.abs(row.differencePercent) < 1
                          ? "text-emerald-600"
                          : row.differencePercent > 0
                            ? "text-amber-600"
                            : "text-blue-600",
                      )}
                    >
                      {row.differencePercent > 0 ? "+" : ""}
                      {row.differencePercent.toFixed(1)}%
                    </td>
                    <td className="px-4 py-4 text-right">{row.autoAssignedCount}</td>
                    <td className="px-4 py-4 text-right">{row.manualAssignedCount}</td>
                    <td className="px-5 py-4 text-right">{row.reassignedCount}</td>
                  </tr>
                ))}
                {!reportRows.length ? (
                  <tr>
                    <td colSpan={9} className="px-5 py-12 text-center text-neutral-400">
                      Chưa có lượt phân công trong khoảng thời gian này.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>

        <div className="mt-5 rounded-3xl border border-neutral-200 bg-white p-6">
          <p className="font-black">Kênh đang kết nối</p>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            <ChannelHealth
              label="Facebook Messenger"
              value={
                conversations.filter((item) => item.channel === "FACEBOOK")
                  .length
              }
              active
            />
            <ChannelHealth
              label="Instagram Direct"
              value={
                conversations.filter((item) => item.channel === "INSTAGRAM")
                  .length
              }
            />
            <ChannelHealth
              label="Bình luận/Livestream"
              value={conversations.filter(isFacebookCommentConversation).length}
            />
          </div>
        </div>
      </WorkspaceShell>
    );
  }

  if (workspace === "assignmentSettings") {
    if (!assignmentSettings) {
      return <WorkspaceShell title={title} description="Đang tải cấu hình phân công..."><div className="rounded-3xl border border-neutral-200 bg-white p-6 text-sm text-neutral-500">Đang tải...</div></WorkspaceShell>;
    }

    const priorities = assignmentSettings.priorityOrder || ["ONLINE", "BRANCH", "LOWEST_LOAD", "DRAFT_OWNER"];
    const labels: Record<string, string> = { ONLINE: "Nhân viên trực tuyến", BRANCH: "Đúng chi nhánh", LOWEST_LOAD: "Tải thấp nhất", DRAFT_OWNER: "Người phụ trách đơn nháp" };
    const descriptions: Record<string, string> = {
      ONLINE: "Loại nhân viên offline, tạm vắng hoặc không còn heartbeat hợp lệ trước khi xét các điều kiện khác.",
      BRANCH: "Ưu tiên nhân viên cùng chi nhánh với hội thoại hoặc đơn nháp.",
      LOWEST_LOAD: "Chọn người đang có ít hội thoại cần xử lý nhất để cân bằng tải.",
      DRAFT_OWNER: "Giữ người đã tạo hoặc đang phụ trách đơn nháp của khách nếu vẫn đủ điều kiện nhận tin.",
    };
    const enabledFor = (key: string) => key === "ONLINE" ? assignmentSettings.requireOnline : key === "BRANCH" ? assignmentSettings.branchPriorityEnabled : key === "LOWEST_LOAD" ? assignmentSettings.lowestLoadEnabled : assignmentSettings.draftOwnerPriorityEnabled;
    const toggleFor = (key: string, checked: boolean) => {
      const next: any = { ...assignmentSettings };
      if (key === "ONLINE") next.requireOnline = checked;
      if (key === "BRANCH") next.branchPriorityEnabled = checked;
      if (key === "LOWEST_LOAD") next.lowestLoadEnabled = checked;
      if (key === "DRAFT_OWNER") next.draftOwnerPriorityEnabled = checked;
      onAssignmentChange(next);
    };
    const movePriority = (index: number, delta: number) => {
      const target = index + delta;
      if (target < 0 || target >= priorities.length) return;
      const nextOrder = [...priorities];
      [nextOrder[index], nextOrder[target]] = [nextOrder[target], nextOrder[index]];
      canManageAssignmentSettings && onAssignmentChange({ ...assignmentSettings, priorityOrder: nextOrder });
    };
    const updateMember = (staff: AssigneeOption, checked: boolean) => {
      const current = assignmentSettings.members || [];
      const existed = current.find((item) => item.staffId === staff.id);
      const nextMembers = checked
        ? existed ? current.map((item) => item.staffId === staff.id ? { ...item, isActive: true } : item) : [...current, { staffId: staff.id, staffName: staff.name, isActive: true, receiveMessages: true, receiveComments: false, sortOrder: current.length, weight: 1 } as any]
        : current.filter((item) => item.staffId !== staff.id);
      canManageAssignmentSettings && onAssignmentChange({ ...assignmentSettings, members: nextMembers });
    };
    const dirty = JSON.stringify(assignmentSettings) !== JSON.stringify(savedAssignmentSettings);
    const onlineMembers = (assignmentSettings.members || []).filter((m) => m.isActive && m.receiveMessages && (!assignmentSettings.requireOnline || m.isOnline));
    const simulated = onlineMembers.slice().sort((a, b) => {
      if (assignmentSettings.branchPriorityEnabled) {
        const aBranch = a.branchId && a.branchId === activeBranchId ? 0 : 1;
        const bBranch = b.branchId && b.branchId === activeBranchId ? 0 : 1;
        if (aBranch !== bBranch) return aBranch - bBranch;
      }
      return (a.sortOrder || 0) - (b.sortOrder || 0);
    })[0];
    const saveLabel = savingAssignment ? "Đang lưu..." : assignmentSaveState === "error" ? "Lưu thất bại" : dirty ? "Lưu thay đổi" : "Đã lưu";
    const assignmentModeInfo = {
      OFF: {
        label: "Tắt phân công",
        summary: "Hệ thống không tự gán hội thoại. Toàn bộ cấu hình phân chia bên dưới tạm ngừng áp dụng.",
        detail: "Không dùng cấu hình bên dưới",
      },
      SELF_ASSIGN: {
        label: "Nhân viên tự nhận",
        summary: "Nhân viên chủ động nhận hội thoại. Hệ thống không tự chọn người theo trọng số, tải hoặc rule.",
        detail: "Không chạy chia tự động",
      },
      GROUP: {
        label: "Theo nhóm",
        summary: "Hệ thống chia trong nhóm nhân viên đã chọn, có áp dụng online, giới hạn tải, thời gian và trọng số.",
        detail: "Dùng cấu hình cơ bản + tỷ lệ",
      },
      AUTO: {
        label: "Tự động thông minh",
        summary: "Hệ thống áp dụng toàn bộ cấu hình: online, chi nhánh, tải, trọng số, lịch sử, SLA và phân công lại.",
        detail: "Dùng toàn bộ cấu hình bên dưới",
      },
    }[assignmentSettings.mode || "AUTO"];
    const assignmentDetailsDisabled =
      assignmentSettings.mode === "OFF" ||
      assignmentSettings.mode === "SELF_ASSIGN";

    return (
      <WorkspaceShell title={title} description="Cấu hình cách hệ thống tự động chia hội thoại, giới hạn tải, phạm vi xem và quy tắc ưu tiên nhân viên.">
        <div className="sticky top-3 z-20 rounded-3xl border border-neutral-200 bg-white/95 p-4 shadow-sm backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className={cx("text-sm font-black", dirty ? "text-amber-600" : assignmentSaveState === "error" ? "text-red-600" : "text-emerald-600")}>{dirty ? "Có thay đổi chưa lưu" : assignmentSaveState === "error" ? "Lưu thất bại" : "Cấu hình đã được lưu"}</p>
              <p className="mt-1 text-xs text-neutral-500">{assignmentSavedAt ? `Đã lưu lúc ${formatDateTime(assignmentSavedAt)}` : "Thay đổi chỉ có hiệu lực sau khi bấm Lưu."}</p>
            </div>
            <div className="flex gap-2">
              <button disabled={!dirty || savingAssignment || !savedAssignmentSettings} onClick={() => savedAssignmentSettings && onAssignmentChange(JSON.parse(JSON.stringify(savedAssignmentSettings)))} className="rounded-2xl border border-neutral-200 px-4 py-2.5 text-sm font-black disabled:opacity-40">Khôi phục</button>
              <button disabled={!canManageAssignmentSettings || !dirty || savingAssignment} onClick={canManageAssignmentSettings ? onSaveAssignment : undefined} className={cx("rounded-2xl px-5 py-2.5 text-sm font-black text-white disabled:opacity-50", assignmentSaveState === "error" ? "bg-red-600" : "bg-blue-600")}>{saveLabel}</button>
            </div>
          </div>
        </div>

        <section className="mt-4 rounded-3xl border border-neutral-200 bg-white p-5">
          <p className="text-xs font-black uppercase tracking-widest text-neutral-400">Cài đặt tổng quát</p>
          <h4 className="mt-2 text-xl font-black">Chế độ phân công</h4>
          <p className="mt-1 text-sm text-neutral-500">
            Mỗi chế độ dùng một phạm vi cấu hình khác nhau. Phần bên dưới sẽ tự khóa hoặc mở theo chế độ đang chọn.
          </p>
          <div className="mt-4 grid gap-3 md:grid-cols-4">
            {[
              ["OFF", "Tắt phân công", "Không tự gán hội thoại.", "Không dùng cấu hình"],
              ["SELF_ASSIGN", "Nhân viên tự nhận", "Nhân viên tự bấm nhận; không chia theo tỷ lệ hoặc rule.", "Không chạy tự động"],
              ["GROUP", "Theo nhóm", "Tự chia trong nhóm theo online, tải và trọng số.", "Dùng cấu hình cơ bản"],
              ["AUTO", "Tự động thông minh", "Áp dụng chi nhánh, tải, trọng số, lịch sử và SLA.", "Dùng toàn bộ cấu hình"],
            ].map(([value, label, desc, badge]) => (
              <button
                key={value}
                type="button"
                onClick={() =>
                  canManageAssignmentSettings && onAssignmentChange({
                    ...assignmentSettings,
                    mode: value as any,
                    isActive: value !== "OFF",
                  })
                }
                className={cx(
                  "relative rounded-2xl border p-4 text-left transition",
                  assignmentSettings.mode === value
                    ? "border-blue-500 bg-blue-50 ring-2 ring-blue-100"
                    : "border-neutral-200 hover:border-neutral-300",
                )}
              >
                {assignmentSettings.mode === value ? (
                  <span className="absolute right-3 top-3 rounded-full bg-blue-600 px-2 py-1 text-[10px] font-black uppercase text-white">
                    Đang dùng
                  </span>
                ) : null}
                <p className="pr-20 text-sm font-black">{label}</p>
                <p className="mt-1 text-xs leading-5 text-neutral-500">{desc}</p>
                <p className="mt-3 text-[11px] font-black text-blue-700">{badge}</p>
              </button>
            ))}
          </div>

          <div
            className={cx(
              "mt-4 rounded-2xl border p-4",
              assignmentSettings.mode === "AUTO"
                ? "border-emerald-200 bg-emerald-50"
                : assignmentSettings.mode === "GROUP"
                  ? "border-blue-200 bg-blue-50"
                  : assignmentSettings.mode === "SELF_ASSIGN"
                    ? "border-amber-200 bg-amber-50"
                    : "border-neutral-200 bg-neutral-50",
            )}
          >
            <p className="text-xs font-black uppercase tracking-widest text-neutral-500">
              Chế độ đang áp dụng
            </p>
            <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-lg font-black">{assignmentModeInfo.label}</p>
                <p className="mt-1 max-w-4xl text-sm leading-6 text-neutral-600">
                  {assignmentModeInfo.summary}
                </p>
              </div>
              <span className="rounded-full border border-neutral-200 bg-white px-3 py-2 text-xs font-black">
                {assignmentModeInfo.detail}
              </span>
            </div>
          </div>
        </section>

        <div
          className={cx(
            "relative mt-4",
            assignmentDetailsDisabled && "select-none opacity-50",
          )}
        >
          {assignmentDetailsDisabled ? (
            <div className="absolute inset-0 z-20 flex items-start justify-center rounded-3xl bg-white/35 pt-6 backdrop-blur-[1px]">
              <div className="rounded-2xl border border-neutral-200 bg-white px-5 py-3 text-center shadow-sm">
                <p className="font-black">{assignmentModeInfo.label}</p>
                <p className="mt-1 text-sm text-neutral-500">
                  Cấu hình tự động bên dưới không được áp dụng ở chế độ này.
                </p>
              </div>
            </div>
          ) : null}
        <section className="rounded-3xl border border-neutral-200 bg-white p-5">
          <p className="text-xs font-black uppercase tracking-widest text-neutral-400">Cấu hình chi tiết</p>
          <h4 className="mt-2 text-xl font-black">Cách thức chia hội thoại</h4>
          <p className="mt-1 text-sm text-neutral-500">Các mô tả bên dưới giải thích chính xác hệ thống sẽ làm gì khi bật từng tùy chọn.</p>
          <div className="mt-5 divide-y divide-neutral-100">
            <DetailedSettingRow title="Cách thức chia hội thoại" description="Chỉ phân công khi nhân viên đủ điều kiện nhận tin. Nếu không còn nhân viên phù hợp, hệ thống xử lý theo quy tắc dự phòng." control={<select value={assignmentSettings.requireOnline ? "ONLINE" : "ALL"} onChange={(e)=>canManageAssignmentSettings && onAssignmentChange({...assignmentSettings,requireOnline:e.target.value === "ONLINE"})} className="rounded-xl border border-neutral-200 px-3 py-2 text-sm font-bold"><option value="ONLINE">Chỉ trực tuyến</option><option value="ALL">Tất cả nhân viên</option></select>} />
            <DetailedSettingRow title="Giữ người phụ trách cũ" description="Khách quay lại trong thời gian cấu hình sẽ được ưu tiên giao cho nhân viên từng chăm sóc, nếu người đó còn đủ điều kiện." control={<Toggle checked={assignmentSettings.keepPreviousAssignee} onChange={(checked)=>canManageAssignmentSettings && onAssignmentChange({...assignmentSettings,keepPreviousAssignee:checked})}/>} extra={<div className="mt-3 flex items-center gap-2 text-sm"><span>Giữ trong</span><input type="number" min={1} value={assignmentSettings.keepPreviousDays} onChange={(e)=>canManageAssignmentSettings && onAssignmentChange({...assignmentSettings,keepPreviousDays:Number(e.target.value||1)})} className="w-20 rounded-xl border px-3 py-2"/><span>ngày</span></div>} />
            <DetailedSettingRow title="Xáo trộn danh sách nhân viên" description="Khi bắt đầu vòng chia mới, hệ thống xáo trộn danh sách để tránh nhân viên đầu danh sách luôn được ưu tiên." control={<Toggle checked={assignmentSettings.shuffleEachRound} onChange={(checked)=>canManageAssignmentSettings && onAssignmentChange({...assignmentSettings,shuffleEachRound:checked})}/>} />
            <DetailedSettingRow title="Số lượng tài khoản chính mỗi hội thoại" description="Hiện tại hệ thống giữ một người phụ trách chính cho mỗi hội thoại. Người khác có thể phối hợp qua phân công lại hoặc quy tắc quá hạn." control={<div className="rounded-xl border border-neutral-200 px-4 py-2 text-sm font-black">1 tài khoản</div>} />
            <DetailedSettingRow title="Phân công thêm khi chưa đọc" description="Nếu hội thoại chưa được đọc sau khoảng thời gian này, hệ thống chia lại cho một nhân viên đủ điều kiện khác." control={<Toggle checked={assignmentSettings.reassignUnreadEnabled} onChange={(checked)=>canManageAssignmentSettings && onAssignmentChange({...assignmentSettings,reassignUnreadEnabled:checked})}/>} extra={<div className="mt-3 flex items-center gap-2 text-sm"><span>Sau</span><input type="number" min={1} value={assignmentSettings.reassignAfterMinutes} onChange={(e)=>canManageAssignmentSettings && onAssignmentChange({...assignmentSettings,reassignAfterMinutes:Number(e.target.value||1)})} className="w-24 rounded-xl border px-3 py-2"/><span>phút</span></div>} />
            <DetailedSettingRow
              title="Chia hàng chờ đầu ca"
              description="Tin nhắn đến ngoài giờ được giữ chưa gán. Khi có nhân viên online trong giờ làm việc, hệ thống chia lô đầu; sau đó chia tiếp theo từng đợt. Nếu có thêm người online, hệ thống chạy ngay một đợt nhỏ và ưu tiên người có tải hôm nay thấp hơn."
              control={
                <Toggle
                  checked={(assignmentSettings as any).morningQueueEnabled !== false}
                  onChange={(checked)=>canManageAssignmentSettings && onAssignmentChange({...(assignmentSettings as any),morningQueueEnabled:checked} as any)}
                />
              }
              extra={
                <div className="mt-4 grid gap-3 md:grid-cols-3">
                  <label className="space-y-1 text-sm">
                    <span className="font-bold text-neutral-700">Lô đầu tiên</span>
                    <div className="flex items-center gap-2">
                      <input type="number" min={1} value={(assignmentSettings as any).morningQueueInitialBatchSize ?? 20} onChange={(e)=>canManageAssignmentSettings && onAssignmentChange({...(assignmentSettings as any),morningQueueInitialBatchSize:Math.max(1,Number(e.target.value||20))} as any)} className="w-24 rounded-xl border px-3 py-2"/>
                      <span>tin</span>
                    </div>
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="font-bold text-neutral-700">Chu kỳ chia tiếp</span>
                    <div className="flex items-center gap-2">
                      <input type="number" min={1} value={(assignmentSettings as any).morningQueueRepeatIntervalMinutes ?? 2} onChange={(e)=>canManageAssignmentSettings && onAssignmentChange({...(assignmentSettings as any),morningQueueRepeatIntervalMinutes:Math.max(1,Number(e.target.value||2))} as any)} className="w-24 rounded-xl border px-3 py-2"/>
                      <span>phút</span>
                    </div>
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="font-bold text-neutral-700">Mỗi đợt tiếp theo</span>
                    <div className="flex items-center gap-2">
                      <input type="number" min={1} value={(assignmentSettings as any).morningQueueRepeatBatchSize ?? 3} onChange={(e)=>canManageAssignmentSettings && onAssignmentChange({...(assignmentSettings as any),morningQueueRepeatBatchSize:Math.max(1,Number(e.target.value||3))} as any)} className="w-24 rounded-xl border px-3 py-2"/>
                      <span>tin</span>
                    </div>
                  </label>
                  <div className="md:col-span-3 rounded-2xl border border-blue-100 bg-blue-50 p-3 text-xs leading-5 text-blue-800">
                    <b>Mặc định:</b> người/nhóm online đầu tiên nhận tổng cộng tối đa 20 tin cũ nhất. Nếu chưa có thêm người online, cứ 2 phút chia tiếp 3 tin. Khi có người mới online, đợt nhỏ chạy ngay và người mới được ưu tiên vì tải hôm nay thấp hơn. Tin đã đọc hoặc đã xử lý không bị thu hồi.
                  </div>
                </div>
              }
            />
            <DetailedSettingRow title="Chia lại nếu người phụ trách offline" description="Khi nhân viên đang phụ trách mất trạng thái trực tuyến, hội thoại chưa xử lý có thể được đưa sang người khác." control={<Toggle checked={assignmentSettings.reassignIfAssigneeOffline} onChange={(checked)=>canManageAssignmentSettings && onAssignmentChange({...assignmentSettings,reassignIfAssigneeOffline:checked})}/>} />
            <DetailedSettingRow title="Giới hạn hội thoại đang xử lý" description="Ngừng chia thêm khi nhân viên đạt số hội thoại đang xử lý tối đa." control={<Toggle checked={assignmentSettings.maxActiveEnabled} onChange={(checked)=>canManageAssignmentSettings && onAssignmentChange({...assignmentSettings,maxActiveEnabled:checked})}/>} extra={<input type="number" min={1} value={assignmentSettings.maxActiveConversations} onChange={(e)=>canManageAssignmentSettings && onAssignmentChange({...assignmentSettings,maxActiveConversations:Number(e.target.value||1)})} className="mt-3 w-28 rounded-xl border px-3 py-2"/>} />
            <DetailedSettingRow title="Giới hạn hội thoại chưa đọc" description="Ngừng chia thêm khi nhân viên đã có quá nhiều hội thoại chưa đọc." control={<Toggle checked={assignmentSettings.maxUnreadEnabled} onChange={(checked)=>canManageAssignmentSettings && onAssignmentChange({...assignmentSettings,maxUnreadEnabled:checked})}/>} extra={<input type="number" min={1} value={assignmentSettings.maxUnreadConversations} onChange={(e)=>canManageAssignmentSettings && onAssignmentChange({...assignmentSettings,maxUnreadConversations:Number(e.target.value||1)})} className="mt-3 w-28 rounded-xl border px-3 py-2"/>} />
            <DetailedSettingRow title="Thời gian phân công hội thoại" description="Trong giờ làm việc hệ thống chia theo ca. Ngoài giờ sẽ áp dụng chế độ dự phòng được chọn." control={<select value={assignmentSettings.workingHoursOnly ? "WORK" : "FULL"} onChange={(e)=>canManageAssignmentSettings && onAssignmentChange({...assignmentSettings,workingHoursOnly:e.target.value === "WORK"})} className="rounded-xl border px-3 py-2 text-sm font-bold"><option value="WORK">Trong giờ làm việc</option><option value="FULL">Toàn thời gian</option></select>} extra={<div className="mt-3 grid max-w-md grid-cols-2 gap-2"><input type="time" value={`${String(Math.floor((assignmentSettings.workStartMinute||480)/60)).padStart(2,"0")}:${String((assignmentSettings.workStartMinute||480)%60).padStart(2,"0")}`} onChange={(e)=>{const [h,m]=e.target.value.split(":").map(Number);canManageAssignmentSettings && onAssignmentChange({...assignmentSettings,workStartMinute:h*60+m})}} className="rounded-xl border px-3 py-2"/><input type="time" value={`${String(Math.floor((assignmentSettings.workEndMinute||1320)/60)).padStart(2,"0")}:${String((assignmentSettings.workEndMinute||1320)%60).padStart(2,"0")}`} onChange={(e)=>{const [h,m]=e.target.value.split(":").map(Number);canManageAssignmentSettings && onAssignmentChange({...assignmentSettings,workEndMinute:h*60+m})}} className="rounded-xl border px-3 py-2"/></div>} />
            <DetailedSettingRow title="Quyền xem hội thoại" description="Nhân viên chỉ nhìn thấy hội thoại theo phạm vi được cấp. Quản lý có thể xem thêm hội thoại thuộc chi nhánh." control={<select value={assignmentSettings.onlyAssignedCanView ? "SELF" : assignmentSettings.managerCanViewBranch ? "BRANCH" : "PAGE"} onChange={(e)=>canManageAssignmentSettings && onAssignmentChange({...assignmentSettings,onlyAssignedCanView:e.target.value === "SELF",managerCanViewBranch:e.target.value === "BRANCH"})} className="rounded-xl border px-3 py-2 text-sm font-bold"><option value="SELF">Được chia cho mình</option><option value="BRANCH">Theo chi nhánh</option><option value="PAGE">Toàn Page</option></select>} extra={<label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={assignmentSettings.onlyAssignedCanReply} onChange={(e)=>canManageAssignmentSettings && onAssignmentChange({...assignmentSettings,onlyAssignedCanReply:e.target.checked})}/> Chỉ người phụ trách được trả lời</label>} />
          </div>
        </section>

        <div className="mt-4 grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
          <section className="rounded-3xl border border-neutral-200 bg-white p-5">
            <h4 className="text-lg font-black">Quy tắc phân chia</h4>
            <p className="mt-1 text-sm text-neutral-500">Thứ tự càng cao được xét càng sớm. Tắt một quy tắc sẽ bỏ qua điều kiện đó nhưng vẫn giữ nguyên vị trí.</p>
            <div className="mt-4 space-y-3">{priorities.map((key,index)=><div key={key} className="flex items-center gap-3 rounded-2xl border border-neutral-200 p-4"><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-950 text-sm font-black text-white">{index+1}</div><div className="min-w-0 flex-1"><p className="font-black">{labels[key]}</p><p className="mt-1 text-xs leading-5 text-neutral-500">{descriptions[key]}</p></div><button onClick={()=>movePriority(index,-1)} disabled={index===0} className="rounded-lg border px-2 py-1 disabled:opacity-30">↑</button><button onClick={()=>movePriority(index,1)} disabled={index===priorities.length-1} className="rounded-lg border px-2 py-1 disabled:opacity-30">↓</button><Toggle checked={enabledFor(key)} onChange={(checked)=>toggleFor(key,checked)}/></div>)}</div>
            {assignmentSettings.branchPriorityEnabled && assignmentSettings.draftOwnerPriorityEnabled ? <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"><b>Kiểm tra xung đột:</b> Đúng chi nhánh và người phụ trách đơn nháp có thể cùng áp dụng. Hệ thống ưu tiên quy tắc đứng cao hơn trong danh sách.</div> : null}
          </section>
          <section className="rounded-3xl border border-neutral-200 bg-white p-5">
            <h4 className="text-lg font-black">Mô phỏng thời gian thực</h4>
            <p className="mt-1 text-sm text-neutral-500">Kết quả cập nhật ngay khi thay đổi cấu hình, chưa cần bấm Lưu.</p>
            <div className="mt-5 rounded-3xl bg-neutral-950 p-5 text-white"><p className="text-xs font-bold uppercase tracking-widest text-neutral-400">Khách mới Facebook</p><div className="my-4 h-px bg-white/10"/><p className="text-sm text-neutral-400">Nhân viên sẽ nhận</p><p className="mt-1 text-2xl font-black">{simulated?.staffName || "Chưa có ứng viên phù hợp"}</p>{simulated?.branchName ? <p className="mt-1 text-sm text-neutral-400">Chi nhánh {simulated.branchName}</p> : null}<div className="mt-5 space-y-2 text-sm">{assignmentSettings.requireOnline && <p>✓ Có heartbeat và đang online</p>}{assignmentSettings.branchPriorityEnabled && <p>✓ Ưu tiên đúng chi nhánh</p>}{assignmentSettings.lowestLoadEnabled && <p>✓ Ưu tiên tải thấp</p>}{assignmentSettings.draftOwnerPriorityEnabled && <p>✓ Giữ người phụ trách đơn nháp</p>}</div></div>
          </section>
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
          <section className="rounded-3xl border border-neutral-200 bg-white p-5"><h4 className="text-lg font-black">Nhân viên tham gia và tỷ lệ chia</h4><p className="mt-1 text-sm text-neutral-500">Nhập trọng số cho từng người. Ví dụ A=1, B=2, C=3 thì mục tiêu phân bổ là 1:2:3. Hệ thống vẫn loại nhân viên offline hoặc vượt tải trước khi tính tỷ lệ.</p><div className="mt-4 max-h-[520px] space-y-2 overflow-y-auto">{staffOptions.filter(s=>s.id).map(staff=>{const member=assignmentSettings.members?.find(m=>m.staffId===staff.id);return <div key={staff.id} className="flex items-center gap-3 rounded-2xl border border-neutral-200 p-3"><input type="checkbox" checked={Boolean(member)} onChange={(e)=>updateMember(staff,e.target.checked)}/><div className="min-w-0 flex-1"><p className="truncate font-bold">{staff.name}</p><p className={cx("text-xs font-bold",member?.isOnline?"text-emerald-600":"text-neutral-400")}>{member?.isOnline?"● Đang online":"○ Offline / chưa mở Inbox"}</p></div>{member ? (
                  <div className="flex flex-wrap items-center justify-end gap-3 text-xs">
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={member.receiveMessages}
                        onChange={(e) =>
                          canManageAssignmentSettings && onAssignmentChange({
                            ...assignmentSettings,
                            members: assignmentSettings.members.map((m) =>
                              m.staffId === staff.id
                                ? { ...m, receiveMessages: e.target.checked }
                                : m,
                            ),
                          })
                        }
                      />
                      Tin nhắn
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={member.receiveComments}
                        onChange={(e) =>
                          canManageAssignmentSettings && onAssignmentChange({
                            ...assignmentSettings,
                            members: assignmentSettings.members.map((m) =>
                              m.staffId === staff.id
                                ? { ...m, receiveComments: e.target.checked }
                                : m,
                            ),
                          })
                        }
                      />
                      Bình luận
                    </label>
                    <label className="flex items-center gap-2 rounded-xl bg-neutral-100 px-2.5 py-1.5 font-black">
                      Tỷ lệ
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={Math.max(1, Number(member.weight || 1))}
                        onChange={(e) =>
                          canManageAssignmentSettings && onAssignmentChange({
                            ...assignmentSettings,
                            members: assignmentSettings.members.map((m) =>
                              m.staffId === staff.id
                                ? {
                                    ...m,
                                    weight: Math.max(
                                      1,
                                      Math.min(100, Number(e.target.value || 1)),
                                    ),
                                  }
                                : m,
                            ),
                          })
                        }
                        className="w-14 rounded-lg border border-neutral-200 bg-white px-2 py-1 text-center font-black"
                      />
                    </label>
                  </div>
                ) : null}</div>})}</div></section>
          <section className="rounded-3xl border border-neutral-200 bg-white p-5"><h4 className="text-lg font-black">Nhật ký thay đổi và phân công</h4><p className="mt-1 text-sm text-neutral-500">Theo dõi người được gán, lý do và thời gian hệ thống thực hiện.</p><div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-xs uppercase text-neutral-400"><th className="py-3">Thời gian</th><th>Khách</th><th>Nhân viên</th><th>Lý do</th></tr></thead><tbody>{assignmentHistory.slice(0,50).map((row:any)=><tr key={row.id} className="border-b border-neutral-100"><td className="py-3 whitespace-nowrap">{formatDateTime(row.createdAt)}</td><td>{row.customerName||"—"}</td><td>{row.assignedStaffName||"Chưa gán"}</td><td className="max-w-[440px] truncate">{row.reason||row.action}</td></tr>)}</tbody></table></div></section>
        </div>
        </div>
      </WorkspaceShell>
    );
  }

  if (workspace === "noteSettings") {
    return (
      <WorkspaceShell
        title={title}
        description="Quản lý các mẫu ghi chú dùng chung. Nhân viên chỉ được sử dụng; chỉ Admin hoặc Owner được thêm, sửa và ẩn mẫu."
      >
        <div className="rounded-[28px] border border-neutral-200 bg-white p-5 shadow-sm">
          <div className="max-w-2xl">
            <p className="text-xs font-black uppercase tracking-widest text-neutral-400">
              Mẫu ghi chú dùng chung
            </p>
            <h4 className="mt-2 text-xl font-black">Cài đặt ghi chú</h4>
            <p className="mt-2 text-sm leading-6 text-neutral-500">
              Tên ghi chú được lưu nguyên tiếng Việt có dấu. Khi ẩn, mẫu sẽ
              không còn hiện cho nhân viên nhưng lịch sử ghi chú cũ vẫn được giữ.
            </p>

            <div className="mt-5 flex gap-2">
              <input
                value={newNoteTemplateName}
                onChange={(event) =>
                  onNewNoteTemplateNameChange(event.target.value)
                }
                onKeyDown={(event) => {
                  if (event.key === "Enter") onCreateNoteTemplate();
                }}
                placeholder="Ví dụ: Đợi hàng, Chờ chuyển khoản..."
                className="min-w-0 flex-1 rounded-2xl border border-neutral-200 bg-white px-4 py-3 text-sm outline-none focus:border-neutral-400"
              />
              <button
                type="button"
                onClick={onCreateNoteTemplate}
                className="rounded-2xl bg-neutral-950 px-5 py-3 text-sm font-black text-white"
              >
                Thêm ghi chú
              </button>
            </div>
          </div>

          <div className="mt-6 overflow-hidden rounded-3xl border border-neutral-200">
            {noteTemplates.length ? (
              noteTemplates.map((template, index) => (
                <div
                  key={template.id}
                  className={cx(
                    "flex items-center gap-3 bg-white px-5 py-4",
                    index < noteTemplates.length - 1 &&
                      "border-b border-neutral-100",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate font-bold">
                    {template.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRenameNoteTemplate(template)}
                    className="rounded-xl border border-neutral-200 px-3 py-2 text-xs font-black text-blue-700 hover:bg-blue-50"
                  >
                    Sửa tên
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteNoteTemplate(template)}
                    className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-black text-red-700 hover:bg-red-100"
                  >
                    Ẩn ghi chú
                  </button>
                </div>
              ))
            ) : (
              <div className="px-5 py-10 text-center text-sm text-neutral-500">
                Chưa có mẫu ghi chú dùng chung.
              </div>
            )}
          </div>
        </div>
      </WorkspaceShell>
    );
  }

  if (workspace === "settings") {
    const pageName = getPageName(connectionStatus);
    const pageId = getPageId(connectionStatus);
    const isVerified = Boolean(
      connectionStatus?.graphVerified || connectionStatus?.tokenConfigured,
    );
    const isSubscribed = Boolean(connectionStatus?.subscriptionVerified);

    return (
      <WorkspaceShell
        title={title}
        description="Cấu hình Facebook Page, webhook và quyền Messenger dùng cho hệ thống Omni Inbox."
        connectionStatus={connectionStatus}
      >
        <div className="rounded-[28px] border border-neutral-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-black uppercase tracking-widest text-neutral-400">
                Facebook Page connection
              </p>
              <h4 className="mt-2 text-xl font-black">
                Kết nối Facebook Page thật
              </h4>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-500">
                Màn này đọc cấu hình thật từ backend và gọi Meta Graph API để
                kiểm tra Page, token, webhook subscription. Không còn dữ liệu
                demo.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={connectionLoading}
                onClick={onReloadConnection}
                className="inline-flex items-center gap-2 rounded-2xl border border-neutral-200 px-4 py-2 text-sm font-black text-neutral-700 hover:bg-neutral-50 disabled:cursor-wait disabled:opacity-70"
              >
                <RefreshCw
                  className={cx("h-4 w-4", connectionLoading && "animate-spin")}
                />
                Kiểm tra lại
              </button>
              <button
                type="button"
                disabled={connectionLoading}
                onClick={onSyncConnection}
                className="inline-flex items-center gap-2 rounded-2xl bg-neutral-950 px-4 py-2 text-sm font-black text-white hover:bg-neutral-800 disabled:cursor-wait disabled:opacity-70"
              >
                {connectionLoading ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                {connectionLoading
                  ? "Đang đồng bộ Meta..."
                  : "Đồng bộ Page với Meta"}
              </button>
            </div>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <SettingCard
              label="Facebook Page"
              value={pageName}
              status={isVerified ? "Verified" : "Chưa xác minh"}
              tone={isVerified ? "success" : "muted"}
            />
            <SettingCard
              label="Page ID"
              value={pageId}
              status={connectionStatus?.pageId ? "Live config" : "Env fallback"}
              tone={connectionStatus?.pageId ? "success" : "muted"}
            />
            <SettingCard
              label="Webhook URL"
              value={connectionStatus?.webhookPath || DEFAULT_WEBHOOK_PATH}
              status="Configured"
              tone="success"
            />
            <SettingCard
              label="Subscribed fields"
              value={getConnectionFields(connectionStatus)}
              status={isSubscribed ? "Subscribed" : "Cần đồng bộ"}
              tone={isSubscribed ? "success" : "muted"}
            />
          </div>

          <div className="mt-5 rounded-3xl border border-emerald-100 bg-emerald-50 p-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600" />
              <div>
                <p className="text-sm font-black text-emerald-950">
                  Facebook Page đang dùng cấu hình thật
                </p>
                <p className="mt-1 text-sm leading-6 text-emerald-800">
                  Tin nhắn và sự kiện Messenger của Page {pageName} được đồng bộ
                  qua webhook backend. Một số kiểm tra nâng cao của Meta Graph
                  API có thể yêu cầu quyền đang trong quá trình xét duyệt.
                </p>
              </div>
            </div>
          </div>
        </div>
      </WorkspaceShell>
    );
  }

  return (
    <WorkspaceShell
      title={title}
      description="Khu vực này đã sẵn sàng cho luồng vận hành thật, đang dùng chung dữ liệu hội thoại từ Omni Inbox."
    >
      <div className="grid gap-4 md:grid-cols-3">
        <StatCard label="Hội thoại liên quan" value={total} />
        <StatCard label="Nhãn đã gắn" value={tagged} />
        <StatCard label="Chưa trả lời" value={selectedSummary.open} />
      </div>
      <div className="mt-5 rounded-3xl border border-neutral-200 bg-white p-6">
        <p className="text-lg font-black">{title}</p>
        <p className="mt-2 text-sm leading-6 text-neutral-500">
          Mục này đã có giao diện điều hướng riêng trong Omni Inbox. Khi cần mở
          sâu từng nghiệp vụ, có thể nối thêm API xử lý riêng cho từng màn.
        </p>
        <button
          onClick={onOpenInbox}
          className="mt-5 rounded-2xl bg-neutral-950 px-5 py-3 text-sm font-bold text-white"
        >
          Quay lại hộp thư
        </button>
      </div>
    </WorkspaceShell>
  );
}

function WorkspaceShell({
  title,
  description,
  children,
  connectionStatus,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  connectionStatus?: MetaConnectionStatus | null;
}) {
  return (
    <section className="h-[calc(100vh-80px)] overflow-y-auto p-4">
      <div className="rounded-[28px] border border-neutral-200 bg-white p-6 shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.24em] text-neutral-400">
              The 1970 Omni
            </p>
            <h3 className="mt-2 text-2xl font-black">{title}</h3>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-neutral-500">
              {description}
            </p>
          </div>
          <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-black text-emerald-700">
            {connectionStatus?.graphVerified
              ? "Meta Connected"
              : "Meta Configured"}
          </span>
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}



function Toggle({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return <button type="button" onClick={() => onChange(!checked)} className={cx("relative h-7 w-12 rounded-full transition", checked ? "bg-blue-600" : "bg-neutral-300")}><span className={cx("absolute top-1 h-5 w-5 rounded-full bg-white shadow transition", checked ? "left-6" : "left-1")}/></button>;
}

function DetailedSettingRow({ title, description, control, extra }: { title: string; description: string; control: React.ReactNode; extra?: React.ReactNode }) {
  return <div className="grid gap-4 py-5 md:grid-cols-[1fr_auto]"><div><p className="font-black">{title}</p><p className="mt-1 max-w-3xl text-sm leading-6 text-neutral-500">{description}</p>{extra}</div><div className="flex items-start justify-start md:justify-end">{control}</div></div>;
}

function AssignmentSettingCard({ title, rows, settings, onChange }: { title: string; rows: Array<[string, keyof OmniAssignmentSettings]>; settings: OmniAssignmentSettings; onChange: (value: OmniAssignmentSettings) => void }) {
  return <div className="rounded-3xl border border-neutral-200 bg-white p-5"><h4 className="font-black">{title}</h4><div className="mt-4 space-y-3">{rows.map(([label,key])=><label key={String(key)} className="flex items-center justify-between gap-3 text-sm"><span>{label}</span><input type="checkbox" checked={Boolean(settings[key])} onChange={(e)=>onChange({...settings,[key]:e.target.checked})} className="h-5 w-5"/></label>)}</div></div>;
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-black uppercase tracking-widest text-neutral-400">
        {label}
      </p>
      <p className="mt-3 text-3xl font-black">{value}</p>
    </div>
  );
}

function ChannelHealth({
  label,
  value,
  active,
}: {
  label: string;
  value: number;
  active?: boolean;
}) {
  return (
    <div className="rounded-3xl border border-neutral-200 bg-neutral-50 p-4">
      <div className="flex items-center justify-between">
        <p className="font-bold">{label}</p>
        <span
          className={cx(
            "h-2.5 w-2.5 rounded-full",
            active ? "bg-emerald-500" : "bg-neutral-300",
          )}
        />
      </div>
      <p className="mt-3 text-2xl font-black">{value}</p>
      <p className="text-xs text-neutral-500">hội thoại</p>
    </div>
  );
}

function ReviewCheck({ label, active }: { label: string; active?: boolean }) {
  return (
    <div className="flex items-center justify-between rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-3">
      <span className="text-sm font-black text-neutral-700">{label}</span>
      <span
        className={cx(
          "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-black",
          active
            ? "bg-emerald-50 text-emerald-700"
            : "bg-amber-50 text-amber-700",
        )}
      >
        <span
          className={cx(
            "h-2 w-2 rounded-full",
            active ? "bg-emerald-500" : "bg-amber-500",
          )}
        />
        {active ? "Ready" : "Waiting"}
      </span>
    </div>
  );
}

function SettingCard({
  label,
  value,
  status,
  tone = "success",
}: {
  label: string;
  value: string;
  status: string;
  tone?: "success" | "muted";
}) {
  return (
    <div className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-black uppercase tracking-widest text-neutral-400">
            {label}
          </p>
          <p className="mt-2 break-words font-bold">{value}</p>
        </div>
        <span
          className={cx(
            "shrink-0 rounded-full px-2.5 py-1 text-[11px] font-black",
            tone === "success"
              ? "bg-emerald-50 text-emerald-700"
              : "bg-neutral-100 text-neutral-500",
          )}
        >
          {status}
        </span>
      </div>
    </div>
  );
}

function SidebarGroup({
  title,
  items,
  active,
  badge,
}: {
  title: string;
  items: string[];
  active: boolean;
  badge?: number;
}) {
  if (!items.length) {
    return (
      <button
        className={cx(
          "flex w-full items-center justify-between rounded-3xl px-5 py-4 text-left font-bold",
          active
            ? "bg-neutral-950 text-white"
            : "bg-white text-neutral-900 hover:bg-neutral-50",
        )}
      >
        {title}
      </button>
    );
  }

  return (
    <div className="rounded-3xl border border-neutral-200 bg-white p-3">
      <div className="mb-2 flex items-center justify-between px-2 pt-1 text-sm font-bold">
        <span>{title}</span>
        {!!badge && (
          <span className="rounded-full bg-red-500 px-2 py-0.5 text-xs text-white">
            {badge}
          </span>
        )}
      </div>
      <div className="space-y-1">
        {items.map((item, index) => {
          const isActive = active && index === 0;
          return (
            <button
              key={item}
              className={cx(
                "flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-left text-sm font-semibold",
                isActive
                  ? "bg-blue-50 text-blue-700"
                  : "text-neutral-600 hover:bg-neutral-50",
              )}
            >
              <span>{item}</span>
              {isActive && !!badge && (
                <span className="rounded-full bg-blue-600 px-2 py-0.5 text-xs text-white">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-2 py-1.5">
      <p className="text-[9px] font-semibold uppercase tracking-tight text-neutral-400">
        {label}
      </p>
      <p className="text-sm font-bold tabular-nums">{value}</p>
    </div>
  );
}

function ConversationRow({
  item,
  active,
  onClick,
}: {
  item: OmniConversation;
  active: boolean;
  onClick: () => void;
}) {
  const tags = item.tags || [];
  const unreadCount = Number(item.unreadCount || 0);
  return (
    <button
      type="button"
      data-conversation-id={item.id}
      onClick={onClick}
      className={cx(
        "relative flex w-full items-start gap-2 border-b border-neutral-100 px-2.5 py-1.5 text-left transition-colors",
        active
          ? "bg-blue-100 ring-1 ring-inset ring-blue-200"
          : "bg-white hover:bg-neutral-50",
        active && "before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-blue-600",
      )}
    >
      <div className="relative mt-0.5 shrink-0">
        <Avatar
          src={item.customer?.avatarUrl || ""}
          name={customerName(item)}
          size="sm"
        />
        <span className="absolute -bottom-0.5 -right-0.5 flex scale-75 items-center justify-center rounded-full bg-white ring-2 ring-white">
          {channelBadge(item.channel)}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline justify-between gap-1.5">
          <p className={cx(
            "min-w-0 flex-1 truncate text-[12px] leading-[16px]",
            unreadCount > 0 ? "font-bold text-neutral-950" : "font-semibold text-neutral-800",
          )}>
            {customerName(item)}
          </p>
          <span className="shrink-0 text-right text-[10px] leading-3 tabular-nums text-neutral-400">
            <span className="block">{formatTime(item.lastMessageAt)}</span>
            {conversationDate(item.lastMessageAt) && <span className="block text-[9px]">{conversationDate(item.lastMessageAt)}</span>}
          </span>
        </div>
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
          <p className={cx(
            "min-w-0 flex-1 truncate text-[11px] leading-[15px]",
            unreadCount > 0 ? "font-semibold text-blue-800" : "text-neutral-500",
          )}>
            {item.lastMessageText || "Chưa có nội dung"}
          </p>
          {unreadCount > 0 ? (
            <span className="flex h-[17px] min-w-[17px] shrink-0 items-center justify-center rounded-full bg-[#1877F2] px-1 text-[10px] font-bold text-white">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          ) : null}
        </div>
        <div className="mt-0.5 flex min-w-0 flex-wrap items-start gap-x-1 gap-y-0.5 leading-[13px]">
          <span className={cx(
            "max-w-full min-w-0 rounded bg-neutral-100 px-1.5 py-px text-[9px] font-medium text-neutral-500 break-words",
            !item.assigneeName && "bg-amber-50 text-amber-700",
          )} title={item.assigneeName || "Chưa gán"}>
            {item.assigneeName || "Chưa gán"}
          </span>
          {tags.map((tag) => (
            <span
              key={tag.id || tag.tag}
              title={tag.tag}
              className="max-w-full min-w-0 rounded bg-blue-50 px-1.5 py-px text-[9px] font-medium text-blue-600 break-words"
            >
              {tag.tag}
            </span>
          ))}
        </div>
      </div>
    </button>
  );
}

function MetaAdReferralCard({
  conversation,
}: {
  conversation: OmniConversation;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-neutral-100 px-4 py-3">
        <div>
          <p className="text-xs font-black uppercase tracking-widest text-blue-600">
            Nguồn bài viết Facebook
          </p>
          <p className="mt-1 text-sm font-bold text-neutral-700">
            Khách nhắn tin từ bài viết quảng cáo
          </p>
        </div>
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-600 text-sm font-black text-white">
          f
        </div>
      </div>

      <div className="flex gap-4 p-4">
        {conversation.adImageUrl ? (
          <img
            src={conversation.adImageUrl}
            alt=""
            className="h-24 w-24 shrink-0 rounded-xl object-cover"
            loading="lazy"
          />
        ) : null}

        <div className="min-w-0 flex-1">
          {conversation.adBody ? (
            <p className="line-clamp-4 whitespace-pre-wrap text-sm leading-6 text-neutral-600">
              {conversation.adBody}
            </p>
          ) : (
            <p className="text-sm text-neutral-500">
              Mở bài viết để xem nội dung quảng cáo khách đã nhắn từ đó.
            </p>
          )}

          {conversation.adUrl ? (
            <a
              href={conversation.adUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex rounded-xl bg-blue-600 px-3 py-2 text-xs font-black text-white hover:bg-blue-700"
            >
              Xem bài viết trên Facebook
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function InboxAction({ label, active, onClick, children }: { label: string; active?: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-label={label} onClick={onClick} className={cx("group relative flex h-8 w-8 items-center justify-center rounded-md border transition-colors hover:bg-neutral-200 focus-visible:outline focus-visible:outline-blue-500", active ? "border-blue-200 bg-blue-50 text-blue-600" : "border-neutral-200 bg-neutral-50")}>
    {children}
    <span aria-hidden="true" className="pointer-events-none invisible absolute right-0 top-full z-50 mt-1 whitespace-nowrap rounded bg-neutral-900 px-2 py-1 text-[11px] font-medium text-white group-hover:visible group-focus-visible:visible">{label}</span>
  </button>;
}

function MessageBubble({
  message,
  groupedImages = [],
  avatar,
  name,
}: {
  message: OmniMessage;
  groupedImages?: OmniMessage[];
  avatar: string;
  name: string;
}) {
  const isOut = message.direction === "OUT";
  const senderLabel = String(
    (message as any)?.senderName || (isOut ? "The 1970" : name) || "Không rõ người gửi",
  ).trim();

  return (
    <div className={cx("flex gap-2", isOut && "justify-end")}>
      {!isOut && <div className="origin-top-left scale-75 -mr-2"><Avatar src={avatar} name={name} size="sm" /></div>}

      <div className={cx("max-w-[86%] min-w-0", isOut && "text-right")}>
        <div
          className={cx(
            "mb-0.5 flex items-center gap-1 text-[10px] font-medium text-neutral-500",
            isOut && "justify-end",
          )}
        >
          <span>{senderLabel}</span>
          <span aria-hidden="true">•</span>
          <span>{formatMessageDateTime(message.sentAt)}</span>
        </div>
        <div
          className={cx(
            "inline-block rounded-xl px-3 py-1.5 text-[13px] shadow-sm",
            isOut
              ? "rounded-br-md bg-blue-600 text-white"
              : "rounded-bl-md bg-white text-neutral-800 ring-1 ring-neutral-200",
          )}
        >
          {message.text && (
            <p className="whitespace-pre-wrap text-left leading-5">
              {message.text}
            </p>
          )}
          {groupedImages.length > 0 ? (
            <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-4">
              {[message, ...groupedImages].map(img => <MessageImage key={img.id} messageId={img.id} src={img.attachmentUrl!} isOut={isOut} compact />)}
            </div>
          ) : message.attachmentUrl && message.type !== "FILE" && (
            <MessageImage
              messageId={message.id}
              src={message.attachmentUrl}
              isOut={isOut}
            />
          )}
          {message.attachmentUrl && message.type === "FILE" && (
            <a
              href={message.attachmentUrl}
              target="_blank"
              rel="noreferrer"
              className={cx(
                "mt-2 flex max-w-sm items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold underline",
                isOut ? "border-white/30 text-white" : "border-neutral-200 text-blue-600",
              )}
            >
              <Paperclip className="h-4 w-4 shrink-0" />
              <span className="truncate">{message.text || "Tệp đính kèm"}</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}


function MessageImage({
  compact = false,
  messageId,
  src,
  isOut,
}: {
  compact?: boolean;
  messageId: string;
  src: string;
  isOut: boolean;
}) {
  const [currentSrc, setCurrentSrc] = useState(src);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const refreshAttemptedRef = useRef(false);

  useEffect(() => {
    setCurrentSrc(src);
    setPreviewFailed(false);
    setFailed(false);
    setRefreshing(false);
    refreshAttemptedRef.current = false;
  }, [messageId, src]);

  const refreshAttachmentUrl = useCallback(async () => {
    if (!messageId || String(messageId).startsWith("optimistic-")) {
      setFailed(true);
      return;
    }
    if (refreshing) return;

    setRefreshing(true);
    try {
      const result: any = await apiJson(
        `/omni-inbox/messages/${encodeURIComponent(messageId)}/refresh-attachment`,
        { method: "POST" },
      );
      const nextUrl = String(result?.attachmentUrl || "").trim();
      if (!nextUrl) throw new Error("Meta không trả URL ảnh mới.");

      setCurrentSrc(nextUrl);
      setPreviewFailed(false);
      setFailed(false);
      refreshAttemptedRef.current = true;
    } catch {
      setFailed(true);
    } finally {
      setRefreshing(false);
    }
  }, [messageId, refreshing]);

  if (failed) {
    return (
      <button
        type="button"
        onClick={() => void refreshAttachmentUrl()}
        disabled={refreshing}
        className={cx(
          "mt-2 block w-full rounded-xl border px-3 py-2 text-left text-xs font-semibold underline",
          isOut
            ? "border-white/30 text-white"
            : "border-neutral-200 text-blue-600",
          refreshing && "opacity-60",
        )}
      >
        {refreshing
          ? "Đang tải lại ảnh từ Meta..."
          : "Không tải được ảnh — bấm để tải lại từ Meta"}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => openOmniImagePreview(currentSrc)}
      className={cx("block max-w-full overflow-hidden rounded-lg text-left", compact ? "w-[160px]" : "mt-1")}
      title="Bấm để xem nhanh ảnh"
    >
      <img
        src={previewFailed ? currentSrc : omniPreviewImageUrl(currentSrc, 480)}
        alt="Ảnh trong hội thoại"
        className={cx("max-w-full rounded-lg object-contain", compact ? "h-[160px] w-full bg-neutral-100" : "max-h-64")}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => {
          // A missing derivative falls back once to the stored attachment URL.
          if (!previewFailed && omniPreviewImageUrl(currentSrc, 480) !== currentSrc) {
            setPreviewFailed(true);
            return;
          }
          // URL ảnh Messenger/Facebook CDN có thời hạn. Lần lỗi đầu tiên tự xin URL
          // mới từ Graph API; chỉ hiện nút lỗi nếu Meta cũng không refresh được.
          if (!refreshAttemptedRef.current) {
            refreshAttemptedRef.current = true;
            void refreshAttachmentUrl();
            return;
          }
          setFailed(true);
        }}
      />
    </button>
  );
}


function AvatarImage({ src, name, size, sizeClass }: {
  src: string;
  name: string;
  size: "sm" | "md" | "lg" | "xl";
  sizeClass: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (failed) return <Avatar name={name} size={size} />;
  return <img src={src} alt="" loading="lazy"
    className={cx("shrink-0 rounded-full object-cover", sizeClass)}
    onError={() => setFailed(true)} />;
}

function Avatar({
  src,
  name,
  size,
}: {
  src?: string;
  name: string;
  size: "sm" | "md" | "lg" | "xl";
}) {
  const sizeClass =
    size === "sm"
      ? "h-8 w-8 text-xs"
      : size === "md"
        ? "h-11 w-11 text-sm"
        : size === "lg"
          ? "h-12 w-12 text-sm"
          : "h-16 w-16 text-lg";

  // Avatar URLs can expire; never show a broken-image icon.
  // This image falls back to the customer's initial without any request to Meta.
  if (src) {
    return <AvatarImage src={src} name={name} size={size} sizeClass={sizeClass} />;
  }

  const initial = String(name || "?")
    .trim()
    .charAt(0)
    .toUpperCase();

  return (
    <div
      className={cx(
        "flex shrink-0 items-center justify-center rounded-full bg-neutral-950 font-black text-white",
        sizeClass,
      )}
    >
      {initial}
    </div>
  );
}

function InfoRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-9 w-9 items-center justify-center rounded-2xl border border-neutral-200 text-neutral-500">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-neutral-400">{label}</p>
        <p className="truncate text-sm font-bold">{value}</p>
      </div>
    </div>
  );
}

function Panel({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="border-b border-neutral-200 py-5">
      <h4 className="mb-3 text-sm font-black">{title}</h4>
      {children}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-3 p-5">
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="flex animate-pulse gap-3">
          <div className="h-11 w-11 rounded-full bg-neutral-100" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-1/2 rounded bg-neutral-100" />
            <div className="h-3 w-4/5 rounded bg-neutral-100" />
            <div className="h-3 w-1/3 rounded bg-neutral-100" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ChatSkeleton() {
  return (
    <div className="space-y-4">
      {Array.from({ length: 5 }).map((_, index) => (
        <div
          key={index}
          className={cx("flex animate-pulse", index % 2 === 1 && "justify-end")}
        >
          <div className="h-12 w-72 rounded-3xl bg-neutral-100" />
        </div>
      ))}
    </div>
  );
}
