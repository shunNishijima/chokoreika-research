// adminImport usecase（過去の記録の取り込み: 確認・取り込み・履歴・取り消し）の単体テスト。repository はメモリ上の fake を使う
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMemoryStore } from "./memory.fake.js";
import { createAdminImportUsecases } from "./adminImport.js";

// 2026-12-12T20:00Z は Asia/Tokyo では 2026-12-13
const NOW = new Date("2026-12-12T20:00:00Z");

function setup() {
  const store = createMemoryStore();
  let n = 0;
  const imp = createAdminImportUsecases({ ...store.repos, newToken: () => `token-${++n}`, now: () => NOW });
  return { store, imp };
}
type Store = ReturnType<typeof createMemoryStore>;

let pid = 100000; // fake の採番（1から）と重ならないよう大きくする
function addPerson(store: Store, p: { code: string; name?: string | null; isTest?: boolean; externalId?: string | null }) {
  const row = { id: ++pid, consent: true, name: null, externalId: null, isTest: false, createdAt: new Date("2026-12-01T00:00:00Z"), ...p };
  store.data.participants.push(row);
  return row;
}

const HEAD = ["日付", "会の種類", "主催の老人会", "会場", "参加者ID", "名前", "記録への同意", "年代", "市町村", "役割", "来たときの気持ち", "帰るときの気持ち"];
const TABLE = [
  HEAD,
  ["2025/4/5", "", "みゆき会", "集会所", "", "山田 花子", "", "75〜84歳", "豊中市", "", "3", "4"],
  ["2025/4/5", "", "みゆき会", "", "", "佐藤 一郎", "いいえ", "65〜74歳", "吹田市", "担当", "", ""],
  ["2025/4/19", "", "みゆき会", "集会所", "", "山田　花子", "", "", "", "", "2", "4"],
  ["2025/5/3", "映画会", "", "", "", "", "", "", "", "", "", ""],
];
const input = (table: string[][], dryRun: boolean) => ({ fileName: "過去.xlsx", table, dryRun, admin: "admin@example.com" });

test("given 日付の列がない表・記録の行がない表 / when 確認する / then missing-date・no-rows", async () => {
  const { imp } = setup();
  assert.deepEqual(await imp.importTable(input([["名前", "メモ"], ["a", "b"]], true)), { status: "missing-date", unknownColumns: ["メモ"] });
  assert.deepEqual(await imp.importTable(input([["日付"], ["", ""]], true)), { status: "no-rows" });
});

test("given 正しい表 / when 確認する / then 会・人・出席の数を返し、何も保存しない", async () => {
  const { store, imp } = setup();
  const r = await imp.importTable(input([...TABLE, ["2025/4/5", "", "みゆき会", "", "", "山田 花子"], ["メモ"]], true));
  assert.equal(r.status, "has-errors"); // 最後の行は日付が読めない
  const ok = await imp.importTable(input([...TABLE, ["2025/4/5", "", "みゆき会", "", "", "山田 花子"]], true));
  assert.equal(ok.status, "checked");
  if (ok.status !== "checked") return;
  assert.deepEqual(ok.summary, {
    rows: 5, errorCount: 0, errors: [], unknownColumns: [],
    events: [
      { date: "2025-04-05", kind: "朝ご飯会", host: "みゆき会", place: "集会所", existing: false, attendances: 2 },
      { date: "2025-04-19", kind: "朝ご飯会", host: "みゆき会", place: "集会所", existing: false, attendances: 1 },
      { date: "2025-05-03", kind: "映画会", host: "", place: "", existing: false, attendances: 1 },
    ],
    newPeople: 3, linkedById: 0, linkedByExternalId: 0, linkedByName: 0, attendances: 4, duplicates: 1,
  });
  assert.equal(store.data.events.length, 0);
  assert.equal(store.data.participants.length, 0);
  assert.equal(store.data.attendances.length, 0);
  assert.deepEqual(await imp.listImports(), []);
});

test("given 直すところがある表 / when 取り込む / then 1件も入れず、直すところを行番号つきで返す", async () => {
  const { store, imp } = setup();
  const r = await imp.importTable(input([...TABLE, ["2025/13/1"], ["2099/1/1"]], false));
  assert.equal(r.status, "has-errors");
  if (r.status !== "has-errors") return;
  assert.equal(r.summary.errorCount, 2);
  assert.deepEqual(r.summary.errors.map((e) => e.line), [6, 7]);
  assert.equal(store.data.events.length, 0);
  assert.equal(store.data.participants.length, 0);
  assert.deepEqual(await imp.listImports(), []);
});

test("given 正しい表 / when 取り込む / then 会・人・出席をその日の 10:00（Asia/Tokyo）で作り、同意なしの人は属性を保存しない", async () => {
  const { store, imp } = setup();
  addPerson(store, { code: "0007" });
  const r = await imp.importTable(input(TABLE, false));
  assert.equal(r.status, "imported");
  if (r.status !== "imported") return;
  assert.deepEqual({ ...r.imported, id: 0 }, { id: 0, events: 3, participants: 3, attendances: 4, alreadyThere: 0 });

  const evs = [...store.data.events].sort((a, b) => a.date.localeCompare(b.date));
  assert.deepEqual(evs.map((e) => [e.date, e.kind, e.host, e.place, e.kioskToken]), [
    ["2025-04-05", "朝ご飯会", "みゆき会", "集会所", "token-1"],
    ["2025-04-19", "朝ご飯会", "みゆき会", "集会所", "token-2"],
    ["2025-05-03", "映画会", "", "", "token-3"],
  ]);
  assert.equal(evs[0].createdAt.toISOString(), "2025-04-05T01:00:00.000Z");

  const people = store.data.participants.filter((p) => p.code !== "0007");
  // ID は今の最大の続きから振る
  assert.deepEqual(people.map((p) => p.code), ["0008", "0009", "0010"]);
  const yamada = people.find((p) => p.name === "山田 花子")!;
  assert.equal(yamada.town, "豊中市");
  assert.equal(yamada.ageGroup, "75〜84歳");
  assert.equal(yamada.createdAt.toISOString(), "2025-04-05T01:00:00.000Z");
  const sato = people.find((p) => p.code === "0009")!;
  assert.equal(sato.consent, false);
  assert.equal(sato.name ?? null, null);
  assert.equal(sato.town ?? null, null);

  const as = store.data.attendances;
  assert.equal(as.length, 4);
  const satoA = as.find((a) => a.participantId === sato.id)!;
  assert.equal(satoA.role, "担当");
  assert.equal(satoA.checkedInAt.toISOString(), "2025-04-05T01:00:00.000Z");
  assert.equal(satoA.checkedOutAt, null);
  const yA = as.filter((a) => a.participantId === yamada.id).map((a) => [a.moodBefore, a.moodAfter]);
  assert.deepEqual(yA, [[3, 4], [2, 4]]);

  const list = await imp.listImports();
  assert.equal(list.length, 1);
  assert.deepEqual({ ...list[0], id: 0, createdAt: null }, { id: 0, fileName: "過去.xlsx", admin: "admin@example.com", kind: "records", events: 3, participants: 3, attendances: 4, responses: 0, createdAt: null });
});

test("given 既にある会・人（ID と名前）と、デモ・テストの会・人 / when 取り込む / then 本物の会・人にだけまとめる", async () => {
  const { store, imp } = setup();
  const real = await store.repos.events.create({ date: "2025-04-05", kind: "朝ご飯会", host: "みゆき会", nextDate: null, kioskToken: "t-real" });
  await store.repos.events.create({ date: "2025-04-19", kind: "朝ご飯会", host: "みゆき会", nextDate: null, kioskToken: "t-test", isTest: true });
  const byId = addPerson(store, { code: "0012" });
  const byName = addPerson(store, { code: "0013", name: "佐藤一郎" });
  addPerson(store, { code: "0014", name: "山田花子", isTest: true });
  const table = [["日付", "主催", "参加者ID", "名前"], ["2025/4/5", "みゆき会", "12", ""], ["2025/4/5", "みゆき会", "", "佐藤 一郎"], ["2025/4/19", "みゆき会", "", "山田 花子"]];
  const dry = await imp.importTable(input(table, true));
  assert.equal(dry.status, "checked");
  if (dry.status !== "checked") return;
  assert.deepEqual(dry.summary.events.map((e) => e.existing), [true, false]);
  assert.deepEqual([dry.summary.linkedById, dry.summary.linkedByName, dry.summary.newPeople], [1, 1, 1]);

  const r = await imp.importTable(input(table, false));
  assert.equal(r.status, "imported");
  if (r.status !== "imported") return;
  assert.deepEqual({ ...r.imported, id: 0 }, { id: 0, events: 1, participants: 1, attendances: 3, alreadyThere: 0 });
  const onReal = store.data.attendances.filter((a) => a.eventId === real.id).map((a) => a.participantId).sort();
  assert.deepEqual(onReal, [byId.id, byName.id].sort());
});

test("given 既にある出席 / when 同じ出席を取り込む / then 入れずに数を返す", async () => {
  const { store, imp } = setup();
  const ev = await store.repos.events.create({ date: "2025-04-05", kind: "朝ご飯会", host: "", nextDate: null, kioskToken: "t" });
  const p = addPerson(store, { code: "0001" });
  await store.repos.attendances.checkIn(ev.id, p.id, null);
  const r = await imp.importTable(input([["日付", "参加者ID"], ["2025/4/5", "1"]], false));
  assert.equal(r.status, "imported");
  if (r.status !== "imported") return;
  assert.deepEqual({ ...r.imported, id: 0 }, { id: 0, events: 0, participants: 0, attendances: 0, alreadyThere: 1 });
  assert.equal(store.data.attendances.length, 1);
});

test("given 取り込んだ人が後で受付に来た / when 取り込みを取り消す / then その取り込みの出席と、ほかに記録のない会・人が消え、受付の記録は残る", async () => {
  const { store, imp } = setup();
  const first = await imp.importTable(input(TABLE, false));
  const second = await imp.importTable(input([["日付", "名前"], ["2025/6/1", "木村 茂"]], false));
  assert.ok(first.status === "imported" && second.status === "imported");
  // 取り込みで作った「山田 花子」さん（0001）が、後で受付で会に来た
  const kiosk = await store.repos.events.create({ date: "2026-12-13", kind: "朝ご飯会", host: "みゆき会", nextDate: null, kioskToken: "t-kiosk" });
  const yamada = store.data.participants.find((p) => p.code === "0001")!;
  await store.repos.attendances.checkIn(kiosk.id, yamada.id, 3);

  assert.equal(await imp.undoImport(first.imported.id), true);
  assert.deepEqual(store.data.events.map((e) => e.date).sort(), ["2025-06-01", "2026-12-13"]);
  assert.deepEqual(store.data.participants.map((p) => p.code).sort(), ["0001", "0004"]);
  assert.deepEqual(store.data.attendances.map((a) => a.eventId).sort(), [kiosk.id, store.data.events.find((e) => e.date === "2025-06-01")!.id].sort());
  assert.deepEqual((await imp.listImports()).map((i) => i.id), [second.imported.id]);
  assert.equal(await imp.undoImport(first.imported.id), false);
});

test("given 取り込みが2回 / when 履歴 / then 新しい順", async () => {
  const { imp } = setup();
  const a = await imp.importTable(input([["日付"], ["2025/4/5"]], false));
  const b = await imp.importTable(input([["日付"], ["2025/4/6"]], false));
  assert.ok(a.status === "imported" && b.status === "imported");
  assert.deepEqual((await imp.listImports()).map((i) => i.id), [b.imported.id, a.imported.id]);
});

test("given 仮会員IDのある表 / when 取り込む → もう一度取り込む / then 仮会員IDを保存し（同意なしでも）、2回目は同じ人にまとまる", async () => {
  const { store, imp } = setup();
  const table = [
    ["日付", "仮会員ID", "名前", "記録への同意", "性別"],
    ["2025/4/5", "H001", "山田 花子", "", "女"],
    ["2025/4/19", "H001", "山田 はな子", "", ""], // 名前が違っても同じ人
    ["2025/4/5", "M012", "佐藤 一郎", "いいえ", "男"],
  ];
  const first = await imp.importTable(input(table, false));
  assert.equal(first.status, "imported");
  if (first.status !== "imported") return;
  assert.deepEqual({ ...first.imported, id: 0 }, { id: 0, events: 2, participants: 2, attendances: 3, alreadyThere: 0 });
  const ps = store.data.participants;
  assert.deepEqual(ps.map((p) => [p.externalId, p.name ?? null, p.gender ?? null, p.consent]), [["H001", "山田 花子", "女性", true], ["M012", null, null, false]]);
  // 一覧（管理の参加者タブ）にも仮会員IDが出る
  assert.deepEqual((await store.repos.participants.list({ excludeDemo: false })).map((p) => p.externalId), ["H001", "M012"]);

  const dry = await imp.importTable(input(table, true));
  assert.equal(dry.status, "checked");
  if (dry.status !== "checked") return;
  assert.deepEqual([dry.summary.newPeople, dry.summary.linkedByExternalId, dry.summary.linkedByName], [0, 2, 0]);
  const again = await imp.importTable(input(table, false));
  assert.ok(again.status === "imported");
  assert.deepEqual({ ...again.imported, id: 0 }, { id: 0, events: 0, participants: 0, attendances: 0, alreadyThere: 3 });
  assert.equal(store.data.participants.length, 2);
});

test("given テストの印の人が持つ仮会員ID / when 確認する / then 直すところになる", async () => {
  const { store, imp } = setup();
  addPerson(store, { code: "0001", externalId: "H001", isTest: true });
  const r = await imp.importTable(input([["日付", "仮会員ID"], ["2025/4/5", "H001"]], true));
  assert.equal(r.status, "has-errors");
});
