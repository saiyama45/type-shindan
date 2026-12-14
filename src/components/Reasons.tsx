import { STAT_KEYS, STAT_LABELS, answerLabel, type Question } from "../logic/constants.ts";
import { reasonsFor, type DiagnosisResult, type Reason } from "../logic/diagnose.ts";
import { TypeBadge } from "./TypeBadge.tsx";

type Props = {
  questions: readonly Question[];
  answers: readonly number[];
  result: DiagnosisResult;
};

/** 「なぜこの数値・タイプなのか」を回答から見せる（要件 2章：理由のある種族値） */
export function Reasons({ questions, answers, result }: Props) {
  const topStats = [...STAT_KEYS].sort((a, b) => result.stats[b] - result.stats[a]).slice(0, 2);
  const mainType = result.types[0];

  return (
    <div className="reasons">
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
  if (reasons.length === 0) return <p className="reason-empty">全体の回答の積み重ねによるもの</p>;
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
