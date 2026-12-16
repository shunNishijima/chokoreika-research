// 受付で会の日付（今日／別の日）を選んで始める API（POST /api/kiosk/events の date）の結合テスト
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createDb, type Db } from "../db/client.js";
import { createApp } from "../compose.js";
import { tokyoDate } from "../domain/dates.js";

let db: Db;
let close: () => Promise<void>;
const app = () => createApp({ db, sessionSecret: "t".repeat(32), kioskOpen: true, authenticateAdmin: async () => "admin@example.com" });
const post = (path: string, body: unknown) => app().request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
// 東京の今日から n 日ずらした日付
const shift = (n: number) => {
  const [y, m, d] = tokyoDate(new Date()).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

before(async () => { ({ db, close } = await createDb({ memory: true })); });
after(async () => close());

test("given 試用モード / when 日付を指定して会を始める / then その日付の会ができ、同じ日付なら同じ会、受付の記録はその会に入る", async () => {
  const day = shift(-10);
  const a = await post("/api/kiosk/events", { club: "日付会", kind: "朝ご飯会", date: day });
  assert.equal(a.status, 201);
  const ev = await a.json() as { id: number; date: string; host: string; kind: string };
  assert.equal(ev.date, day);
  const b = await post("/api/kiosk/events", { club: "日付会", kind: "朝ご飯会", date: day });
  assert.equal(b.status, 200);
  assert.equal((await b.json() as { id: number }).id, ev.id);
  // 今日の会は別にできる
  const today = await post("/api/kiosk/events", { club: "日付会", kind: "朝ご飯会" });
  assert.equal(today.status, 201);
  assert.notEqual((await today.json() as { id: number }).id, ev.id);
  // 1年先（365日後）まではこれからの会として作れる
  assert.equal((await post("/api/kiosk/events", { club: "日付会", kind: "朝ご飯会", date: shift(365) })).status, 201);
  // 受付の記録はその会に入る
  assert.equal((await post(`/api/kiosk/events/${ev.id}/register`, { consent: true, name: "日付 花子" })).status, 201);
  const session = await (await app().request(`/api/kiosk/events/${ev.id}/session`)).json() as { event: { date: string } };
  assert.equal(session.event.date, day);
  const events = await (await app().request("/api/admin/events")).json() as { id: number; date: string; visits?: number }[];
  assert.equal(events.find((e) => e.id === ev.id)?.date, day);
});

test("given ありえない日付・2000年より前・1年より先・形の違う日付 / when 会を始める / then 400 で会を作らない", async () => {
  for (const date of ["2025-02-30", "2026-13-01", "1999-12-31", shift(366), "2026/12/16", "20261216", "", 20261216]) {
    const res = await post("/api/kiosk/events", { club: "だめ会", kind: "朝ご飯会", date });
    assert.equal(res.status, 400, String(date));
  }
  const clubs = await (await app().request("/api/kiosk/clubs")).json() as string[];
  assert.ok(!clubs.includes("だめ会"));
});

test("given 日付なし / when 会を始める / then 今日（日本時間）の会（ネコ受付と同じ）", async () => {
  const res = await post("/api/kiosk/events", { club: "今日会", kind: "ネコの会" });
  assert.equal(res.status, 201);
  assert.equal((await res.json() as { date: string }).date, tokyoDate(new Date()));
});
