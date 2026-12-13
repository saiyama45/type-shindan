import { STAT_KEYS, STAT_LABELS, answerLabel, type Question } from "../logic/constants.ts";
import { reasonsFor, type DiagnosisResult, type Reason } from "../logic/diagnose.ts";
import { TypeBadge } from "./TypeBadge.tsx";

type Props = {
  questions: readonly Question[];
  answers: readonly number[];
  result: DiagnosisResult;
  /** 今回の回答時間の中央値（シェアされたリンクから開いたときは不明なので null） */
  medianMs: number | null;
};

/** 「なぜこの数値・タイプなのか」を回答から見せる（要件 2章：理由のある種族値） */
export function Reasons({ questions, answers, result, medianMs }: Props) {
  const { level, bonus } = result.speed;
  // 段階のボーナスが 200 の上限で削られたときは「上限」と添える（ボーナスなしと誤解されないように）
  const bonusText = STAT_KEYS.filter((k) => level.bonus[k])
    .map((k) => {
      const full = level.bonus[k]!;
      const got = bonus[k] ?? 0;
      if (got === full) return `${STAT_LABELS[k]} +${full}`;
      return got > 0 ? `${STAT_LABELS[k]} +${got}（上限の200に到達）` : `${STAT_LABELS[k]} +${full}…はすでに上限の200！`;
    })
    .join(" / ");
  const topStats = [...STAT_KEYS].sort((a, b) => result.stats[b] - result.stats[a]).slice(0, 2);
  const mainType = result.types[0];

  return (
    <div className="reasons">
      <div className="reason-block">
        <h4 className="reason-title">回答スピード</h4>
        <p className="reason-speed">
          <strong>{level.name}</strong>
          {medianMs !== null && <span>（1問あたり {(medianMs / 1000).toFixed(1)}秒）</span>}
          <span className="reason-bonus">{bonusText ? `→ ${bonusText}` : "→ ボーナスなし"}</span>
        </p>
      </div>

      {topStats.map((k) => (
        <div className="reason-block" key={k}>
          <h4 className="reason-title">
            {STAT_LABELS[k]}が高いのは…
          </h4>
          <ReasonList reasons={reasonsFor(questions, answers, { stat: k }, 2)} />
        </div>
      ))}

      <div className="reason-block">
        <h4 className="reason-title">
          <TypeBadge type={mainType} small /> タイプの決め手は…
        </h4>
        <ReasonList reasons={reasonsFor(questions, answers, { type: mainType }, 2)} />
      </div>
    </div>
  );
}

function ReasonList({ reasons }: { reasons: Reason[] }) {
  if (reasons.length === 0) return <p className="reason-empty">回答スピードのボーナスによるもの</p>;
  return (
    <ul className="reason-list">
      {reasons.map((r) => (
        <li key={r.question.id}>
          <span className="reason-q">「{r.question.text}」</span>
          <span className="reason-a">に {answerLabel(r.value)}</span>
        </li>
      ))}
    </ul>
  );
}
