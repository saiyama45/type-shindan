/** 診断ロジックで使う定数・型。UI からも参照する。 */

export const STAT_KEYS = ["H", "A", "B", "C", "D", "S"] as const;
export type StatKey = (typeof STAT_KEYS)[number];
export type Stats = Record<StatKey, number>;

/**
 * レーダーチャートの六角形の枠 = この値。超えた項目は枠から飛び出して「限界突破」と表示する。
 * 偏りチェックのスクリプトでも使うので UI ではなくここに置く。
 */
export const RADAR_FRAME_MAX = 150;

export const STAT_LABELS: Record<StatKey, string> = {
  H: "HP",
  A: "こうげき",
  B: "ぼうぎょ",
  C: "とくこう",
  D: "とくぼう",
  S: "すばやさ",
};

/** 18タイプ。並びは図鑑（PokeAPI のタイプID）順で、同点時の優先順位にも使う（要件 4.4） */
export const TYPE_ORDER = [
  "normal",
  "fighting",
  "flying",
  "poison",
  "ground",
  "rock",
  "bug",
  "ghost",
  "steel",
  "fire",
  "water",
  "grass",
  "electric",
  "psychic",
  "ice",
  "dragon",
  "dark",
  "fairy",
] as const;
export type TypeName = (typeof TYPE_ORDER)[number];

/** 表示名と色（公式アイコンは使わず、色付き文字バッジで表示する：要件 8章） */
export const TYPE_INFO: Record<TypeName, { ja: string; color: string }> = {
  normal: { ja: "ノーマル", color: "#9fa19f" },
  fighting: { ja: "かくとう", color: "#ff8000" },
  flying: { ja: "ひこう", color: "#81b9ef" },
  poison: { ja: "どく", color: "#9141cb" },
  ground: { ja: "じめん", color: "#915121" },
  rock: { ja: "いわ", color: "#afa981" },
  bug: { ja: "むし", color: "#91a119" },
  ghost: { ja: "ゴースト", color: "#704170" },
  steel: { ja: "はがね", color: "#60a1b8" },
  fire: { ja: "ほのお", color: "#e62829" },
  water: { ja: "みず", color: "#2980ef" },
  grass: { ja: "くさ", color: "#3fa129" },
  electric: { ja: "でんき", color: "#fac000" },
  psychic: { ja: "エスパー", color: "#ef4179" },
  ice: { ja: "こおり", color: "#3dcef3" },
  dragon: { ja: "ドラゴン", color: "#5060e1" },
  dark: { ja: "あく", color: "#624d4e" },
  fairy: { ja: "フェアリー", color: "#ef70ef" },
};

// ---------- データの型 ----------

/** 回答1つぶんの加点 */
export type Effect = {
  types: Partial<Record<TypeName, number>>;
  stats: Partial<Stats>;
};

/**
 * 質問 = 1つの文に「どのくらい当てはまるか」を5段階で答える（16Personalities 風）。
 * そう思うほど agree の加点が、そう思わないほど disagree の加点が入る。
 */
export type Question = {
  id: string;
  /** セクション名（例：日常編）。同じセクションの質問は連続して並べる */
  section: string;
  text: string;
  /**
   * 合計種族値への効き方（-2〜2）。回答（+2〜-2）とかけた値を足して合計の強さにする。
   * 正なら「そう思う」ほど強く、負なら「そう思わない」ほど強い。0 なら合計に影響しない（タイプと配分だけ）。
   */
  power: number;
  /**
   * power がある質問だけ：結果の「合計を支える強さ」に出す一言（例：逆境への強さ）。
   * どの質問に何と答えたかは見せない（合計を狙って答えを変えにくくするため）。
   */
  trait?: string;
  agree: Effect;
  disagree: Effect;
};

/** 回答の値。+2 = とてもそう思う 〜 -2 = まったくそう思わない */
export type AnswerValue = -2 | -1 | 0 | 1 | 2;

/** 画面に並べる順（左が「そう思う」）。URL にもこの並びのインデックスで入れる */
export const ANSWER_OPTIONS: readonly { value: AnswerValue; label: string }[] = [
  { value: 2, label: "とてもそう思う" },
  { value: 1, label: "そう思う" },
  { value: 0, label: "どちらでもない" },
  { value: -1, label: "そう思わない" },
  { value: -2, label: "まったくそう思わない" },
];

export const answerLabel = (v: number) => ANSWER_OPTIONS.find((o) => o.value === v)?.label ?? "";

export type FormKind = "default" | "mega" | "regional" | "other";

/** public/data/pokemon.json の1件（scripts/fetch-pokemon.ts の出力） */
export type Pokemon = {
  id: number;
  speciesId: number;
  name: string;
  speciesName: string;
  formName: string | null;
  formKind: FormKind;
  types: string[];
  stats: Stats;
  total: number;
  sprite: string | null;
  isFinal: boolean;
  isLegendary: boolean;
  isMythical: boolean;
};
