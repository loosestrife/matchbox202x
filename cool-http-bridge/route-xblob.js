const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const xintent = require('../x11-promises/xintent');
const { Logger } = require('../server-tools');
const serverGlobals = require('./server-globals');

const logger = new Logger({ module: 'route-xblob' });

const parseBlobId = (id) => {
  if (id === null || id === undefined) return NaN;
  if (typeof id === 'number') return id;
  if (typeof id === 'string') {
    const trimmed = id.trim();
    if (trimmed.startsWith('0x') || trimmed.startsWith('0X')) {
      return parseInt(trimmed, 16);
    }
    const num = Number(trimmed);
    return !isNaN(num) ? num : parseInt(trimmed, 16);
  }
  return NaN;
};

const toHexBlobId = (id) => {
  if (id === null || id === undefined) return null;
  const num = parseBlobId(id);
  return isNaN(num) ? id : `0x${num.toString(16)}`;
};

function createTempFdForBuffer(req, bodyBuf) {
  const blobDir = '/tmp/xintent_blobs';
  if (!fs.existsSync(blobDir)) fs.mkdirSync(blobDir, { recursive: true });
  const fileName = req.headers['content-disposition']?.match(/filename="?([^";]+)"?/)?.[1] || `blob_${Date.now()}`;
  const tempPath = path.join(blobDir, `${Date.now()}_${crypto.randomBytes(4).toString('hex')}_${path.basename(fileName)}`);
  const fd = fs.openSync(tempPath, 'w+');
  fs.writeSync(fd, bodyBuf);
  try { fs.unlinkSync(tempPath); } catch (_) {}
  return `/proc/${process.pid}/fd/${fd}`;
}

function extractRawUploadEncodingAndData(req) {
  const transferEnc = (req.headers['content-encoding'] || req.headers['content-transfer-encoding'] || '').toLowerCase();
  if (transferEnc.includes('fd-rights') || transferEnc.includes('base64')) {
    const dataType = transferEnc.includes('fd-rights') ? 'fd-rights' : 'base64';
    const dataVal = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body);
    return { dataType, dataVal, contentEncoding: dataType };
  }
  if (Buffer.isBuffer(req.body)) {
    return {
      dataType: 'fd-rights',
      dataVal: createTempFdForBuffer(req, req.body),
      contentEncoding: 'fd-rights',
    };
  }
  const dataVal = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
  return { dataType: 'text', dataVal, contentEncoding: null };
}

function parseBlobCreatePayload(req) {
  if (typeof req.body === 'string' && (req.body.includes('Content-Type:') || req.body.includes('X-XBlob-Type:'))) {
    return xintent.parseXBlobAtRest(req.body);
  }
  const contentType = req.headers['content-type'];
  if (!contentType || contentType.includes('application/json')) {
    return req.body || {};
  }

  const { dataType, dataVal, contentEncoding } = extractRawUploadEncodingAndData(req);
  const contentLen = req.headers['content-length'];
  const computedSize = Buffer.isBuffer(dataVal) ? dataVal.length : Buffer.byteLength(String(dataVal), 'utf8');

  return {
    xblobType: req.headers['x-xblob-type'] || 'Blob',
    type: contentType,
    size: contentLen ? parseInt(contentLen, 10) : computedSize,
    name: req.headers['content-disposition']?.match(/filename="?([^";]+)"?/)?.[1] || null,
    _dataType: dataType,
    contentEncoding,
    data: dataVal,
  };
}

function wantsRawHttpBlobResponse(req) {
  if (req.body?.json) return false;
  if (req.method === 'GET' || req.query?.format === 'http') return true;
  const acceptHeader = req.headers['accept'] || '';
  const rawTypes = ['*/*', 'audio/', 'image/', 'text/', 'application/octet-stream'];
  return rawTypes.some((t) => acceptHeader.includes(t));
}

function formatContentDisposition(disposition, rawName) {
  const asciiFallback = String(rawName)
    .replace(/[\r\n"\\]/g, '_')
    .replace(/[^\x20-\x7E]/g, '_');
  const encodedUtf8 = encodeURIComponent(String(rawName));
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`;
}

function tryPipeFdStream(res, blobData, mimeType, isStream, hexBlobId, senderWin = 0) {
  const bodyPayload = blobData.data !== undefined ? blobData.data : blobData;
  const isNumericFd = typeof bodyPayload === 'number' && bodyPayload >= 0;
  const fdPath = typeof bodyPayload === 'string' ? bodyPayload.trim() : null;
  if (!isNumericFd && (!fdPath || (!fdPath.startsWith('/proc/') && !fdPath.startsWith('/dev/')))) {
    return false;
  }
  const headers = {
    'Content-Type': mimeType,
    'X-XBlob-Type': blobData.xblobType || 'ReadableStream',
    'X-Blob-Id': hexBlobId,
    'Accept-Encoding': 'identity, base64, fd-rights',
    'Cache-Control': 'no-cache, no-store, must-revalidate, no-transform',
    'Matchbox-Bridge': '1.0',
  };
  if (blobData.name) headers['Content-Disposition'] = formatContentDisposition('attachment', blobData.name);
  if (!isStream && blobData.size !== undefined) headers['Content-Length'] = blobData.size;
  res.writeHead(200, headers);
  const readStream = isNumericFd
    ? fs.createReadStream(null, { fd: bodyPayload, autoClose: true })
    : fs.createReadStream(fdPath);
  if (senderWin) {
    serverGlobals.registerCardStream(senderWin, readStream, res);
  }
  res.on('close', () => {
    try { readStream.destroy(); } catch (_) {}
  });
  readStream.pipe(res);
  return true;
}

function convertBlobPayloadToBuffer(blobData) {
  const bodyPayload = blobData.data !== undefined ? blobData.data : blobData;
  if (Buffer.isBuffer(bodyPayload)) return bodyPayload;
  if (typeof bodyPayload === 'string') {
    if (blobData._dataType === 'base64' || blobData.contentEncoding === 'base64') {
      try {
        return Buffer.from(bodyPayload, 'base64');
      } catch (_) {
        return Buffer.from(bodyPayload, 'utf8');
      }
    }
    return Buffer.from(bodyPayload, 'utf8');
  }
  if (typeof bodyPayload === 'object') return Buffer.from(JSON.stringify(bodyPayload), 'utf8');
  return Buffer.from(String(bodyPayload), 'utf8');
}

function sendRawHttpBlob(req, res, blobData, hexBlobId, senderWin = 0) {
  const mimeType = blobData.type || (blobData._dataType === 'json' ? 'application/json' : 'application/octet-stream');
  const dataType = blobData._dataType || (mimeType.includes('application/json') ? 'json' : 'binary');
  const isStream =
    blobData.xblobType === 'BufferedReadableStream' ||
    blobData.xblobType === 'ReadableStream' ||
    blobData.xblobType === 'MediaStream' ||
    req.headers['x-xblob-type'] === 'BufferedReadableStream' ||
    req.headers['x-xblob-type'] === 'ReadableStream';

  if (tryPipeFdStream(res, blobData, mimeType, isStream, hexBlobId, senderWin)) {
    return;
  }

  const bodyBuf = convertBlobPayloadToBuffer(blobData);
  res.setHeader('Content-Type', mimeType);
  if (!isStream) {
    res.setHeader('Content-Length', blobData.size !== undefined ? blobData.size : bodyBuf.length);
  }
  if (dataType === 'fd-rights') {
    res.setHeader('Content-Encoding', 'fd-rights');
  }
  if (blobData.name) {
    res.setHeader('Content-Disposition', formatContentDisposition('attachment', blobData.name));
  } else if (!mimeType.includes('application/json')) {
    res.setHeader('Content-Disposition', 'inline');
  }
  res.setHeader('X-XBlob-Type', blobData.xblobType || 'Blob');
  return res.status(200).send(bodyBuf);
}

module.exports = ({ X, clientWin }) => {
  const routerWin = () => xintent.routerWin;

  const resolveSenderWin = (req) => {
    const rawHeader = req.headers?.['x-card-window'] || req.body?.cardWin || req.query?.cardWin;
    const parsed = parseBlobId(rawHeader);
    return !isNaN(parsed) && parsed > 0 ? (parsed >>> 0) : clientWin;
  };

  const resolveLocalBlobId = (senderWin, rawId) => {
    const parsed = parseBlobId(rawId);
    if (isNaN(parsed)) return NaN;
    return parseBlobId(serverGlobals.translateCardBlobToLocal(senderWin, parsed));
  };

  const routeXBlobCreate = async (req, res) => {
    const senderWin = resolveSenderWin(req);
    const blobData = parseBlobCreatePayload(req);
    const originHost = req.headers?.['x-origin-host'];
    const originBlobId = req.headers?.['x-origin-blob-id'];
    if (originHost || originBlobId) {
      logger.info(`PUT/POST /xblob bridged from origin ${originHost || 'unknown'}:${originBlobId || 'unknown'}`);
    }
    const rawBlob = req.params?.blobId;
    const targetBlob = rawBlob ? resolveLocalBlobId(senderWin, rawBlob) : null;

    let blobId = targetBlob;
    if (targetBlob) {
      await xintent.XBlobWrite(X, routerWin(), senderWin, targetBlob, blobData);
    } else {
      blobId = await xintent.XBlobCreate(X, routerWin(), senderWin, blobData);
    }

    const hexBlobId = toHexBlobId(rawBlob ? parseBlobId(rawBlob) : blobId);
    const fileNameStr = blobData.name ? ` "${blobData.name}"` : '';
    const sizeStr = blobData.size ? `${blobData.size.toLocaleString()} bytes` : '0 bytes';
    logger.info(`Finished receiving XBlob upload${fileNameStr} -> created blob ${hexBlobId} (${blobData.type || 'unknown type'}, ${sizeStr})`);

    res.setHeader('Matchbox-Bridge', '1.0');
    res.setHeader('Accept-Encoding', 'identity, base64, fd-rights');
    res.setHeader('X-Blob-Id', hexBlobId);
    if (blobData._dataType === 'fd-rights' || blobData.contentEncoding === 'fd-rights') {
      res.setHeader('Content-Encoding', 'fd-rights');
    }
    const statusCode = req.method === 'PUT' && !targetBlob ? 201 : 200;
    res.status(statusCode).json({ status: 'ok', blobId: hexBlobId, blob: hexBlobId, contentEncoding: blobData.contentEncoding || 'identity' });
  };

  const routeXBlobRead = async (req, res) => {
    const senderWin = resolveSenderWin(req);
    const rawId = req.body?.blobId || req.body?.blob || req.params?.blobId;
    const targetBlob = resolveLocalBlobId(senderWin, rawId);
    const hexBlobId = toHexBlobId(parseBlobId(rawId) || targetBlob);
    const userAgent = req.headers['user-agent'] || 'unknown';
    logger.info(`GET/POST /xblob/XBlobRead blob=${targetBlob} (requested=${rawId}) from User-Agent "${userAgent}"`);
    try {
      const blobData = await xintent.XBlobRead(
        X,
        routerWin(),
        targetBlob,
        null,
        null,
        senderWin,
        'cool-http-bridge',
        { acceptReadableStream: true }
      );
      res.setHeader('Matchbox-Bridge', '1.0');
      res.setHeader('X-Blob-Id', hexBlobId);
      res.setHeader('Accept-Encoding', 'identity, base64, fd-rights');

      if (wantsRawHttpBlobResponse(req)) {
        return sendRawHttpBlob(req, res, blobData, hexBlobId, senderWin);
      }
      res.status(200).json({ status: 'ok', blobId: hexBlobId, blob: blobData });
    } catch (err) {
      res.status(404).json({ status: 'error', message: err.message });
    }
  };

  const routeXBlobTransfer = async (req, res) => {
    const senderWin = resolveSenderWin(req);
    const { blobId, blob, grantee } = req.body || {};
    const rawId = req.params?.blobId || blobId || blob;
    const targetBlob = resolveLocalBlobId(senderWin, rawId);
    const hexBlobId = toHexBlobId(parseBlobId(rawId) || targetBlob);
    const granteeWin = parseBlobId(grantee) || Number(grantee || routerWin());
    logger.info(`${req.method} ${req.path} blob=${targetBlob} sender=${xintent.widString(senderWin)} grantee=${granteeWin}`);
    if (isNaN(targetBlob)) {
      res.setHeader('Matchbox-Bridge', '1.0');
      return res.status(400).json({ status: 'error', message: 'Invalid blobId' });
    }
    await xintent.XBlobTransfer(X, routerWin(), senderWin, targetBlob, granteeWin);
    res.setHeader('Matchbox-Bridge', '1.0');
    res.setHeader('X-Blob-Id', hexBlobId);
    res.status(200).json({ status: 'ok', blobId: hexBlobId });
  };

  const routeXBlobGrant = async (req, res) => {
    const senderWin = resolveSenderWin(req);
    const { blobId, blob, grantee } = req.body || {};
    const rawId = req.params?.blobId || blobId || blob;
    const targetBlob = resolveLocalBlobId(senderWin, rawId);
    const hexBlobId = toHexBlobId(parseBlobId(rawId) || targetBlob);
    const granteeWin = parseBlobId(grantee) || Number(grantee || routerWin());
    logger.info(`${req.method} ${req.path} blob=${targetBlob} sender=${xintent.widString(senderWin)} grantee=${granteeWin}`);
    if (isNaN(targetBlob)) {
      res.setHeader('Matchbox-Bridge', '1.0');
      return res.status(400).json({ status: 'error', message: 'Invalid blobId' });
    }
    await xintent.XBlobGrant(X, routerWin(), senderWin, targetBlob, granteeWin);
    res.setHeader('Matchbox-Bridge', '1.0');
    res.setHeader('X-Blob-Id', hexBlobId);
    res.status(200).json({ status: 'ok', blobId: hexBlobId });
  };

  const routeXBlobUnlink = async (req, res) => {
    const senderWin = resolveSenderWin(req);
    const { blobId, blob } = req.body || {};
    const rawId = req.params?.blobId || blobId || blob;
    const targetBlob = resolveLocalBlobId(senderWin, rawId);
    const hexBlobId = toHexBlobId(parseBlobId(rawId) || targetBlob);
    logger.info(`${req.method} ${req.path} blob=${targetBlob} sender=${xintent.widString(senderWin)}`);
    if (isNaN(targetBlob)) {
      res.setHeader('Matchbox-Bridge', '1.0');
      return res.status(400).json({ status: 'error', message: 'Invalid blobId' });
    }
    await xintent.XBlobUnlink(X, routerWin(), senderWin, targetBlob);
    res.setHeader('Matchbox-Bridge', '1.0');
    res.setHeader('X-Blob-Id', hexBlobId);
    res.status(200).json({ status: 'ok', blobId: hexBlobId });
  };

  const routeXBlobSoftLink = async (req, res) => {
    const senderWin = resolveSenderWin(req);
    const { blobId, blob, grantee } = req.body || {};
    const rawId = req.params?.blobId || blobId || blob;
    const targetBlob = resolveLocalBlobId(senderWin, rawId);
    const hexBlobId = toHexBlobId(parseBlobId(rawId) || targetBlob);
    const linkWin = parseBlobId(grantee) || senderWin;
    logger.info(`${req.method} ${req.path} blob=${targetBlob} softLinker=${xintent.widString(linkWin)}`);
    if (isNaN(targetBlob)) {
      res.setHeader('Matchbox-Bridge', '1.0');
      return res.status(400).json({ status: 'error', message: 'Invalid blobId' });
    }
    await xintent.XBlobSoftLink(X, routerWin(), linkWin, targetBlob);
    res.setHeader('Matchbox-Bridge', '1.0');
    res.setHeader('X-Blob-Id', hexBlobId);
    res.status(200).json({ status: 'ok', blobId: hexBlobId });
  };

  const routeXBlobSoftUnlink = async (req, res) => {
    const senderWin = resolveSenderWin(req);
    const { blobId, blob, grantee } = req.body || {};
    const rawId = req.params?.blobId || blobId || blob;
    const targetBlob = resolveLocalBlobId(senderWin, rawId);
    const hexBlobId = toHexBlobId(parseBlobId(rawId) || targetBlob);
    const linkWin = parseBlobId(grantee) || senderWin;
    logger.info(`${req.method} ${req.path} blob=${targetBlob} softUnlinker=${xintent.widString(linkWin)}`);
    if (isNaN(targetBlob)) {
      res.setHeader('Matchbox-Bridge', '1.0');
      return res.status(400).json({ status: 'error', message: 'Invalid blobId' });
    }
    await xintent.XBlobSoftUnlink(X, routerWin(), linkWin, targetBlob);
    res.setHeader('Matchbox-Bridge', '1.0');
    res.setHeader('X-Blob-Id', hexBlobId);
    res.status(200).json({ status: 'ok', blobId: hexBlobId });
  };

  const routeXBlobAnnounceHost = async (req, res) => {
    const senderWin = resolveSenderWin(req);
    const { blobId, blob, host } = req.body || {};
    const rawId = req.params?.blobId || blobId || blob;
    const targetBlob = resolveLocalBlobId(senderWin, rawId);
    const hexBlobId = toHexBlobId(parseBlobId(rawId) || targetBlob);
    const hostWin = Number(host || senderWin);
    logger.info(`${req.method} ${req.path} blob=${targetBlob} host=${hostWin}`);
    if (isNaN(targetBlob)) {
      res.setHeader('Matchbox-Bridge', '1.0');
      return res.status(400).json({ status: 'error', message: 'Invalid blobId' });
    }
    await xintent.XBlobAnnounceHost(X, routerWin(), senderWin, targetBlob, hostWin);
    res.setHeader('Matchbox-Bridge', '1.0');
    res.setHeader('X-Blob-Id', hexBlobId);
    res.status(200).json({ status: 'ok', blobId: hexBlobId });
  };

  const routeXBlobBroadcast = async (req, res) => {
    const senderWin = resolveSenderWin(req);
    const { blobId, blob, host, version } = req.body || {};
    const rawId = req.params?.blobId || blobId || blob;
    const targetBlob = resolveLocalBlobId(senderWin, rawId);
    const hexBlobId = toHexBlobId(parseBlobId(rawId) || targetBlob);
    logger.info(`${req.method} ${req.path} blob=${targetBlob} version=${version}`);
    if (isNaN(targetBlob)) {
      res.setHeader('Matchbox-Bridge', '1.0');
      return res.status(400).json({ status: 'error', message: 'Invalid blobId' });
    }
    await xintent.XBlobBroadcast(X, routerWin(), senderWin, targetBlob, host, version);
    res.setHeader('Matchbox-Bridge', '1.0');
    res.setHeader('Accept-Encoding', 'identity, base64, fd-rights');
    res.setHeader('X-Blob-Id', hexBlobId);
    res.status(200).json({ status: 'ok', blobId: hexBlobId, blob: hexBlobId });
  };

  const routeXBlobPull = async (req, res) => {
    const { sourceHost, sourceBridgeUrl, sourceBlobId } = req.body || {};
    logger.info(
      `POST /xblob/pull requested for ${sourceHost || 'unknown'}:${sourceBlobId || 'unknown'} (${sourceBridgeUrl || 'no-url'}) -> returning 501 (push fallback)`
    );
    res.setHeader('Matchbox-Bridge', '1.0');
    return res.status(501).json({
      status: 'not_implemented',
      message: 'Direct bridge-to-bridge pull not enabled on this bridge; fall back to streaming PUT /xblob.',
    });
  };

  return {
    routeXBlobCreate,
    routeXBlobRead,
    routeXBlobTransfer,
    routeXBlobGrant,
    routeXBlobUnlink,
    routeXBlobSoftLink,
    routeXBlobSoftUnlink,
    routeXBlobAnnounceHost,
    routeXBlobBroadcast,
    routeXBlobPull,
  };
};
