import { useEffect, useMemo, useState } from "react";
import type { Pokemon, Question } from "../logic/constants.ts";
import { diagnose, strengthTraits } from "../logic/diagnose.ts";
import { loadPokemon } from "../data/loadPokemon.ts";
import { TypeBadge } from "./TypeBadge.tsx";
import { RadarChart } from "./RadarChart.tsx";
import { Matches } from "./Matches.tsx";
import { Reasons } from "./Reasons.tsx";
import { ImageSaver } from "./ImageSaver.tsx";
import { AuthorCard } from "./AuthorCard.tsx";
import { burstCount, shareIntentUrl, shareText } from "../logic/share.ts";
import { useCountUp, useDelay } from "./motion.ts";

type Props = {
  questions: readonly Question[];
  answers: number[];
  speedLevel: number;
  /** 名前（任意）。結果には影響せず表示だけ */
  playerName?: string;
  /** この結果を開くための URL（シェア用） */
  shareUrl: string;
  /** シェアされたリンクから開いた（自分の結果ではない） */
  shared: boolean;
  onRetry: () => void;
};

export function Result({ questions, answers, speedLevel, playerName, shareUrl, shared, onRetry }: Props) {
  // 名前があれば「◯◯」、なければ「あなた」（シェアされた結果は「この人」）
  const who = playerName ?? (shared ? "この人" : "あなた");
  const [imageOpen, setImageOpen] = useState(false);
  const [pokemon, setPokemon] = useState<Pokemon[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    setError(null);
    loadPokemon()
      .then((p) => alive && setPokemon(p))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  const result = useMemo(
    () => diagnose(questions, answers, pokemon ?? [], { speedLevel }),
    [questions, answers, pokemon, speedLevel],
  );
  const best = result.matches[0];

  // 自分の結果は「解析中…」でためてから発表する（シェアされた結果はすぐ見せる）
  const revealed = useDelay(1600, !shared);
  const total = useCountUp(revealed ? result.total : 0, 1400, 700);
  const bursts = burstCount(result);
  const traits = useMemo(() => strengthTraits(questions, answers), [questions, answers]);
  const high = result.rank.min >= 600;

  if (!revealed) return <Analyzing />;

  return (
    <section className={`result is-revealing${high ? " is-high" : ""}`} data-rank={result.rank.min}>
      {high && <div className="result-flash" aria-hidden="true" />}
      {shared && (
        <div className="shared-banner">
          <p>シェアされた診断結果です</p>
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            自分も診断してみる
          </button>
        </div>
      )}
      <p className="result-heading">
        {playerName ? <strong className="result-player">{playerName}</strong> : who}がポケモンなら…
      </p>

      <div className="result-types">
        {result.types.map((t, i) => (
          <span key={t} className="reveal-slam" style={{ animationDelay: `${0.15 + i * 0.2}s` }}>
            <TypeBadge type={t} large />
          </span>
        ))}
      </div>

      <div className="result-hero reveal-up" style={{ animationDelay: "0.6s" }}>
        <p className="result-total-big" aria-label={`合計種族値 ${result.total}`}>
          <span className="result-total-label">合計</span>
          <span className="result-total-num">{total}</span>
        </p>
        <span className="rank-name reveal-stamp" style={{ animationDelay: "2.1s" }}>
          {result.rank.name}
        </span>
        <span className="rank-desc">{result.description}</span>
        {bursts > 0 && (
          <span className="burst-chip reveal-stamp" style={{ animationDelay: "2.4s" }}>
            限界突破 ×{bursts}
          </span>
        )}
        {/* 合計の決め手は、どの質問かは伏せて「強さの源」の一言だけ見せる（合計を狙って答えを変えにくくするため） */}
        <p className="trait-row reveal-up" style={{ animationDelay: "2.6s" }}>
          <span className="trait-label">強さの源</span>
          {traits.length > 0 ? (
            traits.map((t) => (
              <span className="trait-chip" key={t}>
                {t}
              </span>
            ))
          ) : (
            <span className="trait-chip is-dormant">まだ眠っている伸びしろ</span>
          )}
        </p>
      </div>

      <div className="card reveal-up" style={{ animationDelay: "0.9s" }}>
        <h3 className="card-title">{who}の種族値</h3>
        <RadarChart
          mine={{ stats: result.stats, label: who }}
          compare={best && { stats: best.pokemon.stats, label: best.pokemon.name }}
        />
      </div>

      {/* どの回答が効いたかは、気になる人だけが開いて見る */}
      <details className="card reasons-card reveal-up" style={{ animationDelay: "1.1s" }}>
        <summary className="reasons-summary">
          <span className="card-title">なぜこの結果？</span>
          <span className="reasons-toggle" aria-hidden="true" />
        </summary>
        <Reasons questions={questions} answers={answers} result={result} />
      </details>

      <div className="card reveal-up" style={{ animationDelay: "1.3s" }}>
        <h3 className="card-title">種族値が近いポケモン</h3>
        {error ? (
          <div className="notice">
            <p>{error}</p>
            <button type="button" className="btn btn-text" onClick={() => setReloadKey((k) => k + 1)}>
              もう一度読み込む
            </button>
          </div>
        ) : !pokemon ? (
          <p className="notice">読み込み中…</p>
        ) : (
          <Matches matches={result.matches} />
        )}
      </div>

      <div className="result-actions">
        {!shared && (
          <>
            <a
              className="btn btn-large btn-x"
              href={shareIntentUrl(shareText(result, playerName), shareUrl)}
              target="_blank"
              rel="noopener noreferrer"
            >
              Xでシェア
            </a>
            <button type="button" className="btn btn-large btn-outline" onClick={() => setImageOpen(true)}>
              結果画像を保存
            </button>
          </>
        )}
        <button type="button" className="btn btn-primary btn-large" onClick={onRetry}>
          {shared ? "自分も診断してみる" : "もう一度診断"}
        </button>
      </div>

      <AuthorCard />

      {imageOpen && <ImageSaver result={result} traits={traits} playerName={playerName} onClose={() => setImageOpen(false)} />}
    </section>
  );
}

/** 結果発表前のため（数字がシャッフルされる六角形） */
function Analyzing() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setN((x) => x + 1), 70);
    return () => clearInterval(timer);
  }, []);
  const digits = [0, 1, 2, 3, 4, 5].map((i) => ((n * 37 + i * 53) % 190) + 10);
  return (
    <section className="analyzing" role="status" aria-live="polite">
      <div className="analyzing-hex" aria-hidden="true">
        {digits.map((d, i) => (
          <span key={i} className="analyzing-digit" style={{ ["--i" as string]: i }}>
            {d}
          </span>
        ))}
      </div>
      <p className="analyzing-text">あなたの種族値を解析中…</p>
    </section>
  );
}
