// 受付の「運営の方へ」（試用モードで会を始める手順）の純粋ロジック。
// 手順は 老人会 → 活動 → いつの会か の3つ。次回の日付は受付では聞かない（管理画面の「開催」で入れる）。

export type StartStep = "club" | "typing" | "kind" | "typingKind" | "date";

// 「運営の方へ n / 3」の全体の数
export const START_STEPS = 3;

// 画面ごとの手順の番号（名前を入れる画面は、選ぶ画面と同じ番号）
export function stepNumber(step: StartStep): number {
  switch (step) {
    case "club":
    case "typing":
      return 1;
    case "kind":
    case "typingKind":
      return 2;
    case "date":
      return 3;
  }
}

// 東京の今日（YYYY-MM-DD）。会の日付はサーバーと同じく Asia/Tokyo で決める
export const tokyoToday = (now: Date = new Date()) => now.toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });

// 選んだ日付が今日より前・後・同じかを、日付の横に出す言葉にする
export function dateKind(date: string, today: string): "（過去の会）" | "（これからの会）" | "（今日）" {
  if (date < today) return "（過去の会）";
  if (date > today) return "（これからの会）";
  return "（今日）";
}

// ---------- 「別の日」: 年・月・日を数字で入れる ----------

// 全角の数字を半角にし、数字以外を除いて max 桁で切る（入力欄の値をそろえる）
export function digitsOnly(s: string, max: number): string {
  return s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\D/g, "").slice(0, max);
}

export type TypedDateError = "incomplete" | "not-a-date" | "out-of-range";
export type TypedDate = { ok: true; date: string } | { ok: false; error: TypedDateError };

// 受付で選べる会の日付の範囲（サーバーの domain/dates.ts の isValidEventDate と同じ決まり）:
// 2000-01-01 から、今日の365日後まで
const MIN_EVENT_DATE = "2000-01-01";
const MAX_DAYS_AHEAD = 365;
const DAY_MS = 24 * 60 * 60 * 1000;
const pad = (n: number, w: number) => String(n).padStart(w, "0");

// 年・月・日の文字（全角可）から YYYY-MM-DD を作る。today は東京の今日の YYYY-MM-DD
export function typedEventDate(year: string, month: string, day: string, today: string): TypedDate {
  const [y, m, d] = [digitsOnly(year, 4), digitsOnly(month, 2), digitsOnly(day, 2)];
  if (y.length !== 4 || !m || !d) return { ok: false, error: "incomplete" };
  const [yn, mn, dn] = [Number(y), Number(m), Number(d)];
  const t = new Date(Date.UTC(yn, mn - 1, dn));
  if (mn < 1 || mn > 12 || t.getUTCFullYear() !== yn || t.getUTCMonth() !== mn - 1 || t.getUTCDate() !== dn) return { ok: false, error: "not-a-date" };
  const date = `${pad(yn, 4)}-${pad(mn, 2)}-${pad(dn, 2)}`;
  const [ty, tm, td] = today.split("-").map(Number);
  if (date < MIN_EVENT_DATE || t.getTime() > Date.UTC(ty, tm - 1, td) + MAX_DAYS_AHEAD * DAY_MS) return { ok: false, error: "out-of-range" };
  return { ok: true, date };
}

// 入力が使えないときに画面に出す言葉（入れ途中は何も出さない）
export function typedDateMessage(error: TypedDateError): string {
  if (error === "not-a-date") return "その日付はありません";
  if (error === "out-of-range") return "選べるのは2000年1月1日から1年先までです";
  return "";
}
