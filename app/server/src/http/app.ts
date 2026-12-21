// HTTP API。受付（iPad）用は http/kiosk.ts、管理の登録系は http/adminRecords.ts、管理の集計系は http/adminReports.ts、
// 過去の記録の取り込みは http/adminImport.ts、紙アンケートの回答は http/surveyResponses.ts。
// ここでは管理の認証と、ルートの組み合わせだけを行う。usecase は src/compose.ts で組み立てて渡す。
import { Hono, type Context } from "hono";
import { z } from "zod";
import type { AdminEventsUsecases } from "../usecase/adminEvents.js";
import type { AdminImportUsecases } from "../usecase/adminImport.js";
import type { AdminReportsUsecases } from "../usecase/adminReports.js";
import type { AdminSurveyUsecases } from "../usecase/adminSurvey.js";
import type { KioskUsecases } from "../usecase/kiosk.js";
import type { KioskDeviceUsecases } from "../usecase/kioskDevice.js";
import type { SurveyResponsesUsecases } from "../usecase/surveyResponses.js";
import { adminImportRoutes } from "./adminImport.js";
import { adminRecordsRoutes } from "./adminRecords.js";
import { adminReportsRoutes } from "./adminReports.js";
import { kioskRoutes } from "./kiosk.js";
import { surveyResponsesRoutes } from "./surveyResponses.js";

export type AdminAuthenticator = (c: Context) => Promise<string | null>;
export type HttpDeps = {
  sessionSecret: string;
  authenticateAdmin: AdminAuthenticator;
  kiosk: KioskUsecases;
  kioskDevice: KioskDeviceUsecases;
  adminEvents: AdminEventsUsecases;
  adminSurvey: AdminSurveyUsecases;
  adminReports: AdminReportsUsecases;
  adminImport: AdminImportUsecases;
  surveyResponses: SurveyResponsesUsecases;
};

export function createHttpApp({ sessionSecret, authenticateAdmin, kiosk, kioskDevice, adminEvents, adminSurvey, adminReports, adminImport, surveyResponses }: HttpDeps) {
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

  adminApi.get("/kiosk-passcode", async (c) => c.json({ isSet: await kioskDevice.isPasscodeSet() }));
  adminApi.put("/kiosk-passcode", async (c) => {
    const body = z.object({ passcode: z.string().trim().min(4).max(100) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "4文字以上で入力してください" }, 400);
    await kioskDevice.setPasscode(body.data.passcode);
    return c.json({ isSet: true });
  });

  // 登録系（会・出席・参加者・選択肢・質問）と集計系（デモデータ・ダッシュボード・報告書・CSV）と過去の記録の取り込み。上の認証ミドルウェアのあとに付ける
  adminApi.route("/", adminRecordsRoutes({ adminEvents, adminSurvey }));
  adminApi.route("/", adminReportsRoutes({ adminReports }));
  adminApi.route("/", adminImportRoutes({ adminImport }));
  adminApi.route("/", surveyResponsesRoutes({ surveyResponses }));

  app.route("/api/admin", adminApi);
  return app;
}
