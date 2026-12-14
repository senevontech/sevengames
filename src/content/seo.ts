/* Search settings shared by the app (RobotsMeta) and the build script (scripts/prerender.mjs).
   Plain data, no imports. */

/** Catalogue entries that reuse another game's engine under a second name. They stay playable
 *  but are kept out of search results and the sitemap (duplicate pages count as thin content). */
export const NOINDEX_GAMES = new Set(["drift-nexus", "pixel-craft", "shadow-tactics", "void-arena"]);

export const SITE = "https://games.senevon.in";
