import AdminShell from "@/components/admin/AdminShell";
import Chat from "@/components/admin/internal-chat/Chat";
export default function InternalChatPage() {
  return (
    <AdminShell title="Trao đổi nội bộ">
      <Chat />
    </AdminShell>
  );
}
