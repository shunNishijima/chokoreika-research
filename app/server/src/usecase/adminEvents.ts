// 管理の会・出席・参加者（/api/admin の登録系）。
// 参加者は toAdminParticipant を通して返し、名前を管理 API に出さない（#4）。
import { toAdminParticipant } from "../domain/adminView.js";
import type { AttendanceRepository, DemoFilter, EventPatch, EventRepository, NewEvent, ParticipantPlacePatch, ParticipantRepository } from "./ports.js";

export type AdminEventsDeps = {
  events: EventRepository;
  attendances: AttendanceRepository;
  participants: ParticipantRepository;
  // 会の受付トークンを作る（実装は infra/crypto.ts の randomToken）
  newToken: () => string;
};
export type AdminEventsUsecases = ReturnType<typeof createAdminEventsUsecases>;

export function createAdminEventsUsecases({ events, attendances, participants, newToken }: AdminEventsDeps) {
  // ---------- 会 ----------
  async function listEvents(filter: DemoFilter) {
    const evs = await events.list(filter);
    const counts = await attendances.countByEvent();
    return evs.map((e) => ({ ...e, attendanceCount: counts.get(e.id) ?? 0 }));
  }

  function createEvent(input: Omit<NewEvent, "kioskToken">) {
    return events.create({ ...input, kioskToken: newToken() });
  }

  function updateEvent(id: number, patch: EventPatch) {
    return events.update(id, patch);
  }

  async function eventDetail(id: number) {
    const event = await events.findById(id);
    if (!event) return null;
    return { event, attendances: await attendances.listByEvent(id) };
  }

  // ---------- 出席 ----------
  function setAttendanceRole(id: number, role: string) {
    return attendances.setRole(id, role);
  }

  function deleteAttendance(id: number) {
    return attendances.delete(id);
  }

  // ---------- 参加者（名前は DB にあるが返さない） ----------
  async function listParticipants(filter: DemoFilter) {
    return (await participants.list(filter)).map(toAdminParticipant);
  }

  async function setParticipantTest(code: string, isTest: boolean) {
    const p = await participants.setIsTest(code, isTest);
    return p ? toAdminParticipant(p) : null;
  }

  // 市町村・老人会を直す（#33・#35）。記録に同意していない人の属性は保存しない決まりなので断る
  async function setParticipantAttributes(code: string, patch: ParticipantPlacePatch) {
    const p = await participants.setAttributes(code, patch);
    if (p) return { kind: "ok" as const, participant: toAdminParticipant(p) };
    return (await participants.findByCode(code)) ? { kind: "noConsent" as const } : { kind: "notFound" as const };
  }

  return {
    listEvents,
    createEvent,
    updateEvent,
    eventDetail,
    setAttendanceRole,
    deleteAttendance,
    listParticipants,
    setParticipantTest,
    setParticipantAttributes,
  };
}
