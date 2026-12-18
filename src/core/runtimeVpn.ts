import { readVerifiedVpnProof, setNetworkPaused } from '../../scripts/network-runtime.mjs';
import type { MitekBridgeState } from '../types/mitekBridge.ts';
import { createInitialDoubleVpnPolicy, UNVERIFIED } from './doubleVpnGuard.ts';
import { syncSubagentState } from './mitekSubagent.ts';

// Disk, UI, chat and MCP can request a block. Only the host can attest a tunnel.
export function enforceRuntimeVpn(state: MitekBridgeState): MitekBridgeState {
  if (state.doubleVpn?.vpnDisabled) {
    const paused = state.localLockdown?.active === true;
    setNetworkPaused(paused);
    return syncSubagentState({
      ...state,
      doubleVpn: {
        ...state.doubleVpn,
        vpnDisabled: true,
        enforceDoubleVpnOnly: false,
        requestedMode: 'direct',
        tunnelActive: false,
        killSwitchEngaged: false,
        operatorBlocked: false,
        blockReason: null,
      },
      bridge: {
        ...state.bridge,
        status: paused ? 'blocked' : (state.bridge.status === 'blocked' ? 'connected' : state.bridge.status),
        throughputMbps: paused ? 0 : (state.bridge.throughputMbps || Math.round(state.bridge.powerPct * 14.8)),
        lastBlockReason: paused ? 'Air-Gap aktywny.' : null,
      },
      subagent: {
        ...state.subagent,
        connected: true,
        vmConnected: true,
        status: paused ? 'PAUSED_LOCKDOWN' : 'CONNECTED_AND_ACTIVE',
      },
    });
  }

  const proof = readVerifiedVpnProof();
  const base = createInitialDoubleVpnPolicy(proof ? new Date(proof.timestamp).toISOString() : null);
  const old = state.doubleVpn;
  const paused = state.localLockdown?.active === true;
  const blocked = old.operatorBlocked === true || old.requestedMode !== 'double-vpn';
  const active = base.tunnelActive && !paused && !blocked;
  setNetworkPaused(!active);
  const reason = active ? null : paused ? 'Air-Gap aktywny.' :
    blocked ? 'Kill Switch aktywny. Wymagane przywrócenie Double VPN.' : UNVERIFIED;
  return syncSubagentState({
    ...state,
    doubleVpn: {
      ...base,
      requestedMode: old.requestedMode,
      operatorBlocked: blocked,
      blockedAttemptsCount: old.blockedAttemptsCount,
      hop1: { ...base.hop1, connected: active },
      hop2: { ...base.hop2, connected: active },
      tunnelActive: active,
      killSwitchEngaged: !active,
      blockReason: reason,
    },
    bridge: active ? state.bridge : {
      ...state.bridge, status: 'blocked', throughputMbps: 0, lastBlockReason: reason,
    },
  });
}
