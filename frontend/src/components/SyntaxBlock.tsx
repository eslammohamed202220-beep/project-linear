import { Check, Copy } from "lucide-react";
import { useMemo, useState } from "react";

interface SyntaxBlockProps {
  title: string;
  language?: string;
  code: string;
}

const PY_KEYWORDS = new Set([
  "def",
  "for",
  "in",
  "if",
  "else",
  "elif",
  "return",
  "raise",
  "range",
  "with",
  "as",
  "not",
  "and",
  "or",
  "True",
  "False",
  "None",
  "import",
  "from",
]);

function highlightPythonLine(line: string) {
  const commentIdx = line.indexOf("#");
  const codePart = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
  const commentPart = commentIdx >= 0 ? line.slice(commentIdx) : "";

  const tokens: Array<{ text: string; cls?: string }> = [];
  const regex = /("[^"]*"|'[^']*'|\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b|@|<=|>=|==|!=|[+\-*/=:])/g;
  let last = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(codePart)) !== null) {
    if (match.index > last) {
      tokens.push({ text: codePart.slice(last, match.index) });
    }
    const val = match[0];
    const nextChar = codePart[regex.lastIndex] ?? "";
    if (val.startsWith('"') || val.startsWith("'")) {
      tokens.push({ text: val, cls: "tok-str" });
    } else if (/^\d/.test(val)) {
      tokens.push({ text: val, cls: "tok-num" });
    } else if (PY_KEYWORDS.has(val)) {
      tokens.push({ text: val, cls: "tok-kw" });
    } else if (/^[A-Za-z_]/.test(val) && nextChar === "(") {
      tokens.push({ text: val, cls: "tok-fn" });
    } else if (/^[@<=!>+\-*/=:]+$/.test(val)) {
      tokens.push({ text: val, cls: "tok-op" });
    } else {
      tokens.push({ text: val });
    }
    last = regex.lastIndex;
  }
  if (last < codePart.length) {
    tokens.push({ text: codePart.slice(last) });
  }
  if (commentPart) {
    tokens.push({ text: commentPart, cls: "tok-cm" });
  }
  return tokens;
}

export function SyntaxBlock({ title, language = "python", code }: SyntaxBlockProps) {
  const [copied, setCopied] = useState(false);
  const lines = useMemo(() => code.trimEnd().split("\n"), [code]);

  const copy = () => {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-white/15 bg-[#060811]/85 shadow-[0_18px_40px_-20px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-xl">
      <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.03] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-[#22D3EE]/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#3B82F6]/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#EC4899]/80" />
          <span className="ml-2 font-mono text-[11px] text-slate-300">{title}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] uppercase text-slate-400">
            {language}
          </span>
          <button
            type="button"
            onClick={copy}
            className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-slate-300 hover:border-cyan-400/50 hover:text-white transition-colors"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto p-4 font-mono text-[12px] leading-relaxed">
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, i) => (
              <tr key={i} className="hover:bg-white/[0.025]">
                <td className="w-8 select-none pr-4 text-right text-[11px] text-slate-600 tabular-nums align-top">
                  {i + 1}
                </td>
                <td className="whitespace-pre text-slate-200">
                  {highlightPythonLine(line).map((tok, j) =>
                    tok.cls ? (
                      <span key={j} className={tok.cls}>
                        {tok.text}
                      </span>
                    ) : (
                      <span key={j}>{tok.text}</span>
                    )
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
