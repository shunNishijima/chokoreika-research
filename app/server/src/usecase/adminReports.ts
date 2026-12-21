// 管理の集計系（/api/admin の demo・dashboard・report・export）。
// 参加者の全列（名前を含む）は集計の関数に渡すだけで、返す値・CSV には出さない（#4）。
import { toCSV } from "../domain/csv.js";
import { tokyoDate } from "../domain/dates.js";
import { DEMO_CLUBS, DEMO_PLACE, generateDemo } from "../domain/demo.js";
import { buildDashboard, nextCode, type Range } from "../domain/metrics.js";
import { buildReport } from "../domain/report.js";
import type {
  AnswerRepository, AttendanceRepository, DemoFilter, DemoRepository, EventRepository, OptionRepository, ParticipantRepository, QuestionRepository, SurveyResponseRepository,
} from "./ports.js";
import type { SurveyUsecases } from "./survey.js";
import { loadSurveyRows } from "./surveyResponses.js";

// CSV 出力で出す列（許可リスト。参加者の名前の列はどれにも入れない）
export const CSV_COLUMNS = {
  "participants.csv": ["code", "externalId", "consent", "ageGroup", "gender", "town", "club", "trigger", "livingAlone", "mobility", "birthYear", "createdAt"],
  "attendances.csv": ["date", "kind", "code", "role", "checkedInAt", "checkedOutAt", "moodBefore", "moodAfter"],
  "answers.csv": ["code", "question", "value", "answeredAt"],
  "events.csv": ["id", "date", "kind", "place", "host", "nextDate"],
  // 紙アンケートの回答（1行 = 1回答。名前は含めない。参加者ID と記録上の参加回数つき）
  "survey_responses.csv": [
    "surveyedOn", "sc", "activity", "eventDate", "eventKind", "eventHost", "code", "link", "visitCount", "reasons", "reasonOther", "minutes", "mobilityToday", "mobilityUsual",
    "age", "ageNote", "gender", "town", "chome", "living", "memberStatus", "clubRaw", "club", "outing", "sourceRef", "reviewNote", "issues", "filled", "needsReview",
    "attendanceTotal", "attendanceLast365", "firstAttendance",
  ],
} as const;
export type CsvName = keyof typeof CSV_COLUMNS;
const isCsvName = (name: string): name is CsvName => Object.hasOwn(CSV_COLUMNS, name);

// 外部に出す資料で隠す少人数の区分（この人数未満）
export const SMALL_GROUP = 5;
// 集計の範囲。hideSmall なら SMALL_GROUP 人未満の区分を隠す
export type ReportQuery = DemoFilter & Omit<Range, "suppressBelow"> & { hideSmall: boolean };

export type AdminReportsDeps = {
  events: EventRepository;
  participants: ParticipantRepository;
  attendances: AttendanceRepository;
  questions: QuestionRepository;
  answers: AnswerRepository;
  demo: DemoRepository;
  options: OptionRepository;
  surveyResponses: SurveyResponseRepository;
  survey: SurveyUsecases;
  // 会の受付トークンを作る（実装は infra/crypto.ts の randomToken）
  newToken: () => string;
  now: () => Date;
};
export type AdminReportsUsecases = ReturnType<typeof createAdminReportsUsecases>;

export function createAdminReportsUsecases(deps: AdminReportsDeps) {
  const { events, participants, attendances, questions, answers, demo, options, survey, newToken, now } = deps;

  // ---------- デモデータ（ダッシュボードの見た目を確かめるためのモック。目印付きで入れ、まとめて消せる） ----------
  function demoPresent() {
    return demo.exists();
  }

  async function addDemo() {
    if (await demo.exists()) return { created: false as const };
    const d = generateDemo(tokyoDate(now()));
    const checkedOutAt = now();
    await demo.insert({
      events: d.events.map((e) => ({ ...e, place: DEMO_PLACE, kioskToken: newToken() })),
      people: d.people,
      attendances: d.attendances.map((a) => ({ ...a, checkedOutAt })),
    }, nextCode);
    for (const club of DEMO_CLUBS) await options.addClub(club);
    return { created: true as const, participants: d.people.length, events: d.events.length, attendances: d.attendances.length };
  }

  function removeDemo() {
    return demo.remove();
  }

  // ---------- ダッシュボード・報告書 ----------
  // 会・参加者・出席を、excludeDemo ならデモ・テストの記録を除いて読む
  async function dataset(filter: DemoFilter) {
    const [evs, ps, as] = await Promise.all([events.list(filter), participants.list(filter), attendances.list(filter)]);
    // 同じ日の会などの並びが変わらないよう、作った順（ID の昇順）にそろえて集計の関数に渡す
    const byId = <T extends { id: number }>(a: T, b: T) => a.id - b.id;
    return { events: evs.sort(byId), participants: ps.sort(byId), attendances: as };
  }
  const rangeOf = ({ from, to, kind, host, hideSmall }: ReportQuery): Range => ({ from, to, kind, host, suppressBelow: hideSmall ? SMALL_GROUP : undefined });

  async function dashboard(q: ReportQuery) {
    const data = await dataset(q);
    await survey.ensureBuiltinQuestions();
    const customQuestions = (await questions.list()).filter((x) => !x.builtin).map(({ id, title, type, options }) => ({ id, title, type, options }));
    return buildDashboard({ ...data, customQuestions, answers: await answers.list(q) }, rangeOf(q));
  }

  // 報告書（行政・協賛企業向け）。基準日は今日（Asia/Tokyo）
  async function report(q: ReportQuery) {
    const data = await dataset(q);
    const range = rangeOf(q);
    return {
      dashboard: buildDashboard(data, range),
      report: buildReport(data, { ...range, asOf: tokyoDate(now()) }),
    };
  }

  // ---------- CSV ----------
  async function csvRows(name: CsvName, filter: DemoFilter): Promise<Record<string, unknown>[]> {
    switch (name) {
      case "participants.csv": return participants.list(filter);
      case "attendances.csv": return attendances.exportRows(filter);
      case "answers.csv": return answers.exportRows(filter); // 追加した質問への回答（名前は含めない）
      case "events.csv": return (await events.list(filter)).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
      case "survey_responses.csv": return (await loadSurveyRows(deps, filter)).map(({ event, attendance, reasons, issues, filled, ...r }) => ({
        ...r, eventDate: event?.date, eventKind: event?.kind, eventHost: event?.host, reasons: reasons?.join("・"), issues: issues.join(" / "),
        filled: Object.entries(filled).map(([k, v]) => `${k}=${v}`).join(" / "), attendanceTotal: attendance?.total, attendanceLast365: attendance?.last365, firstAttendance: attendance?.first,
      }));
    }
  }

  // ない名前は null
  async function exportCsv(name: string, filter: DemoFilter) {
    if (!isCsvName(name)) return null;
    return toCSV(await csvRows(name, filter), CSV_COLUMNS[name]);
  }

  return { demoPresent, addDemo, removeDemo, dashboard, report, exportCsv };
}
