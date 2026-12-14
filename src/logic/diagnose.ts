/**
 * 診断ロジック（要件 4章）。UI に依存しない純粋な関数だけを置く。
 * 同じ質問データ・同じ回答・同じ回答スピード段階なら必ず同じ結果になる（ランダム要素なし）。
 *
 * 回答は16Personalities 風の5段階（+2 とてもそう思う 〜 -2 まったくそう思わない）。
 * そう思うほど質問の agree の加点が、そう思わないほど disagree の加点が入る（強く答えると2倍）。
 */
import {
  ANSWER_OPTIONS,
  STAT_KEYS,
  TYPE_ORDER,
  type AnswerValue,
  type Effect,
  type FormKind,
  type Pokemon,
  type Question,
  type StatKey,
  type Stats,
  type TypeName,
} from "./constants.ts";
import { speedLevel, type SpeedLevel } from "./speed.ts";

/** 回答 = 各質問への AnswerValue（questions と同じ並び） */
export type Answers = readonly number[];

// ---------- 調整用パラメータ（あとでチューニングする値はここに集める） ----------

export const CONFIG = {
  /** 各種族値の基礎値（4.3） */
  baseStat: 40,
  statMin: 5,
  statMax: 200,
  totalMin: 300,
  totalMax: 720,
  /**
   * 合計の基準にする「いろいろな人の答え方」。強く答える人ほど強さのスコアが上下に大きく振れるので、
   * 答え方の違う人が混ざった集団の中で下から何割かを見て、ランクの割合をそろえる。
   * share：集団の中の割合 / p：その人が各回答（+2, +1, 0, -1, -2）を選ぶ確率
   */
  answerStyles: [
    { name: "控えめ", share: 0.15, p: { 2: 0.05, 1: 0.3, 0: 0.3, [-1]: 0.3, [-2]: 0.05 } },
    { name: "ふつう", share: 0.35, p: { 2: 0.15, 1: 0.25, 0: 0.2, [-1]: 0.25, [-2]: 0.15 } },
    { name: "はっきり", share: 0.35, p: { 2: 0.25, 1: 0.2, 0: 0.1, [-1]: 0.2, [-2]: 0.25 } },
    { name: "極端", share: 0.15, p: { 2: 0.4, 1: 0.05, 0: 0.1, [-1]: 0.05, [-2]: 0.4 } },
  ] as readonly { name: string; share: number; p: Readonly<Record<AnswerValue, number>> }[],
  /**
   * 合計種族値の出方：[answerStyles の集団の中で下から何割, 合計] を折れ線でつなぐ。
   * 進化前 15% / 中堅 30% / エース級 35% / 600族 17% / 伝説級 3%（伝説級は自慢したくなる珍しさに）
   */
  totalCurve: [
    [0, 300],
    [0.15, 400],
    [0.45, 500],
    [0.8, 600],
    [0.97, 680],
    [1, 720],
  ] as readonly (readonly [number, number])[],
  /** 配分の尖らせ具合（1 = 加点の比のまま。大きいほど得意な項目が突出する） */
  spike: 2.2,
  /** 2位タイプのスコアが1位のこの割合以上なら複合タイプ（4.4） */
  dualTypeRatio: 0.88,
  /** 配分の形の角度差がこれ（ラジアン）で形の一致度 0% */
  shapeMaxAngle: 0.7,
  /** 合計種族値の差がこれで強さの一致度 0% */
  totalMaxDiff: 300,
  /** 一致度のうち「形」の重み（残りが「強さ」） */
  shapeWeight: 0.7,
  /** タイプが1つ一致するごとに一致度へ足すボーナス（4.5 のオプション） */
  typeBonus: 0.02,
} as const;

// ---------- 回答 → 加点 ----------

const ANSWER_VALUES = ANSWER_OPTIONS.map((o) => o.value);
const EMPTY: Effect = { types: {}, stats: {} };

/** 1つの回答で入る加点。強く答えるほど大きい（±2 で2倍、±1 で1倍、0 は加点なし） */
export function effectOf(q: Question, value: number): Effect {
  if (value === 0) return EMPTY;
  const base = value > 0 ? q.agree : q.disagree;
  const m = Math.abs(value);
  const scale = <K extends string>(r: Partial<Record<K, number>>) =>
    Object.fromEntries(Object.entries(r).map(([k, v]) => [k, (v as number) * m])) as Partial<Record<K, number>>;
  return { types: scale(base.types), stats: scale(base.stats) };
}

// ---------- 入力チェック ----------

export function isAnswerValue(v: unknown): v is AnswerValue {
  return typeof v === "number" && (ANSWER_VALUES as number[]).includes(v);
}

export function validateAnswers(questions: readonly Question[], answers: Answers): void {
  if (answers.length !== questions.length) {
    throw new Error(`回答数が質問数と一致しません（質問 ${questions.length} / 回答 ${answers.length}）`);
  }
  answers.forEach((a, i) => {
    if (!isAnswerValue(a)) throw new Error(`質問 ${questions[i].id} の回答 ${a} は範囲外です`);
  });
}

// ---------- 種族値（4.3） ----------

function zeroStats(): Stats {
  return { H: 0, A: 0, B: 0, C: 0, D: 0, S: 0 };
}

function sumStats(s: Partial<Stats>): number {
  return STAT_KEYS.reduce((t, k) => t + (s[k] ?? 0), 0);
}

/** 基礎値 + 回答の加点（スケーリング前） */
export function rawStats(questions: readonly Question[], answers: Answers): Stats {
  const s = zeroStats();
  for (const k of STAT_KEYS) s[k] = CONFIG.baseStat;
  answers.forEach((a, i) => {
    const add = effectOf(questions[i], a).stats;
    for (const k of STAT_KEYS) s[k] += add[k] ?? 0;
  });
  return s;
}

// ---------- 合計の強さ（質問の power） ----------

/**
 * 強さのスコア：各回答（+2〜-2）× 質問の power を足したもの。
 * 「強さ側」に強く答えるほど上がり、反対側に強く答えるほど下がる。どちらでもないは 0。
 */
export function powerScore(questions: readonly Question[], answers: Answers): number {
  return answers.reduce((t, a, i) => t + a * questions[i].power, 0);
}

/** この質問セットで取りうる強さのスコアの最小・最大 */
export function powerRange(questions: readonly Question[]): { min: number; max: number } {
  const max = questions.reduce((t, q) => t + Math.abs(q.power) * 2, 0);
  return { min: -max, max };
}

const distributionCache = new WeakMap<readonly Question[], Map<number, number>>();

/**
 * 強さのスコアの分布。CONFIG.answerStyles の集団で、答え方ごとに分布を出して割合で混ぜる。
 * 戻り値は スコア → 割合（全部足すと 1）。
 */
export function powerDistribution(questions: readonly Question[]): Map<number, number> {
  const cached = distributionCache.get(questions);
  if (cached) return cached;
  const mixed = new Map<number, number>();
  for (const style of CONFIG.answerStyles) {
    for (const [t, p] of powerDistributionFor(questions, style.p)) {
      mixed.set(t, (mixed.get(t) ?? 0) + p * style.share);
    }
  }
  distributionCache.set(questions, mixed);
  return mixed;
}

/**
 * 各回答を p の確率で選ぶ人の、強さのスコアの分布。
 * スコアは整数なので、質問ごとに畳み込めば 5^30 通りを数え上げなくても正確に出せる。
 */
export function powerDistributionFor(
  questions: readonly Question[],
  p: Readonly<Record<AnswerValue, number>>,
): Map<number, number> {
  let dist = new Map<number, number>([[0, 1]]);
  for (const q of questions) {
    if (q.power === 0) continue;
    const next = new Map<number, number>();
    for (const [total, prob] of dist) {
      for (const v of ANSWER_VALUES) {
        const t = total + v * q.power;
        next.set(t, (next.get(t) ?? 0) + prob * p[v as AnswerValue]);
      }
    }
    dist = next;
  }
  return dist;
}

/** いろいろな人の中で、この強さのスコアが下から何割の位置か（0〜1）。同点は真ん中を取る */
export function powerPercentile(questions: readonly Question[], score: number): number {
  let below = 0;
  let equal = 0;
  for (const [t, p] of powerDistribution(questions)) {
    if (t < score) below += p;
    else if (t === score) equal += p;
  }
  // 割合の足し算で 1.0000000000000004 のような誤差が出るので 0〜1 に収める
  return Math.min(1, Math.max(0, below + equal / 2));
}

/** 下から何割の位置か → 合計種族値。CONFIG.totalCurve を折れ線でつなぐ */
export function totalFromPercentile(p: number): number {
  const curve = CONFIG.totalCurve;
  for (let i = 1; i < curve.length; i++) {
    const [p0, t0] = curve[i - 1];
    const [p1, t1] = curve[i];
    if (p <= p1) return t0 + ((p - p0) / (p1 - p0)) * (t1 - t0);
  }
  return curve[curve.length - 1][1];
}

/**
 * 合計を target に保ったまま、重みに比例して配分する。
 * 200 を超える項目は 200 で止め、あふれた分を残りの項目に配り直す（5 未満も同様に 5 に上げる）。
 */
function distribute(weights: Stats, target: number): Stats {
  const out = zeroStats();
  const fixed = new Set<StatKey>();
  for (let iter = 0; iter < STAT_KEYS.length; iter++) {
    const free = STAT_KEYS.filter((k) => !fixed.has(k));
    const rest = target - [...fixed].reduce((t, k) => t + out[k], 0);
    const w = free.reduce((t, k) => t + weights[k], 0);
    let changed = false;
    for (const k of free) {
      out[k] = (weights[k] / w) * rest;
      if (out[k] > CONFIG.statMax) {
        out[k] = CONFIG.statMax;
        fixed.add(k);
        changed = true;
      } else if (out[k] < CONFIG.statMin) {
        out[k] = CONFIG.statMin;
        fixed.add(k);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return out;
}

/**
 * 最大剰余法で丸める：各値を整数にしつつ、合計を round(sum) に保つ。
 * 同じ端数なら STAT_KEYS 順で優先（決定的）。
 */
function roundPreservingTotal(s: Stats): Stats {
  const target = Math.round(sumStats(s));
  const out = zeroStats();
  for (const k of STAT_KEYS) out[k] = Math.floor(s[k]);
  let rest = target - sumStats(out);
  const byFraction = [...STAT_KEYS].sort((a, b) => s[b] - Math.floor(s[b]) - (s[a] - Math.floor(s[a])));
  for (const k of byFraction) {
    if (rest <= 0) break;
    out[k]++;
    rest--;
  }
  return out;
}

const statScaleCache = new WeakMap<readonly Question[], Stats>();

/**
 * 項目ごとの出やすさをそろえる補正（タイプの補正と同じ考え方）。
 * 質問データ全体で加点が多い項目ほど伸びやすいので、
 * 「ランダムに答えたときの加点の期待値」が全項目で同じになるように掛ける倍率を返す。
 */
export function statScale(questions: readonly Question[]): Stats {
  const cached = statScaleCache.get(questions);
  if (cached) return cached;
  const expected = zeroStats();
  for (const q of questions) {
    for (const v of ANSWER_VALUES) {
      const e = effectOf(q, v).stats;
      for (const k of STAT_KEYS) expected[k] += (e[k] ?? 0) / ANSWER_VALUES.length;
    }
  }
  const mean = sumStats(expected) / STAT_KEYS.length;
  const scale = zeroStats();
  for (const k of STAT_KEYS) scale[k] = expected[k] > 0 ? mean / expected[k] : 1;
  statScaleCache.set(questions, scale);
  return scale;
}

/**
 * 回答から種族値を計算する（回答スピードのボーナスは含まない）。
 *
 * - 合計：強さのスコア（powerScore）が「いろいろな人の中で下から何割か」を求め、
 *   CONFIG.totalCurve でランクの出やすさを決めたうえで 300〜720 に対応させる。
 *   スコアが高いほど合計も高くなる（順番は変わらない）。質問を入れ替えてもランクの割合が崩れない。
 * - 配分の形：(基礎値 + 加点×項目ごとの補正) を CONFIG.spike 乗して比で配る。1 より大きいほど得意な項目が尖る。
 * - 各項目は 5〜200。200 で止まった分は他の項目に回し、合計は保つ。
 */
export function calcStats(questions: readonly Question[], answers: Answers): Stats {
  validateAnswers(questions, answers);
  const raw = rawStats(questions, answers);
  const targetTotal = totalFromPercentile(powerPercentile(questions, powerScore(questions, answers)));

  const scale = statScale(questions);
  const weights = zeroStats();
  for (const k of STAT_KEYS) {
    const points = raw[k] - CONFIG.baseStat;
    weights[k] = (CONFIG.baseStat + points * scale[k]) ** CONFIG.spike;
  }
  return roundPreservingTotal(distribute(weights, targetTotal));
}

/**
 * 回答スピードのボーナスを足す。結果画面で「すばやさ +20」とそのまま見せるため、
 * 合計の調整はせず足すだけ（各項目は 200 まで。合計は最大 720 + 20 になりうる）。
 */
export function applySpeedBonus(stats: Stats, level: SpeedLevel): { stats: Stats; bonus: Partial<Stats> } {
  const out = { ...stats };
  const bonus: Partial<Stats> = {};
  for (const k of STAT_KEYS) {
    const add = level.bonus[k] ?? 0;
    if (!add) continue;
    const next = Math.min(CONFIG.statMax, out[k] + add);
    if (next > out[k]) bonus[k] = next - out[k];
    out[k] = next;
  }
  return { stats: out, bonus };
}

export function totalOf(s: Stats): number {
  return sumStats(s);
}

// ---------- タイプ（4.4） ----------

export function typeScores(questions: readonly Question[], answers: Answers): Record<TypeName, number> {
  validateAnswers(questions, answers);
  const scores = Object.fromEntries(TYPE_ORDER.map((t) => [t, 0])) as Record<TypeName, number>;
  answers.forEach((a, i) => {
    for (const [t, v] of Object.entries(effectOf(questions[i], a).types)) {
      scores[t as TypeName] += v ?? 0;
    }
  });
  return scores;
}

/**
 * タイプの出やすさをそろえる補正。
 * 質問データ全体でたくさん加点されるタイプほど有利になるので、
 * 各タイプのスコアを「ランダムに答えたときの1問あたりの期待値の合計」で割ってそろえる。
 * 一度も加点されないタイプは 0 のまま。
 */
export function normalizeTypeScores(
  questions: readonly Question[],
  scores: Record<TypeName, number>,
): Record<TypeName, number> {
  const expected = Object.fromEntries(TYPE_ORDER.map((t) => [t, 0])) as Record<TypeName, number>;
  for (const q of questions) {
    for (const v of ANSWER_VALUES) {
      for (const [t, x] of Object.entries(effectOf(q, v).types)) {
        expected[t as TypeName] += (x ?? 0) / ANSWER_VALUES.length;
      }
    }
  }
  return Object.fromEntries(
    TYPE_ORDER.map((t) => [t, expected[t] > 0 ? scores[t] / expected[t] : 0]),
  ) as Record<TypeName, number>;
}

/** スコア順にタイプを決める。同点は TYPE_ORDER（図鑑順）で前のものを優先 */
export function decideTypes(scores: Record<TypeName, number>): TypeName[] {
  const ranked = [...TYPE_ORDER].sort((a, b) => scores[b] - scores[a] || TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b));
  const [first, second] = ranked;
  if (scores[first] <= 0) return ["normal"];
  if (scores[second] > 0 && scores[second] >= scores[first] * CONFIG.dualTypeRatio) return [first, second];
  return [first];
}

// ---------- 途中予告（セクションの区切りで「ここまでのあなたは…」を出す） ----------

export type Preview = { type: TypeName; stat: StatKey };

/** ここまでに答えた質問だけで、一番強いタイプと一番伸びている項目を出す */
export function preview(questions: readonly Question[], answeredSoFar: Answers): Preview {
  const qs = questions.slice(0, answeredSoFar.length);
  const [type] = decideTypes(normalizeTypeScores(qs, typeScores(qs, answeredSoFar)));
  const raw = rawStats(qs, answeredSoFar);
  const stat = [...STAT_KEYS].sort((a, b) => raw[b] - raw[a] || STAT_KEYS.indexOf(a) - STAT_KEYS.indexOf(b))[0];
  return { type, stat };
}

// ---------- 根拠（なぜこの数値・タイプなのか） ----------

export type Reason = { question: Question; value: number; points: number };

/** 回答のうち、指定した項目・タイプ・合計の強さ（power）を押し上げたものを効いた順に */
export function reasonsFor(
  questions: readonly Question[],
  answers: Answers,
  target: { stat: StatKey } | { type: TypeName } | { power: true },
  limit = 3,
): Reason[] {
  return answers
    .map((value, i) => {
      const q = questions[i];
      const e = effectOf(q, value);
      const points =
        "power" in target ? value * q.power : "stat" in target ? (e.stats[target.stat] ?? 0) : (e.types[target.type] ?? 0);
      return { question: q, value, points };
    })
    .filter((r) => r.points > 0)
    .sort((a, b) => b.points - a.points || questions.indexOf(a.question) - questions.indexOf(b.question))
    .slice(0, limit);
}

/**
 * 合計を支える強さを一言で（例：["逆境への強さ", "頭脳"]）。強さ側に強く答えた質問の trait を効いた順に。
 * 質問と回答そのものは見せない（合計を狙って答えを変えにくくするため）。
 */
export function strengthTraits(questions: readonly Question[], answers: Answers, limit = 2): string[] {
  const traits = reasonsFor(questions, answers, { power: true }, questions.length)
    .map((r) => r.question.trait)
    .filter((t): t is string => !!t);
  return [...new Set(traits)].slice(0, limit);
}

// ---------- ランク・解説文 ----------

export type Rank = { name: string; min: number };

/** 合計種族値のランク（要件 2章）。min の大きい順 */
export const RANKS: readonly Rank[] = [
  { name: "伝説級", min: 680 },
  { name: "600族", min: 600 },
  { name: "エース級", min: 500 },
  { name: "中堅", min: 400 },
  { name: "進化前", min: 0 },
];

export function rankOf(total: number): Rank {
  return RANKS.find((r) => total >= r.min)!;
}

const STAT_PREFIX: Record<StatKey, string> = {
  H: "体力自慢",
  A: "攻撃特化",
  B: "防御特化",
  C: "特攻特化",
  D: "特防特化",
  S: "素早さ特化",
};
const STAT_ROLE: Record<StatKey, string> = {
  H: "耐久型",
  A: "物理アタッカー型",
  B: "物理受け型",
  C: "特殊アタッカー型",
  D: "特殊受け型",
  S: "高速型",
};

/** 一言の解説文（例：「素早さ特化の物理アタッカー型」） */
export function describe(s: Stats): string {
  const values = STAT_KEYS.map((k) => s[k]);
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  if (Math.max(...values) - Math.min(...values) <= avg * 0.2) return "スキのないバランス型";
  const [top, second] = [...STAT_KEYS].sort((a, b) => s[b] - s[a] || STAT_KEYS.indexOf(a) - STAT_KEYS.indexOf(b));
  return `${STAT_PREFIX[top]}の${STAT_ROLE[second]}`;
}

// ---------- 一番近い実在ポケモン（4.5） ----------

export type MatchOptions = {
  /** 比較対象に含めるフォルム（9章で未決。既定は通常の姿のみ） */
  formKinds?: readonly FormKind[];
  /** 最終進化形＋進化しないポケモンだけにする */
  finalOnly?: boolean;
  includeLegendary?: boolean;
  includeMythical?: boolean;
  /** タイプ一致を優遇する */
  typeBonus?: boolean;
  limit?: number;
};

const DEFAULT_MATCH_OPTIONS: Required<MatchOptions> = {
  formKinds: ["default"],
  finalOnly: true,
  includeLegendary: true,
  includeMythical: true,
  typeBonus: true,
  limit: 3,
};

export type Match = {
  pokemon: Pokemon;
  /** 0〜1。表示は Math.round(score * 100) % */
  score: number;
  shapeScore: number;
  totalScore: number;
};

function cosine(a: Stats, b: Stats): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const k of STAT_KEYS) {
    dot += a[k] * b[k];
    na += a[k] ** 2;
    nb += b[k] ** 2;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/**
 * 一致度 = 形（配分）の一致度 × 0.7 + 強さ（合計）の一致度 × 0.3 (+ タイプボーナス)
 *  - 形：各項目を合計で割った配分ベクトルのコサイン類似度を角度にして、0〜shapeMaxAngle を 100〜0% に対応
 *    （正の値どうしのコサインは 0.9 前後に固まりやすいので、角度にして差を見やすくする）
 *  - 強さ：合計の差 0〜totalMaxDiff を 100〜0% に対応
 */
export function similarity(
  mine: Stats,
  myTypes: readonly string[],
  p: Pokemon,
  useTypeBonus = DEFAULT_MATCH_OPTIONS.typeBonus,
): Omit<Match, "pokemon"> {
  const angle = Math.acos(Math.min(1, cosine(mine, p.stats)));
  const shapeScore = Math.max(0, 1 - angle / CONFIG.shapeMaxAngle);
  const totalScore = Math.max(0, 1 - Math.abs(totalOf(mine) - p.total) / CONFIG.totalMaxDiff);
  let score = shapeScore * CONFIG.shapeWeight + totalScore * (1 - CONFIG.shapeWeight);
  if (useTypeBonus) score += CONFIG.typeBonus * p.types.filter((t) => myTypes.includes(t)).length;
  return { score: Math.min(1, score), shapeScore, totalScore };
}

export function filterCandidates(all: readonly Pokemon[], options: MatchOptions = {}): Pokemon[] {
  const o = { ...DEFAULT_MATCH_OPTIONS, ...options };
  return all.filter(
    (p) =>
      o.formKinds.includes(p.formKind) &&
      (!o.finalOnly || p.isFinal) &&
      (o.includeLegendary || !p.isLegendary) &&
      (o.includeMythical || !p.isMythical),
  );
}

/** 近い順に limit 匹。同点は ID の小さい順 */
export function findClosest(
  mine: Stats,
  myTypes: readonly string[],
  all: readonly Pokemon[],
  options: MatchOptions = {},
): Match[] {
  const o = { ...DEFAULT_MATCH_OPTIONS, ...options };
  return filterCandidates(all, o)
    .map((p) => ({ pokemon: p, ...similarity(mine, myTypes, p, o.typeBonus) }))
    .sort((a, b) => b.score - a.score || a.pokemon.id - b.pokemon.id)
    .slice(0, o.limit);
}

// ---------- まとめ ----------

export type DiagnosisResult = {
  stats: Stats;
  total: number;
  types: TypeName[];
  typeScores: Record<TypeName, number>;
  rank: Rank;
  description: string;
  matches: Match[];
  speed: { level: SpeedLevel; bonus: Partial<Stats> };
};

export type DiagnoseOptions = {
  /** 回答スピードの段階（0〜4）。省略時はボーナスなしの「標準」 */
  speedLevel?: number;
  match?: MatchOptions;
};

export function diagnose(
  questions: readonly Question[],
  answers: Answers,
  pokemon: readonly Pokemon[],
  options: DiagnoseOptions = {},
): DiagnosisResult {
  const level = speedLevel(options.speedLevel);
  const { stats, bonus } = applySpeedBonus(calcStats(questions, answers), level);
  const total = totalOf(stats);
  const scores = typeScores(questions, answers);
  const types = decideTypes(normalizeTypeScores(questions, scores));
  return {
    stats,
    total,
    types,
    typeScores: scores,
    rank: rankOf(total),
    description: describe(stats),
    matches: findClosest(stats, types, pokemon, options.match),
    speed: { level, bonus },
  };
}
