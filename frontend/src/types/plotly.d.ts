declare module "plotly.js-dist-min" {
  export interface PlotlyTrace {
    type?: string;
    mode?: string;
    name?: string;
    x?: Array<number | string | null>;
    y?: Array<number | string | null>;
    z?: Array<number | number[]>;
    text?: string[];
    customdata?: Array<number | string | number[]>;
    hovertemplate?: string;
    showlegend?: boolean;
    opacity?: number;
    marker?: {
      color?: string | string[] | number[];
      size?: number;
      symbol?: string;
      opacity?: number;
      line?: { color?: string; width?: number };
    };
    line?: {
      color?: string;
      width?: number;
      dash?: "solid" | "dot" | "dash" | "longdash" | "dashdot";
    };
    nbinsx?: number;
    colorscale?: Array<[number, string]>;
    showscale?: boolean;
    contours?: Record<string, unknown>;
  }

  export interface PlotlyAxis {
    title?: { text: string; font?: { size?: number; color?: string } };
    type?: "linear" | "log" | "category";
    gridcolor?: string;
    zerolinecolor?: string;
    linecolor?: string;
    tickfont?: { size?: number; color?: string; family?: string };
    tickangle?: number;
    range?: [number, number];
  }

  export interface PlotlyLayout {
    title?: { text: string; font?: { size?: number; color?: string }; x?: number };
    paper_bgcolor?: string;
    plot_bgcolor?: string;
    font?: { family?: string; color?: string; size?: number };
    margin?: { l?: number; r?: number; t?: number; b?: number };
    xaxis?: PlotlyAxis;
    yaxis?: PlotlyAxis;
    scene?: {
      bgcolor?: string;
      xaxis?: PlotlyAxis;
      yaxis?: PlotlyAxis;
      zaxis?: PlotlyAxis;
    };
    legend?: {
      orientation?: "h" | "v";
      x?: number;
      y?: number;
      xanchor?: string;
      yanchor?: string;
      bgcolor?: string;
      bordercolor?: string;
      borderwidth?: number;
      font?: { size?: number; color?: string };
    };
    barmode?: "group" | "stack" | "overlay";
    bargap?: number;
    hovermode?: "closest" | "x unified" | false;
    hoverlabel?: {
      bgcolor?: string;
      bordercolor?: string;
      font?: { family?: string; size?: number; color?: string };
    };
    autosize?: boolean;
    height?: number;
    shapes?: Array<Record<string, unknown>>;
    annotations?: Array<Record<string, unknown>>;
  }

  export interface PlotlyConfig {
    responsive?: boolean;
    displayModeBar?: boolean | "hover";
    displaylogo?: boolean;
    modeBarButtonsToRemove?: string[];
  }

  export function react(
    root: HTMLElement,
    data: PlotlyTrace[],
    layout?: PlotlyLayout,
    config?: PlotlyConfig
  ): Promise<HTMLElement>;

  export function purge(root: HTMLElement): void;

  export const Plots: {
    resize(root: HTMLElement): void;
  };
}
