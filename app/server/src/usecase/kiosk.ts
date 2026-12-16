// 受付（iPad・ネコ受付）の処理。HTTP（Cookie・ヘッダー・ステータスコード）は知らない。
import type { KioskDeviceUsecases } from "./kioskDevice.js";
import { isValidEventDate, tokyoDate } from "../domain/dates.js";
import { nextCode } from "../domain/metrics.js";
import type {
  AttendanceRepository, ClubActivityRepository, EventRecord, EventRepository, OptionRepository, ParticipantAttributes,
  ParticipantRecord, ParticipantRepository, QuestionRepository,
} from "./ports.js";
import type { SurveyUsecases } from "./survey.js";

export type KioskDeps = {
  events: EventRepository;
  clubActivities: ClubActivityRepository;
  options: OptionRepository;
  questions: QuestionRepository;
  participants: ParticipantRepository;
  attendances: AttendanceRepository;
  device: KioskDeviceUsecases;
  survey: SurveyUsecases;
  // 現在時刻と受付トークンの生成（テストで固定できるように外から渡す）
  now: () => Date;
  newToken: () => string;
};
export type KioskUsecases = ReturnType<typeof createKioskUsecases>;

// 受付での登録の入力（http で形と選択肢を検証済みのもの）
export type RegistrationInput = Partial<ParticipantAttributes> & {
  consent: boolean;
  mood?: number | null;
  // 追加した質問への回答（キーは質問ID）
  extra?: Record<string, string>;
};
// 会を始めた結果。日付が使えない（ありえない日付・2000年より前・1年より先）ときは作らない
export type StartEventResult =
  | { ok: true; created: boolean; event: EventRecord }
  | { ok: false; error: "invalid-date" };
export type CheckResult =
  | { status: "unknown"; code: string }
  | { status: "ok" | "already" | "not-checked-in"; participant: ParticipantRecord };

const DAY_MS = 24 * 60 * 60 * 1000;
// 受付で選べる会は直近60日（UTC の日付で切る）
const RECENT_DAYS = 60;
// ID の衝突（同時の登録）で取り直す回数
const REGISTER_ATTEMPTS = 5;
const padCode = (code: string) => code.padStart(4, "0");

export function createKioskUsecases(deps: KioskDeps) {
  const { events, clubActivities, options, questions, participants, attendances, device, survey, now, newToken } = deps;

  // 追加した質問への回答を確かめる（最初からある質問は不可、選択式は選択肢の中から）
  async function validExtra(extra: [string, string][]) {
    if (!extra.length) return true;
    const qs = await questions.findByIds(extra.map(([k]) => Number(k)).filter(Number.isInteger));
    return extra.every(([k, v]) => {
      const q = qs.find((x) => x.id === Number(k));
      return !!q && !q.builtin && (q.type !== "single" || q.options.includes(v));
    });
  }

  return {
    // 会ごとの受付は「登録済み端末（試用モードを含む）」か「その会の受付トークン」で許可する
    async authorizeEvent(id: number, auth: { deviceTag: string | null; token: string | null }): Promise<EventRecord | null> {
      const ev = await events.findById(id);
      if (!ev) return null;
      if (await device.isDevice(auth.deviceTag)) return ev;
      return auth.token !== null && auth.token === ev.kioskToken ? ev : null;
    },

    async clubs() {
      return (await options.lists()).club;
    },

    // 活動名は老人会ごとに保存して端末間で共有する。過去に開いた会の種類も候補に出す
    async activities(club: string) {
      const [saved, historical] = await Promise.all([clubActivities.namesByClub(club), events.kindsByHost(club)]);
      return [...new Set([...saved, ...historical])];
    },

    async addActivity(club: string, name: string) {
      await clubActivities.add(club, name);
    },

    async recentEvents(club: string) {
      const since = new Date(now().getTime() - RECENT_DAYS * DAY_MS).toISOString().slice(0, 10);
      return events.listByHostSince(club, since);
    },

    // 試用モード: 運営が「老人会」「会の種類」「日付（省略時は東京の今日）」を入れて会を始める（同じ組み合わせなら同じ会を開く）
    async startEvent({ club, kind, nextDate, date }: { club: string; kind: string; nextDate?: string | null; date?: string | null }): Promise<StartEventResult> {
      const today = tokyoDate(now());
      const eventDate = date ?? today;
      if (!isValidEventDate(eventDate, today)) return { ok: false, error: "invalid-date" };
      await options.addClub(club);
      const found = await events.findByDateHostKind(eventDate, club, kind);
      if (found) {
        if (nextDate && found.nextDate !== nextDate) await events.setNextDate(found.id, nextDate);
        return { ok: true, created: false, event: found };
      }
      const event = await events.create({ date: eventDate, kind, host: club, nextDate: nextDate ?? null, kioskToken: newToken() });
      return { ok: true, created: true, event };
    },

    // 受付画面に出す選択肢と質問
    async session() {
      return { options: await survey.optionLists(), questions: await survey.listQuestions(true) };
    },

    // 初めての人の登録。ID を振り、その会に出席させる。同意しない人の名前・属性・回答は保存しない
    async register(ev: EventRecord, a: RegistrationInput): Promise<{ ok: true; participant: ParticipantRecord } | { ok: false }> {
      const attributes: Partial<ParticipantAttributes> = a.consent
        ? { name: a.name || null, ageGroup: a.ageGroup ?? null, gender: a.gender ?? null, town: a.town ?? null, club: a.club ?? null, trigger: a.trigger ?? null, livingAlone: a.livingAlone ?? null, mobility: a.mobility ?? null, birthYear: a.birthYear ?? null }
        : {};
      const extra = Object.entries(a.extra ?? {});
      if (!(await validExtra(extra))) return { ok: false };
      const answers = a.consent ? extra.map(([k, v]) => ({ questionId: Number(k), value: v })) : [];
      // ID の重複は一意制約で防ぎ、衝突したら取り直す
      for (let i = 1; ; i++) {
        try {
          const participant = await participants.register({ consent: a.consent, attributes, eventId: ev.id, moodBefore: a.mood ?? null, answers }, nextCode);
          return { ok: true, participant };
        } catch (e) {
          if (i >= REGISTER_ATTEMPTS) throw e;
        }
      }
    },

    // 前に登録した人が ID で入る
    async checkIn(ev: EventRecord, code: string, mood: number | null | undefined): Promise<CheckResult> {
      const p = await participants.findByCode(padCode(code));
      if (!p) return { status: "unknown", code: padCode(code) };
      const inserted = await attendances.checkIn(ev.id, p.id, mood ?? null);
      return { status: inserted ? "ok" : "already", participant: p };
    },

    // 帰るときに ID を入れる
    async checkOut(ev: EventRecord, code: string, mood: number | null | undefined): Promise<CheckResult> {
      const p = await participants.findByCode(padCode(code));
      if (!p) return { status: "unknown", code: padCode(code) };
      const updated = await attendances.checkOut(ev.id, p.id, { at: now(), moodAfter: mood ?? null });
      return { status: updated ? "ok" : "not-checked-in", participant: p };
    },
  };
}
