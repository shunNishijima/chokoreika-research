// アンケートの選択肢と質問（受付と管理で共有）。
import { BUILTIN_QUESTIONS, resolveOptions } from "../domain/questions.js";
import type { OptionRepository, QuestionRepository } from "./ports.js";

export type SurveyDeps = { options: OptionRepository; questions: QuestionRepository };
export type SurveyUsecases = ReturnType<typeof createSurveyUsecases>;

export function createSurveyUsecases({ options, questions }: SurveyDeps) {
  // 最初からある質問を（なければ）入れる。編集済みの内容は上書きしない。組み立て1回につき1度だけ行う
  let seeded: Promise<void> | null = null;
  function ensureBuiltinQuestions() {
    seeded ??= questions.insertIfMissing(
      BUILTIN_QUESTIONS.map((b, i) => ({ key: b.key, title: b.title, hint: b.hint, type: b.type, optional: b.optional, builtin: true, sort: i * 10, options: [] })),
    );
    return seeded;
  }

  // 最初からある質問の選択肢は、設定の一覧（市町村・老人会）と合わせて作る
  async function listQuestions(onlyEnabled: boolean) {
    await ensureBuiltinQuestions();
    const lists = await options.lists();
    const rows = await questions.list();
    return rows.filter((q) => !onlyEnabled || q.enabled).map((q) => ({ ...q, options: q.builtin ? resolveOptions(q.key, q.options, lists) : q.options }));
  }

  return { optionLists: () => options.lists(), ensureBuiltinQuestions, listQuestions };
}
