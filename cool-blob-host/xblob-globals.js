// xblob-globals.js for cool-blob-host
const crypto = require('crypto');
const fs = require('fs');
const xintent = require('../x11-promises/xintent');
const { Logger } = require('../server-tools');

const logger = new Logger({ module: 'cool-blob-host' });

/**
 * Global registry map storing all in-memory XBlob objects managed by cool-blob-host.
 * Keyed by numeric blob ID, string blob ID, and hex string blob ID (e.g. 256, '256', '0x100').
 */
const hostBlobs = new Map();

/**
 * Map of peer host window ID -> direct local Unix socket path (e.g. SSH ControlMaster -L/-R forward).
 */
const peerSockets = new Map();

const parseBlobId = (str) => {
  if (str === null || str === undefined) return null;
  if (typeof str === 'number') return str;
  if (typeof str === 'string') {
    const s = str.trim();
    if (s.startsWith('0x') || s.startsWith('0X')) {
      const parsed = parseInt(s, 16);
      return isNaN(parsed) ? null : parsed;
    }
    const parsed = parseInt(s, 10);
    return isNaN(parsed) ? null : parsed;
  }
  return null;
};

const toHexBlobId = (id) => {
  if (id === null || id === undefined) return null;
  const num =
    typeof id === 'number'
      ? id
      : typeof id === 'string' && (id.startsWith('0x') || id.startsWith('0X'))
        ? parseInt(id, 16)
        : Number(id);
  if (isNaN(num)) return id;
  return `0x${num.toString(16)}`;
};

let nextHostBlobSlot = 1;
const allocateHostBlobId = async (blobData = {}, initialHardLinker = null, X = null, blobHostWin = 0) => {
  try {
    let typeAtom = 0;
    if (blobData && typeof blobData === 'object') {
      const mimeType = blobData.type || (blobData._dataType === 'json' ? 'application/json' : 'text/plain');
      if (mimeType && X) {
        typeAtom = xintent.atoms[mimeType] || (await X.InternAtom(false, mimeType));
        if (typeAtom) xintent.atoms[mimeType] = typeAtom;
      }
    }

    if (X && blobHostWin && xintent.routerWin) {
      const cookie = crypto.randomBytes(4).readUInt32LE(0);
      const evBuf = xintent.buildClientMessageBuffer(xintent.routerWin, xintent.atoms.XBLOB_CREATE_V0, [
        blobHostWin,
        cookie,
        typeAtom || 0,
        initialHardLinker || 0,
      ]);
      const responseEv = await X.seekResponsePacket(
        (ev) =>
          ev &&
          ev.type === 33 &&
          ev.message_type === xintent.atoms.XBLOB_CREATE_RESPONSE_V0 &&
          ev.data &&
          (ev.data[2] >>> 0) === (cookie >>> 0),
        5000
      ).SendEvent(
        xintent.routerWin,
        false,
        xintent.x11 && xintent.x11.eventMask ? xintent.x11.eventMask.NoEventMask : 0,
        evBuf
      );

      if (responseEv && responseEv.data && responseEv.data[1]) {
        return responseEv.data[1];
      }
    }
  } catch (err) {
    logger.warn(`allocateHostBlobId XBLOB_CREATE_V0 failed, falling back to local slot: ${err.message}`);
  }

  return nextHostBlobSlot++;
};

const xblobDestructor = async (message, X = null, blobHostWin = 0) => {
  const blob = message.blob;
  const numBlob = parseBlobId(blob);
  const blobData = hostBlobs.get(blob) || (numBlob !== null ? hostBlobs.get(numBlob) : null);
  hostBlobs.delete(blob);
  if (numBlob !== null) {
    hostBlobs.delete(numBlob);
    hostBlobs.delete(`0x${numBlob.toString(16)}`);
    hostBlobs.delete(String(numBlob));
  }
  let stillReferenced = false;
  if (blobData) {
    for (const v of hostBlobs.values()) {
      if (v === blobData) {
        stillReferenced = true;
        break;
      }
    }
  }
  if (blobData && !stillReferenced) {
    if (blobData.streamCompletedPromise && !blobData.streamCompleted) {
      try {
        await blobData.streamCompletedPromise;
      } catch (_) {}
    }
    if (blobData.pipeWriteFd !== undefined && blobData.pipeWriteFd !== null) {
      try {
        fs.closeSync(blobData.pipeWriteFd);
      } catch (_) {}
    }
    if (blobData.openedFd !== undefined && blobData.openedFd !== null) {
      try {
        fs.closeSync(blobData.openedFd);
      } catch (_) {}
    }
    if (blobData.storagePath) {
      try {
        fs.unlinkSync(blobData.storagePath);
      } catch (_) {}
    }
  }
  if (X && blobHostWin && xintent.routerWin) {
    xintent.XBlobSoftUnlink(X, xintent.routerWin, blobHostWin, blob);
  }
};

module.exports = {
  logger,
  hostBlobs,
  peerSockets,
  parseBlobId,
  toHexBlobId,
  allocateHostBlobId,
  xblobDestructor,
};
