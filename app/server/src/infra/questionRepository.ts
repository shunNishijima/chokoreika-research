// アンケートの質問（questions 表）の Drizzle 実装
import { asc, inArray } from "drizzle-orm";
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
  };
}
