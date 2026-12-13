// adminSurvey usecase（管理の選択肢・質問）の単体テスト。repository はメモリ上の fake を使う
import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILTIN_QUESTIONS, OTHER_CLUBS } from "../domain/questions.js";
import { createMemoryStore } from "./memory.fake.js";
import { createSurveyUsecases } from "./survey.js";
import { createAdminSurveyUsecases } from "./adminSurvey.js";

function setup() {
  const store = createMemoryStore();
  const survey = createSurveyUsecases(store.repos);
  let n = 0;
  const admin = createAdminSurveyUsecases({ ...store.repos, survey, newQuestionKey: () => `q_key${++n}` });
  return { store, survey, admin };
}

const singleQ = { title: "朝ご飯は食べる？", hint: "", type: "single" as const, options: ["毎日", "ときどき"], optional: false, enabled: true };

// ---------- 選択肢 ----------

test("given 重複を含む一覧 / when 選択肢を置き換える / then 重複を除き、渡した順で丸ごと置き換えた一覧を返す", async () => {
  const { store, admin } = setup();
  store.data.options.push({ id: 900, kind: "club", label: "古い会", sort: 0 });
  const lists = await admin.replaceOptions({ town: ["B町", "A町", "B町"], club: ["みゆき会", "さくら会", "みゆき会"] });
  assert.deepEqual(lists, { town: ["B町", "A町"], club: ["みゆき会", "さくら会"] });
  assert.equal(store.data.options.length, 4);
  assert.deepEqual(await admin.replaceOptions({ town: [], club: [] }), { town: [], club: [] });
});

// ---------- 質問の追加・並べ替え ----------

test("given 初期状態 / when 質問を追加 / then 最初からある質問を入れたうえで key を振り、並び順を最大 + 10 にする", async () => {
  const { store, admin } = setup();
  const q = await admin.addQuestion(singleQ);
  assert.equal(q.key, "q_key1");
  assert.equal(q.builtin, false);
  assert.deepEqual(q.options, ["毎日", "ときどき"]);
  const maxBuiltin = Math.max(...store.data.questions.filter((x) => x.builtin).map((x) => x.sort));
  assert.equal(store.data.questions.filter((x) => x.builtin).length, BUILTIN_QUESTIONS.length);
  assert.equal(q.sort, maxBuiltin + 10);
  const q2 = await admin.addQuestion({ ...singleQ, title: "ひとこと", type: "text", options: ["使わない"], optional: true, enabled: false });
  assert.equal(q2.key, "q_key2");
  assert.equal(q2.sort, q.sort + 10);
  assert.deepEqual(q2.options, []);
  assert.deepEqual([q2.type, q2.optional, q2.enabled], ["text", true, false]);
});

test("given 質問 / when 並べ替え / then 渡した順に 0, 10, 20 ... を振る", async () => {
  const { store, admin } = setup();
  const a = await admin.addQuestion(singleQ);
  const b = await admin.addQuestion({ ...singleQ, title: "二つ目" });
  await admin.reorderQuestions([b.id, a.id]);
  assert.equal(store.data.questions.find((x) => x.id === b.id)!.sort, 0);
  assert.equal(store.data.questions.find((x) => x.id === a.id)!.sort, 10);
});

// ---------- 質問の更新・削除 ----------

test("given ない質問 / when 更新・削除 / then not-found", async () => {
  const { admin } = setup();
  assert.equal(await admin.findQuestion(999), null);
  assert.deepEqual(await admin.updateQuestion(999, { title: "x" }), { ok: false, error: "not-found" });
  assert.deepEqual(await admin.deleteQuestion(999), { ok: false, error: "not-found" });
});

test("given 追加した質問 / when 項目を更新 / then 渡した項目を変え、選択肢と種類も変えられる。文字にすると選択肢を空にする", async () => {
  const { admin } = setup();
  const q = await admin.addQuestion(singleQ);
  assert.equal((await admin.findQuestion(q.id))?.title, singleQ.title);
  const r = await admin.updateQuestion(q.id, { title: "朝ご飯は？", options: ["はい", "いいえ"] });
  assert.ok(r.ok);
  assert.deepEqual([r.question.title, r.question.type, r.question.options], ["朝ご飯は？", "single", ["はい", "いいえ"]]);
  const t = await admin.updateQuestion(q.id, { type: "text" });
  assert.ok(t.ok);
  assert.deepEqual([t.question.type, t.question.options], ["text", []]);
});

test("given 追加した選択式の質問 / when 選択肢を空・重複にする、または選択肢のない文字の質問を選択式にする / then invalid-options で変えない", async () => {
  const { store, admin } = setup();
  const q = await admin.addQuestion(singleQ);
  assert.deepEqual(await admin.updateQuestion(q.id, { options: [] }), { ok: false, error: "invalid-options" });
  assert.deepEqual(await admin.updateQuestion(q.id, { options: ["はい", "はい"] }), { ok: false, error: "invalid-options" });
  const t = await admin.addQuestion({ ...singleQ, type: "text", options: [] });
  assert.deepEqual(await admin.updateQuestion(t.id, { type: "single" }), { ok: false, error: "invalid-options" });
  assert.deepEqual(store.data.questions.find((x) => x.id === q.id)!.options, ["毎日", "ときどき"]);
});

test("given 最初からある質問 / when 種類・選択肢を変える / then builtin-locked。文言や出す・出さないは変えられ、選択肢は設定の一覧から作って返す", async () => {
  const { store, survey, admin } = setup();
  store.data.options.push({ id: 900, kind: "club", label: "みゆき会", sort: 0 });
  await survey.ensureBuiltinQuestions();
  const club = store.data.questions.find((x) => x.key === "club")!;
  assert.deepEqual(await admin.updateQuestion(club.id, { options: ["x"] }), { ok: false, error: "builtin-locked" });
  assert.deepEqual(await admin.updateQuestion(club.id, { type: "text" }), { ok: false, error: "builtin-locked" });
  const r = await admin.updateQuestion(club.id, { title: "老人会は？", enabled: false });
  assert.ok(r.ok);
  assert.deepEqual([r.question.title, r.question.enabled, r.question.type], ["老人会は？", false, "single"]);
  assert.deepEqual(r.question.options, ["みゆき会", ...OTHER_CLUBS]);
  assert.deepEqual(store.data.questions.find((x) => x.id === club.id)!.options, []);
});

test("given 質問 / when 削除 / then 追加した質問は消え、最初からある質問は builtin で消さない", async () => {
  const { store, survey, admin } = setup();
  await survey.ensureBuiltinQuestions();
  const q = await admin.addQuestion(singleQ);
  assert.deepEqual(await admin.deleteQuestion(q.id), { ok: true });
  assert.equal(store.data.questions.some((x) => x.id === q.id), false);
  const name = store.data.questions.find((x) => x.key === "name")!;
  assert.deepEqual(await admin.deleteQuestion(name.id), { ok: false, error: "builtin" });
  assert.ok(store.data.questions.some((x) => x.id === name.id));
});
