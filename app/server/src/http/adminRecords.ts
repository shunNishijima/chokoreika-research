// 管理 API の登録系（/api/admin の会・出席・参加者・選択肢・質問）。
// ここでは入力の検証・usecase の呼び出し・レスポンスの整形だけを行う。管理の認証は http/app.ts で、このルートより先に付ける。
import { Hono, type Context } from "hono";
import { z } from "zod";
import { CHOICES } from "../domain/choices.js";
import type { AdminEventsUsecases } from "../usecase/adminEvents.js";
import type { AdminSurveyUsecases } from "../usecase/adminSurvey.js";
import { dateString, demoFilter, opt } from "./validation.js";

export type AdminRecordsHttpDeps = { adminEvents: AdminEventsUsecases; adminSurvey: AdminSurveyUsecases };

const eventSchema = z.object({
  date: dateString,
  kind: opt(CHOICES.kind).transform((v) => v ?? "朝ご飯会"),
  place: z.string().max(80).default(""),
  host: z.string().max(40).default(""),
  nextDate: dateString.nullish(),
  isTest: z.boolean().optional(),
});

const optionList = z.array(z.string().trim().min(1).max(40)).max(20);
const newQuestion = z.object({
  title: z.string().trim().min(1).max(80),
  hint: z.string().trim().max(200).default(""),
  type: z.enum(["single", "text"]),
  options: optionList.default([]),
  optional: z.boolean().default(false),
  enabled: z.boolean().default(true),
}).refine((q) => q.type === "text" || (q.options.length >= 1 && new Set(q.options).size === q.options.length), { message: "選択肢を1つ以上（重複なし）" });
const editableQuestion = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  hint: z.string().trim().max(200).optional(),
  optional: z.boolean().optional(),
  enabled: z.boolean().optional(),
  type: z.enum(["single", "text"]).optional(),
  options: optionList.optional(),
}).strict();

const UPDATE_QUESTION_ERRORS = {
  "builtin-locked": "最初からある質問の選択肢は変更できません",
  "invalid-options": "選択肢を1つ以上（重複なし）",
} as const;

const readJson = (c: Context) => c.req.json().catch(() => null);
const idParam = (c: Context) => Number(c.req.param("id"));

export function adminRecordsRoutes({ adminEvents, adminSurvey }: AdminRecordsHttpDeps) {
  const r = new Hono();

  // ---------- 会 ----------
  r.get("/events", async (c) => c.json(await adminEvents.listEvents(demoFilter(c))));

  r.post("/events", async (c) => {
    const parsed = eventSchema.safeParse(await readJson(c));
    if (!parsed.success) return c.json({ error: "invalid" }, 400);
    return c.json(await adminEvents.createEvent({ ...parsed.data, nextDate: parsed.data.nextDate ?? null }), 201);
  });

  r.patch("/events/:id", async (c) => {
    const raw = await readJson(c);
    const parsed = eventSchema.partial().safeParse(raw);
    if (!parsed.success) return c.json({ error: "invalid" }, 400);
    // partial() でも default が埋まるため、送られてきた項目だけを更新する（ほかの欄を空にしない）
    const patch = Object.fromEntries(Object.entries(parsed.data).filter(([k]) => k in raw));
    if (Object.keys(patch).length === 0) return c.json({ error: "invalid" }, 400);
    const ev = await adminEvents.updateEvent(idParam(c), patch);
    return ev ? c.json(ev) : c.json({ error: "not found" }, 404);
  });

  r.get("/events/:id", async (c) => {
    const detail = await adminEvents.eventDetail(idParam(c));
    return detail ? c.json(detail) : c.json({ error: "not found" }, 404);
  });

  // ---------- 出席 ----------
  r.patch("/attendances/:id", async (c) => {
    const body = z.object({ role: z.enum(CHOICES.role as unknown as [string, ...string[]]) }).safeParse(await readJson(c));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    const row = await adminEvents.setAttendanceRole(idParam(c), body.data.role);
    return row ? c.json(row) : c.json({ error: "not found" }, 404);
  });

  r.delete("/attendances/:id", async (c) => {
    await adminEvents.deleteAttendance(idParam(c));
    return c.json({ ok: true });
  });

  // ---------- アンケートの質問（追加・編集・削除・並べ替え） ----------
  r.get("/questions", async (c) => c.json(await adminSurvey.listQuestions()));

  r.post("/questions", async (c) => {
    const body = newQuestion.safeParse(await readJson(c));
    if (!body.success) return c.json({ error: "invalid", issues: body.error.issues.map((i) => i.message) }, 400);
    return c.json(await adminSurvey.addQuestion(body.data), 201);
  });

  // 並べ替え（:id より先に定義する）
  r.put("/questions/order", async (c) => {
    const body = z.object({ ids: z.array(z.number().int()).max(200) }).safeParse(await readJson(c));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    await adminSurvey.reorderQuestions(body.data.ids);
    return c.json({ ok: true });
  });

  r.patch("/questions/:id", async (c) => {
    const id = idParam(c);
    const body = editableQuestion.safeParse(await readJson(c));
    // ない質問は、本文が不正でも 404 を返す
    if (!body.success) return (await adminSurvey.findQuestion(id)) ? c.json({ error: "invalid" }, 400) : c.json({ error: "not found" }, 404);
    const result = await adminSurvey.updateQuestion(id, body.data);
    if (result.ok) return c.json(result.question);
    if (result.error === "not-found") return c.json({ error: "not found" }, 404);
    return c.json({ error: UPDATE_QUESTION_ERRORS[result.error] }, 400);
  });

  r.delete("/questions/:id", async (c) => {
    const result = await adminSurvey.deleteQuestion(idParam(c));
    if (result.ok) return c.json({ ok: true });
    if (result.error === "not-found") return c.json({ error: "not found" }, 404);
    return c.json({ error: "最初からある質問は削除できません（出さない設定にできます）" }, 400);
  });

  // ---------- 参加者（名前は DB にあるが管理 API には出さない。出してよい項目は domain/adminView.ts で決める） ----------
  r.patch("/participants/:code", async (c) => {
    // テストの印（isTest）、市町村（town。#33）、老人会（club。#35）。null は空欄。どれか1つ以上
    const place = z.string().trim().min(1).max(40).nullable().optional();
    const body = z.object({ isTest: z.boolean().optional(), town: place, club: place })
      .refine((b) => b.isTest !== undefined || b.town !== undefined || b.club !== undefined).safeParse(await readJson(c));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    const code = c.req.param("code");
    let p = null;
    // 市町村・老人会を先に変える。同意のない人で断ったときは、テストの印も変えない
    const { isTest, ...attrs } = body.data;
    if (attrs.town !== undefined || attrs.club !== undefined) {
      const r = await adminEvents.setParticipantAttributes(code, attrs);
      if (r.kind === "notFound") return c.json({ error: "not found" }, 404);
      if (r.kind === "noConsent") return c.json({ error: "記録に同意していない人の属性は保存しません" }, 400);
      p = r.participant;
    }
    if (isTest !== undefined) p = await adminEvents.setParticipantTest(code, isTest);
    return p ? c.json(p) : c.json({ error: "not found" }, 404);
  });

  r.get("/participants", async (c) => c.json(await adminEvents.listParticipants(demoFilter(c))));

  // ---------- 選択肢（市町村・老人会） ----------
  r.get("/options", async (c) => c.json(await adminSurvey.optionLists()));
  r.put("/options", async (c) => {
    const body = z.object({ town: z.array(z.string().trim().min(1).max(40)).max(300), club: z.array(z.string().trim().min(1).max(40)).max(100) }).safeParse(await readJson(c));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    return c.json(await adminSurvey.replaceOptions(body.data));
  });

  return r;
}
