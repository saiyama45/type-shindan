import { TYPE_ORDER } from "../logic/constants.ts";
import { TypeBadge } from "./TypeBadge.tsx";
import { SECONDS_PER_QUESTION, SITE_NAME } from "../site.ts";
import { NAME_MAX } from "../logic/share.ts";

type Props = {
  questionCount: number;
  /** 開いたリンクから結果を出せなかったときの案内 */
  notice?: string | null;
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  onStart: () => void;
};

/** 流れる帯に並べるタイプ（2周ぶん並べて継ぎ目なくループさせる） */
const TICKER = [...TYPE_ORDER, ...TYPE_ORDER];

export function Top({ questionCount, notice, playerName, onPlayerNameChange, onStart }: Props) {
  const minutes = Math.max(1, Math.round((questionCount * SECONDS_PER_QUESTION) / 60));
  return (
    <section className="top">
      <div className="type-ticker" aria-hidden="true">
        <div className="type-ticker-track">
          {TICKER.map((t, i) => (
            <TypeBadge key={i} type={t} />
          ))}
        </div>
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
      <label className="name-field">
        <span className="name-label">
          あなたの名前 <small>（なくてもOK・{NAME_MAX}文字まで）</small>
        </span>
        <input
          className="name-input"
          type="text"
          value={playerName}
          placeholder="ニックネーム"
          autoComplete="nickname"
          enterKeyHint="go"
          onChange={(e) => onPlayerNameChange([...e.target.value].slice(0, NAME_MAX).join(""))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) onStart();
          }}
        />
      </label>
      <button type="button" className="btn btn-primary btn-large top-start" onClick={onStart}>
        診断スタート
      </button>
      <p className="top-meta">約{minutes}分・登録不要</p>
      <p className="top-hint">※ 答えるスピードも結果に影響するかも…？</p>
    </section>
  );
}
