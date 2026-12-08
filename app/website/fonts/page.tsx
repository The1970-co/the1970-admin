import AdminShell from "@/components/admin/AdminShell";
import PagePermissionGuard from "@/components/admin/PagePermissionGuard";
import WebsiteFontsClient from "@/components/admin/website/WebsiteFontsClient";

export default function Page() {
  return (
    <AdminShell title="Thư viện font">
      <PagePermissionGuard permission="website.view">
        <WebsiteFontsClient />
      </PagePermissionGuard>
    </AdminShell>
  );
}
