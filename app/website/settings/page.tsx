import AdminShell from "@/components/admin/AdminShell";
import PagePermissionGuard from "@/components/admin/PagePermissionGuard";
import WebsiteSettingsPageClient from "@/components/admin/website/WebsiteSettingsPageClient";

export default function WebsiteSettingsPage() {
  return (
    <AdminShell title="Cài đặt website">
      <PagePermissionGuard permission="website.view">
        <WebsiteSettingsPageClient />
      </PagePermissionGuard>
    </AdminShell>
  );
}
