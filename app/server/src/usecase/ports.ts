// usecase が使う repository のインターフェース（port）と、それが扱う記録の型。
// 実装は src/infra/（Drizzle）とテスト用の memory.fake.ts。ここでは hono / drizzle を import しない。

export type OptionLists = { town: string[]; club: string[] };

export type EventRecord = {
  id: number;
  date: string;
  kind: string;
  place: string;
  host: string;
  nextDate: string | null;
  kioskToken: string;
  isTest: boolean;
  createdAt: Date;
};
export type EventSummary = Pick<EventRecord, "id" | "date" | "kind" | "place" | "host">;
export type NewEvent = Pick<EventRecord, "date" | "kind" | "host" | "nextDate" | "kioskToken">;

export type QuestionRecord = {
  id: number;
  key: string;
  title: string;
  hint: string;
  type: string;
  options: string[];
  optional: boolean;
  enabled: boolean;
  builtin: boolean;
  sort: number;
  createdAt: Date;
};
export type NewBuiltinQuestion = Pick<QuestionRecord, "key" | "title" | "hint" | "type" | "optional" | "builtin" | "sort" | "options">;

// 受付で聞く属性（最初からある質問の答え）。同意しない人は保存しない
export type ParticipantAttributes = {
  name: string | null;
  ageGroup: string | null;
  gender: string | null;
  town: string | null;
  club: string | null;
  trigger: string | null;
  livingAlone: string | null;
  mobility: string | null;
  birthYear: number | null;
};
export type ParticipantRecord = { id: number; code: string; name: string | null };
export type NewRegistration = {
  consent: boolean;
  attributes: Partial<ParticipantAttributes>;
  eventId: number;
  moodBefore: number | null;
  // 追加した質問への回答
  answers: { questionId: number; value: string }[];
};

export interface SettingRepository {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export interface OptionRepository {
  // 設定の並び順（sort, id）で返す
  lists(): Promise<OptionLists>;
  // 老人会を一覧の末尾に足す（あれば何もしない）
  addClub(label: string): Promise<void>;
}

export interface QuestionRepository {
  // key が既にあるものは入れない（編集済みの内容を上書きしない）
  insertIfMissing(rows: NewBuiltinQuestion[]): Promise<void>;
  // 並び順（sort, id）で返す
  list(): Promise<QuestionRecord[]>;
  findByIds(ids: number[]): Promise<QuestionRecord[]>;
}

export interface EventRepository {
  findById(id: number): Promise<EventRecord | null>;
  // その老人会の、since（YYYY-MM-DD）以降の会を新しい順（date, id の降順）で返す
  listByHostSince(host: string, since: string): Promise<EventSummary[]>;
  // その老人会の会の種類（重複なし、昇順）
  kindsByHost(host: string): Promise<string[]>;
  findByDateHostKind(date: string, host: string, kind: string): Promise<EventRecord | null>;
  setNextDate(id: number, nextDate: string): Promise<void>;
  create(input: NewEvent): Promise<EventRecord>;
}

export interface ClubActivityRepository {
  // 保存した順で返す
  namesByClub(club: string): Promise<string[]>;
  // 同じ老人会・同じ名前があれば何もしない
  add(club: string, name: string): Promise<void>;
}

export interface ParticipantRepository {
  findByCode(code: string): Promise<ParticipantRecord | null>;
  // 1つのトランザクションで、ID を振って参加者・出席・回答を保存する。
  // ID は今の最大の ID から makeCode で作る。ID が衝突したら投げる（呼び出し側が取り直す）
  register(input: NewRegistration, makeCode: (maxCode: string | null) => string): Promise<ParticipantRecord>;
}

export interface AttendanceRepository {
  // 出席を記録する。同じ会に既に出席していれば何もしないで false
  checkIn(eventId: number, participantId: number, moodBefore: number | null): Promise<boolean>;
  // 退出を記録する。その会の出席がなければ false
  checkOut(eventId: number, participantId: number, out: { at: Date; moodAfter: number | null }): Promise<boolean>;
}

// 合言葉のハッシュ（実装は infra/crypto.ts の scrypt）
export interface Passcodes {
  hash(passcode: string): string;
  verify(passcode: string, stored: string): boolean;
}
