// アンケート分析タブの純粋ロジック（表示の整形）。画面は SurveyAnalysis.tsx（ファイル名の大文字・小文字だけが違うと Windows でぶつかるので surveyView.ts）。名前は API が返さないので扱わない。

export type SurveyLink = "existing" | "new" | "anonymous" | "unlinked";
export const LINK_LABEL: Record<SurveyLink, string> = { existing: "登録済みの人", new: "新しく登録", anonymous: "無記名", unlinked: "つなげていない" };

// 取り込むシート: 「回答データ」があればそれ、なければ最初
export function surveySheetIndex(sheets: { name: string }[]): number {
  return Math.max(0, sheets.findIndex((s) => s.name === "回答データ"));
}

export function linkText(r: { link: SurveyLink; code: string | null }): string {
  const label = LINK_LABEL[r.link] ?? r.link;
  return r.code && (r.link === "existing" || r.link === "new") ? `${label}（${r.code}）` : label;
}

// 空欄を埋めた参加者の項目の表示名
export const FILL_LABEL: Record<string, string> = { gender: "性別", ageGroup: "年代", livingAlone: "一人暮らし", mobility: "来かた", club: "老人会" };

export const avgText = (n: number | null) => (n === null ? "—" : `${n.toFixed(1)}回`);

export function attendanceText(a: { total: number; last365: number; first: string | null } | null): string {
  if (!a) return "—";
  return `${a.total}回（1年 ${a.last365}回）${a.first ? `・初 ${a.first}` : ""}`;
}

export function keyAnswers(r: { living: string | null; age: number | null; ageNote: string | null; outing: string | null; mobilityToday: string | null; minutes: number | null }): string {
  return [r.living, r.age !== null ? `${r.age}歳` : r.ageNote, r.outing, r.mobilityToday, r.minutes !== null ? `${r.minutes}分` : null].filter(Boolean).join("・");
}

// POST /api/admin/survey-import の結果（名前は含まない）
export type SurveyImportSummary = {
  rows: number; errorCount: number; errors: { line: number; message: string }[]; unknownColumns: string[];
  responses: number; linkedExisting: number; newPeople: number; anonymous: number; unlinked: number;
  attendances: number; alreadyThere: number;
  events: { date: string; kind: string; host: string; existing: boolean; responses: number }[];
  filled: number; filledPeople: number; conflicts: number; needsReview: number; sameAsBefore: number;
  rowsDetail: { line: number; surveyedOn: string; sc: string | null; link: SurveyLink; code: string | null; attendance: "add" | "already" | "none"; filled: string[]; issues: string[]; reviewNote: string | null }[];
  imported?: { id: number; events: number; participants: number; attendances: number; alreadyThere: number; responses: number; filled: number };
  error?: string;
};

// GET /api/admin/survey-responses の行
export type SurveyResponseRow = {
  id: number; surveyedOn: string; sc: string | null; activity: string | null; event: { date: string; kind: string; host: string } | null;
  code: string | null; link: SurveyLink; visitCount: string | null; reasons: string[] | null; reasonOther: string | null;
  minutes: number | null; mobilityToday: string | null; mobilityUsual: string | null; age: number | null; ageNote: string | null;
  gender: string | null; town: string | null; chome: string | null; living: string | null; memberStatus: string | null;
  clubRaw: string | null; club: string | null; outing: string | null; sourceRef: string | null; reviewNote: string | null;
  issues: string[]; filled: Record<string, string>; needsReview: boolean;
  attendance: { total: number; last365: number; first: string | null } | null;
};

// GET /api/admin/survey-analysis
export type SurveyAnalysis = {
  summary: { responses: number; named: number; anonymous: number; linked: number; people: number; needsReview: number };
  dimensions: { key: string; title: string; rows: { label: string; responses: number; linked: number; avgTotal: number | null; avg365: number | null; selfReported: number[] }[] }[];
  visitLabels: string[];
};
