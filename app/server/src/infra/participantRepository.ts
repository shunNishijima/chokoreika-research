// 参加者（participants 表）の Drizzle 実装。登録は出席・回答と1つのトランザクションで保存する
import { eq, max } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { answers, attendances, participants } from "../db/schema.js";
import type { ParticipantRepository } from "../usecase/ports.js";

export function drizzleParticipantRepository(db: Db): ParticipantRepository {
  return {
    async findByCode(code) {
      const [p] = await db.select({ id: participants.id, code: participants.code, name: participants.name }).from(participants).where(eq(participants.code, code));
      return p ?? null;
    },
    async register(input, makeCode) {
      return db.transaction(async (tx) => {
        const [{ m }] = await tx.select({ m: max(participants.code) }).from(participants);
        const [p] = await tx.insert(participants).values({ code: makeCode(m ?? null), consent: input.consent, ...input.attributes })
          .returning({ id: participants.id, code: participants.code, name: participants.name });
        await tx.insert(attendances).values({ eventId: input.eventId, participantId: p.id, moodBefore: input.moodBefore });
        if (input.answers.length) await tx.insert(answers).values(input.answers.map((a) => ({ participantId: p.id, ...a })));
        return p;
      });
    },
  };
}
