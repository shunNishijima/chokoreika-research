// 合言葉のハッシュ（scrypt）と、会の受付トークンの生成
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { Passcodes } from "../usecase/ports.js";

// 保存形式は `<salt>:<hash>`（hex）
export const scryptPasscodes: Passcodes = {
  hash(passcode) {
    const salt = randomBytes(16).toString("hex");
    return `${salt}:${scryptSync(passcode, salt, 32).toString("hex")}`;
  },
  verify(passcode, stored) {
    const [salt, hash] = stored.split(":");
    const a = scryptSync(passcode, salt, 32);
    const b = Buffer.from(hash, "hex");
    return a.length === b.length && timingSafeEqual(a, b);
  },
};

export const randomToken = () => randomBytes(18).toString("base64url");
