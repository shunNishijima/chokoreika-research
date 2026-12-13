// kiosk usecase（受付の処理）の単体テスト。repository はメモリ上の fake を使う
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMemoryStore, fakePasscodes } from "./memory.fake.js";
import { createKioskDeviceUsecases } from "./kioskDevice.js";
import { createSurveyUsecases } from "./survey.js";
import { createKioskUsecases, type KioskDeps } from "./kiosk.js";

// 2026-12-12T16:00Z は東京では 2026-12-13
const NOW = new Date("2026-12-12T16:00:00Z");

function setup({ kioskOpen = false, now = NOW, override = {} as Partial<KioskDeps> } = {}) {
  const store = createMemoryStore();
  const device = createKioskDeviceUsecases({ settings: store.repos.settings, passcodes: fakePasscodes, kioskOpen });
  const survey = createSurveyUsecases(store.repos);
  let n = 0;
  const kiosk = createKioskUsecases({ ...store.repos, device, survey, now: () => now, newToken: () => `token-${++n}`, ...override });
  return { store, device, kiosk };
}

async function addEvent(store: ReturnType<typeof createMemoryStore>, e: { date: string; host: string; kind?: string; nextDate?: string | null }) {
  return store.repos.events.create({ kind: "朝ご飯会", nextDate: null, kioskToken: `tok-${e.date}-${e.host}-${e.kind ?? ""}`, ...e });
}

// ---------- 会の認可・一覧・開始 ----------

test("given 登録済みの端末 / when 会の認可 / then その会を返す。会がなければ null", async () => {
  const { store, device, kiosk } = setup();
  await device.setPasscode("asagohan");
  const tag = await device.register("asagohan");
  const ev = await addEvent(store, { date: "2026-12-13", host: "みゆき会" });
  assert.equal((await kiosk.authorizeEvent(ev.id, { deviceTag: tag, token: null }))?.id, ev.id);
  assert.equal(await kiosk.authorizeEvent(ev.id + 100, { deviceTag: tag, token: null }), null);
});

test("given 端末なし / when その会の受付トークンで認可 / then 開ける。ほかの会のトークンやトークンなしは null", async () => {
  const { store, kiosk } = setup();
  const ev = await addEvent(store, { date: "2026-12-13", host: "みゆき会" });
  const other = await addEvent(store, { date: "2026-12-13", host: "さくら会" });
  assert.equal((await kiosk.authorizeEvent(ev.id, { deviceTag: null, token: ev.kioskToken }))?.id, ev.id);
  assert.equal(await kiosk.authorizeEvent(other.id, { deviceTag: null, token: ev.kioskToken }), null);
  assert.equal(await kiosk.authorizeEvent(ev.id, { deviceTag: null, token: null }), null);
});

test("given 試用モード / when 端末もトークンもなしで認可 / then 開ける", async () => {
  const { store, kiosk } = setup({ kioskOpen: true });
  const ev = await addEvent(store, { date: "2026-12-13", host: "みゆき会" });
  assert.equal((await kiosk.authorizeEvent(ev.id, { deviceTag: null, token: null }))?.id, ev.id);
});

test("given 設定の老人会 / when 老人会の一覧 / then 設定の並び順で返す", async () => {
  const { store, kiosk } = setup();
  store.data.options.push({ id: 900, kind: "club", label: "さくら会", sort: 1 }, { id: 901, kind: "club", label: "みゆき会", sort: 0 }, { id: 902, kind: "town", label: "A町", sort: 0 });
  assert.deepEqual(await kiosk.clubs(), ["みゆき会", "さくら会"]);
});

test("given 保存した活動名と過去の会 / when 活動名の一覧 / then 保存した順の名前のあとに過去の会の種類を重複なしで返す", async () => {
  const { store, kiosk } = setup();
  await addEvent(store, { date: "2026-01-01", host: "A", kind: "体操" });
  await addEvent(store, { date: "2026-01-02", host: "A", kind: "合唱" });
  await addEvent(store, { date: "2026-01-03", host: "B", kind: "囲碁" });
  await kiosk.addActivity("A", "朝ご飯会");
  await kiosk.addActivity("A", "体操");
  await kiosk.addActivity("A", "体操");
  assert.deepEqual(await kiosk.activities("A"), ["朝ご飯会", "体操", "合唱"]);
  assert.deepEqual(await kiosk.activities("C"), []);
  assert.equal(store.data.clubActivities.length, 2);
});

test("given いろいろな会 / when 会の一覧 / then 直近60日（UTC の日付で切る）のその老人会の会だけを新しい順で返す", async () => {
  const { store, kiosk } = setup({ now: new Date("2026-12-13T00:00:00Z") });
  const old = await addEvent(store, { date: "2026-10-13", host: "みゆき会" });
  const edge = await addEvent(store, { date: "2026-10-14", host: "みゆき会" });
  const recent = await addEvent(store, { date: "2026-12-06", host: "みゆき会" });
  const sameDay = await addEvent(store, { date: "2026-12-06", host: "みゆき会", kind: "映画会" });
  await addEvent(store, { date: "2026-12-06", host: "さくら会" });
  const rows = await kiosk.recentEvents("みゆき会");
  assert.deepEqual(rows.map((r) => r.id), [sameDay.id, recent.id, edge.id]);
  assert.ok(!rows.some((r) => r.id === old.id));
  assert.deepEqual(Object.keys(rows[0]).sort(), ["date", "host", "id", "kind", "place"]);
});

test("given 試用モード / when 会を始める / then 東京の今日の日付で作り、老人会を一覧に足す", async () => {
  const { store, kiosk } = setup({ kioskOpen: true });
  const r = await kiosk.startEvent({ club: "ひまわり会", kind: "朝ご飯会", nextDate: "2026-12-20" });
  assert.equal(r.created, true);
  assert.equal(r.event.date, "2026-12-13");
  assert.equal(r.event.host, "ひまわり会");
  assert.equal(r.event.nextDate, "2026-12-20");
  assert.equal(r.event.kioskToken, "token-1");
  assert.deepEqual(await kiosk.clubs(), ["ひまわり会"]);
  assert.equal(store.data.options.filter((o) => o.label === "ひまわり会").length, 1);
});

test("given 同じ日・老人会・種類の会がある / when 会を始める / then 既存の会を返し、次回の日付が送られたら更新する", async () => {
  const { store, kiosk } = setup({ kioskOpen: true });
  const a = await kiosk.startEvent({ club: "ひまわり会", kind: "朝ご飯会", nextDate: "2026-12-20" });
  const b = await kiosk.startEvent({ club: "ひまわり会", kind: "朝ご飯会" });
  assert.equal(b.created, false);
  assert.equal(b.event.id, a.event.id);
  assert.equal(store.data.events[0].nextDate, "2026-12-20");
  await kiosk.startEvent({ club: "ひまわり会", kind: "朝ご飯会", nextDate: "2026-12-27" });
  assert.equal(store.data.events[0].nextDate, "2026-12-27");
  const c = await kiosk.startEvent({ club: "ひまわり会", kind: "映画会" });
  assert.equal(c.created, true);
  assert.notEqual(c.event.id, a.event.id);
  assert.equal(store.data.options.filter((o) => o.label === "ひまわり会").length, 1);
});

test("given 出さない質問がある / when セッション / then 選択肢リストと、出す質問だけを返す", async () => {
  const { store, kiosk } = setup();
  store.data.options.push({ id: 900, kind: "town", label: "A町", sort: 0 });
  const first = await kiosk.session();
  store.data.questions.find((q) => q.key === "mobility")!.enabled = false;
  const s = await kiosk.session();
  assert.deepEqual(s.options, { town: ["A町"], club: [] });
  assert.equal(s.questions.length, first.questions.length - 1);
  assert.ok(!s.questions.some((q) => q.key === "mobility"));
});
