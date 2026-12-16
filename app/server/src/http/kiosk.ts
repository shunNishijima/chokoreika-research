// 受付（iPad・ネコ受付）の HTTP API（/api/kiosk/*）。
// ここでは入力の検証・usecase の呼び出し・レスポンスの整形と、Cookie・IP ごとの失敗回数など HTTP 固有の処理だけを行う。
import { Hono, type Context } from "hono";
import { getSignedCookie, setSignedCookie } from "hono/cookie";
import { z } from "zod";
import { CHOICES } from "../domain/choices.js";
import type { KioskUsecases } from "../usecase/kiosk.js";
import type { KioskDeviceUsecases } from "../usecase/kioskDevice.js";
import { dateString, opt } from "./validation.js";

export type KioskHttpDeps = { kiosk: KioskUsecases; kioskDevice: KioskDeviceUsecases; sessionSecret: string };

const mood = z.number().int().min(1).max(5).nullish();
const registerSchema = z.object({
  consent: z.boolean(),
  name: z.string().trim().max(40).nullish(),
  ageGroup: opt(CHOICES.ageGroup),
  gender: opt(CHOICES.gender),
  town: z.string().max(40).nullish(),
  club: z.string().max(40).nullish(),
  trigger: opt(CHOICES.trigger),
  livingAlone: opt(CHOICES.livingAlone),
  mobility: opt(CHOICES.mobility),
  birthYear: z.number().int().min(1900).max(2030).nullish(),
  mood,
  // 追加した質問への回答（キーは質問ID）
  extra: z.record(z.string(), z.string().trim().min(1).max(200)).optional(),
});
const codeSchema = z.object({ code: z.string().regex(/^\d{1,4}$/), mood });
const clubName = z.string().trim().min(1).max(40);

const DEVICE_COOKIE = "kiosk_device";
const DEVICE_TTL_SEC = 180 * 24 * 60 * 60;
// 合言葉の総当たり対策: 同じ IP で5回続けて失敗したら5分止める
const failures = new Map<string, { n: number; until: number }>();

const readJson = (c: Context) => c.req.json().catch(() => null);

export function kioskRoutes({ kiosk, kioskDevice, sessionSecret }: KioskHttpDeps) {
  const r = new Hono();

  const deviceTag = async (c: Context) => (await getSignedCookie(c, sessionSecret, DEVICE_COOKIE)) || null;
  const isDevice = async (c: Context) => kioskDevice.isDevice(await deviceTag(c));
  // 会ごとの受付は「登録済み端末」か「その会の受付トークン」（x-kiosk-token）で許可する
  const kioskEvent = async (c: Context) => {
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id)) return null;
    return kiosk.authorizeEvent(id, { deviceTag: await deviceTag(c), token: c.req.header("x-kiosk-token") ?? null });
  };

  // 端末の登録: 運営の合言葉を一度入れると、その iPad に署名付き Cookie（180日）を渡す
  r.post("/device", async (c) => {
    const ip = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    const f = failures.get(ip);
    if (f && f.until > Date.now()) return c.json({ error: "too many attempts" }, 429);
    const body = z.object({ passcode: z.string().min(1).max(100) }).safeParse(await readJson(c));
    const tag = body.success ? await kioskDevice.register(body.data.passcode) : null;
    if (!tag) {
      const n = (f?.n ?? 0) + 1;
      failures.set(ip, { n, until: n >= 5 ? Date.now() + 5 * 60_000 : 0 });
      return c.json({ error: "unauthorized" }, 401);
    }
    failures.delete(ip);
    await setSignedCookie(c, DEVICE_COOKIE, tag, sessionSecret, { httpOnly: true, secure: true, sameSite: "Lax", path: "/", maxAge: DEVICE_TTL_SEC });
    return c.json({ ok: true });
  });

  r.get("/clubs", async (c) => {
    if (!(await isDevice(c))) return c.json({ error: "unauthorized" }, 401);
    return c.json(await kiosk.clubs());
  });

  // 活動名は老人会ごとに保存し、端末間で共有する
  r.get("/activities", async (c) => {
    if (!(await isDevice(c))) return c.json({ error: "unauthorized" }, 401);
    const club = clubName.safeParse(c.req.query("club"));
    if (!club.success) return c.json({ error: "invalid" }, 400);
    return c.json(await kiosk.activities(club.data));
  });

  r.post("/activities", async (c) => {
    if (!kioskDevice.isTrialMode()) return c.json({ error: "unauthorized" }, 401);
    const body = z.object({ club: clubName, name: z.string().trim().min(1).max(40) }).safeParse(await readJson(c));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    await kiosk.addActivity(body.data.club, body.data.name);
    return c.json({ name: body.data.name }, 201);
  });

  r.get("/events", async (c) => {
    if (!(await isDevice(c))) return c.json({ error: "unauthorized" }, 401);
    return c.json(await kiosk.recentEvents(c.req.query("club") ?? ""));
  });

  // 試用モード: 運営が「老人会」「会の種類」「日付（省略時は今日）」を入れて会を始める（同じ組み合わせなら同じ会を開く）
  r.post("/events", async (c) => {
    if (!kioskDevice.isTrialMode()) return c.json({ error: "unauthorized" }, 401);
    const body = z.object({
      club: clubName,
      // ネコ受付では会の種類を自由に入力できる
      kind: z.string().trim().min(1).max(40),
      nextDate: dateString.nullish(),
      // 会の日付（YYYY-MM-DD）。省略時は東京の今日。範囲とありえない日付は usecase（domain）で確かめる
      date: dateString.optional(),
    }).safeParse(await readJson(c));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    const result = await kiosk.startEvent(body.data);
    if (!result.ok) return c.json({ error: "invalid" }, 400);
    const { created, event: ev } = result;
    return c.json({ id: ev.id, date: ev.date, kind: ev.kind, host: ev.host }, created ? 201 : 200);
  });

  r.get("/events/:id/session", async (c) => {
    const ev = await kioskEvent(c);
    if (!ev) return c.json({ error: "unauthorized" }, 401);
    const { options, questions } = await kiosk.session();
    return c.json({
      event: { id: ev.id, date: ev.date, kind: ev.kind, place: ev.place, host: ev.host, nextDate: ev.nextDate },
      options,
      choices: CHOICES,
      questions: questions.map((q) => ({ id: q.id, key: q.key, title: q.title, hint: q.hint, type: q.type, options: q.options, optional: q.optional, builtin: q.builtin })),
    });
  });

  r.post("/events/:id/register", async (c) => {
    const ev = await kioskEvent(c);
    if (!ev) return c.json({ error: "unauthorized" }, 401);
    const parsed = registerSchema.safeParse(await readJson(c));
    if (!parsed.success) return c.json({ error: "invalid" }, 400);
    const result = await kiosk.register(ev, parsed.data);
    if (!result.ok) return c.json({ error: "invalid" }, 400);
    return c.json({ code: result.participant.code, name: result.participant.name ?? null, nextDate: ev.nextDate }, 201);
  });

  r.post("/events/:id/checkin", async (c) => {
    const ev = await kioskEvent(c);
    if (!ev) return c.json({ error: "unauthorized" }, 401);
    const body = codeSchema.safeParse(await readJson(c));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    const result = await kiosk.checkIn(ev, body.data.code, body.data.mood);
    if (result.status === "unknown") return c.json({ status: result.status, code: result.code });
    return c.json({ status: result.status, code: result.participant.code, name: result.participant.name ?? null, nextDate: ev.nextDate });
  });

  r.post("/events/:id/checkout", async (c) => {
    const ev = await kioskEvent(c);
    if (!ev) return c.json({ error: "unauthorized" }, 401);
    const body = codeSchema.safeParse(await readJson(c));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    const result = await kiosk.checkOut(ev, body.data.code, body.data.mood);
    if (result.status === "unknown") return c.json({ status: result.status, code: result.code });
    if (result.status === "not-checked-in") return c.json({ status: result.status, code: result.participant.code, name: result.participant.name ?? null });
    return c.json({ status: result.status, code: result.participant.code, name: result.participant.name ?? null, nextDate: ev.nextDate });
  });

  return r;
}
