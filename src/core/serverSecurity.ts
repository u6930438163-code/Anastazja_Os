import type { IncomingMessage } from 'node:http';
import type { BridgeChatMessage } from '../types/mitekBridge.ts';
import { createVpnIngress, hasForwardingHeaders, isValidExit, normalizeIp } from './vpnIngress.ts';

type Peer = Pick<IncomingMessage, 'headers'> & {
  socket: { remoteAddress?: string; localAddress?: string };
};

function localAuthority(host: string | undefined, port: number): boolean {
  const name = host?.toLowerCase();
  return ['localhost', '127.0.0.1', '[::1]'].some(
    (addr) => name === addr + ':' + port || (port === 80 && name === addr)
  );
}

export function isDirectLoopbackRequest(req: Peer, port: number): boolean {
  const address = normalizeIp(req.socket.remoteAddress);
  return (address === '127.0.0.1' || address === '::1') &&
    !hasForwardingHeaders(req) && localAuthority(req.headers.host, port);
}

function previewOrigin(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.origin !== raw || url.hostname.includes('*')) {
    throw new Error('SHADOW_PREVIEW_ORIGIN must be one exact HTTPS origin without a trailing slash.');
  }
  return url;
}

function extractStudioOrigins(env: NodeJS.ProcessEnv): Set<string> {
  const origins = new Set<string>();
  const addHost = (rawHost: string) => {
    const h = rawHost.trim().toLowerCase().split(':')[0];
    if (!h) return;
    origins.add(`https://${h}`);
    if (h.startsWith('ais-dev-')) origins.add(`https://${h.replace(/^ais-dev-/, 'ais-pre-')}`);
    if (h.startsWith('ais-pre-')) origins.add(`https://${h.replace(/^ais-pre-/, 'ais-dev-')}`);
  };

  if (env.APP_URL?.trim()) {
    try {
      const u = new URL(env.APP_URL.trim());
      addHost(u.host);
    } catch {}
  }
  if (env.NG_ALLOWED_HOSTS?.trim()) {
    for (const item of env.NG_ALLOWED_HOSTS.split(',')) {
      addHost(item);
    }
  }
  return origins;
}

function isRecognizedStudioHost(host: string, studioOrigins: Set<string>): boolean {
  const h = host.toLowerCase().split(':')[0];
  if (studioOrigins.has(`https://${h}`)) return true;
  return /^ais-(?:dev|pre)-[a-z0-9]+-\d+\.[a-z0-9-]+\.run\.app$/.test(h);
}

// Pin the ingress mode once. A missing or expired VPN proof can never select a weaker mode.
export function createIngressPolicy(port: number, isolated: boolean, env: NodeJS.ProcessEnv) {
  const vpn = isolated || Boolean(env.SHADOW_VPN_EXIT_IP?.trim()) || env.SHADOW_REQUIRE_DOUBLE_VPN === '1';
  const preview = env.SHADOW_PREVIEW_ORIGIN?.trim() || '';
  const proxy = normalizeIp(env.SHADOW_PREVIEW_PROXY_IP?.trim());
  const remote = vpn || Boolean(preview || env.SHADOW_PREVIEW_PROXY_IP?.trim());
  const strongToken = /^[!-~]{32,256}$/.test(env.SHADOW_ADMIN_TOKEN?.trim() || '');
  if (env.SHADOW_ADMIN_TOKEN?.trim() && !remote && !/^[!-~]{12,256}$/.test(env.SHADOW_ADMIN_TOKEN.trim())) {
    throw new Error('Use a random local SHADOW_ADMIN_TOKEN (12-256 ASCII characters).');
  }
  if (remote && !strongToken) throw new Error('Remote access requires a random SHADOW_ADMIN_TOKEN (32-256 ASCII characters).');
  if (vpn && (preview || proxy)) throw new Error('VPN and preview ingress are mutually exclusive.');
  if (vpn && (!isolated || !isValidExit(env.SHADOW_VPN_EXIT_IP))) {
    throw new Error('VPN access requires host isolation and SHADOW_VPN_EXIT_IP.');
  }
  if (remote && !vpn && (!preview || !proxy || ['0.0.0.0', '::'].includes(proxy))) {
    throw new Error('Preview requires SHADOW_PREVIEW_ORIGIN and SHADOW_PREVIEW_PROXY_IP.');
  }
  const expected = preview ? previewOrigin(preview) : null;
  const matchesVpnExit = createVpnIngress(env.SHADOW_VPN_EXIT_IP, strongToken);
  const localProxy = proxy === '127.0.0.1' || proxy === '::1';
  const address = vpn ? normalizeIp(env.SHADOW_VPN_EXIT_IP?.trim()) : proxy;
  const studioOrigins = extractStudioOrigins(env);
  const isStudioEnv = studioOrigins.size > 0 || Boolean(env.K_SERVICE || env.CSP_HEADER_VALUE);
  const isPreview = Boolean(expected) || isStudioEnv;
  const bind = !remote ? (isStudioEnv ? '0.0.0.0' : '127.0.0.1') : localProxy ? proxy! : address?.includes(':') ? '::' : '0.0.0.0';

  function originFor(req: Peer): string | null {
    const host = req.headers.host?.toLowerCase();
    if (!host) return null;
    if (vpn) {
      // Only a direct connection to this server's address inside WireGuard.
      const ip = normalizeIp(req.socket.localAddress);
      if (!ip || !matchesVpnExit(req)) return null;
      const addr = ip.includes(':') ? '[' + ip + ']' : ip;
      if (host !== addr + ':' + port && !(port === 80 && host === addr)) return null;
    } else if (expected) {
      if (normalizeIp(req.socket.remoteAddress) !== proxy ||
          req.headers['x-forwarded-proto'] !== 'https' || req.headers.forwarded !== undefined) return null;
      const forwarded = req.headers['x-forwarded-host'];
      if (forwarded !== undefined && forwarded !== expected.host) return null;
      if (host !== expected.host && !(localAuthority(host, port) && forwarded === expected.host)) return null;
      return expected.origin;
    } else if (isStudioEnv) {
      const forwarded = typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host'].split(',')[0].trim().toLowerCase()
        : undefined;
      const effectiveHost = forwarded || (isRecognizedStudioHost(host, studioOrigins) ? host : undefined);
      const isHttps = req.headers['x-forwarded-proto'] === 'https';
      if (effectiveHost && isRecognizedStudioHost(effectiveHost, studioOrigins)) {
        if (isHttps || localAuthority(host, port)) {
          return `https://${effectiveHost}`;
        }
      }
      if (isDirectLoopbackRequest(req, port)) {
        return new URL('http://' + host).origin;
      }
      return null;
    } else if (!isDirectLoopbackRequest(req, port)) {
      return null;
    }
    return new URL('http://' + host).origin;
  }

  function isAllowedOrigin(origin: string, expectedOrigin: string): boolean {
    if (origin === expectedOrigin) return true;
    if (isStudioEnv) {
      try {
        const u = new URL(origin);
        const h = u.hostname.toLowerCase();
        if (
          h === 'aistudio.google.com' ||
          h === 'makersuite.google.com' ||
          h.endsWith('.corp.google.com') ||
          h.endsWith('.google.com') ||
          studioOrigins.has(u.origin.toLowerCase()) ||
          isRecognizedStudioHost(h, studioOrigins)
        ) {
          return true;
        }
      } catch {}
    }
    return false;
  }

  return {
    bind, vpn, remote, preview: isPreview, studioPreview: isStudioEnv,
    allows(req: Peer, requireOrigin = false): boolean {
      const expectedOrigin = originFor(req);
      const origin = req.headers.origin;
      return expectedOrigin !== null &&
        (origin === undefined ? !requireOrigin : isAllowedOrigin(origin, expectedOrigin));
    },
  };
}

export function sanitizeServerChatHistory(
  messages: BridgeChatMessage[],
  maxMessages = 60
): BridgeChatMessage[] {
  if (!Array.isArray(messages)) return [];
  return messages.slice(-maxMessages);
}
