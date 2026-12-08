import AdminShell from "@/components/admin/AdminShell";
import PagePermissionGuard from "@/components/admin/PagePermissionGuard";
import WebsiteNavigationPageClient from "@/components/admin/website/WebsiteNavigationPageClient";

export default function Page() {
  return (
    <AdminShell title="Giao diện trang danh mục">
      <PagePermissionGuard permission="website.view">
        <WebsiteNavigationPageClient collectionsOnly />
      </PagePermissionGuard>
    </AdminShell>
  );
}
