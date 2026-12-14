import { AUTHOR, SISTER_SITE } from "../site.ts";

/** 非公式ファンサイトの注意書き（全ページ必須：要件 8章）と運営者 */
export function Footer() {
  return (
    <footer className="footer">
      <p className="footer-author">
        運営：
        <a href={AUTHOR.xUrl} target="_blank" rel="noopener noreferrer">
          @{AUTHOR.xHandle}
        </a>
        <span className="footer-sep">／</span>
        <a href={SISTER_SITE.url} target="_blank" rel="noopener">
          {SISTER_SITE.name}
        </a>
      </p>
      <p>
        当サイトは個人が運営する非公式のファンサイトです。株式会社ポケモン・任天堂・クリーチャーズ・ゲームフリークとは一切関係ありません。ポケモンの名称・画像等の著作権は各権利者に帰属します。
      </p>
      <p>
        ポケモンのデータは <a href="https://pokeapi.co/" target="_blank" rel="noreferrer">PokeAPI</a> を利用しています。
      </p>
    </footer>
  );
}
