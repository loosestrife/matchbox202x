// cool-blob-host/index.js — standalone per-host XBlob data-plane daemon
const fs = require('fs');
const os = require('os');
const path = require('path');
const x11 = require('../x11-promises/x11-promises');
const xintent = require('../x11-promises/xintent');
const { Logger } = require('../server-tools');
const { logger, hostBlobs, peerSockets, xblobDestructor } = require('./xblob-globals');
const { createXBlobSocketServer } = require('./xblob-server');
const { queryLocalClientPid } = require('./xres-pid');
const { isSshProcess, setupControlMasterForward, teardownForward, teardownAllForwards } = require('./ssh-mux');
const { handleX11FetchRequest } = require('./x11-prop-transport');
const { fetchBlobFromRemoteHost } = require('./remote-fetch');
const { emitControlMasterFallbackAlert } = require('./alert');

const COST_SSH_CONTROL_MASTER = 10;
const COST_X11_PROPERTY_FALLBACK = 1000;
const TRANSPORT_SSH_SOCKET = 1;
const TRANSPORT_X11_PROPERTY = 2;

xintent.init({ logger: new Logger({ module: 'libxintent' }) });
logger.setProjectName('cool-blob-host');

const hasReplaceFlag = process.argv.includes('--replace');

async function reportLinkCost(X, routerWin, blobHostWin, peerHostWin, cost, transportCode) {
  if (!X || !routerWin || !blobHostWin || !peerHostWin) return;
  try {
    const linkCostAtom = xintent.atoms.XBLOB_LINK_COST_V0 || (await X.InternAtom(false, 'XBLOB_LINK_COST_V0'));
    if (linkCostAtom) xintent.atoms.XBLOB_LINK_COST_V0 = linkCostAtom;
    await xintent.XClientMessage(X, routerWin, linkCostAtom, [
      blobHostWin,
      peerHostWin,
      cost >>> 0,
      transportCode >>> 0,
      0, // bidirectional
    ]);
  } catch (err) {
    logger.warn(`Failed reporting XBLOB_LINK_COST_V0: ${err.message}`);
  }
}

async function handleIncomingHostConnect({ X, rawX, routerWin, blobHostWin, localSocketPath, localHostName, ev }) {
  const [, remoteHostWin, socketPathAtom, hostNameAtom] = ev.data;
  if (!remoteHostWin || remoteHostWin === blobHostWin) return;

  let remoteSocketPath = null;
  if (socketPathAtom) {
    try {
      const prop = await X.GetProperty(0, remoteHostWin, socketPathAtom, 0, 0, 1024);
      if (prop && prop.data && prop.data.length > 0) {
        remoteSocketPath = prop.data.toString('utf8');
      }
    } catch (_) {}
  }

  let remoteHostName = `0x${remoteHostWin.toString(16)}`;
  if (hostNameAtom) {
    try {
      const name = await X.GetAtomName(hostNameAtom);
      if (name) remoteHostName = name;
    } catch (_) {}
  }

  const localPid = await queryLocalClientPid(rawX, remoteHostWin);
  const fwd = await setupControlMasterForward({
    rawX,
    remoteHostWin,
    remoteHostName,
    remoteSocketPath,
    localSocketPath,
    localHostName,
  });

  if (fwd) {
    await reportLinkCost(X, routerWin, blobHostWin, remoteHostWin, COST_SSH_CONTROL_MASTER, TRANSPORT_SSH_SOCKET);
    if (fwd.remoteRevSock) {
      try {
        const revPropAtom = await X.InternAtom(false, 'XBLOB_PEER_SOCKET_PATH');
        const peerLinkAtom = xintent.atoms.XBLOB_PEER_LINK_V0 || (await X.InternAtom(false, 'XBLOB_PEER_LINK_V0'));
        X.ChangeProperty(0, blobHostWin, revPropAtom, X.atoms.STRING, 8, fwd.remoteRevSock);
        await xintent.XClientMessage(X, remoteHostWin, peerLinkAtom, [blobHostWin, revPropAtom]);
      } catch (_) {}
    }
    return;
  }

  // Only emit immediate ControlMaster warning if the peer is actually connected via an ssh process
  if (localPid && isSshProcess(localPid)) {
    await reportLinkCost(X, routerWin, blobHostWin, remoteHostWin, COST_X11_PROPERTY_FALLBACK, TRANSPORT_X11_PROPERTY);
    await emitControlMasterFallbackAlert(X, routerWin, blobHostWin, remoteHostName);
  }
}

async function handlePeerLinkMessage({ X, ev }) {
  const [peerWin, propAtom] = ev.data;
  if (!peerWin || !propAtom) return;
  try {
    const prop = await X.GetProperty(0, peerWin, propAtom, 0, 0, 1024);
    if (prop && prop.data && prop.data.length > 0) {
      const sockPath = prop.data.toString('utf8').trim();
      if (sockPath) {
        peerSockets.set(peerWin, sockPath);
        logger.info(`Registered reverse peer socket for 0x${peerWin.toString(16)}: ${sockPath}`);
      }
    }
  } catch (_) {}
}

async function startBlobHost() {
  const { X, rawX, root } = await x11.createClientWithPromises();
  const hostname = xintent.getLocalHostname();

  const blobHostWin = X.AllocID();
  X.CreateWindow(blobHostWin, root, 0, 0, 1, 1, 0, 0, 0, 0, {
    eventMask: x11.eventMask.PropertyChange,
  });

  const matchboxTomlAtom = await X.InternAtom(false, 'MATCHBOX_TOML');
  const netWmPidAtom = await X.InternAtom(false, '_NET_WM_PID');
  const xblobSocketPathAtom = await X.InternAtom(false, 'XBLOB_SOCKET_PATH');
  const xblobDestructorAtom = await X.InternAtom(false, 'XBLOB_DESTRUCTOR_V0');
  const xblobHostConnectAtom = await X.InternAtom(false, 'XBLOB_HOST_CONNECT_V0');
  const xblobPeerLinkAtom = await X.InternAtom(false, 'XBLOB_PEER_LINK_V0');
  const xblobX11FetchReqAtom = await X.InternAtom(false, 'XBLOB_X11_FETCH_REQ_V0');

  const blobhostMatchboxToml = `[XBlobHost]\nhost = "${hostname}"\n`;
  X.ChangeProperty(0, blobHostWin, X.atoms.WM_NAME, X.atoms.STRING, 8, 'XBLOB_HOST');
  X.ChangeProperty(0, blobHostWin, matchboxTomlAtom, X.atoms.STRING, 8, blobhostMatchboxToml);

  const pidBuf = Buffer.alloc(4);
  pidBuf.writeUInt32LE(process.pid, 0);
  X.ChangeProperty(0, blobHostWin, netWmPidAtom, X.atoms.CARDINAL, 32, pidBuf);

  // ICCCM Manager Selection claims
  await xintent.claimManagerSelection(X, blobHostWin, `XBLOB_HOST_${hostname}`, { replace: true });
  const masterClaim = await xintent.claimManagerSelection(X, blobHostWin, 'XBLOB_X_SERVER_LOCAL_BLOB_HOST', {
    requireXServerLocal: true,
    replace: hasReplaceFlag,
  });
  if (masterClaim.claimed) {
    logger.info(`Claimed XBLOB_X_SERVER_LOCAL_BLOB_HOST on 0x${blobHostWin.toString(16)} (${masterClaim.reason})`);
  }

  const currentSocketPath =
    process.env.XBLOB_SOCKET_PATH || path.join(os.tmpdir(), `xblob-${hostname}-${process.pid}.sock`);

  let routerWin = null;
  const fetchRemoteBlob = async (blobId, visitedHeader = '') => {
    const activeRouter = routerWin || xintent.routerWin;
    if (!activeRouter) return null;
    return await fetchBlobFromRemoteHost({
      X,
      rawX,
      routerWin: activeRouter,
      blobHostWin,
      blobId,
      visitedHeader,
    });
  };

  const { cleanup } = createXBlobSocketServer(currentSocketPath, xintent, X, blobHostWin, {
    fetchRemoteBlob,
  });

  X.ChangeProperty(0, blobHostWin, xblobSocketPathAtom, X.atoms.STRING, 8, currentSocketPath);
  logger.info(
    `cool-blob-host '${hostname}' window 0x${blobHostWin.toString(16)} advertising XBLOB_SOCKET_PATH=${currentSocketPath}`
  );

  rawX.on('event', async (ev) => {
    try {
      if (ev.name === 'DestroyNotify') {
        teardownForward(ev.wid);
        peerSockets.delete(ev.wid);
        return;
      }
      const isClientMessage = ev.type === 33 || ev.name === 'ClientMessage';
      if (!isClientMessage || ev.wid !== blobHostWin) return;

      if (ev.message_type === xblobDestructorAtom) {
        const frame = xintent.parseXBlobDestructorFrame(X, xintent.routerWin, ev);
        await xblobDestructor(frame, X, blobHostWin);
      } else if (ev.message_type === xblobHostConnectAtom) {
        await handleIncomingHostConnect({
          X,
          rawX,
          routerWin: routerWin || xintent.routerWin,
          blobHostWin,
          localSocketPath: currentSocketPath,
          localHostName: hostname,
          ev,
        });
      } else if (ev.message_type === xblobPeerLinkAtom) {
        await handlePeerLinkMessage({ X, ev });
      } else if (ev.message_type === xblobX11FetchReqAtom) {
        await handleX11FetchRequest({
          X,
          rawX,
          ev,
          lookupOrFetchBlob: async (blobId) => {
            const local = hostBlobs.get(blobId) || hostBlobs.get(`0x${blobId.toString(16)}`) || hostBlobs.get(String(blobId));
            if (local) return local;
            return await fetchRemoteBlob(blobId, `0x${blobHostWin.toString(16)}`);
          },
        });
      }
    } catch (err) {
      logger.error(`Error handling X11 event on blobHostWin: ${err.message}`);
    }
  });

  // Connect to xbus-daemon (wait up to 10s if xbus-daemon is still starting)
  routerWin = await xintent.connectToRouter(X, root, 10000);
  if (routerWin) {
    const hostNameAtom = await X.InternAtom(false, hostname);
    await xintent.XClientMessage(X, routerWin, xblobHostConnectAtom, [
      blobHostWin,
      blobHostWin,
      xblobSocketPathAtom,
      hostNameAtom,
    ]);
    logger.info(`Registered cool-blob-host '${hostname}' (0x${blobHostWin.toString(16)}) with xbus-daemon (0x${routerWin.toString(16)})`);
  } else {
    logger.warn('xbus-daemon not detected within timeout; running cool-blob-host in standalone local mode');
  }

  const shutdown = () => {
    teardownAllForwards();
    cleanup();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startBlobHost().catch((err) => {
  console.error('[cool-blob-host] Fatal error:', err);
  process.exit(1);
});
