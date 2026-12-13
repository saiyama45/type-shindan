/**
 * 回答スピード → すばやさ・とくこうのボーナス。
 *
 * 1問ごとの回答時間の中央値を5段階に分ける。速いほどすばやさ、遅いほどとくこう（熟考＝頭脳）に加点。
 * 結果の再現（URL での共有）のために、時間そのものではなく段階（0〜4）だけを結果に使う。
 */
import type { Stats } from "./constants.ts";

export type SpeedLevel = {
  id: 0 | 1 | 2 | 3 | 4;
  name: string;
  /** 中央値がこれ以下ならこの段階（ミリ秒） */
  maxMs: number;
  bonus: Partial<Stats>;
};

export const SPEED_LEVELS: readonly SpeedLevel[] = [
  { id: 0, name: "秒速派", maxMs: 1500, bonus: { S: 20 } },
  { id: 1, name: "即決派", maxMs: 2500, bonus: { S: 10 } },
  { id: 2, name: "標準派", maxMs: 4000, bonus: {} },
  { id: 3, name: "慎重派", maxMs: 6000, bonus: { C: 5 } },
  { id: 4, name: "熟考派", maxMs: Infinity, bonus: { C: 10 } },
];

/** 回答時間が分からないとき（URL に段階がない等）の段階：ボーナスなし */
export const DEFAULT_SPEED_LEVEL = 2;

/** これより長くかかった回答は、通知やよそ見で止まったとみなして計算から外す */
export const IGNORE_OVER_MS = 10_000;

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** 1問ごとの回答時間（ミリ秒）から中央値と段階を出す */
export function speedFromTimes(timesMs: readonly number[]): { medianMs: number | null; level: SpeedLevel } {
  const valid = timesMs.filter((t) => Number.isFinite(t) && t >= 0 && t <= IGNORE_OVER_MS);
  const m = median(valid);
  if (m === null) return { medianMs: null, level: SPEED_LEVELS[SPEED_LEVELS.length - 1] };
  return { medianMs: m, level: SPEED_LEVELS.find((l) => m <= l.maxMs)! };
}

export function speedLevel(id: number | undefined): SpeedLevel {
  return SPEED_LEVELS.find((l) => l.id === id) ?? SPEED_LEVELS[DEFAULT_SPEED_LEVEL];
}
