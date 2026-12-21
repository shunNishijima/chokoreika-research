// 紙アンケートの回答（/api/admin の survey-import・survey-responses・survey-analysis）。
// 表は画面で読んで送られてくる。確認（dryRun）は数と行ごとの結果を返すだけで、何も保存しない。実施日の直すところが1件でもあれば取り込まない。
// 返す値に名前は含めない（#4）。取り消しは adminImport の undoImport（取り込みの履歴）で行う。
import { tokyoDate } from "../domain/dates.js";
import { importedAt, type RowError } from "../domain/importer.js";
import { nextCode } from "../domain/metrics.js";
import { analyzeSurvey, buildSurveyRows, type SurveyListRow } from "../domain/surveyAnalysis.js";
import { FILL_FIELDS, parseSurveyTable, planSurveyImport, reviewNoteUnresolved, type FillField, type SurveyLink } from "../domain/surveyImport.js";
import type {
  AttendanceRepository, DemoFilter, EventRepository, ImportRecord, ImportRepository, NewSurveyImport, OptionRepository, ParticipantRepository, SurveyResponseRepository,
} from "./ports.js";

// 返す直すところの上限（件数は errorCount で全部返す）
export const MAX_ERRORS = 200;

export type SurveyResponsesDeps = {
  events: EventRepository;
  participants: ParticipantRepository;
  attendances: AttendanceRepository;
  options: OptionRepository;
  imports: ImportRepository;
  surveyResponses: SurveyResponseRepository;
  // 会の受付トークンを作る（実装は infra/crypto.ts の randomToken）
  newToken: () => string;
  now: () => Date;
};
export type SurveyResponsesUsecases = ReturnType<typeof createSurveyResponsesUsecases>;

export type SurveyImportInput = { fileName: string; table: string[][]; dryRun: boolean; admin: string };
export type SurveyImportSummary = {
  rows: number;
  errorCount: number;
  errors: RowError[];
  unknownColumns: string[];
  responses: number;
  // 登録済みの人につながる回答の数
  linkedExisting: number;
  // 新しく登録する人数
  newPeople: number;
  anonymous: number;
  // 名前はあるがつなげない回答（同じ名前が複数・名前が要確認）
  unlinked: number;
  attendances: number;
  alreadyThere: number;
  events: { date: string; kind: string; host: string; existing: boolean; responses: number }[];
  // 登録済みの人の空欄に埋める項目の数と人数
  filled: number;
  filledPeople: number;
  // 「登録と違う」がある回答の数
  conflicts: number;
  needsReview: number;
  // 同じ回答日・原票参照の回答がすでにある数
  sameAsBefore: number;
  // 行ごとの結果（名前なし）
  rowsDetail: {
    line: number; surveyedOn: string; sc: string | null; link: SurveyLink; code: string | null;
    attendance: "add" | "already" | "none"; filled: string[]; issues: string[]; reviewNote: string | null;
  }[];
};
export type SurveyImportResult = Pick<ImportRecord, "id" | "events" | "participants" | "attendances" | "responses"> & { alreadyThere: number; filled: number };
export type SurveyImportOutcome =
  | { status: "missing-date"; unknownColumns: string[] }
  | { status: "no-rows" }
  | { status: "checked"; summary: SurveyImportSummary }
  | { status: "has-errors"; summary: SurveyImportSummary }
  | { status: "imported"; summary: SurveyImportSummary; imported: SurveyImportResult };

// 回答の一覧（記録上の参加回数つき）。出席は filter（?demo=0）に従って数える
export async function loadSurveyRows(deps: Pick<SurveyResponsesDeps, "events" | "participants" | "attendances" | "surveyResponses">, filter: DemoFilter): Promise<SurveyListRow[]> {
  const [responses, evs, ps, as] = await Promise.all([
    deps.surveyResponses.list(), deps.events.list({ excludeDemo: false }), deps.participants.list({ excludeDemo: false }), deps.attendances.list(filter),
  ]);
  return buildSurveyRows(
    responses.map(({ importId: _i, createdAt: _c, ...r }) => r),
    { events: evs, participants: ps.map(({ id, code }) => ({ id, code })), attendances: as },
  );
}

export function createSurveyResponsesUsecases(deps: SurveyResponsesDeps) {
  const { events, participants, attendances, options, imports, surveyResponses, newToken, now } = deps;

  async function importSurvey({ fileName, table, dryRun, admin }: SurveyImportInput): Promise<SurveyImportOutcome> {
    const parsed = parseSurveyTable(table, tokyoDate(now()));
    if (parsed.missingDate) return { status: "missing-date", unknownColumns: parsed.unknownColumns };
    if (!parsed.rows.length && !parsed.errors.length) return { status: "no-rows" };

    // つなぐ先はデモ・テストでない会と人だけ
    const [evs, ps, as, lists, previous] = await Promise.all([
      events.list({ excludeDemo: true }), participants.list({ excludeDemo: true }), attendances.list({ excludeDemo: false }), options.lists(), surveyResponses.list(),
    ]);
    const plan = planSurveyImport(parsed.rows, {
      events: evs.map(({ id, date, kind, host }) => ({ id, date, kind, host })),
      participants: ps.map(({ id, code, name, birthYear, gender, ageGroup, livingAlone, mobility, club }) => ({ id, code, name, birthYear, gender, ageGroup, livingAlone, mobility, club })),
      knownClubs: [...new Set([...lists.club, ...evs.map((e) => e.host).filter(Boolean)])],
      attendances: as.map(({ eventId, participantId }) => ({ eventId, participantId })),
      previous: previous.map(({ surveyedOn, sourceRef }) => ({ surveyedOn, sourceRef })),
    });
    const errors = parsed.errors;
    const fills = plan.responses.filter((r) => Object.keys(r.filled).length);
    const summary: SurveyImportSummary = {
      rows: parsed.rows.length + errors.length,
      errorCount: errors.length,
      errors: errors.slice(0, MAX_ERRORS),
      unknownColumns: parsed.unknownColumns,
      responses: plan.responses.length,
      linkedExisting: plan.responses.filter((r) => r.link === "existing").length,
      newPeople: plan.newPeople.length,
      anonymous: plan.responses.filter((r) => r.link === "anonymous").length,
      unlinked: plan.responses.filter((r) => r.link === "unlinked").length,
      attendances: plan.attendances.length,
      alreadyThere: plan.responses.filter((r) => r.attendance === "already").length,
      events: plan.events.map((e) => ({ date: e.date, kind: e.kind, host: e.host, existing: e.existingId !== null, responses: e.responses })),
      filled: fills.reduce((n, r) => n + Object.keys(r.filled).length, 0),
      filledPeople: new Set(fills.map((r) => r.code)).size,
      conflicts: plan.responses.filter((r) => r.issues.some((i) => i.startsWith("登録と違う"))).length,
      needsReview: plan.responses.filter((r) => reviewNoteUnresolved(r.row.reviewNote) || r.issues.length).length,
      sameAsBefore: plan.sameAsBefore,
      rowsDetail: plan.responses.map((r) => ({
        line: r.line, surveyedOn: r.row.surveyedOn, sc: r.row.sc, link: r.link, code: r.code, attendance: r.attendance,
        filled: (Object.keys(r.filled) as FillField[]).map((f) => FILL_FIELDS[f]), issues: r.issues, reviewNote: r.row.reviewNote,
      })),
    };
    if (errors.length) return { status: "has-errors", summary };
    if (dryRun) return { status: "checked", summary };

    // 作る会の添字（既にある会は ID で指す）
    const newEvents = plan.events.filter((e) => e.existingId === null);
    const eventRef = new Map(plan.events.map((e) => [e.key, e.existingId !== null ? { id: e.existingId } : { newIndex: newEvents.indexOf(e) }]));
    const input: NewSurveyImport = {
      fileName,
      admin,
      events: newEvents.map((e) => ({ date: e.date, kind: e.kind, host: e.host, place: "", nextDate: null, kioskToken: newToken(), createdAt: importedAt(e.date) })),
      people: plan.newPeople.map((p) => ({ attributes: { name: p.name, ...p.attrs }, createdAt: importedAt(p.firstDate) })),
      attendances: plan.attendances.map((a) => ({ event: eventRef.get(a.eventKey)!, person: a.person, checkedInAt: importedAt(a.date) })),
      responses: plan.responses.map(({ row: { line: _l, notes: _n, surveyedOn, name, ...answers }, eventKey, person, link, issues, filled }) => ({
        ...answers, surveyedOn, name, link, event: eventRef.get(eventKey)!, person, issues, filled,
      })),
    };
    const saved = await imports.saveSurvey(input, nextCode);
    return {
      status: "imported",
      summary,
      imported: { id: saved.id, events: saved.events, participants: saved.participants, attendances: saved.attendances, responses: saved.responses, alreadyThere: summary.alreadyThere + saved.alreadyThere, filled: saved.filled },
    };
  }

  function listResponses(filter: DemoFilter) {
    return loadSurveyRows(deps, filter);
  }

  async function analyzeResponses(filter: DemoFilter) {
    return analyzeSurvey(await loadSurveyRows(deps, filter));
  }

  return { importSurvey, listResponses, analyzeResponses };
}
