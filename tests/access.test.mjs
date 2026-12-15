// 実行: node --test tests/access.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { ACCESS_MAX_AGE, configuredPasscode, createLimiter, createToken, isCrossSite, passcodeMatches, verifyToken } from "../lib/access.ts";

const PASS = "test-passcode-for-unit";

test("合言葉: 正しいものだけ通る", async () => {
  assert.equal(await passcodeMatches(PASS, PASS), true);
  assert.equal(await passcodeMatches(` ${PASS} `, PASS), true);
  for (const bad of ["", "wrong", PASS + "x", null, undefined, { a: 1 }, "x".repeat(500)]) assert.equal(await passcodeMatches(bad, PASS), false);
});

test("合言葉: 未設定・短すぎるものは使わない", () => {
  for (const [v, want] of [["", null], ["short", null], [PASS, PASS]]) {
    process.env.ACCESS_PASSCODE = v;
    assert.equal(configuredPasscode(), want);
  }
  delete process.env.ACCESS_PASSCODE;
});

test("Cookie: 期限切れ・書き換え・合言葉の変更で無効になる", async () => {
  const now = Date.now();
  const t = await createToken(PASS, now);
  assert.equal(await verifyToken(t, PASS, now), true);
  assert.equal(await verifyToken(t, PASS, now + (ACCESS_MAX_AGE + 1) * 1000), false);
  assert.equal(await verifyToken(t, "another-passcode-1", now), false);
  const [exp, sig] = t.split(".");
  assert.equal(await verifyToken(`${Number(exp) + 999}.${sig}`, PASS, now), false);
  for (const bad of [undefined, "", "abc", `${exp}.`, `${exp}.${"0".repeat(64)}`]) assert.equal(await verifyToken(bad, PASS, now), false);
});

test("回数制限: 上限を超えたら待ち時間を返し、時間がたてば戻る", () => {
  const l = createLimiter(2, 1000);
  assert.deepEqual([l.hit("a", 0), l.hit("a", 1), l.hit("a", 2)], [0, 0, 1]);
  assert.equal(l.hit("b", 2), 0);
  assert.equal(l.hit("a", 1001), 0);
});

test("別サイトからの呼び出しを見分ける", () => {
  const h = (o) => new Headers({ host: "persian-learning.vercel.app", ...o });
  assert.equal(isCrossSite(h({})), false);
  assert.equal(isCrossSite(h({ origin: "https://persian-learning.vercel.app", "sec-fetch-site": "same-origin" })), false);
  assert.equal(isCrossSite(h({ origin: "https://evil.example" })), true);
  assert.equal(isCrossSite(h({ origin: "null" })), true);
  assert.equal(isCrossSite(h({ "sec-fetch-site": "cross-site" })), true);
});
