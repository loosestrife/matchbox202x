// tests/test_xblob_numa_multihop.js
// Verifies:
// 1. 3-hop NUMA cost-table DMA: user-server -> user-desktop -> user-laptop (no direct laptop<->server link)
// 2. X11 window-property INCR chunked fallback (>300 KiB blob) when no ControlMaster fast path exists
// 3. ui.Alert emitted on fallback -> routed by xbus-daemon -> cool-notifications -> zenity dialog
const assert = require('assert');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const x11 = require('../x11-promises/x11-promises');
const xintent = require('../x11-promises/xintent');
const { httpPutBlobsOverSocket, httpGetBlobOverSocket, toHexBlobId } = require('../x11-promises/xintent-blob-http');

const ROOT_DIR = path.join(__dirname, '..');
const children = [];

function spawnProc(scriptRelPath, envExtra = {}) {
  const proc = spawn('bun', [path.join(ROOT_DIR, scriptRelPath)], {
    env: Object.assign({}, process.env, envExtra),
    stdio: 'inherit',
  });
  children.push(proc);
  return proc;
}

function cleanup() {
  for (const p of children) {
    try { p.kill('SIGTERM'); } catch (_) {}
  }
}

async function waitFor(fn, timeoutMs = 8000, label = 'condition') {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const val = await fn();
    if (val) return val;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function main() {
  const { X, root } = await x11.createClientWithPromises();
  const pid = process.pid;
  const laptopSock = path.join(os.tmpdir(), `numa-laptop-${pid}.sock`);
  const desktopSock = path.join(os.tmpdir(), `numa-desktop-${pid}.sock`);
  const serverSock = path.join(os.tmpdir(), `numa-server-${pid}.sock`);
  const fallbackSock = path.join(os.tmpdir(), `numa-nocm-${pid}.sock`);
  const fakeZenityPath = path.join(os.tmpdir(), `fake-zenity-${pid}.sh`);
  const zenityLogPath = path.join(os.tmpdir(), `fake-zenity-log-${pid}.txt`);

  // Create fake zenity script that logs all argv
  fs.writeFileSync(
    fakeZenityPath,
    `#!/usr/bin/env bash\nprintf '%s\\n' "$@" > "${zenityLogPath}"\nexit 0\n`,
    { mode: 0o755 }
  );

  try {
    console.log('[Setup] Starting xbus-daemon...');
    spawnProc('xbus-daemon/index.js');
    const routerWin = await waitFor(() => xintent.connectToRouter(X, root, 0), 5000, 'routerWin');

    console.log('[Setup] Starting cool-notifications with mock ZENITY_BIN...');
    spawnProc('cool-notifications/index.js', {
      XBLOB_HOSTNAME: 'user-laptop',
      XBLOB_SOCKET_PATH: laptopSock,
      ZENITY_BIN: fakeZenityPath,
    });

    console.log('[Setup] Starting 4 cool-blob-host instances: user-laptop, user-desktop, user-server, user-nocm...');
    spawnProc('cool-blob-host/index.js', {
      XBLOB_HOSTNAME: 'user-laptop',
      XBLOB_SOCKET_PATH: laptopSock,
      MATCHBOX_X_SERVER_LOCAL: '1',
    });
    spawnProc('cool-blob-host/index.js', {
      XBLOB_HOSTNAME: 'user-desktop',
      XBLOB_SOCKET_PATH: desktopSock,
      MATCHBOX_X_SERVER_LOCAL: '0',
    });
    spawnProc('cool-blob-host/index.js', {
      XBLOB_HOSTNAME: 'user-server',
      XBLOB_SOCKET_PATH: serverSock,
      MATCHBOX_X_SERVER_LOCAL: '0',
    });
    spawnProc('cool-blob-host/index.js', {
      XBLOB_HOSTNAME: 'user-nocm',
      XBLOB_SOCKET_PATH: fallbackSock,
      MATCHBOX_X_SERVER_LOCAL: '0',
    });

    const getHostWin = async (name) => {
      const atom = await X.InternAtom(false, `XBLOB_HOST_${name}`);
      return await waitFor(() => X.GetSelectionOwner(atom), 6000, `XBLOB_HOST_${name}`);
    };

    const laptopWin = await getHostWin('user-laptop');
    const desktopWin = await getHostWin('user-desktop');
    const serverWin = await getHostWin('user-server');
    const nocmWin = await getHostWin('user-nocm');

    await waitFor(
      () => fs.existsSync(laptopSock) && fs.existsSync(desktopSock) && fs.existsSync(serverSock) && fs.existsSync(fallbackSock),
      6000,
      'all blob host sockets'
    );

    // Wait for topology to have all 4 nodes
    const topoAtom = await X.InternAtom(false, 'XBLOB_NUMA_TOPOLOGY');
    await waitFor(async () => {
      const prop = await X.GetProperty(0, routerWin, topoAtom, 0, 0, 65536);
      if (!prop || !prop.data || !prop.data.length) return false;
      const topo = JSON.parse(prop.data.toString('utf8'));
      return topo.nodes.length >= 4;
    }, 6000, '4 nodes in XBLOB_NUMA_TOPOLOGY');

    // Configure NUMA cost table: user-laptop <-> user-desktop (10) and user-desktop <-> user-server (10)
    // Intentionally NO direct user-laptop <-> user-server link!
    const linkCostAtom = await X.InternAtom(false, 'XBLOB_LINK_COST_V0');
    await xintent.XClientMessage(X, routerWin, linkCostAtom, [laptopWin, desktopWin, 10, 1, 0]);
    await xintent.XClientMessage(X, routerWin, linkCostAtom, [desktopWin, serverWin, 10, 1, 0]);

    // Wait for edges to appear in XBLOB_NUMA_TOPOLOGY
    const topo = await waitFor(async () => {
      const prop = await X.GetProperty(0, routerWin, topoAtom, 0, 0, 65536);
      if (!prop || !prop.data || !prop.data.length) return null;
      const parsed = JSON.parse(prop.data.toString('utf8'));
      return parsed.edges.length >= 4 ? parsed : null;
    }, 5000, 'NUMA edges published');
    console.log(`[Test A] NUMA topology has ${topo.nodes.length} nodes and ${topo.edges.length} directed edges.`);

    // Test A: Create blob on user-server, read from user-laptop -> DMA flows user-server -> user-desktop -> user-laptop
    const clientWin = await xintent.createClientWindow(X, root, 'numa-test-client');
    const multiHopPayload = 'DMA payload from user-server through user-desktop to user-laptop!';
    const serverBlobId = await httpPutBlobsOverSocket(
      serverSock,
      {
        xblobType: 'Blob',
        type: 'text/plain',
        _dataType: 'text',
        data: multiHopPayload,
      },
      clientWin
    );
    console.log(`[Test A] Created blob ${toHexBlobId(serverBlobId)} on user-server.`);

    const fetchedOnLaptop = await httpGetBlobOverSocket(laptopSock, toHexBlobId(serverBlobId), 'numa-test');
    assert.strictEqual(fetchedOnLaptop.data, multiHopPayload, 'user-laptop must receive exact payload from user-server');

    // Verify user-desktop cached it as the intermediate hop!
    const cachedOnDesktop = await httpGetBlobOverSocket(desktopSock, toHexBlobId(serverBlobId), 'numa-test');
    assert.strictEqual(cachedOnDesktop.data, multiHopPayload, 'user-desktop intermediate hop should have cached blob');
    console.log('  -> PASS: 3-hop DMA (user-server -> user-desktop -> user-laptop) succeeded!');

    // Test B: Slow fallback via X11 window properties (no ControlMaster link for user-nocm) + ui.Alert -> cool-notifications -> zenity
    // Use >300 KiB payload to force multi-chunk INCR property transfer!
    const bigBuf = crypto.randomBytes(320 * 1024);
    const bigBase64 = bigBuf.toString('base64');
    const nocmBlobId = await httpPutBlobsOverSocket(
      fallbackSock,
      {
        xblobType: 'Blob',
        type: 'application/octet-stream',
        _dataType: 'base64',
        data: bigBase64,
      },
      clientWin
    );
    console.log(`[Test B] Created 320 KiB blob ${toHexBlobId(nocmBlobId)} on user-nocm (no ControlMaster link).`);

    // Ensure cool-notifications is registered before triggering fallback
    await new Promise((r) => setTimeout(r, 400));

    const fetchedViaX11 = await httpGetBlobOverSocket(laptopSock, toHexBlobId(nocmBlobId), 'numa-test');
    const gotBuf = Buffer.isBuffer(fetchedViaX11.data)
      ? fetchedViaX11.data
      : Buffer.from(fetchedViaX11.data, 'base64');
    assert.strictEqual(gotBuf.length, bigBuf.length, 'Multi-chunk X11 fallback blob length must match');
    assert(gotBuf.equals(bigBuf), 'Multi-chunk X11 fallback blob bytes must match exactly');
    console.log(`  -> PASS: 320 KiB multi-chunk X11 property fallback transfer matched byte-for-byte!`);

    // Verify ui.Alert reached cool-notifications and invoked fake zenity
    const zenityArgs = await waitFor(() => {
      if (!fs.existsSync(zenityLogPath)) return null;
      const txt = fs.readFileSync(zenityLogPath, 'utf8');
      return txt.trim().length > 0 ? txt : null;
    }, 6000, 'cool-notifications zenity invocation');

    assert(zenityArgs.includes('--warning'), `Expected --warning in zenity args, got:\n${zenityArgs}`);
    assert(zenityArgs.includes('XBlob Slow Path Active'), `Expected title in zenity args, got:\n${zenityArgs}`);
    assert(zenityArgs.includes('ControlMaster'), `Expected ControlMaster message in zenity args, got:\n${zenityArgs}`);
    console.log('  -> PASS: ui.Alert routed to cool-notifications and invoked zenity with warning!');
  } finally {
    cleanup();
    for (const p of [laptopSock, desktopSock, serverSock, fallbackSock, fakeZenityPath, zenityLogPath]) {
      try { fs.unlinkSync(p); } catch (_) {}
    }
  }
}

main()
  .then(() => {
    console.log('\n✅ [PASSED] test_xblob_numa_multihop.js');
    process.exit(0);
  })
  .catch((err) => {
    console.error('\n❌ [FAILED] test_xblob_numa_multihop.js:', err);
    cleanup();
    process.exit(1);
  });
