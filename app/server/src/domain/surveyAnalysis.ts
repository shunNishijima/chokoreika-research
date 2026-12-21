// 紙アンケートの回答の一覧と区分ごとの分析（純粋関数）。回答につながった人の出席の記録から参加回数を数える。
// 名前はここに渡さない（回答の名前は人につなぐためだけに使い、管理画面・管理 API には出さない）。
import { reviewNoteUnresolved, SURVEY_REASONS, type SurveyAnswers, type SurveyLink } from "./surveyImport.js";

// survey_responses の1行（名前を除く）
export type StoredSurveyResponse = SurveyAnswers & {
  id: number;
  participantId: number | null;
  eventId: number | null;
  surveyedOn: string;
  link: string;
  issues: string[];
  filled: Record<string, string>;
};
export type SurveyRecords = {
  events: { id: number; date: string; kind: string; host: string }[];
  participants: { id: number; code: string }[];
  attendances: { eventId: number; participantId: number }[];
};
export type SurveyListRow = Omit<StoredSurveyResponse, "participantId" | "eventId" | "link"> & {
  event: { date: string; kind: string; host: string } | null;
  // つながった人の参加者ID
  code: string | null;
  link: SurveyLink;
  // 要確認: 取り込みのメモがあるか、確認事項に未解決の点がある（確認事項の文はそのまま reviewNote で出す）
  needsReview: boolean;
  // 記録上の参加回数（つながった人だけ）: 全期間・実施日を含む365日・最初に出席した会の日付
  attendance: { total: number; last365: number; first: string | null } | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const daysBefore = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) - days * DAY_MS).toISOString().slice(0, 10);

export function buildSurveyRows(responses: StoredSurveyResponse[], data: SurveyRecords): SurveyListRow[] {
  const evById = new Map(data.events.map((e) => [e.id, e]));
  const codeById = new Map(data.participants.map((p) => [p.id, p.code]));
  const datesBy = new Map<number, string[]>();
  for (const a of data.attendances) {
    const e = evById.get(a.eventId);
    if (e) datesBy.set(a.participantId, [...(datesBy.get(a.participantId) ?? []), e.date]);
  }
  return responses.map(({ participantId, eventId, link, ...r }) => {
    const ev = eventId !== null ? evById.get(eventId) : undefined;
    const linked = participantId !== null && codeById.has(participantId);
    const dates = linked ? (datesBy.get(participantId!) ?? []).sort() : [];
    const from = daysBefore(r.surveyedOn, 365);
    return {
      ...r,
      event: ev ? { date: ev.date, kind: ev.kind, host: ev.host } : null,
      code: linked ? codeById.get(participantId!)! : null,
      // つないだ人があとで消えたときは「つなげていない」
      link: (linked ? link : link === "anonymous" ? "anonymous" : "unlinked") as SurveyLink,
      needsReview: reviewNoteUnresolved(r.reviewNote) || r.issues.length > 0,
      attendance: linked ? { total: dates.length, last365: dates.filter((d) => d > from && d <= r.surveyedOn).length, first: dates[0] ?? null } : null,
    };
  });
}

const NONE = "未回答";
const UNKNOWN = "不明";
// 自己申告の参加回数（問2）の内訳の並び
export const VISIT_LABELS = ["初めて", "2～3回目", "4回目以上", NONE] as const;

const ageBand = (age: number | null) => (age === null ? UNKNOWN : age <= 74 ? "〜74歳" : age <= 84 ? "75〜84歳" : "85歳〜");
const minutesBand = (m: number | null) => (m === null ? UNKNOWN : m <= 10 ? "〜10分" : m <= 20 ? "11〜20分" : "21分〜");
const asIs = (v: string | null) => [v ?? NONE];

// 区分（順: 決まった選択肢 → それ以外（書いたとおり）→ 未回答・不明）
const DIMENSIONS: { key: string; title: string; order: readonly string[]; of: (r: SurveyListRow) => string[] }[] = [
  { key: "living", title: "暮らしの様子", order: ["ひとり暮らし", "家族などと一緒に暮らしている"], of: (r) => asIs(r.living) },
  { key: "age", title: "年齢", order: ["〜74歳", "75〜84歳", "85歳〜"], of: (r) => [ageBand(r.age)] },
  { key: "outing", title: "外出頻度", order: ["ほぼ毎日", "週に3～4日", "週に1～2日", "ほとんどしない"], of: (r) => asIs(r.outing) },
  { key: "memberStatus", title: "会員区分", order: ["会員", "非会員", "不明"], of: (r) => asIs(r.memberStatus) },
  { key: "mobilityToday", title: "当日の移動手段", order: ["徒歩", "自転車"], of: (r) => asIs(r.mobilityToday) },
  { key: "gender", title: "性別", order: ["男性", "女性", "答えない"], of: (r) => asIs(r.gender) },
  { key: "minutes", title: "会場までの時間", order: ["〜10分", "11〜20分", "21分〜"], of: (r) => [minutesBand(r.minutes)] },
  { key: "visitCount", title: "参加回数（自己申告）", order: ["初めて", "2～3回目", "4回目以上"], of: (r) => asIs(r.visitCount) },
  // 複数回答: 選んだ理由ごとに数える
  { key: "reasons", title: "参加理由（複数回答）", order: SURVEY_REASONS, of: (r) => (r.reasons?.length ? r.reasons : [NONE]) },
];

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : null);

export type SurveyCell = {
  label: string;
  responses: number;
  // 人につながった回答の数
  linked: number;
  // つながった回答の、記録上の参加回数の平均（全期間・実施日までの365日）。つながった回答がなければ null
  avgTotal: number | null;
  avg365: number | null;
  // 自己申告の参加回数の内訳（VISIT_LABELS の順。ほかの書き方は未回答に入れる）
  selfReported: number[];
};

export function analyzeSurvey(rows: SurveyListRow[]) {
  const linkedRows = rows.filter((r) => r.attendance);
  const summary = {
    responses: rows.length,
    named: rows.filter((r) => r.link !== "anonymous").length,
    anonymous: rows.filter((r) => r.link === "anonymous").length,
    linked: linkedRows.length,
    people: new Set(linkedRows.map((r) => r.code)).size,
    needsReview: rows.filter((r) => r.needsReview).length,
  };
  const dimensions = DIMENSIONS.map(({ key, title, order, of }) => {
    const groups = new Map<string, SurveyListRow[]>();
    for (const r of rows) for (const label of of(r)) groups.set(label, [...(groups.get(label) ?? []), r]);
    const rank = (l: string) => (order.includes(l) ? order.indexOf(l) : l === NONE || l === UNKNOWN ? order.length + 1 : order.length);
    const labels = [...groups.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "ja"));
    const cells: SurveyCell[] = labels.map((label) => {
      const g = groups.get(label)!;
      const att = g.flatMap((r) => (r.attendance ? [r.attendance] : []));
      const visit = (r: SurveyListRow) => { const i = VISIT_LABELS.indexOf(r.visitCount as (typeof VISIT_LABELS)[number]); return i < 0 ? VISIT_LABELS.length - 1 : i; };
      const selfReported = VISIT_LABELS.map((_, i) => g.filter((r) => visit(r) === i).length);
      return { label, responses: g.length, linked: att.length, avgTotal: avg(att.map((a) => a.total)), avg365: avg(att.map((a) => a.last365)), selfReported };
    });
    return { key, title, rows: cells };
  });
  return { summary, dimensions, visitLabels: [...VISIT_LABELS] };
}
