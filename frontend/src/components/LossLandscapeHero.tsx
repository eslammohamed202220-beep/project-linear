import { motion } from "framer-motion";
import { Maximize2 } from "lucide-react";
import { useMemo } from "react";
import type { OverviewDemoResponse } from "../types/api";

interface LossLandscapeHeroProps {
  demo: OverviewDemoResponse | null;
  onExpandChart: () => void;
}

/**
 * Studio-grade 3D wireframe quadratic loss-surface valley with glowing
 * Gradient Descent optimization trajectory descending to the minimum star,
 * paired with a floating frosted-glass live regression preview window
 * (Concept 01).
 */
export function LossLandscapeHero({ demo, onExpandChart }: LossLandscapeHeroProps) {
  // Generate 3D projected quadratic bowl wireframe z = (x^2 + 1.35 * y^2)
  const { uLines, vLines, descentPath, minPoint } = useMemo(() => {
    const project = (x: number, y: number, z: number): [number, number] => {
      // Subtle isometric rotation
      const sx = 305 + (x - y) * 92;
      const sy = 258 + (x + y) * 34 - z * 78;
      return [sx, sy];
    };

    const gridSteps = 10;
    const samples = 24;
    const buildCurve = (pts: Array<[number, number]>) =>
      pts.map(([px, py], i) => `${i === 0 ? "M" : "L"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");

    const uPaths: string[] = [];
    const vPaths: string[] = [];

    for (let i = 0; i <= gridSteps; i++) {
      const u = -1.25 + (2.5 * i) / gridSteps;
      const rowPts: Array<[number, number]> = [];
      const colPts: Array<[number, number]> = [];
      for (let j = 0; j <= samples; j++) {
        const v = -1.25 + (2.5 * j) / samples;
        rowPts.push(project(u, v, 0.55 * (u * u + 1.15 * v * v)));
        colPts.push(project(v, u, 0.55 * (v * v + 1.15 * u * u)));
      }
      uPaths.push(buildCurve(rowPts));
      vPaths.push(buildCurve(colPts));
    }

    // Smooth curved descent trajectory down the bowl into the global minimum (0, 0, 0)
    const trajPts: Array<[number, number]> = [];
    for (let k = 0; k <= 36; k++) {
      const t = k / 36;
      const r = (1 - t) * 1.18;
      const angle = 0.65 + t * 2.25;
      const x = r * Math.cos(angle);
      const y = r * Math.sin(angle) * 0.82;
      const z = 0.55 * (x * x + 1.15 * y * y);
      trajPts.push(project(x, y, z));
    }

    return {
      uLines: uPaths,
      vLines: vPaths,
      descentPath: buildCurve(trajPts),
      minPoint: project(0, 0, 0),
    };
  }, []);

  // Mini regression card SVG coordinates from REAL backend demo data
  const miniPlot = useMemo(() => {
    if (!demo || demo.x.length === 0) return null;
    const minX = Math.min(...demo.x);
    const maxX = Math.max(...demo.x);
    const minY = Math.min(...demo.y);
    const maxY = Math.max(...demo.y);
    const mapX = (v: number) => 16 + ((v - minX) / Math.max(maxX - minX, 1e-6)) * 168;
    const mapY = (v: number) => 94 - ((v - minY) / Math.max(maxY - minY, 1e-6)) * 78;

    const pts = demo.x.slice(0, 48).map((xi, idx) => ({
      cx: mapX(xi),
      cy: mapY(demo.y[idx]),
      isTest: idx % 5 === 0,
    }));

    const [bNe, wNe] = demo.normal_equations_raw_units;
    const [bGd, wGd] = demo.gradient_descent_raw_units;

    return {
      pts,
      neLine: {
        x1: mapX(minX),
        y1: mapY(bNe + wNe * minX),
        x2: mapX(maxX),
        y2: mapY(bNe + wNe * maxX),
      },
      gdLine: {
        x1: mapX(minX),
        y1: mapY(bGd + wGd * minX),
        x2: mapX(maxX),
        y2: mapY(bGd + wGd * maxX),
      },
    };
  }, [demo]);

  return (
    <div className="relative w-full min-h-[370px] sm:min-h-[410px] flex items-center justify-center select-none overflow-hidden rounded-2xl border border-[#292642]/70 bg-[#070918]/70">
      {/* Ambient radial ultraviolet glow behind the minimum */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 60% 62%, rgba(128,85,246,0.28) 0%, rgba(119,117,255,0.08) 38%, transparent 70%)",
        }}
      />

      {/* 3D Wireframe Quadratic Loss Surface */}
      <svg
        viewBox="0 0 560 360"
        className="w-full h-full max-w-[580px] relative z-10"
        role="img"
        aria-label="3D quadratic loss surface with glowing optimization trajectory to global minimum"
      >
        <defs>
          <linearGradient id="bowlStroke" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#7775FF" stopOpacity="0.65" />
            <stop offset="50%" stopColor="#A78BFA" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#8055F6" stopOpacity="0.22" />
          </linearGradient>
          <linearGradient id="trajGlow" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#B18BFF" stopOpacity="0.35" />
            <stop offset="60%" stopColor="#D6C7FF" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="1" />
          </linearGradient>
          <filter id="softGlow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <radialGradient id="starBurst" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
            <stop offset="35%" stopColor="#C4B5FD" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#8055F6" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Ground projection diamond */}
        <polygon
          points="305,332 475,274 305,216 135,274"
          fill="rgba(128,85,246,0.035)"
          stroke="rgba(167,139,250,0.16)"
          strokeWidth="1"
        />

        {/* Wireframe bowl grid */}
        <g fill="none" stroke="url(#bowlStroke)" strokeWidth="0.95">
          {uLines.map((d, i) => (
            <path key={`u-${i}`} d={d} />
          ))}
          {vLines.map((d, i) => (
            <path key={`v-${i}`} d={d} opacity="0.72" />
          ))}
        </g>

        {/* Glowing optimization trajectory */}
        <motion.path
          d={descentPath}
          fill="none"
          stroke="url(#trajGlow)"
          strokeWidth="2.8"
          strokeLinecap="round"
          filter="url(#softGlow)"
          initial={{ pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 1.5, ease: "easeInOut" }}
        />

        {/* Minimum star glow */}
        <circle cx={minPoint[0]} cy={minPoint[1]} r="24" fill="url(#starBurst)" />
        <g transform={`translate(${minPoint[0]}, ${minPoint[1]})`} filter="url(#softGlow)">
          <path
            d="M0,-9 L2.2,-2.2 L9,0 L2.2,2.2 L0,9 L-2.2,2.2 L-9,0 L-2.2,-2.2 Z"
            fill="#FFFFFF"
          />
        </g>

        {/* Subtle label */}
        <text
          x={minPoint[0] + 14}
          y={minPoint[1] + 22}
          fill="#C6C5FF"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
          opacity="0.85"
        >
          θ* minimum
        </text>
      </svg>

      {/* Floating Frosted-Glass Live Regression Preview Card (bottom-left) */}
      <button
        type="button"
        onClick={onExpandChart}
        title="Click to inspect full interactive Plotly regression chart"
        className="group absolute bottom-4 left-4 z-20 w-[212px] rounded-xl border border-[#8055F6]/40 bg-[#0B0E22]/85 p-2.5 text-left backdrop-blur-md shadow-[0_14px_34px_-12px_rgba(0,0,0,0.85)] hover:border-[#A78BFA]/80 transition-all"
      >
        <div className="flex items-center justify-between pb-1.5 mb-1 border-b border-[#292642]/80">
          <div className="flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-[#7775FF]/70" />
            <span className="h-1.5 w-1.5 rounded-full bg-[#A78BFA]/70" />
            <span className="h-1.5 w-1.5 rounded-full bg-[#B18BFF]/70" />
            <span className="ml-1.5 text-[9px] font-mono text-[#A5A6BE]">Live Backend Fit</span>
          </div>
          <Maximize2 className="h-3 w-3 text-[#A5A6BE] group-hover:text-[#F5F3FF] transition-colors" />
        </div>

        <svg viewBox="0 0 200 108" className="w-full h-[96px]">
          <line x1="12" y1="98" x2="190" y2="98" stroke="#292642" strokeWidth="1" />
          <line x1="12" y1="10" x2="12" y2="98" stroke="#292642" strokeWidth="1" />
          {miniPlot && (
            <>
              <line
                x1={miniPlot.neLine.x1}
                y1={miniPlot.neLine.y1}
                x2={miniPlot.neLine.x2}
                y2={miniPlot.neLine.y2}
                stroke="#7775FF"
                strokeWidth="2.2"
              />
              <line
                x1={miniPlot.gdLine.x1}
                y1={miniPlot.gdLine.y1}
                x2={miniPlot.gdLine.x2}
                y2={miniPlot.gdLine.y2}
                stroke="#B18BFF"
                strokeWidth="1.8"
                strokeDasharray="4 3"
              />
              {miniPlot.pts.map((pt, i) => (
                <circle
                  key={i}
                  cx={pt.cx}
                  cy={pt.cy}
                  r={pt.isTest ? 2.4 : 1.7}
                  fill={pt.isTest ? "#F5F3FF" : "#A78BFA"}
                  opacity={pt.isTest ? 0.95 : 0.65}
                />
              ))}
            </>
          )}
        </svg>
        <div className="flex items-center justify-between text-[9px] font-mono text-[#A5A6BE] pt-0.5">
          <span className="text-[#C6C5FF]">— NE</span>
          <span className="text-[#E5D6FF]">-- GD (1k)</span>
          <span className="text-[#A78BFA] group-hover:underline">Inspect →</span>
        </div>
      </button>
    </div>
  );
}
