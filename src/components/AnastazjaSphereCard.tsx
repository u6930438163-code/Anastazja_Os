import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Orbit, Send, Sparkles } from 'lucide-react';
import type { AnastazjaSphericalAiState, SphericalNodeState } from '../types/mitekBridge';
import { createInitialSphericalAiState } from '../core/anastazjaSphericalEngine';

interface AnastazjaSphereCardProps {
  sphericalAi?: AnastazjaSphericalAiState;
  busyAction: string | null;
  onProjectInSphere: (input: string) => Promise<boolean>;
}

interface ProjectedNode {
  node: SphericalNodeState;
  sx: number;
  sy: number;
  depth: number;
  radiusPx: number;
}

const QUICK_IMPULSES = [
  'Synchronizuj wszystkie węzły sfery S² z punktem 0D',
  'Zbadaj rezonans punktu poza czasem (Δt = 0)',
  'Rozprowadź polecenie AI Studio w całej sferze',
];

export const AnastazjaSphereCard: React.FC<AnastazjaSphereCardProps> = ({
  sphericalAi,
  busyAction,
  onProjectInSphere,
}) => {
  const ai = useMemo(() => sphericalAi ?? createInitialSphericalAiState(), [sphericalAi]);
  const [selectedNodeId, setSelectedNodeId] = useState<string>(ai.nodes[0]?.id ?? 'sphere-core-ai');
  const [impulseText, setImpulseText] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const projectedRef = useRef<ProjectedNode[]>([]);

  const selectedNode = useMemo(
    () => ai.nodes.find((n) => n.id === selectedNodeId) ?? ai.nodes[0],
    [ai.nodes, selectedNodeId],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let rotY = 0.45;
    let rotX = 0.28;
    let lastTs = performance.now();

    const syncSize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(280, Math.round(rect.width));
      const h = Math.max(240, Math.round(rect.height));
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w, h };
    };

    const project3D = (
      x: number,
      y: number,
      z: number,
      cx: number,
      cy: number,
      scale: number,
    ) => {
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const x1 = x * cosY - z * sinY;
      const z1 = x * sinY + z * cosY;

      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);
      const y2 = y * cosX - z1 * sinX;
      const z2 = y * sinX + z1 * cosX;

      const perspective = 2.8 / (2.8 - z2 * 0.65);
      return {
        sx: cx + x1 * scale * perspective,
        sy: cy + y2 * scale * perspective,
        depth: z2,
      };
    };

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      if (!prefersReducedMotion) {
        rotY += dt * 0.28;
      }

      const { w, h } = syncSize();
      const cx = w * 0.5;
      const cy = h * 0.5;
      const sphereR = Math.min(w, h) * 0.37;

      // Obsidian-violet space background
      ctx.fillStyle = '#07050f';
      ctx.fillRect(0, 0, w, h);

      // Subtle violet radial field around the sphere
      const bgGrad = ctx.createRadialGradient(cx, cy, sphereR * 0.05, cx, cy, sphereR * 1.45);
      bgGrad.addColorStop(0, 'rgba(168, 85, 247, 0.22)');
      bgGrad.addColorStop(0.55, 'rgba(109, 40, 217, 0.08)');
      bgGrad.addColorStop(1, 'rgba(7, 5, 15, 0)');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Outer unit sphere boundary S²
      ctx.beginPath();
      ctx.arc(cx, cy, sphereR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.36)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Latitude rings (geodesic parallels)
      for (const latDeg of [-48, -22, 0, 22, 48]) {
        const lat = (latDeg * Math.PI) / 180;
        const ringR = Math.cos(lat);
        const ringY = Math.sin(lat);
        ctx.beginPath();
        for (let step = 0; step <= 48; step += 1) {
          const lon = (step / 48) * Math.PI * 2;
          const p = project3D(Math.cos(lon) * ringR, ringY, Math.sin(lon) * ringR, cx, cy, sphereR);
          if (step === 0) ctx.moveTo(p.sx, p.sy);
          else ctx.lineTo(p.sx, p.sy);
        }
        ctx.strokeStyle = latDeg === 0 ? 'rgba(192, 132, 252, 0.28)' : 'rgba(139, 92, 246, 0.14)';
        ctx.lineWidth = latDeg === 0 ? 1 : 0.8;
        ctx.stroke();
      }

      // Longitude meridians
      for (let m = 0; m < 6; m += 1) {
        const lon = (m / 6) * Math.PI;
        ctx.beginPath();
        for (let step = 0; step <= 48; step += 1) {
          const lat = (step / 48) * Math.PI * 2;
          const p = project3D(
            Math.cos(lat) * Math.cos(lon),
            Math.sin(lat),
            Math.cos(lat) * Math.sin(lon),
            cx,
            cy,
            sphereR,
          );
          if (step === 0) ctx.moveTo(p.sx, p.sy);
          else ctx.lineTo(p.sx, p.sy);
        }
        ctx.strokeStyle = 'rgba(139, 92, 246, 0.13)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }

      // Project all Fibonacci nodes on the sphere
      const projected: ProjectedNode[] = ai.nodes.map((node) => {
        const p = project3D(node.x, node.y, node.z, cx, cy, sphereR);
        const radiusPx = 4.2 + (node.resonancePct / 100) * 3.8 + (p.depth + 1) * 1.1;
        return {
          node,
          sx: p.sx,
          sy: p.sy,
          depth: p.depth,
          radiusPx,
        };
      });
      projected.sort((a, b) => a.depth - b.depth);
      projectedRef.current = projected;

      // Omnipresent 0D Point zero-segment couplings (P0 is simultaneously everywhere in S²)
      for (const item of projected) {
        const isSel = item.node.id === selectedNodeId;
        const isDominant = ai.lastProjection?.dominantNodeId === item.node.id;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(item.sx, item.sy);
        ctx.strokeStyle = isSel
          ? 'rgba(233, 213, 255, 0.72)'
          : isDominant
            ? 'rgba(192, 132, 252, 0.55)'
            : 'rgba(168, 85, 247, 0.22)';
        ctx.lineWidth = isSel || isDominant ? 1.4 : 0.9;
        ctx.stroke();
      }

      // Draw central 0D Point (not a segment, dimension = 0, Δt = 0)
      const p0Halo = ctx.createRadialGradient(cx, cy, 1, cx, cy, 24);
      p0Halo.addColorStop(0, 'rgba(245, 208, 254, 0.95)');
      p0Halo.addColorStop(0.35, 'rgba(168, 85, 247, 0.55)');
      p0Halo.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = p0Halo;
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, 3.8, 0, Math.PI * 2);
      ctx.fillStyle = '#faf5ff';
      ctx.fill();

      // Draw sphere nodes
      const labelItems: {
        item: ProjectedNode;
        x: number;
        y: number;
        w: number;
        h: number;
        alignRight: boolean;
        isSel: boolean;
        isDominant: boolean;
      }[] = [];

      for (const item of projected) {
        const isSel = item.node.id === selectedNodeId;
        const isDominant = ai.lastProjection?.dominantNodeId === item.node.id;
        const alpha = 0.45 + ((item.depth + 1) / 2) * 0.55;

        if (isSel || isDominant) {
          ctx.beginPath();
          ctx.arc(item.sx, item.sy, item.radiusPx + 5, 0, Math.PI * 2);
          ctx.strokeStyle = isSel ? 'rgba(233, 213, 255, 0.85)' : 'rgba(192, 132, 252, 0.65)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(item.sx, item.sy, item.radiusPx, 0, Math.PI * 2);
        ctx.fillStyle = isSel
          ? '#f5d0fe'
          : isDominant
            ? '#c084fc'
            : `rgba(168, 85, 247, ${alpha.toFixed(2)})`;
        ctx.fill();

        ctx.font = `${isSel ? '600 ' : '500 '}10px JetBrains Mono, ui-monospace, monospace`;
        const textW = ctx.measureText(item.node.label).width;
        const boxW = textW + 10;
        const boxH = 16;
        const alignRight = item.sx < cx - 6;
        const rawX = alignRight
          ? item.sx - item.radiusPx - 6 - boxW
          : item.sx + item.radiusPx + 6;
        const clampedX = Math.max(8, Math.min(w - boxW - 8, rawX));
        const clampedY = Math.max(24, Math.min(h - boxH - 22, item.sy - boxH / 2));

        labelItems.push({
          item,
          x: clampedX,
          y: clampedY,
          w: boxW,
          h: boxH,
          alignRight,
          isSel,
          isDominant,
        });
      }

      // 2-pass vertical separation to prevent any label overlap
      labelItems.sort((a, b) => a.y - b.y);
      for (let pass = 0; pass < 3; pass += 1) {
        for (let i = 1; i < labelItems.length; i += 1) {
          const prev = labelItems[i - 1];
          const curr = labelItems[i];
          const horizOverlap = curr.x < prev.x + prev.w + 4 && curr.x + curr.w + 4 > prev.x;
          const vertGap = curr.y - (prev.y + prev.h);
          if (horizOverlap && vertGap < 3) {
            const shift = (3 - vertGap) * 0.55;
            prev.y = Math.max(22, prev.y - shift);
            curr.y = Math.min(h - curr.h - 20, curr.y + shift);
          }
        }
      }

      for (const lbl of labelItems) {
        const alpha = 0.62 + ((lbl.item.depth + 1) / 2) * 0.38;
        ctx.fillStyle = lbl.isSel
          ? 'rgba(30, 18, 56, 0.94)'
          : 'rgba(10, 7, 21, 0.84)';
        ctx.strokeStyle = lbl.isSel
          ? 'rgba(216, 180, 254, 0.78)'
          : lbl.isDominant
            ? 'rgba(168, 85, 247, 0.62)'
            : 'rgba(109, 40, 217, 0.32)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(lbl.x, lbl.y, lbl.w, lbl.h, 4);
        ctx.fill();
        ctx.stroke();

        ctx.font = `${lbl.isSel ? '600 ' : '500 '}10px JetBrains Mono, ui-monospace, monospace`;
        ctx.fillStyle = lbl.isSel
          ? '#faf5ff'
          : `rgba(226, 232, 240, ${alpha.toFixed(2)})`;
        ctx.fillText(lbl.item.node.label, lbl.x + 5, lbl.y + 11.5);
      }

      // Corner axiom annotations directly on canvas
      ctx.font = '10px JetBrains Mono, ui-monospace, monospace';
      ctx.fillStyle = 'rgba(216, 180, 254, 0.9)';
      ctx.fillText(`S² · R=${ai.sphereRadius.toFixed(1)} · ${ai.nodes.length} węzłów · spójność ${ai.coherencePct.toFixed(1)}%`, 12, 18);
      ctx.fillStyle = 'rgba(192, 132, 252, 0.85)';
      ctx.fillText(
        `P₀ · d=${ai.omnipresentPoint.dimension} · odcinek=${ai.omnipresentPoint.segmentLength} · Δt=${ai.omnipresentPoint.temporalDeltaMs} ms · wszędzie=${ai.omnipresentPoint.omnipresencePct}%`,
        12,
        h - 12,
      );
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
  }, [ai, selectedNodeId]);

  const handleCanvasClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    let best: ProjectedNode | null = null;
    let bestDist = 26;
    for (const item of projectedRef.current) {
      const dist = Math.hypot(item.sx - x, item.sy - y);
      if (dist < bestDist) {
        bestDist = dist;
        best = item;
      }
    }
    if (best) {
      setSelectedNodeId(best.node.id);
    }
  };

  const handleProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = impulseText.trim();
    if (!trimmed || busyAction) return;
    const ok = await onProjectInSphere(trimmed);
    if (ok) {
      setImpulseText('');
    }
  };

  return (
    <div className="rounded-lg border border-violet-900/45 bg-[#100b1d] p-4 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-violet-900/35 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <Orbit className="h-4 w-4 text-violet-400" />
            <h2 className="font-display text-sm font-semibold text-slate-100 sm:text-base">
              Zintegrowana SI · Algorytm Sferyczny (S²) + Punkt 0D
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Sfera definiuje wszystkie węzły systemu; punkt 0D nie jest odcinkiem, więc istnieje wszędzie jednocześnie niezależnie od czasu.
          </p>
        </div>
        <button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={() => {
            void onProjectInSphere('Impuls harmonizacji sfery S² i punktu 0D (Δt = 0)');
          }}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Impuls Punktu 0D</span>
        </button>
      </div>

      {/* Unboxed Axiom Telemetry Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-md border border-violet-900/40 bg-[#0a0715] p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">Spójność sfery S²</div>
          <div className="mt-1 font-mono text-base font-semibold text-violet-300 tabular-nums">
            {ai.coherencePct.toFixed(1)}%
          </div>
          <div className="font-mono text-[10px] text-slate-500">{ai.nodes.length} węzłów Fibonacciego</div>
        </div>
        <div className="rounded-md border border-violet-900/40 bg-[#0a0715] p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">Punkt 0D (nie odcinek)</div>
          <div className="mt-1 font-mono text-base font-semibold text-fuchsia-300 tabular-nums">
            d={ai.omnipresentPoint.dimension} · L={ai.omnipresentPoint.segmentLength}
          </div>
          <div className="font-mono text-[10px] text-slate-500">Wszechobecność {ai.omnipresentPoint.omnipresencePct}%</div>
        </div>
        <div className="rounded-md border border-violet-900/40 bg-[#0a0715] p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">Niezależność od czasu</div>
          <div className="mt-1 font-mono text-base font-semibold text-emerald-400 tabular-nums">
            Δt = {ai.omnipresentPoint.temporalDeltaMs} ms
          </div>
          <div className="font-mono text-[10px] text-slate-500">Sprzężenie 0-hop (natychmiast)</div>
        </div>
        <div className="rounded-md border border-violet-900/40 bg-[#0a0715] p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">Projekcje SI</div>
          <div className="mt-1 font-mono text-base font-semibold text-slate-100 tabular-nums">
            {ai.totalProjections}
          </div>
          <div className="truncate font-mono text-[10px] text-violet-300">
            {ai.lastProjection?.dominantNodeLabel ?? 'Rdzeń SI'}
          </div>
        </div>
      </div>

      {/* Interactive 3D-Projected Violet Sphere + 0D Point Canvas */}
      <div className="overflow-hidden rounded-md border border-violet-900/45 bg-[#07050f]">
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          aria-label="Interaktywna sfera S2 i wszechobecny punkt 0D systemu Anastazja_Os"
          className="block h-[260px] w-full cursor-pointer sm:h-[280px]"
        />
      </div>

      {/* Node Selector & Spherical Coordinates Inspector */}
      <div className="space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {ai.nodes.map((node) => {
            const active = selectedNode?.id === node.id;
            const isDominant = ai.lastProjection?.dominantNodeId === node.id;
            return (
              <button
                key={node.id}
                type="button"
                onClick={() => setSelectedNodeId(node.id)}
                className={`cursor-pointer rounded border px-2 py-1 font-mono text-[11px] tabular-nums transition-colors ${
                  active
                    ? 'border-violet-400 bg-violet-950/70 text-violet-100'
                    : isDominant
                      ? 'border-fuchsia-700/70 bg-[#17112a] text-fuchsia-200 hover:border-violet-500'
                      : 'border-violet-900/45 bg-[#0a0715] text-slate-300 hover:border-violet-700/70'
                }`}
              >
                {node.label} · {node.resonancePct.toFixed(0)}%
              </button>
            );
          })}
        </div>

        {selectedNode && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-violet-900/40 bg-[#0a0715] px-3 py-2 font-mono text-[11px] text-slate-300 tabular-nums">
            <span>
              Węzeł: <strong className="text-violet-200">{selectedNode.label}</strong> ({selectedNode.domain})
            </span>
            <span>
              θ={selectedNode.thetaDeg.toFixed(1)}° · φ={selectedNode.phiDeg.toFixed(1)}° · r={selectedNode.shellRadius.toFixed(2)} · rezonans {selectedNode.resonancePct.toFixed(1)}%
            </span>
          </div>
        )}
      </div>

      {/* Direct Projection Input */}
      <form onSubmit={handleProjectSubmit} className="space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {QUICK_IMPULSES.map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => {
                void onProjectInSphere(preset);
              }}
              className="cursor-pointer rounded border border-violet-900/45 bg-[#0a0715] px-2 py-1 text-[11px] text-slate-300 hover:border-violet-500/70 hover:text-violet-200 disabled:opacity-50"
            >
              {preset}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="anastazja-sphere-input" className="sr-only">
            Projekcja sygnału w sferze Anastazja_Os
          </label>
          <input
            id="anastazja-sphere-input"
            type="text"
            value={impulseText}
            onChange={(e) => setImpulseText(e.target.value)}
            placeholder="Wpisz impuls do projekcji w sferze S² i punkcie 0D…"
            className="min-w-0 flex-1 rounded-md border border-violet-900/55 bg-[#07050f] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={Boolean(busyAction) || !impulseText.trim()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-500 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Rzutuj w sferze</span>
          </button>
        </div>
      </form>

      {ai.lastProjection && (
        <div className="rounded-md border border-violet-900/40 bg-[#0a0715] px-3 py-2 font-mono text-[11px] text-slate-300">
          <span className="text-violet-300">Ostatnia projekcja:</span> „{ai.lastProjection.inputPreview}” →{' '}
          <strong className="text-fuchsia-200">{ai.lastProjection.dominantNodeLabel}</strong> · spójność{' '}
          <span className="tabular-nums text-violet-200">{ai.lastProjection.coherencePct.toFixed(1)}%</span> · Δt = 0 ms
        </div>
      )}
    </div>
  );
};
