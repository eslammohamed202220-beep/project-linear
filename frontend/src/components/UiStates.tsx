import { AlertCircle, AlertTriangle, CheckCircle2, Info, Inbox, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";

export function SkeletonBlock({ className = "h-24" }: { className?: string }) {
  return (
    <div
      aria-busy="true"
      className={`animate-pulse rounded-2xl bg-white/[0.04] border border-white/10 ${className}`}
    />
  );
}

export function ErrorBanner({
  title = "Error",
  message,
  details,
  onRetry,
}: {
  title?: string;
  message: string;
  details?: string[];
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-rose-400/35 bg-rose-950/35 p-4 text-sm text-rose-100 backdrop-blur-xl"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
          <div>
            <p className="font-semibold text-rose-200">{title}</p>
            <p className="mt-0.5 text-rose-100/90">{message}</p>
            {details && details.length > 0 && (
              <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-rose-200/85">
                {details.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-rose-400/40 px-3 py-1 text-xs font-medium text-rose-100 hover:bg-rose-500/20"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        )}
      </div>
    </div>
  );
}

export function WarningBanner({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="rounded-2xl border border-amber-400/30 bg-amber-950/25 p-4 text-sm text-amber-100 backdrop-blur-xl">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300 mt-0.5" />
        <div className="min-w-0">
          <p className="font-medium text-amber-200">{title}</p>
          <ul className="mt-1 space-y-1 text-xs text-amber-100/90">
            {items.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="glass-panel flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.06] text-[#22D3EE]">
        <Inbox className="h-5 w-5" />
      </div>
      <h3 className="mt-4 text-base font-semibold text-white">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-slate-400">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "purple" | "ne" | "gd" | "success" | "warning" | "danger";
  children: ReactNode;
}) {
  const styles: Record<string, string> = {
    neutral: "border-white/15 bg-white/[0.06] text-slate-300",
    purple: "border-cyan-400/35 bg-cyan-400/12 text-cyan-200",
    ne: "border-[#22D3EE]/45 bg-[#22D3EE]/12 text-[#A5F3FC]",
    gd: "border-[#EC4899]/45 bg-[#EC4899]/12 text-[#FBCFE8]",
    success: "border-emerald-400/35 bg-emerald-400/12 text-emerald-200",
    warning: "border-amber-400/35 bg-amber-400/12 text-amber-200",
    danger: "border-rose-400/40 bg-rose-500/15 text-rose-200",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium backdrop-blur-md ${styles[tone]}`}
    >
      {children}
    </span>
  );
}

export function StatusPill({ status }: { status: "completed" | "stopped" | undefined | null }) {
  if (!status) return <Badge tone="neutral">Not run</Badge>;
  if (status === "completed") {
    return (
      <Badge tone="success">
        <CheckCircle2 className="h-3 w-3" />
        Completed
      </Badge>
    );
  }
  return (
    <Badge tone="danger">
      <AlertCircle className="h-3 w-3" />
      Stopped
    </Badge>
  );
}

export function InfoNote({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2.5 text-xs text-slate-300 backdrop-blur-md">
      <Info className="h-4 w-4 shrink-0 text-[#22D3EE] mt-0.5" />
      <div>{children}</div>
    </div>
  );
}
