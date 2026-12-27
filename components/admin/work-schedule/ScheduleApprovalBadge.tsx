"use client";
import {useEffect,useState} from "react";
import {apiFetch} from "@/lib/api";
export default function ScheduleApprovalBadge(){
 const [count,setCount]=useState(0);
 useEffect(()=>{let alive=true;let running=false;const poll=async()=>{if(running)return;running=true;try{
 const res=await apiFetch("/work-schedule/pending-count",{method:"GET",redirectOnUnauthorized:false,timeoutMs:10000});
 const d=res.ok?await res.json():null;if(alive)setCount(Number.isInteger(d?.count)&&d.count>0?d.count:0);
 }catch{if(alive)setCount(0)}finally{running=false}};
 void poll();const timer=setInterval(poll,30000);window.addEventListener("focus",poll);return()=>{alive=false;clearInterval(timer);window.removeEventListener("focus",poll)}},[]);
 if(!count)return null;
 return <a href="/work-schedule?tab=requests" title="Yêu cầu đổi ca chờ duyệt" className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs font-medium text-amber-900">Duyệt lịch <span className="rounded-full bg-red-600 px-1.5 text-white">{count}</span></a>
}
