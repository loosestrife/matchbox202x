// alert.js — emit fire-and-forget ui.Alert intents when falling back to X11 property transfers
const xintent = require('../x11-promises/xintent');
const { logger } = require('./xblob-globals');

const alertedHosts = new Set();

async function emitControlMasterFallbackAlert(X, routerWin, blobHostWin, remoteHostName) {
  if (!X || !routerWin || !blobHostWin) return false;
  const key = remoteHostName || 'unknown';
  if (alertedHosts.has(key)) return false;
  alertedHosts.add(key);

  const payload = {
    intent: 'ui.Alert',
    severity: 'warning',
    title: 'XBlob Slow Path Active',
    host: key,
    message:
      `SSH ControlMaster is not enabled for ${key}; falling back to stuffing XBlob data ` +
      `across the X server's event loop using window properties (violation of Single Control, Multiple Data). ` +
      `Add "ControlMaster auto" and "ControlPath ~/.ssh/cm-%r@%h:%p" to ~/.ssh/config for the fast path.`,
  };

  try {
    await xintent.sendXIntentIntentV0(X, routerWin, {
      senderWin: blobHostWin,
      txId: 0,
      controlWord: xintent.SYN_FIN,
      payload,
    });
    logger.warn(`[cool-blob-host] Emitted ui.Alert for ControlMaster fallback on host '${key}'`);
    return true;
  } catch (err) {
    logger.warn(`[cool-blob-host] Failed to emit ui.Alert for '${key}': ${err.message}`);
    return false;
  }
}

function resetAlertedHost(hostName) {
  if (hostName) alertedHosts.delete(hostName);
}

module.exports = {
  emitControlMasterFallbackAlert,
  resetAlertedHost,
};
