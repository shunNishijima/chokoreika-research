// 紙アンケート（映画会アンケートなど）の回答の取り込み（純粋関数）。1行 = 原票1枚。
// 表を読み、どの会・どの人につなぐか、登録済みの人のどの空欄を埋めるかを決める。DB への書き込みは usecase/surveyResponses.ts から repository で行う。
// 方針: 登録済みの値は変えない（空欄だけ埋める）。食い違い・読み取りのあいまいさは上書きせず、メモ（issues）に残す。
import { nameKey, normHeader, parseDate, type RowError } from "./importer.js";

// 問3（参加理由）の選択肢。シートでは「問3 ○○」の列に 1（選んだ）/ 0（選んでいない）
export const SURVEY_REASONS = [
  "老人会の案内・回覧板", "チラシ・ポスター", "知人・家族に誘われて", "学生に誘われて", "上映作品に興味があった",
  "映画が好きだから", "人と交流したかった", "外出のきっかけになる", "その他",
] as const;

type TextKey =
  | "name" | "date" | "sc" | "activity" | "visitCount" | "reasonOther" | "minutes" | "mobilityToday" | "mobilityUsual" | "age" | "ageNote"
  | "gender" | "town" | "chome" | "living" | "memberStatus" | "clubRaw" | "outing" | "sourceRef" | "reviewNote";
type ColumnKey = TextKey | `reason:${number}`;

// シートの見出し（このとおりの順でなくてよい。空白・括弧は無視して比べる）
const COLUMNS: [string, ColumnKey][] = [
  ["氏名（問1）", "name"], ["実施日", "date"], ["参加先SC", "sc"], ["活動名", "activity"], ["参加回数（問2）", "visitCount"],
  ...SURVEY_REASONS.map((r, i): [string, ColumnKey] => [`問3 ${r}`, `reason:${i}`]),
  ["問3 その他の記述", "reasonOther"], ["会場までの時間（分・問5）", "minutes"], ["移動手段・当日（問6）", "mobilityToday"], ["移動手段・普段（問6）", "mobilityUsual"],
  ["年齢（歳・問7）", "age"], ["年齢の記述（問7）", "ageNote"], ["性別（問8）", "gender"], ["居住町名（問9）", "town"], ["丁目（問9）", "chome"],
  ["暮らしの様子（問10）", "living"], ["会員区分（問11）", "memberStatus"], ["所属老人会（問11）", "clubRaw"], ["外出頻度（問12）", "outing"],
  ["原票参照", "sourceRef"], ["確認事項", "reviewNote"],
];
export const SURVEY_HEADERS = COLUMNS.map(([h]) => h);
const ALIASES: Record<string, ColumnKey> = {
  ...Object.fromEntries(COLUMNS.map(([h, k]) => [normHeader(h), k])),
  氏名: "name", 名前: "name", 回答日: "date",
};

// 回答の中身（survey_responses の列。名前・回答日・つながりは別）
export type SurveyAnswers = {
  sc: string | null; activity: string | null; visitCount: string | null;
  // 選んだ参加理由。問3 に答えていなければ null
  reasons: string[] | null; reasonOther: string | null;
  minutes: number | null; mobilityToday: string | null; mobilityUsual: string | null;
  age: number | null; ageNote: string | null; gender: string | null; town: string | null; chome: string | null;
  living: string | null; memberStatus: string | null;
  // 所属老人会: 書いたとおり と、同じ会と確認できた名前（planSurveyImport で決める。できなければ null）
  clubRaw: string | null; club: string | null;
  outing: string | null; sourceRef: string | null; reviewNote: string | null;
};
export type SurveyRow = SurveyAnswers & {
  line: number; // Excel での行番号（見出しが1行目）
  surveyedOn: string;
  name: string | null;
  // 読むときに気づいたこと（数で読めない時間・年齢など）
  notes: string[];
};

const text = (v: string | undefined) => {
  const s = (v ?? "").replace(/[\s　]+/g, " ").trim();
  return s || null;
};

// 整数で読む（全角の数字も）。空欄は null、読めなければ undefined
function int(v: string | null, min: number, max: number): number | null | undefined {
  if (!v) return null;
  const s = v.normalize("NFKC").trim();
  if (!/^\d+(\.0+)?$/.test(s)) return undefined;
  const n = Math.round(Number(s));
  return n >= min && n <= max ? n : undefined;
}

// 表（1行目が見出し）を回答の行にする。実施日が空・読めない・今日より後・2000年より前の行だけを直すところにする
export function parseSurveyTable(table: string[][], today: string): { rows: SurveyRow[]; errors: RowError[]; unknownColumns: string[]; missingDate: boolean } {
  const [head = [], ...body] = table;
  const keys = head.map((h) => ALIASES[normHeader(h ?? "")] ?? null);
  const unknownColumns = head.filter((h, i) => h?.trim() && !keys[i]);
  const rows: SurveyRow[] = [];
  const errors: RowError[] = [];
  body.forEach((cells, i) => {
    const line = i + 2;
    const r: Partial<Record<ColumnKey, string>> = {};
    keys.forEach((k, j) => { const v = (cells[j] ?? "").trim(); if (k && v) r[k] = v; });
    if (!Object.keys(r).length) return;
    const date = r.date ? parseDate(r.date) : null;
    if (!r.date) return void errors.push({ line, message: "実施日が空です" });
    if (!date) return void errors.push({ line, message: `実施日「${r.date}」が読めません（2026/12/16 のように書いてください）` });
    if (date > today) return void errors.push({ line, message: `実施日 ${date} が今日より後です` });
    if (date < "2000-01-01") return void errors.push({ line, message: `実施日 ${date} が古すぎます` });

    const notes: string[] = [];
    const num = (k: "minutes" | "age", label: string, min: number, max: number) => {
      const v = text(r[k]);
      const n = int(v, min, max);
      if (n === undefined) { notes.push(`${label}が数で読めない: ${v}`); return null; }
      return n;
    };
    const marks = SURVEY_REASONS.map((_, j) => text(r[`reason:${j}`]));
    rows.push({
      line, surveyedOn: date, name: text(r.name),
      sc: text(r.sc), activity: text(r.activity), visitCount: text(r.visitCount),
      reasons: marks.every((m) => m === null) ? null : SURVEY_REASONS.filter((_, j) => marks[j] !== null && marks[j]!.normalize("NFKC") !== "0"),
      reasonOther: text(r.reasonOther),
      minutes: num("minutes", "会場までの時間", 0, 600),
      mobilityToday: text(r.mobilityToday), mobilityUsual: text(r.mobilityUsual),
      age: num("age", "年齢", 40, 120), ageNote: text(r.ageNote),
      gender: text(r.gender), town: text(r.town), chome: text(r.chome), living: text(r.living), memberStatus: text(r.memberStatus),
      clubRaw: text(r.clubRaw), club: null, outing: text(r.outing), sourceRef: text(r.sourceRef), reviewNote: text(r.reviewNote),
      notes,
    });
  });
  return { rows, errors, unknownColumns, missingDate: !keys.includes("date") };
}

// 参加先SC → 会の主催の老人会（ユーザーが確認した対応。過去の記録の取り込みと同じ）。ほかは書いたとおり
export const SC_HOSTS: Record<string, string> = { しまだ: "しまだグループ", みゆき: "みゆき会" };
// 所属老人会の書き方のうち、同じ会と確認できたもの（ユーザーが確認した分だけ。増やすときはユーザーに確かめる）
// 運営に確認できた書き方（#29）。参加者の「老人会」は SC の名前でそろえているので、しまだに参加する会は しまだグループ にする
export const CLUB_ALIASES: Record<string, string> = {
  みゆき: "みゆき会", みゆき会: "みゆき会",
  豊南: "ほうなん",
  島田栄寿会: "しまだグループ", のぞみ会: "しまだグループ", ことぶき会: "しまだグループ",
};
// 「みゆき」か「幸」が付く書き方（みゆきクラブ・SC豊中みゆきクラブ・幸自治会 など）はすべて みゆき会（#31）
const MIYUKI = /みゆき|幸/;

// 1つの会の書き方を確かめる。確認済みの書き方を先に見て、次に known（設定の老人会の一覧・会の主催の名前）とそのまま同じか
function resolveOneClub(name: string, known: readonly string[]): string | null {
  return CLUB_ALIASES[name] ?? (MIYUKI.test(name) ? "みゆき会" : known.includes(name) ? name : null);
}

// 所属老人会を確かめる。「・」「、」で区切った会を1つずつ確かめ、全部確かめられたら同じものをまとめて「・」でつなぐ
// （2つの会に入っている人は「みゆき会・しまだグループ」）。1つでも確かめられなければ null
export function resolveClub(raw: string | null, known: readonly string[]): string | null {
  if (!raw) return null;
  const parts = raw.split(/[・、,，]/).map((x) => x.trim()).filter(Boolean);
  const clubs = parts.map((x) => resolveOneClub(x, known));
  if (!clubs.length || clubs.some((c) => c === null)) return null;
  return [...new Set(clubs)].join("・");
}

// 回答の老人会。所属が確かめられればその名前、会員区分が「非会員」で所属の記入がなければ「入っていない」（#31）
export function responseClub(clubRaw: string | null, memberStatus: string | null, known: readonly string[]): string | null {
  if (clubRaw) return resolveClub(clubRaw, known);
  return memberStatus === "非会員" ? "入っていない" : null;
}

// 年齢 → 受付の年代（CHOICES.ageGroup）
export function ageGroupOf(age: number | null): string | null {
  if (age === null) return null;
  return age < 65 ? "65歳未満" : age <= 74 ? "65〜74歳" : age <= 84 ? "75〜84歳" : "85歳以上";
}

// 参加者の項目のうち、回答から埋めてよいもの（意味が同じもの）と、その表示名
export const FILL_FIELDS = { gender: "性別", ageGroup: "年代", livingAlone: "一人暮らし", mobility: "来かた", club: "老人会" } as const;
export type FillField = keyof typeof FILL_FIELDS;
export type FillAttrs = Record<FillField, string | null>;

const GENDERS = ["男性", "女性", "答えない"];
const LIVING: Record<string, string> = { ひとり暮らし: "はい", 家族などと一緒に暮らしている: "いいえ" };
// 当日の移動手段 → 来かた（CHOICES.mobility）。同じ意味がはっきりしているものだけ
const MOBILITY: Record<string, string> = { 徒歩: "歩いて", 歩いて: "歩いて", 自転車: "自転車", 送迎: "送迎", 車いす: "車いす", 手押し車: "手押し車" };

// 回答から出した参加者の項目（埋めない項目は null）
export function attrsFromAnswers(a: Pick<SurveyAnswers, "gender" | "age" | "living" | "mobilityToday" | "club">): FillAttrs {
  return {
    gender: a.gender && GENDERS.includes(a.gender) ? a.gender : null,
    ageGroup: ageGroupOf(a.age),
    livingAlone: (a.living && LIVING[a.living]) ?? null,
    mobility: (a.mobilityToday && MOBILITY[a.mobilityToday]) ?? null,
    // 2つ以上の会（「・」でつないだもの）は、1つだけ入る参加者の老人会に決められないので埋めない
    club: a.club && !a.club.includes("・") ? a.club : null,
  };
}

// 名前の読み取りが要確認か: 確認事項の同じ文に「氏名」か「名前」と、未解決の言葉（不明・要確認・読め・判読）がある。
// 「名簿の表記に統一」「名簿と一致」など、名前を確かめ終えた説明だけなら要確認ではない
const sentences = (note: string) => note.split(/[。\n]/);
export const nameUncertain = (note: string | null) =>
  !!note && sentences(note).some((x) => /氏名|名前/.test(x) && /不明|要確認|読め|判読/.test(x));

// 確認事項に未解決の点があるか（要確認・不明・読め・判読・跡・推定）。「名簿表記に統一」「答えないを保持」などの説明だけなら false
export const reviewNoteUnresolved = (note: string | null) => !!note && /要確認|不明|読め|判読|跡|推定/.test(note);

export type ImportRef = { id: number } | { newIndex: number };
export type SurveyLink = "existing" | "new" | "anonymous" | "unlinked";
export type SurveyExisting = {
  // デモ・テストでない会
  events: { id: number; date: string; kind: string; host: string }[];
  // デモ・テストでない参加者（名前は比べるためだけに使う）
  participants: ({ id: number; code: string; name: string | null; birthYear: number | null } & FillAttrs)[];
  // 確認できた老人会の名前（設定の老人会の一覧・会の主催）
  knownClubs: string[];
  // 今ある出席（すでにあれば足さない）
  attendances: { eventId: number; participantId: number }[];
  // 前に取り込んだ回答（同じ回答日・原票参照を数える）
  previous: { surveyedOn: string; sourceRef: string | null }[];
};
export type SurveyPlan = {
  events: { key: string; existingId: number | null; date: string; kind: string; host: string; responses: number }[];
  newPeople: { name: string; attrs: FillAttrs; firstDate: string }[];
  responses: {
    line: number; row: SurveyRow; eventKey: string; person: ImportRef | null; link: SurveyLink;
    // 登録済みの人の参加者ID（新しい人・つながらない回答は null）
    code: string | null;
    attendance: "add" | "already" | "none";
    issues: string[];
    // 登録済みの人の空欄に埋める項目と値
    filled: Partial<Record<FillField, string>>;
  }[];
  attendances: { eventKey: string; person: ImportRef; date: string }[];
  // 同じ回答日・原票参照の回答がすでにある数
  sameAsBefore: number;
};

export function planSurveyImport(rows: SurveyRow[], existing: SurveyExisting): SurveyPlan {
  const byName = new Map<string, SurveyExisting["participants"]>();
  for (const p of existing.participants) if (p.name) { const k = nameKey(p.name); byName.set(k, [...(byName.get(k) ?? []), p]); }
  // 埋めたあとの値（同じ人の2つ目の回答は、1つ目で埋めた値を登録済みとして比べる）
  const state = new Map<string, FillAttrs>();
  for (const p of existing.participants) state.set(`p${p.id}`, { gender: p.gender, ageGroup: p.ageGroup, livingAlone: p.livingAlone, mobility: p.mobility, club: p.club });
  const hadAttendance = new Set(existing.attendances.map((a) => `${a.eventId}#p${a.participantId}`));
  const previous = new Set(existing.previous.filter((p) => p.sourceRef).map((p) => `${p.surveyedOn}|${p.sourceRef}`));

  const events = new Map<string, SurveyPlan["events"][number]>();
  const newPeople: SurveyPlan["newPeople"] = [];
  const newByName = new Map<string, number>();
  const responses: SurveyPlan["responses"] = [];
  const attendances: SurveyPlan["attendances"] = [];
  const planned = new Set<string>();
  let sameAsBefore = 0;

  for (const src of rows) {
    const row: SurveyRow = { ...src, club: responseClub(src.clubRaw, src.memberStatus, existing.knownClubs) };
    const issues = [...row.notes];
    if (row.clubRaw && !row.club) issues.push(`所属老人会の表記が未確認: ${row.clubRaw}`);
    if (row.sourceRef && previous.has(`${row.surveyedOn}|${row.sourceRef}`)) sameAsBefore++;

    // 会: 活動名（空なら映画会）× 実施日 × 主催（参加先SC から）
    const kind = row.activity ?? "映画会";
    const host = row.sc ? SC_HOSTS[row.sc] ?? row.sc : "";
    const eventKey = `${row.surveyedOn}|${kind}|${host}`;
    let ev = events.get(eventKey);
    if (!ev) {
      const ex = existing.events.find((e) => e.date === row.surveyedOn && e.kind === kind && e.host === host);
      ev = { key: eventKey, existingId: ex?.id ?? null, date: row.surveyedOn, kind, host, responses: 0 };
      events.set(eventKey, ev);
    }
    ev.responses++;

    // 人: 無記名 → つなげない。登録済みの1人と同じ名前 → その人。2人以上 → つなげない。名前が要確認で一致しない → つなげない。ほか → 新しい人
    const answers = attrsFromAnswers(row);
    let person: ImportRef | null = null;
    let link: SurveyLink;
    let code: string | null = null;
    const filled: Partial<Record<FillField, string>> = {};
    const matches = row.name ? byName.get(nameKey(row.name)) ?? [] : [];
    if (!row.name) link = "anonymous";
    else if (matches.length > 1) { link = "unlinked"; issues.push(`名前が登録済みの${matches.length}人と一致するため、人とつなげていない`); }
    else if (matches.length === 1) {
      const p = matches[0];
      person = { id: p.id }; link = "existing"; code = p.code;
      const cur = state.get(`p${p.id}`)!;
      for (const f of Object.keys(FILL_FIELDS) as FillField[]) {
        const ans = answers[f];
        if (ans === null) continue;
        if (cur[f] === null) { cur[f] = ans; filled[f] = ans; continue; }
        // 来かたは日によって変わる。「答えない」は食い違いにしない
        if (cur[f] === ans || f === "mobility" || cur[f] === "答えない" || ans === "答えない") continue;
        const shown = f === "ageGroup" ? `${row.age}歳（${ans}）` : ans;
        issues.push(`登録と違う: ${FILL_FIELDS[f]} 登録=${cur[f]} 回答=${shown}`);
      }
      if (p.birthYear !== null && row.age !== null) {
        const year = Number(row.surveyedOn.slice(0, 4));
        const expected = year - p.birthYear;
        if (Math.abs(expected - row.age) >= 2) issues.push(`登録と違う: 生まれ年 登録=${p.birthYear}年（${year}年に${expected}歳） 回答=${row.age}歳`);
      }
    } else if (nameUncertain(row.reviewNote)) { link = "unlinked"; issues.push("名前の読み取りが要確認で、登録済みの人と一致しないため、人とつなげていない"); }
    else {
      const k = nameKey(row.name);
      let idx = newByName.get(k);
      if (idx === undefined) {
        idx = newPeople.push({ name: row.name, attrs: answers, firstDate: row.surveyedOn }) - 1;
        newByName.set(k, idx);
      } else {
        // ファイルの中の同じ人の2つ目: 空いている項目だけ埋め、違う値はメモにする
        const np = newPeople[idx];
        for (const f of Object.keys(FILL_FIELDS) as FillField[]) {
          const ans = answers[f];
          if (ans === null || np.attrs[f] === ans || (f === "mobility" && np.attrs[f] !== null)) continue;
          if (np.attrs[f] === null) np.attrs[f] = ans;
          else if (np.attrs[f] !== "答えない" && ans !== "答えない") issues.push(`登録と違う: ${FILL_FIELDS[f]} 登録=${np.attrs[f]} 回答=${ans}`);
        }
        if (row.surveyedOn < np.firstDate) np.firstDate = row.surveyedOn;
      }
      person = { newIndex: idx }; link = "new";
    }

    // 出席: つながった人だけ。すでにある・このファイルで足す出席は足さない
    let attendance: SurveyPlan["responses"][number]["attendance"] = "none";
    if (person) {
      const who = "id" in person ? `p${person.id}` : `n${person.newIndex}`;
      const dup = `${eventKey}#${who}`;
      if (planned.has(dup) || (ev.existingId !== null && hadAttendance.has(`${ev.existingId}#${who}`))) attendance = "already";
      else { planned.add(dup); attendances.push({ eventKey, person, date: row.surveyedOn }); attendance = "add"; }
    }
    responses.push({ line: row.line, row, eventKey, person, link, code, attendance, issues, filled });
  }
  return { events: [...events.values()].sort((a, b) => a.date.localeCompare(b.date) || a.host.localeCompare(b.host, "ja")), newPeople, responses, attendances, sameAsBefore };
}
