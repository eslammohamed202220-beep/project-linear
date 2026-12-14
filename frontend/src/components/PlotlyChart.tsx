import { useEffect, useRef } from "react";
import Plotly from "plotly.js-dist-min";
import type { PlotlyConfig, PlotlyLayout, PlotlyTrace } from "plotly.js-dist-min";

export const NE_COLOR = "#22D3EE";
export const GD_COLOR = "#EC4899";
export const REF_COLOR = "#F8FAFC";
export const DATA_TRAIN_COLOR = "rgba(148, 163, 184, 0.55)";
export const DATA_TEST_COLOR = "#FFFFFF";

const BASE_LAYOUT: PlotlyLayout = {
  paper_bgcolor: "rgba(0,0,0,0)",
  plot_bgcolor: "rgba(3, 5, 12, 0.48)",
  font: {
    family: "Plus Jakarta Sans, system-ui, sans-serif",
    color: "#94A3B8",
    size: 12,
  },
  margin: { l: 58, r: 22, t: 36, b: 48 },
  hovermode: "closest",
  hoverlabel: {
    bgcolor: "rgba(8, 11, 22, 0.94)",
    bordercolor: "#22D3EE",
    font: { family: "JetBrains Mono, monospace", size: 11, color: "#F8FAFC" },
  },
  legend: {
    orientation: "h",
    x: 0,
    y: 1.12,
    bgcolor: "rgba(0,0,0,0)",
    font: { size: 12, color: "#F8FAFC" },
  },
  xaxis: {
    gridcolor: "rgba(255, 255, 255, 0.08)",
    zerolinecolor: "rgba(255, 255, 255, 0.16)",
    linecolor: "rgba(255, 255, 255, 0.14)",
    tickfont: { family: "JetBrains Mono, monospace", size: 11, color: "#94A3B8" },
  },
  yaxis: {
    gridcolor: "rgba(255, 255, 255, 0.08)",
    zerolinecolor: "rgba(255, 255, 255, 0.16)",
    linecolor: "rgba(255, 255, 255, 0.14)",
    tickfont: { family: "JetBrains Mono, monospace", size: 11, color: "#94A3B8" },
  },
};

const DEFAULT_CONFIG: PlotlyConfig = {
  responsive: true,
  displaylogo: false,
  displayModeBar: "hover",
  modeBarButtonsToRemove: ["lasso2d", "select2d", "autoScale2d"],
};

interface PlotlyChartProps {
  data: PlotlyTrace[];
  layout?: PlotlyLayout;
  height?: number;
  className?: string;
  ariaLabel?: string;
}

export function PlotlyChart({
  data,
  layout,
  height = 360,
  className = "",
  ariaLabel,
}: PlotlyChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;

    const merged: PlotlyLayout = {
      ...BASE_LAYOUT,
      ...layout,
      height,
      margin: { ...BASE_LAYOUT.margin, ...layout?.margin },
      xaxis: { ...BASE_LAYOUT.xaxis, ...layout?.xaxis },
      yaxis: { ...BASE_LAYOUT.yaxis, ...layout?.yaxis },
      legend: { ...BASE_LAYOUT.legend, ...layout?.legend },
    };

    void Plotly.react(node, data, merged, DEFAULT_CONFIG);

    const observer = new ResizeObserver(() => {
      if (node.offsetWidth > 0) {
        Plotly.Plots.resize(node);
      }
    });
    observer.observe(node);

    return () => {
      observer.disconnect();
    };
  }, [data, layout, height]);

  useEffect(() => {
    const node = containerRef.current;
    return () => {
      if (node) Plotly.purge(node);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={ariaLabel ?? "Interactive scientific chart"}
      className={`w-full ${className}`}
      style={{ minHeight: `${height}px` }}
    />
  );
}
