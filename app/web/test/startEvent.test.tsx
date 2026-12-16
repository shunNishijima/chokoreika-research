// 受付の「運営の方へ」（会を始める手順）の判定と画面のテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { START_STEPS, dateKind, stepNumber, tokyoToday } from "../src/kiosk/startEvent";

test("given 今日と日付 / when 日付の区分 / then 過去の会・これからの会・今日", () => {
  assert.equal(dateKind("2026-12-10", "2026-12-16"), "（過去の会）");
  assert.equal(dateKind("2026-12-17", "2026-12-16"), "（これからの会）");
  assert.equal(dateKind("2026-12-16", "2026-12-16"), "（今日）");
  assert.equal(dateKind("2025-12-31", "2026-01-01"), "（過去の会）");
});

test("given 日本時間の夜中 / when 今日の日付 / then 東京の日付", () => {
  // 2026-12-15T15:30Z は東京では 12月16日 0:30
  assert.equal(tokyoToday(new Date("2026-12-15T15:30:00Z")), "2026-12-16");
  assert.equal(tokyoToday(new Date("2026-12-15T14:59:00Z")), "2026-12-15");
});

test("given 手順 / when 番号 / then 老人会1・活動2・日付3、全体は3", () => {
  assert.equal(START_STEPS, 3);
  assert.equal(stepNumber("club"), 1);
  assert.equal(stepNumber("typing"), 1);
  assert.equal(stepNumber("kind"), 2);
  assert.equal(stepNumber("typingKind"), 2);
  assert.equal(stepNumber("date"), 3);
});
