// CSV の組み立て（純粋関数）。Excel で文字化けしないよう先頭に BOM を付ける。
// 出す列は呼び出し側が許可リストで渡す（名前などの列は渡さない限り出ない）。

export function csvCell(v: unknown) {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(rows: Record<string, unknown>[], cols: readonly string[]) {
  return "﻿" + [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n");
}
