// 受付端末（iPad）の登録と判定、運営の合言葉。
// 合言葉を一度入れた端末には目印（Cookie の中身）を渡す。合言葉を変えると古い目印は使えなくなる。
import type { Passcodes, SettingRepository } from "./ports.js";

const PASSCODE_KEY = "kioskPasscode";

// kioskOpen=true は試用モード: 端末の登録（合言葉）なしで受付を使え、運営がその場で会を作れる
export type KioskDeviceDeps = { settings: SettingRepository; passcodes: Passcodes; kioskOpen: boolean };
export type KioskDeviceUsecases = ReturnType<typeof createKioskDeviceUsecases>;

const tagOf = (stored: string) => `device|${stored.slice(0, 16)}`;

export function createKioskDeviceUsecases({ settings, passcodes, kioskOpen }: KioskDeviceDeps) {
  return {
    isTrialMode: () => kioskOpen,

    // 合言葉が合えば端末の目印を返す。合わない・未設定なら null
    async register(passcode: string): Promise<string | null> {
      const stored = await settings.get(PASSCODE_KEY);
      if (!stored || !passcodes.verify(passcode, stored)) return null;
      return tagOf(stored);
    },

    async isDevice(tag: string | null | undefined): Promise<boolean> {
      if (kioskOpen) return true;
      const stored = await settings.get(PASSCODE_KEY);
      return !!tag && !!stored && tag === tagOf(stored);
    },

    async isPasscodeSet() {
      return !!(await settings.get(PASSCODE_KEY));
    },

    // 合言葉はハッシュにして保存する
    async setPasscode(passcode: string) {
      await settings.set(PASSCODE_KEY, passcodes.hash(passcode));
    },
  };
}
