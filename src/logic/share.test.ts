import { test } from "node:test";
import assert from "node:assert/strict";
import questionsJson from "../data/questions.json" with { type: "json" };
import type { Question } from "./constants.ts";
import { diagnose } from "./diagnose.ts";
import { NAME_MAX, QUESTION_SET_VERSION, decodeResult, encodeResult, normalizeName, shareIntentUrl, shareText } from "./share.ts";

const questions = questionsJson as Question[];
const SAMPLE = questions.map((_, i) => [2, 1, 0, -1, -2][i % 5]);

test("URL：保存して復元すると同じ回答・段階に戻る", () => {
  for (const speedLevel of [0, 1, 2, 3, 4]) {
    const search = "?" + encodeResult({ answers: SAMPLE, speedLevel });
    const r = decodeResult(search, questions);
    assert.deepEqual(r, { status: "ok", result: { answers: SAMPLE, speedLevel } });
  }
});

test("URL：短い形は r=バージョン1文字＋13文字の英数字だけ", () => {
  for (const answers of [SAMPLE, questions.map(() => 2), questions.map(() => -2)]) {
    for (const speedLevel of [0, 4]) {
      const query = encodeResult({ answers, speedLevel });
      assert.match(query, new RegExp(`^r=${QUESTION_SET_VERSION}[0-9a-zA-Z]{13}$`));
    }
  }
});

test("URL：公開直後の長い形（?v=1&a=…&s=…）は計算が変わったので outdated", () => {
  assert.deepEqual(decodeResult("?v=1&a=012340123401234012340123401234&s=3", questions), { status: "outdated" });
});

test("URL：長い形も今のバージョンなら読める", () => {
  const r = decodeResult(
    `?v=${QUESTION_SET_VERSION}&a=012340123401234012340123401234&s=3&n=${encodeURIComponent("たけし")}`,
    questions,
  );
  assert.deepEqual(r, { status: "ok", result: { answers: SAMPLE, speedLevel: 3, name: "たけし" } });
  // 短い形に直すと同じ結果になる
  if (r.status === "ok") assert.deepEqual(decodeResult("?" + encodeResult(r.result), questions), r);
});

test("URL：短い形の別バージョンは outdated、壊れたものは invalid", () => {
  const code = encodeResult({ answers: SAMPLE, speedLevel: 2 }).slice(3); // "r=1" の後ろ
  assert.deepEqual(decodeResult(`?r=${QUESTION_SET_VERSION + 1}${code}`, questions), { status: "outdated" });
  for (const r of [
    "",
    `x${code}`, // バージョンが数字でない
    `${QUESTION_SET_VERSION}${code.slice(1)}`, // 1文字足りない
    `${QUESTION_SET_VERSION}${code}0`, // 1文字多い
    `${QUESTION_SET_VERSION}${code.slice(1)}-`, // 使わない文字
    `${QUESTION_SET_VERSION}ZZZZZZZZZZZZZ`, // 31桁に収まらない大きさ
  ]) {
    assert.deepEqual(decodeResult(`?r=${encodeURIComponent(r)}`, questions), { status: "invalid" }, r);
  }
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

  // 名前があれば「◯◯が」
  assert.match(shareText(r, "たけし"), /^たけしがポケモンなら【/);
  assert.match(shareText(r, "   "), /^私がポケモンなら【/);

  // 近いポケモンが読み込めていなくてもシェアできる
  assert.ok(!shareText(diagnose(questions, SAMPLE, [], {})).includes("一番近い"));
});

test("シェアURL：本文・ハッシュタグ・URL を1つの本文にまとめ、先頭に空行を入れない", () => {
  const u = new URL(shareIntentUrl("あ&い\nう", "https://example.com/?r=1abc&n=x"));
  assert.equal(u.searchParams.get("text"), "あ&い\nう\n#タイプ種族値診断\nhttps://example.com/?r=1abc&n=x");
  assert.equal(u.searchParams.get("url"), null);
  assert.equal(u.searchParams.get("hashtags"), null);
});

test("名前：URL に入れて復元できる（日本語・記号もそのまま）", () => {
  for (const name of ["たけし", "ピカ&チュウ", "A B", "🔥炎の男🔥"]) {
    const r = decodeResult("?" + encodeResult({ answers: SAMPLE, speedLevel: 2, name }), questions);
    assert.equal(r.status, "ok");
    if (r.status === "ok") assert.equal(r.result.name, name);
  }
});

test("名前：なし・空白だけなら URL に入れない", () => {
  for (const name of [undefined, "", "   "]) {
    const query = encodeResult({ answers: SAMPLE, speedLevel: 2, name });
    assert.equal(new URLSearchParams(query).has("n"), false);
    const r = decodeResult("?" + query, questions);
    if (r.status === "ok") assert.equal("name" in r.result, false);
  }
});

test("名前：制御文字を消し、空白をまとめ、上限の文字数で切る", () => {
  assert.equal(normalizeName("  た\nけ\u0000し  "), "たけし");
  assert.equal(normalizeName("a   b"), "a b");
  assert.equal(normalizeName("\u202Eabc"), "abc"); // 文字の向きを反転させる制御文字
  assert.equal([...normalizeName("あ".repeat(30))!].length, NAME_MAX);
  assert.equal(normalizeName("🔥".repeat(20)), "🔥".repeat(NAME_MAX)); // 絵文字も1文字
});

test("名前：URL を書き換えて長い名前を入れても上限で切られる", () => {
  const a = "0".repeat(questions.length);
  const r = decodeResult(`?v=${QUESTION_SET_VERSION}&a=${a}&s=2&n=${encodeURIComponent("x".repeat(500))}`, questions);
  assert.equal(r.status, "ok");
  if (r.status === "ok") assert.equal(r.result.name, "x".repeat(NAME_MAX));
});
