// 組み立て（composition root）。infra の実装を作って usecase に渡し、http に渡す。
// 起動の副作用（環境変数・listen）は index.ts に置き、ここはテストからも使う。
import type { Db } from "./db/client.js";
import { createHttpApp, type AdminAuthenticator } from "./http/app.js";
import { randomQuestionKey, randomToken, scryptPasscodes } from "./infra/crypto.js";
import { createRepositories } from "./infra/index.js";
import { createAdminEventsUsecases } from "./usecase/adminEvents.js";
import { createAdminImportUsecases } from "./usecase/adminImport.js";
import { createAdminReportsUsecases } from "./usecase/adminReports.js";
import { createAdminSurveyUsecases } from "./usecase/adminSurvey.js";
import { createKioskUsecases } from "./usecase/kiosk.js";
import { createKioskDeviceUsecases } from "./usecase/kioskDevice.js";
import { createSurveyUsecases } from "./usecase/survey.js";
import { createSurveyResponsesUsecases } from "./usecase/surveyResponses.js";

// kioskOpen=true は試用モード: 受付の端末登録（合言葉）なしで使え、運営がその場で会を作れる
export type AppConfig = { db: Db; sessionSecret: string; kioskOpen?: boolean; authenticateAdmin: AdminAuthenticator };

export function createApp({ db, sessionSecret, kioskOpen = false, authenticateAdmin }: AppConfig) {
  const repos = createRepositories(db);
  const survey = createSurveyUsecases(repos);
  const kioskDevice = createKioskDeviceUsecases({ settings: repos.settings, passcodes: scryptPasscodes, kioskOpen });
  const kiosk = createKioskUsecases({ ...repos, device: kioskDevice, survey, now: () => new Date(), newToken: randomToken });
  const adminEvents = createAdminEventsUsecases({ ...repos, newToken: randomToken });
  const adminSurvey = createAdminSurveyUsecases({ ...repos, survey, newQuestionKey: randomQuestionKey });
  const adminReports = createAdminReportsUsecases({ ...repos, survey, newToken: randomToken, now: () => new Date() });
  const adminImport = createAdminImportUsecases({ ...repos, newToken: randomToken, now: () => new Date() });
  const surveyResponses = createSurveyResponsesUsecases({ ...repos, newToken: randomToken, now: () => new Date() });
  return createHttpApp({ sessionSecret, authenticateAdmin, kiosk, kioskDevice, adminEvents, adminSurvey, adminReports, adminImport, surveyResponses });
}
