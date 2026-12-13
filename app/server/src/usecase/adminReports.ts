// 管理の集計系（/api/admin の demo・dashboard・report・export）。
// 参加者の全列（名前を含む）は集計の関数に渡すだけで、返す値・CSV には出さない（#4）。
import { tokyoDate } from "../domain/dates.js";
import { DEMO_CLUBS, DEMO_PLACE, generateDemo } from "../domain/demo.js";
import { nextCode } from "../domain/metrics.js";
import type { DemoRepository, OptionRepository } from "./ports.js";

export type AdminReportsDeps = {
  demo: DemoRepository;
  options: OptionRepository;
  // 会の受付トークンを作る（実装は infra/crypto.ts の randomToken）
  newToken: () => string;
  now: () => Date;
};
export type AdminReportsUsecases = ReturnType<typeof createAdminReportsUsecases>;

export function createAdminReportsUsecases({ demo, options, newToken, now }: AdminReportsDeps) {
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

  return { demoPresent, addDemo, removeDemo };
}
