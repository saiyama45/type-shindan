/** サイト全体の設定 */
export const SITE_NAME = "タイプ・種族値診断";

/** 1問あたりの目安秒数（トップの「約◯分」表示用） */
export const SECONDS_PER_QUESTION = 6;

/** 運営者（フッター・結果画面・結果画像で紹介する） */
export const AUTHOR = {
  xHandle: "yumina_poke",
  xUrl: "https://x.com/yumina_poke",
} as const;

/** 運営者の別サイト */
export const SISTER_SITE = {
  name: "ちゃぴろぐ",
  url: "https://chapilog.vercel.app/",
  description: "構築・対戦記録・戦績をまとめて管理できる、ポケモン対戦勢のためのWebアプリ",
} as const;
