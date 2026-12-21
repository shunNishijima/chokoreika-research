// 管理 API（/api/admin/*）は参加者の名前を返さない。名前は受付で DB に保存し、本人の画面だけに出す（#4）
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { createDb, type Db } from "../db/client.js";
import { participants } from "../db/schema.js";
import { DEMO_NAME_PREFIX } from "../domain/demo.js";
import { createApp } from "../compose.js";

let db: Db;
let close: () => Promise<void>;
const app = () => createApp({ db, sessionSecret: "t".repeat(32), kioskOpen: true, authenticateAdmin: async (c) => (c.req.header("x-test-admin") === "ok" ? "admin" : null) });
const admin = { "x-test-admin": "ok", "content-type": "application/json" };
const open = { "content-type": "application/json" };
const req = async (path: string, method = "GET", body?: unknown, headers: Record<string, string> = admin) => {
  const res = await app().request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, text: await res.text() };
};

const NAME = "秘匿 花子";
// 紙アンケートの表（登録済みの人と同じ名前・名前が要確認の人・新しい人）
const SURVEY = [
  ["氏名（問1）", "実施日", "参加先SC", "活動名", "確認事項"],
  [NAME, "2026-12-19", "みゆき", "映画会", ""],
  ["秘匿 次郎", "2026-12-19", "みゆき", "映画会", "氏名の漢字は要確認。"],
  ["秘匿 三郎", "2026-12-19", "みゆき", "映画会", ""],
];
let eventId: number;
let code: string;
let attendanceId: number;

before(async () => {
  ({ db, close } = await createDb({ memory: true }));
  eventId = JSON.parse((await req("/api/kiosk/events", "POST", { club: "みゆき会", kind: "朝ご飯会" }, open)).text).id;
  const q = JSON.parse((await req("/api/admin/questions", "POST", { title: "朝ご飯は食べる？", type: "single", options: ["毎日", "ときどき"] })).text);
  const reg = await req(`/api/kiosk/events/${eventId}/register`, "POST", { consent: true, name: NAME, town: "A町", mood: 4, extra: { [q.id]: "毎日" } }, open);
  assert.equal(reg.status, 201);
  code = JSON.parse(reg.text).code;
  await req(`/api/kiosk/events/${eventId}/checkout`, "POST", { code, mood: 5 }, open);
  assert.equal((await req("/api/admin/demo", "POST", {})).status, 201);
});
after(async () => close());

// JSON のどこかに name というキーがある参加者・出席の行を探す
function participantLikeWithName(v: unknown): boolean {
  if (Array.isArray(v)) return v.some(participantLikeWithName);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("code" in o && "name" in o) return true;
    return Object.values(o).some(participantLikeWithName);
  }
  return false;
}

test("given 名前付きで受付 / when 登録 / then DB の participants.name に保存され、本人の画面には名前が返る", async () => {
  const [p] = await db.select().from(participants).where(eq(participants.code, code));
  assert.equal(p.name, NAME);
  const inn = await req(`/api/kiosk/events/${eventId}/checkin`, "POST", { code }, open);
  assert.equal(JSON.parse(inn.text).name, NAME);
});

test("given 名前付きで受付した参加者とデモデータ / when 管理APIを順に呼ぶ / then どのレスポンスにも名前が含まれない", async () => {
  const [{ id }] = JSON.parse((await req(`/api/admin/events/${eventId}`)).text).attendances;
  attendanceId = id;
  const calls: [string, string, unknown?][] = [
    ["GET", "/api/admin/me"],
    ["GET", "/api/admin/kiosk-passcode"],
    ["GET", "/api/admin/events"],
    ["GET", "/api/admin/events?demo=0"],
    ["GET", `/api/admin/events/${eventId}`],
    ["PATCH", `/api/admin/events/${eventId}`, { place: "集会所" }],
    ["PATCH", `/api/admin/attendances/${attendanceId}`, { role: "担当" }],
    ["GET", "/api/admin/demo"],
    ["GET", "/api/admin/questions"],
    ["GET", "/api/admin/participants"],
    ["GET", "/api/admin/participants?demo=0"],
    ["PATCH", `/api/admin/participants/${code}`, { isTest: true }],
    ["PATCH", `/api/admin/participants/${code}`, { isTest: false }],
    ["GET", "/api/admin/options"],
    ["GET", "/api/admin/dashboard"],
    ["GET", "/api/admin/dashboard?demo=0&suppress=1"],
    ["GET", "/api/admin/report"],
    ["GET", "/api/admin/report?suppress=0"],
    ["GET", "/api/admin/report?demo=0&suppress=0"],
    ["GET", "/api/admin/export/participants.csv"],
    ["GET", "/api/admin/export/attendances.csv"],
    ["GET", "/api/admin/export/answers.csv"],
    ["GET", "/api/admin/export/events.csv"],
    // 過去の記録の取り込み（表に名前があっても、確認・取り込み・履歴に名前を返さない）
    ["POST", "/api/admin/import", { fileName: "past.csv", table: [["日付", "名前"], ["2025/4/5", NAME], ["2025/4/6", "別人 太郎"]] }],
    ["POST", "/api/admin/import", { fileName: "past.csv", table: [["日付", "名前"], ["2025/4/5", NAME], ["2025/4/6", "別人 太郎"]], dryRun: false }],
    // 紙アンケートの回答（表に名前があっても、確認・取り込み・一覧・分析・CSV・履歴に名前を返さない）
    ["POST", "/api/admin/survey-import", { fileName: "survey.xlsx", table: SURVEY }],
    ["POST", "/api/admin/survey-import", { fileName: "survey.xlsx", table: SURVEY, dryRun: false }],
    ["GET", "/api/admin/survey-responses"],
    ["GET", "/api/admin/survey-responses?demo=0"],
    ["GET", "/api/admin/survey-analysis"],
    ["GET", "/api/admin/export/survey_responses.csv"],
    ["GET", "/api/admin/imports"],
  ];
  // デモの出席一覧も、デモの参加者の名前を出さない
  const demoEvent = JSON.parse((await req("/api/admin/events")).text).find((e: any) => e.place === "（デモデータ）");
  calls.push(["GET", `/api/admin/events/${demoEvent.id}`]);
  for (const [method, path, body] of calls) {
    const r = await req(path, method, body);
    assert.equal(r.status < 400, true, `${method} ${path} -> ${r.status}`);
    assert.ok(!r.text.includes(NAME), `${method} ${path} に名前が含まれる`);
    assert.ok(!r.text.includes("秘匿"), `${method} ${path} にアンケートの名前が含まれる`);
    assert.ok(!r.text.includes(DEMO_NAME_PREFIX), `${method} ${path} にデモの名前が含まれる`);
    if (!path.includes("/export/")) assert.ok(!participantLikeWithName(JSON.parse(r.text)), `${method} ${path} の参加者・出席に name がある`);
  }
});

test("given 名前が見えない管理API / when 参加者一覧 / then 名前以外の項目はこれまでどおり返る", async () => {
  const p = JSON.parse((await req("/api/admin/participants")).text).find((x: any) => x.code === code);
  assert.equal(p.consent, true);
  assert.equal(p.town, "A町");
  assert.equal(p.isTest, false);
  assert.equal("name" in p, false);
  const a = JSON.parse((await req(`/api/admin/events/${eventId}`)).text).attendances.find((x: any) => x.code === code);
  assert.equal(a.moodBefore, 4);
  assert.equal(a.moodAfter, 5);
  assert.equal("name" in a, false);
});
