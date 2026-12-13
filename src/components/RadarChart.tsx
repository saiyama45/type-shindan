import { RADAR_FRAME_MAX as FRAME_MAX, STAT_LABELS, type StatKey, type Stats } from "../logic/constants.ts";

/** ゲームの能力画面と同じく、上から時計回りに H → A → B → S → D → C */
const AXES: readonly StatKey[] = ["H", "A", "B", "S", "D", "C"];

/** はみ出した分を描けるよう、六角形のまわりに余白を多めに取る */
const SIZE = 400;
const CENTER = SIZE / 2;
const RADIUS = 115;
const LABEL_GAP = 30;
const RINGS = [0.25, 0.5, 0.75, 1];
/** 飛び出しすぎて画面外に出ないための上限（枠の何倍まで描くか） */
const MAX_OVERFLOW = 1.4;

type Series = { stats: Stats; label: string };

type Props = {
  /** 自分の種族値（塗りつぶし） */
  mine: Series;
  /** 比較用（点線）。一番近いポケモンなど */
  compare?: Series;
};

const angleOf = (axis: number) => -Math.PI / 2 + (axis * 2 * Math.PI) / AXES.length;

function point(axis: number, ratio: number): [number, number] {
  const a = angleOf(axis);
  return [CENTER + Math.cos(a) * RADIUS * ratio, CENTER + Math.sin(a) * RADIUS * ratio];
}

const ratioOf = (v: number) => Math.min(v / FRAME_MAX, MAX_OVERFLOW);
const toPoints = (pts: [number, number][]) => pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

/** 六角形のレーダーチャート（自作SVG） */
export function RadarChart({ mine, compare }: Props) {
  const polygon = (s: Stats) => toPoints(AXES.map((k, i) => point(i, ratioOf(s[k]))));
  const summary = AXES.map((k) => `${STAT_LABELS[k]} ${mine.stats[k]}`).join("、");

  return (
    <figure className="radar">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={`${mine.label}の種族値：${summary}`}>
        <defs>
          <filter id="radar-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {RINGS.map((r) => (
          <polygon
            key={r}
            className={r === 1 ? "radar-ring is-frame" : "radar-ring"}
            points={toPoints(AXES.map((_, i) => point(i, r)))}
          />
        ))}
        {AXES.map((_, i) => {
          const [x, y] = point(i, 1);
          return <line key={i} className="radar-axis" x1={CENTER} y1={CENTER} x2={x} y2={y} />;
        })}

        {compare && <polygon className="radar-compare" points={polygon(compare.stats)} />}
        <polygon className="radar-mine" points={polygon(mine.stats)} />

        {AXES.map((k, i) => {
          const v = mine.stats[k];
          const over = v > FRAME_MAX;
          const [x, y] = point(i, ratioOf(v));
          if (!over) return <circle key={k} className="radar-dot" cx={x} cy={y} r={3.5} />;
          // 枠から飛び出した項目：枠の外の部分を光る線で強調し、先端を脈打たせる
          const [fx, fy] = point(i, 1);
          return (
            <g key={k} className="radar-burst" filter="url(#radar-glow)">
              <line x1={fx} y1={fy} x2={x} y2={y} />
              <circle className="radar-burst-pulse" cx={x} cy={y} r={7} />
              <circle cx={x} cy={y} r={5} />
            </g>
          );
        })}

        {AXES.map((k, i) => {
          const v = mine.stats[k];
          const over = v > FRAME_MAX;
          // 飛び出した項目はラベルも外へ押し出す
          const r = Math.max(RADIUS, RADIUS * ratioOf(v)) + (over ? LABEL_GAP + 14 : LABEL_GAP);
          const x = CENTER + Math.cos(angleOf(i)) * r;
          const y = CENTER + Math.sin(angleOf(i)) * r;
          return (
            <text key={k} className={over ? "radar-label is-over" : "radar-label"} x={x} y={y - 8} textAnchor="middle">
              <tspan x={x}>{over ? "限界突破！" : STAT_LABELS[k]}</tspan>
              <tspan x={x} dy="1.25em" className="radar-value">
                {over ? `${STAT_LABELS[k]} ${v}` : v}
              </tspan>
            </text>
          );
        })}
      </svg>

      {compare && (
        <figcaption className="radar-legend">
          <span className="legend-item">
            <span className="legend-swatch is-mine" />
            {mine.label}
          </span>
          <span className="legend-item">
            <span className="legend-swatch is-compare" />
            {compare.label}
          </span>
        </figcaption>
      )}
    </figure>
  );
}
