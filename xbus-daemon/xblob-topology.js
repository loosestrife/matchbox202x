// xblob-topology.js for xbus-daemon
// Maintains the session NUMA-node / host transfer-cost table and publishes it
// as a UTF-8 JSON property `XBLOB_NUMA_TOPOLOGY` on `routerWin`.
const { Logger } = require('../server-tools');
const logger = new Logger({ module: 'xblob-topology' });

const COST_LOCAL_SOCKET = 0;
const COST_SSH_CONTROL_MASTER = 10;
const COST_X11_PROPERTY_FALLBACK = 1000;

const TRANSPORT_BY_CODE = {
  0: 'local',
  1: 'ssh-socket',
  2: 'x11-property',
};

const nodes = new Map(); // hostWin (number) -> { hostWin, hostName, socketPath, connectedAt }
const edges = new Map(); // `${fromWin}->${toWin}` -> { from, to, cost, transport }

function toHex(win) {
  return typeof win === 'number' ? `0x${(win >>> 0).toString(16)}` : String(win);
}

function registerNode(hostWin, info = {}) {
  if (!hostWin) return null;
  const existing = nodes.get(hostWin) || {};
  const entry = {
    hostWin,
    hostWinHex: toHex(hostWin),
    hostName: info.hostName || existing.hostName || 'unknown',
    socketPath: info.socketPath || existing.socketPath || '',
    connectedAt: existing.connectedAt || new Date().toISOString(),
  };
  nodes.set(hostWin, entry);
  return entry;
}

function unregisterNode(hostWin) {
  const removed = nodes.delete(hostWin);
  let removedEdges = 0;
  for (const [key, edge] of edges.entries()) {
    if (edge.from === hostWin || edge.to === hostWin) {
      edges.delete(key);
      removedEdges++;
    }
  }
  return removed || removedEdges > 0;
}

function setLinkCost(fromWin, toWin, cost, transport = 'ssh-socket', bidirectional = true) {
  if (!fromWin || !toWin || fromWin === toWin) return;
  const resolvedTransport = typeof transport === 'number'
    ? (TRANSPORT_BY_CODE[transport] || 'x11-property')
    : transport;
  edges.set(`${fromWin}->${toWin}`, {
    from: fromWin,
    fromHex: toHex(fromWin),
    to: toWin,
    toHex: toHex(toWin),
    cost: Number(cost),
    transport: resolvedTransport,
  });
  if (bidirectional) {
    edges.set(`${toWin}->${fromWin}`, {
      from: toWin,
      fromHex: toHex(toWin),
      to: fromWin,
      toHex: toHex(fromWin),
      cost: Number(cost),
      transport: resolvedTransport,
    });
  }
}

function toJSON() {
  return {
    costs: {
      local: COST_LOCAL_SOCKET,
      sshControlMaster: COST_SSH_CONTROL_MASTER,
      x11PropertyFallback: COST_X11_PROPERTY_FALLBACK,
    },
    nodes: Array.from(nodes.values()),
    edges: Array.from(edges.values()),
  };
}

async function publishTopologyProperty(X, routerWin, atoms) {
  if (!X || !routerWin) return;
  try {
    const propAtom = atoms?.XBLOB_NUMA_TOPOLOGY || (await X.InternAtom(false, 'XBLOB_NUMA_TOPOLOGY'));
    if (atoms && propAtom) atoms.XBLOB_NUMA_TOPOLOGY = propAtom;
    const stringAtom = atoms?.STRING || X.atoms?.STRING || 31;
    const jsonStr = JSON.stringify(toJSON());
    X.ChangeProperty(0, routerWin, propAtom, stringAtom, 8, jsonStr);
  } catch (err) {
    logger.warn(`Failed to publish XBLOB_NUMA_TOPOLOGY property: ${err.message}`);
  }
}

module.exports = {
  COST_LOCAL_SOCKET,
  COST_SSH_CONTROL_MASTER,
  COST_X11_PROPERTY_FALLBACK,
  TRANSPORT_BY_CODE,
  nodes,
  edges,
  registerNode,
  unregisterNode,
  setLinkCost,
  toJSON,
  publishTopologyProperty,
};
