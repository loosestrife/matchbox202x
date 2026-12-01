// x11-prop-transport.js — ICCCM INCR-style chunked X11 window-property fallback transport for XBlobs
const fs = require('fs');
const x11 = require('../x11-promises/x11-promises');
const xintent = require('../x11-promises/xintent');
const { logger } = require('./xblob-globals');

const DEFAULT_CHUNK_SIZE = 128 * 1024; // 128 KiB per ChangeProperty (safely under X11 request size limits)
const SLOT_COUNT = 32;
let nextSlotIdx = 0;
const slotAtoms = [];

async function acquireTransferAtom(X) {
  const idx = nextSlotIdx++ % SLOT_COUNT;
  if (!slotAtoms[idx]) {
    slotAtoms[idx] = await X.InternAtom(false, `XBLOB_XFER_SLOT_${idx}`);
  }
  return slotAtoms[idx];
}

function serializeBlobForX11(blobData) {
  const meta = {
    type: blobData.type || 'application/octet-stream',
    xblobType: blobData.xblobType || 'Blob',
    name: blobData.name,
    _dataType: blobData._dataType,
    contentEncoding: blobData.contentEncoding,
    size: blobData.size,
  };

  let rawBuf = null;
  if (blobData.openedFd !== undefined && blobData.openedFd !== null) {
    try {
      fs.lseekSync(blobData.openedFd, 0, 0);
    } catch (_) {}
    rawBuf = fs.readFileSync(`/proc/self/fd/${blobData.openedFd}`);
    meta._dataType = 'binary';
    meta.contentEncoding = 'identity';
    meta.size = rawBuf.length;
  } else if (Buffer.isBuffer(blobData.data)) {
    rawBuf = blobData.data;
    meta._dataType = 'binary';
    meta.size = rawBuf.length;
  } else if (typeof blobData.data === 'string') {
    if (blobData._dataType === 'base64') {
      rawBuf = Buffer.from(blobData.data, 'base64');
    } else {
      rawBuf = Buffer.from(blobData.data, 'utf8');
    }
    meta.size = rawBuf.length;
  } else if (blobData.data !== undefined && blobData.data !== null) {
    rawBuf = Buffer.from(JSON.stringify(blobData.data), 'utf8');
    meta._dataType = meta._dataType || 'json';
    meta.size = rawBuf.length;
  } else {
    rawBuf = Buffer.alloc(0);
    meta.size = 0;
  }

  return Buffer.from(
    JSON.stringify({
      meta,
      dataBase64: rawBuf.toString('base64'),
    }),
    'utf8'
  );
}

function deserializeBlobFromX11(buf) {
  const parsed = JSON.parse(buf.toString('utf8'));
  const meta = parsed.meta || {};
  const rawBuf = Buffer.from(parsed.dataBase64 || '', 'base64');

  const blobData = {
    type: meta.type || 'application/octet-stream',
    xblobType: meta.xblobType || 'Blob',
    size: rawBuf.length,
  };
  if (meta.name) blobData.name = meta.name;

  if (meta._dataType === 'json' || (blobData.type && blobData.type.includes('application/json'))) {
    try {
      blobData.data = JSON.parse(rawBuf.toString('utf8'));
      blobData._dataType = 'json';
      blobData.contentEncoding = 'identity';
      return blobData;
    } catch (_) {}
  }

  if (meta._dataType === 'text' || (blobData.type && blobData.type.startsWith('text/'))) {
    blobData.data = rawBuf.toString('utf8');
    blobData._dataType = 'text';
    blobData.contentEncoding = 'identity';
    return blobData;
  }

  if (meta._dataType === 'base64') {
    blobData.data = rawBuf.toString('base64');
    blobData._dataType = 'base64';
    blobData.contentEncoding = 'base64';
    return blobData;
  }

  blobData.data = rawBuf;
  blobData._dataType = 'binary';
  blobData.contentEncoding = 'identity';
  return blobData;
}

function waitForPropertyDelete(rawX, targetWin, propAtom, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      rawX.removeListener('event', onEv);
      reject(new Error(`Timed out waiting for PropertyDelete ack on 0x${targetWin.toString(16)}`));
    }, timeoutMs);

    const onEv = (ev) => {
      if (ev.name === 'PropertyNotify' && ev.wid === targetWin && ev.atom === propAtom && ev.state === 1) {
        clearTimeout(timer);
        rawX.removeListener('event', onEv);
        resolve();
      }
    };
    rawX.on('event', onEv);
  });
}

async function handleX11FetchRequest({ X, rawX, ev, lookupOrFetchBlob }) {
  const [requesterWin, blobId, xferAtom, reqChunkSize] = ev.data;
  if (!requesterWin || !blobId || !xferAtom) return;

  const chunkSize = Math.min(Math.max(reqChunkSize || DEFAULT_CHUNK_SIZE, 4096), DEFAULT_CHUNK_SIZE);
  const stringAtom = xintent.atoms.STRING || X.atoms?.STRING || 31;

  try {
    const blobData = await lookupOrFetchBlob(blobId);
    if (!blobData) {
      // Send empty EOF immediately to unblock requester
      X.ChangeProperty(0, requesterWin, xferAtom, stringAtom, 8, Buffer.alloc(0));
      return;
    }

    try {
      X.ChangeWindowAttributes(requesterWin, { eventMask: x11.eventMask.PropertyChange });
    } catch (_) {}

    const payloadBuf = serializeBlobForX11(blobData);
    logger.info(
      `[x11-prop-transport] Sending blob 0x${blobId.toString(16)} (${payloadBuf.length} bytes) to 0x${requesterWin.toString(16)} in ${chunkSize}-byte chunks`
    );

    for (let offset = 0; offset < payloadBuf.length; offset += chunkSize) {
      const chunk = payloadBuf.subarray(offset, Math.min(offset + chunkSize, payloadBuf.length));
      const ackPromise = waitForPropertyDelete(rawX, requesterWin, xferAtom, 15000);
      X.ChangeProperty(0, requesterWin, xferAtom, stringAtom, 8, chunk);
      await ackPromise;
    }

    // Signal EOF with 0-byte property
    X.ChangeProperty(0, requesterWin, xferAtom, stringAtom, 8, Buffer.alloc(0));
  } catch (err) {
    logger.error(`[x11-prop-transport] Failed serving blob 0x${blobId.toString(16)}: ${err.message}`);
    try {
      X.ChangeProperty(0, requesterWin, xferAtom, stringAtom, 8, Buffer.alloc(0));
    } catch (_) {}
  }
}

async function fetchBlobViaX11Property({
  X,
  rawX,
  blobHostWin,
  providerHostWin,
  blobId,
  chunkSize = DEFAULT_CHUNK_SIZE,
  timeoutMs = 30000,
}) {
  const xferAtom = await acquireTransferAtom(X);
  const fetchReqAtom = xintent.atoms.XBLOB_X11_FETCH_REQ_V0 || (await X.InternAtom(false, 'XBLOB_X11_FETCH_REQ_V0'));
  if (fetchReqAtom) xintent.atoms.XBLOB_X11_FETCH_REQ_V0 = fetchReqAtom;

  return await new Promise((resolve, reject) => {
    const chunks = [];
    let settled = false;
    let chain = Promise.resolve();

    const finish = (err, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      rawX.removeListener('event', onEv);
      if (err) reject(err);
      else resolve(result);
    };

    const timer = setTimeout(() => {
      finish(new Error(`X11 property fetch timed out for blob 0x${blobId.toString(16)} from 0x${providerHostWin.toString(16)}`));
    }, timeoutMs);

    const onEv = (ev) => {
      if (ev.name !== 'PropertyNotify' || ev.wid !== blobHostWin || ev.atom !== xferAtom || ev.state !== 0) {
        return;
      }
      chain = chain.then(async () => {
        if (settled) return;
        try {
          // delete=1 removes property and sends PropertyDelete ack back to provider
          const prop = await X.GetProperty(1, blobHostWin, xferAtom, 0, 0, Math.ceil(chunkSize / 4) + 64);
          const data = prop && prop.data ? Buffer.from(prop.data) : Buffer.alloc(0);
          if (data.length === 0) {
            if (chunks.length === 0) {
              return finish(new Error(`Remote host 0x${providerHostWin.toString(16)} did not have blob 0x${blobId.toString(16)}`));
            }
            const fullBuf = Buffer.concat(chunks);
            return finish(null, deserializeBlobFromX11(fullBuf));
          }
          chunks.push(data);
        } catch (err) {
          finish(err);
        }
      });
    };

    rawX.on('event', onEv);

    xintent
      .XClientMessage(X, providerHostWin, fetchReqAtom, [blobHostWin, blobId >>> 0, xferAtom >>> 0, chunkSize >>> 0])
      .catch((err) => finish(err));
  });
}

module.exports = {
  DEFAULT_CHUNK_SIZE,
  handleX11FetchRequest,
  fetchBlobViaX11Property,
  serializeBlobForX11,
  deserializeBlobFromX11,
};
