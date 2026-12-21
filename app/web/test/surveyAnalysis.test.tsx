// アンケート分析タブの純粋ロジック（シートの選び方・つながり方の表示・平均の表示・主な答え）
import { test } from "node:test";
import assert from "node:assert/strict";
import { attendanceText, avgText, keyAnswers, LINK_LABEL, linkText, surveySheetIndex } from "../src/admin/surveyAnalysis";

test("given ブックのシート / when 取り込むシートを選ぶ / then 「回答データ」があればそれ、なければ最初", () => {
  assert.equal(surveySheetIndex([{ name: "項目定義" }, { name: "回答データ" }]), 1);
  assert.equal(surveySheetIndex([{ name: "Sheet1" }, { name: "Sheet2" }]), 0);
});

test("given つながり方 / when 表示する / then 日本語。登録済みの人は参加者IDつき", () => {
  assert.equal(LINK_LABEL.anonymous, "無記名");
  assert.equal(linkText({ link: "existing", code: "0012" }), "登録済みの人（0012）");
  assert.equal(linkText({ link: "new", code: "0201" }), "新しく登録（0201）");
  assert.equal(linkText({ link: "new", code: null }), "新しく登録");
  assert.equal(linkText({ link: "unlinked", code: null }), "つなげていない");
});

test("given 平均の参加回数 / when 表示する / then 小数1桁と「回」。なければ —", () => {
  assert.equal(avgText(3), "3.0回");
  assert.equal(avgText(2.456), "2.5回");
  assert.equal(avgText(null), "—");
});

test("given 記録上の参加回数 / when 表示する / then 全期間・365日・初参加", () => {
  assert.equal(attendanceText({ total: 12, last365: 5, first: "2025-10-13" }), "12回（1年 5回）・初 2025-10-13");
  assert.equal(attendanceText(null), "—");
});

test("given 回答 / when 主な答えにする / then 暮らし・年齢・外出・来かた・時間を短く並べる", () => {
  assert.equal(keyAnswers({ living: "ひとり暮らし", age: 80, ageNote: null, outing: "ほぼ毎日", mobilityToday: "徒歩", minutes: 10 }), "ひとり暮らし・80歳・ほぼ毎日・徒歩・10分");
  assert.equal(keyAnswers({ living: null, age: null, ageNote: "80代", outing: null, mobilityToday: null, minutes: null }), "80代");
});
