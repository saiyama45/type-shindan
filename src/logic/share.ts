/**
 * 結果の共有：URL への保存・復元と、X のシェア文。
 *
 * URL の形：?v=1&a=<回答30桁>&s=<回答スピードの段階>
 *  - v：質問セットのバージョン。質問の数・並び・加点を変えて「同じ回答でも結果が変わる」ときに上げる
 *       （古いリンクは別の結果になってしまうので、復元せずに案内を出す）
 *  - a：1問1桁。ANSWER_OPTIONS の並び（0 = とてもそう思う … 4 = まったくそう思わない）
 *  - s：0〜4（speed.ts の SPEED_LEVELS）
 *  - n：名前（任意）。結果には影響せず、表示だけに使う
 */
import { ANSWER_OPTIONS, RADAR_FRAME_MAX, STAT_KEYS, TYPE_INFO, type Question } from "./constants.ts";
import type { DiagnosisResult } from "./diagnose.ts";
import { SPEED_LEVELS } from "./speed.ts";

export const QUESTION_SET_VERSION = 1;

export const HASHTAG = "タイプ種族値診断";

/** 名前の最大文字数（絵文字なども1文字と数える） */
export const NAME_MAX = 10;

export type SharedResult = { answers: number[]; speedLevel: number; name?: string };

/**
 * 名前を表示用に整える：改行などの制御文字を消し、空白をまとめ、NAME_MAX 文字で切る。
 * 空なら undefined（名前なし）。
 */
export function normalizeName(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
  const name = [...cleaned].slice(0, NAME_MAX).join("").trim();
  return name || undefined;
}

export type DecodeResult =
  | { status: "none" }
  | { status: "ok"; result: SharedResult }
  /** 質問セットが変わる前のリンク */
  | { status: "outdated" }
  /** 途中で切れている・書き換えられている */
  | { status: "invalid" };

export function encodeResult(result: SharedResult): string {
  const digits = result.answers
    .map((v) => {
      const i = ANSWER_OPTIONS.findIndex((o) => o.value === v);
      if (i < 0) throw new Error(`回答の値が不正です: ${v}`);
      return i;
    })
    .join("");
  const params = new URLSearchParams({ v: String(QUESTION_SET_VERSION), a: digits, s: String(result.speedLevel) });
  const name = normalizeName(result.name);
  if (name) params.set("n", name);
  return params.toString();
}

export function decodeResult(search: string, questions: readonly Question[]): DecodeResult {
  const params = new URLSearchParams(search);
  const v = params.get("v");
  const a = params.get("a");
  const s = params.get("s");
  if (v === null && a === null && s === null) return { status: "none" };
  if (v !== null && /^\d+$/.test(v) && Number(v) !== QUESTION_SET_VERSION) return { status: "outdated" };
  if (v === null || Number(v) !== QUESTION_SET_VERSION) return { status: "invalid" };
  if (a === null || a.length !== questions.length || !/^[0-4]+$/.test(a)) return { status: "invalid" };

  // スピードの段階だけ欠けている・壊れているときは「標準」で見せる（結果の本体は回答なので）
  const level = Number(s);
  const speedLevel = s !== null && /^\d$/.test(s) && SPEED_LEVELS.some((l) => l.id === level) ? level : 2;

  const result: SharedResult = { answers: [...a].map((d) => ANSWER_OPTIONS[Number(d)].value), speedLevel };
  const name = normalizeName(params.get("n"));
  if (name) result.name = name;
  return { status: "ok", result };
}

/** レーダーの枠（150）から飛び出した（限界突破した）項目の数 */
export const burstCount = (r: DiagnosisResult) => STAT_KEYS.filter((k) => r.stats[k] > RADAR_FRAME_MAX).length;

/** X に投稿する本文（URL とハッシュタグは intent のパラメータで別に渡す）。名前があれば「◯◯が」、なければ「私が」 */
export function shareText(r: DiagnosisResult, playerName?: string): string {
  const types = r.types.map((t) => TYPE_INFO[t].ja).join("/");
  const who = normalizeName(playerName) ?? "私";
  const lines = [`${who}がポケモンなら【${types}】${r.rank.name}・合計種族値${r.total}！`];
  const burst = burstCount(r);
  if (burst > 0) lines.push(`限界突破×${burst}🔥`);
  const best = r.matches[0];
  if (best) lines.push(`一番近いのは${best.pokemon.name}（一致度${Math.round(best.score * 100)}%）`);
  return lines.join("\n");
}

export function shareIntentUrl(text: string, url: string): string {
  const params = new URLSearchParams({ text, url, hashtags: HASHTAG });
  return `https://x.com/intent/tweet?${params.toString()}`;
}
