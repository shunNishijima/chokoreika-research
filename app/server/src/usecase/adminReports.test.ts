// adminReports usecase（管理の集計系: デモデータ・ダッシュボード・報告書・CSV）の単体テスト。repository はメモリ上の fake を使う
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEMO_CLUBS, DEMO_NAME_PREFIX, DEMO_PLACE, generateDemo } from "../domain/demo.js";
import { buildDashboard } from "../domain/metrics.js";
import { buildReport } from "../domain/report.js";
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

// ---------- ダッシュボード・報告書 ----------

// 実データの会・参加者と、デモ会場の会・テストの会・デモの人・テストの人を混ぜる
async function mixed(store: Store) {
  await store.repos.questions.insertIfMissing([]);
  const q = await store.repos.questions.create({ key: "q_custom", title: "朝ごはんは？", hint: "", type: "single", options: ["毎日", "ときどき"], optional: true, builtin: false, sort: 100, enabled: true });
  const real = await addEvent(store, { date: "2026-12-01" });
  const demoEv = await addEvent(store, { date: "2026-12-02", place: DEMO_PLACE });
  const testEv = await addEvent(store, { date: "2026-12-03", isTest: true });
  const a = addPerson(store, { code: "0001", name: "本物 一郎", gender: "男性", town: "豊中市" });
  const b = addPerson(store, { code: "0002", name: null, gender: "女性" });
  const d = addPerson(store, { code: "0003", name: `${DEMO_NAME_PREFIX}山田 花子`, gender: "女性" });
  const t = addPerson(store, { code: "0004", name: "試し 三郎", isTest: true, gender: "男性" });
  addAttendance(store, { eventId: real.id, participantId: a.id, moodBefore: 3, moodAfter: 4 });
  addAttendance(store, { eventId: real.id, participantId: b.id, role: "担当" });
  addAttendance(store, { eventId: real.id, participantId: d.id });
  addAttendance(store, { eventId: real.id, participantId: t.id });
  addAttendance(store, { eventId: demoEv.id, participantId: a.id });
  addAttendance(store, { eventId: testEv.id, participantId: b.id });
  store.data.answers.push(
    { participantId: a.id, questionId: q.id, value: "毎日", createdAt: new Date("2026-12-01T01:00:00Z") },
    { participantId: d.id, questionId: q.id, value: "ときどき", createdAt: new Date("2026-12-01T01:00:00Z") },
  );
  return { q, real, a, b };
}

test("given 追加した質問と回答 / when ダッシュボード / then 最初からある質問を入れたうえで、builtin でない質問とその回答を含めて集計する", async () => {
  const { store, reports } = setup();
  const { q } = await mixed(store);
  const d = await reports.dashboard({ excludeDemo: false, hideSmall: false });
  assert.ok(store.data.questions.some((x) => x.builtin)); // 最初からある質問を入れた
  assert.deepEqual(d.breakdowns.custom.map((c) => [c.id, c.title, c.answered]), [[q.id, "朝ごはんは？", 2]]);
  assert.equal(d.kpis.events, 3);
  assert.equal(d.kpis.visits, 6);
});

test("given デモ・テストの記録 / when デモを除いてダッシュボード / then 実際の会と実際の人の出席・回答だけで集計する", async () => {
  const { store, reports } = setup();
  const { q, real, a, b } = await mixed(store);
  const d = await reports.dashboard({ excludeDemo: true, hideSmall: false });
  assert.equal(d.kpis.events, 1);
  assert.equal(d.kpis.visits, 2);
  assert.equal(d.kpis.uniques, 2);
  assert.deepEqual(d.breakdowns.custom.map((c) => [c.id, c.answered]), [[q.id, 1]]);
  const evs = [store.data.events.find((e) => e.id === real.id)!];
  const ps = (await store.repos.participants.list({ excludeDemo: true }));
  assert.deepEqual(ps.map((p) => p.id), [a.id, b.id]);
  const as = store.data.attendances.filter((x) => x.eventId === real.id && [a.id, b.id].includes(x.participantId));
  const customQuestions = [{ id: q.id, title: q.title, type: q.type, options: q.options }];
  const answers = [{ participantId: a.id, questionId: q.id, value: "毎日" }];
  assert.deepEqual(d, buildDashboard({ events: evs, participants: ps, attendances: as, customQuestions, answers }, {}));
});

test("given 5人未満の区分 / when hideSmall を付けてダッシュボード / then 5人未満を隠し、付けなければ隠さない", async () => {
  const { store, reports } = setup();
  await mixed(store);
  const shown = await reports.dashboard({ excludeDemo: true, hideSmall: false });
  const hidden = await reports.dashboard({ excludeDemo: true, hideSmall: true });
  assert.deepEqual(shown.breakdowns.gender.map((g) => g.count), [1, 1]);
  assert.deepEqual(hidden.breakdowns.gender.map((g) => g.count), [null, null]);
});

test("given 会と出席 / when 報告書 / then asOf を今日（Asia/Tokyo）にし、ダッシュボードと報告書を同じ範囲で返す。hideSmall なら5人未満を隠す", async () => {
  const { store, reports } = setup();
  const { real, a, b } = await mixed(store);
  const range = { from: "2026-11-01", to: "2026-12-31", kind: "朝ご飯会", host: "みゆき会" };
  const r = await reports.report({ excludeDemo: true, hideSmall: true, ...range });
  const evs = [store.data.events.find((e) => e.id === real.id)!];
  const ps = await store.repos.participants.list({ excludeDemo: true });
  const as = store.data.attendances.filter((x) => x.eventId === real.id && [a.id, b.id].includes(x.participantId));
  assert.deepEqual(r.dashboard, buildDashboard({ events: evs, participants: ps, attendances: as }, { ...range, suppressBelow: 5 }));
  assert.deepEqual(r.report, buildReport({ events: evs, participants: ps, attendances: as }, { ...range, suppressBelow: 5, asOf: "2026-12-13" }));
  const open = await reports.report({ excludeDemo: true, hideSmall: false, ...range });
  assert.deepEqual(open.report, buildReport({ events: evs, participants: ps, attendances: as }, { ...range, asOf: "2026-12-13" }));
  assert.notDeepEqual(open.dashboard.breakdowns.gender, r.dashboard.breakdowns.gender);
});

// ---------- CSV ----------

const lines = (csv: string | null) => {
  assert.ok(csv?.startsWith("﻿"));
  return csv!.slice(1).split("\n");
};

test("given 参加者 / when participants.csv / then 名前のない許可した列を ID の昇順で出す", async () => {
  const { store, reports } = setup();
  await mixed(store);
  const ls = lines(await reports.exportCsv("participants.csv", { excludeDemo: false }));
  assert.equal(ls[0], "code,externalId,consent,ageGroup,gender,town,club,trigger,livingAlone,mobility,birthYear,createdAt");
  assert.deepEqual(ls.slice(1).map((l) => l.split(",")[0]), ["0001", "0002", "0003", "0004"]);
  assert.equal(ls[1], `0001,,true,,男性,豊中市,,,,,,${String(new Date("2026-12-01T00:00:00Z"))}`);
  assert.ok(!ls.join("\n").includes("一郎") && !ls.join("\n").includes(DEMO_NAME_PREFIX));
});

test("given 出席 / when attendances.csv / then 会の日付・ID の昇順で、会と参加者の ID を付けて出す", async () => {
  const { store, reports } = setup();
  await mixed(store);
  const ls = lines(await reports.exportCsv("attendances.csv", { excludeDemo: false }));
  assert.equal(ls[0], "date,kind,code,role,checkedInAt,checkedOutAt,moodBefore,moodAfter");
  assert.deepEqual(ls.slice(1).map((l) => l.split(",").slice(0, 4).join(",")), [
    "2026-12-01,朝ご飯会,0001,参加", "2026-12-01,朝ご飯会,0002,担当", "2026-12-01,朝ご飯会,0003,参加", "2026-12-01,朝ご飯会,0004,参加",
    "2026-12-02,朝ご飯会,0001,参加", "2026-12-03,朝ご飯会,0002,参加",
  ]);
  assert.equal(ls[1], `2026-12-01,朝ご飯会,0001,参加,${String(new Date("2026-12-01T00:00:00Z"))},,3,4`);
});

test("given 追加した質問への回答 / when answers.csv / then ID・質問の並び順の昇順で、質問の見出しを付けて出す", async () => {
  const { store, reports } = setup();
  const { a } = await mixed(store);
  const q2 = await store.repos.questions.create({ key: "q_first", title: "ひとこと", hint: "", type: "text", options: [], optional: true, builtin: false, sort: 50, enabled: true });
  store.data.answers.push({ participantId: a.id, questionId: q2.id, value: "よろしく, ね", createdAt: new Date("2026-12-01T02:00:00Z") });
  const ls = lines(await reports.exportCsv("answers.csv", { excludeDemo: false }));
  assert.deepEqual(ls, [
    "code,question,value,answeredAt",
    `0001,ひとこと,"よろしく, ね",${String(new Date("2026-12-01T02:00:00Z"))}`,
    `0001,朝ごはんは？,毎日,${String(new Date("2026-12-01T01:00:00Z"))}`,
    `0003,朝ごはんは？,ときどき,${String(new Date("2026-12-01T01:00:00Z"))}`,
  ]);
});

test("given 会 / when events.csv / then 会の日付の昇順で出す", async () => {
  const { store, reports } = setup();
  await addEvent(store, { date: "2026-12-08", host: "さくら会" });
  const e = await addEvent(store, { date: "2026-12-01" });
  await store.repos.events.update(e.id, { place: "公民館", nextDate: "2026-12-15" });
  const ls = lines(await reports.exportCsv("events.csv", { excludeDemo: false }));
  assert.equal(ls[0], "id,date,kind,place,host,nextDate");
  assert.equal(ls[1], `${e.id},2026-12-01,朝ご飯会,公民館,みゆき会,2026-12-15`);
  assert.ok(ls[2].includes(",2026-12-08,朝ご飯会,,さくら会,"));
  assert.equal(ls.length, 3);
});

test("given デモ・テストの記録 / when デモを除いて CSV / then どれも実データだけ", async () => {
  const { store, reports } = setup();
  await mixed(store);
  const rows = async (name: string) => lines(await reports.exportCsv(name, { excludeDemo: true })).slice(1);
  assert.deepEqual((await rows("participants.csv")).map((l) => l.split(",")[0]), ["0001", "0002"]);
  assert.deepEqual((await rows("attendances.csv")).map((l) => l.split(",").slice(0, 3).join(",")), ["2026-12-01,朝ご飯会,0001", "2026-12-01,朝ご飯会,0002"]);
  assert.deepEqual((await rows("answers.csv")).map((l) => l.split(",")[0]), ["0001"]);
  assert.deepEqual((await rows("events.csv")).map((l) => l.split(",")[1]), ["2026-12-01"]);
});

test("given ない名前 / when CSV / then null", async () => {
  const { reports } = setup();
  assert.equal(await reports.exportCsv("names.csv", { excludeDemo: false }), null);
});

test("given 同じ日の会が2つ / when ダッシュボード・報告書 / then 会の推移は ID の順（作った順）に並ぶ", async () => {
  const { store, reports } = setup();
  const first = await addEvent(store, { date: "2026-12-05", kind: "朝ご飯会" });
  const second = await addEvent(store, { date: "2026-12-05", kind: "映画会" });
  const p = addPerson(store, { code: "0001" });
  addAttendance(store, { eventId: first.id, participantId: p.id });
  addAttendance(store, { eventId: second.id, participantId: p.id });
  assert.deepEqual((await reports.dashboard({ excludeDemo: false, hideSmall: false })).series.map((s) => s.eventId), [first.id, second.id]);
  assert.deepEqual((await reports.report({ excludeDemo: false, hideSmall: false })).dashboard.series.map((s) => s.eventId), [first.id, second.id]);
});
