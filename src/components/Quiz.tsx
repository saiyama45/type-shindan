import { useEffect, useRef, useState } from "react";
import { ANSWER_OPTIONS, STAT_LABELS, type Question } from "../logic/constants.ts";
import { preview } from "../logic/diagnose.ts";
import { TypeBadge } from "./TypeBadge.tsx";

export type QuizResult = {
  answers: number[];
  /** 1問ごとの回答時間（ミリ秒）。最後に答え直した時間 */
  timesMs: number[];
};

type Props = {
  questions: readonly Question[];
  onCancel: () => void;
  onFinish: (result: QuizResult) => void;
};

/** 丸の大きさ（両端ほど大きい：16Personalities 風） */
const DOT_SIZES = [52, 42, 32, 42, 52];

export function Quiz({ questions, onCancel, onFinish }: Props) {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<(number | undefined)[]>([]);
  const [timesMs, setTimesMs] = useState<number[]>([]);
  /** セクションの区切りで「ここまでのあなたは…」を出している */
  const [interlude, setInterlude] = useState(false);
  const shownAt = useRef(performance.now());

  const q = questions[index];
  const sections = [...new Set(questions.map((x) => x.section))];
  const sectionQuestions = questions.filter((x) => x.section === q.section);
  const posInSection = sectionQuestions.indexOf(q) + 1;

  // 質問が表示された時刻（回答時間の計測用）
  useEffect(() => {
    if (!interlude) shownAt.current = performance.now();
  }, [index, interlude]);

  const choose = (value: number) => {
    const elapsed = performance.now() - shownAt.current;
    const nextAnswers = [...answers];
    nextAnswers[index] = value;
    const nextTimes = [...timesMs];
    nextTimes[index] = elapsed;
    setAnswers(nextAnswers);
    setTimesMs(nextTimes);

    if (index === questions.length - 1) {
      onFinish({ answers: nextAnswers as number[], timesMs: nextTimes });
      return;
    }
    if (questions[index + 1].section !== q.section) {
      setInterlude(true);
      return;
    }
    setIndex(index + 1);
  };

  const back = () => {
    if (interlude) setInterlude(false);
    else if (index === 0) onCancel();
    else setIndex(index - 1);
  };

  const progress = (index + (interlude ? 1 : 0)) / questions.length;

  return (
    <section className="quiz">
      <div className="progress" aria-label={`${questions.length}問中${index + 1}問目`}>
        <div className="progress-text">
          <span>
            {q.section}（{sections.indexOf(q.section) + 1}/{sections.length}）
          </span>
          <span>
            {index + 1} / {questions.length}
          </span>
        </div>
        <div className="progress-bar">
          <div className="progress-fill" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>

      {interlude ? (
        <Interlude
          questions={questions}
          answers={answers.slice(0, index + 1) as number[]}
          cleared={q.section}
          next={questions[index + 1].section}
          onNext={() => {
            setInterlude(false);
            setIndex(index + 1);
          }}
        />
      ) : (
        <>
          <p className="quiz-count">Q{posInSection}</p>
          <h2 className="quiz-question" key={q.id}>
            {q.text}
          </h2>

          <div className="likert" role="radiogroup" aria-label={q.text}>
            <div className="likert-dots">
              {ANSWER_OPTIONS.map((o, i) => (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={answers[index] === o.value}
                  aria-label={o.label}
                  title={o.label}
                  className={`likert-dot ${o.value > 0 ? "is-agree" : o.value < 0 ? "is-disagree" : "is-neutral"}${
                    answers[index] === o.value ? " is-selected" : ""
                  }`}
                  style={{ width: DOT_SIZES[i], height: DOT_SIZES[i] }}
                  onClick={() => choose(o.value)}
                />
              ))}
            </div>
            <div className="likert-labels" aria-hidden="true">
              <span className="is-agree">そう思う</span>
              <span className="is-disagree">そう思わない</span>
            </div>
          </div>
        </>
      )}

      <button type="button" className="btn btn-text" onClick={back}>
        ← {index === 0 && !interlude ? "トップに戻る" : "前の質問に戻る"}
      </button>
    </section>
  );
}

function Interlude(props: {
  questions: readonly Question[];
  answers: number[];
  cleared: string;
  next: string;
  onNext: () => void;
}) {
  const p = preview(props.questions, props.answers);
  return (
    <div className="interlude">
      <p className="interlude-clear">{props.cleared} 完了</p>
      <p className="interlude-lead">ここまでのあなたは…</p>
      <div className="interlude-type">
        <TypeBadge type={p.type} />
        <span>タイプの気配！</span>
      </div>
      <p className="interlude-stat">
        いま一番伸びているのは <strong>{STAT_LABELS[p.stat]}</strong>
      </p>
      <p className="interlude-note">まだまだ変わるかも…？</p>
      <button type="button" className="btn btn-primary btn-large" onClick={props.onNext}>
        {props.next}へ進む
      </button>
    </div>
  );
}
