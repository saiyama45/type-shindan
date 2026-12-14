import { test, describe as group } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import questionsJson from "../data/questions.json" with { type: "json" };
import {
  ANSWER_OPTIONS,
  STAT_KEYS,
  TYPE_ORDER,
  type Effect,
  type Pokemon,
  type Question,
  type TypeName,
} from "./constants.ts";
import {
  CONFIG,
  applySpeedBonus,
  calcStats,
  decideTypes,
  describe,
  diagnose,
  effectOf,
  filterCandidates,
  findClosest,
  normalizeTypeScores,
  preview,
  rankOf,
  powerDistribution,
  powerPercentile,
  powerRange,
  powerScore,
  reasonsFor,
  strengthTraits,
  statScale,
  totalFromPercentile,
  totalOf,
  typeScores,
} from "./diagnose.ts";
import { SPEED_LEVELS, median, speedFromTimes, speedLevel } from "./speed.ts";

const questions = questionsJson as Question[];
const pokemon: Pokemon[] = JSON.parse(
  readFileSync(new URL("../../public/data/pokemon.json", import.meta.url), "utf8"),
);
const VALUES = ANSWER_OPTIONS.map((o) => o.value);

/** 全回答パターン（小さい質問セット用） */
function* allAnswers(qs: readonly Question[], prefix: number[] = []): Generator<number[]> {
  if (prefix.length === qs.length) return yield prefix;
  for (const v of VALUES) yield* allAnswers(qs, [...prefix, v]);
}

/** 本番の質問は 5^30 通りあるので、種を固定した乱数で回答パターンを作る（＋全部同じ回答） */
function* sampleAnswers(qs: readonly Question[], n: number): Generator<number[]> {
  let seed = 12345;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed / 2147483648);
  for (let i = 0; i < n; i++) yield qs.map(() => VALUES[Math.floor(rand() * VALUES.length)]);
  for (const v of VALUES) yield qs.map(() => v);
}

const effect = (types: Effect["types"], stats: Effect["stats"]): Effect => ({ types, stats });
const q = (id: string, agree: Effect, disagree: Effect, section = "A", power = 0): Question => ({
  id,
  section,
  text: id,
  power,
  agree,
  disagree,
});
/** テスト用の小さな質問セット（3問）。m1 は「そう思う」ほど強い、m2 は「そう思わない」ほど強い、m3 は合計に影響しない */
const mini: Question[] = [
  q("m1", effect({ fire: 2 }, { A: 10 }), effect({ water: 2 }, { B: 6 }), "A", 2),
  q("m2", effect({ fire: 2, flying: 1 }, { S: 8 }), effect({ grass: 1 }, { D: 12 }), "B", -1),
  q("m3", effect({ dragon: 2 }, { A: 5, S: 5 }), effect({ water: 1 }, { H: 9 }), "B"),
];
const SAMPLE = [2, 1, 0, -1, -2, 2, 1, 0, -1, -2, 2, 1, 0, -1, -2, 2, 1, 0, -1, -2, 2, 1, 0, -1, -2, 2, 1, 0, -1, -2];

const scoresOf = (partial: Partial<Record<TypeName, number>>) =>
  Object.fromEntries(TYPE_ORDER.map((t) => [t, partial[t] ?? 0])) as Record<TypeName, number>;

const sumOf = (r: object) => (Object.values(r) as number[]).reduce((a, b) => a + b, 0);

group("質問データ", () => {
  test("30問・IDが重複しない・セクションは3つで連続して並ぶ", () => {
    assert.equal(questions.length, 30);
    assert.equal(new Set(questions.map((x) => x.id)).size, questions.length);
    const order = questions.map((x) => x.section).filter((s, i, a) => i === 0 || a[i - 1] !== s);
    assert.equal(order.length, 3, `セクションの並び: ${order}`);
    assert.equal(new Set(order).size, order.length);
  });

  test("タイプ・種族値のキーが正しく、加点は正の整数", () => {
    for (const x of questions) {
      for (const side of [x.agree, x.disagree]) {
        for (const [t, v] of Object.entries(side.types)) {
          assert.ok((TYPE_ORDER as readonly string[]).includes(t), `${x.id}: 不明なタイプ ${t}`);
          assert.ok(Number.isInteger(v) && (v as number) > 0, `${x.id}: ${t}`);
        }
        for (const [k, v] of Object.entries(side.stats)) {
          assert.ok((STAT_KEYS as readonly string[]).includes(k), `${x.id}: 不明な種族値 ${k}`);
          assert.ok(Number.isInteger(v) && (v as number) > 0, `${x.id}: ${k}`);
        }
      }
    }
  });

  test("18タイプ・6項目すべてにどこかから加点が入る", () => {
    const sides = questions.flatMap((x) => [x.agree, x.disagree]);
    const types = new Set(sides.flatMap((s) => Object.keys(s.types)));
    const stats = new Set(sides.flatMap((s) => Object.keys(s.stats)));
    assert.deepEqual(TYPE_ORDER.filter((t) => !types.has(t)), []);
    assert.deepEqual(STAT_KEYS.filter((k) => !stats.has(k)), []);
  });
});

group("回答 → 加点", () => {
  test("そう思うほど agree、そう思わないほど disagree。強く答えると2倍、どちらでもないは0", () => {
    const m = mini[0];
    assert.deepEqual(effectOf(m, 2), effect({ fire: 4 }, { A: 20 }));
    assert.deepEqual(effectOf(m, 1), effect({ fire: 2 }, { A: 10 }));
    assert.deepEqual(effectOf(m, 0), effect({}, {}));
    assert.deepEqual(effectOf(m, -1), effect({ water: 2 }, { B: 6 }));
    assert.deepEqual(effectOf(m, -2), effect({ water: 4 }, { B: 12 }));
  });

  test("回答数が合わない・範囲外の回答はエラー", () => {
    assert.throws(() => calcStats(mini, [0, 0]));
    assert.throws(() => calcStats(mini, [0, 0, 3]));
    assert.throws(() => calcStats(mini, [0, 0, -3]));
    assert.throws(() => calcStats(mini, [0, 0, 0.5]));
  });
});

group("種族値の計算", () => {
  test("同じ回答・同じスピード段階なら必ず同じ結果", () => {
    assert.deepEqual(calcStats(questions, SAMPLE), calcStats(questions, SAMPLE));
    const a = diagnose(questions, SAMPLE, pokemon, { speedLevel: 1 });
    const b = diagnose(questions, SAMPLE, pokemon, { speedLevel: 1 });
    assert.deepEqual(a, b);
  });

  test("各項目 5〜200・合計 300〜720（本番の質問で2000パターン＋小さい質問セットで全パターン）", () => {
    const cases: [readonly Question[], number[]][] = [
      ...[...sampleAnswers(questions, 2000)].map((a): [Question[], number[]] => [questions, a]),
      ...[...allAnswers(mini)].map((a): [Question[], number[]] => [mini, a]),
    ];
    for (const [qs, a] of cases) {
      const s = calcStats(qs, a);
      for (const k of STAT_KEYS) {
        assert.ok(Number.isInteger(s[k]), `${a}: ${k}=${s[k]}`);
        assert.ok(s[k] >= CONFIG.statMin && s[k] <= CONFIG.statMax, `${a}: ${k}=${s[k]}`);
      }
      const t = totalOf(s);
      assert.ok(t >= CONFIG.totalMin && t <= CONFIG.totalMax, `${a}: total=${t}`);
    }
  });

  test("強さ側にすべて強く答えると合計 720 付近、反対側にすべて強く答えると 300 付近", () => {
    const toward = (sign: number) => questions.map((x) => Math.sign(x.power) * 2 * sign);
    assert.ok(totalOf(calcStats(questions, toward(1))) >= 718);
    assert.ok(totalOf(calcStats(questions, toward(-1))) <= 302);
  });

  test("全部同じ答えを連打しても伝説級にはならない", () => {
    for (const v of VALUES) {
      const t = totalOf(calcStats(questions, questions.map(() => v)));
      assert.ok(t < 680, `全部 ${v}: ${t}`);
    }
  });

  test("強さのスコア：回答 × power の合計。power 0 の質問は効かない", () => {
    assert.equal(powerScore(mini, [2, 0, 0]), 4);
    assert.equal(powerScore(mini, [0, -2, 0]), 2);
    assert.equal(powerScore(mini, [-1, 1, 2]), -3);
    assert.deepEqual(powerRange(mini), { min: -6, max: 6 });
    // 本番の質問：強さ側は「そう思う」と「そう思わない」の両方にある（連打で有利にならない）
    assert.ok(questions.some((x) => x.power > 0) && questions.some((x) => x.power < 0));
    for (const x of questions) assert.ok(Number.isInteger(x.power) && Math.abs(x.power) <= 2, x.id);
  });

  test("強さのスコアが高いほど合計種族値が高い（同じなら同じ）", () => {
    const rows = [...allAnswers(mini)].map((a) => ({
      raw: powerScore(mini, a),
      total: totalOf(calcStats(mini, a)),
    }));
    for (const x of rows) for (const y of rows) if (x.raw < y.raw) assert.ok(x.total <= y.total, `${x.raw}->${x.total} / ${y.raw}->${y.total}`);
  });

  test("強さのスコアの分布：答え方の集団で全パターンを数え上げた結果と一致し、割合の合計は 1", () => {
    const dist = powerDistribution(mini);
    const brute = new Map<number, number>();
    for (const a of allAnswers(mini)) {
      const t = powerScore(mini, a);
      // この回答パターンが出る確率 = 各答え方の割合 × その答え方で各回答を選ぶ確率の積
      const prob = CONFIG.answerStyles.reduce(
        (sum, st) => sum + st.share * a.reduce((pr, v) => pr * st.p[v as keyof typeof st.p], 1),
        0,
      );
      brute.set(t, (brute.get(t) ?? 0) + prob);
    }
    assert.equal(dist.size, brute.size);
    for (const [t, p] of brute) assert.ok(Math.abs(dist.get(t)! - p) < 1e-12);
    const { min, max } = powerRange(mini);
    assert.equal(Math.min(...dist.keys()), min);
    assert.equal(Math.max(...dist.keys()), max);
    assert.ok(Math.abs([...powerDistribution(questions).values()].reduce((a, b) => a + b, 0) - 1) < 1e-9);
  });

  test("答え方の集団の割合と、各答え方の確率はそれぞれ合計 1", () => {
    assert.ok(Math.abs(CONFIG.answerStyles.reduce((t, st) => t + st.share, 0) - 1) < 1e-9);
    for (const st of CONFIG.answerStyles) {
      assert.ok(Math.abs(Object.values(st.p).reduce((t, x) => t + x, 0) - 1) < 1e-9, st.name);
    }
  });

  test("ランクの割合：集団の中で伝説級は 3% ほど、エース級以上は半分ちょっと", () => {
    // 合計種族値の割合は totalCurve の折れ線そのもの（スピードのボーナス前）
    const share = (from: number, to: number) => {
      let below = 0;
      let sum = 0;
      for (const [t, p] of [...powerDistribution(questions)].sort((x, y) => x[0] - y[0])) {
        const total = Math.round(totalFromPercentile(below + p / 2));
        if (total >= from && total < to) sum += p;
        below += p;
      }
      return sum;
    };
    const legend = share(680, Infinity);
    assert.ok(legend > 0.02 && legend < 0.045, `伝説級 ${legend}`);
    const aceOrAbove = share(500, Infinity);
    assert.ok(aceOrAbove > 0.5 && aceOrAbove < 0.6, `エース級以上 ${aceOrAbove}`);
  });

  test("下から何割か → 合計：端と区切りの値", () => {
    assert.equal(totalFromPercentile(0), 300);
    assert.equal(totalFromPercentile(1), 720);
    for (const [p, t] of CONFIG.totalCurve) assert.equal(totalFromPercentile(p), t);
    assert.equal(powerPercentile(mini, -10_000), 0);
    assert.equal(powerPercentile(mini, 10_000), 1);
  });

  test("項目ごとの補正：加点の機会が少ない項目ほど倍率が大きい", () => {
    // mini の加点量：A は 10+5、S は 8+5、D は 12、H は 9、B は 6、C は 0
    const s = statScale(mini);
    assert.ok(s.B > s.H && s.H > s.D && s.D > s.S && s.S > s.A, JSON.stringify(s));
    assert.equal(s.C, 1);
  });

  test("得意な項目が尖る", () => {
    const s = calcStats(mini, [2, 2, 2]); // A と S に集中
    assert.ok(s.A > s.H * 1.5 && s.S > s.H * 1.5, JSON.stringify(s));
  });
});

group("回答スピード", () => {
  test("中央値で段階が決まり、10秒を超えた回答は除く", () => {
    assert.equal(median([3, 1, 2]), 2);
    assert.equal(median([4, 1, 2, 3]), 2.5);
    assert.equal(speedFromTimes([1000, 1200, 1400]).level.name, "秒速派");
    assert.equal(speedFromTimes([2000, 2400, 60_000, 60_000, 60_000]).level.name, "即決派");
    assert.equal(speedFromTimes([3000, 3500]).level.name, "標準派");
    assert.equal(speedFromTimes([5000]).level.name, "慎重派");
    assert.equal(speedFromTimes([8000, 9000]).level.name, "熟考派");
    assert.equal(speedFromTimes([20_000]).medianMs, null);
  });

  test("段階が分からないときはボーナスなし", () => {
    assert.deepEqual(speedLevel(undefined).bonus, {});
    assert.deepEqual(speedLevel(99).bonus, {});
  });

  test("ボーナスは足すだけで、200 を超えない", () => {
    const base = { H: 80, A: 80, B: 80, C: 80, D: 80, S: 195 };
    const r = applySpeedBonus(base, SPEED_LEVELS[0]);
    assert.equal(r.stats.S, 200);
    assert.deepEqual(r.bonus, { S: 5 });
    const d = diagnose(questions, SAMPLE, pokemon, { speedLevel: 4 });
    const n = diagnose(questions, SAMPLE, pokemon, { speedLevel: 2 });
    assert.equal(d.stats.C, Math.min(200, n.stats.C + 10));
    assert.equal(d.stats.S, n.stats.S);
  });
});

group("タイプの決定", () => {
  test("回答の加点が集計される", () => {
    const s = typeScores(mini, [2, 1, -1]);
    assert.equal(s.fire, 4 + 2);
    assert.equal(s.flying, 1);
    assert.equal(s.water, 1);
    assert.equal(s.dragon, 0);
  });

  test("出やすさの補正：加点される機会が少ないタイプほど1点の重みが大きい", () => {
    // fire と dragon に同じ 2 点ずつ入る回答。fire は加点の機会が多いので、補正後は dragon のほうが大きい
    const fire = normalizeTypeScores(mini, typeScores(mini, [1, 0, 0])).fire;
    const dragon = normalizeTypeScores(mini, typeScores(mini, [0, 0, 1])).dragon;
    assert.ok(dragon > fire, `dragon=${dragon} fire=${fire}`);
    assert.equal(normalizeTypeScores(mini, typeScores(mini, [1, 1, 1])).ice, 0);
  });

  test("2位が1位の88%未満なら単タイプ、以上なら複合タイプ", () => {
    assert.deepEqual(decideTypes(scoresOf({ fire: 10, water: 8.7 })), ["fire"]);
    assert.deepEqual(decideTypes(scoresOf({ fire: 10, flying: 8.8 })), ["fire", "flying"]);
  });

  test("同点は図鑑のタイプ順で前が優先", () => {
    assert.deepEqual(decideTypes(scoresOf({ fairy: 5, normal: 5, dark: 1 })), ["normal", "fairy"]);
    assert.deepEqual(decideTypes(scoresOf({ water: 5, fire: 5, grass: 5 })), ["fire", "water"]);
  });

  test("加点がなければノーマル", () => {
    assert.deepEqual(decideTypes(scoresOf({})), ["normal"]);
    assert.deepEqual(diagnose(mini, [0, 0, 0], pokemon).types, ["normal"]);
  });
});

group("途中予告・根拠", () => {
  test("途中予告：答えた分だけで一番強いタイプと一番伸びている項目", () => {
    assert.deepEqual(preview(mini, [2]), { type: "fire", stat: "A" });
    assert.deepEqual(preview(mini, [-2]), { type: "water", stat: "B" });
    const p = preview(questions, SAMPLE.slice(0, 10));
    assert.ok(TYPE_ORDER.includes(p.type));
  });

  test("根拠：その項目・タイプに効いた回答を効いた順に", () => {
    const r = reasonsFor(mini, [1, 0, 2], { stat: "A" });
    assert.deepEqual(r.map((x) => [x.question.id, x.points]), [["m1", 10], ["m3", 10]]);
    const t = reasonsFor(mini, [2, 1, -2], { type: "fire" }, 1);
    assert.deepEqual(t.map((x) => [x.question.id, x.points]), [["m1", 4]]);
    assert.deepEqual(reasonsFor(mini, [0, 0, 0], { stat: "A" }), []);
    // 合計の決め手：強さ側に答えたものだけ（m1 にそう思う、m2 にそう思わない）
    const p = reasonsFor(mini, [1, -2, 2], { power: true });
    assert.deepEqual(p.map((x) => [x.question.id, x.points]), [["m1", 2], ["m2", 2]]); // 同点は質問の順
    assert.deepEqual(reasonsFor(mini, [-2, 2, 2], { power: true }), []);
  });

  test("強さの一言：強さ側に答えた質問の trait を効いた順に、重複なしで", () => {
    const withTraits = mini.map((x, i) => ({ ...x, trait: ["逆境への強さ", "頭脳", undefined][i] }));
    assert.deepEqual(strengthTraits(withTraits, [1, -2, 2]), ["逆境への強さ", "頭脳"]);
    assert.deepEqual(strengthTraits(withTraits, [2, -1, 2], 1), ["逆境への強さ"]);
    assert.deepEqual(strengthTraits(withTraits, [-2, 2, 2]), []);
    // 本番の質問：強さ側の質問には必ず一言があり、強さ側でない質問にはない
    for (const x of questions) assert.equal(x.power !== 0, !!x.trait, x.id);
  });
});

group("ランク・解説文", () => {
  test("合計の境界", () => {
    const cases: [number, string][] = [
      [300, "進化前"], [399, "進化前"], [400, "中堅"], [499, "中堅"], [500, "エース級"],
      [599, "エース級"], [600, "600族"], [679, "600族"], [680, "伝説級"], [740, "伝説級"],
    ];
    for (const [t, name] of cases) assert.equal(rankOf(t).name, name, String(t));
  });

  test("一番高い項目と2番目の項目で解説文が決まる", () => {
    assert.equal(describe({ H: 60, A: 110, B: 60, C: 50, D: 60, S: 130 }), "素早さ特化の物理アタッカー型");
    assert.equal(describe({ H: 100, A: 100, B: 100, C: 100, D: 100, S: 100 }), "スキのないバランス型");
  });
});

group("一番近い実在ポケモン", () => {
  const find = (name: string) => pokemon.find((p) => p.name === name)!;

  test("既定の比較対象は最終進化・通常の姿のみ", () => {
    const c = filterCandidates(pokemon);
    assert.ok(c.length > 400);
    assert.ok(c.every((p) => p.isFinal && p.formKind === "default"));
    assert.ok(!c.some((p) => p.name === "ヒトカゲ"));
    assert.ok(filterCandidates(pokemon, { formKinds: ["default", "mega"] }).some((p) => p.formKind === "mega"));
    assert.ok(!filterCandidates(pokemon, { includeLegendary: false }).some((p) => p.isLegendary));
  });

  test("実在ポケモンと同じ種族値なら、そのポケモンが一致度 100% で1位", () => {
    for (const name of ["リザードン", "カビゴン", "ツボツボ", "ガブリアス"]) {
      const p = find(name);
      const [top] = findClosest(p.stats, p.types, pokemon);
      assert.equal(top.pokemon.name, name);
      assert.equal(Math.round(top.score * 100), 100);
    }
  });

  test("合計が離れるほど一致度が下がる（形は同じ）", () => {
    const p = find("ガブリアス");
    const smaller = Object.fromEntries(STAT_KEYS.map((k) => [k, Math.round(p.stats[k] * 0.7)])) as Pokemon["stats"];
    const near = findClosest(p.stats, [], [p], { typeBonus: false })[0];
    const far = findClosest(smaller, [], [p], { typeBonus: false })[0];
    assert.ok(far.shapeScore > 0.97); // 丸めの分だけわずかにずれる
    assert.ok(far.score < near.score);
  });

  test("タイプ一致で少し優遇される", () => {
    const p = find("リザードン");
    const s = { H: 70, A: 80, B: 70, C: 100, D: 80, S: 100 };
    const without = findClosest(s, [], [p])[0].score;
    const withType = findClosest(s, ["fire", "flying"], [p])[0].score;
    assert.ok(Math.abs(withType - without - CONFIG.typeBonus * 2) < 1e-9);
  });

  test("上位3匹が一致度の高い順に返る", () => {
    const r = diagnose(questions, SAMPLE, pokemon);
    assert.equal(r.matches.length, 3);
    assert.ok(r.matches[0].score >= r.matches[1].score && r.matches[1].score >= r.matches[2].score);
  });
});
