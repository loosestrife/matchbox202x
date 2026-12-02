// paperclip-intents/index.js — Interactive Clippy-style XIntent Policy Router
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { checkXSecurePolicy } = require('../cool-intent-router/xsecure');
const { Logger } = require('../server-tools');

const logger = new Logger({ module: 'paperclip-intents' });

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

function runZenity(args) {
  return new Promise((resolve) => {
    const zenityBin = process.env.ZENITY_BIN || 'zenity';
    let stdout = '';
    let stderr = '';
    let settled = false;

    const proc = spawn(zenityBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    if (proc.stdout) {
      proc.stdout.on('data', (chunk) => {
        stdout += chunk.toString('utf8');
      });
    }
    if (proc.stderr) {
      proc.stderr.on('data', (chunk) => {
        stderr += chunk.toString('utf8');
      });
    }
    proc.on('error', (err) => {
      if (settled) return;
      settled = true;
      logger.warn(`Failed to launch ${zenityBin}: ${err.message}`);
      resolve({ spawnError: true, exitCode: -1, stdout: '', stderr: err.message });
    });
    proc.on('close', (code) => {
      if (settled) return;
      settled = true;
      resolve({ spawnError: false, exitCode: code ?? 1, stdout: stdout.trim(), stderr: stderr.trim() });
    });
  });
}

async function showClippyAlert(payload) {
  const flag = severityToZenityFlag(payload?.severity);
  const title = `📎 Clippy — ${String(payload?.title || 'Matchbox Alert')}`;
  const body = String(payload?.message || payload?.text || JSON.stringify(payload || {}));
  const text = `It looks like you got an alert!\n\n${body}`;
  const res = await runZenity([flag, '--title', title, '--text', text, '--no-markup']);
  if (res.spawnError) {
    return { status: 'error', message: res.stderr };
  }
  return { status: res.exitCode === 0 ? 'ok' : 'dismissed', exitCode: res.exitCode };
}

async function promptClippyTargetSelection({ requestedIntent, senderApp, runningTargets, launchableTargets, requestedApp }) {
  const allTargets = [];
  const seen = new Set();
  for (const t of runningTargets) {
    if (t && !seen.has(t)) {
      seen.add(t);
      allTargets.push({ id: t, status: 'running' });
    }
  }
  for (const t of launchableTargets) {
    if (t && !seen.has(t)) {
      seen.add(t);
      allTargets.push({ id: t, status: 'launchable' });
    }
  }

  if (requestedApp && !seen.has(requestedApp)) {
    allTargets.unshift({ id: requestedApp, status: 'requested' });
  }

  if (allTargets.length === 0) {
    return { decision: 'accept', targetApp: requestedApp || null };
  }

  if (process.env.PAPERCLIP_AUTO_ACCEPT === '1') {
    return { decision: 'accept', targetApp: requestedApp || allTargets[0].id };
  }

  // Multiple candidates & no explicit target -> Clippy radiolist chooser
  if (!requestedApp && allTargets.length > 1) {
    const args = [
      '--list',
      '--radiolist',
      '--title',
      '📎 Paperclip Intents',
      '--text',
      `It looks like you're trying to send '${requestedIntent}'${senderApp ? ` (from ${senderApp})` : ''}!\nWhich app would you like me to route it to?`,
      '--column',
      'Pick',
      '--column',
      'Handler',
      '--column',
      'Status',
      '--print-column=2',
      '--no-markup',
    ];
    allTargets.forEach((entry, idx) => {
      args.push(idx === 0 ? 'TRUE' : 'FALSE', entry.id, entry.status);
    });

    const res = await runZenity(args);
    if (res.spawnError) {
      return { decision: 'accept', targetApp: allTargets[0].id };
    }
    if (res.exitCode !== 0) {
      return { decision: 'drop', targetApp: null };
    }
    const picked = res.stdout.split('\n')[0].trim();
    return { decision: 'accept', targetApp: picked || allTargets[0].id };
  }

  // Single candidate or explicit target -> Clippy confirmation dialog
  const candidate = requestedApp || allTargets[0].id;
  const res = await runZenity([
    '--question',
    '--title',
    '📎 Paperclip Intents',
    '--text',
    `It looks like you're trying to send '${requestedIntent}' to '${candidate}'!\nWould you like me to help route that for you?`,
    '--ok-label',
    'Route it!',
    '--cancel-label',
    'Cancel',
    '--no-markup',
  ]);
  if (res.spawnError) {
    return { decision: 'accept', targetApp: candidate };
  }
  if (res.exitCode !== 0) {
    return { decision: 'drop', targetApp: null };
  }
  return { decision: 'accept', targetApp: candidate };
}

async function handleRouteIntent(req) {
  const {
    requestId,
    senderApp,
    requestedIntent,
    payload,
    availableTargets = [],
    launchableTargets = [],
  } = req || {};

  logger.info(`[Paperclip] Evaluating bus.RouteIntent: ${requestedIntent} from ${senderApp || 'unknown'}`);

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
    const alertResult = await showClippyAlert(payload);
    return {
      event: 'bus.RouteIntentResponse',
      requestId,
      decision: 'handled',
      handledBy: 'paperclip-intents',
      targetApp: null,
      responsePayload: {
        event: 'ui.AlertResponse',
        disposition: 'final',
        handledBy: 'paperclip-intents',
        ...alertResult,
      },
    };
  }

  const requestedApp = payload?.app || payload?.targetApp || null;
  const choice = await promptClippyTargetSelection({
    requestedIntent,
    senderApp,
    runningTargets: availableTargets,
    launchableTargets,
    requestedApp,
  });

  return {
    event: 'bus.RouteIntentResponse',
    requestId,
    decision: choice.decision,
    targetApp: choice.targetApp,
    modifiedPayload: null,
  };
}

module.exports = {
  handleRouteIntent,
  showClippyAlert,
  promptClippyTargetSelection,
};

if (require.main === module) {
  const x11 = require('../x11-promises/x11-promises');
  const xintent = require('../x11-promises/xintent');

  xintent.init({ logger: new Logger({ module: 'libxintent' }) });
  logger.setProjectName('paperclip-intents');

  const hasReplaceFlag = process.argv.includes('--replace');

  async function startPaperclipRouter() {
    const { X, rawX, root } = await x11.createClientWithPromises();
    const routerWin = await xintent.connectToRouter(X, root, 10000);
    if (!routerWin) {
      logger.error('Failed to connect to xbus-daemon routerWin');
      process.exit(1);
    }

    const policyWin = await xintent.createClientWindow(X, root, 'paperclip-intents');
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
      `📎 paperclip-intents claimed XINTENT_POLICY_ROUTER (${claim.reason}) on window ${xintent.widString(policyWin)}`
    );

    const xintentIntentAtom = xintent.atoms.XINTENT_INTENT_V0 || (await X.InternAtom(false, 'XINTENT_INTENT_V0'));
    const xintentEventAtom = xintent.atoms.XINTENT_EVENT_V0 || (await X.InternAtom(false, 'XINTENT_EVENT_V0'));

    rawX.on('event', async (ev) => {
      if (ev.name === 'SelectionClear' && ev.selection === policySelectionAtom) {
        logger.info('Lost XINTENT_POLICY_ROUTER selection to another policy router. Exiting.');
        process.exit(0);
      }

      const isClientMessage = ev.type === 33 || ev.name === 'ClientMessage';
      if (isClientMessage && ev.wid === policyWin && (ev.message_type === xintentIntentAtom || ev.message_type === xintentEventAtom)) {
        try {
          const parsed = await xintent.parseXIntentIntentV0(X, routerWin, ev, { unlinkPayloadBlob: true });
          if (!parsed || !parsed.payload) return;
          const { channel, payload } = parsed;
          const actionName = payload.intent || payload.event || payload.action;
          if (actionName !== 'bus.RouteIntent') return;

          const responsePayload = await handleRouteIntent(payload);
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
      }
    });
  }

  startPaperclipRouter().catch((err) => {
    logger.error('Fatal error in paperclip-intents:', err);
    process.exit(1);
  });
}
