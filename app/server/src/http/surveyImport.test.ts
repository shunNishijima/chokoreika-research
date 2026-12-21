// 紙アンケートの回答の取り込み・一覧・分析・CSV・取り消しの API（PGlite のメモリ DB）。名前は架空のもの
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { createDb, type Db } from "../db/client.js";
import { participants, surveyResponses } from "../db/schema.js";
import { createApp } from "../compose.js";
import { SURVEY_HEADERS } from "../domain/surveyImport.js";

let db: Db;
let close: () => Promise<void>;
const app = () => createApp({ db, sessionSecret: "t".repeat(32), kioskOpen: true, authenticateAdmin: async (c) => (c.req.header("x-test-admin") === "ok" ? "admin" : null) });
const admin = { "x-test-admin": "ok", "content-type": "application/json" };
const open = { "content-type": "application/json" };
const req = async (path: string, method = "GET", body?: unknown, headers: Record<string, string> = admin) => {
  const res = await app().request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* CSV */ }
  return { status: res.status, text, body: json };
};

const row = (v: Record<string, string>) => SURVEY_HEADERS.map((h) => v[h] ?? "");
const TABLE = [
  [...SURVEY_HEADERS],
  row({ "氏名（問1）": "架空 花子", "実施日": "2026-12-19", "参加先SC": "みゆき", "活動名": "映画会", "暮らしの様子（問10）": "ひとり暮らし", "年齢（歳・問7）": "80", "原票参照": "みゆき 01" }),
  row({ "氏名（問1）": "", "実施日": "2026-12-19", "参加先SC": "みゆき", "活動名": "映画会", "原票参照": "みゆき 02" }),
];
let code: string;

before(async () => {
  ({ db, close } = await createDb({ memory: true }));
  // 受付で登録した「架空 花子」さん（一人暮らしは空欄）
  const ev = (await req("/api/kiosk/events", "POST", { club: "みゆき会", kind: "朝ご飯会" }, open)).body;
  code = (await req(`/api/kiosk/events/${ev.id}/register`, "POST", { consent: true, name: "架空 花子", gender: "女性" }, open)).body.code;
});
after(async () => close());

test("given 管理者でない / when アンケートの API / then 401", async () => {
  for (const [m, p] of [["POST", "/api/admin/survey-import"], ["GET", "/api/admin/survey-responses"], ["GET", "/api/admin/survey-analysis"]]) {
    assert.equal((await req(p, m, m === "GET" ? undefined : { table: TABLE }, open)).status, 401, `${m} ${p}`);
  }
});

test("given おかしな本文・実施日の列がない表・行がない表 / when 取り込み / then 400", async () => {
  assert.equal((await req("/api/admin/survey-import", "POST", { table: "x" })).status, 400);
  assert.equal((await req("/api/admin/survey-import", "POST", { table: [] })).status, 400);
  const noDate = await req("/api/admin/survey-import", "POST", { table: [["氏名（問1）"], ["a"]] });
  assert.equal(noDate.status, 400);
  assert.match(noDate.body.error, /実施日/);
  assert.equal((await req("/api/admin/survey-import", "POST", { table: [["実施日"]] })).status, 400);
});

test("given 実施日が読めない行 / when 確かめる・取り込む / then 確認は 200 で直すところ、取り込みは 400", async () => {
  const bad = [...TABLE, row({ "実施日": "きのう" })];
  const dry = await req("/api/admin/survey-import", "POST", { table: bad });
  assert.equal(dry.status, 200);
  assert.equal(dry.body.errorCount, 1);
  const run = await req("/api/admin/survey-import", "POST", { table: bad, dryRun: false });
  assert.equal(run.status, 400);
  assert.equal((await db.select().from(surveyResponses)).length, 0);
});

test("given アンケートの表 / when 確かめる → 取り込む → 一覧・分析・CSV → 取り消す / then 空欄を埋めて戻し、名前は出さない", async () => {
  const dry = await req("/api/admin/survey-import", "POST", { fileName: "survey.xlsx", table: TABLE });
  assert.equal(dry.status, 200);
  assert.deepEqual([dry.body.responses, dry.body.linkedExisting, dry.body.anonymous, dry.body.filled], [2, 1, 1, 2]);

  const run = await req("/api/admin/survey-import", "POST", { fileName: "survey.xlsx", table: TABLE, dryRun: false });
  assert.equal(run.status, 201);
  assert.deepEqual({ ...run.body.imported, id: 0 }, { id: 0, events: 1, participants: 0, attendances: 1, alreadyThere: 0, responses: 2, filled: 2 });
  const [p] = await db.select().from(participants).where(eq(participants.code, code));
  assert.deepEqual([p.gender, p.livingAlone, p.ageGroup], ["女性", "はい", "75〜84歳"]);
  const saved = await db.select().from(surveyResponses);
  assert.deepEqual(saved.map((r) => [r.name, r.link, r.filled]), [["架空 花子", "existing", { livingAlone: "はい", ageGroup: "75〜84歳" }], [null, "anonymous", {}]]);

  const list = await req("/api/admin/survey-responses");
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.map((r: any) => [r.code, r.link, r.attendance?.total ?? null]), [[code, "existing", 2], [null, "anonymous", null]]);
  const ana = await req("/api/admin/survey-analysis?demo=0");
  assert.equal(ana.status, 200);
  assert.deepEqual(ana.body.summary, { responses: 2, named: 1, anonymous: 1, linked: 1, people: 1, needsReview: 0 });
  const csv = await req("/api/admin/export/survey_responses.csv");
  assert.equal(csv.status, 200);
  assert.match(csv.text, /^surveyedOn,sc,/); // 先頭の BOM は res.text() が除く
  assert.equal(csv.text.split("\n").length, 3);
  const imports = (await req("/api/admin/imports")).body;
  assert.deepEqual([imports[0].kind, imports[0].responses], ["survey", 2]);
  for (const r of [dry, run, list, ana, csv]) assert.ok(!r.text.includes("架空"), "名前が含まれる");

  assert.equal((await req(`/api/admin/imports/${run.body.imported.id}`, "DELETE")).status, 200);
  const [after] = await db.select().from(participants).where(eq(participants.code, code));
  assert.deepEqual([after.gender, after.livingAlone, after.ageGroup], ["女性", null, null]);
  assert.equal((await db.select().from(surveyResponses)).length, 0);
  assert.deepEqual((await req("/api/admin/survey-responses")).body, []);
});
