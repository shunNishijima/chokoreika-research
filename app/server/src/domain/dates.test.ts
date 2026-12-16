// 会の日付の判定（純粋関数）の単体テスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { isValidEventDate, tokyoDate } from "./dates.js";

const TODAY = "2026-12-16";

test("given 2026-12-12T16:00Z / when 東京の日付 / then 2026-12-13", () => {
  assert.equal(tokyoDate(new Date("2026-12-12T16:00:00Z")), "2026-12-13");
});

test("given 今日・過去・1年先まで / when 会の日付を判定 / then 使える", () => {
  for (const d of [TODAY, "2026-12-01", "2000-01-01", "2024-02-29", "2027-01-31"]) assert.equal(isValidEventDate(d, TODAY), true, d);
});

test("given ありえない日付・形の違う文字列 / when 判定 / then 使えない", () => {
  for (const d of ["2025-02-30", "2026-02-29", "2026-13-01", "2026-00-10", "2026-04-31", "2026-12-1", "20261216", "", "abcd-ef-gh", "2026-12-16T00:00"]) {
    assert.equal(isValidEventDate(d, TODAY), false, d);
  }
});

test("given 2000-01-01 より前 / when 判定 / then 使えない", () => {
  assert.equal(isValidEventDate("1999-12-31", TODAY), false);
  assert.equal(isValidEventDate("0001-01-01", TODAY), false);
});

test("given 今日から366日後 / when 判定 / then 使えない（365日後は使える）", () => {
  assert.equal(isValidEventDate("2027-12-16", TODAY), true);
  assert.equal(isValidEventDate("2027-12-17", TODAY), false);
  // うるう日をまたぐ年: 2027-03-01 から365日後は 2028-02-29
  assert.equal(isValidEventDate("2028-02-29", "2027-03-01"), true);
  assert.equal(isValidEventDate("2028-03-01", "2027-03-01"), false);
});
