/**
 * 結果画像（1200×675、X のカード比率）を canvas で描く（要件 6章）。
 * 左にレーダーチャート、右にタイプ・ランク・合計・一番近いポケモン。
 * 「非公式ファンサイト」の表記は必須（要件 8章）。
 */
import { RADAR_FRAME_MAX, STAT_KEYS, STAT_LABELS, TYPE_INFO, type StatKey, type Stats } from "../logic/constants.ts";
import type { DiagnosisResult } from "../logic/diagnose.ts";
import { SITE_NAME } from "../site.ts";

export const IMAGE_WIDTH = 1200;
export const IMAGE_HEIGHT = 675;

const FONT = '"Hiragino Sans", "Noto Sans JP", "Yu Gothic UI", "Yu Gothic", Meiryo, system-ui, sans-serif';
const HOT = "#ff3d6e";
const GOLD = ["#fff3b0", "#ffd23f", "#ff9f1c"] as const;

/** レーダー：画面と同じく上から時計回りに H → A → B → S → D → C */
const AXES: readonly StatKey[] = ["H", "A", "B", "S", "D", "C"];
const RADAR = { x: 330, y: 350, r: 160 };
const MAX_OVERFLOW = 1.4;
const RIGHT_X = 660;
const RIGHT_W = 500;

const font = (size: number, weight = 700) => `${weight} ${size}px ${FONT}`;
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

/** 幅に収まるまで文字を小さくして描く */
function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
  weight = 700,
): number {
  let s = size;
  ctx.font = font(s, weight);
  while (s > 12 && ctx.measureText(text).width > maxWidth) {
    s -= 2;
    ctx.font = font(s, weight);
  }
  ctx.fillText(text, x, y);
  return ctx.measureText(text).width;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function goldGradient(ctx: CanvasRenderingContext2D, y0: number, y1: number) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  GOLD.forEach((c, i) => g.addColorStop(i / (GOLD.length - 1), c));
  return g;
}

function drawBackground(ctx: CanvasRenderingContext2D, r: DiagnosisResult) {
  const bg = ctx.createLinearGradient(0, 0, IMAGE_WIDTH, IMAGE_HEIGHT);
  bg.addColorStop(0, "#140a26");
  bg.addColorStop(1, "#0b1636");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, IMAGE_WIDTH, IMAGE_HEIGHT);

  // レーダーの後ろから放射状の集中線
  ctx.save();
  ctx.translate(RADAR.x, RADAR.y);
  const rays = 36;
  for (let i = 0; i < rays; i += 2) {
    const a0 = (i / rays) * Math.PI * 2;
    const a1 = ((i + 1) / rays) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 1400, a0, a1);
    ctx.closePath();
    ctx.fillStyle = "rgb(255 255 255 / 0.035)";
    ctx.fill();
  }
  ctx.restore();

  // タイプの色で光らせる
  const glow = (x: number, y: number, radius: number, color: string) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, color + "88");
    g.addColorStop(1, color + "00");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, IMAGE_WIDTH, IMAGE_HEIGHT);
  };
  glow(RADAR.x, RADAR.y, 360, TYPE_INFO[r.types[0]].color);
  glow(IMAGE_WIDTH - 120, 60, 420, TYPE_INFO[r.types[1] ?? r.types[0]].color);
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

  // 目盛りと軸
  for (const ring of [0.25, 0.5, 0.75, 1]) {
    path(AXES.map(() => ring));
    ctx.strokeStyle = ring === 1 ? "rgb(255 255 255 / 0.55)" : "rgb(255 255 255 / 0.16)";
    ctx.lineWidth = ring === 1 ? 2.5 : 1.5;
    ctx.stroke();
  }
  AXES.forEach((_, i) => {
    const [x, y] = radarPoint(i, 1);
    ctx.beginPath();
    ctx.moveTo(RADAR.x, RADAR.y);
    ctx.lineTo(x, y);
    ctx.strokeStyle = "rgb(255 255 255 / 0.16)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });

  // 一番近いポケモン（点線）
  if (compare) {
    path(AXES.map((k) => ratioOf(compare[k])));
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = "#ffa94d";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // 自分
  ctx.save();
  path(AXES.map((k) => ratioOf(stats[k])));
  const fill = ctx.createRadialGradient(RADAR.x, RADAR.y, 0, RADAR.x, RADAR.y, RADAR.r * MAX_OVERFLOW);
  fill.addColorStop(0, "rgb(79 209 255 / 0.25)");
  fill.addColorStop(1, "rgb(120 140 255 / 0.6)");
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.shadowColor = "#4fd1ff";
  ctx.shadowBlur = 18;
  ctx.strokeStyle = "#8fe6ff";
  ctx.lineWidth = 4;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.restore();

  // 枠から飛び出した項目（限界突破）を光らせる
  AXES.forEach((k, i) => {
    const v = stats[k];
    const [x, y] = radarPoint(i, ratioOf(v));
    ctx.save();
    if (v > RADAR_FRAME_MAX) {
      const [fx, fy] = radarPoint(i, 1);
      ctx.shadowColor = HOT;
      ctx.shadowBlur = 24;
      ctx.strokeStyle = HOT;
      ctx.lineWidth = 8;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.stroke();
    } else {
      ctx.fillStyle = "#8fe6ff";
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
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
    const dist = Math.max(RADAR.r, RADAR.r * ratioOf(v)) + (over ? 52 : 40);
    const x = RADAR.x + Math.cos(angleOf(i)) * dist;
    const y = RADAR.y + Math.sin(angleOf(i)) * dist;
    ctx.save();
    if (over) {
      ctx.shadowColor = HOT;
      ctx.shadowBlur = 12;
      ctx.fillStyle = HOT;
      ctx.font = font(19, 900);
      ctx.fillText("限界突破！", x, y - 12);
      ctx.fillStyle = "#fff";
      ctx.font = font(28, 900);
      ctx.fillText(`${STAT_LABELS[k]} ${v}`, x, y + 20);
    } else {
      ctx.fillStyle = "rgb(255 255 255 / 0.7)";
      ctx.font = font(19, 700);
      ctx.fillText(STAT_LABELS[k], x, y - 12);
      ctx.fillStyle = "#fff";
      ctx.font = font(30, 900);
      ctx.fillText(String(v), x, y + 20);
    }
    ctx.restore();
  });
}

async function drawInfo(ctx: CanvasRenderingContext2D, r: DiagnosisResult) {
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  ctx.fillStyle = "rgb(255 255 255 / 0.8)";
  ctx.font = font(26, 700);
  ctx.fillText("あなたがポケモンなら…", RIGHT_X, 74);

  // タイプ（公式アイコンは使わず色付き文字バッジ：要件 8章）
  let x = RIGHT_X;
  for (const t of r.types) {
    const info = TYPE_INFO[t];
    ctx.font = font(38, 900);
    const w = ctx.measureText(info.ja).width + 56;
    ctx.save();
    ctx.shadowColor = info.color;
    ctx.shadowBlur = 24;
    roundRect(ctx, x, 98, w, 70, 35);
    ctx.fillStyle = info.color;
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgb(255 255 255 / 0.6)";
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.fillText(info.ja, x + 28, 147);
    x += w + 16;
  }

  // ランクと合計
  ctx.save();
  ctx.shadowColor = "#ff9f1c";
  ctx.shadowBlur = 20;
  ctx.fillStyle = goldGradient(ctx, 200, 290);
  ctx.font = font(30, 900);
  ctx.fillText("合計", RIGHT_X, 280);
  const labelW = ctx.measureText("合計").width;
  ctx.font = font(104, 900);
  ctx.fillText(String(r.total), RIGHT_X + labelW + 14, 284);
  const totalW = ctx.measureText(String(r.total)).width;
  ctx.restore();

  ctx.font = font(30, 900);
  const rankX = RIGHT_X + labelW + 14 + totalW + 24;
  const rankW = ctx.measureText(r.rank.name).width + 36;
  roundRect(ctx, rankX, 232, rankW, 50, 10);
  ctx.fillStyle = goldGradient(ctx, 232, 282);
  ctx.fill();
  ctx.fillStyle = "#3a1d00";
  ctx.fillText(r.rank.name, rankX + 18, 268);

  ctx.fillStyle = "#fff";
  fitText(ctx, r.description, RIGHT_X, 336, RIGHT_W, 32, 800);

  const bonus = STAT_KEYS.filter((k) => r.speed.bonus[k]).map((k) => `${STAT_LABELS[k]}+${r.speed.bonus[k]}`);
  ctx.fillStyle = "rgb(255 255 255 / 0.7)";
  fitText(ctx, `回答スピード：${r.speed.level.name}${bonus.length ? `（${bonus.join(" ")}）` : ""}`, RIGHT_X, 378, RIGHT_W, 22, 700);

  // 一番近いポケモン
  const best = r.matches[0];
  if (!best) return;
  const box = { x: RIGHT_X, y: 410, w: RIGHT_W, h: 180 };
  roundRect(ctx, box.x, box.y, box.w, box.h, 20);
  ctx.fillStyle = "rgb(255 255 255 / 0.08)";
  ctx.fill();
  ctx.strokeStyle = "rgb(255 255 255 / 0.2)";
  ctx.lineWidth = 2;
  ctx.stroke();

  const sprite = best.pokemon.sprite ? await loadImage(best.pokemon.sprite) : null;
  const textX = sprite ? box.x + 190 : box.x + 28;
  if (sprite) {
    ctx.imageSmoothingEnabled = false; // ドット絵をくっきり拡大
    ctx.drawImage(sprite, box.x + 10, box.y + 4, 172, 172);
    ctx.imageSmoothingEnabled = true;
  }
  const textW = box.x + box.w - textX - 20;
  ctx.fillStyle = "rgb(255 255 255 / 0.75)";
  ctx.font = font(22, 700);
  ctx.fillText("一番近いポケモン", textX, box.y + 50);
  ctx.fillStyle = "#fff";
  fitText(ctx, best.pokemon.name, textX, box.y + 104, textW, 44, 900);
  ctx.fillStyle = "#ffa94d";
  ctx.font = font(26, 800);
  ctx.fillText(`一致度 ${Math.round(best.score * 100)}%`, textX, box.y + 148);
}

function drawFooter(ctx: CanvasRenderingContext2D) {
  ctx.textAlign = "right";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgb(255 255 255 / 0.6)";
  ctx.font = font(20, 700);
  ctx.fillText(`${SITE_NAME}　｜　非公式ファンサイト`, IMAGE_WIDTH - 40, IMAGE_HEIGHT - 32);
}

/** 結果画像を描いて PNG にする */
export async function renderResultImage(r: DiagnosisResult): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = IMAGE_WIDTH;
  canvas.height = IMAGE_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("画像を作れませんでした（このブラウザでは canvas が使えません）");
  await document.fonts?.ready;

  drawBackground(ctx, r);
  drawRadar(ctx, r.stats, r.matches[0]?.pokemon.stats ?? null);
  await drawInfo(ctx, r);
  drawFooter(ctx);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("画像の書き出しに失敗しました"))), "image/png"),
  );
}
