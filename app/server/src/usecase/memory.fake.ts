// usecase の単体テスト用の repository（メモリ上の実装）。ビルドには含めない（tsconfig.json の exclude）。
// 一意制約や並び順は Drizzle の実装（src/infra/）と同じ振る舞いにする。
import { DEMO_NAME_PREFIX, DEMO_PLACE } from "../domain/demo.js";
import type {
  AnswerRepository, AttendanceRecord, AttendanceRepository, ClubActivityRepository, DemoRepository, EventRecord, EventRepository, ImportRecord, ImportRepository, OptionRepository, ParticipantAttributes,
  NewSurveyResponse, ParticipantDetail, ParticipantRecord, ParticipantRepository, Passcodes, QuestionRecord, QuestionRepository, SettingRepository,
  SurveyResponseRecord, SurveyResponseRepository,
} from "./ports.js";

// 同意しない人は属性を持たない（undefined）。Drizzle では null になる
type StoredParticipant = ParticipantRecord & Partial<ParticipantAttributes> & { externalId?: string | null; consent: boolean; isTest: boolean; createdAt: Date };
type StoredAttendance = AttendanceRecord;

const ATTRIBUTE_KEYS = ["ageGroup", "gender", "town", "club", "trigger", "livingAlone", "mobility", "birthYear"] as const;
// 表の1行と同じ形（属性がなければ null）
function participantRow(p: StoredParticipant): ParticipantDetail {
  const attrs = Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, p[k] ?? null])) as Omit<ParticipantAttributes, "name">;
  return { id: p.id, code: p.code, externalId: p.externalId ?? null, consent: p.consent, name: p.name ?? null, ...attrs, isTest: p.isTest, createdAt: p.createdAt };
}

export function createMemoryStore() {
  const settings = new Map<string, string>();
  const options: { id: number; kind: string; label: string; sort: number }[] = [];
  const questions: QuestionRecord[] = [];
  const events: EventRecord[] = [];
  const clubActivities: { id: number; club: string; name: string }[] = [];
  const participants: StoredParticipant[] = [];
  const attendances: StoredAttendance[] = [];
  const answers: { participantId: number; questionId: number; value: string; createdAt: Date }[] = [];
  const imports: ImportRecord[] = [];
  // 紙アンケートの回答（Drizzle では survey_responses。名前も持つ）
  const surveyResponses: (SurveyResponseRecord & { name: string | null })[] = [];
  // 取り込みで作った記録の履歴の ID（Drizzle では各表の import_id）
  const importOf = { events: new Map<number, number>(), participants: new Map<number, number>(), attendances: new Map<number, number>() };
  let seq = 0;
  const nextId = () => ++seq;
  // 出席の既定値（役割は「参加」、受付時刻は今）
  const newAttendance = (eventId: number, participantId: number, moodBefore: number | null): StoredAttendance =>
    ({ id: nextId(), eventId, participantId, role: "参加", checkedInAt: new Date(), checkedOutAt: null, moodBefore, moodAfter: null });
  // ?demo=0 で除く記録（Drizzle では infra/demoFilter.ts の realEvent・realPerson）
  const realEvent = (e: EventRecord) => e.place !== DEMO_PLACE && !e.isTest;
  const realPerson = (p: StoredParticipant) => !(p.name ?? "").startsWith(DEMO_NAME_PREFIX) && !p.isTest;
  const isRealEventId = (id: number) => { const e = events.find((x) => x.id === id); return !!e && realEvent(e); };
  const isRealPersonId = (id: number) => { const p = participants.find((x) => x.id === id); return !!p && realPerson(p); };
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
    async replaceAll(lists) {
      options.splice(0);
      for (const kind of ["town", "club"] as const) lists[kind].forEach((label, i) => options.push({ id: nextId(), kind, label, sort: i }));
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
    async findById(id) { const q = questions.find((x) => x.id === id); return q ? { ...q } : null; },
    async maxSort() { return questions.length ? Math.max(...questions.map((q) => q.sort)) : null; },
    async create(input) {
      if (questions.some((q) => q.key === input.key)) throw new Error(`duplicate key ${input.key}`);
      const q: QuestionRecord = { ...input, options: [...input.options], id: nextId(), createdAt: new Date() };
      questions.push(q);
      return { ...q };
    },
    async update(id, patch) {
      const q = questions.find((x) => x.id === id)!;
      Object.assign(q, patch);
      return { ...q };
    },
    async delete(id) {
      const i = questions.findIndex((x) => x.id === id);
      if (i >= 0) questions.splice(i, 1);
      for (let j = answers.length - 1; j >= 0; j--) if (answers[j].questionId === id) answers.splice(j, 1);
    },
    async reorder(ids) {
      ids.forEach((id, i) => { const q = questions.find((x) => x.id === id); if (q) q.sort = i * 10; });
    },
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
      const ev: EventRecord = { place: "", isTest: false, ...input, id: nextId(), createdAt: new Date() };
      events.push(ev);
      return ev;
    },
    async list({ excludeDemo }) {
      return events.filter((e) => !excludeDemo || realEvent(e))
        .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id).map((e) => ({ ...e }));
    },
    async update(id, patch) {
      const e = events.find((x) => x.id === id);
      if (!e) return null;
      Object.assign(e, patch);
      return { ...e };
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
      const p: StoredParticipant = { id: nextId(), code, consent: input.consent, ...input.attributes, name: input.attributes.name ?? null, isTest: false, createdAt: new Date() };
      participants.push(p);
      attendances.push(newAttendance(input.eventId, p.id, input.moodBefore));
      answers.push(...input.answers.map((a) => ({ participantId: p.id, ...a, createdAt: new Date() })));
      return { id: p.id, code: p.code, name: p.name };
    },
    async list({ excludeDemo }) {
      return participants.filter((p) => !excludeDemo || realPerson(p))
        .sort((a, b) => a.code.localeCompare(b.code)).map(participantRow);
    },
    async setIsTest(code, isTest) {
      const p = participants.find((x) => x.code === code);
      if (!p) return null;
      p.isTest = isTest;
      return participantRow(p);
    },
    async setAttributes(code, patch) {
      const p = participants.find((x) => x.code === code && x.consent);
      if (!p) return null;
      if (patch.town !== undefined) p.town = patch.town;
      if (patch.club !== undefined) p.club = patch.club;
      return participantRow(p);
    },
  };

  const attendanceRepo: AttendanceRepository = {
    async checkIn(eventId, participantId, moodBefore) {
      if (attendances.some((a) => a.eventId === eventId && a.participantId === participantId)) return false;
      attendances.push(newAttendance(eventId, participantId, moodBefore));
      return true;
    },
    async checkOut(eventId, participantId, out) {
      const a = attendances.find((x) => x.eventId === eventId && x.participantId === participantId);
      if (!a) return false;
      a.checkedOutAt = out.at;
      a.moodAfter = out.moodAfter;
      return true;
    },
    async countByEvent() {
      const counts = new Map<number, number>();
      for (const a of attendances) counts.set(a.eventId, (counts.get(a.eventId) ?? 0) + 1);
      return counts;
    },
    async listByEvent(eventId) {
      return attendances.filter((a) => a.eventId === eventId)
        .sort((a, b) => a.checkedInAt.getTime() - b.checkedInAt.getTime())
        .map((a) => {
          const p = participants.find((x) => x.id === a.participantId)!;
          return { id: a.id, role: a.role, checkedInAt: a.checkedInAt, checkedOutAt: a.checkedOutAt, moodBefore: a.moodBefore, moodAfter: a.moodAfter, code: p.code, ageGroup: p.ageGroup ?? null, gender: p.gender ?? null, town: p.town ?? null, club: p.club ?? null };
        });
    },
    async setRole(id, role) {
      const a = attendances.find((x) => x.id === id);
      if (!a) return null;
      a.role = role;
      return { ...a };
    },
    async delete(id) {
      const i = attendances.findIndex((x) => x.id === id);
      if (i >= 0) attendances.splice(i, 1);
    },
    async list({ excludeDemo }) {
      return attendances.filter((a) => !excludeDemo || (isRealEventId(a.eventId) && isRealPersonId(a.participantId)))
        .sort((a, b) => a.id - b.id).map((a) => ({ ...a }));
    },
    async exportRows(filter) {
      return (await attendanceRepo.list(filter)).map((a) => {
        const e = events.find((x) => x.id === a.eventId)!;
        const p = participants.find((x) => x.id === a.participantId)!;
        return { date: e.date, kind: e.kind, code: p.code, role: a.role, checkedInAt: a.checkedInAt, checkedOutAt: a.checkedOutAt, moodBefore: a.moodBefore, moodAfter: a.moodAfter };
      }).sort((a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code));
    },
  };

  const answerRepo: AnswerRepository = {
    async list({ excludeDemo }) {
      return answers.filter((a) => !excludeDemo || isRealPersonId(a.participantId))
        .map(({ participantId, questionId, value }) => ({ participantId, questionId, value }));
    },
    async exportRows({ excludeDemo }) {
      return answers.filter((a) => !excludeDemo || isRealPersonId(a.participantId)).map((a) => {
        const p = participants.find((x) => x.id === a.participantId)!;
        const q = questions.find((x) => x.id === a.questionId)!;
        return { code: p.code, question: q.title, value: a.value, answeredAt: a.createdAt, sort: q.sort };
      }).sort((a, b) => a.code.localeCompare(b.code) || a.sort - b.sort).map(({ sort: _, ...row }) => row);
    },
  };

  const demoRepo: DemoRepository = {
    async exists() { return events.some((e) => e.place === DEMO_PLACE); },
    async insert(demo, makeCode) {
      const evs = await Promise.all(demo.events.map((e) => eventRepo.create(e)));
      let last = participants.map((p) => p.code).sort().at(-1) ?? null;
      const ps = demo.people.map((attrs) => {
        last = makeCode(last);
        if (participants.some((p) => p.code === last)) throw new Error(`duplicate code ${last}`);
        const p: StoredParticipant = { id: nextId(), code: last, consent: true, ...attrs, name: attrs.name ?? null, isTest: false, createdAt: new Date() };
        participants.push(p);
        return p;
      });
      for (const a of demo.attendances) {
        attendances.push({ ...newAttendance(evs[a.event].id, ps[a.person].id, a.moodBefore), role: a.role, moodAfter: a.moodAfter, checkedOutAt: a.checkedOutAt });
      }
    },
    async remove() {
      const evIds = new Set(events.filter((e) => e.place === DEMO_PLACE).map((e) => e.id));
      const pIds = new Set(participants.filter((p) => (p.name ?? "").startsWith(DEMO_NAME_PREFIX)).map((p) => p.id));
      const keep = <T>(arr: T[], ok: (x: T) => boolean) => arr.splice(0, arr.length, ...arr.filter(ok));
      keep(events, (e) => !evIds.has(e.id));
      keep(participants, (p) => !pIds.has(p.id));
      keep(attendances, (a) => !evIds.has(a.eventId) && !pIds.has(a.participantId));
      keep(answers, (a) => !pIds.has(a.participantId));
    },
  };

  const importRepo: ImportRepository = {
    async save(input, makeCode) {
      const imp: ImportRecord = { id: nextId(), fileName: input.fileName, admin: input.admin, kind: "records", events: 0, participants: 0, attendances: 0, responses: 0, createdAt: new Date() };
      const evIds = input.events.map((e) => {
        const ev: EventRecord = { place: "", isTest: false, ...e, id: nextId() };
        events.push(ev);
        importOf.events.set(ev.id, imp.id);
        return ev.id;
      });
      let last = participants.map((p) => p.code).sort().at(-1) ?? null;
      const pIds = input.people.map((p) => {
        last = makeCode(last);
        if (participants.some((x) => x.code === last)) throw new Error(`duplicate code ${last}`);
        if (p.externalId && participants.some((x) => x.externalId === p.externalId)) throw new Error(`duplicate external id ${p.externalId}`);
        const row: StoredParticipant = { id: nextId(), code: last, externalId: p.externalId, consent: p.consent, ...p.attributes, name: p.attributes.name ?? null, isTest: false, createdAt: p.createdAt };
        participants.push(row);
        importOf.participants.set(row.id, imp.id);
        return row.id;
      });
      const resolve = (ref: { id: number } | { newIndex: number }, created: number[]) => ("id" in ref ? ref.id : created[ref.newIndex]);
      let inserted = 0;
      for (const a of input.attendances) {
        const eventId = resolve(a.event, evIds);
        const participantId = resolve(a.person, pIds);
        if (attendances.some((x) => x.eventId === eventId && x.participantId === participantId)) continue;
        const row: StoredAttendance = { id: nextId(), eventId, participantId, role: a.role, checkedInAt: a.checkedInAt, checkedOutAt: null, moodBefore: a.moodBefore, moodAfter: a.moodAfter };
        attendances.push(row);
        importOf.attendances.set(row.id, imp.id);
        inserted++;
      }
      Object.assign(imp, { events: evIds.length, participants: pIds.length, attendances: inserted });
      imports.push(imp);
      return { ...imp, alreadyThere: input.attendances.length - inserted };
    },
    async saveSurvey(input, makeCode) {
      const imp: ImportRecord = { id: nextId(), fileName: input.fileName, admin: input.admin, kind: "survey", events: 0, participants: 0, attendances: 0, responses: 0, createdAt: new Date() };
      const evIds = input.events.map((e) => {
        const ev: EventRecord = { place: "", isTest: false, ...e, id: nextId() };
        events.push(ev);
        importOf.events.set(ev.id, imp.id);
        return ev.id;
      });
      let last = participants.map((p) => p.code).sort().at(-1) ?? null;
      const pIds = input.people.map((p) => {
        last = makeCode(last);
        if (participants.some((x) => x.code === last)) throw new Error(`duplicate code ${last}`);
        const row: StoredParticipant = { id: nextId(), code: last, consent: true, ...p.attributes, name: p.attributes.name ?? null, isTest: false, createdAt: p.createdAt };
        participants.push(row);
        importOf.participants.set(row.id, imp.id);
        return row.id;
      });
      const resolve = (ref: { id: number } | { newIndex: number }, created: number[]) => ("id" in ref ? ref.id : created[ref.newIndex]);
      let inserted = 0;
      for (const a of input.attendances) {
        const eventId = resolve(a.event, evIds);
        const participantId = resolve(a.person, pIds);
        if (attendances.some((x) => x.eventId === eventId && x.participantId === participantId)) continue;
        const row: StoredAttendance = { ...newAttendance(eventId, participantId, null), checkedInAt: a.checkedInAt };
        attendances.push(row);
        importOf.attendances.set(row.id, imp.id);
        inserted++;
      }
      // 空欄だけ埋める（保存するときに空欄でなくなっていれば埋めない）
      let filled = 0;
      const fill = (r: NewSurveyResponse) => {
        const done: Record<string, string> = {};
        if (!r.person || !("id" in r.person)) return done;
        const p = participants.find((x) => x.id === (r.person as { id: number }).id);
        for (const [k, v] of Object.entries(r.filled)) {
          const key = k as keyof typeof r.filled;
          if (p && v != null && p[key] == null) { p[key] = v; done[k] = v; filled++; }
        }
        return done;
      };
      for (const r of input.responses) {
        const { event, person, filled: _f, ...answers } = r;
        surveyResponses.push({
          ...answers, id: nextId(), importId: imp.id, eventId: resolve(event, evIds), participantId: person ? resolve(person, pIds) : null,
          filled: fill(r), createdAt: new Date(),
        });
      }
      Object.assign(imp, { events: evIds.length, participants: pIds.length, attendances: inserted, responses: input.responses.length });
      imports.push(imp);
      return { ...imp, alreadyThere: input.attendances.length - inserted, filled };
    },
    async list() { return [...imports].sort((a, b) => b.id - a.id).map((i) => ({ ...i })); },
    async undo(id) {
      if (!imports.some((i) => i.id === id)) return false;
      const keep = <T>(arr: T[], ok: (x: T) => boolean) => arr.splice(0, arr.length, ...arr.filter(ok));
      // アンケートの回答が埋めた項目を、今も同じ値なら空欄に戻す
      for (const r of surveyResponses.filter((x) => x.importId === id)) {
        const p = participants.find((x) => x.id === r.participantId);
        for (const [k, v] of Object.entries(r.filled)) {
          const key = k as "gender" | "ageGroup" | "livingAlone" | "mobility" | "club";
          if (p && p[key] === v) p[key] = null;
        }
      }
      keep(surveyResponses, (r) => r.importId !== id);
      keep(attendances, (a) => importOf.attendances.get(a.id) !== id);
      keep(events, (e) => importOf.events.get(e.id) !== id || attendances.some((a) => a.eventId === e.id));
      keep(participants, (p) => importOf.participants.get(p.id) !== id || attendances.some((a) => a.participantId === p.id));
      keep(answers, (a) => participants.some((p) => p.id === a.participantId));
      // 残った記録の印は消える（Drizzle では on delete set null）
      for (const m of Object.values(importOf)) for (const [k, v] of m) if (v === id) m.delete(k);
      keep(imports, (i) => i.id !== id);
      // 消えた人・会を指す回答は空になる（Drizzle では on delete set null）
      for (const r of surveyResponses) {
        if (r.participantId !== null && !participants.some((p) => p.id === r.participantId)) r.participantId = null;
        if (r.eventId !== null && !events.some((e) => e.id === r.eventId)) r.eventId = null;
      }
      return true;
    },
  };

  const surveyResponseRepo: SurveyResponseRepository = {
    async list() {
      return [...surveyResponses]
        .sort((a, b) => a.surveyedOn.localeCompare(b.surveyedOn) || (a.sourceRef ?? "").localeCompare(b.sourceRef ?? "") || a.id - b.id)
        .map(({ name: _n, ...r }) => ({ ...r, reasons: r.reasons ? [...r.reasons] : null, issues: [...r.issues], filled: { ...r.filled } }));
    },
  };

  return {
    // テストで中身を確かめるための生データ
    data: { settings, options, questions, events, clubActivities, participants, attendances, answers, imports, surveyResponses },
    repos: {
      settings: settingRepo,
      options: optionRepo,
      questions: questionRepo,
      events: eventRepo,
      clubActivities: clubActivityRepo,
      participants: participantRepo,
      attendances: attendanceRepo,
      answers: answerRepo,
      demo: demoRepo,
      imports: importRepo,
      surveyResponses: surveyResponseRepo,
    },
  };
}

// 合言葉のハッシュの fake（中身が分かる形で保存する）
export const fakePasscodes: Passcodes = {
  hash: (p) => `hashed:${p}`,
  verify: (p, stored) => stored === `hashed:${p}`,
};
