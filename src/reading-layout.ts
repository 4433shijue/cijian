import { useState } from "react";

interface ReadingLayout {
  toolbarCollapsed: boolean;
  composerCollapsed: boolean;
}

// Only presentation choices live here. Story text and model context stay in IndexedDB.
export function useReadingLayout(storyId: string, mobile = false, readFirst = false) {
  const key = "cijian:reading-layout:" + storyId;
  const read = (storageKey: string): Partial<ReadingLayout> => {
    try {
      return JSON.parse(sessionStorage.getItem(storageKey) || "{}") || {};
    } catch {
      return {};
    }
  };
  const mobileKey = "cijian:mobile-reading-layout:" + storyId;
  const [wide, setWide] = useState(() => read(key));
  const [phone, setPhone] = useState(() => read(mobileKey));
  const saved = mobile ? phone : wide;
  const layout = {toolbarCollapsed: saved.toolbarCollapsed ?? mobile,
    composerCollapsed: saved.composerCollapsed ?? (mobile && readFirst)};
  const changeLayout = (patch: Partial<ReadingLayout>) => {
    (mobile ? setPhone : setWide)((current) => {
      const next = { ...current, ...patch };
      try {
        sessionStorage.setItem(mobile ? mobileKey : key, JSON.stringify(next));
      } catch {
        /* Still usable without storage. */
      }
      return next;
    });
  };
  return [layout, changeLayout] as const;
}
