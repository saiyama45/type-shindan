/**
 * 診断結果の偏りチェック（要件 10章ステップ5）。
 *
 * 実行: npm run check:dist            （20000 パターン）
 *       npm run check:dist -- --n 100000
 *
 * 30問×5段階は 5^30 通りあり全部は回せないので、5段階のどれも同じ確率で選ばれる前提で
 * ランダムに回答パターンを作って集計する（乱数の種は固定なので毎回同じ結果になる）。
 * 合計種族値（ランク）の分布だけは、いろいろな答え方の人が混ざった集団（CONFIG.answerStyles）で正確に計算して出す。
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ANSWER_OPTIONS,
  RADAR_FRAME_MAX as FRAME_MAX,
  STAT_KEYS,
  STAT_LABELS,
  TYPE_INFO,
  TYPE_ORDER,
  type Pokemon,
  type Question,
} from "../src/logic/constants.ts";
import { RANKS, diagnose, rawTotalDistribution, rankOf, totalFromPercentile } from "../src/logic/diagnose.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const questions: Question[] = JSON.parse(readFileSync(path.join(ROOT, "src/data/questions.json"), "utf8"));
const pokemon: Pokemon[] = JSON.parse(readFileSync(path.join(ROOT, "public/data/pokemon.json"), "utf8"));

const nArg = process.argv.indexOf("--n");
const N = nArg >= 0 ? Number(process.argv[nArg + 1]) : 20000;

/** 種を固定した乱数（mulberry32） */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pct = (x: number, total = N) => `${((x / total) * 100).toFixed(1).padStart(5)}%`;
const count = <K extends string | number>(m: Map<K, number>, k: K) => m.set(k, (m.get(k) ?? 0) + 1);
const sorted = <K>(m: Map<K, number>) => [...m].sort((a, b) => b[1] - a[1]);
const bar = (ratio: number, width = 30) => "█".repeat(Math.round(ratio * width));

// ---------- 質問データの重み ----------

console.log(`\n=== 質問データ（${questions.length}問）===`);
const typeWeight = new Map<string, number>();
const statWeight = new Map<string, number>();
for (const q of questions)
  for (const c of [q.agree, q.disagree]) {
    for (const [t, v] of Object.entries(c.types)) typeWeight.set(t, (typeWeight.get(t) ?? 0) + v!);
    for (const [k, v] of Object.entries(c.stats)) statWeight.set(k, (statWeight.get(k) ?? 0) + v!);
  }
console.log("タイプ加点の合計:", TYPE_ORDER.map((t) => `${TYPE_INFO[t].ja}${typeWeight.get(t) ?? 0}`).join(" "));
console.log("種族値加点の合計:", STAT_KEYS.map((k) => `${k}${statWeight.get(k) ?? 0}`).join(" "));

// ---------- ランク（全パターンで正確に） ----------

console.log(`\n=== ランク（いろいろな答え方の人の集団で正確に計算、回答スピードのボーナスは除く）===`);
const rankExact = new Map<string, number>();
let below = 0;
for (const [t, p] of [...rawTotalDistribution(questions)].sort((a, b) => a[0] - b[0])) {
  const total = Math.round(totalFromPercentile(below + p / 2));
  rankExact.set(rankOf(total).name, (rankExact.get(rankOf(total).name) ?? 0) + p);
  below += p;
}
for (const r of [...RANKS].reverse()) {
  const p = rankExact.get(r.name) ?? 0;
  console.log(`  ${r.name.padEnd(5, "　")} ${(p * 100).toFixed(1).padStart(5)}% ${bar(p)}`);
}

// ---------- サンプリング ----------

const rand = rng(20261213);
const primary = new Map<string, number>();
const typeCombos = new Map<string, number>();
const topMatch = new Map<string, number>();
const descriptions = new Map<string, number>();
const maxStat = new Map<string, number>();
const topStatKey = new Map<string, number>();
let dual = 0;
let over = 0;
const overCount = new Map<number, number>();
const matchScores: number[] = [];

const started = Date.now();
for (let i = 0; i < N; i++) {
  const answers = questions.map(() => ANSWER_OPTIONS[Math.floor(rand() * ANSWER_OPTIONS.length)].value);
  const r = diagnose(questions, answers, pokemon);
  count(primary, r.types[0]);
  count(typeCombos, r.types.map((t) => TYPE_INFO[t].ja).join("/"));
  if (r.types.length === 2) dual++;
  count(topMatch, r.matches[0].pokemon.name);
  count(descriptions, r.description);
  const values = STAT_KEYS.map((k) => r.stats[k]);
  const m = Math.max(...values);
  count(maxStat, m >= 200 ? "200" : `${Math.floor(m / 20) * 20}〜${Math.floor(m / 20) * 20 + 19}`);
  count(topStatKey, STAT_KEYS[values.indexOf(m)]);
  const o = values.filter((v) => v > FRAME_MAX).length;
  if (o > 0) over++;
  count(overCount, o);
  matchScores.push(Math.round(r.matches[0].score * 100));
}

console.log(`\n=== ここから ${N} パターンのサンプリング（回答スピードは標準・ボーナスなし、${((Date.now() - started) / 1000).toFixed(1)}秒）===`);

console.log(`\n--- 第1タイプ（18種類、理想は各 5.6% 前後）---`);
for (const t of TYPE_ORDER) {
  const c = primary.get(t) ?? 0;
  console.log(`  ${TYPE_INFO[t].ja.padEnd(5, "　")} ${pct(c)} ${bar(c / N, 100)}`);
}
console.log(`複合タイプの割合: ${pct(dual)}   タイプの組み合わせ: ${typeCombos.size} 種類`);
console.log("多い組み合わせ:", sorted(typeCombos).slice(0, 8).map(([k, v]) => `${k} ${pct(v).trim()}`).join(" / "));

console.log(`\n--- 尖り具合 ---`);
console.log(`枠（${FRAME_MAX}）から飛び出す項目がある: ${pct(over)}`);
console.log("  飛び出す項目の数:", [...overCount].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k}個 ${pct(v).trim()}`).join(" / "));
console.log("一番高い項目の値:");
for (const [k, v] of [...maxStat].sort((a, b) => a[0].localeCompare(b[0], "ja", { numeric: true }))) {
  console.log(`  ${k.padEnd(8)} ${pct(v)} ${bar(v / N, 60)}`);
}
console.log(
  "一番高い項目:",
  STAT_KEYS.map((k) => `${STAT_LABELS[k]} ${pct(topStatKey.get(k) ?? 0).trim()}`).join(" / "),
);
console.log("解説文:", sorted(descriptions).slice(0, 8).map(([k, v]) => `${k} ${pct(v).trim()}`).join(" / "));
console.log(`解説文の種類: ${descriptions.size}`);

console.log(`\n--- 一番近いポケモン ---`);
matchScores.sort((a, b) => a - b);
const q = (p: number) => matchScores[Math.floor(p * (matchScores.length - 1))];
console.log(`種類: ${topMatch.size}   一致度 最小 ${q(0)}% / 25% ${q(0.25)}% / 中央 ${q(0.5)}% / 75% ${q(0.75)}% / 最大 ${q(1)}%`);
console.log("多い順:", sorted(topMatch).slice(0, 15).map(([k, v]) => `${k} ${pct(v).trim()}`).join(" / "));
const top1 = sorted(topMatch)[0];
console.log(`最多のポケモンの割合: ${pct(top1[1]).trim()}（${top1[0]}）`);
