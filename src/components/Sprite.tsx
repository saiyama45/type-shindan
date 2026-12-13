import { useState } from "react";
import type { Pokemon } from "../logic/constants.ts";

/** PokeAPI のドット絵（表示時に URL で読み込む：要件 5章）。読めないときは名前の頭文字で代用 */
export function Sprite({ pokemon, size }: { pokemon: Pokemon; size: number }) {
  const [failed, setFailed] = useState(false);
  if (!pokemon.sprite || failed) {
    return (
      <span className="sprite sprite-fallback" style={{ width: size, height: size }} aria-hidden="true">
        {pokemon.name.slice(0, 1)}
      </span>
    );
  }
  return (
    <img
      className="sprite"
      src={pokemon.sprite}
      alt={pokemon.name}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
