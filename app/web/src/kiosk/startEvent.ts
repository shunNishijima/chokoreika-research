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
