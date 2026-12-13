import { TYPE_INFO, TYPE_ORDER } from "../logic/constants.ts";
import { SECONDS_PER_QUESTION, SITE_NAME } from "../site.ts";

type Props = {
  questionCount: number;
  /** 開いたリンクから結果を出せなかったときの案内 */
  notice?: string | null;
  onStart: () => void;
};

/** 背景にふわふわ浮かぶタイプ色の光（位置は固定。毎回同じ見た目にする） */
const ORBS = TYPE_ORDER.filter((_, i) => i % 2 === 0).map((t, i) => ({
  color: TYPE_INFO[t].color,
  left: `${(i * 37) % 100}%`,
  top: `${(i * 53 + 7) % 90}%`,
  delay: `${(i * 0.7) % 4}s`,
  size: 8 + ((i * 5) % 12),
}));

export function Top({ questionCount, notice, onStart }: Props) {
  const minutes = Math.max(1, Math.round((questionCount * SECONDS_PER_QUESTION) / 60));
  return (
    <section className="top">
      <div className="top-orbs" aria-hidden="true">
        {ORBS.map((o, i) => (
          <span
            key={i}
            className="top-orb"
            style={{
              ["--c" as string]: o.color,
              left: o.left,
              top: o.top,
              width: o.size,
              height: o.size,
              animationDelay: o.delay,
            }}
          />
        ))}
      </div>

      {notice && (
        <p className="notice top-notice" role="status">
          {notice}
        </p>
      )}
      <p className="top-eyebrow">全{questionCount}問の性格診断</p>
      <h1 className="top-title">{SITE_NAME}</h1>
      <p className="top-lead">
        質問に答えると、あなただけの
        <br />
        <strong>タイプ</strong>と<strong>種族値</strong>がわかります。
      </p>
      <button type="button" className="btn btn-primary btn-large top-start" onClick={onStart}>
        診断スタート
      </button>
      <p className="top-meta">約{minutes}分・登録不要</p>
      <p className="top-hint">※ 答えるスピードも結果に影響するかも…？</p>
    </section>
  );
}
