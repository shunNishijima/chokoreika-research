// 管理の選択肢（市町村・老人会）と質問（追加・編集・削除・並べ替え）。
// 失敗は判別できる union で返し、HTTP のステータスと文言への変換は http/adminRecords.ts で行う。
import { resolveOptions } from "../domain/questions.js";
import type { OptionLists, OptionRepository, QuestionPatch, QuestionRecord, QuestionRepository } from "./ports.js";
import type { SurveyUsecases } from "./survey.js";

export type AdminSurveyDeps = {
  options: OptionRepository;
  questions: QuestionRepository;
  survey: SurveyUsecases;
  // 追加した質問の key を作る（実装は infra/crypto.ts の randomQuestionKey）
  newQuestionKey: () => string;
};
export type AdminSurveyUsecases = ReturnType<typeof createAdminSurveyUsecases>;

export type NewQuestionInput = Pick<QuestionRecord, "title" | "hint" | "type" | "options" | "optional" | "enabled">;
export type UpdateQuestionResult =
  | { ok: true; question: QuestionRecord }
  | { ok: false; error: "not-found" | "builtin-locked" | "invalid-options" };
export type DeleteQuestionResult = { ok: true } | { ok: false; error: "not-found" | "builtin" };

// 選択式の質問は選択肢を1つ以上、重複なしで持つ
const validChoices = (opts: string[]) => opts.length >= 1 && new Set(opts).size === opts.length;

export function createAdminSurveyUsecases({ options, questions, survey, newQuestionKey }: AdminSurveyDeps) {
  // ---------- 選択肢 ----------
  async function replaceOptions(lists: OptionLists) {
    await options.replaceAll({ town: [...new Set(lists.town)], club: [...new Set(lists.club)] });
    return survey.optionLists();
  }

  // ---------- 質問 ----------
  async function addQuestion(q: NewQuestionInput) {
    await survey.ensureBuiltinQuestions();
    const m = await questions.maxSort();
    return questions.create({
      key: newQuestionKey(), title: q.title, hint: q.hint, type: q.type, options: q.type === "text" ? [] : q.options,
      optional: q.optional, enabled: q.enabled, builtin: false, sort: (m ?? 0) + 10,
    });
  }

  function reorderQuestions(ids: number[]) {
    return questions.reorder(ids);
  }

  function findQuestion(id: number) {
    return questions.findById(id);
  }

  async function updateQuestion(id: number, patch: QuestionPatch): Promise<UpdateQuestionResult> {
    const q = await questions.findById(id);
    if (!q) return { ok: false, error: "not-found" };
    // 最初からある質問は、選択肢と種類を変えられない（指標の計算に使うため）
    if (q.builtin && (patch.options !== undefined || patch.type !== undefined)) return { ok: false, error: "builtin-locked" };
    const type = patch.type ?? q.type;
    const opts = type === "text" ? [] : patch.options ?? q.options;
    if (!q.builtin && type === "single" && !validChoices(opts)) return { ok: false, error: "invalid-options" };
    const row = await questions.update(q.id, { ...patch, ...(q.builtin ? {} : { type, options: opts }) });
    const lists = await survey.optionLists();
    return { ok: true, question: { ...row, options: row.builtin ? resolveOptions(row.key, row.options, lists) : row.options } };
  }

  async function deleteQuestion(id: number): Promise<DeleteQuestionResult> {
    const q = await questions.findById(id);
    if (!q) return { ok: false, error: "not-found" };
    if (q.builtin) return { ok: false, error: "builtin" };
    await questions.delete(q.id);
    return { ok: true };
  }

  return {
    optionLists: () => survey.optionLists(),
    listQuestions: () => survey.listQuestions(false),
    replaceOptions,
    addQuestion,
    reorderQuestions,
    findQuestion,
    updateQuestion,
    deleteQuestion,
  };
}
