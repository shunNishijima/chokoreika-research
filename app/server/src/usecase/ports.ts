// usecase が使う repository のインターフェース（port）と、それが扱う記録の型。
// 実装は src/infra/（Drizzle）とテスト用の memory.fake.ts。ここでは hono / drizzle を import しない。
import type { StoredSurveyResponse } from "../domain/surveyAnalysis.js";
import type { FillField, SurveyAnswers } from "../domain/surveyImport.js";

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
// 会場とテストの印は、受付で作る会では省く（既定は "" と false）
export type NewEvent = Pick<EventRecord, "date" | "kind" | "host" | "nextDate" | "kioskToken"> & Partial<Pick<EventRecord, "place" | "isTest">>;
export type EventPatch = Partial<Pick<EventRecord, "date" | "kind" | "place" | "host" | "nextDate" | "isTest">>;

// 管理の一覧の ?demo=0。excludeDemo ならデモデータ（会場・名前の目印付き）とテストの印が付いた記録を除く
export type DemoFilter = { excludeDemo: boolean };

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
export type NewQuestion = NewBuiltinQuestion & Pick<QuestionRecord, "enabled">;
export type QuestionPatch = Partial<Pick<QuestionRecord, "title" | "hint" | "optional" | "enabled" | "type" | "options">>;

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
// 参加者の全列（管理で使う）。名前を含むので、管理 API に出すときは domain/adminView.ts の toAdminParticipant を通す
// externalId は仮会員ID（SC の名簿の番号。過去の記録の取り込みで付く）
// 管理 API で直せる参加者の属性（#33・#35）
export type ParticipantPlacePatch = { town?: string | null; club?: string | null };
export type ParticipantDetail = ParticipantRecord & Omit<ParticipantAttributes, "name"> & { externalId: string | null; consent: boolean; isTest: boolean; createdAt: Date };

export type AttendanceRecord = {
  id: number;
  eventId: number;
  participantId: number;
  role: string;
  checkedInAt: Date;
  checkedOutAt: Date | null;
  moodBefore: number | null;
  moodAfter: number | null;
};
// 会の詳細に出す出席の行（参加者は ID と属性だけ。名前は含めない）
export type EventAttendanceRow = Pick<AttendanceRecord, "id" | "role" | "checkedInAt" | "checkedOutAt" | "moodBefore" | "moodAfter">
  & Pick<ParticipantDetail, "code" | "ageGroup" | "gender" | "town" | "club">;
// 追加した質問への回答
export type AnswerRecord = { participantId: number; questionId: number; value: string };
// CSV 出力の行（会・質問と JOIN したもの。参加者は ID だけで名前は含めない）
export type AttendanceCsvRow = Pick<EventRecord, "date" | "kind"> & Pick<ParticipantRecord, "code">
  & Pick<AttendanceRecord, "role" | "checkedInAt" | "checkedOutAt" | "moodBefore" | "moodAfter">;
export type AnswerCsvRow = Pick<ParticipantRecord, "code"> & { question: string; value: string; answeredAt: Date };
export type NewRegistration = {
  consent: boolean;
  attributes: Partial<ParticipantAttributes>;
  eventId: number;
  moodBefore: number | null;
  // 追加した質問への回答
  answers: { questionId: number; value: string }[];
};

// デモデータ（domain/demo.ts の generateDemo の結果に、会場・受付トークンと退出時刻を足したもの）。
// 出席の event・person は events・people の添字
export type NewDemo = {
  events: NewEvent[];
  people: Partial<ParticipantAttributes>[];
  attendances: { event: number; person: number; role: string; moodBefore: number | null; moodAfter: number | null; checkedOutAt: Date }[];
};

// 過去の記録（Excel・CSV）の取り込み。会・参加者は、既にあるものは ID、この取り込みで作るものは events・people の添字で指す
export type ImportRef = { id: number } | { newIndex: number };
export type NewImport = {
  fileName: string;
  // 取り込んだ管理者のメール
  admin: string;
  // 作る会・参加者・出席（作成日時・受付時刻は usecase が決める）
  events: (NewEvent & { createdAt: Date })[];
  // 同意しない人は attributes を空にする（仮会員IDは個人情報ではないので残す）
  people: { externalId: string | null; consent: boolean; attributes: Partial<ParticipantAttributes>; createdAt: Date }[];
  attendances: { event: ImportRef; person: ImportRef; role: string; moodBefore: number | null; moodAfter: number | null; checkedInAt: Date }[];
};
// 取り込みの履歴。kind は records（過去の出席の記録）か survey（紙アンケートの回答）。events・participants・attendances・responses はその取り込みで作った数
export type ImportRecord = { id: number; fileName: string; admin: string; kind: string; events: number; participants: number; attendances: number; responses: number; createdAt: Date };

// 紙アンケートの回答の取り込み。会・参加者は、既にあるものは ID、この取り込みで作るものは events・people の添字で指す
export type NewSurveyResponse = SurveyAnswers & {
  surveyedOn: string;
  // 人につなぐ・つなぎ直すためだけに保存する（管理 API には出さない）
  name: string | null;
  link: string;
  event: ImportRef;
  person: ImportRef | null;
  issues: string[];
  // 登録済みの人（person が ID）の空欄に埋める項目と値。保存するときに空欄でなくなっていれば埋めず、記録からも外す
  filled: Partial<Record<FillField, string>>;
};
export type NewSurveyImport = {
  fileName: string;
  admin: string;
  events: (NewEvent & { createdAt: Date })[];
  // 回答から新しく登録する人（同意あり）
  people: { attributes: Partial<ParticipantAttributes>; createdAt: Date }[];
  // 役割は「参加」
  attendances: { event: ImportRef; person: ImportRef; checkedInAt: Date }[];
  responses: NewSurveyResponse[];
};
// 保存した回答（名前を除く）
export type SurveyResponseRecord = StoredSurveyResponse & { importId: number | null; createdAt: Date };

export interface SettingRepository {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export interface OptionRepository {
  // 設定の並び順（sort, id）で返す
  lists(): Promise<OptionLists>;
  // 老人会を一覧の末尾に足す（あれば何もしない）
  addClub(label: string): Promise<void>;
  // 一覧を丸ごと置き換える（1つのトランザクションで。渡した順に並べる。重複は渡さない）
  replaceAll(lists: OptionLists): Promise<void>;
}

export interface QuestionRepository {
  // key が既にあるものは入れない（編集済みの内容を上書きしない）
  insertIfMissing(rows: NewBuiltinQuestion[]): Promise<void>;
  // 並び順（sort, id）で返す
  list(): Promise<QuestionRecord[]>;
  findByIds(ids: number[]): Promise<QuestionRecord[]>;
  findById(id: number): Promise<QuestionRecord | null>;
  // 並び順の最大（質問がなければ null）
  maxSort(): Promise<number | null>;
  create(input: NewQuestion): Promise<QuestionRecord>;
  update(id: number, patch: QuestionPatch): Promise<QuestionRecord>;
  // 回答も一緒に消える
  delete(id: number): Promise<void>;
  // 渡した順に並び順を 0, 10, 20 ... にする（1つのトランザクションで）
  reorder(ids: number[]): Promise<void>;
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
  // 新しい順（date, id の降順）で返す
  list(filter: DemoFilter): Promise<EventRecord[]>;
  // 渡した項目だけ更新する。ない会は null
  update(id: number, patch: EventPatch): Promise<EventRecord | null>;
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
  // ID の昇順で返す。excludeDemo なら名前がデモの目印で始まる人とテストの人を除く
  list(filter: DemoFilter): Promise<ParticipantDetail[]>;
  // テストの印を変える。ない ID は null
  setIsTest(code: string, isTest: boolean): Promise<ParticipantDetail | null>;
  // 市町村・老人会を変える（null は空欄、ない項目は変えない）。記録に同意している人だけ変える。ない ID・同意していない人は変えずに null
  setAttributes(code: string, patch: ParticipantPlacePatch): Promise<ParticipantDetail | null>;
}

export interface AttendanceRepository {
  // 出席を記録する。同じ会に既に出席していれば何もしないで false
  checkIn(eventId: number, participantId: number, moodBefore: number | null): Promise<boolean>;
  // 退出を記録する。その会の出席がなければ false
  checkOut(eventId: number, participantId: number, out: { at: Date; moodAfter: number | null }): Promise<boolean>;
  // 会ごとの出席数（出席のない会は含めない）
  countByEvent(): Promise<Map<number, number>>;
  // その会の出席を受付時刻の昇順で返す
  listByEvent(eventId: number): Promise<EventAttendanceRow[]>;
  // 役割を変える。ない出席は null
  setRole(id: number, role: string): Promise<AttendanceRecord | null>;
  // ない出席なら何もしない
  delete(id: number): Promise<void>;
  // すべての出席（ID の昇順）。excludeDemo なら除く会（デモ会場・テストの印）か除く参加者（デモの目印・テストの印）の出席を除く
  list(filter: DemoFilter): Promise<AttendanceRecord[]>;
  // attendances.csv の行を、会の日付・参加者の ID の昇順で返す（excludeDemo の除き方は list と同じ）
  exportRows(filter: DemoFilter): Promise<AttendanceCsvRow[]>;
}

export interface AnswerRepository {
  // すべての回答（ID の昇順）。excludeDemo なら除く参加者（デモの目印・テストの印）の回答を除く
  list(filter: DemoFilter): Promise<AnswerRecord[]>;
  // answers.csv の行を、参加者の ID・質問の並び順の昇順で返す（excludeDemo の除き方は list と同じ）
  exportRows(filter: DemoFilter): Promise<AnswerCsvRow[]>;
}

export interface DemoRepository {
  // デモ会場の会が1つでもあれば true
  exists(): Promise<boolean>;
  // 1つのトランザクションで会・参加者（同意あり）・出席を保存する。
  // 参加者の ID は今の最大の ID から makeCode で順に振る
  insert(demo: NewDemo, makeCode: (maxCode: string | null) => string): Promise<void>;
  // 1つのトランザクションで、デモ会場の会（出席ごと）と、名前がデモの目印で始まる参加者（出席・回答ごと）を消す
  remove(): Promise<void>;
}

export interface ImportRepository {
  // 1つのトランザクションで、履歴・会・参加者・出席を保存し、作った記録に履歴の ID を付ける。
  // 参加者の ID は今の最大の ID から makeCode で順に振る。既にある出席（同じ会・同じ人）は入れず、その数を alreadyThere で返す
  save(input: NewImport, makeCode: (maxCode: string | null) => string): Promise<ImportRecord & { alreadyThere: number }>;
  // 1つのトランザクションで、履歴（kind = survey）・会・参加者・出席・空欄の埋め込み・回答を保存する。
  // 既にある出席は入れず alreadyThere で返す。埋めた項目の数を filled で返す
  saveSurvey(input: NewSurveyImport, makeCode: (maxCode: string | null) => string): Promise<ImportRecord & { alreadyThere: number; filled: number }>;
  // 新しい順（ID の降順）で返す
  list(): Promise<ImportRecord[]>;
  // 1つのトランザクションで、その取り込みの回答が埋めた項目を（今も同じ値なら）空欄に戻し、回答を消し、その取り込みの出席を消し、
  // その取り込みで作った会・参加者のうち出席が残っていないものを消し、履歴を消す。ない ID は false
  undo(id: number): Promise<boolean>;
}

export interface SurveyResponseRepository {
  // 回答日・原票参照・ID の順で返す（名前は返さない）
  list(): Promise<SurveyResponseRecord[]>;
}

// 合言葉のハッシュ（実装は infra/crypto.ts の scrypt）
export interface Passcodes {
  hash(passcode: string): string;
  verify(passcode: string, stored: string): boolean;
}
