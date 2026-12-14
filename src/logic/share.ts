/**
 * 結果の共有：URL への保存・復元と、X のシェア文。
 *
 * URL の形：?r=<質問セットのバージョン1文字><結果13文字>&n=<名前>
 *  - バージョン：質問の数・並び・加点を変えて「同じ回答でも結果が変わる」ときに上げる
 *       （古いリンクは別の結果になってしまうので、復元せずに案内を出す）
 *  - 結果：回答スピードの段階（0〜4）と30問の回答（ANSWER_OPTIONS の並びで 0〜4）を
 *       5進数の31桁として1つの数にし、62進数（0-9a-zA-Z）の13文字にしたもの
 *  - n：名前（任意）。結果には影響せず、表示だけに使う
 *
 * 公開直後の長い形 ?v=<バージョン>&a=<回答30桁>&s=<段階> も読める（今のバージョンでなければ outdated）。
 *
 * バージョンの履歴
 *  1：公開時
 *  2：合計種族値の基準を見直し（全体に低め・伝説級は珍しく）。同じ回答でも合計が変わる
 *  3：合計種族値を「強さ側」（質問の power）で決めるように変更
 */
import { ANSWER_OPTIONS, RADAR_FRAME_MAX, STAT_KEYS, TYPE_INFO, type Question } from "./constants.ts";
import type { DiagnosisResult } from "./diagnose.ts";
import { SPEED_LEVELS } from "./speed.ts";

export const QUESTION_SET_VERSION = 3;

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

const BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** 5^31 < 62^13 なので13文字で足りる */
const CODE_LENGTH = 13;

/** 0〜4 の桁の並び → 62進数 CODE_LENGTH 文字 */
function packDigits(digits: number[]): string {
  let n = 0n;
  for (const d of digits) n = n * 5n + BigInt(d);
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    out = BASE62[Number(n % 62n)] + out;
    n /= 62n;
  }
  return out;
}

/** packDigits の逆。文字がおかしい・桁があふれるときは null */
function unpackDigits(code: string, count: number): number[] | null {
  if (code.length !== CODE_LENGTH) return null;
  let n = 0n;
  for (const ch of code) {
    const i = BASE62.indexOf(ch);
    if (i < 0) return null;
    n = n * 62n + BigInt(i);
  }
  const digits: number[] = [];
  for (let i = 0; i < count; i++) {
    digits.unshift(Number(n % 5n));
    n /= 5n;
  }
  return n === 0n ? digits : null;
}

const isSpeedLevel = (level: number) => SPEED_LEVELS.some((l) => l.id === level);

export function encodeResult(result: SharedResult): string {
  const digits = result.answers.map((v) => {
    const i = ANSWER_OPTIONS.findIndex((o) => o.value === v);
    if (i < 0) throw new Error(`回答の値が不正です: ${v}`);
    return i;
  });
  if (!isSpeedLevel(result.speedLevel)) throw new Error(`回答スピードの段階が不正です: ${result.speedLevel}`);
  const params = new URLSearchParams({ r: `${QUESTION_SET_VERSION}${packDigits([result.speedLevel, ...digits])}` });
  const name = normalizeName(result.name);
  if (name) params.set("n", name);
  return params.toString();
}

function withName(result: SharedResult, params: URLSearchParams): DecodeResult {
  const name = normalizeName(params.get("n"));
  if (name) result.name = name;
  return { status: "ok", result };
}

export function decodeResult(search: string, questions: readonly Question[]): DecodeResult {
  const params = new URLSearchParams(search);

  const r = params.get("r");
  if (r !== null) {
    const version = r.slice(0, 1);
    if (/^\d$/.test(version) && Number(version) !== QUESTION_SET_VERSION) return { status: "outdated" };
    if (Number(version) !== QUESTION_SET_VERSION) return { status: "invalid" };
    const digits = unpackDigits(r.slice(1), questions.length + 1);
    if (!digits || !isSpeedLevel(digits[0])) return { status: "invalid" };
    const [speedLevel, ...answers] = digits;
    return withName({ answers: answers.map((d) => ANSWER_OPTIONS[d].value), speedLevel }, params);
  }

  // 長い形（公開直後のリンク。v=1 なので outdated になる）
  const v = params.get("v");
  const a = params.get("a");
  const s = params.get("s");
  if (v === null && a === null && s === null) return { status: "none" };
  if (v !== null && /^\d+$/.test(v) && Number(v) !== QUESTION_SET_VERSION) return { status: "outdated" };
  if (v === null || Number(v) !== QUESTION_SET_VERSION) return { status: "invalid" };
  if (a === null || a.length !== questions.length || !/^[0-4]+$/.test(a)) return { status: "invalid" };

  // スピードの段階だけ欠けている・壊れているときは「標準」で見せる（結果の本体は回答なので）
  const level = Number(s);
  const speedLevel = s !== null && /^\d$/.test(s) && isSpeedLevel(level) ? level : 2;

  return withName({ answers: [...a].map((d) => ANSWER_OPTIONS[Number(d)].value), speedLevel }, params);
}

/** レーダーの枠（150）から飛び出した（限界突破した）項目の数 */
export const burstCount = (r: DiagnosisResult) => STAT_KEYS.filter((k) => r.stats[k] > RADAR_FRAME_MAX).length;

/** X に投稿する本文（ハッシュタグと URL は shareIntentUrl で足す）。名前があれば「◯◯が」、なければ「私が」 */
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

/**
 * X の投稿画面を開く URL。url・hashtags パラメータは使わず、本文・ハッシュタグ・URL を
 * text 1つにまとめて渡す（別々に渡すと X 側で並べ方が決まり、先頭に空行が入ることがあるため）。
 */
export function shareIntentUrl(text: string, url: string): string {
  const params = new URLSearchParams({ text: `${text}\n#${HASHTAG}\n${url}` });
  return `https://x.com/intent/tweet?${params.toString()}`;
}
