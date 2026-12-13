// HTTP API。受付（iPad）用は http/kiosk.ts、管理の登録系は http/adminRecords.ts、管理の集計系はここ。
// 管理の集計系は当面 Drizzle を直接使う（#6 の3本目で usecase / infra に分ける）。
import { Hono, type Context } from "hono";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { and, asc, eq, isNull, like, max, ne, notLike, or } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { answers, attendances, events, options, participants, questions } from "../db/schema.js";
import { buildDashboard, nextCode } from "../domain/metrics.js";
import { buildReport } from "../domain/report.js";
import { DEMO_NAME_PREFIX, DEMO_PLACE, generateDemo } from "../domain/demo.js";
import type { AdminEventsUsecases } from "../usecase/adminEvents.js";
import type { AdminSurveyUsecases } from "../usecase/adminSurvey.js";
import type { KioskUsecases } from "../usecase/kiosk.js";
import type { KioskDeviceUsecases } from "../usecase/kioskDevice.js";
import type { SurveyUsecases } from "../usecase/survey.js";
import { adminRecordsRoutes } from "./adminRecords.js";
import { kioskRoutes } from "./kiosk.js";

export type AdminAuthenticator = (c: Context) => Promise<string | null>;
// db は管理の集計系が当面直接使う。usecase は src/compose.ts で組み立てて渡す
export type HttpDeps = {
  db: Db;
  sessionSecret: string;
  authenticateAdmin: AdminAuthenticator;
  kiosk: KioskUsecases;
  kioskDevice: KioskDeviceUsecases;
  survey: SurveyUsecases;
  adminEvents: AdminEventsUsecases;
  adminSurvey: AdminSurveyUsecases;
};

function csvCell(v: unknown) {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function toCSV(rows: Record<string, unknown>[], cols: string[]) {
  return "\uFEFF" + [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n");
}

export function createHttpApp({ db, sessionSecret, authenticateAdmin, kiosk, kioskDevice, survey, adminEvents, adminSurvey }: HttpDeps) {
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

  // 登録系（会・出席・参加者・選択肢・質問）。上の認証ミドルウェアのあとに付ける
  adminApi.route("/", adminRecordsRoutes({ adminEvents, adminSurvey }));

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
