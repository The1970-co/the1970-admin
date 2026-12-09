import AdminShell from "@/components/admin/AdminShell";
import PagePermissionGuard from "@/components/admin/PagePermissionGuard";
import WebsiteInspirationClient from "@/components/admin/website/WebsiteInspirationClient";

export default function Page() {
  return (
    <AdminShell title="Style Inspiration">
      <PagePermissionGuard permission="website.view">
        <WebsiteInspirationClient />
      </PagePermissionGuard>
    </AdminShell>
  );
}
