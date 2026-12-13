// adminReports usecase（管理の集計系: デモデータ・ダッシュボード・報告書・CSV）の単体テスト。repository はメモリ上の fake を使う
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEMO_CLUBS, DEMO_NAME_PREFIX, DEMO_PLACE, generateDemo } from "../domain/demo.js";
import { createMemoryStore } from "./memory.fake.js";
import { createAdminReportsUsecases } from "./adminReports.js";
import { createSurveyUsecases } from "./survey.js";

// 2026-12-12T20:00Z は Asia/Tokyo では 2026-12-13
const NOW = new Date("2026-12-12T20:00:00Z");

function setup() {
  const store = createMemoryStore();
  let n = 0;
  const survey = createSurveyUsecases(store.repos);
  const reports = createAdminReportsUsecases({ ...store.repos, survey, newToken: () => `token-${++n}`, now: () => NOW });
  return { store, reports };
}

type Store = ReturnType<typeof createMemoryStore>;

function addEvent(store: Store, e: { date: string; place?: string; isTest?: boolean; kind?: string; host?: string }) {
  return store.repos.events.create({ kind: "朝ご飯会", host: "みゆき会", nextDate: null, kioskToken: `tok-${store.data.events.length}`, ...e });
}

let pid = 100000; // fake の採番（1から）と重ならないよう大きくする
function addPerson(store: Store, p: { code: string; name?: string | null; isTest?: boolean; town?: string; gender?: string }) {
  const row = { id: ++pid, consent: true, name: null, isTest: false, createdAt: new Date("2026-12-01T00:00:00Z"), ...p };
  store.data.participants.push(row);
  return row;
}

let aid = 200000;
function addAttendance(store: Store, a: { eventId: number; participantId: number; role?: string; checkedInAt?: Date; checkedOutAt?: Date | null; moodBefore?: number | null; moodAfter?: number | null }) {
  const row = { id: ++aid, role: "参加", checkedInAt: new Date("2026-12-01T00:00:00Z"), checkedOutAt: null, moodBefore: null, moodAfter: null, ...a };
  store.data.attendances.push(row);
  return row;
}

// ---------- デモデータ ----------

test("given デモ会場の会がない・ある / when デモデータの有無 / then 会場で判定する", async () => {
  const { store, reports } = setup();
  await addEvent(store, { date: "2026-12-01" });
  assert.equal(await reports.demoPresent(), false);
  await addEvent(store, { date: "2026-12-02", place: DEMO_PLACE });
  assert.equal(await reports.demoPresent(), true);
});

test("given 実データの参加者 / when デモデータを入れる / then 今日（Asia/Tokyo）から作り、会ごとに受付トークンを振り、ID を今の最大の続きから振り、老人会を足す", async () => {
  const { store, reports } = setup();
  addPerson(store, { code: "0007", name: "本物 一郎" });
  const demo = generateDemo("2026-12-13");
  const r = await reports.addDemo();
  assert.deepEqual(r, { created: true, participants: demo.people.length, events: demo.events.length, attendances: demo.attendances.length });
  const evs = store.data.events;
  assert.equal(evs.length, demo.events.length);
  assert.ok(evs.every((e) => e.place === DEMO_PLACE));
  assert.deepEqual(evs.map((e) => e.date), demo.events.map((e) => e.date));
  assert.equal(new Set(evs.map((e) => e.kioskToken)).size, evs.length);
  assert.ok(evs.every((e) => e.kioskToken.startsWith("token-")));
  const ps = store.data.participants.filter((p) => (p.name ?? "").startsWith(DEMO_NAME_PREFIX));
  assert.equal(ps.length, demo.people.length);
  assert.equal(ps[0].code, "0008");
  assert.ok(ps.every((p) => p.consent));
  assert.equal(store.data.attendances.length, demo.attendances.length);
  assert.ok(store.data.attendances.every((a) => a.checkedOutAt?.getTime() === NOW.getTime()));
  const first = demo.attendances[0];
  const a0 = store.data.attendances[0];
  assert.equal(a0.eventId, evs[first.event].id);
  assert.equal(a0.participantId, ps[first.person].id);
  assert.deepEqual([a0.role, a0.moodBefore, a0.moodAfter], [first.role, first.moodBefore, first.moodAfter]);
  assert.deepEqual((await store.repos.options.lists()).club, [...DEMO_CLUBS]);
});

test("given デモデータを入れ済み / when もう一度入れる / then 何も入れず created: false", async () => {
  const { store, reports } = setup();
  await reports.addDemo();
  const counts = [store.data.events.length, store.data.participants.length, store.data.attendances.length];
  assert.deepEqual(await reports.addDemo(), { created: false });
  assert.deepEqual([store.data.events.length, store.data.participants.length, store.data.attendances.length], counts);
});

test("given デモデータと実データ / when デモデータを消す / then デモの会・出席・参加者だけが消え、実データは残る", async () => {
  const { store, reports } = setup();
  const ev = await addEvent(store, { date: "2026-12-01" });
  const p = addPerson(store, { code: "0001", name: "本物 一郎" });
  addAttendance(store, { eventId: ev.id, participantId: p.id });
  await reports.addDemo();
  await reports.removeDemo();
  assert.deepEqual(store.data.events.map((e) => e.id), [ev.id]);
  assert.deepEqual(store.data.participants.map((x) => x.code), ["0001"]);
  assert.deepEqual(store.data.attendances.map((a) => a.participantId), [p.id]);
  assert.equal(await reports.demoPresent(), false);
});
