import { useLayoutEffect, useSyncExternalStore } from "react";

const query = "(max-width: 700px)";
const subscribe = (notify: () => void) => {
  const media = matchMedia(query);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};
export function useMobileLayout() {
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches, () => false);
}

export function useMobileViewport(active: boolean) {
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!active || !viewport) return;
    const style = document.documentElement.style;
    const measure = () => {
      // Pin the editor to the visible area when an on-screen keyboard overlays the layout viewport.
      if (viewport.scale !== 1) return;
      style.setProperty("--play-height", viewport.height + "px");
      style.setProperty("--play-inset", Math.max(0, innerHeight - viewport.height - viewport.offsetTop) + "px");
    };
    measure();
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
      style.removeProperty("--play-height");
      style.removeProperty("--play-inset");
    };
  }, [active]);
}
export function recentWork(id?: string) {
  try {
    if (id) localStorage.setItem("cijian:last-open-work", id);
    return localStorage.getItem("cijian:last-open-work");
  } catch { return null; }
}
