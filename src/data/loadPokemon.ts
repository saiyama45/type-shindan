import type { Pokemon } from "../logic/constants.ts";

let cache: Promise<Pokemon[]> | null = null;

/** public/data/pokemon.json を1回だけ読み込む（要件 5章：実行時に PokeAPI は叩かない） */
export function loadPokemon(): Promise<Pokemon[]> {
  cache ??= fetch(`${import.meta.env.BASE_URL}data/pokemon.json`).then((res) => {
    if (!res.ok) throw new Error(`pokemon.json の読み込みに失敗しました（${res.status}）`);
    return res.json() as Promise<Pokemon[]>;
  });
  cache.catch(() => {
    cache = null; // 失敗したら次回やり直せるようにする
  });
  return cache;
}
