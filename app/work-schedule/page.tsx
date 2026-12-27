import AdminShell from "@/components/admin/AdminShell";
import WorkSchedule from "@/components/admin/work-schedule/WorkSchedule";

export default function Page() {
  return (
    <AdminShell title="Lịch làm việc">
      <WorkSchedule />
    </AdminShell>
  );
}
