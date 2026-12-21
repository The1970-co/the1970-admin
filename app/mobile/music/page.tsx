"use client";

import { useEffect,useState } from "react";
import styles from "@/components/admin/music/MusicStudio.module.css";
import { getCurrentUserFromStorage } from "@/lib/current-user";
import MobileBottomNav from "@/components/mobile/MobileBottomNav";
import { MusicDashboardContent } from "@/components/admin/music/MusicDashboard";

export default function MobileMusicPage(){
  const [checked,setChecked]=useState(false),[user,setUser]=useState<any>(null);
  useEffect(()=>{
    const sync=()=>{setUser(getCurrentUserFromStorage());setChecked(true);};
    sync();
    window.addEventListener("the1970:auth-changed",sync);window.addEventListener("storage",sync);window.addEventListener("focus",sync);
    return()=>{window.removeEventListener("the1970:auth-changed",sync);window.removeEventListener("storage",sync);window.removeEventListener("focus",sync);};
  },[]);
  return <div className={styles.mobileMusicPage+" min-h-full bg-neutral-50 px-3 pb-3 text-neutral-950"}>
    {!checked?<p className="py-6 text-center text-xs text-neutral-500">Đang tải…</p>:<MusicDashboardContent user={user} mobile/>}
    <MobileBottomNav/>
  </div>;
}
