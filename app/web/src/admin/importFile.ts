// 過去の記録の取り込み: Excel（.xlsx）・CSV のファイルを表（文字の2次元配列）にする。表はそのままサーバーに送り、検査はサーバーで行う。

// ひな形の列と書き方（サーバーの domain/importer.ts の IMPORT_COLUMNS と同じ見出し・同じ順）
export const IMPORT_COLUMNS: readonly (readonly [string, string])[] = [
  ["日付", "必須。2025/4/5、令和7年4月5日 など"],
  ["会の種類", "空欄なら「朝ご飯会」"],
  ["主催の老人会", ""],
  ["会場", ""],
  ["参加者ID", "受付で渡した4桁の番号（わかる人だけ）"],
  ["仮会員ID", "名簿の番号（H001 など）。同じ番号は名前が違っても同じ人として数え、次に取り込むときも同じ人にまとまります。番号がある行は名前ではまとめません"],
  ["名前", "同じ名前は同じ人として数えます。すでに同じ名前の人がいれば、その人の記録になります"],
  ["記録への同意", "はい / いいえ（空欄なら「はい」）。いいえの人は名前や属性を保存しません"],
  ["年代", "65歳未満 / 65〜74歳 / 75〜84歳 / 85歳以上 / 学生"],
  ["性別", "男性 / 女性 / 答えない（男・女も読めます。不明は空欄として読みます）"],
  ["生まれ年", "西暦（1948 など）"],
  ["市町村", ""],
  ["老人会", "本人が入っている老人会"],
  ["きっかけ", "チラシ / 知り合いに誘われた / 老人会の声かけ / その他"],
  ["一人暮らし", "はい / いいえ / 答えない"],
  ["来かた", "歩いて / 自転車 / 杖をついて / 手押し車 / 車いす / 送迎 / その他"],
  ["役割", "参加 / 準備を手伝った / 担当（空欄なら「参加」）"],
  ["来たときの気持ち", "1〜5"],
  ["帰るときの気持ち", "1〜5"],
];

export const TEMPLATE_FILE_NAME = "過去の記録_ひな形.csv";

// ひな形（見出し行だけ）。Excel で文字化けしないよう BOM を付ける
export function templateCsv() {
  return `﻿${IMPORT_COLUMNS.map(([h]) => h).join(",")}\r\n`;
}

// CSV を表にする（"..." の中のカンマ・改行、"" による " に対応。改行は LF・CRLF・CR）
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// CSV のバイト列を文字にする。UTF-8 で読めなければ Shift_JIS（Excel で保存した CSV）。先頭の BOM は除く
export function decodeCsv(buf: ArrayBuffer | Uint8Array): string {
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { text = new TextDecoder("shift_jis").decode(buf); }
  return text.replace(/^﻿/, "");
}

// Excel のセルを文字にする。日付のセルは 2025-04-05 に（read-excel-file は UTC の 0 時の Date で返す）
export function cellText(v: unknown): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return v == null ? "" : String(v);
}

export type ImportSheet = { name: string; table: string[][] };

// ブックのシートを表にする。見出ししかないシート・空のシートは除く
export function sheetsFromWorkbook(sheets: { sheet: string; data: unknown[][] }[]): ImportSheet[] {
  return sheets.map((s) => ({ name: s.sheet, table: s.data.map((r) => r.map(cellText)) })).filter((s) => s.table.length > 1);
}

export function fileKind(name: string): "csv" | "xlsx" | null {
  if (/\.csv$/i.test(name)) return "csv";
  if (/\.xlsx$/i.test(name)) return "xlsx";
  return null;
}

const jpFullDate = (d: string) => { const [y, m, day] = d.split("-").map(Number); return `${y}年${m}月${day}日`; };

// 日付順の会の期間（最初の日〜最後の日）
export function periodText(events: { date: string }[]): string {
  if (!events.length) return "";
  const first = events[0].date;
  const last = events[events.length - 1].date;
  return first === last ? jpFullDate(first) : `${jpFullDate(first)}〜${jpFullDate(last)}`;
}

// ファイルを読んで、記録の行があるシートごとの表にする（CSV は1つ）。読めない種類は理由を投げる
export async function readImportFile(file: File): Promise<ImportSheet[]> {
  const kind = fileKind(file.name);
  if (kind === "csv") return [{ name: file.name, table: parseCsv(decodeCsv(await file.arrayBuffer())) }].filter((s) => s.table.length > 1);
  if (kind !== "xlsx") throw new Error("Excel（.xlsx）か CSV のファイルを選んでください。古い .xls は Excel で「.xlsx」として保存し直してください。");
  // 取り込むときだけ読み込む（受付の画面を重くしない）
  const { default: readXlsxFile } = await import("read-excel-file/browser");
  return sheetsFromWorkbook(await readXlsxFile(file));
}

// POST /api/admin/import の結果（参加者の名前は含まない）
export type ImportSummary = {
  rows: number;
  errorCount: number;
  errors: { line: number; message: string }[];
  unknownColumns: string[];
  events: { date: string; kind: string; host: string; place: string; existing: boolean; attendances: number }[];
  newPeople: number;
  linkedById: number;
  linkedByExternalId: number;
  linkedByName: number;
  attendances: number;
  duplicates: number;
  imported?: { id: number; events: number; participants: number; attendances: number; alreadyThere: number };
  error?: string;
};
// GET /api/admin/imports の行
// kind は records（過去の出席の記録）か survey（紙アンケートの回答）
export type ImportHistoryRow = { id: number; fileName: string; admin: string; kind?: string; events: number; participants: number; attendances: number; responses?: number; createdAt: string };

const EMPTY_SUMMARY: ImportSummary = {
  rows: 0, errorCount: 0, errors: [], unknownColumns: [], events: [], newPeople: 0, linkedById: 0, linkedByExternalId: 0, linkedByName: 0, attendances: 0, duplicates: 0,
};

// 400 の本文（理由だけのことも、直すところつきの結果のこともある）を結果にする。理由のない本文は null
export function importSummaryFromError(text: string): ImportSummary | null {
  let body: unknown;
  try { body = JSON.parse(text); } catch { return null; }
  if (!body || typeof body !== "object" || typeof (body as { error?: unknown }).error !== "string") return null;
  return { ...EMPTY_SUMMARY, ...(body as Partial<ImportSummary>) };
}

// 確認と取り込みのうち、最後に始めた方の結果（react-query の mutation の data・submittedAt）。
// 取り込んだあとに確かめ直したときに、古い取り込みの結果を出さないため。まだ結果がなければ undefined
export function newestResult<T>(a: { data: T | undefined; submittedAt: number }, b: { data: T | undefined; submittedAt: number }): T | undefined {
  return a.submittedAt >= b.submittedAt ? a.data : b.data;
}
