import { useEffect, useState } from "react";
import type { DiagnosisResult } from "../logic/diagnose.ts";
import { renderResultImage } from "../image/resultImage.ts";

const FILE_NAME = "type-shindan-result.png";

type State = { status: "loading" } | { status: "ready"; blob: Blob; url: string } | { status: "error"; message: string };

type Props = { result: DiagnosisResult; traits: string[]; playerName?: string; onClose: () => void };

/**
 * 結果画像のプレビューと保存。
 * スマホでは download 属性が効かないことがあるので、共有シート（写真に保存できる）と長押し保存も案内する。
 */
export function ImageSaver({ result, traits, playerName, onClose }: Props) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let url: string | null = null;
    let alive = true;
    renderResultImage(result, traits, playerName)
      .then((blob) => {
        if (!alive) return;
        url = URL.createObjectURL(blob);
        setState({ status: "ready", blob, url });
      })
      .catch((e: unknown) => alive && setState({ status: "error", message: e instanceof Error ? e.message : String(e) }));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [result, traits, playerName]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const file = state.status === "ready" ? new File([state.blob], FILE_NAME, { type: "image/png" }) : null;
  const canShareFile = !!file && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="結果画像" onClick={(e) => e.stopPropagation()}>
        {state.status === "loading" && <p className="notice">画像を作成中…</p>}
        {state.status === "error" && <p className="notice">{state.message}</p>}
        {state.status === "ready" && (
          <>
            <img className="modal-image" src={state.url} alt="診断結果の画像" />
            <p className="modal-hint">スマホは画像を長押しでも保存できます</p>
            <div className="modal-actions">
              {canShareFile && (
                <button
                  type="button"
                  className="btn btn-primary btn-large"
                  onClick={() => navigator.share({ files: [file!] }).catch(() => {})}
                >
                  共有・写真に保存
                </button>
              )}
              <a
                className={`btn btn-large ${canShareFile ? "btn-outline" : "btn-primary"}`}
                href={state.url}
                download={FILE_NAME}
              >
                画像をダウンロード
              </a>
            </div>
          </>
        )}
        <button type="button" className="btn btn-text modal-close" onClick={onClose}>
          閉じる
        </button>
      </div>
    </div>
  );
}
