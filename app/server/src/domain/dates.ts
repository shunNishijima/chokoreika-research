// 日付の決め方（純粋関数）。会の日付・報告書の基準日は Asia/Tokyo の日付（YYYY-MM-DD）
export const tokyoDate = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });

// 受付で選べる会の日付の範囲: 2000-01-01 から、今日の365日後まで
const MIN_EVENT_DATE = "2000-01-01";
const MAX_DAYS_AHEAD = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

// YYYY-MM-DD を UTC の 0 時として読む。ありえない日付（2025-02-30 など）は null
function parseDate(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d ? t : null;
}

// 会の日付として使えるか（today は Asia/Tokyo の今日の YYYY-MM-DD）
export function isValidEventDate(date: string, today: string): boolean {
  const t = parseDate(date);
  const base = parseDate(today);
  if (t === null || base === null) return false;
  return date >= MIN_EVENT_DATE && t <= base + MAX_DAYS_AHEAD * DAY_MS;
}
