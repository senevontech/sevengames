/* The landers' shop pictures alone (the shop shows them without loading the game). */
const pics = import.meta.glob("./art/landers/*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

/** the shop's and the hangar's picture of a lander */
export const landerPicture = (id: string) => pics[`./art/landers/${id.split(":")[1]}.webp`];
