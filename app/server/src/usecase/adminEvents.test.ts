// adminEvents usecase（管理の会・出席・参加者）の単体テスト。repository はメモリ上の fake を使う
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEMO_NAME_PREFIX, DEMO_PLACE } from "../domain/demo.js";
import { createMemoryStore } from "./memory.fake.js";
import { createAdminEventsUsecases } from "./adminEvents.js";

function setup() {
  const store = createMemoryStore();
  let n = 0;
  const admin = createAdminEventsUsecases({ ...store.repos, newToken: () => `token-${++n}` });
  return { store, admin };
}

type Store = ReturnType<typeof createMemoryStore>;

function addEvent(store: Store, e: { date: string; place?: string; isTest?: boolean }) {
  return store.repos.events.create({ kind: "朝ご飯会", host: "みゆき会", nextDate: null, kioskToken: `tok-${store.data.events.length}`, ...e });
}

let pid = 1000;
function addPerson(store: Store, p: { code: string; name?: string | null; isTest?: boolean; town?: string; club?: string; consent?: boolean }) {
  const row = { id: ++pid, consent: true, name: null, isTest: false, createdAt: new Date("2026-12-01T00:00:00Z"), ...p };
  store.data.participants.push(row);
  return row;
}

let aid = 2000;
function addAttendance(store: Store, a: { eventId: number; participantId: number; checkedInAt: Date; role?: string }) {
  const row = { id: ++aid, role: "参加", checkedOutAt: null, moodBefore: null, moodAfter: null, ...a };
  store.data.attendances.push(row);
  return row;
}

// ---------- 会 ----------

test("given 会と出席 / when 会の一覧 / then 日付の新しい順（同じ日は ID の大きい順）で出席数を付ける", async () => {
  const { store, admin } = setup();
  const a = await addEvent(store, { date: "2026-12-01" });
  const b = await addEvent(store, { date: "2026-12-08" });
  const c = await addEvent(store, { date: "2026-12-08" });
  const p = addPerson(store, { code: "0001" });
  const q = addPerson(store, { code: "0002" });
  addAttendance(store, { eventId: a.id, participantId: p.id, checkedInAt: new Date() });
  addAttendance(store, { eventId: a.id, participantId: q.id, checkedInAt: new Date() });
  addAttendance(store, { eventId: c.id, participantId: p.id, checkedInAt: new Date() });
  const list = await admin.listEvents({ excludeDemo: false });
  assert.deepEqual(list.map((e) => [e.id, e.attendanceCount]), [[c.id, 1], [b.id, 0], [a.id, 2]]);
  assert.equal(list[0].kioskToken, c.kioskToken);
});

test("given デモ会場の会とテストの会 / when デモを除いて会の一覧 / then 実際の会だけ。除かなければ全部", async () => {
  const { store, admin } = setup();
  const real = await addEvent(store, { date: "2026-12-01" });
  await addEvent(store, { date: "2026-12-02", place: DEMO_PLACE });
  await addEvent(store, { date: "2026-12-03", isTest: true });
  assert.deepEqual((await admin.listEvents({ excludeDemo: true })).map((e) => e.id), [real.id]);
  assert.equal((await admin.listEvents({ excludeDemo: false })).length, 3);
});

test("given 会の内容 / when 会を作る / then 新しい受付トークンを振り、渡した項目で保存する", async () => {
  const { store, admin } = setup();
  const ev = await admin.createEvent({ date: "2026-11-29", kind: "朝ご飯会", place: "集会所", host: "みゆき会", nextDate: "2026-12-06", isTest: true });
  assert.equal(ev.kioskToken, "token-1");
  assert.deepEqual([ev.date, ev.kind, ev.place, ev.host, ev.nextDate, ev.isTest], ["2026-11-29", "朝ご飯会", "集会所", "みゆき会", "2026-12-06", true]);
  const ev2 = await admin.createEvent({ date: "2026-11-30", kind: "体操", place: "", host: "", nextDate: null });
  assert.equal(ev2.kioskToken, "token-2");
  assert.equal(ev2.isTest, false);
  assert.equal(store.data.events.length, 2);
});

test("given 会 / when 一部の項目を更新 / then 渡した項目だけ変える。ない会は null", async () => {
  const { store, admin } = setup();
  const ev = await addEvent(store, { date: "2026-12-01", place: "公民館" });
  const updated = await admin.updateEvent(ev.id, { place: "集会所", nextDate: "2026-12-08" });
  assert.ok(updated);
  assert.deepEqual([updated.date, updated.place, updated.nextDate, updated.host], ["2026-12-01", "集会所", "2026-12-08", "みゆき会"]);
  assert.equal(await admin.updateEvent(ev.id + 100, { place: "x" }), null);
});

test("given 会と出席 / when 会の詳細 / then 会と、受付時刻の順の出席（ID と属性だけで名前なし）を返す。ない会は null", async () => {
  const { store, admin } = setup();
  const ev = await addEvent(store, { date: "2026-12-01" });
  const other = await addEvent(store, { date: "2026-12-02" });
  const p = addPerson(store, { code: "0001", name: "山田 花子", town: "A町" });
  const q = addPerson(store, { code: "0002", name: "佐藤" });
  addAttendance(store, { eventId: ev.id, participantId: p.id, checkedInAt: new Date("2026-12-01T01:00:00Z"), role: "担当" });
  addAttendance(store, { eventId: ev.id, participantId: q.id, checkedInAt: new Date("2026-12-01T00:30:00Z") });
  addAttendance(store, { eventId: other.id, participantId: p.id, checkedInAt: new Date("2026-12-02T00:00:00Z") });
  const detail = await admin.eventDetail(ev.id);
  assert.ok(detail);
  assert.equal(detail.event.id, ev.id);
  assert.deepEqual(detail.attendances.map((a) => [a.code, a.role]), [["0002", "参加"], ["0001", "担当"]]);
  assert.deepEqual(Object.keys(detail.attendances[1]).sort(), ["ageGroup", "checkedInAt", "checkedOutAt", "club", "code", "gender", "id", "moodAfter", "moodBefore", "role", "town"]);
  assert.equal(detail.attendances[1].town, "A町");
  assert.ok(!JSON.stringify(detail).includes("山田"));
  assert.equal(await admin.eventDetail(ev.id + 100), null);
});

// ---------- 出席 ----------

test("given 出席 / when 役割を変える / then 変えた出席を返す。ない出席は null", async () => {
  const { store, admin } = setup();
  const ev = await addEvent(store, { date: "2026-12-01" });
  const p = addPerson(store, { code: "0001" });
  const a = addAttendance(store, { eventId: ev.id, participantId: p.id, checkedInAt: new Date() });
  const row = await admin.setAttendanceRole(a.id, "担当");
  assert.ok(row);
  assert.deepEqual([row.id, row.eventId, row.participantId, row.role], [a.id, ev.id, p.id, "担当"]);
  assert.equal(store.data.attendances[0].role, "担当");
  assert.equal(await admin.setAttendanceRole(a.id + 100, "担当"), null);
});

test("given 出席 / when 消す / then なくなる。ない出席を消しても投げない", async () => {
  const { store, admin } = setup();
  const ev = await addEvent(store, { date: "2026-12-01" });
  const p = addPerson(store, { code: "0001" });
  const a = addAttendance(store, { eventId: ev.id, participantId: p.id, checkedInAt: new Date() });
  await admin.deleteAttendance(a.id);
  assert.equal(store.data.attendances.length, 0);
  await admin.deleteAttendance(a.id);
});

// ---------- 参加者 ----------

test("given 参加者 / when 参加者の一覧 / then ID の順で、名前を含まない管理用の項目だけを返す", async () => {
  const { store, admin } = setup();
  addPerson(store, { code: "0002", name: "佐藤" });
  addPerson(store, { code: "0001", name: "山田 花子", town: "A町" });
  const list = await admin.listParticipants({ excludeDemo: false });
  assert.deepEqual(list.map((p) => p.code), ["0001", "0002"]);
  assert.deepEqual(Object.keys(list[0]).sort(), ["ageGroup", "birthYear", "club", "code", "consent", "createdAt", "externalId", "gender", "id", "isTest", "livingAlone", "mobility", "town", "trigger"]);
  assert.equal(list[0].town, "A町");
  assert.equal(list[1].town, null);
  assert.ok(!JSON.stringify(list).includes("山田") && !JSON.stringify(list).includes("佐藤"));
});

test("given デモの人とテストの人 / when デモを除いて参加者の一覧 / then 実際の人だけ（名前のない人は残す）", async () => {
  const { store, admin } = setup();
  addPerson(store, { code: "0001", name: "山田" });
  addPerson(store, { code: "0002", name: null });
  addPerson(store, { code: "0003", name: `${DEMO_NAME_PREFIX}田中 花子` });
  addPerson(store, { code: "0004", name: "試し", isTest: true });
  assert.deepEqual((await admin.listParticipants({ excludeDemo: true })).map((p) => p.code), ["0001", "0002"]);
  assert.equal((await admin.listParticipants({ excludeDemo: false })).length, 4);
});

test("given 参加者 / when テストの印を変える / then 変えた参加者を名前なしで返す。ない ID は null", async () => {
  const { store, admin } = setup();
  addPerson(store, { code: "0001", name: "山田 花子" });
  const p = await admin.setParticipantTest("0001", true);
  assert.ok(p);
  assert.equal(p.isTest, true);
  assert.equal("name" in p, false);
  assert.equal(store.data.participants[0].isTest, true);
  assert.equal(await admin.setParticipantTest("9999", true), null);
});

// ---------- 参加者の市町村（#33） ----------

test("given 同意ありの参加者 / when 市町村を変える / then 変わり、null で空欄に戻る", async () => {
  const { store, admin } = setup();
  addPerson(store, { code: "0101", name: "本物 一郎", town: "豊中町" });
  const r = await admin.setParticipantAttributes("0101", { town: "豊中市" });
  assert.equal(r.kind, "ok");
  assert.equal(r.kind === "ok" && r.participant.town, "豊中市");
  assert.equal(r.kind === "ok" && "name" in r.participant, false);
  assert.equal(store.data.participants.find((p) => p.code === "0101")!.town, "豊中市");
  await admin.setParticipantAttributes("0101", { town: null });
  assert.equal(store.data.participants.find((p) => p.code === "0101")!.town, null);
});

test("given 同意なしの参加者 / when 市町村を変える / then 断って何も変えない", async () => {
  const { store, admin } = setup();
  addPerson(store, { code: "0102", consent: false });
  assert.deepEqual(await admin.setParticipantAttributes("0102", { town: "豊中市", club: "みゆき会" }), { kind: "noConsent" });
  assert.equal(store.data.participants.find((p) => p.code === "0102")!.town ?? null, null);
});

test("given ない番号 / when 市町村を変える / then notFound", async () => {
  const { admin } = setup();
  assert.deepEqual(await admin.setParticipantAttributes("9999", { town: "豊中市" }), { kind: "notFound" });
});

test("given 同意ありの参加者 / when 老人会を変える / then 変わり、null で空欄に戻り、市町村はそのまま", async () => {
  const { store, admin } = setup();
  addPerson(store, { code: "0103", town: "豊中市", club: "さくら会" });
  const r = await admin.setParticipantAttributes("0103", { club: "みゆき会" });
  assert.equal(r.kind === "ok" && r.participant.club, "みゆき会");
  await admin.setParticipantAttributes("0103", { club: null });
  const row = store.data.participants.find((p) => p.code === "0103")!;
  assert.equal(row.club, null);
  assert.equal(row.town, "豊中市");
});
