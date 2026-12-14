/**
 * シェアされたときに出る OGP 画像（1200×630）。結果ごとではなくサイト共通の1枚。
 * scripts/og-image.html で描いて public/og.png に保存する（ビルドのたびには作らない）。
 * 公式ロゴ・マークは使わない（要件 8章）。
 */
import { RADAR_FRAME_MAX, TYPE_INFO, TYPE_ORDER } from "../logic/constants.ts";
import { AUTHOR, SITE_NAME } from "../site.ts";
import { C, block, body, display, loadFonts, outlinedText } from "./resultImage.ts";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

const TAGLINE = "30問に答えると、あなただけの";
const TAGLINE2 = "タイプと種族値がわかる！";

/** 見本のレーダー（こうげきとすばやさが限界突破） */
const SAMPLE = [95, 200, 80, 170, 70, 110]; // H, A, B, S, D, C の順

function drawRadar(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  const angle = (i: number) => -Math.PI / 2 + (i * Math.PI) / 3;
  const pt = (i: number, ratio: number): [number, number] => [
    cx + Math.cos(angle(i)) * r * ratio,
    cy + Math.sin(angle(i)) * r * ratio,
  ];
  const ratioOf = (v: number) => Math.min(v / RADAR_FRAME_MAX, 1.4);
  const path = (ratios: number[]) => {
    ctx.beginPath();
    ratios.forEach((q, i) => {
      const [x, y] = pt(i, q);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  };

  path([1, 1, 1, 1, 1, 1]);
  ctx.fillStyle = "rgb(17 17 24 / 0.9)";
  ctx.fill();
  for (const ring of [0.33, 0.66, 1]) {
    path(Array(6).fill(ring));
    ctx.strokeStyle = ring === 1 ? C.frame : C.grid;
    ctx.lineWidth = ring === 1 ? 4 : 2.5;
    ctx.stroke();
  }

  path(SAMPLE.map(ratioOf));
  ctx.fillStyle = "rgb(61 214 245 / 0.35)";
  ctx.fill();
  ctx.strokeStyle = C.cyan;
  ctx.lineWidth = 6;
  ctx.lineJoin = "round";
  ctx.stroke();

  SAMPLE.forEach((v, i) => {
    if (v <= RADAR_FRAME_MAX) return;
    const [fx, fy] = pt(i, 1);
    const [x, y] = pt(i, ratioOf(v));
    ctx.save();
    ctx.shadowColor = C.hot;
    ctx.shadowBlur = 24;
    ctx.strokeStyle = C.hot;
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(x, y, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.restore();
  });

  // 「限界突破！」のラベル（こうげき）
  const [ax, ay] = pt(1, ratioOf(SAMPLE[1]));
  ctx.save();
  ctx.translate(ax + 10, ay - 40);
  ctx.rotate((-8 * Math.PI) / 180);
  ctx.font = display(30);
  ctx.textAlign = "center";
  outlinedText(ctx, "限界突破！", 0, 0, C.hot, 9);
  ctx.restore();
}

/** タイプ名が流れる帯（トップ画面と同じ） */
function drawTicker(ctx: CanvasRenderingContext2D, y: number) {
  ctx.save();
  ctx.translate(OG_WIDTH / 2, y);
  ctx.rotate((-3 * Math.PI) / 180);
  ctx.fillStyle = C.surface;
  ctx.fillRect(-OG_WIDTH, -34, OG_WIDTH * 2, 68);
  ctx.fillStyle = C.ink;
  ctx.fillRect(-OG_WIDTH, -38, OG_WIDTH * 2, 5);
  ctx.fillRect(-OG_WIDTH, 33, OG_WIDTH * 2, 5);

  ctx.font = display(24);
  ctx.textBaseline = "middle";
  let x = -OG_WIDTH / 2 - 60;
  for (const t of [...TYPE_ORDER, ...TYPE_ORDER]) {
    const info = TYPE_INFO[t];
    const w = ctx.measureText(info.ja).width + 36;
    ctx.beginPath();
    ctx.roundRect(x, -21, w, 42, 21);
    ctx.fillStyle = info.color;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = C.ink;
    ctx.stroke();
    outlinedText(ctx, info.ja, x + 18, 1, "#fff", 6);
    x += w + 12;
    if (x > OG_WIDTH / 2 + 60) break;
  }
  ctx.restore();
}

export async function renderOgImage(): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = OG_WIDTH;
  canvas.height = OG_HEIGHT;
  const ctx = canvas.getContext("2d")!;

  await loadFonts([
    SITE_NAME,
    TAGLINE,
    TAGLINE2,
    "限界突破！非公式ファンサイト全問約分",
    `@${AUTHOR.xHandle}`,
    ...TYPE_ORDER.map((t) => TYPE_INFO[t].ja),
  ]);

  // 背景：黒地に網点
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, OG_WIDTH, OG_HEIGHT);
  ctx.fillStyle = "rgb(255 255 255 / 0.06)";
  for (let y = 7; y < OG_HEIGHT; y += 16) {
    for (let x = 7; x < OG_WIDTH; x += 16) {
      ctx.beginPath();
      ctx.arc(x, y, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawTicker(ctx, 64);

  // 右：見本のレーダー
  drawRadar(ctx, 900, 370, 150);

  // 左：タイトルと説明
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  const left = 64;

  ctx.save();
  ctx.translate(left, 190);
  ctx.rotate((-2 * Math.PI) / 180);
  block(ctx, 0, -32, 190, 46, 8, C.hot, 4);
  ctx.font = display(24);
  outlinedText(ctx, "全30問・約3分", 16, -1, "#fff", 5);
  ctx.restore();

  ctx.font = display(76);
  outlinedText(ctx, "タイプ・", left, 300, "#fff", 14, { color: C.hot, offset: 6 });
  outlinedText(ctx, "種族値診断", left, 392, "#fff", 14, { color: C.hot, offset: 6 });

  ctx.font = body(30, 900);
  ctx.fillStyle = C.muted;
  ctx.fillText(TAGLINE, left, 466);
  ctx.fillStyle = C.yellow;
  ctx.fillText(TAGLINE2, left, 510);

  ctx.font = body(20, 700);
  ctx.fillStyle = C.muted;
  ctx.textAlign = "right";
  ctx.fillText(`@${AUTHOR.xHandle}　｜　非公式ファンサイト`, OG_WIDTH - 40, OG_HEIGHT - 28);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("書き出しに失敗しました"))), "image/png"),
  );
}
