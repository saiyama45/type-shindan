import { TYPE_INFO, type TypeName } from "../logic/constants.ts";

/** 公式のタイプアイコンは使わず、色付きの文字バッジで表示する（要件 8章） */
export function TypeBadge({ type, small = false, large = false }: { type: string; small?: boolean; large?: boolean }) {
  const info = TYPE_INFO[type as TypeName];
  return (
    <span className={`type-badge${small ? " is-small" : ""}${large ? " is-large" : ""}`}
      style={{ ["--type" as string]: info?.color ?? "#888" }}>
      {info?.ja ?? type}
    </span>
  );
}
