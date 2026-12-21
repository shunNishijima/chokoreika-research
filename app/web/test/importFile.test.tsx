// 過去の記録の取り込み: ファイルを表にする純粋ロジック（CSV・Excel のセル・ひな形・期間の表示）
import { test } from "node:test";
import assert from "node:assert/strict";
import { cellText, decodeCsv, fileKind, IMPORT_COLUMNS, importSummaryFromError, newestResult, parseCsv, periodText, readImportFile, sheetsFromWorkbook, templateCsv } from "../src/admin/importFile";

test("given 引用符・カンマ・改行・CRLF を含む CSV / when 表にする / then セルどおりに分ける", () => {
  assert.deepEqual(parseCsv('日付,名前\r\n2025/4/5,"山田, 花子"\r\n2025/4/6,"一行目\n二行目"\n2025/4/7,"言った""はい"""\n'), [
    ["日付", "名前"],
    ["2025/4/5", "山田, 花子"],
    ["2025/4/6", "一行目\n二行目"],
    ["2025/4/7", '言った"はい"'],
  ]);
  assert.deepEqual(parseCsv("a,b"), [["a", "b"]]);
  assert.deepEqual(parseCsv("a,\n,b"), [["a", ""], ["", "b"]]);
  assert.deepEqual(parseCsv(""), []);
});

test("given UTF-8（BOM あり・なし）と Shift_JIS の CSV / when 文字にする / then どれも読め、BOM は除く", () => {
  const utf8 = new TextEncoder().encode("﻿日付,名前\n");
  assert.equal(decodeCsv(utf8), "日付,名前\n");
  assert.equal(decodeCsv(new TextEncoder().encode("日付\n").buffer), "日付\n");
  // 「日付」の Shift_JIS
  assert.equal(decodeCsv(new Uint8Array([0x93, 0xfa, 0x95, 0x74])), "日付");
});

test("given Excel のセル / when 文字にする / then 日付は YYYY-MM-DD、数はそのまま、空は空文字", () => {
  assert.equal(cellText(new Date(Date.UTC(2025, 3, 5))), "2025-04-05");
  assert.equal(cellText(3), "3");
  assert.equal(cellText(45752), "45752");
  assert.equal(cellText(true), "true");
  assert.equal(cellText(null), "");
  assert.equal(cellText(undefined), "");
  assert.equal(cellText("山田"), "山田");
});

test("given 複数のシート / when 表にする / then 記録の行がないシートを除き、セルを文字にする", () => {
  const sheets = sheetsFromWorkbook([
    { sheet: "4月", data: [["日付", "人数"], [new Date(Date.UTC(2025, 3, 5)), 3], [null, null]] },
    { sheet: "メモ", data: [["見出しだけ"]] },
    { sheet: "空", data: [] },
  ]);
  assert.deepEqual(sheets, [{ name: "4月", table: [["日付", "人数"], ["2025-04-05", "3"], ["", ""]] }]);
});

test("given ファイル名 / when 種類を見る / then csv・xlsx だけ読む", () => {
  assert.equal(fileKind("過去.CSV"), "csv");
  assert.equal(fileKind("過去.xlsx"), "xlsx");
  assert.equal(fileKind("過去.xls"), null);
  assert.equal(fileKind("過去.txt"), null);
});

test("given ひな形 / when 作る / then BOM 付きの見出し行だけで、日付から始まる", () => {
  const csv = templateCsv();
  assert.ok(csv.startsWith("﻿日付,会の種類,主催の老人会,"));
  assert.equal(csv, `﻿${IMPORT_COLUMNS.map(([h]) => h).join(",")}\r\n`);
  assert.equal(parseCsv(csv.slice(1)).length, 1);
});

test("given 日付順の会 / when 期間を出す / then 最初と最後の日付", () => {
  assert.equal(periodText([{ date: "2025-04-05" }, { date: "2025-05-03" }]), "2025年4月5日〜2025年5月3日");
  assert.equal(periodText([{ date: "2025-04-05" }]), "2025年4月5日");
  assert.equal(periodText([]), "");
});

test("given CSV・古い .xls のファイル / when 読む / then CSV は表になり、.xls は保存し直すよう伝える", async () => {
  const csv = new File([new TextEncoder().encode("﻿日付,名前\r\n2025/4/5,山田\r\n")], "過去.csv");
  assert.deepEqual(await readImportFile(csv), [{ name: "過去.csv", table: [["日付", "名前"], ["2025/4/5", "山田"]] }]);
  await assert.rejects(readImportFile(new File([""], "過去.xls")), /\.xlsx/);
});

test("given 取り込みの API が 400 で返した本文 / when 結果にする / then 足りない項目を空で埋め、JSON でなければ null", () => {
  const s = importSummaryFromError('{"error":"1行目に「日付」の列が見つかりません","unknownColumns":["メモ"]}');
  assert.equal(s?.error, "1行目に「日付」の列が見つかりません");
  assert.deepEqual(s?.unknownColumns, ["メモ"]);
  assert.deepEqual([s?.events, s?.errors, s?.errorCount, s?.attendances], [[], [], 0, 0]);
  const withErrors = importSummaryFromError(JSON.stringify({ rows: 2, errorCount: 1, errors: [{ line: 3, message: "x" }], error: "直すところがあるため取り込みませんでした" }));
  assert.equal(withErrors?.errors[0].line, 3);
  assert.equal(importSummaryFromError("Internal Server Error"), null);
  assert.equal(importSummaryFromError('{"x":1}'), null);
});

test("given ひな形 / when 見出しを見る / then 参加者ID の次に仮会員ID があり、列の書き方にも載る", () => {
  const heads = parseCsv(templateCsv().slice(1))[0];
  assert.equal(heads[heads.indexOf("参加者ID") + 1], "仮会員ID");
  assert.ok(IMPORT_COLUMNS.some(([h, n]) => h === "仮会員ID" && n.includes("同じ人")));
});

test("given 取り込んだあとにもう一度確かめた / when 画面に出す結果を選ぶ / then 最後に始めた方（新しい確認）の結果を出す", () => {
  const imported = { data: "取り込みの結果", submittedAt: 100 };
  const checked = { data: "確認の結果", submittedAt: 200 };
  assert.equal(newestResult(checked, imported), "確認の結果");
  assert.equal(newestResult({ data: "確認の結果", submittedAt: 100 }, { data: "取り込みの結果", submittedAt: 200 }), "取り込みの結果");
  // 新しい確認の結果がまだない（確かめている途中・失敗）なら、古い取り込みの結果は出さない
  assert.equal(newestResult({ data: undefined, submittedAt: 300 }, imported), undefined);
  assert.equal(newestResult({ data: undefined, submittedAt: 0 }, { data: undefined, submittedAt: 0 }), undefined);
  assert.equal(newestResult({ data: "確認の結果", submittedAt: 100 }, { data: undefined, submittedAt: 0 }), "確認の結果");
});
