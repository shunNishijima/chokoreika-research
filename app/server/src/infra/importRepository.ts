// 過去の記録の取り込み（imports 表と、取り込んだ記録の import_id）の Drizzle 実装。保存と取り消しは1つのトランザクションで行う
import { and, desc, eq, isNull, max, notInArray } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { attendances, events, imports, participants, surveyResponses } from "../db/schema.js";
import type { FillField } from "../domain/surveyImport.js";
import type { ImportRef, ImportRepository } from "../usecase/ports.js";

// 回答から埋めてよい参加者の列（domain/surveyImport.ts の FILL_FIELDS と同じ）
const FILL_COLUMNS = { gender: participants.gender, ageGroup: participants.ageGroup, livingAlone: participants.livingAlone, mobility: participants.mobility, club: participants.club } as const;
const isFillField = (k: string): k is FillField => Object.hasOwn(FILL_COLUMNS, k);

// 出席はまとめて入れる（1回の insert の行数を抑える）
const ATTENDANCE_CHUNK = 200;

export function drizzleImportRepository(db: Db): ImportRepository {
  return {
    async save(input, makeCode) {
      return db.transaction(async (tx) => {
        const [imp] = await tx.insert(imports).values({ fileName: input.fileName, admin: input.admin }).returning();
        const evIds: number[] = [];
        for (const e of input.events) {
          const [row] = await tx.insert(events).values({ ...e, importId: imp.id }).returning({ id: events.id });
          evIds.push(row.id);
        }
        const [{ m }] = await tx.select({ m: max(participants.code) }).from(participants);
        let last = m ?? null;
        const pIds: number[] = [];
        for (const p of input.people) {
          last = makeCode(last);
          const [row] = await tx.insert(participants)
            .values({ code: last, externalId: p.externalId, consent: p.consent, ...p.attributes, importId: imp.id, createdAt: p.createdAt })
            .returning({ id: participants.id });
          pIds.push(row.id);
        }
        const resolve = (ref: ImportRef, created: number[]) => ("id" in ref ? ref.id : created[ref.newIndex]);
        const rows = input.attendances.map((a) => ({
          eventId: resolve(a.event, evIds), participantId: resolve(a.person, pIds),
          role: a.role, moodBefore: a.moodBefore, moodAfter: a.moodAfter, checkedInAt: a.checkedInAt, importId: imp.id,
        }));
        let inserted = 0;
        for (let i = 0; i < rows.length; i += ATTENDANCE_CHUNK) {
          // 既にある出席（同じ会・同じ人）は入れない
          inserted += (await tx.insert(attendances).values(rows.slice(i, i + ATTENDANCE_CHUNK)).onConflictDoNothing().returning({ id: attendances.id })).length;
        }
        const [saved] = await tx.update(imports).set({ events: evIds.length, participants: pIds.length, attendances: inserted })
          .where(eq(imports.id, imp.id)).returning();
        return { ...saved, alreadyThere: rows.length - inserted };
      });
    },
    async saveSurvey(input, makeCode) {
      return db.transaction(async (tx) => {
        const [imp] = await tx.insert(imports).values({ fileName: input.fileName, admin: input.admin, kind: "survey" }).returning();
        const evIds: number[] = [];
        for (const e of input.events) {
          const [row] = await tx.insert(events).values({ ...e, importId: imp.id }).returning({ id: events.id });
          evIds.push(row.id);
        }
        const [{ m }] = await tx.select({ m: max(participants.code) }).from(participants);
        let last = m ?? null;
        const pIds: number[] = [];
        for (const p of input.people) {
          last = makeCode(last);
          const [row] = await tx.insert(participants)
            .values({ code: last, consent: true, ...p.attributes, importId: imp.id, createdAt: p.createdAt })
            .returning({ id: participants.id });
          pIds.push(row.id);
        }
        const resolve = (ref: ImportRef, created: number[]) => ("id" in ref ? ref.id : created[ref.newIndex]);
        const rows = input.attendances.map((a) => ({ eventId: resolve(a.event, evIds), participantId: resolve(a.person, pIds), checkedInAt: a.checkedInAt, importId: imp.id }));
        let inserted = 0;
        for (let i = 0; i < rows.length; i += ATTENDANCE_CHUNK) {
          inserted += (await tx.insert(attendances).values(rows.slice(i, i + ATTENDANCE_CHUNK)).onConflictDoNothing().returning({ id: attendances.id })).length;
        }
        let filled = 0;
        for (const { event, person, filled: want, ...r } of input.responses) {
          // 登録済みの人の空欄だけ埋める（今も空欄のときだけ。埋めたものだけ記録する）
          const done: Record<string, string> = {};
          if (person && "id" in person) {
            for (const [k, v] of Object.entries(want)) {
              if (!isFillField(k) || v == null) continue;
              const col = FILL_COLUMNS[k];
              const updated = await tx.update(participants).set({ [k]: v }).where(and(eq(participants.id, person.id), isNull(col))).returning({ id: participants.id });
              if (updated.length) { done[k] = v; filled++; }
            }
          }
          await tx.insert(surveyResponses).values({
            ...r, importId: imp.id, eventId: resolve(event, evIds), participantId: person ? resolve(person, pIds) : null, filled: done,
          });
        }
        const [saved] = await tx.update(imports).set({ events: evIds.length, participants: pIds.length, attendances: inserted, responses: input.responses.length })
          .where(eq(imports.id, imp.id)).returning();
        return { ...saved, alreadyThere: rows.length - inserted, filled };
      });
    },
    async list() {
      return db.select().from(imports).orderBy(desc(imports.id));
    },
    async undo(id) {
      return db.transaction(async (tx) => {
        const [imp] = await tx.select({ id: imports.id }).from(imports).where(eq(imports.id, id));
        if (!imp) return false;
        // アンケートの回答が埋めた項目を、今も同じ値なら空欄に戻し、回答を消す
        const rs = await tx.select({ participantId: surveyResponses.participantId, filled: surveyResponses.filled }).from(surveyResponses).where(eq(surveyResponses.importId, id));
        for (const r of rs) {
          if (r.participantId === null) continue;
          for (const [k, v] of Object.entries(r.filled)) {
            if (!isFillField(k)) continue;
            await tx.update(participants).set({ [k]: null }).where(and(eq(participants.id, r.participantId), eq(FILL_COLUMNS[k], v)));
          }
        }
        await tx.delete(surveyResponses).where(eq(surveyResponses.importId, id));
        await tx.delete(attendances).where(eq(attendances.importId, id));
        // その取り込みで作った会・参加者のうち、出席が残っていないもの（受付で増えた出席があれば残す）
        await tx.delete(events).where(and(eq(events.importId, id), notInArray(events.id, tx.select({ id: attendances.eventId }).from(attendances))));
        await tx.delete(participants).where(and(eq(participants.importId, id), notInArray(participants.id, tx.select({ id: attendances.participantId }).from(attendances))));
        await tx.delete(imports).where(eq(imports.id, id));
        return true;
      });
    },
  };
}
