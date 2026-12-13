// kioskDevice usecase（受付端末の登録・判定、合言葉の設定）の単体テスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMemoryStore, fakePasscodes } from "./memory.fake.js";
import { createKioskDeviceUsecases } from "./kioskDevice.js";

function setup(kioskOpen = false) {
  const store = createMemoryStore();
  return { store, device: createKioskDeviceUsecases({ settings: store.repos.settings, passcodes: fakePasscodes, kioskOpen }) };
}

test("given 合言葉が未設定 / when 端末を登録 / then 登録できない", async () => {
  const { device } = setup();
  assert.equal(await device.isPasscodeSet(), false);
  assert.equal(await device.register("asagohan"), null);
});

test("given 正しい合言葉 / when 端末を登録 / then 端末の目印が返り、その目印は登録済みと判定される", async () => {
  const { store, device } = setup();
  await device.setPasscode("asagohan");
  assert.equal(await device.register("wrong"), null);
  const tag = await device.register("asagohan");
  // 目印は保存した合言葉ハッシュの先頭16文字から作る（Cookie の中身。今までと同じ形）
  assert.equal(tag, `device|${store.data.settings.get("kioskPasscode")!.slice(0, 16)}`);
  assert.equal(await device.isDevice(tag), true);
  assert.equal(await device.isDevice(null), false);
  assert.equal(await device.isDevice("device|other"), false);
});

test("given 合言葉を変えた / when 古い目印 / then 登録済みと判定されない", async () => {
  const { device } = setup();
  await device.setPasscode("asagohan");
  const tag = await device.register("asagohan");
  await device.setPasscode("yuugohan-new");
  assert.equal(await device.isDevice(tag), false);
});

test("given 試用モード / when 目印なし / then 登録済みとみなす", async () => {
  const { device } = setup(true);
  assert.equal(device.isTrialMode(), true);
  assert.equal(await device.isDevice(null), true);
  assert.equal(setup(false).device.isTrialMode(), false);
});

test("given 合言葉を設定 / when 保存 / then ハッシュで保存され、設定済みになる", async () => {
  const { store, device } = setup();
  await device.setPasscode("asagohan");
  assert.equal(store.data.settings.get("kioskPasscode"), "hashed:asagohan");
  assert.equal(await device.isPasscodeSet(), true);
});
