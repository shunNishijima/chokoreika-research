// 管理 API の集計系（/api/admin の demo・dashboard・report・export）。
// ここではクエリの読み取り・usecase の呼び出し・ステータスコードとヘッダーの付与だけを行う。管理の認証は http/app.ts で、このルートより先に付ける。
import { Hono, type Context } from "hono";
import type { AdminReportsUsecases, ReportQuery } from "../usecase/adminReports.js";
import { demoFilter } from "./validation.js";

export type AdminReportsHttpDeps = { adminReports: AdminReportsUsecases };

// 期間・会の種類・老人会の絞り込み（空は指定なし）と ?demo=0
const reportQuery = (c: Context, hideSmall: boolean): ReportQuery => {
  const q = c.req.query();
  return { ...demoFilter(c), from: q.from || undefined, to: q.to || undefined, kind: q.kind || undefined, host: q.host || undefined, hideSmall };
};

export function adminReportsRoutes({ adminReports }: AdminReportsHttpDeps) {
  const r = new Hono();

  // ---------- デモデータ（ダッシュボードの見た目を確かめるためのモック。目印付きで入れ、まとめて消せる） ----------
  r.get("/demo", async (c) => c.json({ present: await adminReports.demoPresent() }));

  r.post("/demo", async (c) => {
    const res = await adminReports.addDemo();
    if (!res.created) return c.json({ present: true, participants: 0 }, 200);
    return c.json({ present: true, participants: res.participants, events: res.events, attendances: res.attendances }, 201);
  });

  r.delete("/demo", async (c) => {
    await adminReports.removeDemo();
    return c.json({ present: false });
  });

  // ダッシュボード。?suppress=1 のときだけ5人未満を隠す
  r.get("/dashboard", async (c) => c.json(await adminReports.dashboard(reportQuery(c, c.req.query("suppress") === "1"))));

  // 報告書（行政・協賛企業向け）。既定は外部共有（5人未満を隠す）で、?suppress=0 のときだけ隠さない
  r.get("/report", async (c) => c.json(await adminReports.report(reportQuery(c, c.req.query("suppress") !== "0"))));

  r.get("/export/:name", async (c) => {
    const name = c.req.param("name");
    const csv = await adminReports.exportCsv(name, demoFilter(c));
    if (csv === null) return c.json({ error: "not found" }, 404);
    return c.body(csv, 200, { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"` });
  });

  return r;
}
