import { useEffect, useRef } from "react";

/**
 * Smooth 60fps animated Liquid-Glass Prismatic Ribbon backdrop (Option 1).
 * Renders luminous translucent glass waves refracting Cyan (#22D3EE),
 * Cobalt (#3B82F6), Pearl White, and Rose-Magenta (#EC4899) with subtle
 * pointer parallax and zero external WebGL dependency errors.
 */
export function PrismaticCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rafId = 0;
    let width = 0;
    let height = 0;
    const pointer = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const onMove = (e: PointerEvent) => {
      pointer.tx = e.clientX / Math.max(window.innerWidth, 1);
      pointer.ty = e.clientY / Math.max(window.innerHeight, 1);
    };

    resize();
    window.addEventListener("resize", resize, { passive: true });
    window.addEventListener("pointermove", onMove, { passive: true });

    const ribbons = [
      { colorA: "rgba(34, 211, 238, 0.28)", colorB: "rgba(59, 130, 246, 0.22)", colorC: "rgba(236, 72, 153, 0.26)", amp: 82, freq: 0.0021, speed: 0.00055, yFrac: 0.44, thickness: 128, phase: 0.0 },
      { colorA: "rgba(236, 72, 153, 0.24)", colorB: "rgba(255, 255, 255, 0.16)", colorC: "rgba(34, 211, 238, 0.26)", amp: 64, freq: 0.0027, speed: -0.00042, yFrac: 0.52, thickness: 84, phase: 1.7 },
      { colorA: "rgba(255, 255, 255, 0.20)", colorB: "rgba(34, 211, 238, 0.18)", colorC: "rgba(192, 132, 252, 0.22)", amp: 48, freq: 0.0032, speed: 0.00068, yFrac: 0.47, thickness: 36, phase: 3.1 },
    ];

    const draw = (time: number) => {
      pointer.x += (pointer.tx - pointer.x) * 0.04;
      pointer.y += (pointer.ty - pointer.y) * 0.04;
      const t = reducedMotion ? 1200 : time;

      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "screen";

      const pxOffset = (pointer.x - 0.5) * 48;
      const pyOffset = (pointer.y - 0.5) * 32;

      for (const r of ribbons) {
        const grad = ctx.createLinearGradient(0, 0, width, height * 0.85);
        grad.addColorStop(0.05, r.colorA);
        grad.addColorStop(0.5, r.colorB);
        grad.addColorStop(0.95, r.colorC);

        ctx.beginPath();
        const steps = 42;
        const baseY = height * r.yFrac + pyOffset * 0.5;

        // Top curve of liquid ribbon
        for (let i = 0; i <= steps; i++) {
          const x = (width / steps) * i;
          const slope = -0.18 * (x - width * 0.5);
          const wave =
            Math.sin(x * r.freq + t * r.speed + r.phase + pxOffset * 0.008) * r.amp +
            Math.cos(x * r.freq * 1.65 - t * r.speed * 0.8 + r.phase) * (r.amp * 0.42);
          const y = baseY + slope + wave;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        // Bottom return curve of liquid ribbon
        for (let i = steps; i >= 0; i--) {
          const x = (width / steps) * i;
          const slope = -0.18 * (x - width * 0.5);
          const wave =
            Math.sin(x * r.freq + t * r.speed + r.phase + 0.55 + pxOffset * 0.008) * (r.amp * 0.82) +
            Math.cos(x * r.freq * 1.4 - t * r.speed * 0.65 + r.phase) * (r.amp * 0.34);
          const pinch = 0.55 + 0.45 * Math.sin((i / steps) * Math.PI);
          const y = baseY + slope + wave + r.thickness * pinch;
          ctx.lineTo(x, y);
        }

        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();

        // Crisp specular glass rim highlight along top edge
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const x = (width / steps) * i;
          const slope = -0.18 * (x - width * 0.5);
          const wave =
            Math.sin(x * r.freq + t * r.speed + r.phase + pxOffset * 0.008) * r.amp +
            Math.cos(x * r.freq * 1.65 - t * r.speed * 0.8 + r.phase) * (r.amp * 0.42);
          const y = baseY + slope + wave;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
        ctx.lineWidth = 1.15;
        ctx.stroke();
      }

      ctx.globalCompositeOperation = "source-over";
      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 opacity-85"
    />
  );
}
