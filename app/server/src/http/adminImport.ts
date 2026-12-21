// 管理 API の過去の記録の取り込み（/api/admin の import・imports）。Excel・CSV は画面で表にして送られてくる。
// ここでは入力の検証・usecase の呼び出し・ステータスコードの付与だけを行う。管理の認証は http/app.ts で、このルートより先に付ける。
import { Hono } from "hono";
import { z } from "zod";
import type { AdminImportUsecases } from "../usecase/adminImport.js";

export type AdminImportHttpDeps = { adminImport: AdminImportUsecases };

// 見出し＋5000行まで
const importSchema = z.object({
  fileName: z.string().max(200).default(""),
  table: z.array(z.array(z.string().max(500)).max(60)).min(1).max(5001),
  dryRun: z.boolean().default(true),
});

export function adminImportRoutes({ adminImport }: AdminImportHttpDeps) {
  const r = new Hono<{ Variables: { admin: string } }>();

  // dryRun（既定）は確認だけで何も保存しない。取り込みは直すところが1件でもあれば行わない
  r.post("/import", async (c) => {
    const body = importSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "表が読めませんでした（5000行まで）" }, 400);
    const { fileName, table, dryRun } = body.data;
    const res = await adminImport.importTable({ fileName, table, dryRun, admin: c.get("admin") });
    switch (res.status) {
      case "missing-date":
        return c.json({ error: "1行目に「日付」の列が見つかりません。ひな形の見出しを使ってください", unknownColumns: res.unknownColumns }, 400);
      case "no-rows":
        return c.json({ error: "記録の行がありません" }, 400);
      case "checked":
        return c.json(res.summary);
      case "has-errors":
        if (dryRun) return c.json(res.summary);
        return c.json({ ...res.summary, error: "直すところがあるため取り込みませんでした" }, 400);
      case "imported":
        return c.json({ ...res.summary, imported: res.imported }, 201);
    }
  });

  r.get("/imports", async (c) => c.json(await adminImport.listImports()));

  // 取り消し: その取り込みで入れた出席を消し、そのあと出席が残っていない会と人だけを消す（受付で増えた記録は残す）
  r.delete("/imports/:id", async (c) => {
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id) || id < 1 || id >= 2 ** 31 || !(await adminImport.undoImport(id))) return c.json({ error: "not found" }, 404);
    return c.json({ ok: true });
  });

  return r;
}
