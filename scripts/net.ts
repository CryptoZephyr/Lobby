// Network config for Midnight Preview plus a WebSocket that works behind an HTTPS proxy.
import { WebSocket as WS } from 'ws';
import { HttpsProxyAgent } from 'https-proxy-agent';

export const NETWORK_ID = process.env['MIDNIGHT_NETWORK'] ?? 'preview';

const ENDPOINTS: Record<string, { indexerHttpUrl: string; indexerWsUrl: string; node: string }> = {
  preview: {
    indexerHttpUrl: 'https://indexer.preview.midnight.network/api/v4/graphql',
    indexerWsUrl: 'wss://indexer.preview.midnight.network/api/v4/graphql/ws',
    node: 'wss://rpc.preview.midnight.network',
  },
  undeployed: {
    indexerHttpUrl: 'http://127.0.0.1:8088/api/v4/graphql',
    indexerWsUrl: 'ws://127.0.0.1:8088/api/v4/graphql/ws',
    node: 'ws://127.0.0.1:9944',
  },
};

export const CONFIG = {
  ...(ENDPOINTS[NETWORK_ID] ?? (() => { throw new Error(`Unsupported MIDNIGHT_NETWORK: ${NETWORK_ID}`); })()),
  proofServer: process.env['MIDNIGHT_PROOF_SERVER'] ?? 'http://127.0.0.1:6300',
};

const proxy = process.env['HTTPS_PROXY'] ?? process.env['https_proxy'];
const agent = proxy ? new HttpsProxyAgent(proxy) : undefined;

// The SDK opens sockets through globalThis.WebSocket. Route wss:// traffic through the proxy when one is set.
class ProxiedWebSocket extends WS {
  constructor(url: string | URL, protocols?: string | string[], opts?: object) {
    const secure = String(url).startsWith('wss:');
    super(url, protocols, secure && agent ? { agent, ...opts } : opts);
  }
}
(globalThis as any).WebSocket = ProxiedWebSocket;

export const formatNight = (raw: bigint) =>
  `${raw / 1_000_000n}.${(raw % 1_000_000n).toString().padStart(6, '0')}`;
export const formatDust = (raw: bigint) =>
  `${raw / 1_000_000_000_000_000n}.${(raw % 1_000_000_000_000_000n).toString().padStart(15, '0')}`;
