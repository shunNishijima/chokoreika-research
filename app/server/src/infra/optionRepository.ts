// 選択肢の一覧（options 表: 市町村・老人会）の Drizzle 実装
import { asc } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { options } from "../db/schema.js";
import type { OptionRepository } from "../usecase/ports.js";

export function drizzleOptionRepository(db: Db): OptionRepository {
  return {
    async lists() {
      const rows = await db.select().from(options).orderBy(asc(options.sort), asc(options.id));
      return { town: rows.filter((r) => r.kind === "town").map((r) => r.label), club: rows.filter((r) => r.kind === "club").map((r) => r.label) };
    },
    async addClub(label) {
      await db.insert(options).values({ kind: "club", label, sort: 999 }).onConflictDoNothing();
    },
    async replaceAll(lists) {
      await db.transaction(async (tx) => {
        await tx.delete(options);
        const rows = [
          ...lists.town.map((label, i) => ({ kind: "town", label, sort: i })),
          ...lists.club.map((label, i) => ({ kind: "club", label, sort: i })),
        ];
        if (rows.length) await tx.insert(options).values(rows);
      });
    },
  };
}
