// HTTP API。受付（iPad）用は http/kiosk.ts、管理者用はここ。
// 管理ルートは当面 Drizzle を直接使う（#6 の続きで usecase / infra に分ける）。
import { Hono, type Context } from "hono";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { and, asc, desc, eq, isNull, like, max, ne, notLike, or } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { answers, attendances, events, options, participants, questions } from "../db/schema.js";
import { resolveOptions } from "../domain/questions.js";
import { buildDashboard, nextCode } from "../domain/metrics.js";
import { buildReport } from "../domain/report.js";
import { CHOICES } from "../domain/choices.js";
import { DEMO_NAME_PREFIX, DEMO_PLACE, generateDemo } from "../domain/demo.js";
import { toAdminParticipant } from "../domain/adminView.js";
import type { KioskUsecases } from "../usecase/kiosk.js";
import type { KioskDeviceUsecases } from "../usecase/kioskDevice.js";
import type { SurveyUsecases } from "../usecase/survey.js";
import { kioskRoutes } from "./kiosk.js";
import { dateString, opt } from "./validation.js";

export type AdminAuthenticator = (c: Context) => Promise<string | null>;
// db は管理ルートが当面直接使う。usecase は src/compose.ts で組み立てて渡す
export type HttpDeps = {
  db: Db;
  sessionSecret: string;
  authenticateAdmin: AdminAuthenticator;
  kiosk: KioskUsecases;
  kioskDevice: KioskDeviceUsecases;
  survey: SurveyUsecases;
};

const eventSchema = z.object({
  date: dateString,
  kind: opt(CHOICES.kind).transform((v) => v ?? "朝ご飯会"),
  place: z.string().max(80).default(""),
  host: z.string().max(40).default(""),
  nextDate: dateString.nullish(),
  isTest: z.boolean().optional(),
});

function csvCell(v: unknown) {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function toCSV(rows: Record<string, unknown>[], cols: string[]) {
  return "\uFEFF" + [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n");
}

export function createHttpApp({ db, sessionSecret, authenticateAdmin, kiosk, kioskDevice, survey }: HttpDeps) {
  const app = new Hono();

  app.get("/api/health", (c) => c.json({ ok: true }));

  // ---------- 受付（iPad） ----------
  app.route("/api/kiosk", kioskRoutes({ kiosk, kioskDevice, sessionSecret }));

  // ---------- 管理者 ----------
  const adminApi = new Hono<{ Variables: { admin: string } }>();
  adminApi.use("*", async (c, next) => {
    const email = await authenticateAdmin(c);
    if (!email) return c.json({ error: "unauthorized" }, 401);
    c.set("admin", email);
    await next();
  });

  adminApi.get("/me", (c) => c.json({ email: c.get("admin") }));

  // ?demo=0 のとき、デモデータ（会場・名前の目印付き）とテストの印が付いた記録を除く
  const noDemo = (c: { req: { query: (k: string) => string | undefined } }) => c.req.query("demo") === "0";
  const realEvent = and(ne(events.place, DEMO_PLACE), eq(events.isTest, false));
  const realPerson = and(or(isNull(participants.name), notLike(participants.name, `${DEMO_NAME_PREFIX}%`)), eq(participants.isTest, false));
  const dropDemo = <E extends { id: number; place: string; isTest: boolean }, P extends { id: number; name: string | null; isTest: boolean }, A extends { eventId: number; participantId: number }>(evs: E[], ps: P[], as: A[]) => {
    const e = evs.filter((x) => x.place !== DEMO_PLACE && !x.isTest);
    const p = ps.filter((x) => !(x.name ?? "").startsWith(DEMO_NAME_PREFIX) && !x.isTest);
    const eIds = new Set(e.map((x) => x.id));
    const pIds = new Set(p.map((x) => x.id));
    return { evs: e, ps: p, as: as.filter((a) => eIds.has(a.eventId) && pIds.has(a.participantId)), pIds };
  };

  adminApi.get("/kiosk-passcode", async (c) => c.json({ isSet: await kioskDevice.isPasscodeSet() }));
  adminApi.put("/kiosk-passcode", async (c) => {
    const body = z.object({ passcode: z.string().trim().min(4).max(100) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "4文字以上で入力してください" }, 400);
    await kioskDevice.setPasscode(body.data.passcode);
    return c.json({ isSet: true });
  });

  adminApi.get("/events", async (c) => {
    const evs = await db.select().from(events).where(noDemo(c) ? realEvent : undefined).orderBy(desc(events.date), desc(events.id));
    const att = await db.select({ eventId: attendances.eventId }).from(attendances);
    const counts = new Map<number, number>();
    for (const a of att) counts.set(a.eventId, (counts.get(a.eventId) ?? 0) + 1);
    return c.json(evs.map((e) => ({ ...e, attendanceCount: counts.get(e.id) ?? 0 })));
  });

  adminApi.post("/events", async (c) => {
    const parsed = eventSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid" }, 400);
    const [ev] = await db.insert(events).values({ ...parsed.data, nextDate: parsed.data.nextDate ?? null, kioskToken: randomBytes(18).toString("base64url") }).returning();
    return c.json(ev, 201);
  });

  adminApi.patch("/events/:id", async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = eventSchema.partial().safeParse(raw);
    if (!parsed.success) return c.json({ error: "invalid" }, 400);
    // partial() でも default が埋まるため、送られてきた項目だけを更新する（ほかの欄を空にしない）
    const patch = Object.fromEntries(Object.entries(parsed.data).filter(([k]) => k in raw));
    if (Object.keys(patch).length === 0) return c.json({ error: "invalid" }, 400);
    const [ev] = await db.update(events).set(patch).where(eq(events.id, Number(c.req.param("id")))).returning();
    return ev ? c.json(ev) : c.json({ error: "not found" }, 404);
  });

  adminApi.get("/events/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [ev] = await db.select().from(events).where(eq(events.id, id));
    if (!ev) return c.json({ error: "not found" }, 404);
    const rows = await db
      .select({ id: attendances.id, role: attendances.role, checkedInAt: attendances.checkedInAt, checkedOutAt: attendances.checkedOutAt, moodBefore: attendances.moodBefore, moodAfter: attendances.moodAfter, code: participants.code, ageGroup: participants.ageGroup, gender: participants.gender, town: participants.town, club: participants.club })
      .from(attendances).innerJoin(participants, eq(attendances.participantId, participants.id))
      .where(eq(attendances.eventId, id)).orderBy(asc(attendances.checkedInAt));
    return c.json({ event: ev, attendances: rows });
  });

  adminApi.patch("/attendances/:id", async (c) => {
    const body = z.object({ role: z.enum(CHOICES.role as unknown as [string, ...string[]]) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    const [row] = await db.update(attendances).set({ role: body.data.role }).where(eq(attendances.id, Number(c.req.param("id")))).returning();
    return row ? c.json(row) : c.json({ error: "not found" }, 404);
  });

  adminApi.delete("/attendances/:id", async (c) => {
    await db.delete(attendances).where(eq(attendances.id, Number(c.req.param("id"))));
    return c.json({ ok: true });
  });

  // ---------- デモデータ（ダッシュボードの見た目を確かめるためのモック。目印付きで入れ、まとめて消せる） ----------
  adminApi.get("/demo", async (c) => {
    const [ev] = await db.select({ id: events.id }).from(events).where(eq(events.place, DEMO_PLACE)).limit(1);
    return c.json({ present: !!ev });
  });

  adminApi.post("/demo", async (c) => {
    const [exists] = await db.select({ id: events.id }).from(events).where(eq(events.place, DEMO_PLACE)).limit(1);
    if (exists) return c.json({ present: true, participants: 0 }, 200);
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
    const demo = generateDemo(today);
    await db.transaction(async (tx) => {
      const evIds: number[] = [];
      for (const e of demo.events) {
        const [row] = await tx.insert(events).values({ ...e, place: DEMO_PLACE, kioskToken: randomBytes(18).toString("base64url") }).returning({ id: events.id });
        evIds.push(row.id);
      }
      const [{ m }] = await tx.select({ m: max(participants.code) }).from(participants);
      let last = m ?? null;
      const pIds: number[] = [];
      for (const p of demo.people) {
        last = nextCode(last);
        const [row] = await tx.insert(participants).values({ code: last, consent: true, ...p }).returning({ id: participants.id });
        pIds.push(row.id);
      }
      const rows = demo.attendances.map((a) => ({ eventId: evIds[a.event], participantId: pIds[a.person], role: a.role, moodBefore: a.moodBefore, moodAfter: a.moodAfter, checkedOutAt: new Date() }));
      for (let i = 0; i < rows.length; i += 200) await tx.insert(attendances).values(rows.slice(i, i + 200));
    });
    for (const club of ["みゆき会", "さくら会", "ひまわり会"]) await db.insert(options).values({ kind: "club", label: club, sort: 999 }).onConflictDoNothing();
    return c.json({ present: true, participants: demo.people.length, events: demo.events.length, attendances: demo.attendances.length }, 201);
  });

  adminApi.delete("/demo", async (c) => {
    await db.transaction(async (tx) => {
      await tx.delete(events).where(eq(events.place, DEMO_PLACE)); // 出席は会と一緒に消える
      await tx.delete(participants).where(like(participants.name, `${DEMO_NAME_PREFIX}%`));
    });
    return c.json({ present: false });
  });

  // ---------- アンケートの質問（追加・編集・削除・並べ替え） ----------
  const optionList = z.array(z.string().trim().min(1).max(40)).max(20);
  const newQuestion = z.object({
    title: z.string().trim().min(1).max(80),
    hint: z.string().trim().max(200).default(""),
    type: z.enum(["single", "text"]),
    options: optionList.default([]),
    optional: z.boolean().default(false),
    enabled: z.boolean().default(true),
  }).refine((q) => q.type === "text" || (q.options.length >= 1 && new Set(q.options).size === q.options.length), { message: "選択肢を1つ以上（重複なし）" });

  adminApi.get("/questions", async (c) => c.json(await survey.listQuestions(false)));

  adminApi.post("/questions", async (c) => {
    const body = newQuestion.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid", issues: body.error.issues.map((i) => i.message) }, 400);
    await survey.ensureBuiltinQuestions();
    const [{ m }] = await db.select({ m: max(questions.sort) }).from(questions);
    const q = body.data;
    const [row] = await db.insert(questions).values({ key: `q_${randomBytes(6).toString("hex")}`, title: q.title, hint: q.hint, type: q.type, options: q.type === "text" ? [] : q.options, optional: q.optional, enabled: q.enabled, builtin: false, sort: (m ?? 0) + 10 }).returning();
    return c.json(row, 201);
  });

  // 並べ替え（:id より先に定義する）
  adminApi.put("/questions/order", async (c) => {
    const body = z.object({ ids: z.array(z.number().int()).max(200) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    await db.transaction(async (tx) => {
      for (const [i, id] of body.data.ids.entries()) await tx.update(questions).set({ sort: i * 10 }).where(eq(questions.id, id));
    });
    return c.json({ ok: true });
  });

  adminApi.patch("/questions/:id", async (c) => {
    const [q] = await db.select().from(questions).where(eq(questions.id, Number(c.req.param("id"))));
    if (!q) return c.json({ error: "not found" }, 404);
    const raw = await c.req.json().catch(() => null);
    const editable = z.object({
      title: z.string().trim().min(1).max(80).optional(),
      hint: z.string().trim().max(200).optional(),
      optional: z.boolean().optional(),
      enabled: z.boolean().optional(),
      type: z.enum(["single", "text"]).optional(),
      options: optionList.optional(),
    }).strict();
    const body = editable.safeParse(raw);
    if (!body.success) return c.json({ error: "invalid" }, 400);
    // 最初からある質問は、選択肢と種類を変えられない（指標の計算に使うため）
    if (q.builtin && (body.data.options !== undefined || body.data.type !== undefined)) return c.json({ error: "最初からある質問の選択肢は変更できません" }, 400);
    const type = body.data.type ?? q.type;
    const opts = type === "text" ? [] : body.data.options ?? q.options;
    if (!q.builtin && type === "single" && (opts.length < 1 || new Set(opts).size !== opts.length)) return c.json({ error: "選択肢を1つ以上（重複なし）" }, 400);
    const [row] = await db.update(questions).set({ ...body.data, ...(q.builtin ? {} : { type, options: opts }) }).where(eq(questions.id, q.id)).returning();
    const lists = await survey.optionLists();
    return c.json({ ...row, options: row.builtin ? resolveOptions(row.key, row.options, lists) : row.options });
  });

  adminApi.delete("/questions/:id", async (c) => {
    const [q] = await db.select().from(questions).where(eq(questions.id, Number(c.req.param("id"))));
    if (!q) return c.json({ error: "not found" }, 404);
    if (q.builtin) return c.json({ error: "最初からある質問は削除できません（出さない設定にできます）" }, 400);
    await db.delete(questions).where(eq(questions.id, q.id)); // 回答も一緒に消える
    return c.json({ ok: true });
  });

  adminApi.patch("/participants/:code", async (c) => {
    const body = z.object({ isTest: z.boolean() }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    const [row] = await db.update(participants).set({ isTest: body.data.isTest }).where(eq(participants.code, c.req.param("code"))).returning();
    return row ? c.json(toAdminParticipant(row)) : c.json({ error: "not found" }, 404);
  });

  // 名前は DB にあるが管理 API には出さない（出してよい項目は domain/adminView.ts で決める）
  adminApi.get("/participants", async (c) => {
    const rows = await db.select().from(participants).where(noDemo(c) ? realPerson : undefined).orderBy(asc(participants.code));
    return c.json(rows.map(toAdminParticipant));
  });

  adminApi.get("/options", async (c) => c.json(await survey.optionLists()));
  adminApi.put("/options", async (c) => {
    const body = z.object({ town: z.array(z.string().trim().min(1).max(40)).max(300), club: z.array(z.string().trim().min(1).max(40)).max(100) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    await db.transaction(async (tx) => {
      await tx.delete(options);
      const rows = [
        ...[...new Set(body.data.town)].map((label, i) => ({ kind: "town", label, sort: i })),
        ...[...new Set(body.data.club)].map((label, i) => ({ kind: "club", label, sort: i })),
      ];
      if (rows.length) await tx.insert(options).values(rows);
    });
    return c.json(await survey.optionLists());
  });

  adminApi.get("/dashboard", async (c) => {
    const q = c.req.query();
    const [allEvs, allPs, allAs] = await Promise.all([
      db.select({ id: events.id, date: events.date, kind: events.kind, host: events.host, place: events.place, isTest: events.isTest }).from(events),
      db.select().from(participants),
      db.select({ eventId: attendances.eventId, participantId: attendances.participantId, role: attendances.role, moodBefore: attendances.moodBefore, moodAfter: attendances.moodAfter }).from(attendances),
    ]);
    await survey.ensureBuiltinQuestions();
    const customQuestions = (await db.select().from(questions).where(eq(questions.builtin, false)).orderBy(asc(questions.sort), asc(questions.id))).map((q) => ({ id: q.id, title: q.title, type: q.type, options: q.options }));
    const allAns = await db.select({ participantId: answers.participantId, questionId: answers.questionId, value: answers.value }).from(answers);
    const { evs, ps, as, pIds } = noDemo(c) ? dropDemo(allEvs, allPs, allAs) : { evs: allEvs, ps: allPs, as: allAs, pIds: null };
    const ans = pIds ? allAns.filter((a) => pIds.has(a.participantId)) : allAns;
    return c.json(buildDashboard({ events: evs, participants: ps, attendances: as, customQuestions, answers: ans }, { from: q.from || undefined, to: q.to || undefined, kind: q.kind || undefined, host: q.host || undefined, suppressBelow: q.suppress === "1" ? 5 : undefined }));
  });

  // 報告書（行政・協賛企業向け）。既定は外部共有（5人未満を隠す）
  adminApi.get("/report", async (c) => {
    const q = c.req.query();
    const [allEvs, allPs, allAs] = await Promise.all([
      db.select({ id: events.id, date: events.date, kind: events.kind, host: events.host, place: events.place, isTest: events.isTest }).from(events),
      db.select().from(participants),
      db.select({ eventId: attendances.eventId, participantId: attendances.participantId, role: attendances.role, moodBefore: attendances.moodBefore, moodAfter: attendances.moodAfter, checkedInAt: attendances.checkedInAt, checkedOutAt: attendances.checkedOutAt }).from(attendances),
    ]);
    const { evs, ps, as } = noDemo(c) ? dropDemo(allEvs, allPs, allAs) : { evs: allEvs, ps: allPs, as: allAs };
    const range = { from: q.from || undefined, to: q.to || undefined, kind: q.kind || undefined, host: q.host || undefined, suppressBelow: q.suppress === "0" ? undefined : 5 };
    const asOf = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
    return c.json({
      dashboard: buildDashboard({ events: evs, participants: ps, attendances: as }, range),
      report: buildReport({ events: evs, participants: ps, attendances: as }, { ...range, asOf }),
    });
  });

  adminApi.get("/export/:name", async (c) => {
    const name = c.req.param("name");
    const real = noDemo(c);
    let csv: string;
    if (name === "participants.csv") {
      csv = toCSV(await db.select().from(participants).where(real ? realPerson : undefined).orderBy(asc(participants.code)), ["code", "consent", "ageGroup", "gender", "town", "club", "trigger", "livingAlone", "mobility", "birthYear", "createdAt"]);
    } else if (name === "attendances.csv") {
      const rows = await db.select({ date: events.date, kind: events.kind, code: participants.code, role: attendances.role, checkedInAt: attendances.checkedInAt, checkedOutAt: attendances.checkedOutAt, moodBefore: attendances.moodBefore, moodAfter: attendances.moodAfter })
        .from(attendances).innerJoin(events, eq(attendances.eventId, events.id)).innerJoin(participants, eq(attendances.participantId, participants.id))
        .where(real ? and(realEvent, realPerson) : undefined).orderBy(asc(events.date), asc(participants.code));
      csv = toCSV(rows, ["date", "kind", "code", "role", "checkedInAt", "checkedOutAt", "moodBefore", "moodAfter"]);
    } else if (name === "answers.csv") {
      // 追加した質問への回答（名前は含めない）
      const rows = await db.select({ code: participants.code, question: questions.title, value: answers.value, answeredAt: answers.createdAt })
        .from(answers).innerJoin(participants, eq(answers.participantId, participants.id)).innerJoin(questions, eq(answers.questionId, questions.id))
        .where(real ? realPerson : undefined).orderBy(asc(participants.code), asc(questions.sort));
      csv = toCSV(rows, ["code", "question", "value", "answeredAt"]);
    } else if (name === "events.csv") {
      csv = toCSV(await db.select().from(events).where(real ? realEvent : undefined).orderBy(asc(events.date)), ["id", "date", "kind", "place", "host", "nextDate"]);
    } else return c.json({ error: "not found" }, 404);
    return c.body(csv, 200, { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"` });
  });

  app.route("/api/admin", adminApi);
  return app;
}


