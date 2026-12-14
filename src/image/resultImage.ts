/**
 * 結果画像（1200×675、X のカード比率）を canvas で描く（要件 6章）。
 * 左にレーダーチャート、右にタイプ・ランク・合計・一番近いポケモン。
 * 画面と同じく、黒フチ・ずらした影・原色のゲーム画面風。グラデーションやぼかしは使わない
 * （光らせるのは「限界突破」だけ）。
 * 「非公式ファンサイト」の表記は必須（要件 8章）。
 */
import { RADAR_FRAME_MAX, STAT_LABELS, TYPE_INFO, type StatKey, type Stats } from "../logic/constants.ts";
import type { DiagnosisResult } from "../logic/diagnose.ts";
import { AUTHOR, SITE_NAME } from "../site.ts";

export const IMAGE_WIDTH = 1200;
export const IMAGE_HEIGHT = 675;

const BODY_FONT = '"Zen Kaku Gothic New", "Hiragino Sans", "Yu Gothic UI", "Yu Gothic", Meiryo, sans-serif';
const DISPLAY_FONT = `"Dela Gothic One", ${BODY_FONT}`;

export const C = {
  bg: "#111118",
  surface: "#1c1c28",
  ink: "#000000",
  text: "#ffffff",
  muted: "#a4a4bc",
  yellow: "#ffd23f",
  hot: "#ff3d6e",
  cyan: "#3dd6f5",
  grid: "#33334a",
  frame: "#8a8aa6",
};

/** レーダー：画面と同じく上から時計回りに H → A → B → S → D → C */
const AXES: readonly StatKey[] = ["H", "A", "B", "S", "D", "C"];
const RADAR = { x: 330, y: 350, r: 160 };
const MAX_OVERFLOW = 1.4;
const RIGHT_X = 660;
const RIGHT_W = 500;
const TRAIT_LABEL = "強さの源";
const TRAIT_EMPTY = "まだ眠っている伸びしろ";

/** 本文フォント */
export const body = (size: number, weight = 700) => `${weight} ${size}px ${BODY_FONT}`;
/** 見出し・数字の極太フォント（1ウェイトのみ） */
export const display = (size: number) => `400 ${size}px ${DISPLAY_FONT}`;

const ratioOf = (v: number) => Math.min(v / RADAR_FRAME_MAX, MAX_OVERFLOW);
const angleOf = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / AXES.length;
const radarPoint = (i: number, ratio: number): [number, number] => [
  RADAR.x + Math.cos(angleOf(i)) * RADAR.r * ratio,
  RADAR.y + Math.sin(angleOf(i)) * RADAR.r * ratio,
];

/** 画像を読み込む。読めなければ null（ドット絵なしで描く） */
function loadImage(src: string, timeoutMs = 5000): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous"; // 外部のドット絵を描いても canvas を書き出せるように
    const timer = setTimeout(() => resolve(null), timeoutMs);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

/**
 * 画像に使う文字のフォントを先に読み込む。
 * 日本語フォントは文字の範囲ごとに分けて配信されるので、実際に描く文字を渡して必要な分だけ読む。
 */
export async function loadFonts(texts: string[]) {
  const all = texts.join("") + "0123456789%";
  try {
    await Promise.all([
      document.fonts.load(display(40), all),
      document.fonts.load(body(20, 700), all),
      document.fonts.load(body(20, 900), all),
    ]);
  } catch {
    // 読めなくても代わりのフォントで描ける
  }
}

/** 幅に収まるまで文字を小さくする */
function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  size: number,
  make: (s: number) => string,
) {
  let s = size;
  ctx.font = make(s);
  while (s > 12 && ctx.measureText(text).width > maxWidth) {
    s -= 2;
    ctx.font = make(s);
  }
}

/** 黒フチ（と、ずらした影）付きの文字。看板・ゲーム風 */
export function outlinedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fill: string,
  outline: number,
  shadow?: { color: string; offset: number },
) {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineWidth = outline;
  ctx.strokeStyle = C.ink;
  if (shadow) {
    ctx.strokeText(text, x + shadow.offset, y + shadow.offset);
    ctx.fillStyle = shadow.color;
    ctx.fillText(text, x + shadow.offset, y + shadow.offset);
  }
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** 黒フチ＋右下にずらした黒い影の箱 */
export function block(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fill: string,
  shadow = 6,
  shadowColor = C.ink,
) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + shadow, y + shadow, w, h, radius);
  ctx.fillStyle = shadowColor;
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = C.ink;
  ctx.stroke();
  ctx.restore();
}

function drawBackground(ctx: CanvasRenderingContext2D, r: DiagnosisResult) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, IMAGE_WIDTH, IMAGE_HEIGHT);

  // レーダーの後ろから、メインタイプの色で集中線
  ctx.save();
  ctx.translate(RADAR.x, RADAR.y);
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = TYPE_INFO[r.types[0]].color;
  const rays = 36;
  for (let i = 0; i < rays; i += 2) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 1400, (i / rays) * Math.PI * 2, ((i + 1) / rays) * Math.PI * 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // マンガの網点のような細かいドット
  ctx.fillStyle = "rgb(255 255 255 / 0.06)";
  for (let y = 7; y < IMAGE_HEIGHT; y += 16) {
    for (let x = 7; x < IMAGE_WIDTH; x += 16) {
      ctx.beginPath();
      ctx.arc(x, y, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawRadar(ctx: CanvasRenderingContext2D, stats: Stats, compare: Stats | null) {
  const path = (ratios: number[]) => {
    ctx.beginPath();
    ratios.forEach((ratio, i) => {
      const [x, y] = radarPoint(i, ratio);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  };

  // 盤面（暗く塗って集中線を隠し、チャートを読みやすく）
  path(AXES.map(() => 1));
  ctx.fillStyle = "rgb(17 17 24 / 0.85)";
  ctx.fill();

  // 目盛りと軸
  for (const ring of [0.25, 0.5, 0.75, 1]) {
    path(AXES.map(() => ring));
    ctx.strokeStyle = ring === 1 ? C.frame : C.grid;
    ctx.lineWidth = ring === 1 ? 3 : 2;
    ctx.stroke();
  }
  AXES.forEach((_, i) => {
    const [x, y] = radarPoint(i, 1);
    ctx.beginPath();
    ctx.moveTo(RADAR.x, RADAR.y);
    ctx.lineTo(x, y);
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 2;
    ctx.stroke();
  });

  // 一番近いポケモン（点線）
  if (compare) {
    path(AXES.map((k) => ratioOf(compare[k])));
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = C.yellow;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // 自分
  path(AXES.map((k) => ratioOf(stats[k])));
  ctx.fillStyle = "rgb(61 214 245 / 0.35)";
  ctx.fill();
  ctx.strokeStyle = C.cyan;
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.stroke();

  // 枠から飛び出した項目（限界突破）：ここだけは光らせる
  AXES.forEach((k, i) => {
    const v = stats[k];
    const [x, y] = radarPoint(i, ratioOf(v));
    ctx.save();
    if (v > RADAR_FRAME_MAX) {
      const [fx, fy] = radarPoint(i, 1);
      ctx.shadowColor = C.hot;
      ctx.shadowBlur = 24;
      ctx.strokeStyle = C.hot;
      ctx.lineWidth = 9;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(x, y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.stroke();
    } else {
      ctx.fillStyle = C.cyan;
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });

  // ラベル
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  AXES.forEach((k, i) => {
    const v = stats[k];
    const over = v > RADAR_FRAME_MAX;
    const dist = Math.max(RADAR.r, RADAR.r * ratioOf(v)) + (over ? 54 : 42);
    const x = RADAR.x + Math.cos(angleOf(i)) * dist;
    const y = RADAR.y + Math.sin(angleOf(i)) * dist;
    if (over) {
      ctx.font = display(18);
      outlinedText(ctx, "限界突破！", x, y - 14, C.hot, 6);
      ctx.font = display(28);
      outlinedText(ctx, `${STAT_LABELS[k]} ${v}`, x, y + 20, "#fff", 7);
    } else {
      ctx.font = body(19, 700);
      ctx.fillStyle = C.muted;
      ctx.fillText(STAT_LABELS[k], x, y - 14);
      ctx.font = display(30);
      outlinedText(ctx, String(v), x, y + 20, "#fff", 6);
    }
  });
}

async function drawInfo(ctx: CanvasRenderingContext2D, r: DiagnosisResult, traits: string[], playerName?: string) {
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  // 名前があればポケモンの名前のように大きく出す
  const suffix = "がポケモンなら…";
  if (playerName) {
    ctx.font = body(24, 700);
    const suffixW = ctx.measureText(suffix).width;
    fitFont(ctx, playerName, RIGHT_W - suffixW - 16, 42, display);
    outlinedText(ctx, playerName, RIGHT_X, 74, "#fff", 8);
    const nameW = ctx.measureText(playerName).width;
    ctx.fillStyle = C.muted;
    ctx.font = body(24, 700);
    ctx.fillText(suffix, RIGHT_X + nameW + 10, 74);
  } else {
    ctx.fillStyle = C.muted;
    ctx.font = body(26, 700);
    ctx.fillText(`あなた${suffix}`, RIGHT_X, 72);
  }

  // タイプ（公式アイコンは使わず色付き文字バッジ：要件 8章）
  let x = RIGHT_X;
  for (const t of r.types) {
    const info = TYPE_INFO[t];
    ctx.font = display(38);
    const w = ctx.measureText(info.ja).width + 56;
    block(ctx, x, 96, w, 72, 36, info.color, 5);
    ctx.font = display(38);
    outlinedText(ctx, info.ja, x + 28, 146, "#fff", 8);
    x += w + 18;
  }

  // 合計とランク
  ctx.font = display(30);
  const labelW = ctx.measureText("合計").width;
  outlinedText(ctx, "合計", RIGHT_X, 288, C.yellow, 8);
  ctx.font = display(112);
  const totalText = String(r.total);
  const totalX = RIGHT_X + labelW + 14;
  outlinedText(ctx, totalText, totalX, 292, C.yellow, 12, { color: C.hot, offset: 7 });
  const totalW = ctx.measureText(totalText).width;

  ctx.font = display(30);
  const rankW = ctx.measureText(r.rank.name).width + 36;
  const rankFill = r.rank.min >= 600 ? C.yellow : r.rank.min >= 500 ? C.cyan : "#e4e4ee";
  ctx.save();
  ctx.translate(totalX + totalW + 30 + rankW / 2, 258);
  ctx.rotate((-4 * Math.PI) / 180);
  // 伝説級は影をピンクにして格上感を出す（画面と同じ）
  block(ctx, -rankW / 2, -28, rankW, 54, 10, rankFill, 5, r.rank.min >= 680 ? C.hot : C.ink);
  ctx.font = display(30);
  ctx.fillStyle = C.ink;
  ctx.textAlign = "center";
  ctx.fillText(r.rank.name, 0, 12);
  ctx.restore();

  ctx.fillStyle = C.text;
  fitFont(ctx, r.description, RIGHT_W, 32, (s) => body(s, 900));
  ctx.fillText(r.description, RIGHT_X, 344);

  drawTraits(ctx, traits, 368);

  // 一番近いポケモン
  const best = r.matches[0];
  if (!best) return;
  const box = { x: RIGHT_X, y: 426, w: RIGHT_W - 6, h: 180 };
  block(ctx, box.x, box.y, box.w, box.h, 16, C.surface, 7);

  const sprite = best.pokemon.sprite ? await loadImage(best.pokemon.sprite) : null;
  const textX = sprite ? box.x + 190 : box.x + 28;
  if (sprite) {
    ctx.imageSmoothingEnabled = false; // ドット絵をくっきり拡大
    ctx.drawImage(sprite, box.x + 10, box.y + 4, 172, 172);
    ctx.imageSmoothingEnabled = true;
  }
  const textW = box.x + box.w - textX - 20;
  ctx.fillStyle = C.muted;
  ctx.font = body(22, 700);
  ctx.fillText("一番近いポケモン", textX, box.y + 50);
  fitFont(ctx, best.pokemon.name, textW, 44, display);
  outlinedText(ctx, best.pokemon.name, textX, box.y + 106, "#fff", 8);
  ctx.font = display(28);
  outlinedText(ctx, `一致度 ${Math.round(best.score * 100)}%`, textX, box.y + 152, C.yellow, 7);
}

/** 強さの源（画面と同じ黄色いチップ）。なければ「まだ眠っている伸びしろ」 */
function drawTraits(ctx: CanvasRenderingContext2D, traits: string[], top: number) {
  const h = 40;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = C.muted;
  ctx.font = body(20, 900);
  ctx.fillText(TRAIT_LABEL, RIGHT_X, top + h / 2);
  let x = RIGHT_X + ctx.measureText(TRAIT_LABEL).width + 14;
  const chips = traits.length > 0 ? traits : [TRAIT_EMPTY];
  for (const t of chips) {
    ctx.font = display(22);
    const w = ctx.measureText(t).width + 32;
    if (x + w > RIGHT_X + RIGHT_W) break; // 入りきらない分は描かない
    block(ctx, x, top, w, h, h / 2, traits.length > 0 ? C.yellow : C.surface, 4);
    ctx.font = display(22);
    ctx.fillStyle = traits.length > 0 ? C.ink : C.text;
    ctx.fillText(t, x + 16, top + h / 2 + 1);
    x += w + 12;
  }
  ctx.textBaseline = "alphabetic";
}

function drawFooter(ctx: CanvasRenderingContext2D) {
  ctx.textAlign = "right";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = C.muted;
  ctx.font = body(20, 700);
  ctx.fillText(`${SITE_NAME}　｜　@${AUTHOR.xHandle}　｜　非公式ファンサイト`, IMAGE_WIDTH - 40, IMAGE_HEIGHT - 30);
}

/** 結果画像を描いて PNG にする */
export async function renderResultImage(r: DiagnosisResult, traits: string[], playerName?: string): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = IMAGE_WIDTH;
  canvas.height = IMAGE_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("画像を作れませんでした（このブラウザでは canvas が使えません）");

  const best = r.matches[0];
  await loadFonts([
    "あなたがポケモンなら…限界突破！合計一番近いポケモン一致度非公式ファンサイト｜",
    SITE_NAME,
    `@${AUTHOR.xHandle}`,
    ...Object.values(STAT_LABELS),
    ...r.types.map((t) => TYPE_INFO[t].ja),
    r.rank.name,
    r.description,
    best?.pokemon.name ?? "",
    playerName ?? "",
    TRAIT_LABEL,
    TRAIT_EMPTY,
    ...traits,
  ]);

  drawBackground(ctx, r);
  drawRadar(ctx, r.stats, best?.pokemon.stats ?? null);
  await drawInfo(ctx, r, traits, playerName);
  drawFooter(ctx);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("画像の書き出しに失敗しました"))), "image/png"),
  );
}
