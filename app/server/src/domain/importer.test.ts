// 過去の記録（Excel・CSV）の取り込みの純粋関数のテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanRows, importedAt, parseDate, planImport, rowsFromTable } from "./importer.js";

const TODAY = "2026-12-13";

test("given いろいろな日付の書き方 / when 読む / then YYYY-MM-DD になる", () => {
  assert.equal(parseDate("2025/4/5"), "2025-04-05");
  assert.equal(parseDate("2025-04-05"), "2025-04-05");
  assert.equal(parseDate("２０２５年４月５日"), "2025-04-05");
  assert.equal(parseDate("R7.4.5"), "2025-04-05");
  assert.equal(parseDate("令和7年4月5日"), "2025-04-05");
  assert.equal(parseDate("令和元年5月1日"), "2019-05-01");
  assert.equal(parseDate("H31/4/30"), "2019-04-30");
  assert.equal(parseDate("45752"), "2025-04-05"); // Excel のシリアル値
  assert.equal(parseDate("2025/2/30"), null);
  assert.equal(parseDate("きのう"), null);
});

test("given 日付 / when 取り込んだ記録の時刻にする / then その日の 10:00（Asia/Tokyo）", () => {
  assert.equal(importedAt("2025-04-05").toISOString(), "2025-04-05T01:00:00.000Z");
});

test("given 今日より後・2000年より前の日付 / when 検査する / then エラー", () => {
  const { errors } = cleanRows([{ date: "2026/12/14" }, { date: "1999/12/31" }, { date: "2026/12/13" }], TODAY);
  assert.deepEqual(errors.map((e) => e.line), [2, 3]);
});

test("given 見出しの別名と知らない列 / when 表を行にする / then 知っている列だけ読み、空行は除く", () => {
  const r = rowsFromTable([["開催日", "氏名", "メモ"], ["2025/4/5", "山田 花子", "x"], ["", "", ""]]);
  assert.deepEqual(r.rows, [{ date: "2025/4/5", name: "山田 花子" }]);
  assert.deepEqual(r.unknownColumns, ["メモ"]);
  assert.equal(r.missingDate, false);
  assert.equal(rowsFromTable([["名前"], ["a"]]).missingDate, true);
});

test("given おかしな値 / when 検査する / then 行番号つきで理由を返す", () => {
  const { rows, errors } = cleanRows([
    { date: "2025/4/5", ageGroup: "70代" },
    { date: "2099/1/1" },
    { name: "a" },
    { date: "2025/4/5", moodBefore: "7", consent: "たぶん" },
    { date: "2025/4/5", name: "ok", role: "担当", moodBefore: "３" },
  ], TODAY);
  assert.deepEqual(errors.map((e) => e.line), [2, 3, 4, 5, 5]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].moodBefore, 3);
  assert.equal(rows[0].kind, "朝ご飯会");
  assert.equal(rows[0].line, 6);
});

test("given 同じ名前の行・IDの行・名前なしの行 / when 取り込み先を決める / then 同じ人と同じ会にまとめる", () => {
  const { rows } = cleanRows([
    { date: "2025/4/5", host: "みゆき会", name: "山田 花子", ageGroup: "75〜84歳" },
    { date: "2025/4/19", host: "みゆき会", name: "山田　花子", town: "豊中市" },
    { date: "2025/4/5", host: "みゆき会", code: "12" },
    { date: "2025/4/5", host: "みゆき会", name: "佐藤 一郎" }, // 既存の人と同じ名前
    { date: "2025/4/5", host: "みゆき会" },
    { date: "2025/4/5", host: "みゆき会" },
    { date: "2025/4/5", host: "みゆき会", name: "山田 花子" }, // 同じ会に2回
  ], TODAY);
  const plan = planImport(rows, {
    events: [{ id: 7, date: "2025-04-19", kind: "朝ご飯会", host: "みゆき会" }],
    participants: [{ id: 100, code: "0012", name: "鈴木" }, { id: 101, code: "0013", name: "佐藤一郎" }],
  });
  assert.deepEqual(plan.errors, []);
  assert.equal(plan.events.length, 2);
  assert.equal(plan.events.find((e) => e.date === "2025-04-19")?.existingId, 7);
  assert.equal(plan.newPeople.length, 3); // 山田さん＋名前なし2人
  assert.deepEqual(plan.newPeople[0].attrs.town, "豊中市");
  assert.equal(plan.newPeople[0].attrs.ageGroup, "75〜84歳");
  assert.deepEqual(plan.linked, { byId: 1, byExternalId: 0, byName: 1 });
  assert.equal(plan.attendances.length, 6);
  assert.equal(plan.duplicates, 1);
});

test("given ない参加者ID・同じ名前が既存に2人 / when 取り込み先を決める / then エラーで、メッセージに名前を入れない", () => {
  const { rows } = cleanRows([{ date: "2025/4/5", code: "9999" }, { date: "2025/4/5", name: "田中 一" }], TODAY);
  const plan = planImport(rows, { events: [], participants: [{ id: 1, code: "0001", name: "田中一" }, { id: 2, code: "0002", name: "田中　一" }] });
  assert.deepEqual(plan.errors.map((e) => e.line), [2, 3]);
  assert.match(plan.errors[1].message, /2人/);
  assert.ok(!plan.errors.some((e) => e.message.includes("田中")));
});

test("given 同意「いいえ」の行がある人 / when 取り込み先を決める / then その人は同意なしになる", () => {
  const { rows } = cleanRows([{ date: "2025/4/5", name: "A" }, { date: "2025/4/6", name: "A", consent: "いいえ" }], TODAY);
  const plan = planImport(rows, { events: [], participants: [] });
  assert.equal(plan.newPeople[0].consent, false);
  assert.equal(plan.newPeople[0].firstDate, "2025-04-05");
});

test("given 仮会員IDの見出しの別名と全角の英数字 / when 読む / then 前後の空白を除いて半角にし、40文字を超えるとエラー", () => {
  for (const h of ["仮会員ID", "仮ID", "会員ID", "会員番号", "名簿ID"]) {
    assert.deepEqual(rowsFromTable([["日付", h], ["2025/4/5", "H001"]]).rows, [{ date: "2025/4/5", externalId: "H001" }], h);
  }
  const { rows, errors } = cleanRows([{ date: "2025/4/5", externalId: " Ｈ００１ " }, { date: "2025/4/5", externalId: "x".repeat(41) }], TODAY);
  assert.equal(rows[0].externalId, "H001");
  assert.deepEqual(errors.map((e) => e.line), [3]);
});

test("given 性別の男・女・不明・性別不明 / when 検査する / then 男性・女性・空欄として読み、エラーにしない", () => {
  const { rows, errors } = cleanRows([
    { date: "2025/4/5", gender: "男" }, { date: "2025/4/5", gender: "女" }, { date: "2025/4/5", gender: "不明" }, { date: "2025/4/5", gender: "性別不明" }, { date: "2025/4/5", gender: "女性" },
  ], TODAY);
  assert.deepEqual(errors, []);
  assert.deepEqual(rows.map((r) => r.attrs.gender), ["男性", "女性", null, null, "女性"]);
});

test("given 参加者ID・仮会員ID・名前の行 / when 取り込み先を決める / then 参加者ID → 仮会員ID → 名前 の順で決め、同じ仮会員IDは名前が違っても同じ人", () => {
  const { rows } = cleanRows([
    { date: "2025/4/5", code: "12", externalId: "H001", name: "佐藤 一郎" }, // 参加者IDが先
    { date: "2025/4/5", externalId: "M012", name: "佐藤 一郎" }, // 既存の仮会員ID。名前ではまとめない
    { date: "2025/4/5", externalId: "S170", name: "山田 花子", gender: "女" }, // 新しい仮会員ID
    { date: "2025/4/19", externalId: "S170", name: "山田 はな", town: "豊中市", consent: "いいえ" }, // 名前が違っても同じ人
    { date: "2025/4/19", externalId: "S171", name: "佐藤 一郎" }, // 既存の人と同じ名前でも、仮会員IDがあれば新しい人
    { date: "2025/4/19", name: "佐藤 一郎" }, // 仮会員IDがなければ名前で
  ], TODAY);
  const plan = planImport(rows, {
    events: [],
    participants: [{ id: 100, code: "0012", name: null, externalId: null }, { id: 101, code: "0013", name: "佐藤一郎", externalId: "M012" }],
  });
  assert.deepEqual(plan.errors, []);
  assert.deepEqual(plan.linked, { byId: 1, byExternalId: 1, byName: 1 });
  assert.deepEqual(plan.newPeople.map((p) => [p.externalId, p.name, p.consent, p.attrs.gender, p.attrs.town, p.firstDate]), [
    ["S170", "山田 花子", false, "女性", "豊中市", "2025-04-05"],
    ["S171", "佐藤 一郎", true, null, null, "2025-04-19"],
  ]);
  assert.deepEqual(plan.attendances.map((a) => ("id" in a.person ? a.person.id : `new${a.person.newIndex}`)), [100, 101, "new0", "new0", "new1", 101]);
});

test("given デモ・テストの人が持っている仮会員ID / when 取り込み先を決める / then エラー", () => {
  const { rows } = cleanRows([{ date: "2025/4/5", externalId: "H001" }], TODAY);
  const plan = planImport(rows, { events: [], participants: [], reservedExternalIds: ["H001"] });
  assert.deepEqual(plan.errors.map((e) => e.line), [2]);
  assert.match(plan.errors[0].message, /仮会員ID H001/);
});
