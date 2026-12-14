import katex from "katex";
import { useMemo } from "react";

interface MathBlockProps {
  tex: string;
  display?: boolean;
  className?: string;
}

export function MathBlock({ tex, display = false, className = "" }: MathBlockProps) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, {
        displayMode: display,
        throwOnError: false,
        strict: "ignore",
      });
    } catch {
      return tex;
    }
  }, [tex, display]);

  if (display) {
    return (
      <div
        className={`my-2 overflow-x-auto rounded-xl border border-white/12 bg-black/45 px-4 py-2 text-[#F8FAFC] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] ${className}`}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}
