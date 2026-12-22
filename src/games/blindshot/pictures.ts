/* The weapons' shop pictures alone (the shop shows them without loading the game). */
const pics = import.meta.glob("./art/weapons/*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
export const weaponPicture = (id: string) => pics[`./art/weapons/${id.split(":")[1]}.webp`];
