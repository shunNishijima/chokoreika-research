// 受付（iPad・ネコ受付）の処理。HTTP（Cookie・ヘッダー・ステータスコード）は知らない。
import type { KioskDeviceUsecases } from "./kioskDevice.js";
import type { ClubActivityRepository, EventRecord, EventRepository, OptionRepository } from "./ports.js";
import type { SurveyUsecases } from "./survey.js";

export type KioskDeps = {
  events: EventRepository;
  clubActivities: ClubActivityRepository;
  options: OptionRepository;
  device: KioskDeviceUsecases;
  survey: SurveyUsecases;
  // 現在時刻と受付トークンの生成（テストで固定できるように外から渡す）
  now: () => Date;
  newToken: () => string;
};
export type KioskUsecases = ReturnType<typeof createKioskUsecases>;

const DAY_MS = 24 * 60 * 60 * 1000;
// 受付で選べる会は直近60日（UTC の日付で切る）
const RECENT_DAYS = 60;
const tokyoDate = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });

export function createKioskUsecases(deps: KioskDeps) {
  const { events, clubActivities, options, device, survey, now, newToken } = deps;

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

    // 試用モード: 運営が「老人会」と「会の種類」を入れて今日の会を始める（同じ組み合わせなら同じ会を開く）
    async startEvent({ club, kind, nextDate }: { club: string; kind: string; nextDate?: string | null }): Promise<{ created: boolean; event: EventRecord }> {
      const today = tokyoDate(now());
      await options.addClub(club);
      const found = await events.findByDateHostKind(today, club, kind);
      if (found) {
        if (nextDate && found.nextDate !== nextDate) await events.setNextDate(found.id, nextDate);
        return { created: false, event: found };
      }
      const event = await events.create({ date: today, kind, host: club, nextDate: nextDate ?? null, kioskToken: newToken() });
      return { created: true, event };
    },

    // 受付画面に出す選択肢と質問
    async session() {
      return { options: await survey.optionLists(), questions: await survey.listQuestions(true) };
    },
  };
}
