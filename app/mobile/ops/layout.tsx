import AdminShell from "@/components/admin/AdminShell";
import { Suspense, type ReactNode } from "react";
export const dynamic = "force-dynamic";
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <AdminShell>
      <Suspense fallback={<p>Đang tải…</p>}>{children}</Suspense>
    </AdminShell>
  );
}
