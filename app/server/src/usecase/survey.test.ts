// survey usecase（選択肢リスト・最初からある質問の初期投入・質問の一覧）の単体テスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILTIN_QUESTIONS, OTHER_CLUBS, OTHER_TOWN } from "../domain/questions.js";
import { createMemoryStore } from "./memory.fake.js";
import { createSurveyUsecases } from "./survey.js";

function setup() {
  const store = createMemoryStore();
  store.data.options.push({ id: 900, kind: "club", label: "さくら会", sort: 1 }, { id: 901, kind: "club", label: "みゆき会", sort: 0 }, { id: 902, kind: "town", label: "A町", sort: 0 });
  return { store, survey: createSurveyUsecases(store.repos) };
}

test("given 設定の一覧 / when 選択肢リスト / then 並び順どおりに市町村と老人会を返す", async () => {
  const { survey } = setup();
  assert.deepEqual(await survey.optionLists(), { town: ["A町"], club: ["みゆき会", "さくら会"] });
});

test("given 初期状態 / when 質問一覧 / then 最初からある質問が入り、老人会・市町村の選択肢は設定の一覧から作られる", async () => {
  const { survey } = setup();
  const qs = await survey.listQuestions(false);
  assert.deepEqual(qs.map((q) => q.key), BUILTIN_QUESTIONS.map((b) => b.key));
  assert.ok(qs.every((q) => q.builtin && q.enabled));
  assert.deepEqual(qs.find((q) => q.key === "club")!.options, ["みゆき会", "さくら会", ...OTHER_CLUBS]);
  assert.deepEqual(qs.find((q) => q.key === "town")!.options, ["A町", OTHER_TOWN]);
  assert.deepEqual(qs.find((q) => q.key === "gender")!.options, BUILTIN_QUESTIONS.find((b) => b.key === "gender")!.options);
});

test("given 何度呼んでも / when 初期投入 / then 重複せず、編集済みの内容を上書きしない", async () => {
  const { store, survey } = setup();
  await survey.ensureBuiltinQuestions();
  store.data.questions.find((q) => q.key === "name")!.title = "編集したタイトル";
  await survey.ensureBuiltinQuestions();
  // 別の組み立て（サーバーの再起動に当たる）でも上書きしない
  await createSurveyUsecases(store.repos).ensureBuiltinQuestions();
  assert.equal(store.data.questions.length, BUILTIN_QUESTIONS.length);
  assert.equal(store.data.questions.find((q) => q.key === "name")!.title, "編集したタイトル");
});

test("given 出さない質問と追加した質問 / when 受付向けの一覧 / then 出さない質問は含めず、追加した質問の選択肢はそのまま", async () => {
  const { store, survey } = setup();
  await survey.ensureBuiltinQuestions();
  store.data.questions.find((q) => q.key === "mobility")!.enabled = false;
  store.data.questions.push({ id: 500, key: "q_x", title: "朝ご飯は食べる？", hint: "", type: "single", options: ["毎日", "ときどき"], optional: false, enabled: true, builtin: false, sort: 999, createdAt: new Date() });
  const enabled = await survey.listQuestions(true);
  assert.ok(!enabled.some((q) => q.key === "mobility"));
  assert.deepEqual(enabled.at(-1)!.options, ["毎日", "ときどき"]);
  assert.ok((await survey.listQuestions(false)).some((q) => q.key === "mobility"));
});
