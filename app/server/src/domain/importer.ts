// 過去の記録（Excel・CSV）の取り込み（純粋関数）。1行 = 1人が1回の会に来た記録。
// 行を読んで検査し、どの会・どの人にまとめるかを決める。DB への書き込みは usecase/adminImport.ts から repository で行う。
import { CHOICES } from "./choices.js";

// ひな形の列（見出しは日本語。並び順はひな形のとおり。必須は日付だけ）
export const IMPORT_COLUMNS = [
  { key: "date", label: "日付", note: "必須。2025/4/5 など" },
  { key: "kind", label: "会の種類", note: "空欄なら朝ご飯会" },
  { key: "host", label: "主催の老人会", note: "" },
  { key: "place", label: "会場", note: "" },
  { key: "code", label: "参加者ID", note: "受付で渡した4桁の番号。わかれば" },
  { key: "externalId", label: "仮会員ID", note: "名簿の番号（H001 など）。同じ番号は同じ人として数える" },
  { key: "name", label: "名前", note: "同じ名前は同じ人として数える" },
  { key: "consent", label: "記録への同意", note: "はい / いいえ。空欄ならはい" },
  { key: "ageGroup", label: "年代", note: CHOICES.ageGroup.join(" / ") },
  { key: "gender", label: "性別", note: CHOICES.gender.join(" / ") },
  { key: "birthYear", label: "生まれ年", note: "西暦。1948 など" },
  { key: "town", label: "市町村", note: "" },
  { key: "club", label: "老人会", note: "本人が入っている老人会" },
  { key: "trigger", label: "きっかけ", note: CHOICES.trigger.join(" / ") },
  { key: "livingAlone", label: "一人暮らし", note: CHOICES.livingAlone.join(" / ") },
  { key: "mobility", label: "来かた", note: CHOICES.mobility.join(" / ") },
  { key: "role", label: "役割", note: `${CHOICES.role.join(" / ")}。空欄なら参加` },
  { key: "moodBefore", label: "来たときの気持ち", note: "1〜5" },
  { key: "moodAfter", label: "帰るときの気持ち", note: "1〜5" },
] as const;
export type ImportKey = (typeof IMPORT_COLUMNS)[number]["key"];
export type RawRow = Partial<Record<ImportKey, string>>;

// 見出しの別名（よくある書き方も受ける）
const ALIASES: Record<string, ImportKey> = {
  日付: "date", 開催日: "date", 活動日: "date", 日にち: "date",
  会の種類: "kind", 種類: "kind", 会: "kind",
  主催の老人会: "host", 主催: "host",
  会場: "place", 場所: "place",
  参加者id: "code", id: "code", 番号: "code", 参加者番号: "code",
  仮会員id: "externalId", 仮id: "externalId", 会員id: "externalId", 会員番号: "externalId", 名簿id: "externalId",
  名前: "name", 氏名: "name", お名前: "name",
  記録への同意: "consent", 同意: "consent",
  年代: "ageGroup", 性別: "gender", 生まれ年: "birthYear", 生年: "birthYear",
  市町村: "town", 住まい: "town", お住まい: "town",
  老人会: "club", 所属の老人会: "club",
  きっかけ: "trigger", 一人暮らし: "livingAlone", 来かた: "mobility", 来方: "mobility", 交通手段: "mobility",
  役割: "role", 来たときの気持ち: "moodBefore", 気持ち来: "moodBefore", 帰るときの気持ち: "moodAfter", 気持ち帰: "moodAfter",
};
export const normHeader = (h: string) => h.replace(/[\s　*＊（）()]/g, "").toLowerCase();

// 表（1行目が見出し）を行の配列にする。知らない見出しの列は無視して返す
export function rowsFromTable(table: string[][]): { rows: RawRow[]; unknownColumns: string[]; missingDate: boolean } {
  const [head = [], ...body] = table;
  const keys = head.map((h) => ALIASES[normHeader(h ?? "")] ?? null);
  const unknownColumns = head.filter((h, i) => h?.trim() && !keys[i]);
  const rows = body
    .map((cells) => {
      const r: RawRow = {};
      keys.forEach((k, i) => { const v = (cells[i] ?? "").trim(); if (k && v) r[k] = v; });
      return r;
    })
    .filter((r) => Object.keys(r).length > 0);
  return { rows, unknownColumns, missingDate: !keys.includes("date") };
}

// 全角の数字・記号を半角に
const half = (s: string) => s.replace(/[０-９．／－]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[ー―]/g, "-");
const iso = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : null;
};
const ERA: Record<string, number> = { R: 2018, 令和: 2018, H: 1988, 平成: 1988 };

// 2025/4/5・2025-04-05・2025年4月5日・R7.4.5・令和7年4月5日・Excel のシリアル値（45752）を読む
export function parseDate(v: string): string | null {
  const s = half(v.trim()).replace(/\s.*$/, "");
  let m = s.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(R|H|令和|平成)(\d{1,2}|元)[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/i);
  if (m) return iso(ERA[m[1].toUpperCase()] + (m[2] === "元" ? 1 : +m[2]), +m[3], +m[4]);
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  return null;
}

// 取り込んだ記録の時刻（出席の受付時刻・参加者の登録日時・会の作成日時）。その日の 10:00（Asia/Tokyo）
export const importedAt = (date: string) => new Date(`${date}T10:00:00+09:00`);

export type CleanRow = {
  line: number; // Excel での行番号（見出しが1行目）
  date: string; kind: string; host: string; place: string;
  code: string | null; externalId: string | null; name: string | null; consent: boolean;
  attrs: { ageGroup: string | null; gender: string | null; birthYear: number | null; town: string | null; club: string | null; trigger: string | null; livingAlone: string | null; mobility: string | null };
  role: string; moodBefore: number | null; moodAfter: number | null;
};
export type RowError = { line: number; message: string };

// 性別の書き方の揺れ（null は空欄として読む）
const GENDER_ALIASES: Record<string, string | null> = { 男: "男性", 女: "女性", 不明: null, 性別不明: null };

const YES = ["はい", "あり", "有", "○", "〇", "yes", "y", "1", "true"];
const NO = ["いいえ", "なし", "無", "×", "no", "n", "0", "false"];

export function cleanRows(rows: RawRow[], today: string): { rows: CleanRow[]; errors: RowError[] } {
  const out: CleanRow[] = [];
  const errors: RowError[] = [];
  rows.forEach((r, i) => {
    const line = i + 2;
    const bad: string[] = [];
    const date = r.date ? parseDate(r.date) : null;
    if (!r.date) bad.push("日付が空です");
    else if (!date) bad.push(`日付「${r.date}」が読めません（2025/4/5 のように書いてください）`);
    else if (date > today) bad.push(`日付 ${date} が今日より後です`);
    else if (date < "2000-01-01") bad.push(`日付 ${date} が古すぎます`);
    const text = (k: ImportKey, label: string, max = 40) => {
      const v = r[k]?.replace(/\s+/g, " ") ?? null;
      if (v && v.length > max) { bad.push(`${label}が長すぎます（${max}文字まで）`); return null; }
      return v;
    };
    const choice = (k: ImportKey, label: string, values: readonly string[], alias: Record<string, string | null> = {}) => {
      const raw = r[k] ?? null;
      const v = raw !== null && raw in alias ? alias[raw] : raw;
      if (v && !values.includes(v)) { bad.push(`${label}「${v}」は選択肢（${values.join("・")}）にありません`); return null; }
      return v;
    };
    const num = (k: ImportKey, label: string, min: number, max: number) => {
      const v = r[k];
      if (!v) return null;
      const n = Number(half(v));
      if (!Number.isInteger(n) || n < min || n > max) { bad.push(`${label}「${v}」は${min}〜${max}の数で書いてください`); return null; }
      return n;
    };
    let code: string | null = null;
    if (r.code) {
      const c = half(r.code);
      if (/^\d{1,4}$/.test(c)) code = c.padStart(4, "0");
      else bad.push(`参加者ID「${r.code}」は4桁までの数字で書いてください`);
    }
    // 仮会員ID（名簿の番号）。全角の英数字は半角にし、大文字・小文字はそのまま
    let externalId: string | null = null;
    if (r.externalId) {
      const x = r.externalId.normalize("NFKC").trim();
      if (x.length > 40) bad.push("仮会員IDが長すぎます（40文字まで）");
      else externalId = x || null;
    }
    const c = (r.consent ?? "").toLowerCase();
    const consent = !c || YES.includes(c) ? true : NO.includes(c) ? false : (bad.push(`記録への同意「${r.consent}」は「はい」か「いいえ」で書いてください`), true);
    const row: CleanRow = {
      line, date: date ?? "", kind: text("kind", "会の種類") ?? "朝ご飯会", host: text("host", "主催の老人会") ?? "", place: text("place", "会場", 80) ?? "",
      code, externalId, name: text("name", "名前"), consent,
      attrs: {
        ageGroup: choice("ageGroup", "年代", CHOICES.ageGroup), gender: choice("gender", "性別", CHOICES.gender, GENDER_ALIASES),
        birthYear: num("birthYear", "生まれ年", 1900, Number(today.slice(0, 4))),
        town: text("town", "市町村"), club: text("club", "老人会"),
        trigger: choice("trigger", "きっかけ", CHOICES.trigger), livingAlone: choice("livingAlone", "一人暮らし", CHOICES.livingAlone),
        mobility: choice("mobility", "来かた", CHOICES.mobility),
      },
      role: choice("role", "役割", CHOICES.role) ?? "参加",
      moodBefore: num("moodBefore", "来たときの気持ち", 1, 5), moodAfter: num("moodAfter", "帰るときの気持ち", 1, 5),
    };
    if (bad.length) errors.push(...bad.map((message) => ({ line, message })));
    else out.push(row);
  });
  return { rows: out, errors };
}

// 取り込み先を決める（existing はデモ・テストでない会と人）。人は次の順で決める。
// 「参加者ID → 既存の人」「仮会員ID → 既存で同じ仮会員IDの人、いなければ新しい人（ファイル内の同じ仮会員IDは名前が違っても同じ人。名前ではまとめない）」
// 「名前 → 既存で同じ名前の人が1人だけならその人、いなければ新しい人（ファイル内の同じ名前は同じ人）」「どれもない → 行ごとに新しい人」
export type Existing = {
  events: { id: number; date: string; kind: string; host: string }[];
  participants: { id: number; code: string; name: string | null; externalId?: string | null }[];
  // デモ・テストの人が持っている仮会員ID（一意なので新しい人には使えない）
  reservedExternalIds?: string[];
};
export type PlanPerson = { key: string; ref: { id: number } | { newIndex: number }; via: "id" | "name" | "new" };
export type Plan = {
  events: { key: string; existingId: number | null; date: string; kind: string; host: string; place: string }[];
  newPeople: { externalId: string | null; name: string | null; consent: boolean; attrs: CleanRow["attrs"]; firstDate: string }[];
  attendances: { eventKey: string; person: { id: number } | { newIndex: number }; role: string; moodBefore: number | null; moodAfter: number | null; date: string }[];
  linked: { byId: number; byExternalId: number; byName: number };
  duplicates: number; // 同じ人が同じ会に2行以上（1回として数える）
  errors: RowError[];
};

// 名前を比べるときの形（空白・全角の空白を除く）
export const nameKey = (s: string) => s.replace(/[\s　]+/g, "");

export function planImport(rows: CleanRow[], existing: Existing): Plan {
  const errors: RowError[] = [];
  const byCode = new Map(existing.participants.map((p) => [p.code, p]));
  const byExternalId = new Map(existing.participants.filter((p) => p.externalId).map((p) => [p.externalId!, p.id]));
  const reserved = new Set(existing.reservedExternalIds ?? []);
  const byName = new Map<string, number[]>();
  for (const p of existing.participants) if (p.name) { const k = nameKey(p.name); byName.set(k, [...(byName.get(k) ?? []), p.id]); }

  const evKey = (r: CleanRow) => `${r.date}|${r.kind}|${r.host}`;
  const events = new Map<string, Plan["events"][number]>();
  const newPeople: Plan["newPeople"] = [];
  // ファイル内の新しい人（`x:仮会員ID` か `n:名前`）の newPeople の添字
  const newByKey = new Map<string, number>();
  const linkedIds = { byId: new Set<number>(), byExternalId: new Set<number>(), byName: new Set<number>() };
  const attendances: Plan["attendances"] = [];
  const seen = new Set<string>();
  let duplicates = 0;

  for (const r of rows) {
    let person: { id: number } | { newIndex: number };
    if (r.code) {
      const p = byCode.get(r.code);
      if (!p) { errors.push({ line: r.line, message: `参加者ID ${r.code} の人が見つかりません（わからなければ空欄にしてください）` }); continue; }
      person = { id: p.id }; linkedIds.byId.add(p.id);
    } else if (r.externalId && byExternalId.has(r.externalId)) {
      const id = byExternalId.get(r.externalId)!;
      person = { id }; linkedIds.byExternalId.add(id);
    } else if (r.externalId && reserved.has(r.externalId)) {
      errors.push({ line: r.line, message: `仮会員ID ${r.externalId} はデモ・テストの参加者に使われています` }); continue;
    } else if (!r.externalId && r.name && (byName.get(nameKey(r.name))?.length ?? 0) > 1) {
      // 管理 API には名前を出さない（#4）ので、メッセージにも名前は入れない
      errors.push({ line: r.line, message: `同じ名前の人がすでに${byName.get(nameKey(r.name))!.length}人います。参加者IDを書いてください` }); continue;
    } else if (!r.externalId && r.name && byName.has(nameKey(r.name))) {
      const id = byName.get(nameKey(r.name))![0];
      person = { id }; linkedIds.byName.add(id);
    } else {
      const k = r.externalId ? `x:${r.externalId}` : r.name ? `n:${nameKey(r.name)}` : null;
      let idx = k ? newByKey.get(k) : undefined;
      if (idx === undefined) {
        idx = newPeople.push({ externalId: r.externalId, name: r.name, consent: r.consent, attrs: { ...r.attrs }, firstDate: r.date }) - 1;
        if (k) newByKey.set(k, idx);
      } else {
        // 同じ人の2行目以降: 空いている項目だけ埋める。同意は「いいえ」が1行でもあれば記録しない
        const np = newPeople[idx];
        np.consent &&= r.consent;
        np.name ??= r.name;
        for (const [a, v] of Object.entries(r.attrs) as [keyof CleanRow["attrs"], never][]) if (np.attrs[a] == null && v != null) np.attrs[a] = v;
        if (r.date < np.firstDate) np.firstDate = r.date;
      }
      person = { newIndex: idx };
    }
    const key = evKey(r);
    if (!events.has(key)) {
      const ex = existing.events.find((e) => e.date === r.date && e.kind === r.kind && e.host === r.host);
      events.set(key, { key, existingId: ex?.id ?? null, date: r.date, kind: r.kind, host: r.host, place: r.place });
    } else if (!events.get(key)!.place && r.place) events.get(key)!.place = r.place;
    const dup = `${key}#${"id" in person ? `p${person.id}` : `n${person.newIndex}`}`;
    if (seen.has(dup)) { duplicates++; continue; }
    seen.add(dup);
    attendances.push({ eventKey: key, person, role: r.role, moodBefore: r.moodBefore, moodAfter: r.moodAfter, date: r.date });
  }
  return {
    events: [...events.values()].sort((a, b) => a.date.localeCompare(b.date)),
    newPeople, attendances, linked: { byId: linkedIds.byId.size, byExternalId: linkedIds.byExternalId.size, byName: linkedIds.byName.size }, duplicates, errors,
  };
}
