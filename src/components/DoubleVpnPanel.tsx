import React from 'react';
import { Lock, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { DoubleVpnPatch, MitekBridgeState } from '../types/mitekBridge';

interface DoubleVpnPanelProps {
  state: MitekBridgeState;
  busyAction: string | null;
  onPatchDoubleVpn: (patch: DoubleVpnPatch) => void;
  onSetAirGap: (active: boolean) => void;
}

export const DoubleVpnPanel: React.FC<DoubleVpnPanelProps> = ({
  state,
  busyAction,
  onPatchDoubleVpn,
  onSetAirGap,
}) => {
  const { doubleVpn, localLockdown } = state;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <section className="rounded-lg border border-violet-900/45 bg-[#100b1d] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-violet-900/40 pb-4">
          <div className="flex items-center gap-2.5">
            {doubleVpn.vpnDisabled ? (
              <ShieldCheck className="h-5 w-5 text-violet-400" />
            ) : doubleVpn.tunnelActive && !localLockdown.active ? (
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
            ) : (
              <ShieldAlert className="h-5 w-5 text-red-400" />
            )}
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                {doubleVpn.vpnDisabled
                  ? 'Sieć i Bezpieczeństwo · Anastazja_Os (Tryb bezpośredni · VPN wyłączony)'
                  : 'Sieć i Bezpieczeństwo · Anastazja_Os (Double VPN · 2× WireGuard)'}
              </h2>
              <p className="text-xs text-slate-400">
                {doubleVpn.vpnDisabled
                  ? 'Tunel VPN został całkowicie wyłączony. Zintegrowana SI Anastazja_Os oraz subagent AI Studio pracują bezpośrednio.'
                  : 'Ruch sieciowy systemu Anastazja_Os przechodzi wyłącznie przez podwójny tunel szyfrowany.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {doubleVpn.vpnDisabled ? (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => onPatchDoubleVpn({ restoreDoubleVpn: true })}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-500 whitespace-nowrap disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Włącz Double VPN</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => onPatchDoubleVpn({ disableVpn: true })}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-violet-800/60 bg-[#0a0715] px-3 py-2 text-xs font-semibold text-slate-300 hover:border-amber-600 hover:text-amber-200 whitespace-nowrap disabled:opacity-50"
                >
                  <span>Wyłącz VPN całkiem</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => onPatchDoubleVpn({ restoreDoubleVpn: true })}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-500 whitespace-nowrap disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Napraw Double VPN</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Two WireGuard Hops */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {[doubleVpn.hop1, doubleVpn.hop2].map((hop) => (
            <div
              key={hop.id}
              className="rounded-md border border-violet-900/45 bg-[#0a0715] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-semibold text-slate-100">
                  {hop.name}
                </span>
                <span
                  className={`font-mono text-xs font-semibold ${
                    hop.connected ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {hop.connected ? '● Aktywny' : '✖ Rozłączony'}
                </span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="text-slate-500">Protokół</dt>
                  <dd className="font-mono text-slate-200">{hop.protocol}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Opóźnienie</dt>
                  <dd className="font-mono text-slate-200 tabular-nums">{hop.latencyMs} ms</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-slate-500">Punkt końcowy</dt>
                  <dd className="font-mono text-violet-300">{hop.endpoint}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-slate-500">Szyfr</dt>
                  <dd className="font-mono text-slate-300">{hop.cipher}</dd>
                </div>
              </dl>
            </div>
          ))}
        </div>

        {/* Kill Switch verification & Air-Gap */}
        <div className="mt-4 grid gap-3 border-t border-violet-900/40 pt-4 sm:grid-cols-2">
          <div className="rounded-md border border-violet-900/45 bg-[#0a0715] p-4">
            <h3 className="text-sm font-semibold text-slate-100">Test blokady Kill Switch</h3>
            <p className="mt-1 text-xs text-slate-400">
              Sprawdź, czy zapora sieciowa natychmiast odrzuca próby połączenia bezpośredniego lub przez pojedynczy VPN.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => onPatchDoubleVpn({ requestedMode: 'direct' })}
                className="cursor-pointer rounded-md border border-violet-800/60 bg-[#100b1d] px-3 py-1.5 text-xs text-slate-200 hover:border-amber-500/60 whitespace-nowrap disabled:opacity-50"
              >
                Test Direct IP (Odrzuć)
              </button>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => onPatchDoubleVpn({ requestedMode: 'single-vpn' })}
                className="cursor-pointer rounded-md border border-violet-800/60 bg-[#100b1d] px-3 py-1.5 text-xs text-slate-200 hover:border-amber-500/60 whitespace-nowrap disabled:opacity-50"
              >
                Test Single-VPN (Odrzuć)
              </button>
            </div>
            <p className="mt-2 font-mono text-xs text-slate-400 tabular-nums">
              Zablokowane próby naruszenia: {doubleVpn.blockedAttemptsCount}
            </p>
            {doubleVpn.blockReason && (
              <p className="mt-1 text-xs text-red-400">{doubleVpn.blockReason}</p>
            )}
          </div>

          <div className="rounded-md border border-violet-900/45 bg-[#0a0715] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-violet-400" />
                <h3 className="text-sm font-semibold text-slate-100">Tryb Air-Gap (Izolacja lokalna)</h3>
              </div>
              <span
                className={`font-mono text-xs font-semibold ${
                  localLockdown.active ? 'text-amber-400' : 'text-slate-400'
                }`}
              >
                {localLockdown.active ? 'AKTYWNY' : 'WYŁĄCZONY'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Całkowicie odcina zewnętrzną transmisję sieciową Anastazja_Os do czasu odwołania przez operatora.
            </p>
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => onSetAirGap(!localLockdown.active)}
              className={`mt-3 cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-50 ${
                localLockdown.active
                  ? 'border-emerald-700/70 bg-emerald-950/30 text-emerald-300'
                  : 'border-amber-700/70 bg-amber-950/30 text-amber-300'
              }`}
            >
              {localLockdown.active ? 'Wyłącz Air-Gap i przywróć gotowość' : 'Włącz Air-Gap teraz'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
