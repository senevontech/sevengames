/* Tells search engines which pages not to index (<meta name="robots" content="noindex">):
   private / account pages, and game pages that aren't our own content (games embedded from
   other studios, and catalogue entries that reuse another game under a second name).
   Everything else is indexable. Kept in step with scripts/prerender.mjs (sitemap + static HTML). */
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { games } from "../catalog";
import { NOINDEX_GAMES } from "../content/seo";

const PRIVATE = /^\/(login|profile|auth|player|connect|admin|chips|rewards|clubs|game-signin)(\/|$)/;

export default function RobotsMeta() {
  const { pathname } = useLocation();
  useEffect(() => {
    const game = /^\/game\/([^/]+)/.exec(pathname);
    const gid = game ? decodeURIComponent(game[1]) : null;
    const hide = PRIVATE.test(pathname) || (gid !== null && (NOINDEX_GAMES.has(gid) || games.find((g) => g.id === gid)?.kind === "iframe"));
    let meta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (hide) {
      if (!meta) {
        meta = document.createElement("meta");
        meta.name = "robots";
        document.head.appendChild(meta);
      }
      meta.content = "noindex, follow";
    } else meta?.remove();
  }, [pathname]);
  return null;
}
