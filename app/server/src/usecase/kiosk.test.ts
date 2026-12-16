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
  assert.ok(r.ok);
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
  assert.ok(a.ok && b.ok);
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

test("given 日付を指定 / when 会を始める / then その日付の会を作り、同じ老人会・活動・日付なら同じ会を開く", async () => {
  const { store, kiosk } = setup({ kioskOpen: true });
  const past = await kiosk.startEvent({ club: "ひまわり会", kind: "朝ご飯会", date: "2026-12-06" });
  assert.ok(past.ok);
  assert.equal(past.created, true);
  assert.equal(past.event.date, "2026-12-06");
  const again = await kiosk.startEvent({ club: "ひまわり会", kind: "朝ご飯会", date: "2026-12-06" });
  assert.ok(again.ok);
  assert.equal(again.created, false);
  assert.equal(again.event.id, past.event.id);
  // 同じ老人会・活動でも、日付が違えば別の会（日付なしは東京の今日 2026-12-13）
  const today = await kiosk.startEvent({ club: "ひまわり会", kind: "朝ご飯会" });
  assert.ok(today.ok);
  assert.equal(today.created, true);
  assert.equal(today.event.date, "2026-12-13");
  const future = await kiosk.startEvent({ club: "ひまわり会", kind: "朝ご飯会", date: "2027-12-13" });
  assert.ok(future.ok);
  assert.equal(future.event.date, "2027-12-13");
  assert.equal(store.data.events.length, 3);
});

test("given 使えない日付 / when 会を始める / then 作らずに invalid-date を返す", async () => {
  const { store, kiosk } = setup({ kioskOpen: true });
  for (const date of ["2025-02-30", "1999-12-31", "2027-12-14", "2026/12/13"]) {
    assert.deepEqual(await kiosk.startEvent({ club: "ひまわり会", kind: "朝ご飯会", date }), { ok: false, error: "invalid-date" }, date);
  }
  assert.equal(store.data.events.length, 0);
  assert.equal(store.data.options.filter((o) => o.label === "ひまわり会").length, 0);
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

// ---------- 登録・受付・退出 ----------

async function withEvent(opts: Parameters<typeof setup>[0] = {}) {
  const ctx = setup(opts);
  const ev = await addEvent(ctx.store, { date: "2026-12-13", host: "みゆき会", nextDate: "2026-12-20" });
  // 追加した質問（選択式と文字）
  ctx.store.data.questions.push(
    { id: 501, key: "q_a", title: "朝ご飯は食べる？", hint: "", type: "single", options: ["毎日", "ときどき"], optional: false, enabled: true, builtin: false, sort: 900, createdAt: new Date() },
    { id: 502, key: "q_b", title: "ひとこと", hint: "", type: "text", options: [], optional: true, enabled: true, builtin: false, sort: 910, createdAt: new Date() },
    { id: 503, key: "name", title: "お名前", hint: "", type: "text", options: [], optional: false, enabled: true, builtin: true, sort: 0, createdAt: new Date() },
  );
  return { ...ctx, ev };
}

test("given 同意あり / when 登録 / then 4桁の ID が振られ、属性・来たときの気持ち・追加質問の回答を保存する", async () => {
  const { store, kiosk, ev } = await withEvent();
  const r = await kiosk.register(ev, { consent: true, name: "山田 花子", town: "A町", gender: "女性", birthYear: 1945, mood: 4, extra: { "501": "毎日", "502": "よろしく" } });
  assert.ok(r.ok);
  assert.equal(r.participant.code, "0001");
  assert.equal(r.participant.name, "山田 花子");
  const p = store.data.participants[0];
  assert.equal(p.consent, true);
  assert.equal(p.town, "A町");
  assert.equal(p.gender, "女性");
  assert.equal(p.birthYear, 1945);
  assert.equal(p.ageGroup, null);
  // fake の出席には管理用の id・役割・受付時刻もあるので、受付で保存する項目だけを比べる
  assert.deepEqual(store.data.attendances.map(({ eventId, participantId, moodBefore, moodAfter, checkedOutAt }) => ({ eventId, participantId, moodBefore, moodAfter, checkedOutAt })), [{ eventId: ev.id, participantId: p.id, moodBefore: 4, moodAfter: null, checkedOutAt: null }]);
  assert.equal(store.data.attendances[0].role, "参加");
  assert.deepEqual(store.data.answers.map((a) => [a.questionId, a.value]), [[501, "毎日"], [502, "よろしく"]]);
  const second = await kiosk.register(ev, { consent: true });
  assert.ok(second.ok);
  assert.equal(second.participant.code, "0002");
});

test("given 同意なし / when 名前・属性・回答付きで登録 / then 名前も属性も回答も保存しない", async () => {
  const { store, kiosk, ev } = await withEvent();
  const r = await kiosk.register(ev, { consent: false, name: "高橋", gender: "女性", extra: { "501": "毎日" } });
  assert.ok(r.ok);
  assert.equal(r.participant.name, null);
  const p = store.data.participants[0];
  assert.equal(p.consent, false);
  assert.equal(p.gender, undefined);
  assert.equal(store.data.answers.length, 0);
  assert.equal(store.data.attendances.length, 1);
});

test("given 追加質問の回答が不正 / when 登録 / then invalid で何も保存しない", async () => {
  const { store, kiosk, ev } = await withEvent();
  // 選択肢にない値、ない質問、数でないキー、最初からある質問
  for (const extra of [{ "501": "たまに" }, { "999": "x" }, { abc: "x" }, { "503": "x" }]) {
    assert.deepEqual(await kiosk.register(ev, { consent: true, extra }), { ok: false });
  }
  assert.equal(store.data.participants.length, 0);
});

test("given ID が衝突 / when 登録 / then 取り直し、5回続けて失敗したら投げる", async () => {
  let fails = 2;
  const base = setup().store.repos.participants;
  const flaky = { ...base, register: async (...args: Parameters<typeof base.register>) => { if (fails-- > 0) throw new Error("duplicate"); return base.register(...args); } };
  const { kiosk, ev } = await withEvent({ override: { participants: flaky } });
  const r = await kiosk.register(ev, { consent: true });
  assert.ok(r.ok);
  fails = 5;
  await assert.rejects(kiosk.register(ev, { consent: true }), /duplicate/);
  fails = 4;
  assert.ok((await kiosk.register(ev, { consent: true })).ok);
});

test("given 登録済みの人 / when 受付 / then 4桁に揃えた ID で探し、初回は ok、同じ会にもう一度は already、いない ID は unknown", async () => {
  const { store, kiosk, ev } = await withEvent();
  const reg = await kiosk.register(ev, { consent: true, name: "佐藤" });
  assert.ok(reg.ok);
  const ev2 = await addEvent(store, { date: "2026-12-20", host: "みゆき会" });
  const r = await kiosk.checkIn(ev2, "1", 3);
  assert.equal(r.status, "ok");
  assert.equal(r.status === "ok" && r.participant.name, "佐藤");
  assert.equal(store.data.attendances.at(-1)!.moodBefore, 3);
  assert.equal((await kiosk.checkIn(ev2, "0001", null)).status, "already");
  assert.deepEqual(await kiosk.checkIn(ev2, "99", null), { status: "unknown", code: "0099" });
});

test("given 受付済みの人 / when 退出 / then 退出時刻と帰るときの気持ちを記録する。受付していなければ not-checked-in、いない ID は unknown", async () => {
  const { store, kiosk, ev } = await withEvent();
  const reg = await kiosk.register(ev, { consent: true, name: "鈴木", mood: 2 });
  assert.ok(reg.ok);
  const out = await kiosk.checkOut(ev, reg.participant.code, 5);
  assert.equal(out.status, "ok");
  assert.equal(store.data.attendances[0].moodAfter, 5);
  assert.deepEqual(store.data.attendances[0].checkedOutAt, NOW);
  const ev2 = await addEvent(store, { date: "2026-12-20", host: "みゆき会" });
  const not = await kiosk.checkOut(ev2, reg.participant.code, null);
  assert.equal(not.status, "not-checked-in");
  assert.deepEqual(await kiosk.checkOut(ev2, "1234", null), { status: "unknown", code: "1234" });
});
