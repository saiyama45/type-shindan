import { STAT_KEYS, STAT_LABELS } from "../logic/constants.ts";
import type { Match } from "../logic/diagnose.ts";
import { Sprite } from "./Sprite.tsx";
import { TypeBadge } from "./TypeBadge.tsx";

const percent = (m: Match) => `${Math.round(m.score * 100)}%`;

/** 一番近いポケモンを大きく、2〜3番目を小さく表示（要件 3章） */
export function Matches({ matches }: { matches: readonly Match[] }) {
  const [best, ...others] = matches;
  if (!best) return null;
  const p = best.pokemon;

  return (
    <div className="matches">
      <div className="match-best">
        <Sprite pokemon={p} size={120} />
        <div className="match-best-body">
          <div className="match-best-label">一番近いポケモン</div>
          <div className="match-best-name">{p.name}</div>
          <div className="match-types">
            {p.types.map((t) => (
              <TypeBadge key={t} type={t} small />
            ))}
          </div>
          <div className="match-best-score">
            一致度 <strong>{percent(best)}</strong>
          </div>
        </div>
      </div>

      <table className="match-stats-table">
        <thead>
          <tr>
            {STAT_KEYS.map((k) => (
              <th key={k} scope="col">
                {STAT_LABELS[k]}
              </th>
            ))}
            <th scope="col">合計</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            {STAT_KEYS.map((k) => (
              <td key={k}>{p.stats[k]}</td>
            ))}
            <td>{p.total}</td>
          </tr>
        </tbody>
      </table>

      {others.length > 0 && (
        <ol className="match-others" start={2}>
          {others.map((m, i) => (
            <li key={m.pokemon.id} className="match-other">
              <span className="match-other-rank">{i + 2}</span>
              <Sprite pokemon={m.pokemon} size={56} />
              <span className="match-other-body">
                <span className="match-other-name">{m.pokemon.name}</span>
                <span className="match-types">
                  {m.pokemon.types.map((t) => (
                    <TypeBadge key={t} type={t} small />
                  ))}
                </span>
              </span>
              <span className="match-other-score">{percent(m)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
