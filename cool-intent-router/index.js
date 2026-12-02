const { checkXSecurePolicy, rules, authentication } = require('./xsecure');
const { Logger } = require('../server-tools');
const logger = new Logger({ module: 'cool-intent-policy-engine' });

/**
 * Handles incoming bus.RouteIntent request from the Busmaster
 */
async function handleRouteIntent(req) {
  const { requestId, senderApp, requestedIntent, payload, availableTargets = [], launchableTargets = [] } = req;
  logger.info(`[PolicyEngine] Evaluating bus.RouteIntent: ${requestedIntent} from ${senderApp || 'unknown'}`);

  const securityContext = {
    source: { app: senderApp },
    action: requestedIntent,
  };

  const securityPolicy = await checkXSecurePolicy(securityContext, { payload }, {});

  if (securityPolicy === 'drop' || securityPolicy === '401' || securityPolicy === '404') {
    return {
      event: 'bus.RouteIntentResponse',
      requestId,
      decision: securityPolicy,
      targetApp: null,
    };
  }

  // Determine target app routing policy: explicit target, else first running handler, else first launchable
  let targetApp = payload?.app || payload?.targetApp;
  if (!targetApp && availableTargets.length > 0) {
    targetApp = availableTargets[0];
  }
  if (!targetApp && launchableTargets.length > 0) {
    targetApp = launchableTargets[0];
  }

  return {
    event: 'bus.RouteIntentResponse',
    requestId,
    decision: 'accept',
    targetApp: targetApp || null,
    modifiedPayload: null,
  };
}

/**
 * Command: bus.ListChannels
 */
function handleListChannels(activeChannels) {
  logger.info(`[PolicyEngine] Querying ${activeChannels.length} active channels`);
  return {
    event: 'bus.ListChannelsResponse',
    channels: activeChannels,
  };
}

/**
 * Command: bus.RedirectIntent
 */
function handleRedirectIntent(channelId, newTargetApp, redirectFn) {
  logger.info(`[PolicyEngine] Redirecting channel ${channelId} -> ${newTargetApp}`);
  const success = typeof redirectFn === 'function' ? redirectFn(channelId, newTargetApp) : false;
  return {
    event: 'bus.RedirectIntentResponse',
    channelId,
    success,
    currentTargetApp: newTargetApp,
  };
}

/**
 * Command: bus.CloseChannel
 */
function handleCloseChannel(channelId, reason, closeFn) {
  logger.info(`[PolicyEngine] Closing channel ${channelId}: ${reason || 'Policy Enforcement'}`);
  const success = typeof closeFn === 'function' ? closeFn(channelId) : false;
  return {
    event: 'bus.CloseChannelResponse',
    channelId,
    success,
  };
}

logger.info('XIntent Policy Engine initialized.');

module.exports = {
  checkXSecurePolicy,
  rules,
  authentication,
  handleRouteIntent,
  handleListChannels,
  handleRedirectIntent,
  handleCloseChannel,
};

if (require.main === module) {
  const fs = require('fs');
  const path = require('path');
  const x11 = require('../x11-promises/x11-promises');
  const xintent = require('../x11-promises/xintent');

  xintent.init({ logger: new Logger({ module: 'libxintent' }) });
  logger.setProjectName('cool-intent-router');

  const hasReplaceFlag = process.argv.includes('--replace');

  async function startStandalonePolicyEngine() {
    const { X, rawX, root } = await x11.createClientWithPromises();
    const routerWin = await xintent.connectToRouter(X, root, 10000);
    if (!routerWin) {
      logger.error('Failed to connect to XIntent router window');
      process.exit(1);
    }

    const policyWin = await xintent.createClientWindow(X, root, 'cool-intent-router');
    const policySelectionAtom = await X.InternAtom(false, 'XINTENT_POLICY_ROUTER');
    const claim = await xintent.claimManagerSelection(X, policyWin, 'XINTENT_POLICY_ROUTER', {
      replace: hasReplaceFlag,
    });
    if (!claim.claimed) {
      logger.info(
        `[Standalone IPC] XINTENT_POLICY_ROUTER already owned by ${xintent.widString(claim.owner)} (pass --replace to take over). Exiting.`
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
      `[Standalone IPC] cool-intent-router claimed XINTENT_POLICY_ROUTER (${claim.reason}) on window ${xintent.widString(policyWin)} (Busmaster: ${xintent.widString(routerWin)})`
    );

    const xintentIntentAtom = xintent.atoms.XINTENT_INTENT_V0 || (await X.InternAtom(false, 'XINTENT_INTENT_V0'));
    const xintentEventAtom = xintent.atoms.XINTENT_EVENT_V0 || (await X.InternAtom(false, 'XINTENT_EVENT_V0'));

    rawX.on('event', async (ev) => {
      if (ev.name === 'SelectionClear' && ev.selection === policySelectionAtom) {
        logger.info('[Standalone IPC] Lost XINTENT_POLICY_ROUTER selection to another policy router. Exiting.');
        process.exit(0);
      }

      const isClientMessage = ev.type === 33 || ev.name === 'ClientMessage';
      if (isClientMessage && ev.wid === policyWin && (ev.message_type === xintentIntentAtom || ev.message_type === xintentEventAtom)) {
        try {
          const parsed = await xintent.parseXIntentIntentV0(X, routerWin, ev, { unlinkPayloadBlob: true });
          if (!parsed || !parsed.payload) return;
          const { senderWin, channel, payload } = parsed;
          const actionName = payload.intent || payload.event || payload.action;

          logger.info(`[Standalone IPC] Received request '${actionName}' on channel ${channel} from ${xintent.widString(senderWin)}`);

          let responsePayload = null;
          if (actionName === 'bus.RouteIntent') {
            responsePayload = await handleRouteIntent(payload);
          } else if (actionName === 'bus.ListChannels') {
            responsePayload = handleListChannels(payload.channels || []);
          } else if (actionName === 'bus.RedirectIntent') {
            responsePayload = handleRedirectIntent(payload.channelId, payload.targetApp);
          } else if (actionName === 'bus.CloseChannel') {
            responsePayload = handleCloseChannel(payload.channelId, payload.reason);
          } else if (actionName === 'sys.RerouteIntent') {
            const securityPolicy = await checkXSecurePolicy({ source: { window: senderWin }, action: actionName }, { payload }, {});
            responsePayload = {
              event: 'sys.RerouteIntentResponse',
              decision: securityPolicy,
            };
          }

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
          logger.error('[Standalone IPC] Error handling policy frame:', err.message);
        }
      }
    });
  }

  startStandalonePolicyEngine().catch((err) => {
    logger.error('Fatal error in Policy Engine daemon:', err);
    process.exit(1);
  });
}
