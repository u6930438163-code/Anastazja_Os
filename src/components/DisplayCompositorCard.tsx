import React, { useEffect, useRef, useState } from 'react';
import { Monitor } from 'lucide-react';
import type { ShadowVmDisplayConfig, ShadowVmVsyncMode } from '../types/mitekBridge';

interface DisplayCompositorCardProps {
  display: ShadowVmDisplayConfig;
  gpuAssigned: boolean;
  gpuCount: number;
  busyAction: string | null;
  onConfigureDisplay: (patch: {
    width?: number;
    height?: number;
    refreshRateHz?: number;
    targetFps?: number;
    vsync?: ShadowVmVsyncMode;
    gpuAccelerated?: boolean;
    scalePct?: number;
  }) => Promise<boolean>;
}

const RESOLUTION_PRESETS: {
  label: string;
  width: number;
  height: number;
  hz: number;
  fps: number;
}[] = [
  { label: '1920×1080 Full HD · 120Hz', width: 1920, height: 1080, hz: 120, fps: 120 },
  { label: '1920×1080 · 60Hz', width: 1920, height: 1080, hz: 60, fps: 60 },
  { label: '2560×1440 QHD · 120Hz', width: 2560, height: 1440, hz: 120, fps: 120 },
  { label: '1280×720 HD · 144Hz', width: 1280, height: 720, hz: 144, fps: 144 },
];

const VSYNC_LABELS: Record<ShadowVmVsyncMode, string> = {
  adaptive_120hz: 'Adaptive Sync 120Hz (VRR · niskie opóźnienie)',
  on: 'V-Sync ON (blokada synchronizacji pionowej)',
  off: 'V-Sync OFF (odblokowany FPS · min. latencja)',
};

export const DisplayCompositorCard: React.FC<DisplayCompositorCardProps> = ({
  display,
  gpuAssigned,
  gpuCount,
  busyAction,
  onConfigureDisplay,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [liveMetrics, setLiveMetrics] = useState<{
    measuredFps: number;
    avgFrameMs: number;
    viewportW: number;
    viewportH: number;
  }>(() => ({
    measuredFps: 0,
    avgFrameMs: 0,
    viewportW: typeof window !== 'undefined' ? window.innerWidth : display.width,
    viewportH: typeof window !== 'undefined' ? window.innerHeight : display.height,
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') return;
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let lastTs = performance.now();
    let lastHudUpdate = lastTs;
    let sweepPhase = 0;
    const deltas: number[] = [];
    const maxSamples = 96;
    const targetBudgetMs = 1000 / Math.max(1, display.targetFps);

    const syncCanvasSize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(240, Math.round(rect.width));
      const h = Math.max(68, Math.round(rect.height));
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w, h };
    };

    const drawFrame = (now: number) => {
      const dt = Math.max(1, Math.min(60, now - lastTs));
      lastTs = now;
      deltas.push(dt);
      if (deltas.length > maxSamples) deltas.shift();
      sweepPhase = (sweepPhase + (dt / 1000) * 1.4) % 1;

      const { w, h } = syncCanvasSize();

      // Background
      ctx.fillStyle = '#07050f';
      ctx.fillRect(0, 0, w, h);

      // Subtle grid lines (8.33 ms / 16.67 ms reference)
      const maxScaleMs = 25;
      const toY = (ms: number) => h - 10 - (Math.min(maxScaleMs, ms) / maxScaleMs) * (h - 20);
      const targetY = toY(targetBudgetMs);
      const sixtyY = toY(16.67);

      ctx.strokeStyle = 'rgba(168, 85, 247, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, sixtyY);
      ctx.lineTo(w, sixtyY);
      ctx.stroke();

      // Target 120Hz / targetFps line
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.55)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, targetY);
      ctx.lineTo(w, targetY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Frametime polyline
      if (deltas.length > 1) {
        const stepX = w / (maxSamples - 1);
        ctx.strokeStyle = display.gpuAccelerated ? '#a855f7' : '#f59e0b';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let i = 0; i < deltas.length; i += 1) {
          const x = (maxSamples - deltas.length + i) * stepX;
          const y = toY(deltas[i]);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Smooth GPU-composited high-refresh motion indicator bar along bottom
      const barW = Math.max(28, w * 0.12);
      const barX = sweepPhase * (w - barW);
      ctx.fillStyle = '#c084fc';
      ctx.fillRect(barX, h - 4, barW, 3);

      // Labels directly on canvas (zero React re-renders)
      ctx.font = '10px JetBrains Mono, ui-monospace, monospace';
      ctx.fillStyle = 'rgba(216, 180, 254, 0.85)';
      ctx.fillText(`Cel: ${display.targetFps} FPS (${targetBudgetMs.toFixed(2)} ms)`, 8, 13);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.6)';
      ctx.fillText('60 FPS (16.7 ms)', w - 102, Math.max(24, sixtyY - 3));

      // Throttle React HUD state update to 2Hz (500ms)
      if (now - lastHudUpdate >= 500) {
        lastHudUpdate = now;
        const avgMs = deltas.reduce((s, v) => s + v, 0) / Math.max(1, deltas.length);
        const fps = Math.round(1000 / Math.max(1, avgMs));
        setLiveMetrics({
          measuredFps: fps,
          avgFrameMs: Number(avgMs.toFixed(1)),
          viewportW: window.innerWidth,
          viewportH: window.innerHeight,
        });
      }
    };

    const tick = (now: number) => {
      if (!document.hidden) {
        drawFrame(now);
      } else {
        lastTs = now;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    if (prefersReducedMotion) {
      drawFrame(performance.now());
      return undefined;
    }

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [display.targetFps, display.gpuAccelerated]);

  const frameBudgetMs = (1000 / Math.max(1, display.targetFps)).toFixed(2);
  const hostCappedBelowTarget =
    liveMetrics.measuredFps > 0 && liveMetrics.measuredFps + 8 < display.targetFps;

  return (
    <div className="m1-gpu-layer rounded-md border border-violet-900/45 bg-[#0a0715] p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <Monitor className="h-3.5 w-3.5 text-violet-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Grafika i ekran · {display.width}×{display.height} ({display.label})
            </h3>
          </div>
          <p className="mt-0.5 font-mono text-[11px] text-slate-400">
            {display.compositor} · {display.colorDepthBits}-bit · budżet {frameBudgetMs} ms/klatkę
          </p>
        </div>
        <button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={() => {
            void onConfigureDisplay({
              width: 1920,
              height: 1080,
              refreshRateHz: 120,
              targetFps: 120,
              vsync: 'adaptive_120hz',
              gpuAccelerated: true,
            });
          }}
          className="cursor-pointer rounded-md border border-violet-600/70 bg-violet-950/50 px-2.5 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-900/50 whitespace-nowrap disabled:opacity-50"
        >
          1920×1080 · 120Hz / 120FPS
        </button>
      </div>

      {/* Resolution & Refresh Presets */}
      <div className="flex flex-wrap items-center gap-1.5">
        {RESOLUTION_PRESETS.map((preset) => {
          const active =
            display.width === preset.width &&
            display.height === preset.height &&
            display.refreshRateHz === preset.hz;
          return (
            <button
              key={preset.label}
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => {
                void onConfigureDisplay({
                  width: preset.width,
                  height: preset.height,
                  refreshRateHz: preset.hz,
                  targetFps: preset.fps,
                  vsync: preset.hz >= 120 ? 'adaptive_120hz' : 'on',
                  gpuAccelerated: true,
                });
              }}
              className={`cursor-pointer rounded border px-2 py-1 font-mono text-[11px] tabular-nums disabled:opacity-50 ${
                active
                  ? 'border-violet-500 bg-violet-950/60 text-violet-200'
                  : 'border-violet-900/50 bg-[#07050f] text-slate-300 hover:border-violet-700'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Hz / FPS Quick Selector & V-Sync */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap">Hz / FPS:</span>
          {[60, 120, 144].map((rate) => {
            const active = display.refreshRateHz === rate && display.targetFps === rate;
            return (
              <button
                key={rate}
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => {
                  void onConfigureDisplay({
                    refreshRateHz: rate,
                    targetFps: rate,
                    vsync: rate >= 120 ? 'adaptive_120hz' : 'on',
                  });
                }}
                className={`cursor-pointer rounded border px-2 py-1 font-mono text-xs tabular-nums disabled:opacity-50 ${
                  active
                    ? 'border-emerald-500 bg-emerald-950/50 text-emerald-300'
                    : 'border-violet-900/50 bg-[#07050f] text-slate-300 hover:border-violet-700'
                }`}
              >
                {rate}Hz/{rate}fps
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="vm-display-vsync" className="font-mono text-[11px] text-slate-400 whitespace-nowrap">
            V-Sync:
          </label>
          <select
            id="vm-display-vsync"
            disabled={Boolean(busyAction)}
            value={display.vsync}
            onChange={(e) => {
              void onConfigureDisplay({
                vsync: e.target.value as ShadowVmVsyncMode,
              });
            }}
            className="min-w-0 flex-1 rounded border border-violet-900/60 bg-[#07050f] px-2 py-1 text-xs text-slate-100 disabled:opacity-50"
          >
            {(Object.keys(VSYNC_LABELS) as ShadowVmVsyncMode[]).map((mode) => (
              <option key={mode} value={mode}>
                {VSYNC_LABELS[mode]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Live 120Hz GPU-Composited Frame-Pacing Oscilloscope */}
      <div className="rounded border border-violet-900/45 bg-[#07050f] p-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
          <span className="text-slate-300">
            Potok Anastazja_Os:{' '}
            <strong className="text-violet-300">
              {display.width}×{display.height} @ {display.refreshRateHz} Hz · {display.targetFps} FPS
            </strong>
          </span>
          <span className="text-emerald-300 tabular-nums">
            Okno: {liveMetrics.viewportW}×{liveMetrics.viewportH} · Pomiar:{' '}
            {liveMetrics.measuredFps > 0
              ? `${liveMetrics.measuredFps} FPS (${liveMetrics.avgFrameMs} ms)`
              : 'kalibracja…'}
          </span>
        </div>

        <canvas
          ref={canvasRef}
          aria-label="Oscyloskop płynności klatek 120Hz/120FPS kompozytora Anastazja_Os"
          className="block h-[76px] w-full rounded border border-violet-900/40"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] text-slate-400">
          <span>
            Akceleracja:{' '}
            {display.gpuAccelerated && gpuAssigned
              ? `${gpuCount}× NVIDIA A100 NVENC/Vulkan · /etc/anastazja/display.conf`
              : 'Tryb programowy · /etc/anastazja/display.conf'}
          </span>
          {hostCappedBelowTarget && (
            <span className="text-amber-300">
              Ekran przeglądarki limituje rAF do ~{liveMetrics.measuredFps} Hz (OS: {display.targetFps} FPS)
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
