// tests/test_cool_blob_host_standalone.js
// Verifies standalone cool-blob-host (without cool-service-lighter), ICCCM manager selection
// rules for XBLOB_X_SERVER_LOCAL_BLOB_HOST, XBLOB_NUMA_TOPOLOGY on routerWin, and XBlob CRUD.
const assert = require('assert');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const x11 = require('../x11-promises/x11-promises');
const xintent = require('../x11-promises/xintent');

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

async function waitFor(fn, timeoutMs = 6000, label = 'condition') {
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
  const laptopSock = path.join(os.tmpdir(), `test-standalone-laptop-${process.pid}.sock`);
  const remoteSock = path.join(os.tmpdir(), `test-standalone-remote-${process.pid}.sock`);

  try {
    console.log('[1] Starting xbus-daemon...');
    spawnProc('xbus-daemon/index.js');
    const routerWin = await waitFor(() => xintent.connectToRouter(X, root, 0), 5000, 'routerWin');

    // Verify xbus-daemon does NOT squat on XBLOB_X_SERVER_LOCAL_BLOB_HOST
    const masterAtom = await X.InternAtom(false, 'XBLOB_X_SERVER_LOCAL_BLOB_HOST');
    const ownerBefore = await X.GetSelectionOwner(masterAtom);
    assert.strictEqual(ownerBefore, 0, 'xbus-daemon should not squat on XBLOB_X_SERVER_LOCAL_BLOB_HOST');
    console.log('  -> Verified xbus-daemon does not squat on XBLOB_X_SERVER_LOCAL_BLOB_HOST');

    console.log('[2] Starting standalone cool-blob-host (local master)...');
    spawnProc('cool-blob-host/index.js', {
      XBLOB_HOSTNAME: 'standalone-laptop',
      XBLOB_SOCKET_PATH: laptopSock,
      MATCHBOX_X_SERVER_LOCAL: '1',
    });

    const laptopAtom = await X.InternAtom(false, 'XBLOB_HOST_standalone-laptop');
    const laptopHostWin = await waitFor(() => X.GetSelectionOwner(laptopAtom), 5000, 'XBLOB_HOST_standalone-laptop');
    const masterOwner = await waitFor(() => X.GetSelectionOwner(masterAtom), 5000, 'XBLOB_X_SERVER_LOCAL_BLOB_HOST');
    assert.strictEqual(masterOwner, laptopHostWin, 'Local cool-blob-host should own XBLOB_X_SERVER_LOCAL_BLOB_HOST');

    console.log('[3] Starting secondary remote cool-blob-host (MATCHBOX_X_SERVER_LOCAL=0)...');
    spawnProc('cool-blob-host/index.js', {
      XBLOB_HOSTNAME: 'standalone-desktop',
      XBLOB_SOCKET_PATH: remoteSock,
      MATCHBOX_X_SERVER_LOCAL: '0',
    });

    const remoteAtom = await X.InternAtom(false, 'XBLOB_HOST_standalone-desktop');
    const remoteHostWin = await waitFor(() => X.GetSelectionOwner(remoteAtom), 5000, 'XBLOB_HOST_standalone-desktop');
    assert.notStrictEqual(remoteHostWin, laptopHostWin);

    // ICCCM check: remote host must NOT steal XBLOB_X_SERVER_LOCAL_BLOB_HOST
    const masterOwnerAfter = await X.GetSelectionOwner(masterAtom);
    assert.strictEqual(masterOwnerAfter, laptopHostWin, 'Remote host must not steal XBLOB_X_SERVER_LOCAL_BLOB_HOST');
    console.log('  -> Verified ICCCM manager selection preserved XBLOB_X_SERVER_LOCAL_BLOB_HOST');

    console.log('[4] Verifying XBLOB_NUMA_TOPOLOGY property on routerWin...');
    const topoAtom = await X.InternAtom(false, 'XBLOB_NUMA_TOPOLOGY');
    const topo = await waitFor(async () => {
      const prop = await X.GetProperty(0, routerWin, topoAtom, 0, 0, 65536);
      if (!prop || !prop.data || prop.data.length === 0) return null;
      const parsed = JSON.parse(prop.data.toString('utf8'));
      const names = parsed.nodes.map((n) => n.hostName);
      if (names.includes('standalone-laptop') && names.includes('standalone-desktop')) {
        return parsed;
      }
      return null;
    }, 5000, 'XBLOB_NUMA_TOPOLOGY with both hosts');
    assert(topo.nodes.length >= 2, 'Expected at least 2 nodes in XBLOB_NUMA_TOPOLOGY');
    console.log('  -> XBLOB_NUMA_TOPOLOGY nodes:', topo.nodes.map((n) => `${n.hostName}(${n.hostWinHex})`).join(', '));

    console.log('[5] Testing XBlobCreate / XBlobRead / XBLOB_QUERY_BLOB_V0 / XBlobUnlink...');
    process.env.XBLOB_HOSTNAME = 'standalone-laptop';
    const clientWin = await xintent.createClientWindow(X, root, 'standalone-test-client');
    const blobId = await xintent.XBlobCreate(X, routerWin, clientWin, {
      xblobType: 'Blob',
      type: 'text/plain',
      _dataType: 'text',
      data: 'hello from standalone cool-blob-host',
    });
    assert(blobId > 0, 'Expected valid blobId');

    const readBack = await xintent.XBlobRead(X, routerWin, blobId, null, null, clientWin, 'test');
    assert.strictEqual(readBack.data, 'hello from standalone cool-blob-host');

    // Verify XBLOB_QUERY_BLOB_V0 reports laptopHostWin (not lighterWin)
    const queryAtom = await X.InternAtom(false, 'XBLOB_QUERY_BLOB_V0');
    const respAtom = await X.InternAtom(false, 'XBLOB_QUERY_BLOB_RESPONSE_V0');
    const cookie = crypto.randomBytes(4).readUInt32LE(0);
    const evBuf = xintent.buildClientMessageBuffer(routerWin, queryAtom, [clientWin, blobId, cookie]);
    const resp = await X.seekResponsePacket(
      (ev) => ev && ev.type === 33 && ev.message_type === respAtom && ev.data && (ev.data[2] >>> 0) === (cookie >>> 0),
      5000
    ).SendEvent(routerWin, false, 0, evBuf);
    assert.strictEqual(resp.data[3] >>> 0, laptopHostWin, 'Blob host in xbus-daemon must be laptopHostWin');

    await xintent.XBlobUnlink(X, routerWin, clientWin, blobId);
    console.log('  -> PASS: standalone cool-blob-host CRUD + query verified');
  } finally {
    cleanup();
    try { fs.unlinkSync(laptopSock); } catch (_) {}
    try { fs.unlinkSync(remoteSock); } catch (_) {}
  }
}

main()
  .then(() => {
    console.log('\n✅ [PASSED] test_cool_blob_host_standalone.js');
    process.exit(0);
  })
  .catch((err) => {
    console.error('\n❌ [FAILED] test_cool_blob_host_standalone.js:', err);
    cleanup();
    process.exit(1);
  });
