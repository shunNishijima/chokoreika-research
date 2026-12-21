import { pgTable, serial, text, boolean, date, timestamp, integer, smallint, uniqueIndex, jsonb } from "drizzle-orm/pg-core";

// 過去の記録（Excel・CSV）を取り込んだ履歴。取り込んだ記録には importId が付き、取り込みごとに取り消せる
export const imports = pgTable("imports", {
  id: serial("id").primaryKey(),
  fileName: text("file_name").notNull().default(""),
  // 取り込んだ管理者のメール（試用モードは「認証なし」）
  admin: text("admin").notNull().default(""),
  // 取り込んだもの: records（過去の出席の記録）| survey（紙アンケートの回答）
  kind: text("kind").notNull().default("records"),
  // この取り込みで作った会・参加者・出席の数
  events: integer("events").notNull().default(0),
  participants: integer("participants").notNull().default(0),
  attendances: integer("attendances").notNull().default(0),
  // この取り込みで入れたアンケートの回答の数
  responses: integer("responses").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const participants = pgTable("participants", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  consent: boolean("consent").notNull(),
  // 名前は受付で本人に見せるためだけに使い、管理画面・管理 API には出さない（同意がない人は保存しない）
  name: text("name"),
  ageGroup: text("age_group"),
  gender: text("gender"),
  town: text("town"),
  club: text("club"),
  trigger: text("trigger"),
  livingAlone: text("living_alone"),
  mobility: text("mobility"),
  // 生まれ年（西暦）。ネコ受付で「昭和何年」を聞く
  birthYear: integer("birth_year"),
  // 受付の試し打ちなどテスト用の記録。「デモデータを除く」で一緒に除く
  isTest: boolean("is_test").notNull().default(false),
  // 仮会員ID（SC の名簿の番号 H001 など）。過去の記録の取り込みで付き、同じ番号は同じ人にまとめる。名前ではないので管理画面・CSV に出す
  externalId: text("external_id").unique(),
  // 過去の記録の取り込みで作ったときだけ付く
  importId: integer("import_id").references(() => imports.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const events = pgTable("events", {
  id: serial("id").primaryKey(),
  date: date("date", { mode: "string" }).notNull(),
  kind: text("kind").notNull(),
  place: text("place").notNull().default(""),
  host: text("host").notNull().default(""),
  nextDate: date("next_date", { mode: "string" }),
  kioskToken: text("kiosk_token").notNull().unique(),
  isTest: boolean("is_test").notNull().default(false),
  // 過去の記録の取り込みで作ったときだけ付く
  importId: integer("import_id").references(() => imports.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const attendances = pgTable(
  "attendances",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
    participantId: integer("participant_id").notNull().references(() => participants.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("参加"),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }).notNull().defaultNow(),
    checkedOutAt: timestamp("checked_out_at", { withTimezone: true }),
    // 今の気持ち（1=しんどい〜5=すごくいい）。来たときと帰るとき
    moodBefore: smallint("mood_before"),
    moodAfter: smallint("mood_after"),
    // 過去の記録の取り込みで入れたときだけ付く
    importId: integer("import_id").references(() => imports.id, { onDelete: "set null" }),
  },
  (t) => [uniqueIndex("attendances_event_participant").on(t.eventId, t.participantId)],
);

export const options = pgTable(
  "options",
  {
    id: serial("id").primaryKey(),
    kind: text("kind").notNull(),
    label: text("label").notNull(),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [uniqueIndex("options_kind_label").on(t.kind, t.label)],
);

export const clubActivities = pgTable(
  "club_activities",
  {
    id: serial("id").primaryKey(),
    club: text("club").notNull(),
    name: text("name").notNull(),
  },
  (t) => [uniqueIndex("club_activities_club_name").on(t.club, t.name)],
);

// 受付端末の合言葉など、運営の設定値
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

// アンケートの質問（管理画面で追加・編集・削除）。builtin は participants の列に保存する最初からある質問
export const questions = pgTable(
  "questions",
  {
    id: serial("id").primaryKey(),
    key: text("key").notNull().unique(),
    title: text("title").notNull(),
    hint: text("hint").notNull().default(""),
    type: text("type").notNull().default("single"), // single（選択肢から選ぶ）| text（文字で答える）
    options: text("options").array().notNull().default([]),
    optional: boolean("optional").notNull().default(false),
    enabled: boolean("enabled").notNull().default(true),
    builtin: boolean("builtin").notNull().default(false),
    sort: integer("sort").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

// 追加した質問への回答（最初からある質問の回答は participants の列）
export const answers = pgTable(
  "answers",
  {
    id: serial("id").primaryKey(),
    participantId: integer("participant_id").notNull().references(() => participants.id, { onDelete: "cascade" }),
    questionId: integer("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
    value: text("value").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("answers_participant_question").on(t.participantId, t.questionId)],
);

// 紙アンケート（映画会アンケートなど）の回答。1行 = 原票1枚。取り込みで入れ、名前で参加者につなぐ（つなげないものは participant_id が空）。
// 同じ人が時期を変えて何度も答えてもよい（surveyed_on で区別する）
export const surveyResponses = pgTable("survey_responses", {
  id: serial("id").primaryKey(),
  importId: integer("import_id").references(() => imports.id, { onDelete: "set null" }),
  participantId: integer("participant_id").references(() => participants.id, { onDelete: "set null" }),
  eventId: integer("event_id").references(() => events.id, { onDelete: "set null" }),
  // 回答日（アンケートの実施日）
  surveyedOn: date("surveyed_on", { mode: "string" }).notNull(),
  // 人とのつながり方: existing（登録済みの人）| new（この回答で登録した人）| anonymous（無記名）| unlinked（つなげていない）
  link: text("link").notNull().default(""),
  // 名前は人につなぐ・あとでつなぎ直すためだけに使い、管理画面・管理 API には出さない（participants.name と同じ）
  name: text("name"),
  sc: text("sc"),
  activity: text("activity"),
  visitCount: text("visit_count"),
  // 選んだ参加理由（問3）。質問に答えていなければ NULL
  reasons: text("reasons").array(),
  reasonOther: text("reason_other"),
  minutes: integer("minutes"),
  mobilityToday: text("mobility_today"),
  mobilityUsual: text("mobility_usual"),
  age: integer("age"),
  ageNote: text("age_note"),
  gender: text("gender"),
  town: text("town"),
  chome: text("chome"),
  living: text("living"),
  memberStatus: text("member_status"),
  // 所属老人会: 書いたとおり と、同じ会と確認できた名前（できなければ NULL）
  clubRaw: text("club_raw"),
  club: text("club"),
  outing: text("outing"),
  sourceRef: text("source_ref"),
  // シートの「確認事項」
  reviewNote: text("review_note"),
  // 取り込みで足したメモ（つなげなかった理由・登録との食い違い・未確認の表記）
  issues: text("issues").array().notNull().default([]),
  // 登録済みの参加者の空欄に埋めた項目と値（取り消しで戻す）
  filled: jsonb("filled").$type<Record<string, string>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
