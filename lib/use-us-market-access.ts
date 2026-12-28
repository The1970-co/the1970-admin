"use client";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

export function useUsMarketAccess(
  user: any,
  ready: boolean,
  refreshKey: string,
) {
  const id = user?.id ? String(user.id) : "";
  const admin = [
    user?.role,
    ...(Array.isArray(user?.roles) ? user.roles : []),
  ].some((r) => ["admin", "owner"].includes(String(r || "").toLowerCase()));
  const key = JSON.stringify([id, refreshKey]);
  const [grant, setGrant] = useState<{ key: string; allowed: boolean } | null>(
    null,
  );
  useEffect(() => {
    if (!ready || !id || admin) return;
    let active = true;
    void apiFetch("/us/admin/access", {
      method: "GET",
      cache: "no-store",
      redirectOnUnauthorized: false,
      timeoutMs: 10000,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((v) => {
        if (active) setGrant({ key, allowed: v?.allowed === true });
      })
      .catch(() => {
        if (active) setGrant({ key, allowed: false });
      });
    return () => {
      active = false;
    };
  }, [ready, id, admin, key]);
  return !!(ready && id && (admin || (grant?.key === key && grant.allowed)));
}
