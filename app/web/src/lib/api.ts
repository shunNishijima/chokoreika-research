export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

// 管理画面の「デモデータを除く」スイッチ。オンのとき管理 API の読み取りに ?demo=0 を付ける（端末ごとに覚える）
const DEMO_KEY = "admin.excludeDemo";
let excludeDemo = (() => { try { return localStorage.getItem(DEMO_KEY) === "1"; } catch { return false; } })();
export const getExcludeDemo = () => excludeDemo;
export function setExcludeDemo(v: boolean) {
  excludeDemo = v;
  try { localStorage.setItem(DEMO_KEY, v ? "1" : "0"); } catch { /* 保存できなくても動く */ }
}
export function adminUrl(path: string) {
  if (!excludeDemo || !path.startsWith("/api/admin")) return path;
  return `${path}${path.includes("?") ? "&" : "?"}demo=0`;
}

export async function api<T>(path: string, init: RequestInit & { kioskToken?: string } = {}): Promise<T> {
  if (!init.method || init.method === "GET") path = adminUrl(path);
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  if (init.kioskToken) headers.set("x-kiosk-token", init.kioskToken);
  const res = await fetch(path, { ...init, headers, credentials: "same-origin" });
  if (!res.ok) throw new ApiError(res.status, await res.text().catch(() => ""));
  return res.json() as Promise<T>;
}

export type Choices = {
  ageGroup: string[]; gender: string[]; trigger: string[]; livingAlone: string[]; mobility: string[]; kind: string[]; role: string[];
};
export type EventInfo = { id: number; date: string; kind: string; place: string; host: string; nextDate: string | null };

export function jpDate(d?: string | null) {
  if (!d) return "";
  const [y, m, day] = d.split("-").map(Number);
  const w = "日月火水木金土"[new Date(y, m - 1, day).getDay()];
  return `${m}月${day}日（${w}）`;
}
