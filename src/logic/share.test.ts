import { test } from "node:test";
import assert from "node:assert/strict";
import questionsJson from "../data/questions.json" with { type: "json" };
import type { Question } from "./constants.ts";
import { diagnose } from "./diagnose.ts";
import { QUESTION_SET_VERSION, decodeResult, encodeResult, shareIntentUrl, shareText } from "./share.ts";

const questions = questionsJson as Question[];
const SAMPLE = questions.map((_, i) => [2, 1, 0, -1, -2][i % 5]);

test("URL：保存して復元すると同じ回答・段階に戻る", () => {
  for (const speedLevel of [0, 1, 2, 3, 4]) {
    const search = "?" + encodeResult({ answers: SAMPLE, speedLevel });
    const r = decodeResult(search, questions);
    assert.deepEqual(r, { status: "ok", result: { answers: SAMPLE, speedLevel } });
  }
});

test("URL：回答は画面の並び（0=とてもそう思う）の1桁ずつ", () => {
  const params = new URLSearchParams(encodeResult({ answers: SAMPLE, speedLevel: 3 }));
  assert.equal(params.get("v"), String(QUESTION_SET_VERSION));
  assert.equal(params.get("a"), "012340123401234012340123401234");
  assert.equal(params.get("s"), "3");
});

test("URL：パラメータがなければ none", () => {
  assert.deepEqual(decodeResult("", questions), { status: "none" });
  assert.deepEqual(decodeResult("?utm_source=x", questions), { status: "none" });
});

test("URL：別バージョンは outdated、壊れたものは invalid", () => {
  const a = "0".repeat(questions.length);
  assert.deepEqual(decodeResult(`?v=${QUESTION_SET_VERSION + 1}&a=${a}&s=2`, questions), { status: "outdated" });
  assert.deepEqual(decodeResult(`?v=0&a=${a}&s=2`, questions), { status: "outdated" });
  const invalid = [
    `?a=${a}&s=2`, // バージョンなし
    `?v=abc&a=${a}&s=2`,
    `?v=${QUESTION_SET_VERSION}&s=2`, // 回答なし
    `?v=${QUESTION_SET_VERSION}&a=${a.slice(1)}&s=2`, // 1問足りない
    `?v=${QUESTION_SET_VERSION}&a=${a}0&s=2`, // 1問多い
    `?v=${QUESTION_SET_VERSION}&a=${a.slice(1)}5&s=2`, // 範囲外の数字
    `?v=${QUESTION_SET_VERSION}&a=${a.slice(1)}x&s=2`,
  ];
  for (const search of invalid) assert.equal(decodeResult(search, questions).status, "invalid", search);
});

test("URL：スピードの段階が欠けている・壊れているときは標準（2）", () => {
  const a = "0".repeat(questions.length);
  for (const s of ["", "&s=9", "&s=-1", "&s=1.5", "&s=x"]) {
    const r = decodeResult(`?v=${QUESTION_SET_VERSION}&a=${a}${s}`, questions);
    assert.equal(r.status, "ok", s);
    if (r.status === "ok") assert.equal(r.result.speedLevel, 2, s);
  }
});

test("URL：不正な回答値は保存できない", () => {
  assert.throws(() => encodeResult({ answers: [3], speedLevel: 2 }));
});

test("シェア文：タイプ・ランク・合計・近いポケモンが入る", () => {
  const pokemon = [
    {
      id: 1, speciesId: 1, name: "テストモン", speciesName: "テストモン", formName: null, formKind: "default" as const,
      types: ["fire"], stats: { H: 80, A: 80, B: 80, C: 80, D: 80, S: 80 }, total: 480, sprite: null,
      isFinal: true, isLegendary: false, isMythical: false,
    },
  ];
  const r = diagnose(questions, SAMPLE, pokemon, { speedLevel: 2 });
  const text = shareText(r);
  assert.match(text, /^私がポケモンなら【.+】/);
  assert.ok(text.includes(r.rank.name));
  assert.ok(text.includes(`合計種族値${r.total}`));
  assert.ok(text.includes("一番近いのはテストモン（一致度"));

  // 近いポケモンが読み込めていなくてもシェアできる
  assert.ok(!shareText(diagnose(questions, SAMPLE, [], {})).includes("一番近い"));
});

test("シェアURL：本文・URL・ハッシュタグがエンコードされる", () => {
  const u = new URL(shareIntentUrl("あ&い\nう", "https://example.com/?v=1&a=0"));
  assert.equal(u.searchParams.get("text"), "あ&い\nう");
  assert.equal(u.searchParams.get("url"), "https://example.com/?v=1&a=0");
  assert.equal(u.searchParams.get("hashtags"), "タイプ種族値診断");
});
