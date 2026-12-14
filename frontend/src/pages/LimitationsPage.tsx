import { AlertTriangle, BookOpen, ExternalLink, Scale } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, InfoNote } from "../components/UiStates";

const LIMITATIONS = [
  {
    title: "Single Common Train/Test Split",
    body: "The main 68-run benchmark uses one 80/20 split (Python random.Random(42)). Results on small test sets—such as the 4 test rows in the 20×30 underdetermined case—cannot establish broad generalization.",
  },
  {
    title: "Fixed Learning Rate (α = 0.001)",
    body: "Batch Gradient Descent uses one fixed step size across datasets without adaptive scheduling or line search. Changing α alters both convergence speed and stability.",
  },
  {
    title: "Fixed 5,000-Update Main Budget",
    body: "Reaching 5,000 updates does not prove convergence. Supplementary 50,000-update checks showed Wine and Large Offset converged with more steps, while extreme dependence stayed near 100%.",
  },
  {
    title: "Duplicate Files Are Not Independent Evidence",
    body: "Archived Wine views (such as 10_real_wine and real_high_correlation) remain separately named to match the archive, but must not be counted as independent replications.",
  },
  {
    title: "Three Timing Repeats",
    body: "Three single-threaded repeats with perf_counter_ns capture implementation timing on the benchmark host, not all system or hardware variability across machines.",
  },
  {
    title: "Traced Allocation ≠ Total RAM",
    body: "Python tracemalloc measures additional Python-traced peak allocation after input buffers are allocated; native C/BLAS workspaces may not be included.",
  },
  {
    title: "Small-Pivot Warning ≠ Accuracy Certificate",
    body: "The V3 pivot threshold |pivot| ≤ ε·n·max|XᵀX| is a heuristic warning of uncertainty—neither a complete rank test nor a proof of coefficient accuracy.",
  },
  {
    title: "Nonunique & Severely Dependent Systems",
    body: "When columns are identical or training rows are fewer than coefficients, individual coefficients are not uniquely identifiable and cannot be scored against a unique truth.",
  },
];

const DECISION_MATRIX = [
  {
    situation: "Ordinary, full-rank data",
    conclusion:
      "Normal Equations delivered much more accurate coefficients and far shorter runtime. Held-out predictions were nearly identical.",
  },
  {
    situation: "Wine and large offset (standardized)",
    conclusion:
      "Normal Equations were more accurate at the 5,000-update budget. Additional Gradient Descent updates (50,000) closed the coefficient gap.",
  },
  {
    situation: "Extreme near-dependence",
    conclusion:
      "Neither implementation guaranteed reliable coefficient recovery at tested settings. Gradient Descent predicted well without reaching reference coefficients; standardization helped but did not cure dependence.",
  },
  {
    situation: "Exact dependence (duplicate features)",
    conclusion:
      "Individual coefficients are not uniquely identifiable. Gradient Descent produced predictions while the direct solver stopped on a zero pivot. No unique coefficient winner exists.",
  },
  {
    situation: "More features than training rows",
    conclusion:
      "Normal Equations correctly rejected a unique-solution request. Gradient Descent returned a fit, but held-out predictions were poor.",
  },
];

const REFERENCES = [
  {
    title: "Linear Regression: Two Routes, One Experiment — Complete Scientific Report",
    detail: "Authoritative course research report (11 December 2026) documenting the 17 numeric files, 68 benchmark runs, V1/V2/V3 kernels, and Appendix A tables.",
    href: null,
  },
  {
    title: "Wine Quality Dataset — P. Cortez et al. (UCI Machine Learning Repository)",
    detail: "Used for real-world standardized and raw comparisons (target: quality).",
    href: "https://doi.org/10.24432/C56S3T",
  },
  {
    title: "Parkinsons Telemonitoring Dataset (UCI Machine Learning Repository)",
    detail: "Referenced with explicit methodological caution: repeated subjects and interpolated clinical scores limit clinical interpretation of a row-level split.",
    href: "https://doi.org/10.24432/C5ZS3N",
  },
  {
    title: "NumPy Linear Algebra Documentation (numpy.linalg)",
    detail: "Direct least-squares reference diagnostic (lstsq) and floating-point conditioning routines.",
    href: "https://numpy.org/doc/stable/reference/routines.linalg.html",
  },
  {
    title: "Python time.perf_counter_ns & tracemalloc Documentation",
    detail: "Standard-library high-resolution timing and Python memory allocation tracing.",
    href: "https://docs.python.org/3/library/tracemalloc.html",
  },
];

export function LimitationsPage() {
  return (
    <div className="space-y-9">
      {/* Conclusion Banner */}
      <section className="lab-panel-accent p-6 sm:p-8 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="purple">Conclusion</Badge>
          <Badge tone="neutral">Evidence-Bounded Interpretation</Badge>
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#F5F3FF]">
          There Is No Universal Winner.
        </h1>
        <p className="max-w-3xl text-sm text-[#A5A6BE] leading-relaxed">
          Coefficient accuracy, test prediction quality, runtime, and solution status answer
          different scientific questions and cannot be collapsed into a single unqualified
          &ldquo;better&rdquo; label. The lasting lesson separates three questions:{" "}
          <span className="text-[#F5F3FF]">does a unique solution exist</span>,{" "}
          <span className="text-[#F5F3FF]">how accurately was the training problem solved</span>,
          and <span className="text-[#F5F3FF]">how well does the fitted vector predict</span>?
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 text-xs">
          <div className="rounded-lg border border-[#292642] bg-[#080A18]/85 p-3.5 text-[#D4D2E8]">
            Normal Equations excelled on tested small-to-moderate, full-rank, adequately conditioned
            problems.
          </div>
          <div className="rounded-lg border border-[#292642] bg-[#080A18]/85 p-3.5 text-[#D4D2E8]">
            Batch Gradient Descent is a practical alternative path, but its step size, scaling, and
            stopping budget must be justified.
          </div>
          <div className="rounded-lg border border-[#292642] bg-[#080A18]/85 p-3.5 text-[#D4D2E8]">
            Under severe ill-conditioning, reliable coefficient recovery cannot be assumed from
            either solver.
          </div>
          <div className="rounded-lg border border-[#292642] bg-[#080A18]/85 p-3.5 text-[#D4D2E8]">
            Similar held-out prediction RMSE never proves that two coefficient vectors are
            numerically equivalent.
          </div>
        </div>
      </section>

      {/* Conditional Recommendation Matrix */}
      <section className="lab-panel overflow-x-auto">
        <div className="px-5 py-4 border-b border-[#292642] flex items-center gap-2">
          <Scale className="h-4 w-4 text-[#A78BFA]" />
          <h2 className="text-base font-semibold text-[#F5F3FF]">
            Situation-Specific Evidence Summary
          </h2>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-[#0B0E20] border-b border-[#292642] text-[#A5A6BE]">
            <tr>
              <th className="py-2.5 px-5 w-64">Situation</th>
              <th className="py-2.5 px-5">Evidence-Supported Conclusion</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#292642]/60">
            {DECISION_MATRIX.map((row) => (
              <tr key={row.situation}>
                <td className="py-3 px-5 font-medium text-[#F5F3FF] align-top">{row.situation}</td>
                <td className="py-3 px-5 text-[#A5A6BE] leading-relaxed">{row.conclusion}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Documented Limitations */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-300" />
          <h2 className="text-lg font-semibold text-[#F5F3FF]">
            Methodological Boundaries &amp; Limitations
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {LIMITATIONS.map((lim) => (
            <div key={lim.title} className="lab-panel p-4 space-y-1.5">
              <h3 className="text-sm font-semibold text-[#F5F3FF]">{lim.title}</h3>
              <p className="text-xs text-[#A5A6BE] leading-relaxed">{lim.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Sources & References */}
      <section className="lab-panel p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[#A78BFA]" />
          <h2 className="text-base font-semibold text-[#F5F3FF]">
            Sources, Citations &amp; Extensions
          </h2>
        </div>
        <div className="divide-y divide-[#292642]/60">
          {REFERENCES.map((ref) => (
            <div key={ref.title} className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-[#F5F3FF]">{ref.title}</h3>
                <p className="mt-0.5 text-xs text-[#A5A6BE]">{ref.detail}</p>
              </div>
              {ref.href && (
                <a
                  href={ref.href}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-mono text-[#A78BFA] hover:underline"
                >
                  Open source <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          ))}
        </div>
        <InfoNote>
          QR factorization, SVD-based solvers as alternative primary methods, preconditioning, and
          randomized solvers remain documented future extensions. Ready to verify these behaviors on
          your own data?{" "}
          <Link to="/experiment" className="text-[#A78BFA] underline">
            Launch Experiment Lab
          </Link>
          .
        </InfoNote>
      </section>
    </div>
  );
}
