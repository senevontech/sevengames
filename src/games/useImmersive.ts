/* Takes a game edge-to-edge on phones: real fullscreen where the browser allows it, a fixed layer
   over the page everywhere else (iPhone). The element gets `on` back as state; give it a class with
   position: fixed. While on, html has the class `im-on`, positioned ancestors are lifted above the
   site's bars, and useImmersive.css switches off the game page's scaling transform (FitBox). */
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import "./useImmersive.css";

export const isPhone = () => Boolean(window.matchMedia?.("(pointer: coarse)").matches) && Math.min(window.innerWidth, window.innerHeight) < 820;

export function useImmersive(root: RefObject<HTMLElement | null>, orientation?: "landscape" | "portrait") {
  const [on, setOn] = useState(false);
  const lifted = useRef<{ el: HTMLElement; z: string }[]>([]);

  const drop = useCallback(() => {
    for (const l of lifted.current) l.el.style.zIndex = l.z;
    lifted.current = [];
    document.documentElement.classList.remove("im-on");
    setOn(false);
  }, []);

  const enter = useCallback(() => {
    const el = root.current;
    if (!el || document.documentElement.classList.contains("im-on")) return;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (getComputedStyle(p).position === "static") continue;
      lifted.current.push({ el: p, z: p.style.zIndex });
      p.style.zIndex = "2147483000";
    }
    document.documentElement.classList.add("im-on");
    setOn(true);
    if (el.requestFullscreen && !document.fullscreenElement)
      el.requestFullscreen({ navigationUI: "hide" })
        .then(() => (orientation ? (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.(orientation) : undefined))
        .catch(() => {}); // the fixed layer is enough
  }, [root, orientation]);

  const exit = useCallback(() => {
    drop();
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }, [drop]);

  // Leaving real fullscreen (back gesture, a message from another app) keeps the layer: the game
  // still covers the page, and only the game itself takes it down with exit().
  useEffect(
    () => () => {
      if (document.documentElement.classList.contains("im-on")) exit();
    },
    [exit],
  );

  return { on, enter, exit };
}
