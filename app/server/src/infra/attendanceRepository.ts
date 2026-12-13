// 出席（attendances 表）の Drizzle 実装
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { attendances } from "../db/schema.js";
import type { AttendanceRepository } from "../usecase/ports.js";

export function drizzleAttendanceRepository(db: Db): AttendanceRepository {
  return {
    async checkIn(eventId, participantId, moodBefore) {
      const inserted = await db.insert(attendances).values({ eventId, participantId, moodBefore }).onConflictDoNothing().returning({ id: attendances.id });
      return inserted.length > 0;
    },
    async checkOut(eventId, participantId, { at, moodAfter }) {
      const updated = await db.update(attendances).set({ checkedOutAt: at, moodAfter })
        .where(and(eq(attendances.eventId, eventId), eq(attendances.participantId, participantId))).returning({ id: attendances.id });
      return updated.length > 0;
    },
  };
}
