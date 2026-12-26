"use client";

import { API_BASE } from "@/lib/api-base";
import { getMobileToken } from "@/lib/mobile-auth-token";
import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { useEffect, useState } from "react";
import {
  getCurrentUserFromStorage,
  getActiveBranchIdFromStorage,
  getCurrentUserPermissions,
} from "@/lib/current-user";
import { usePathname } from "next/navigation";
import { ChatButton, openFromPush } from "../admin/internal-chat/Chat";
function identity() {
  const user = getCurrentUserFromStorage();
  if (!user?.id) return { key: "", branch: "", chat: false };
  const branch = getActiveBranchIdFromStorage(user);
  const keys = getCurrentUserPermissions(
    user,
    branch,
  );
  const roles = [user.role, ...(Array.isArray(user.roles) ? user.roles : [])];
  const chat =
    roles.some((r) => ["admin", "owner"].includes(String(r).toLowerCase())) ||
    keys.includes("*") ||
    keys.includes("menu.internal_chat");
  return { key: JSON.stringify([user.id, branch, chat]), branch, chat };
}

function rememberDebug(message: string, extra?: unknown) {
  if (typeof window === "undefined") return;
  try {
    const line = `[${new Date().toISOString()}] ${message}${extra ? ` ${JSON.stringify(extra)}` : ""}`;
    console.info("[MobilePush]", message, extra ?? "");
    localStorage.setItem("the1970_mobile_push_debug", line);
  } catch {
    // Debug logging must never prevent registration.
  }
}

export default function MobilePushBootstrap() {
  const path = usePathname() || "";
  const [account, setAccount] = useState({ key: "", branch: "", chat: false });
  useEffect(() => {
    const check = () => {
      const next = identity();
      setAccount((prev) => (prev.key === next.key ? prev : next));
    };
    check();
    window.addEventListener("focus", check);
    window.addEventListener("storage", check);
    const interval = setInterval(check, 3000);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", check);
      window.removeEventListener("storage", check);
    };
  }, [path]);
  useEffect(() => {
    if (account.key) window.dispatchEvent(new Event("chat:register"));
  }, [account.key]);
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let disposed = false;
    let apnsToken = "";
    let synced = false;
    let sending = false;
    let registering = false;
    let lastRegisterAt = 0;
    const listeners: Array<{ remove: () => Promise<void> }> = [];

    async function syncToServer(force = false) {
      if (disposed || !apnsToken || sending || (synced && !force)) return;
      const owner = identity();
      const jwt = await getMobileToken();
      if (disposed || owner.key !== identity().key) return;
      if (!jwt) {
        rememberDebug("APNs token pending: waiting for login", {
          suffix: apnsToken.slice(-6),
        });
        return;
      }

      sending = true;
      try {
        const response = await fetch(`${API_BASE}/mobile/push/register`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${jwt}`,
            "x-active-branch-id": owner.branch,
          },
          body: JSON.stringify({
            platform: "ios",
            provider: "apns",
            token: apnsToken,
            chatVersion: 3,
          }),
        });
        if (!response.ok) {
          synced = false;
          rememberDebug("push register failed", {
            status: response.status,
            suffix: apnsToken.slice(-6),
          });
          return;
        }
        synced = owner.key === identity().key;
        rememberDebug("push register success", {
          suffix: apnsToken.slice(-6),
          status: response.status,
        });
      } catch (error) {
        synced = false;
        rememberDebug("push register network error", String(error));
      } finally {
        sending = false;
      }
    }

    async function requestNativeToken() {
      if (disposed || registering || Date.now() - lastRegisterAt < 10000)
        return;
      registering = true;
      lastRegisterAt = Date.now();
      try {
        const permission = await PushNotifications.checkPermissions();
        if (permission.receive !== "granted") {
          rememberDebug("push permission not granted", permission);
          return;
        }
        await PushNotifications.register();
        rememberDebug("APNs register requested");
      } catch (error) {
        rememberDebug("APNs register failed", String(error));
      } finally {
        registering = false;
      }
    }

    async function setup() {
      try {
        // Do not removeAllListeners: other parts of the app may own their listeners.
        listeners.push(
          await PushNotifications.addListener("registration", ({ value }) => {
            if (disposed) return;
            if (apnsToken !== value) synced = false;
            apnsToken = value || "";
            rememberDebug("APNs token received", {
              suffix: apnsToken.slice(-6),
              length: apnsToken.length,
            });
            void syncToServer();
          }),
        );
        listeners.push(
          await PushNotifications.addListener("registrationError", (error) => {
            rememberDebug("APNs registration error", error);
          }),
        );
        listeners.push(
          await PushNotifications.addListener(
            "pushNotificationReceived",
            (event) => {
              if (!disposed && event.data?.type === "internal_chat")
                window.dispatchEvent(new Event("chat:sync"));
            },
          ),
        );
        listeners.push(
          await PushNotifications.addListener(
            "pushNotificationActionPerformed",
            (event) => {
              if (disposed) return;
              const data = event.notification.data || {};
              if (data.type === "internal_chat") {
                openFromPush(data.roomId);
                return;
              }
              const orderId = data.orderId || data.order_id;
              if (data.type === "meta_autopilot")
                window.location.href = "/mobile/autopilot";
              else if (orderId)
                window.location.href = `/mobile/orders/${encodeURIComponent(String(orderId))}`;
              else if (
                data.type === "business_report" &&
                (data.kind === "product" || data.kind === "product_test")
              ) {
                const day = /^\d{4}-\d{2}-\d{2}$/.test(String(data.day || ""))
                  ? `?day=${encodeURIComponent(String(data.day))}`
                  : "";
                window.location.href = `/mobile/reports/products${day}`;
              } else if (data.type === "business_report") {
                const day = /^\d{4}-\d{2}-\d{2}$/.test(String(data.day || ""))
                  ? `?day=${encodeURIComponent(String(data.day))}`
                  : "";
                window.location.href = `/mobile/reports/business${day}`;
              } else window.location.href = "/mobile";
            },
          ),
        );

        let permission = await PushNotifications.checkPermissions();
        if (
          permission.receive === "prompt" ||
          permission.receive === "prompt-with-rationale"
        ) {
          permission = await PushNotifications.requestPermissions();
        }
        rememberDebug("push permission", permission);
        if (!disposed && permission.receive === "granted")
          await requestNativeToken();
      } catch (error) {
        rememberDebug("push bootstrap failed", String(error));
      }
    }

    const onResume = () => {
      if (disposed) return;
      // Reassign the token to whichever account is currently logged in.
      if (apnsToken) void syncToServer(true);
      else void requestNativeToken();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") onResume();
    };
    window.addEventListener("chat:register", onResume);
    window.addEventListener("focus", onResume);
    document.addEventListener("visibilitychange", onVisibility);

    // If APNs registration happens before JWT is stored, retry after login.
    const retry = window.setInterval(() => {
      if (disposed || document.visibilityState !== "visible") return;
      if (apnsToken) void syncToServer();
      else void requestNativeToken();
    }, 15000);

    void setup();

    return () => {
      disposed = true;
      window.clearInterval(retry);
      window.removeEventListener("chat:register", onResume);
      window.removeEventListener("focus", onResume);
      document.removeEventListener("visibilitychange", onVisibility);
      listeners.forEach((listener) => {
        void listener.remove();
      });
    };
  }, []);

  return account.chat && !path.includes("/login") ? (
    <ChatButton mobile key={account.key} />
  ) : null;
}
