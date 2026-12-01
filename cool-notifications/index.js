// cool-notifications/index.js — accepts ui.Alert intents and displays a zenity dialog
const { spawn } = require('child_process');
const x11 = require('../x11-promises/x11-promises');
const xintent = require('../x11-promises/xintent');
const { Logger } = require('../server-tools');

const logger = new Logger({ module: 'cool-notifications' });
xintent.init({ logger: new Logger({ module: 'libxintent' }) });
logger.setProjectName('cool-notifications');

const MATCHBOX_TOML = `
[app]
id = "cool-notifications"

[intents]
"ui.Alert" = true
`;

function severityToZenityFlag(severity) {
  switch (String(severity || 'info').toLowerCase()) {
    case 'error':
      return '--error';
    case 'warning':
    case 'warn':
      return '--warning';
    default:
      return '--info';
  }
}

function showZenityAlert(payload) {
  return new Promise((resolve) => {
    const flag = severityToZenityFlag(payload.severity);
    const title = String(payload.title || 'Matchbox Alert');
    const text = String(payload.message || payload.text || JSON.stringify(payload));
    const zenityBin = process.env.ZENITY_BIN || 'zenity';

    const args = [flag, '--title', title, '--text', text, '--no-markup'];
    const proc = spawn(zenityBin, args, { stdio: 'ignore' });
    proc.on('error', (err) => {
      logger.warn(`Failed to launch ${zenityBin}: ${err.message}`);
      resolve({ status: 'error', message: err.message });
    });
    proc.on('close', (code) => {
      resolve({ status: code === 0 ? 'ok' : 'dismissed', exitCode: code });
    });
  });
}

async function startNotifications() {
  const { X, rawX, root } = await x11.createClientWithPromises();
  const routerWin = await xintent.connectToRouter(X, root, 10000);
  if (!routerWin) {
    logger.error('Could not connect to xbus-daemon routerWin');
    process.exit(1);
  }

  const win = await xintent.createClientWindow(X, root, 'cool-notifications');
  const matchboxTomlAtom = await X.InternAtom(false, 'MATCHBOX_TOML');
  const xintentIntentAtom = await X.InternAtom(false, 'XINTENT_INTENT_V0');

  X.ChangeProperty(0, win, X.atoms.WM_NAME, X.atoms.STRING, 8, 'COOL_NOTIFICATIONS');
  X.ChangeProperty(0, win, matchboxTomlAtom, X.atoms.STRING, 8, MATCHBOX_TOML);
  logger.info(`cool-notifications registered ui.Alert handler on window 0x${win.toString(16)}`);

  rawX.on('event', async (ev) => {
    const isClientMessage = ev.type === 33 || ev.name === 'ClientMessage';
    if (!isClientMessage || ev.wid !== win || ev.message_type !== xintentIntentAtom) return;

    try {
      const frame = await xintent.parseXIntentIntentV0(X, routerWin, ev, { unlinkPayloadBlob: true });
      const payload = frame?.payload || {};
      const intentName = payload.intent || payload.action || payload.data?.intent;
      if (intentName !== 'ui.Alert') return;

      logger.info(`Received ui.Alert: [${payload.severity || 'info'}] ${payload.title || ''} — ${payload.message || ''}`);
      const result = await showZenityAlert(payload);

      if (frame.channel && !(frame.controlWord & xintent.FIN)) {
        await xintent.sendXIntentEventV0(X, routerWin, {
          targetWin: routerWin,
          senderWin: win,
          channel: frame.channel,
          controlWord: xintent.FIN,
          payload: {
            event: 'ui.AlertResponse',
            disposition: 'final',
            ...result,
          },
        });
      }
    } catch (err) {
      logger.error(`Error handling ui.Alert: ${err.message}`);
    }
  });
}

startNotifications().catch((err) => {
  console.error('[cool-notifications] Fatal error:', err);
  process.exit(1);
});
