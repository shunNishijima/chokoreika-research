import { test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN_PARTICIPANT_FIELDS, toAdminParticipant } from "./adminView.js";

const row = {
  id: 1, code: "0001", externalId: "H001", consent: true, name: "山田 花子", ageGroup: "70代", gender: "女性", town: "A町", club: "みゆき会",
  trigger: "チラシ", livingAlone: "はい", mobility: "徒歩", birthYear: 1950, isTest: false, createdAt: new Date("2026-01-01T00:00:00Z"),
};

test("given 名前付きの参加者 / when 管理API向けに絞る / then 名前は含まれず、許可リストの項目だけが残る", () => {
  const out = toAdminParticipant(row);
  assert.equal("name" in out, false);
  assert.deepEqual(Object.keys(out).sort(), [...ADMIN_PARTICIPANT_FIELDS].sort());
  assert.equal(out.code, "0001");
  assert.equal(out.externalId, "H001"); // 仮会員IDは名前ではないので出す
  assert.equal(out.town, "A町");
  assert.equal(out.isTest, false);
});

test("given 許可リスト / then 名前を含まない", () => {
  assert.equal((ADMIN_PARTICIPANT_FIELDS as readonly string[]).includes("name"), false);
});

test("given 許可リストにない未知の項目 / when 管理API向けに絞る / then その項目も出さない", () => {
  const out = toAdminParticipant({ ...row, phone: "000" } as typeof row & { phone: string });
  assert.equal("phone" in out, false);
});
