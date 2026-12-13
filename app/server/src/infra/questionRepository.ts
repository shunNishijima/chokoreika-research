// アンケートの質問（questions 表）の Drizzle 実装
import { asc, eq, inArray, max } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { questions } from "../db/schema.js";
import type { QuestionRepository } from "../usecase/ports.js";

export function drizzleQuestionRepository(db: Db): QuestionRepository {
  return {
    async insertIfMissing(rows) {
      await db.insert(questions).values(rows).onConflictDoNothing();
    },
    async list() {
      return db.select().from(questions).orderBy(asc(questions.sort), asc(questions.id));
    },
    async findByIds(ids) {
      return db.select().from(questions).where(inArray(questions.id, ids));
    },
    async findById(id) {
      const [q] = await db.select().from(questions).where(eq(questions.id, id));
      return q ?? null;
    },
    async maxSort() {
      const [{ m }] = await db.select({ m: max(questions.sort) }).from(questions);
      return m ?? null;
    },
    async create(input) {
      const [row] = await db.insert(questions).values(input).returning();
      return row;
    },
    async update(id, patch) {
      const [row] = await db.update(questions).set(patch).where(eq(questions.id, id)).returning();
      return row;
    },
    async delete(id) {
      await db.delete(questions).where(eq(questions.id, id)); // 回答も一緒に消える（外部キーの cascade）
    },
    async reorder(ids) {
      await db.transaction(async (tx) => {
        for (const [i, id] of ids.entries()) await tx.update(questions).set({ sort: i * 10 }).where(eq(questions.id, id));
      });
    },
  };
}
