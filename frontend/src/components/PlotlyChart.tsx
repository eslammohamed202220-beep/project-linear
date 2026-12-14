import { useEffect, useRef } from "react";
import Plotly from "plotly.js-dist-min";
import type { PlotlyConfig, PlotlyLayout, PlotlyTrace } from "plotly.js-dist-min";

export const NE_COLOR = "#7775FF";
export const GD_COLOR = "#B18BFF";
export const REF_COLOR = "#E2E0FF";
export const DATA_TRAIN_COLOR = "rgba(167, 139, 250, 0.55)";
export const DATA_TEST_COLOR = "#F5F3FF";

const BASE_LAYOUT: PlotlyLayout = {
  paper_bgcolor: "rgba(0,0,0,0)",
  plot_bgcolor: "rgba(8, 10, 24, 0.55)",
  font: {
    family: "Inter, system-ui, sans-serif",
    color: "#A5A6BE",
    size: 12,
  },
  margin: { l: 58, r: 22, t: 36, b: 48 },
  hovermode: "closest",
  hoverlabel: {
    bgcolor: "#141833",
    bordercolor: "#8055F6",
    font: { family: "JetBrains Mono, monospace", size: 11, color: "#F5F3FF" },
  },
  legend: {
    orientation: "h",
    x: 0,
    y: 1.12,
    bgcolor: "rgba(0,0,0,0)",
    font: { size: 12, color: "#F5F3FF" },
  },
  xaxis: {
    gridcolor: "rgba(41, 38, 66, 0.75)",
    zerolinecolor: "rgba(165, 166, 190, 0.22)",
    linecolor: "#292642",
    tickfont: { family: "JetBrains Mono, monospace", size: 11, color: "#A5A6BE" },
  },
  yaxis: {
    gridcolor: "rgba(41, 38, 66, 0.75)",
    zerolinecolor: "rgba(165, 166, 190, 0.22)",
    linecolor: "#292642",
    tickfont: { family: "JetBrains Mono, monospace", size: 11, color: "#A5A6BE" },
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
