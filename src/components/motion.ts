import { useEffect, useState } from "react";

/** 「動きを減らす」設定のときは演出を省く */
export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** 0 から target まで数字を回す（最後に減速して止まる） */
export function useCountUp(target: number, durationMs = 1200, delayMs = 0): number {
  const [value, setValue] = useState(() => (prefersReducedMotion() ? target : 0));

  useEffect(() => {
    if (prefersReducedMotion()) {
      setValue(target);
      return;
    }
    let frame = 0;
    let start: number | null = null;
    const timer = setTimeout(() => {
      const tick = (now: number) => {
        start ??= now;
        const t = Math.min(1, (now - start) / durationMs);
        const eased = 1 - (1 - t) ** 4;
        setValue(Math.round(target * eased));
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }, delayMs);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [target, durationMs, delayMs]);

  return value;
}

/** ms 後に true になる（演出の待ち時間用） */
export function useDelay(ms: number, enabled = true): boolean {
  const [done, setDone] = useState(!enabled || ms <= 0 || prefersReducedMotion());
  useEffect(() => {
    if (done) return;
    const timer = setTimeout(() => setDone(true), ms);
    return () => clearTimeout(timer);
  }, [done, ms]);
  return done;
}
