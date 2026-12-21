/* The rockets' shop pictures alone (the shop shows them without loading the game). */
const pics = import.meta.glob("./art/rockets/*/picture.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const DIRS: Record<string, string> = { "skr:sparrow": "sparrow", "skr:comet": "comet", "skr:titan": "titan", "skr:ion": "lumen", "skr:phoenix": "phoenix" };

export const ROCKET_IDS = Object.keys(DIRS);
/** the shop's and the hangar's picture of a rocket */
export const rocketPicture = (id: string) => pics[`./art/rockets/${DIRS[id]}/picture.webp`];

const worlds = import.meta.glob("./art/worlds/*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
export const worldPicture = (pic: string) => worlds[`./art/worlds/${pic}.webp`];
