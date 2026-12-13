// 設定値（settings 表）の Drizzle 実装
import { eq } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { settings } from "../db/schema.js";
import type { SettingRepository } from "../usecase/ports.js";

export function drizzleSettingRepository(db: Db): SettingRepository {
  return {
    async get(key) {
      const [row] = await db.select().from(settings).where(eq(settings.key, key));
      return row?.value ?? null;
    },
    async set(key, value) {
      await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
    },
  };
}
