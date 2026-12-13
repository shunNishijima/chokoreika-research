// 追加した質問への回答（answers 表）の Drizzle 実装
import { asc, eq } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { answers, participants, questions } from "../db/schema.js";
import type { AnswerRepository } from "../usecase/ports.js";
import { realPerson } from "./demoFilter.js";

export function drizzleAnswerRepository(db: Db): AnswerRepository {
  return {
    async list({ excludeDemo }) {
      return db.select({ participantId: answers.participantId, questionId: answers.questionId, value: answers.value })
        .from(answers).innerJoin(participants, eq(answers.participantId, participants.id))
        .where(excludeDemo ? realPerson : undefined).orderBy(asc(answers.id));
    },
    async exportRows({ excludeDemo }) {
      // 参加者は ID だけ（名前は選ばない）
      return db.select({ code: participants.code, question: questions.title, value: answers.value, answeredAt: answers.createdAt })
        .from(answers).innerJoin(participants, eq(answers.participantId, participants.id)).innerJoin(questions, eq(answers.questionId, questions.id))
        .where(excludeDemo ? realPerson : undefined).orderBy(asc(participants.code), asc(questions.sort));
    },
  };
}
