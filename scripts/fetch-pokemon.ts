/**
 * PokeAPI から全ポケモンの「ID・日本語名・タイプ・種族値」を取得して
 * public/data/pokemon.json に保存するスクリプト（要件 5章 / 10章ステップ1）。
 *
 * 実行: npm run fetch:pokemon
 *   - Node 23.6+ の型ストリップで直接実行する（追加の依存なし）
 *   - APIレスポンスは .cache/pokeapi/ にキャッシュするので、2回目以降は速い
 *   - キャッシュを捨てて取り直す場合: npm run fetch:pokemon -- --no-cache
 *
 * 比較対象の絞り込み（最終進化のみ・メガ/リージョンを含めるか等）は
 * 要件 9章で未決なので、ここでは全件を出力し、フラグで後から絞れるようにする。
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CACHE_DIR = path.join(ROOT, ".cache", "pokeapi");
const OUT_FILE = path.join(ROOT, "public", "data", "pokemon.json");
const API = "https://pokeapi.co/api/v2";
const CONCURRENCY = 8;
const USE_CACHE = !process.argv.includes("--no-cache");

type StatKey = "H" | "A" | "B" | "C" | "D" | "S";
type FormKind = "default" | "mega" | "regional" | "other";

export type PokemonEntry = {
  /** PokeAPI の pokemon ID（フォルムは 10000 番台） */
  id: number;
  /** 全国図鑑番号（species ID） */
  speciesId: number;
  /** 表示名（例: リザードン / メガリザードンＸ / ロコン（アローラのすがた）） */
  name: string;
  /** 種族としての日本語名 */
  speciesName: string;
  /** フォルム名（通常の姿は null） */
  formName: string | null;
  formKind: FormKind;
  /** 英語のタイプ名（例: ["fire", "flying"]） */
  types: string[];
  stats: Record<StatKey, number>;
  total: number;
  sprite: string | null;
  /** 最終進化形 or 進化しないポケモン */
  isFinal: boolean;
  isLegendary: boolean;
  isMythical: boolean;
};

const STAT_MAP: Record<string, StatKey> = {
  hp: "H",
  attack: "A",
  defense: "B",
  "special-attack": "C",
  "special-defense": "D",
  speed: "S",
};

const REGIONAL = /-(alola|galar|hisui|paldea)(-|$)/;
const EXCLUDED_FORM = /-(totem|starter)(-|$)/;

// ---------- fetch with cache / retry ----------

function cachePath(url: string): string {
  const rel = url.replace(API + "/", "").replace(/[/?=&]+/g, "_").replace(/_$/, "");
  return path.join(CACHE_DIR, rel + ".json");
}

async function getJson(url: string): Promise<any> {
  const file = cachePath(url);
  if (USE_CACHE && existsSync(file)) {
    return JSON.parse(await readFile(file, "utf8"));
  }
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const res = await fetch(url);
      if (res.status === 404) throw Object.assign(new Error(`404 ${url}`), { fatal: true });
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      const json = await res.json();
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, JSON.stringify(json));
      return json;
    } catch (e: any) {
      if (e?.fatal) throw e;
      lastErr = e;
      await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    }
  }
  throw lastErr;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
      done++;
      if (done % 50 === 0 || done === items.length) {
        process.stdout.write(`\r  ${done}/${items.length}`);
      }
    }
  };
  await Promise.all(Array.from({ length: limit }, worker));
  process.stdout.write("\n");
  return results;
}

// ---------- helpers ----------

function jaName(names: { name: string; language: { name: string } }[]): string | null {
  return (
    names.find((n) => n.language.name === "ja-hrkt")?.name ??
    names.find((n) => n.language.name === "ja")?.name ??
    null
  );
}

function idFromUrl(url: string): number {
  return Number(url.match(/\/(\d+)\/?$/)![1]);
}

/** 進化チェーンから「これ以上進化しない種族」の species ID 集合を作る */
function collectFinalSpecies(chain: any, out: Set<number>): void {
  if (chain.evolves_to.length === 0) out.add(idFromUrl(chain.species.url));
  for (const child of chain.evolves_to) collectFinalSpecies(child, out);
}

function sameBattleData(a: Pick<PokemonEntry, "types" | "stats">, b: Pick<PokemonEntry, "types" | "stats">): boolean {
  return (
    a.types.join() === b.types.join() &&
    (Object.keys(a.stats) as StatKey[]).every((k) => a.stats[k] === b.stats[k])
  );
}

// ---------- main ----------

async function main() {
  console.log(`cache: ${USE_CACHE ? "on" : "off"}`);

  const list = await getJson(`${API}/pokemon-species?limit=100000`);
  const speciesUrls: string[] = list.results.map((r: any) => r.url);
  console.log(`species: ${speciesUrls.length}`);

  console.log("fetching species...");
  const species = await mapLimit(speciesUrls, CONCURRENCY, (u) => getJson(u));

  console.log("fetching evolution chains...");
  const chainUrls = [...new Set(species.map((s) => s.evolution_chain?.url).filter(Boolean))] as string[];
  const chains = await mapLimit(chainUrls, CONCURRENCY, (u) => getJson(u));
  const finalSpecies = new Set<number>();
  for (const c of chains) collectFinalSpecies(c.chain, finalSpecies);
  // 進化チェーンを持たない種族は進化しない扱い
  for (const s of species) if (!s.evolution_chain) finalSpecies.add(s.id);

  console.log("fetching pokemon (all varieties)...");
  const varieties = species.flatMap((s) =>
    s.varieties.map((v: any) => ({ s, isDefault: v.is_default as boolean, url: v.pokemon.url as string })),
  );
  const pokemons = await mapLimit(varieties, CONCURRENCY, (v) => getJson(v.url));

  const entries: PokemonEntry[] = [];
  const defaults = new Map<number, PokemonEntry>();
  const pending: { v: (typeof varieties)[number]; p: any }[] = [];

  varieties.forEach((v, i) => {
    const p = pokemons[i];
    const stats = Object.fromEntries(
      p.stats.map((st: any) => [STAT_MAP[st.stat.name], st.base_stat]),
    ) as Record<StatKey, number>;
    const speciesName = jaName(v.s.names) ?? v.s.name;
    const base: PokemonEntry = {
      id: p.id,
      speciesId: v.s.id,
      name: speciesName,
      speciesName,
      formName: null,
      formKind: "default",
      types: [...p.types].sort((a: any, b: any) => a.slot - b.slot).map((t: any) => t.type.name),
      stats,
      total: Object.values(stats).reduce((a, b) => a + b, 0),
      sprite: p.sprites?.front_default ?? null,
      isFinal: finalSpecies.has(v.s.id),
      isLegendary: v.s.is_legendary,
      isMythical: v.s.is_mythical,
    };
    if (v.isDefault) {
      entries.push(base);
      defaults.set(v.s.id, base);
    } else {
      pending.push({ v, p: { ...p, _entry: base } });
    }
  });

  // 通常の姿とタイプ・種族値が同じフォルム（キョダイマックス、ぬしポケモン、帽子ピカチュウ等）は除外
  // ぬしポケモン・Let's Go の相棒は通常の対戦に出ないフォルムなので除外
  const distinct = pending.filter(({ v, p }) => {
    if (EXCLUDED_FORM.test(p.name)) return false;
    const d = defaults.get(v.s.id);
    return !d || !sameBattleData(d, p._entry);
  });

  console.log(`fetching form names (${distinct.length} distinct forms)...`);
  const forms = await mapLimit(distinct, CONCURRENCY, ({ p }) => getJson(p.forms[0].url));
  distinct.forEach(({ p }, i) => {
    const e: PokemonEntry = p._entry;
    const f = forms[i];
    const formName = jaName(f.form_names) ?? jaName(f.names) ?? f.form_name ?? p.name;
    e.formName = formName;
    e.formKind = f.is_mega ? "mega" : REGIONAL.test(p.name) ? "regional" : "other";
    // メガシンカの form_names は「メガリザードンＸ」のようなフルネームなのでそのまま使う
    e.name = e.formKind === "mega" ? formName : `${e.speciesName}（${formName}）`;
    entries.push(e);
  });

  entries.sort((a, b) => a.speciesId - b.speciesId || a.id - b.id);

  await mkdir(path.dirname(OUT_FILE), { recursive: true });
  // 1行1匹で出力（差分が読みやすく、サイズも抑えられる）
  const body = "[\n" + entries.map((e) => JSON.stringify(e)).join(",\n") + "\n]\n";
  await writeFile(OUT_FILE, body);

  const count = (f: (e: PokemonEntry) => boolean) => entries.filter(f).length;
  console.log(`\nwrote ${entries.length} entries -> ${path.relative(ROOT, OUT_FILE)}`);
  console.log(`  default: ${count((e) => e.formKind === "default")}`);
  console.log(`  mega: ${count((e) => e.formKind === "mega")}`);
  console.log(`  regional: ${count((e) => e.formKind === "regional")}`);
  console.log(`  other forms: ${count((e) => e.formKind === "other")}`);
  console.log(`  final (default only): ${count((e) => e.formKind === "default" && e.isFinal)}`);
  const noJa = entries.filter((e) => /^[\x20-\x7e]+$/.test(e.speciesName) || (e.formName && /^[\x20-\x7e]+$/.test(e.formName)));
  console.log(`  missing ja name: ${noJa.length}${noJa.length ? " -> " + noJa.map((e) => e.name).join(", ") : ""}`);
  console.log(`  missing sprite: ${count((e) => !e.sprite)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
