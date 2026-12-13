// usecase の単体テスト用の repository（メモリ上の実装）。ビルドには含めない（tsconfig.json の exclude）。
// 一意制約や並び順は Drizzle の実装（src/infra/）と同じ振る舞いにする。
import type {
  AttendanceRepository, ClubActivityRepository, EventRecord, EventRepository, OptionRepository, ParticipantAttributes,
  ParticipantRecord, ParticipantRepository, Passcodes, QuestionRecord, QuestionRepository, SettingRepository,
} from "./ports.js";

type StoredParticipant = ParticipantRecord & Partial<ParticipantAttributes> & { consent: boolean };
type StoredAttendance = { eventId: number; participantId: number; moodBefore: number | null; moodAfter: number | null; checkedOutAt: Date | null };

export function createMemoryStore() {
  const settings = new Map<string, string>();
  const options: { id: number; kind: string; label: string; sort: number }[] = [];
  const questions: QuestionRecord[] = [];
  const events: EventRecord[] = [];
  const clubActivities: { id: number; club: string; name: string }[] = [];
  const participants: StoredParticipant[] = [];
  const attendances: StoredAttendance[] = [];
  const answers: { participantId: number; questionId: number; value: string }[] = [];
  let seq = 0;
  const nextId = () => ++seq;
  const bySortId = <T extends { sort: number; id: number }>(a: T, b: T) => a.sort - b.sort || a.id - b.id;

  const settingRepo: SettingRepository = {
    async get(key) { return settings.get(key) ?? null; },
    async set(key, value) { settings.set(key, value); },
  };

  const optionRepo: OptionRepository = {
    async lists() {
      const rows = [...options].sort(bySortId);
      return { town: rows.filter((r) => r.kind === "town").map((r) => r.label), club: rows.filter((r) => r.kind === "club").map((r) => r.label) };
    },
    async addClub(label) {
      if (!options.some((o) => o.kind === "club" && o.label === label)) options.push({ id: nextId(), kind: "club", label, sort: 999 });
    },
  };

  const questionRepo: QuestionRepository = {
    async insertIfMissing(rows) {
      for (const r of rows) {
        if (!questions.some((q) => q.key === r.key)) questions.push({ ...r, options: [...r.options], id: nextId(), enabled: true, createdAt: new Date() });
      }
    },
    async list() { return [...questions].sort(bySortId).map((q) => ({ ...q })); },
    async findByIds(ids) { return questions.filter((q) => ids.includes(q.id)).map((q) => ({ ...q })); },
  };

  const eventRepo: EventRepository = {
    async findById(id) { return events.find((e) => e.id === id) ?? null; },
    async listByHostSince(host, since) {
      return events.filter((e) => e.host === host && e.date >= since)
        .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
        .map(({ id, date, kind, place, host }) => ({ id, date, kind, place, host }));
    },
    async kindsByHost(host) { return [...new Set(events.filter((e) => e.host === host).map((e) => e.kind))].sort(); },
    async findByDateHostKind(date, host, kind) { return events.find((e) => e.date === date && e.host === host && e.kind === kind) ?? null; },
    async setNextDate(id, nextDate) { const e = events.find((x) => x.id === id); if (e) e.nextDate = nextDate; },
    async create(input) {
      const ev: EventRecord = { ...input, id: nextId(), place: "", isTest: false, createdAt: new Date() };
      events.push(ev);
      return ev;
    },
  };

  const clubActivityRepo: ClubActivityRepository = {
    async namesByClub(club) { return clubActivities.filter((a) => a.club === club).sort((a, b) => a.id - b.id).map((a) => a.name); },
    async add(club, name) { if (!clubActivities.some((a) => a.club === club && a.name === name)) clubActivities.push({ id: nextId(), club, name }); },
  };

  const participantRepo: ParticipantRepository = {
    async findByCode(code) {
      const p = participants.find((x) => x.code === code);
      return p ? { id: p.id, code: p.code, name: p.name ?? null } : null;
    },
    async register(input, makeCode) {
      const max = participants.map((p) => p.code).sort().at(-1) ?? null;
      const code = makeCode(max);
      if (participants.some((p) => p.code === code)) throw new Error(`duplicate code ${code}`);
      const p: StoredParticipant = { id: nextId(), code, consent: input.consent, ...input.attributes, name: input.attributes.name ?? null };
      participants.push(p);
      attendances.push({ eventId: input.eventId, participantId: p.id, moodBefore: input.moodBefore, moodAfter: null, checkedOutAt: null });
      answers.push(...input.answers.map((a) => ({ participantId: p.id, ...a })));
      return { id: p.id, code: p.code, name: p.name };
    },
  };

  const attendanceRepo: AttendanceRepository = {
    async checkIn(eventId, participantId, moodBefore) {
      if (attendances.some((a) => a.eventId === eventId && a.participantId === participantId)) return false;
      attendances.push({ eventId, participantId, moodBefore, moodAfter: null, checkedOutAt: null });
      return true;
    },
    async checkOut(eventId, participantId, out) {
      const a = attendances.find((x) => x.eventId === eventId && x.participantId === participantId);
      if (!a) return false;
      a.checkedOutAt = out.at;
      a.moodAfter = out.moodAfter;
      return true;
    },
  };

  return {
    // テストで中身を確かめるための生データ
    data: { settings, options, questions, events, clubActivities, participants, attendances, answers },
    repos: {
      settings: settingRepo,
      options: optionRepo,
      questions: questionRepo,
      events: eventRepo,
      clubActivities: clubActivityRepo,
      participants: participantRepo,
      attendances: attendanceRepo,
    },
  };
}

// 合言葉のハッシュの fake（中身が分かる形で保存する）
export const fakePasscodes: Passcodes = {
  hash: (p) => `hashed:${p}`,
  verify: (p, stored) => stored === `hashed:${p}`,
};
