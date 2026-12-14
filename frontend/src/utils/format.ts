export function fmtNum(value: number | null | undefined, digits = 4): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "N/A";
  const abs = Math.abs(value);
  if (abs === 0) return "0";
  if (abs < 1e-3 || abs >= 1e6) return value.toExponential(3);
  return value.toFixed(digits).replace(/\.?0+$/, "");
}

export function fmtPercentFromRatio(ratio: number | null | undefined): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "N/A";
  const pct = ratio * 100;
  if (pct === 0) return "0%";
  if (pct < 1e-4) return `${pct.toExponential(3)}%`;
  if (pct < 0.1) return `${pct.toFixed(4)}%`;
  if (pct < 10) return `${pct.toFixed(3)}%`;
  return `${pct.toFixed(2)}%`;
}

export function fmtPercentValue(pct: number | string | null | undefined): string {
  if (pct === null || pct === undefined) return "—";
  if (typeof pct === "string") return `${pct}%`;
  if (!Number.isFinite(pct)) return "—";
  if (pct === 0) return "0%";
  if (pct < 1e-3) return `${pct.toExponential(3)}%`;
  if (pct < 0.1) return `${pct.toFixed(4)}%`;
  if (pct < 10) return `${pct.toFixed(3)}%`;
  return `${pct.toFixed(2)}%`;
}

export function fmtMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "N/A";
  if (ms < 1) return `${ms.toFixed(4)} ms`;
  if (ms < 100) return `${ms.toFixed(2)} ms`;
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  return `${ms.toFixed(1)} ms`;
}

export function fmtMib(mib: number | null | undefined): string {
  if (mib === null || mib === undefined || !Number.isFinite(mib)) return "N/A";
  if (mib < 0.01) return `${mib.toExponential(3)} MiB`;
  return `${mib.toFixed(4)} MiB`;
}

export function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}
