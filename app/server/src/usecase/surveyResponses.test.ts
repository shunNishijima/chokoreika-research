// surveyResponses usecase（紙アンケートの回答の取り込み・一覧・分析・取り消し）の単体テスト。repository はメモリ上の fake を使う。名前は架空のもの
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMemoryStore } from "./memory.fake.js";
import { createSurveyResponsesUsecases } from "./surveyResponses.js";
import { createAdminImportUsecases } from "./adminImport.js";
import { SURVEY_HEADERS } from "../domain/surveyImport.js";

const NOW = new Date("2026-12-22T03:00:00Z");

function setup() {
  const store = createMemoryStore();
  let n = 0;
  const deps = { ...store.repos, newToken: () => `token-${++n}`, now: () => NOW };
  return { store, sr: createSurveyResponsesUsecases(deps), imp: createAdminImportUsecases(deps) };
}
type Store = ReturnType<typeof createMemoryStore>;

let pid = 100000;
function addPerson(store: Store, p: Record<string, unknown> & { code: string }) {
  const row = { id: ++pid, consent: true, name: null, externalId: null, isTest: false, createdAt: new Date("2026-12-01T00:00:00Z"), ...p };
  store.data.participants.push(row as never);
  return row as typeof row & { id: number };
}

const row = (v: Record<string, string>) => SURVEY_HEADERS.map((h) => v[h] ?? "");
const S = { "実施日": "2026-12-16", "参加先SC": "しまだ", "活動名": "映画会" };
const M = { "実施日": "2026-12-19", "参加先SC": "みゆき", "活動名": "映画会" };
const TABLE = [
  [...SURVEY_HEADERS],
  row({ ...S, "氏名（問1）": "架空 一子", "原票参照": "しまだ 01", "性別（問8）": "女性", "年齢（歳・問7）": "76", "暮らしの様子（問10）": "ひとり暮らし", "移動手段・当日（問6）": "徒歩", "参加回数（問2）": "4回目以上" }),
  row({ ...S, "氏名（問1）": "", "原票参照": "しまだ 02", "確認事項": "無記名。", "暮らしの様子（問10）": "ひとり暮らし" }),
  row({ ...M, "氏名（問1）": "架空 二子", "原票参照": "みゆき 01", "性別（問8）": "女性", "所属老人会（問11）": "みゆき", "暮らしの様子（問10）": "家族などと一緒に暮らしている" }),
  row({ ...M, "氏名（問1）": "架空 三子", "原票参照": "みゆき 02", "確認事項": "氏名の漢字は要確認。" }),
  row({ ...M, "氏名（問1）": "架空 四子", "原票参照": "みゆき 03", "確認事項": "名前は名簿表記に統一。", "年齢（歳・問7）": "88", "所属老人会（問11）": "みゆきクラブ" }),
];
const input = (dryRun: boolean, table = TABLE) => ({ fileName: "映画会アンケート.xlsx", table, dryRun, admin: "admin@example.com" });

// 登録済み: 一子（空欄あり・性別は男性で登録）、二子（老人会は空欄）。12/19 のみゆき会の映画会はもうある（二子は出席済み）
async function seed(store: Store) {
  const ev = await store.repos.events.create({ date: "2026-12-19", kind: "映画会", host: "みゆき会", nextDate: null, kioskToken: "t-1219" });
  const old = await store.repos.events.create({ date: "2026-06-01", kind: "麻雀", host: "ほうなん", nextDate: null, kioskToken: "t-old" });
  const ichi = addPerson(store, { code: "0001", name: "架空一子", gender: "男性", ageGroup: null, livingAlone: null, mobility: "歩いて", club: "しまだグループ" });
  const ni = addPerson(store, { code: "0002", name: "架空 二子", gender: null, club: null });
  await store.repos.attendances.checkIn(ev.id, ni.id, null);
  await store.repos.attendances.checkIn(old.id, ichi.id, null);
  return { ev, ichi, ni };
}

test("given 実施日の列がない表・回答の行がない表 / when 確かめる / then missing-date・no-rows", async () => {
  const { sr } = setup();
  assert.deepEqual(await sr.importSurvey(input(true, [["氏名（問1）", "メモ"], ["a", "b"]])), { status: "missing-date", unknownColumns: ["メモ"] });
  assert.deepEqual(await sr.importSurvey(input(true, [["実施日"], [""]])), { status: "no-rows" });
});

test("given アンケートの表 / when 確かめる / then 数と行ごとの結果（名前なし）を返し、何も保存しない", async () => {
  const { store, sr } = setup();
  await seed(store);
  const before = JSON.stringify(store.data.participants);
  const r = await sr.importSurvey(input(true));
  assert.equal(r.status, "checked");
  if (r.status !== "checked") return;
  const s = r.summary;
  assert.deepEqual(
    [s.rows, s.responses, s.linkedExisting, s.newPeople, s.anonymous, s.unlinked, s.attendances, s.alreadyThere, s.filled, s.filledPeople, s.conflicts, s.needsReview, s.sameAsBefore, s.errorCount],
    [5, 5, 2, 1, 1, 1, 2, 1, 5, 2, 1, 3, 0, 0],
  );
  assert.deepEqual(s.events, [
    { date: "2026-12-16", kind: "映画会", host: "しまだグループ", existing: false, responses: 2 },
    { date: "2026-12-19", kind: "映画会", host: "みゆき会", existing: true, responses: 3 },
  ]);
  assert.deepEqual(s.rowsDetail.map((d) => [d.line, d.link, d.code, d.attendance, d.filled]), [
    [2, "existing", "0001", "add", ["年代", "一人暮らし"]],
    [3, "anonymous", null, "none", []],
    [4, "existing", "0002", "already", ["性別", "一人暮らし", "老人会"]],
    [5, "unlinked", null, "none", []],
    [6, "new", null, "add", []],
  ]);
  assert.deepEqual(s.rowsDetail[0].issues, ["登録と違う: 性別 登録=男性 回答=女性"]);
  assert.ok(!JSON.stringify(r).includes("架空"), "確認の結果に名前が含まれる");
  assert.equal(JSON.stringify(store.data.participants), before);
  assert.equal(store.data.surveyResponses.length, 0);
  assert.equal(store.data.imports.length, 0);
});

test("given 実施日が読めない行 / when 取り込む / then 何も入れず、直すところを返す", async () => {
  const { store, sr } = setup();
  const r = await sr.importSurvey(input(false, [...TABLE, row({ ...S, "実施日": "きのう" })]));
  assert.equal(r.status, "has-errors");
  if (r.status !== "has-errors") return;
  assert.deepEqual(r.summary.errors, [{ line: 7, message: "実施日「きのう」が読めません（2026/12/16 のように書いてください）" }]);
  assert.equal(store.data.surveyResponses.length, 0);
  assert.equal(store.data.events.length, 0);
});

test("given アンケートの表 / when 取り込む / then 回答・会・新しい人・出席を保存し、空欄だけを埋め、登録済みの値は変えない", async () => {
  const { store, sr, imp } = setup();
  const { ichi, ni, ev } = await seed(store);
  const r = await sr.importSurvey(input(false));
  assert.equal(r.status, "imported");
  if (r.status !== "imported") return;
  assert.deepEqual({ ...r.imported, id: 0 }, { id: 0, events: 1, participants: 1, attendances: 2, alreadyThere: 1, responses: 5, filled: 5 });

  const p1 = store.data.participants.find((p) => p.id === ichi.id)!;
  assert.deepEqual([p1.gender, p1.ageGroup, p1.livingAlone, p1.mobility, p1.club], ["男性", "75〜84歳", "はい", "歩いて", "しまだグループ"]);
  const p2 = store.data.participants.find((p) => p.id === ni.id)!;
  assert.deepEqual([p2.gender, p2.livingAlone, p2.club], ["女性", "いいえ", "みゆき会"]);
  const p4 = store.data.participants.find((p) => p.name === "架空 四子")!;
  assert.deepEqual([p4.code, p4.consent, p4.ageGroup, p4.club ?? null, p4.createdAt.toISOString()], ["0003", true, "85歳以上", null, "2026-12-19T01:00:00.000Z"]);

  const shimada = store.data.events.find((e) => e.host === "しまだグループ")!;
  assert.deepEqual([shimada.date, shimada.kind, shimada.kioskToken], ["2026-12-16", "映画会", "token-1"]);
  const added = store.data.attendances.filter((a) => a.checkedInAt.toISOString().endsWith("T01:00:00.000Z"));
  assert.deepEqual(added.map((a) => [a.eventId, a.participantId, a.role]).sort(), [[shimada.id, ichi.id, "参加"], [ev.id, p4.id, "参加"]].sort());

  const saved = store.data.surveyResponses;
  assert.equal(saved.length, 5);
  assert.deepEqual(saved.map((x) => [x.link, x.surveyedOn, x.name]), [
    ["existing", "2026-12-16", "架空 一子"], ["anonymous", "2026-12-16", null], ["existing", "2026-12-19", "架空 二子"], ["unlinked", "2026-12-19", "架空 三子"], ["new", "2026-12-19", "架空 四子"],
  ]);
  assert.deepEqual(saved[0].filled, { ageGroup: "75〜84歳", livingAlone: "はい" });
  assert.deepEqual(saved[4].issues, ["所属老人会の表記が未確認: みゆきクラブ"]);
  assert.equal(saved[4].clubRaw, "みゆきクラブ");

  const hist = await imp.listImports();
  assert.deepEqual({ ...hist[0], id: 0, createdAt: null }, { id: 0, fileName: "映画会アンケート.xlsx", admin: "admin@example.com", kind: "survey", events: 1, participants: 1, attendances: 2, responses: 5, createdAt: null });
});

test("given 取り込んだアンケート / when 一覧・分析 / then 名前なしで参加者ID・記録上の参加回数・区分ごとの数を返す", async () => {
  const { store, sr } = setup();
  await seed(store);
  await sr.importSurvey(input(false));
  const list = await sr.listResponses({ excludeDemo: false });
  assert.equal(list.length, 5);
  assert.ok(!JSON.stringify(list).includes("架空"), "一覧に名前が含まれる");
  assert.ok(list.every((x) => !("name" in x)));
  const first = list.find((x) => x.sourceRef === "しまだ 01")!;
  assert.equal(first.code, "0001");
  assert.deepEqual(first.attendance, { total: 2, last365: 2, first: "2026-06-01" });
  assert.equal(first.needsReview, true);
  const a = await sr.analyzeResponses({ excludeDemo: false });
  assert.deepEqual(a.summary, { responses: 5, named: 4, anonymous: 1, linked: 3, people: 3, needsReview: 3 });
  const living = a.dimensions.find((d) => d.key === "living")!;
  assert.deepEqual(living.rows.map((r) => [r.label, r.responses, r.linked]), [["ひとり暮らし", 2, 1], ["家族などと一緒に暮らしている", 1, 1], ["未回答", 2, 1]]);
});

test("given 取り込んだアンケート / when 取り消す / then 埋めた項目が空欄に戻り、回答・足した出席・作った会と人が消え、もとの会と出席は残る", async () => {
  const { store, sr, imp } = setup();
  const { ichi, ni, ev } = await seed(store);
  const before = JSON.parse(JSON.stringify({ events: store.data.events, participants: store.data.participants, attendances: store.data.attendances }));
  const r = await sr.importSurvey(input(false));
  assert.ok(r.status === "imported");
  // 取り込んだあとに運営が二子さんの老人会を直した → 取り消しでも戻さない
  store.data.participants.find((p) => p.id === ni.id)!.club = "ほうなん";
  assert.equal(await imp.undoImport(r.imported.id), true);
  assert.equal(store.data.surveyResponses.length, 0);
  const p1 = store.data.participants.find((p) => p.id === ichi.id)!;
  assert.deepEqual([p1.gender, p1.ageGroup ?? null, p1.livingAlone ?? null], ["男性", null, null]);
  const p2 = store.data.participants.find((p) => p.id === ni.id)!;
  assert.deepEqual([p2.gender ?? null, p2.livingAlone ?? null, p2.club], [null, null, "ほうなん"]);
  assert.deepEqual(store.data.events.map((e) => e.id), before.events.map((e: { id: number }) => e.id));
  assert.ok(store.data.events.some((e) => e.id === ev.id));
  assert.deepEqual(store.data.participants.map((p) => p.id), before.participants.map((p: { id: number }) => p.id));
  assert.deepEqual(store.data.attendances.map((a) => a.id), before.attendances.map((a: { id: number }) => a.id));
});

test("given 取り込んだアンケート / when 同じ表をもう一度確かめて取り込む / then 止めずに、同じ回答日・原票参照の回答の数を出し、新しい人は作らない", async () => {
  const { store, sr } = setup();
  await seed(store);
  await sr.importSurvey(input(false));
  const dry = await sr.importSurvey(input(true));
  assert.equal(dry.status, "checked");
  if (dry.status !== "checked") return;
  assert.equal(dry.summary.sameAsBefore, 5);
  assert.equal(dry.summary.newPeople, 0); // 1回目で登録した四子さんに名前でつながる
  assert.equal(dry.summary.filled, 0);
  const again = await sr.importSurvey(input(false));
  assert.equal(again.status, "imported");
  if (again.status !== "imported") return;
  assert.deepEqual([again.imported.responses, again.imported.attendances, again.imported.participants], [5, 0, 0]);
  assert.equal(store.data.surveyResponses.length, 10);
});
