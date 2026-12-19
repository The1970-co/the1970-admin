"use client";

import React, { useEffect, useState } from "react";
import VietnameseInbox from "./MessagesPageClient.vi";
import EnglishInbox from "./MessagesPageClient.en";

type Props = React.ComponentProps<typeof VietnameseInbox>;
type Language = "vi" | "en";
const STORAGE_KEY = "omni-inbox-language";

export default function MessagesPageClient(props: Props) {
  const [language, setLanguage] = useState<Language | null>(null);
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("omniLang");
    let saved: string | null = null;
    try { saved = window.localStorage.getItem(STORAGE_KEY); } catch {}
    setLanguage(requested === "en" || requested === "vi" ? requested : saved === "en" ? "en" : "vi");
  }, []);

  function changeLanguage(next: Language) {
    if (next === language) return;
    const message = language === "en"
      ? "Switch language and reload Inbox? Finish sending messages and save any drafts first."
      : "Đổi ngôn ngữ và tải lại Inbox? Hãy gửi xong tin nhắn và lưu nội dung đang soạn trước.";
    if (!window.confirm(message)) return;
    try { window.localStorage.setItem(STORAGE_KEY, next); } catch {}
    const url = new URL(window.location.href);
    url.searchParams.set("omniLang", next);
    window.location.assign(url.toString());
  }

  if (!language) return null;
  const Inbox = language === "en" ? EnglishInbox : VietnameseInbox;
  return (
    <>
      <Inbox {...props} />
      <div className="fixed bottom-3 left-3 z-[60] flex items-center gap-1 rounded-lg border border-neutral-200 bg-white p-1 text-xs font-semibold shadow-md" aria-label="Omni Inbox language">
        {(["vi", "en"] as const).map((item) => (
          <button key={item} type="button" aria-pressed={language === item}
            onClick={() => changeLanguage(item)}
            className={language === item ? "rounded-md bg-neutral-900 px-2 py-1 text-white" : "rounded-md px-2 py-1 text-neutral-600 hover:bg-neutral-100"}>
            {item.toUpperCase()}
          </button>
        ))}
      </div>
    </>
  );
}
