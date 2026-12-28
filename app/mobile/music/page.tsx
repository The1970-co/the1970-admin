"use client";
import { useAuth } from "@/components/admin/auth/AuthProvider";
import { MusicDashboardContent } from "@/components/admin/music/MusicDashboard";
import MobileBottomNav from "@/components/mobile/MobileBottomNav";
import { isOwnerUser } from "@/lib/current-user";
export default function MobileMusicPage() {
  const { user, loading, checked } = useAuth();
  return (
    <div className="min-h-full bg-[#f5f5f7] px-3 py-3 text-neutral-950">
      {!checked || loading ? (
        <p>Đang tải…</p>
      ) : isOwnerUser(user) ? (
        <MusicDashboardContent user={user} mobile />
      ) : (
        <p>Chỉ quản trị viên được quản lý âm nhạc.</p>
      )}
      <MobileBottomNav />
    </div>
  );
}
