// 受付と管理で共有する zod の部品
import { z } from "zod";

// 選択肢のどれか（なし・null も可）
export const opt = (values: readonly string[]) => z.enum(values as [string, ...string[]]).nullish();
export const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
