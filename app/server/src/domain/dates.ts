// 日付の決め方（純粋関数）。会の日付・報告書の基準日は Asia/Tokyo の日付（YYYY-MM-DD）
export const tokyoDate = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
