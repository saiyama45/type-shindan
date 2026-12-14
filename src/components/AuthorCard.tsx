import { AUTHOR, SISTER_SITE } from "../site.ts";

/** 結果画面の一番下：作った人の X と、別サイト（ちゃぴろぐ）の紹介 */
export function AuthorCard() {
  return (
    <aside className="card author-card" aria-label="この診断を作った人">
      <h3 className="card-title">この診断を作った人</h3>

      <a className="author-link" href={AUTHOR.xUrl} target="_blank" rel="noopener noreferrer">
        <span className="author-link-main">@{AUTHOR.xHandle}</span>
        <span className="author-link-sub">X をフォローして最新情報をチェック</span>
      </a>

      <a className="author-link" href={SISTER_SITE.url} target="_blank" rel="noopener">
        <span className="author-link-main">{SISTER_SITE.name}</span>
        <span className="author-link-sub">{SISTER_SITE.description}</span>
      </a>
    </aside>
  );
}
