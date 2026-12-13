import { useState } from "react";
import questionsJson from "./data/questions.json";
import type { Question } from "./logic/constants.ts";
import { loadPokemon } from "./data/loadPokemon.ts";
import { Top } from "./components/Top.tsx";
import { Quiz } from "./components/Quiz.tsx";
import { speedFromTimes } from "./logic/speed.ts";
import { decodeResult, encodeResult } from "./logic/share.ts";
import { Result } from "./components/Result.tsx";
import { Footer } from "./components/Footer.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";

const questions = questionsJson as Question[];

type Screen =
  | { name: "top"; notice?: string | null }
  | { name: "quiz" }
  | { name: "result"; answers: number[]; speedLevel: number; medianMs: number | null; shared: boolean };

const NOTICES = {
  outdated: "このリンクは質問が新しくなる前の結果のため表示できません。ぜひ最新版で診断してみてください！",
  invalid: "リンクが途中で切れているようです。結果を表示できませんでした。",
} as const;

/** 自分の結果の URL を覚えておき、再読み込みしたときに「シェアされた結果」扱いにしない */
const OWN_RESULT_KEY = "own-result";
const ownResult = () => {
  try {
    return sessionStorage.getItem(OWN_RESULT_KEY);
  } catch {
    return null;
  }
};
const rememberOwnResult = (query: string) => {
  try {
    sessionStorage.setItem(OWN_RESULT_KEY, query);
  } catch {
    // プライベートモード等で保存できなくても診断はできる
  }
};

/** 開いた URL から最初の画面を決める（シェアされた結果のリンクなら結果画面） */
function initialScreen(): Screen {
  const decoded = decodeResult(window.location.search, questions);
  switch (decoded.status) {
    case "ok":
      loadPokemon();
      return {
        name: "result",
        ...decoded.result,
        medianMs: null,
        shared: ownResult() !== encodeResult(decoded.result),
      };
    case "none":
      return { name: "top" };
    default:
      return { name: "top", notice: NOTICES[decoded.status] };
  }
}

/** アドレスバーの URL を差し替える（履歴は増やさない） */
function setQuery(query: string) {
  const url = window.location.pathname + (query ? `?${query}` : "") + window.location.hash;
  window.history.replaceState(null, "", url);
}

export function App() {
  const [screen, setScreen] = useState<Screen>(initialScreen);

  const go = (next: Screen) => {
    if (next.name === "result") {
      const query = encodeResult(next);
      setQuery(query);
      if (!next.shared) rememberOwnResult(query);
    } else {
      setQuery("");
    }
    setScreen(next);
    window.scrollTo(0, 0);
  };

  const startQuiz = () => {
    loadPokemon(); // 回答中に裏で読み込んでおく
    go({ name: "quiz" });
  };

  return (
    <div className="app">
      <main className="main">
        {screen.name === "top" && (
          <Top questionCount={questions.length} notice={screen.notice} onStart={startQuiz} />
        )}
        {screen.name === "quiz" && (
          <Quiz
            questions={questions}
            onCancel={() => go({ name: "top" })}
            onFinish={({ answers, timesMs }) => {
              const { level, medianMs } = speedFromTimes(timesMs);
              go({ name: "result", answers, speedLevel: level.id, medianMs, shared: false });
            }}
          />
        )}
        {screen.name === "result" && (
          <ErrorBoundary
            fallback={
              <Top
                questionCount={questions.length}
                notice="結果を表示できませんでした。お手数ですが、もう一度診断してください。"
                onStart={startQuiz}
              />
            }
          >
            <Result
              questions={questions}
              answers={screen.answers}
              speedLevel={screen.speedLevel}
              medianMs={screen.medianMs}
              shareUrl={`${window.location.origin}${window.location.pathname}?${encodeResult(screen)}`}
              shared={screen.shared}
              onRetry={startQuiz}
            />
          </ErrorBoundary>
        )}
      </main>
      <Footer />
    </div>
  );
}
