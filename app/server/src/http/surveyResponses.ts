// 管理 API の紙アンケートの回答（/api/admin の survey-import・survey-responses・survey-analysis）。Excel は画面で表にして送られてくる。
// ここでは入力の検証・usecase の呼び出し・ステータスコードの付与だけを行う。管理の認証は http/app.ts で、このルートより先に付ける。
// 取り込みの履歴・取り消しは http/adminImport.ts（/imports）。名前はどのレスポンスにも含めない。
import { Hono } from "hono";
import { z } from "zod";
import type { SurveyResponsesUsecases } from "../usecase/surveyResponses.js";
import { demoFilter } from "./validation.js";

export type SurveyResponsesHttpDeps = { surveyResponses: SurveyResponsesUsecases };

// 見出し＋2000行まで
const importSchema = z.object({
  fileName: z.string().max(200).default(""),
  table: z.array(z.array(z.string().max(500)).max(60)).min(1).max(2001),
  dryRun: z.boolean().default(true),
});

export function surveyResponsesRoutes({ surveyResponses }: SurveyResponsesHttpDeps) {
  const r = new Hono<{ Variables: { admin: string } }>();

  // dryRun（既定）は確認だけで何も保存しない。取り込みは実施日の直すところが1件でもあれば行わない
  r.post("/survey-import", async (c) => {
    const body = importSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "表が読めませんでした（2000行まで）" }, 400);
    const { fileName, table, dryRun } = body.data;
    const res = await surveyResponses.importSurvey({ fileName, table, dryRun, admin: c.get("admin") });
    switch (res.status) {
      case "missing-date":
        return c.json({ error: "1行目に「実施日」の列が見つかりません。アンケートの「回答データ」のシートを選んでください", unknownColumns: res.unknownColumns }, 400);
      case "no-rows":
        return c.json({ error: "回答の行がありません" }, 400);
      case "checked":
        return c.json(res.summary);
      case "has-errors":
        if (dryRun) return c.json(res.summary);
        return c.json({ ...res.summary, error: "直すところがあるため取り込みませんでした" }, 400);
      case "imported":
        return c.json({ ...res.summary, imported: res.imported }, 201);
    }
  });

  r.get("/survey-responses", async (c) => c.json(await surveyResponses.listResponses(demoFilter(c))));
  r.get("/survey-analysis", async (c) => c.json(await surveyResponses.analyzeResponses(demoFilter(c))));

  return r;
}
