// 紙アンケートの回答の一覧（記録上の参加回数つき）と区分ごとの分析のテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeSurvey, buildSurveyRows, type StoredSurveyResponse } from "./surveyAnalysis.js";

const base: StoredSurveyResponse = {
  id: 1, participantId: null, eventId: 10, surveyedOn: "2026-12-16", link: "anonymous",
  sc: "しまだ", activity: "映画会", visitCount: null, reasons: null, reasonOther: null, minutes: null, mobilityToday: null, mobilityUsual: null,
  age: null, ageNote: null, gender: null, town: null, chome: null, living: null, memberStatus: null, clubRaw: null, club: null, outing: null,
  sourceRef: null, reviewNote: null, issues: [], filled: {},
};
const resp = (id: number, x: Partial<StoredSurveyResponse>): StoredSurveyResponse => ({ ...base, id, ...x });

const events = [
  { id: 1, date: "2025-12-16", kind: "映画会", host: "しまだグループ" }, // 365日より前（実施日の365日前ちょうど）
  { id: 2, date: "2025-12-17", kind: "映画会", host: "しまだグループ" }, // 365日の始まり
  { id: 3, date: "2026-06-01", kind: "麻雀", host: "ほうなん" },
  { id: 10, date: "2026-12-16", kind: "映画会", host: "しまだグループ" },
  { id: 11, date: "2026-12-20", kind: "映画会", host: "しまだグループ" }, // 実施日より後
];
const participants = [{ id: 100, code: "0100" }, { id: 200, code: "0200" }];
const attendances = [
  ...[1, 2, 3, 10, 11].map((eventId) => ({ eventId, participantId: 100 })),
  { eventId: 10, participantId: 200 },
];

test("given つながった回答 / when 一覧にする / then 参加者IDと、全期間・実施日までの365日の出席の数・最初の出席日", () => {
  const rows = buildSurveyRows([resp(1, { participantId: 100, link: "existing" }), resp(2, {})], { events, participants, attendances });
  assert.equal(rows[0].code, "0100");
  assert.deepEqual(rows[0].attendance, { total: 5, last365: 3, first: "2025-12-16" });
  assert.deepEqual(rows[0].event, { date: "2026-12-16", kind: "映画会", host: "しまだグループ" });
  assert.equal(rows[1].code, null);
  assert.equal(rows[1].attendance, null);
  assert.equal(rows[1].link, "anonymous");
});

test("given 未解決の確認事項かメモがある回答 / when 一覧にする / then 要確認（説明だけの確認事項は要確認にしない）。人が消えた回答は unlinked", () => {
  const rows = buildSurveyRows([
    resp(1, { reviewNote: "氏名の漢字は要確認。" }), resp(2, { issues: ["所属老人会の表記が未確認: x"] }), resp(3, {}),
    resp(4, { participantId: null, link: "existing" }), resp(5, { reviewNote: "氏名はみゆき名簿の表記に統一。" }),
  ], { events, participants, attendances });
  assert.deepEqual(rows.map((r) => r.needsReview), [true, true, false, false, false]);
  assert.equal(rows[4].reviewNote, "氏名はみゆき名簿の表記に統一。"); // 確認事項はそのまま出す
  assert.equal(rows[3].link, "unlinked");
});

test("given 回答の一覧 / when 分析する / then まとめと、区分ごとの回答数・つながった数・平均の参加回数・自己申告の内訳", () => {
  const rows = buildSurveyRows([
    resp(1, { participantId: 100, link: "existing", living: "ひとり暮らし", age: 76, minutes: 10, visitCount: "4回目以上", reasons: ["チラシ・ポスター", "映画が好きだから"], reviewNote: "要確認" }),
    resp(2, { participantId: 200, link: "new", living: "ひとり暮らし", age: 90, minutes: 11, visitCount: "初めて", reasons: ["映画が好きだから"] }),
    resp(3, { living: "家族などと一緒に暮らしている", age: null, ageNote: "80代", minutes: 25, reasons: [] }),
  ], { events, participants, attendances });
  const a = analyzeSurvey(rows);
  assert.deepEqual(a.summary, { responses: 3, named: 2, anonymous: 1, linked: 2, people: 2, needsReview: 1 });
  const dim = (key: string) => a.dimensions.find((d) => d.key === key)!;
  assert.deepEqual(a.dimensions.map((d) => d.key), ["living", "age", "outing", "memberStatus", "mobilityToday", "gender", "minutes", "visitCount", "reasons"]);
  assert.deepEqual(dim("living").rows, [
    { label: "ひとり暮らし", responses: 2, linked: 2, avgTotal: 3, avg365: 2, selfReported: [1, 0, 1, 0] },
    { label: "家族などと一緒に暮らしている", responses: 1, linked: 0, avgTotal: null, avg365: null, selfReported: [0, 0, 0, 1] },
  ]);
  assert.deepEqual(dim("age").rows.map((r) => [r.label, r.responses]), [["75〜84歳", 1], ["85歳〜", 1], ["不明", 1]]);
  assert.deepEqual(dim("minutes").rows.map((r) => [r.label, r.responses]), [["〜10分", 1], ["11〜20分", 1], ["21分〜", 1]]);
  assert.deepEqual(dim("outing").rows.map((r) => [r.label, r.responses]), [["未回答", 3]]);
  // 参加理由は複数回答: 選んだ理由ごとに数え、何も選んでいない回答は未回答
  assert.deepEqual(dim("reasons").rows.map((r) => [r.label, r.responses, r.linked]), [["チラシ・ポスター", 1, 1], ["映画が好きだから", 2, 2], ["未回答", 1, 0]]);
  assert.deepEqual(a.visitLabels, ["初めて", "2～3回目", "4回目以上", "未回答"]);
});
