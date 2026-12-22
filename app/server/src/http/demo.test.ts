// デモデータ（ダッシュボードの見た目を確かめるためのモック）の投入と削除のテスト
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createDb, type Db } from "../db/client.js";
import { createApp } from "../compose.js";

let db: Db;
let close: () => Promise<void>;
let realCode: string; // 実データの参加者（本物 一郎）の ID。管理 API は名前を返さないので ID で見分ける
const app = () => createApp({ db, sessionSecret: "t".repeat(32), kioskOpen: true, authenticateAdmin: async (c) => (c.req.header("x-test-admin") === "ok" ? "admin" : null) });
const admin = { "x-test-admin": "ok", "content-type": "application/json" };
const req = async (path: string, method = "GET", body?: unknown, headers: Record<string, string> = admin) => {
  const res = await app().request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as any };
};

before(async () => { ({ db, close } = await createDb({ memory: true })); });
after(async () => close());

test("given 管理者でない / when デモデータを入れる / then 401", async () => {
  assert.equal((await req("/api/admin/demo", "POST", {}, { "content-type": "application/json" })).status, 401);
});

test("given 実データが1件 / when デモデータを入れる / then ダッシュボードに複数の会・市町村・気持ちの変化が出る", async () => {
  const ev = await req("/api/kiosk/events", "POST", { club: "みゆき会", kind: "朝ご飯会" });
  realCode = (await req(`/api/kiosk/events/${ev.body.id}/register`, "POST", { consent: true, name: "本物 一郎", town: "豊中市" })).body.code;
  const r = await req("/api/admin/demo", "POST", {});
  assert.equal(r.status, 201);
  assert.ok(r.body.participants >= 60);
  const d = (await req("/api/admin/dashboard")).body;
  assert.ok(d.kpis.events >= 10);
  assert.ok(d.townHeat.towns.length >= 6);
  assert.ok(d.mood.pairs > 20);
  assert.ok(d.kpis.helpers > 0);
  assert.equal((await req("/api/admin/demo")).body.present, true);
});

test("given デモデータを入れ済み / when もう一度入れる / then 二重には入らない", async () => {
  const before = (await req("/api/admin/participants")).body.length;
  await req("/api/admin/demo", "POST", {});
  assert.equal((await req("/api/admin/participants")).body.length, before);
});

test("given デモデータと実データ / when デモを含めないでダッシュボード / then 実データだけを集計し、指定なしならデモも含める", async () => {
  const real = (await req("/api/admin/dashboard?demo=0")).body;
  assert.equal(real.kpis.events, 1);
  assert.equal(real.kpis.uniques, 1);
  assert.equal(real.kpis.visits, 1);
  assert.ok((await req("/api/admin/dashboard")).body.kpis.events >= 10);
});

test("given デモデータと実データ / when demo=0 で一覧・報告書・CSV / then どれも実データだけ", async () => {
  assert.deepEqual((await req("/api/admin/participants?demo=0")).body.map((p: any) => p.code), [realCode]);
  assert.equal((await req("/api/admin/events?demo=0")).body.length, 1);
  assert.equal((await req("/api/admin/report?demo=0")).body.dashboard.kpis.events, 1);
  const csvRows = async (name: string) => (await (await app().request(`/api/admin/export/${name}?demo=0`, { headers: admin })).text()).trim().split("\n").length - 1;
  assert.equal(await csvRows("participants.csv"), 1);
  assert.equal(await csvRows("attendances.csv"), 1);
  assert.equal(await csvRows("events.csv"), 1);
  assert.equal(await csvRows("answers.csv"), 0);
  assert.ok((await req("/api/admin/participants")).body.length > 1);
});

test("given デモデータと実データ / when デモデータを消す / then デモだけ消えて実データは残る", async () => {
  const r = await req("/api/admin/demo", "DELETE");
  assert.equal(r.status, 200);
  const ps = (await req("/api/admin/participants")).body;
  assert.deepEqual(ps.map((p: any) => p.code), [realCode]);
  const evs = (await req("/api/admin/events")).body;
  assert.equal(evs.length, 1);
  assert.equal((await req("/api/admin/demo")).body.present, false);
});

test("given 実データの会と参加者 / when テストの印を付けて demo=0 / then 印付きの会・参加者・その出席が除かれ、印を外すと戻る", async () => {
  const real = await req("/api/kiosk/events", "POST", { club: "みゆき会", kind: "朝ご飯会" });
  const t = await req("/api/kiosk/events", "POST", { club: "みゆき会", kind: "映画会" });
  const a = await req(`/api/kiosk/events/${real.body.id}/register`, "POST", { consent: true, name: "本物 二郎" });
  const b = await req(`/api/kiosk/events/${real.body.id}/register`, "POST", { consent: true, name: "試し 三郎" });
  await req(`/api/kiosk/events/${t.body.id}/register`, "POST", { consent: true, name: "本物 四郎" });
  assert.equal((await req(`/api/admin/participants/${b.body.code}`, "PATCH", { isTest: true })).status, 200);
  await req(`/api/admin/events/${t.body.id}`, "PATCH", { place: "公民館", host: "みゆき会" });
  const patched = await req(`/api/admin/events/${t.body.id}`, "PATCH", { isTest: true });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.place, "公民館"); // 印だけ変え、ほかの欄は消さない
  assert.equal(patched.body.host, "みゆき会");
  const codes = (await req("/api/admin/participants?demo=0")).body.map((p: any) => p.code);
  assert.ok(codes.includes(a.body.code) && !codes.includes(b.body.code));
  assert.deepEqual((await req("/api/admin/events?demo=0")).body.map((e: any) => e.id), [real.body.id]);
  assert.equal((await req("/api/admin/dashboard?demo=0")).body.kpis.visits, 2); // 前のテストの本物 一郎 + 本物 二郎
  const csv = await (await app().request("/api/admin/export/attendances.csv?demo=0", { headers: admin })).text();
  assert.ok(csv.includes(a.body.code) && !csv.includes(b.body.code));
  assert.equal((await req("/api/admin/participants")).body.find((p: any) => p.code === b.body.code).isTest, true);
  await req(`/api/admin/participants/${b.body.code}`, "PATCH", { isTest: false });
  assert.ok((await req("/api/admin/participants?demo=0")).body.some((p: any) => p.code === b.body.code));
});

test("given 実データの参加者 / when 市町村を PATCH / then 変わり、同意なしは 400、ない番号は 404、空の本文は 400", async () => {
  const ev = await req("/api/kiosk/events", "POST", { club: "みゆき会", kind: "朝ご飯会" });
  const a = await req(`/api/kiosk/events/${ev.body.id}/register`, "POST", { consent: true, name: "本物 五郎" });
  const ok = await req(`/api/admin/participants/${a.body.code}`, "PATCH", { town: " 豊中市 " });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.town, "豊中市");
  assert.equal("name" in ok.body, false);
  assert.equal((await req("/api/admin/participants")).body.find((p: any) => p.code === a.body.code).town, "豊中市");
  assert.equal((await req(`/api/admin/participants/${a.body.code}`, "PATCH", { town: null })).body.town, null);
  const n = await req(`/api/kiosk/events/${ev.body.id}/register`, "POST", { consent: false });
  const refused = await req(`/api/admin/participants/${n.body.code}`, "PATCH", { town: "豊中市", isTest: true });
  assert.equal(refused.status, 400);
  const after = (await req("/api/admin/participants")).body.find((p: any) => p.code === n.body.code);
  assert.equal(after.town, null);
  assert.equal(after.isTest, false); // 断ったときはテストの印も変えない
  assert.equal((await req("/api/admin/participants/9999", "PATCH", { town: "豊中市" })).status, 404);
  assert.equal((await req(`/api/admin/participants/${a.body.code}`, "PATCH", {})).status, 400);
});

test("given 実データの参加者 / when 老人会を PATCH / then 変わり、null で空欄、市町村と一緒にも送れ、同意なしは 400", async () => {
  const ev = await req("/api/kiosk/events", "POST", { club: "みゆき会", kind: "朝ご飯会" });
  const a = await req(`/api/kiosk/events/${ev.body.id}/register`, "POST", { consent: true, name: "本物 六郎", club: "みゆき会" });
  const r = await req(`/api/admin/participants/${a.body.code}`, "PATCH", { club: " しまだグループ " });
  assert.equal(r.status, 200);
  assert.equal(r.body.club, "しまだグループ");
  const both = await req(`/api/admin/participants/${a.body.code}`, "PATCH", { town: "豊中市", club: null });
  assert.equal(both.body.club, null);
  assert.equal(both.body.town, "豊中市");
  const n = await req(`/api/kiosk/events/${ev.body.id}/register`, "POST", { consent: false });
  assert.equal((await req(`/api/admin/participants/${n.body.code}`, "PATCH", { club: "みゆき会" })).status, 400);
  assert.equal((await req("/api/admin/participants")).body.find((p: any) => p.code === n.body.code).club, null);
});
