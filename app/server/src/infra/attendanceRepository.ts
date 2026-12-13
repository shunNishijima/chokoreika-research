// 出席（attendances 表）の Drizzle 実装
import { and, asc, eq, getTableColumns } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { attendances, events, participants } from "../db/schema.js";
import type { AttendanceRepository } from "../usecase/ports.js";
import { realEvent, realPerson } from "./demoFilter.js";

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
    async countByEvent() {
      const rows = await db.select({ eventId: attendances.eventId }).from(attendances);
      const counts = new Map<number, number>();
      for (const a of rows) counts.set(a.eventId, (counts.get(a.eventId) ?? 0) + 1);
      return counts;
    },
    async listByEvent(eventId) {
      // 参加者は ID と属性だけ（名前は選ばない）
      return db
        .select({ id: attendances.id, role: attendances.role, checkedInAt: attendances.checkedInAt, checkedOutAt: attendances.checkedOutAt, moodBefore: attendances.moodBefore, moodAfter: attendances.moodAfter, code: participants.code, ageGroup: participants.ageGroup, gender: participants.gender, town: participants.town, club: participants.club })
        .from(attendances).innerJoin(participants, eq(attendances.participantId, participants.id))
        .where(eq(attendances.eventId, eventId)).orderBy(asc(attendances.checkedInAt));
    },
    async setRole(id, role) {
      const [row] = await db.update(attendances).set({ role }).where(eq(attendances.id, id)).returning();
      return row ?? null;
    },
    async delete(id) {
      await db.delete(attendances).where(eq(attendances.id, id));
    },
    async list({ excludeDemo }) {
      return db.select(getTableColumns(attendances))
        .from(attendances).innerJoin(events, eq(attendances.eventId, events.id)).innerJoin(participants, eq(attendances.participantId, participants.id))
        .where(excludeDemo ? and(realEvent, realPerson) : undefined).orderBy(asc(attendances.id));
    },
    async exportRows({ excludeDemo }) {
      return db.select({ date: events.date, kind: events.kind, code: participants.code, role: attendances.role, checkedInAt: attendances.checkedInAt, checkedOutAt: attendances.checkedOutAt, moodBefore: attendances.moodBefore, moodAfter: attendances.moodAfter })
        .from(attendances).innerJoin(events, eq(attendances.eventId, events.id)).innerJoin(participants, eq(attendances.participantId, participants.id))
        .where(excludeDemo ? and(realEvent, realPerson) : undefined).orderBy(asc(events.date), asc(participants.code));
    },
  };
}
