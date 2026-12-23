/* Flick Cricket's sides. Countries are the ICC's top 20 in men's T20 internationals (22 Dec 2026).
   The league is our own: city names only, no real club's name, badge or players. */
export type Pattern = "plain" | "sash" | "hoops" | "sides" | "chest" | "fade";
export type Team = {
  id: string;
  name: string;
  /** three letters, on the board and the shirt */
  short: string;
  /** strength out of 100 */
  rating: number;
  shirt: string;
  second: string;
  trim: string;
  trousers: string;
  ink: string;
  pattern: Pattern;
  /** how common each skin tone is in the side: light, brown, dark */
  skin: [number, number, number];
};

const t = (id: string, name: string, short: string, rating: number, shirt: string, second: string, trim: string, trousers: string, ink: string, pattern: Pattern, skin: [number, number, number]): Team => ({ id, name, short, rating, shirt, second, trim, trousers, ink, pattern, skin });

export const NATIONS: Team[] = [
  t("eng", "England", "ENG", 92, "#c4122f", "#0b1f4b", "#ffffff", "#0b1f4b", "#ffffff", "sides", [7, 2, 2]),
  t("ind", "India", "IND", 92, "#1c5fd0", "#0c2f7a", "#ff8a1f", "#123a8c", "#ffffff", "fade", [0, 10, 1]),
  t("aus", "Australia", "AUS", 90, "#f5c518", "#0d5c3a", "#0d5c3a", "#f0bf14", "#0b4a2f", "sides", [10, 1, 0]),
  t("nzl", "New Zealand", "NZL", 87, "#17191d", "#3d434c", "#dfe5ea", "#17191d", "#ffffff", "chest", [8, 2, 1]),
  t("rsa", "South Africa", "RSA", 86, "#0e6b45", "#0a4a30", "#ffc72c", "#0e6b45", "#ffc72c", "sash", [6, 1, 4]),
  t("pak", "Pakistan", "PAK", 84, "#0b6b3a", "#7cc242", "#d9f2a0", "#0a5a31", "#ffffff", "fade", [1, 10, 0]),
  t("win", "West Indies", "WIN", 83, "#7b1230", "#4d0a1f", "#f2b632", "#7b1230", "#f2b632", "hoops", [0, 2, 9]),
  t("ban", "Bangladesh", "BAN", 79, "#0a7a4b", "#075435", "#e5323b", "#0a6a42", "#ffffff", "chest", [0, 10, 1]),
  t("sri", "Sri Lanka", "SRI", 79, "#1a3f9c", "#f4b41a", "#f4b41a", "#16357f", "#ffffff", "sides", [0, 9, 2]),
  t("afg", "Afghanistan", "AFG", 78, "#1f5fbf", "#c81f33", "#e8edf2", "#1a4f9f", "#ffffff", "sash", [3, 8, 0]),
  t("ire", "Ireland", "IRE", 73, "#4fae3a", "#1b2c5b", "#1b2c5b", "#1b2c5b", "#ffffff", "chest", [10, 1, 0]),
  t("zim", "Zimbabwe", "ZIM", 72, "#d8262c", "#f7d117", "#f7d117", "#c41f25", "#ffffff", "hoops", [3, 1, 7]),
  t("usa", "USA", "USA", 70, "#16264f", "#c8202f", "#ffffff", "#16264f", "#ffffff", "sash", [2, 8, 1]),
  t("nep", "Nepal", "NEP", 69, "#1c57c4", "#d4213d", "#ffffff", "#174aa8", "#ffffff", "chest", [1, 10, 0]),
  t("ned", "Netherlands", "NED", 69, "#f36c21", "#1b3f8b", "#1b3f8b", "#1b3f8b", "#ffffff", "plain", [8, 3, 0]),
  t("nam", "Namibia", "NAM", 67, "#123f8f", "#c8202f", "#f2c12e", "#123f8f", "#ffffff", "fade", [7, 1, 3]),
  t("sco", "Scotland", "SCO", 67, "#5b2a86", "#2a1147", "#e7e0ef", "#3b1a5c", "#ffffff", "fade", [10, 1, 0]),
  t("uae", "UAE", "UAE", 66, "#8f1d2c", "#2b2d33", "#d8dce1", "#2b2d33", "#ffffff", "sides", [0, 11, 0]),
  t("oma", "Oman", "OMA", 65, "#c8202f", "#0d6b3c", "#ffffff", "#b51b29", "#ffffff", "chest", [0, 11, 0]),
  t("can", "Canada", "CAN", 64, "#d3222a", "#ffffff", "#ffffff", "#20232a", "#ffffff", "sash", [3, 7, 1]),
];

const mix: [number, number, number] = [2, 7, 2];
export const CITIES: Team[] = [
  t("kol", "Kolkata", "KOL", 85, "#3f2a86", "#1f1450", "#f0b83c", "#33226f", "#f7d98a", "fade", mix),
  t("ben", "Bengaluru", "BLR", 86, "#b3202a", "#15171c", "#e2b85a", "#15171c", "#ffffff", "sides", mix),
  t("che", "Chennai", "CHE", 85, "#f6b80f", "#e28a0a", "#1b4f8f", "#efb00e", "#143f74", "chest", mix),
  t("mum", "Mumbai", "MUM", 87, "#12509e", "#0b2f63", "#d8b46a", "#0f4488", "#ffffff", "sash", mix),
  t("del", "Delhi", "DEL", 83, "#1b3fae", "#d8323c", "#d8323c", "#17348f", "#ffffff", "hoops", mix),
  t("hyd", "Hyderabad", "HYD", 84, "#f0641e", "#1a1b20", "#1a1b20", "#1a1b20", "#ffffff", "fade", mix),
  t("jai", "Jaipur", "JAI", 82, "#d94c8f", "#2a3f8f", "#2a3f8f", "#2a3f8f", "#ffffff", "sides", mix),
  t("moh", "Mohali", "MOH", 82, "#c9242e", "#c6ccd4", "#c6ccd4", "#b01f28", "#ffffff", "chest", mix),
  t("luc", "Lucknow", "LUC", 81, "#1f8fb5", "#0f3f63", "#f29a2e", "#17708f", "#ffffff", "sash", mix),
  t("ahm", "Ahmedabad", "AHM", 84, "#1d2a44", "#2f9c95", "#c9b27a", "#1d2a44", "#ffffff", "hoops", mix),
];

export const LEAGUE_NAME = "City Super League";
const all = new Map([...NATIONS, ...CITIES].map((x) => [x.id, x]));
export const teamOf = (id: string) => all.get(id) ?? NATIONS[1];
