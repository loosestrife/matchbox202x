// remote-fetch.js — NUMA-node transfer-cost routing & multi-hop blob DMA
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const xintent = require('../x11-promises/xintent');
const { logger, hostBlobs, peerSockets, toHexBlobId } = require('./xblob-globals');
const { fetchBlobViaX11Property } = require('./x11-prop-transport');
const { emitControlMasterFallbackAlert } = require('./alert');

const COST_X11_PROPERTY_FALLBACK = 1000;

async function readNumaTopology(X, routerWin) {
  if (!X || !routerWin) return { nodes: [], edges: [] };
  try {
    const atom = xintent.atoms.XBLOB_NUMA_TOPOLOGY || (await X.InternAtom(false, 'XBLOB_NUMA_TOPOLOGY'));
    if (atom) xintent.atoms.XBLOB_NUMA_TOPOLOGY = atom;
    const prop = await X.GetProperty(0, routerWin, atom, 0, 0, 65536);
    if (prop && prop.data && prop.data.length > 0) {
      return JSON.parse(prop.data.toString('utf8'));
    }
  } catch (err) {
    logger.warn(`[remote-fetch] Failed reading XBLOB_NUMA_TOPOLOGY: ${err.message}`);
  }
  return { nodes: [], edges: [] };
}

async function queryBlobHosts(X, routerWin, blobHostWin, blobId) {
  if (!X || !routerWin || !blobHostWin || !blobId) return [];
  const queryAtom = xintent.atoms.XBLOB_QUERY_BLOB_V0 || (await X.InternAtom(false, 'XBLOB_QUERY_BLOB_V0'));
  const respAtom = xintent.atoms.XBLOB_QUERY_BLOB_RESPONSE_V0 || (await X.InternAtom(false, 'XBLOB_QUERY_BLOB_RESPONSE_V0'));
  if (queryAtom) xintent.atoms.XBLOB_QUERY_BLOB_V0 = queryAtom;
  if (respAtom) xintent.atoms.XBLOB_QUERY_BLOB_RESPONSE_V0 = respAtom;

  const cookie = crypto.randomBytes(4).readUInt32LE(0);
  const evBuf = xintent.buildClientMessageBuffer(routerWin, queryAtom, [
    blobHostWin,
    blobId >>> 0,
    cookie >>> 0,
  ]);
  const responseEv = await X.seekResponsePacket(
    (ev) =>
      ev &&
      ev.type === 33 &&
      ev.message_type === respAtom &&
      ev.data &&
      (ev.data[2] >>> 0) === (cookie >>> 0),
    5000
  ).SendEvent(routerWin, false, xintent.x11?.eventMask?.NoEventMask || 0, evBuf);

  const hosts = [];
  if (responseEv && responseEv.data) {
    if (responseEv.data[3]) hosts.push(responseEv.data[3] >>> 0);
    if (responseEv.data[4]) hosts.push(responseEv.data[4] >>> 0);
  }
  return hosts;
}

/**
 * Dijkstra over the NUMA-node transfer-cost table.
 * Returns { nextHop, targetHost, transport, totalCost, path } or null.
 */
function findCheapestPath(fromWin, targetWins, topology, visitedSet = new Set()) {
  const targets = new Set(targetWins.filter((w) => w && w !== fromWin && !visitedSet.has(w)));
  if (targets.size === 0) return null;

  const adj = new Map();
  const addEdge = (u, v, cost, transport) => {
    if (!adj.has(u)) adj.set(u, []);
    adj.get(u).push({ to: v, cost, transport });
  };

  for (const edge of topology.edges || []) {
    if (visitedSet.has(edge.to)) continue;
    addEdge(edge.from, edge.to, Number(edge.cost), edge.transport || 'ssh-socket');
  }

  // Implicit X11 property fallback edge to any target host if no cheaper path exists
  for (const targetWin of targets) {
    addEdge(fromWin, targetWin, COST_X11_PROPERTY_FALLBACK, 'x11-property');
  }

  const dist = new Map([[fromWin, 0]]);
  const prev = new Map(); // node -> { from, transport }
  const unvisited = new Set([fromWin]);
  for (const node of topology.nodes || []) {
    if (!visitedSet.has(node.hostWin)) unvisited.add(node.hostWin);
  }
  for (const t of targets) unvisited.add(t);

  while (unvisited.size > 0) {
    let u = null;
    let bestD = Infinity;
    for (const cand of unvisited) {
      const d = dist.has(cand) ? dist.get(cand) : Infinity;
      if (d < bestD) {
        bestD = d;
        u = cand;
      }
    }
    if (u === null || bestD === Infinity) break;
    unvisited.delete(u);

    if (targets.has(u)) {
      const path = [];
      let cur = u;
      let firstHopTransport = 'x11-property';
      while (cur !== fromWin) {
        path.unshift(cur);
        const step = prev.get(cur);
        if (!step) break;
        if (step.from === fromWin) {
          firstHopTransport = step.transport;
        }
        cur = step.from;
      }
      return {
        nextHop: path[0],
        targetHost: u,
        transport: firstHopTransport,
        totalCost: bestD,
        path: [fromWin, ...path],
      };
    }

    for (const edge of adj.get(u) || []) {
      if (!unvisited.has(edge.to)) continue;
      const alt = bestD + edge.cost;
      if (alt < (dist.has(edge.to) ? dist.get(edge.to) : Infinity)) {
        dist.set(edge.to, alt);
        prev.set(edge.to, { from: u, transport: edge.transport });
      }
    }
  }
  return null;
}

function httpFetchBlobFromPeerSocket(sockPath, hexBlobId, visitedHeader) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        socketPath: sockPath,
        path: `/blobs/${hexBlobId}`,
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'X-XBlob-Visited': visitedHeader,
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            return reject(new Error(`Peer GET /blobs/${hexBlobId} returned HTTP ${res.statusCode}`));
          }
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            const blobData = parsed.blob || parsed;
            // If peer returned a file-path pointing to its own /proc/<pid>/fd, read bytes if accessible
            if (blobData && typeof blobData.data === 'string' && blobData._dataType === 'file-path') {
              if (fs.existsSync(blobData.data)) {
                blobData.data = fs.readFileSync(blobData.data);
                blobData._dataType = 'binary';
                blobData.contentEncoding = 'identity';
              }
            }
            resolve(blobData);
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.setTimeout(15000, () => req.destroy(new Error(`Peer socket GET /blobs/${hexBlobId} timeout`)));
    req.on('error', reject);
    req.end();
  });
}

async function fetchBlobFromRemoteHost({
  X,
  rawX,
  routerWin,
  blobHostWin,
  blobId,
  visitedHeader = '',
}) {
  if (!X || !routerWin || !blobHostWin || !blobId) return null;

  const visitedSet = new Set(
    String(visitedHeader || '')
      .split(',')
      .map((s) => parseInt(s.trim(), 16))
      .filter((n) => !isNaN(n) && n > 0)
  );
  visitedSet.add(blobHostWin);

  const [targetHosts, topology] = await Promise.all([
    queryBlobHosts(X, routerWin, blobHostWin, blobId),
    readNumaTopology(X, routerWin),
  ]);

  if (targetHosts.length === 0) return null;

  const route = findCheapestPath(blobHostWin, targetHosts, topology, visitedSet);
  if (!route) return null;

  const hexBlobId = toHexBlobId(blobId);
  const nextVisited = Array.from(visitedSet)
    .map((w) => `0x${w.toString(16)}`)
    .join(',');

  const nextNode = (topology.nodes || []).find((n) => n.hostWin === route.nextHop);
  const nextHostName = nextNode?.hostName || `0x${route.nextHop.toString(16)}`;

  let blobData = null;

  if (route.transport === 'ssh-socket' || route.transport === 'local') {
    const peerSock = peerSockets.get(route.nextHop) || (nextNode?.socketPath && fs.existsSync(nextNode.socketPath) ? nextNode.socketPath : null);
    if (peerSock && fs.existsSync(peerSock)) {
      logger.info(
        `[remote-fetch] Fast-path DMA for ${hexBlobId}: 0x${blobHostWin.toString(16)} -> ${nextHostName} (cost=${route.totalCost}, sock=${peerSock})`
      );
      try {
        blobData = await httpFetchBlobFromPeerSocket(peerSock, hexBlobId, nextVisited);
      } catch (err) {
        logger.warn(`[remote-fetch] Peer socket DMA failed for ${hexBlobId}, falling back to X11 property: ${err.message}`);
      }
    }
  }

  if (!blobData) {
    logger.warn(
      `[remote-fetch] Slow-path X11 property DMA for ${hexBlobId}: 0x${blobHostWin.toString(16)} -> ${nextHostName} (cost=${COST_X11_PROPERTY_FALLBACK})`
    );
    await emitControlMasterFallbackAlert(X, routerWin, blobHostWin, nextHostName);
    blobData = await fetchBlobViaX11Property({
      X,
      rawX,
      blobHostWin,
      providerHostWin: route.nextHop,
      blobId,
    });
  }

  if (blobData) {
    hostBlobs.set(blobId, blobData);
    hostBlobs.set(hexBlobId, blobData);
    hostBlobs.set(String(blobId), blobData);
    try {
      await xintent.XBlobAnnounceHost(X, routerWin, blobHostWin, blobId, blobHostWin);
    } catch (_) {}
  }

  return blobData;
}

module.exports = {
  readNumaTopology,
  queryBlobHosts,
  findCheapestPath,
  fetchBlobFromRemoteHost,
};
