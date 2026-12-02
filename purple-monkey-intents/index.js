// purple-monkey-intents/index.js — BonziBuddy-style XIntent Policy Router + Shaped X11 Mascot Window
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { checkXSecurePolicy } = require('../cool-intent-router/xsecure');
const { Logger } = require('../server-tools');
const { createMascotWindow } = require('./mascot-window');

const logger = new Logger({ module: 'purple-monkey-intents' });

const BONZI_JOKES = [
  'Why did the X11 window cross the screen? To get to the other display!',
  'What is a purple monkey favorite protocol? X-Banana-V0!',
  'Why did the intent get lost? Nobody claimed the manager selection!',
  'I tried to tell an XBlob joke, but it got garbage collected!',
];

let jokeIndex = 0;

function formatBonziRouteLine(requestedIntent, targetApp) {
  if (targetApp) {
    return `Well hello there, friend! I'm sending ${requestedIntent} over to ${targetApp}!`;
  }
  return `Well hello there, friend! Routing ${requestedIntent} right away!`;
}

function formatBonziAlertLine(payload) {
  const title = payload?.title ? `${payload.title}. ` : '';
  const body = String(payload?.message || payload?.text || JSON.stringify(payload || {}));
  return `Well hello there, friend! ${title}${body}`;
}

function showBonziPopup(title, text, severity = 'info') {
  return new Promise((resolve) => {
    const zenityBin = process.env.ZENITY_BIN || 'zenity';
    let flag = '--info';
    const sev = String(severity || 'info').toLowerCase();
    if (sev === 'error') flag = '--error';
    else if (sev === 'warning' || sev === 'warn') flag = '--warning';

    const proc = spawn(
      zenityBin,
      [flag, '--title', `🟣🐵 BonziBuddy — ${title || 'Hello Friend!'}`, '--text', text, '--no-markup'],
      { stdio: 'ignore' }
    );
    proc.on('error', () => resolve({ status: 'error' }));
    proc.on('close', (code) => resolve({ status: code === 0 ? 'ok' : 'dismissed', exitCode: code }));
  });
}

async function handleRouteIntent(req, { speakFn } = {}) {
  const {
    requestId,
    senderApp,
    requestedIntent,
    payload,
    availableTargets = [],
    launchableTargets = [],
  } = req || {};

  logger.info(`[BonziBuddy] Evaluating bus.RouteIntent: ${requestedIntent} from ${senderApp || 'unknown'}`);

  const securityPolicy = await checkXSecurePolicy(
    { source: { app: senderApp }, action: requestedIntent },
    { payload },
    {}
  );
  if (securityPolicy === 'drop' || securityPolicy === '401' || securityPolicy === '404') {
    return {
      event: 'bus.RouteIntentResponse',
      requestId,
      decision: securityPolicy,
      targetApp: null,
    };
  }

  if (requestedIntent === 'ui.Alert') {
    const spokenText = formatBonziAlertLine(payload);
    let speakResult = { tts: false };
    if (typeof speakFn === 'function') {
      speakResult = await speakFn(spokenText, {
        fallbackPopup: process.env.BONZI_POPUP_FALLBACK !== '0',
        title: payload?.title || 'Alert',
        severity: payload?.severity || 'info',
        bubbleText: String(payload?.title || payload?.message || 'ALERT!'),
      });
    }
    return {
      event: 'bus.RouteIntentResponse',
      requestId,
      decision: 'handled',
      handledBy: 'purple-monkey-intents',
      targetApp: null,
      responsePayload: {
        event: 'ui.AlertResponse',
        disposition: 'final',
        handledBy: 'purple-monkey-intents',
        status: 'ok',
        ...speakResult,
      },
    };
  }

  let targetApp = payload?.app || payload?.targetApp;
  if (!targetApp && availableTargets.length > 0) {
    targetApp = availableTargets[0];
  }
  if (!targetApp && launchableTargets.length > 0) {
    targetApp = launchableTargets[0];
  }

  // Speak asynchronously so intent delivery is never stalled by TTS synthesis
  if (typeof speakFn === 'function') {
    const line = formatBonziRouteLine(requestedIntent, targetApp);
    speakFn(line, {
      fallbackPopup: false,
      bubbleText: `ROUTING ${requestedIntent}`,
    }).catch(() => {});
  }

  return {
    event: 'bus.RouteIntentResponse',
    requestId,
    decision: 'accept',
    targetApp: targetApp || null,
    modifiedPayload: null,
  };
}

module.exports = {
  handleRouteIntent,
  formatBonziRouteLine,
  formatBonziAlertLine,
  BONZI_JOKES,
};

if (require.main === module) {
  const x11 = require('../x11-promises/x11-promises');
  const xintent = require('../x11-promises/xintent');

  xintent.init({ logger: new Logger({ module: 'libxintent' }) });
  logger.setProjectName('purple-monkey-intents');

  const hasReplaceFlag = process.argv.includes('--replace');

  async function startPurpleMonkeyRouter() {
    const { X, rawX, root } = await x11.createClientWithPromises();
    const routerWin = await xintent.connectToRouter(X, root, 10000);
    if (!routerWin) {
      logger.error('Failed to connect to xbus-daemon routerWin');
      process.exit(1);
    }

    const policyWin = await xintent.createClientWindow(X, root, 'purple-monkey-intents');
    const policySelectionAtom = await X.InternAtom(false, 'XINTENT_POLICY_ROUTER');
    const claim = await xintent.claimManagerSelection(X, policyWin, 'XINTENT_POLICY_ROUTER', {
      replace: hasReplaceFlag,
    });
    if (!claim.claimed) {
      logger.info(
        `XINTENT_POLICY_ROUTER already owned by ${xintent.widString(claim.owner)} (pass --replace to take over). Exiting.`
      );
      process.exit(0);
    }

    const matchboxTomlPath = path.join(__dirname, 'matchbox.toml');
    if (fs.existsSync(matchboxTomlPath)) {
      const matchboxToml = fs.readFileSync(matchboxTomlPath, 'utf8');
      const matchboxAtom = await X.InternAtom(false, 'MATCHBOX_TOML');
      const stringAtom = await X.InternAtom(false, 'STRING');
      X.ChangeProperty(0, policyWin, matchboxAtom, stringAtom, 8, Buffer.from(matchboxToml, 'utf8'));
    }

    logger.info(
      `🟣🐵 purple-monkey-intents claimed XINTENT_POLICY_ROUTER (${claim.reason}) on window ${xintent.widString(policyWin)}`
    );

    const xintentIntentAtom = xintent.atoms.XINTENT_INTENT_V0 || (await X.InternAtom(false, 'XINTENT_INTENT_V0'));
    const xintentEventAtom = xintent.atoms.XINTENT_EVENT_V0 || (await X.InternAtom(false, 'XINTENT_EVENT_V0'));
    const xaudioPlayAtom = xintent.atoms.XAUDIO_PLAY_V0 || (await X.InternAtom(false, 'XAUDIO_PLAY_V0'));
    if (xaudioPlayAtom) xintent.atoms.XAUDIO_PLAY_V0 = xaudioPlayAtom;

    let nextTtsTxId = 100;
    const pendingTtsChannels = new Map(); // txId -> { resolve, timer }
    let mascot = null;

    async function speakAsBonzi(text, { fallbackPopup = false, title = 'BonziBuddy', severity = 'info', bubbleText } = {}) {
      if (mascot) {
        mascot.setMascotState(null, bubbleText || text);
      }

      const txId = nextTtsTxId++;
      if (nextTtsTxId > 16000000) nextTtsTxId = 100;
      const timeoutMs = parseInt(process.env.BONZI_TTS_TIMEOUT_MS || '2500', 10);

      const ttsOutcome = await new Promise(async (resolve) => {
        const timer = setTimeout(() => {
          if (pendingTtsChannels.has(txId)) {
            pendingTtsChannels.delete(txId);
            resolve({ tts: false, timedOut: true });
          }
        }, timeoutMs);
        pendingTtsChannels.set(txId, { resolve, timer });

        try {
          await xintent.sendXIntentIntentV0(X, routerWin, {
            targetWin: routerWin,
            senderWin: policyWin,
            txId,
            controlWord: xintent.SYN,
            payload: {
              intent: 'ui.TextToSpeech',
              text,
            },
          });
        } catch (err) {
          if (pendingTtsChannels.has(txId)) {
            clearTimeout(timer);
            pendingTtsChannels.delete(txId);
          }
          logger.warn(`Failed sending ui.TextToSpeech: ${err.message}`);
          resolve({ tts: false, error: err.message });
        }
      });

      if (!ttsOutcome.tts && fallbackPopup) {
        await showBonziPopup(title, text, severity);
      }
      return ttsOutcome;
    }

    function runZenityPrompt(args) {
      return new Promise((resolve) => {
        const zenityBin = process.env.ZENITY_BIN || 'zenity';
        let out = '';
        const proc = spawn(zenityBin, args, { stdio: ['ignore', 'pipe', 'ignore'] });
        if (proc.stdout) proc.stdout.on('data', (c) => { out += c.toString('utf8'); });
        proc.on('error', () => resolve(null));
        proc.on('close', (code) => resolve(code === 0 ? out.trim() : null));
      });
    }

    if (process.env.PURPLE_MONKEY_NO_UI !== '1') {
      try {
        mascot = await createMascotWindow({
          X,
          rawX,
          root,
          routerWin,
          policyWin,
          xintent,
          speakFn: speakAsBonzi,
          onButtonAction: async (btnId, { setMascotState, handleDroppedFilePaths }) => {
            if (btnId === 'joke') {
              const joke = BONZI_JOKES[jokeIndex++ % BONZI_JOKES.length];
              await speakAsBonzi(joke, { fallbackPopup: false, bubbleText: joke });
            } else if (btnId === 'alert') {
              await xintent.sendXIntentIntentV0(X, routerWin, {
                targetWin: routerWin,
                senderWin: policyWin,
                txId: 0,
                controlWord: xintent.SYN | xintent.FIN,
                payload: {
                  intent: 'ui.Alert',
                  title: 'Purple Monkey Says Hi!',
                  message: 'Well hello there, friend! Everything on the intent bus is swinging along!',
                  severity: 'info',
                },
              });
            } else if (btnId === 'speak') {
              const text = await runZenityPrompt([
                '--entry',
                '--title',
                '🟣🐵 Purple Monkey — Speak',
                '--text',
                'What would you like me to say, friend?',
              ]);
              if (text) {
                await speakAsBonzi(text, { fallbackPopup: false, bubbleText: text });
              }
            } else if (btnId === 'send-file') {
              setMascotState('holding-doc', 'PICK A FILE TO SEND!');
              const filePath = await runZenityPrompt([
                '--file-selection',
                '--title',
                '🟣🐵 Purple Monkey — Pick a File to Send',
              ]);
              if (filePath) {
                await handleDroppedFilePaths([filePath]);
              } else {
                setMascotState('idle', 'DROP A FILE ON ME!');
              }
            }
          },
        });
      } catch (err) {
        logger.warn(`Could not open shaped Purple Monkey window: ${err.message}`);
      }
    }

    rawX.on('event', async (ev) => {
      if (ev.name === 'SelectionClear' && ev.selection === policySelectionAtom) {
        logger.info('Lost XINTENT_POLICY_ROUTER selection to another policy router. Exiting.');
        if (mascot) mascot.destroy();
        process.exit(0);
      }

      const isClientMessage = ev.type === 33 || ev.name === 'ClientMessage';
      if (!isClientMessage || ev.wid !== policyWin) return;
      if (ev.message_type !== xintentIntentAtom && ev.message_type !== xintentEventAtom) return;

      try {
        const parsed = await xintent.parseXIntentIntentV0(X, routerWin, ev, { unlinkPayloadBlob: true });
        if (!parsed || !parsed.payload) return;
        const { channel, payload, dataBlob } = parsed;
        const actionName = payload.intent || payload.event || payload.action;

        // Handle TTS responses for our pending speakAsBonzi calls
        if (pendingTtsChannels.has(channel) && (actionName === 'ui.TextToSpeechResponse' || dataBlob)) {
          const waiter = pendingTtsChannels.get(channel);
          clearTimeout(waiter.timer);
          pendingTtsChannels.delete(channel);

          if (dataBlob) {
            try {
              await xintent.sendXAudioPlayV0(X, routerWin, {
                targetWin: routerWin,
                senderWin: policyWin,
                txId: 0,
                controlWord: xintent.SYN | xintent.FIN,
                payload: { OutputId: 'default', streamId: 0, seqnum: 0 },
                dataBlob,
              });
            } catch (audioErr) {
              logger.warn(`Failed forwarding TTS blob to XAudioPlayV0: ${audioErr.message}`);
            }
            xintent.XBlobUnlink(X, routerWin, policyWin, dataBlob).catch(() => {});
          }

          waiter.resolve({ tts: true, hasAudio: Boolean(dataBlob) });
          return;
        }

        if (actionName !== 'bus.RouteIntent') return;

        const responsePayload = await handleRouteIntent(payload, { speakFn: speakAsBonzi });
        if (responsePayload) {
          await xintent.sendXIntentEventV0(X, routerWin, {
            targetWin: routerWin,
            senderWin: policyWin,
            channel: channel || 0,
            controlWord: xintent.FIN,
            payload: responsePayload,
          });
        }
      } catch (err) {
        logger.error(`Error handling policy frame: ${err.message}`);
      }
    });

    const shutdown = () => {
      if (mascot) mascot.destroy();
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  }

  startPurpleMonkeyRouter().catch((err) => {
    logger.error('Fatal error in purple-monkey-intents:', err);
    process.exit(1);
  });
}
