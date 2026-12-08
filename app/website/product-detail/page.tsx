import AdminShell from "@/components/admin/AdminShell";
import PagePermissionGuard from "@/components/admin/PagePermissionGuard";
import WebsiteHomepagePageClient from "@/components/admin/website/WebsiteHomepagePageClient";

export default function Page() {
  return (
    <AdminShell title="Chi tiết sản phẩm">
      <PagePermissionGuard permission="website.view">
        <WebsiteHomepagePageClient detailOnly />
      </PagePermissionGuard>
    </AdminShell>
  );
}
