import AdminShell from "@/components/admin/AdminShell";
import PagePermissionGuard from "@/components/admin/PagePermissionGuard";
import WebsiteLandingPagesClient from "@/components/admin/website/WebsiteLandingPagesClient";

export default function Page() {
  return (
    <AdminShell title="Landing Page">
      <PagePermissionGuard permission="website.view">
        <WebsiteLandingPagesClient />
      </PagePermissionGuard>
    </AdminShell>
  );
}
