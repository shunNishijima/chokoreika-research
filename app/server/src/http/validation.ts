// 受付と管理で共有する入力の部品（zod とクエリの読み取り）
import type { Context } from "hono";
import { z } from "zod";
import type { DemoFilter } from "../usecase/ports.js";

// 選択肢のどれか（なし・null も可）
export const opt = (values: readonly string[]) => z.enum(values as [string, ...string[]]).nullish();
export const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// ?demo=0 のとき、デモデータ（会場・名前の目印付き）とテストの印が付いた記録を除く
export const demoFilter = (c: Context): DemoFilter => ({ excludeDemo: c.req.query("demo") === "0" });
