// xintent-policy.js for xbus-daemon
const { Logger } = require('../server-tools');
const logger = new Logger({ module: 'xintent-policy' });
const policyEngine = require('../cool-intent-router');
const xintent = require('../x11-promises/xintent');
const { widString } = xintent;

const DEFAULT_POLICY_TIMEOUT_MS = parseInt(process.env.INTENT_POLICY_TIMEOUT_MS || '30000', 10);
let nextPolicyRequestSeq = 1;
const pendingPolicyRequests = new Map(); // requestId -> { resolve, timer, policyWin }

function resolvePolicyResponse(parsedPayload) {
  if (!parsedPayload || typeof parsedPayload !== 'object') return false;
  const reqId = parsedPayload.requestId;
  if (reqId === undefined || reqId === null) return false;
  const key = String(reqId);
  const waiter = pendingPolicyRequests.get(key);
  if (!waiter) return false;
  clearTimeout(waiter.timer);
  pendingPolicyRequests.delete(key);
  waiter.resolve(parsedPayload);
  return true;
}

function cancelPendingPolicyRequestsForWindow(destroyedWin) {
  if (!destroyedWin) return;
  for (const [key, waiter] of pendingPolicyRequests.entries()) {
    if (waiter.policyWin === destroyedWin) {
      clearTimeout(waiter.timer);
      pendingPolicyRequests.delete(key);
      waiter.resolve(null);
    }
  }
}

async function getActivePolicyRouterWindow(X) {
  if (!X) return 0;
  try {
    const atom = xintent.atoms.XINTENT_POLICY_ROUTER || (await X.InternAtom(false, 'XINTENT_POLICY_ROUTER'));
    if (atom) xintent.atoms.XINTENT_POLICY_ROUTER = atom;
    if (!atom) return 0;
    const owner = await X.GetSelectionOwner(atom);
    return owner || 0;
  } catch (err) {
    logger.warn(`Failed querying XINTENT_POLICY_ROUTER selection owner: ${err.message}`);
    return 0;
  }
}

async function queryExternalPolicyDaemon({
  X,
  routerWin,
  sendXIntentIntentV0,
  policyWin,
  senderWin,
  intent,
  parsedPayload,
  availableTargets,
  launchableTargets,
}) {
  if (!X || !routerWin || !sendXIntentIntentV0 || !policyWin) return null;
  const requestId = `policy-${Date.now()}-${nextPolicyRequestSeq++}`;
  const timeoutMs = Number.isFinite(DEFAULT_POLICY_TIMEOUT_MS) && DEFAULT_POLICY_TIMEOUT_MS > 0 ? DEFAULT_POLICY_TIMEOUT_MS : 30000;

  return new Promise(async (resolve) => {
    const timer = setTimeout(() => {
      if (pendingPolicyRequests.has(requestId)) {
        pendingPolicyRequests.delete(requestId);
        logger.warn(`[intent-router] Policy daemon ${widString(policyWin)} timed out on bus.RouteIntent (${requestId}) for ${intent}`);
        resolve(null);
      }
    }, timeoutMs);

    pendingPolicyRequests.set(requestId, { resolve, timer, policyWin });

    try {
      await sendXIntentIntentV0(X, routerWin, {
        targetWin: policyWin,
        senderWin: routerWin,
        channel: 0,
        controlWord: 1, // SYN
        payload: {
          intent: 'bus.RouteIntent',
          requestId,
          senderApp: widString(senderWin),
          senderWin,
          requestedIntent: intent,
          payload: parsedPayload,
          availableTargets,
          launchableTargets,
        },
      });
    } catch (err) {
      if (pendingPolicyRequests.has(requestId)) {
        clearTimeout(timer);
        pendingPolicyRequests.delete(requestId);
      }
      logger.error(`Error dispatching bus.RouteIntent to policy daemon ${widString(policyWin)}: ${err.message}`);
      resolve(null);
    }
  });
}

async function queryPolicyEngineDecision({
  X,
  routerWin,
  sendXIntentIntentV0,
  xchannelFrame,
  senderWin,
  intent,
  parsedPayload,
  availableTargets,
  launchableTargets = [],
}) {
  const policyWin = await getActivePolicyRouterWindow(X);
  const canQueryExternal =
    Boolean(policyWin) &&
    intent !== 'bus.RouteIntent' &&
    senderWin !== policyWin &&
    policyWin !== routerWin;

  if (canQueryExternal) {
    const extDecision = await queryExternalPolicyDaemon({
      X,
      routerWin,
      sendXIntentIntentV0,
      policyWin,
      senderWin,
      intent,
      parsedPayload,
      availableTargets,
      launchableTargets,
    });
    if (extDecision) {
      return extDecision;
    }
  }

  if (!policyEngine || typeof policyEngine.handleRouteIntent !== 'function') {
    return null;
  }
  try {
    return await policyEngine.handleRouteIntent({
      requestId: xchannelFrame.payloadBlob,
      senderApp: widString(senderWin),
      requestedIntent: intent,
      payload: parsedPayload,
      availableTargets,
      launchableTargets,
    });
  } catch (err) {
    logger.error(`Error in PolicyEngine handleRouteIntent: ${err.message}`);
    return null;
  }
}

function isRejectedDecision(decision) {
  return decision === 'drop' || decision === '401' || decision === '404';
}

function parseHostQualifiedAppId(targetAppId) {
  if (!targetAppId || typeof targetAppId !== 'string' || !targetAppId.includes(':')) {
    return { targetHost: null, targetPkg: targetAppId || null };
  }
  const idx = targetAppId.indexOf(':');
  return {
    targetHost: targetAppId.slice(0, idx),
    targetPkg: targetAppId.slice(idx + 1),
  };
}

function matchesAppIdOrPkg(appObj, targetAppId, targetPkg) {
  if (!appObj) return false;
  return (
    appObj.id === targetAppId ||
    appObj.name === targetAppId ||
    (Boolean(targetPkg) && (appObj.id === targetPkg || appObj.name === targetPkg))
  );
}

function selectTargetServiceEntry(registryEntries, windowRegistry, intent, targetAppId, lighterEntries = []) {
  if (!targetAppId) return registryEntries[0];
  const { targetHost, targetPkg } = parseHostQualifiedAppId(targetAppId);

  const hostMatched = targetHost
    ? registryEntries.find(
        (entry) =>
          matchesAppIdOrPkg(entry.matchboxToml?.app, targetAppId, targetPkg) &&
          (entry.matchboxToml?.computer?.host === targetHost ||
            String(entry.matchboxToml?.app?.id || '').startsWith(`${targetHost}:`))
      ) ||
      registryEntries.find(
        (entry) =>
          entry.matchboxToml?.computer?.host === targetHost ||
          String(entry.matchboxToml?.app?.id || '').startsWith(`${targetHost}:`)
      )
    : null;
  const matched =
    hostMatched ||
    registryEntries.find(
      (entry) =>
        matchesAppIdOrPkg(entry.matchboxToml?.app, targetAppId, targetPkg) ||
        entry.appId === targetAppId ||
        (Boolean(targetPkg) && entry.appId === targetPkg)
    );
  if (matched) {
    logger.info(`[intent-router] PolicyEngine matched target app '${targetAppId}' to service window (${widString(matched.wid)})`);
    return matched;
  }

  logger.info(`[intent-router] Target app '${targetAppId}' not found in active intentRegistry for ${intent}, checking windowRegistry...`);
  if (targetHost) {
    for (const [widStr, matchboxToml] of Object.entries(windowRegistry)) {
      if (
        matchesAppIdOrPkg(matchboxToml?.app, targetAppId, targetPkg) &&
        matchboxToml?.computer?.host === targetHost
      ) {
        const numWid = Number(widStr);
        logger.info(`[intent-router] PolicyEngine matched host-qualified target app '${targetAppId}' to windowRegistry window (${widString(numWid)})`);
        return { wid: numWid, matchboxToml };
      }
    }
  }
  for (const [widStr, matchboxToml] of Object.entries(windowRegistry)) {
    if (matchesAppIdOrPkg(matchboxToml?.app, targetAppId, targetPkg)) {
      const numWid = Number(widStr);
      logger.info(`[intent-router] PolicyEngine matched target app '${targetAppId}' to windowRegistry window (${widString(numWid)})`);
      return { wid: numWid, matchboxToml };
    }
  }
  const hasLaunchableMatch = Array.isArray(lighterEntries) && lighterEntries.some(
    (e) =>
      e.packageName === targetAppId ||
      e.name === targetAppId ||
      (Boolean(targetPkg) && (e.packageName === targetPkg || e.name === targetPkg))
  );
  if (hasLaunchableMatch) {
    logger.info(`[intent-router] Target app '${targetAppId}' is not running yet but is launchable via lighter for ${intent}`);
    return null;
  }
  return registryEntries[0];
}

function selectLighterEntry(lighterEntries, targetAppId) {
  if (!lighterEntries || lighterEntries.length === 0) return null;
  if (!targetAppId) return lighterEntries[0];
  const { targetHost, targetPkg } = parseHostQualifiedAppId(targetAppId);
  if (targetHost && targetPkg) {
    const exact = lighterEntries.find(
      (e) => (e.packageName === targetPkg || e.name === targetPkg) && e.computer?.host === targetHost
    );
    if (exact) return exact;
  }
  if (targetPkg) {
    const pkgMatch = lighterEntries.find((e) => e.packageName === targetPkg || e.name === targetPkg);
    if (pkgMatch) return pkgMatch;
  }
  return lighterEntries[0];
}

async function queueAndLaunchService(ctx) {
  const {
    xchannelFrame,
    intent,
    actionStr,
    targetAppId,
    lighterRegistry,
    intentsAwaitingServicesQueue,
    sendXIntentIntentV0,
    X,
    routerWin,
  } = ctx;
  logger.info(
    `[intent-router] No service mapped for action: ${actionStr}, falling back to lighter ${JSON.stringify(lighterRegistry, null, 2)}`,
  );
  const existingQueue = intentsAwaitingServicesQueue[intent];
  const isAlreadyLaunching = Boolean(existingQueue && existingQueue.length > 0);
  if (!existingQueue) {
    intentsAwaitingServicesQueue[intent] = [];
  }
  intentsAwaitingServicesQueue[intent].push(xchannelFrame);

  if (isAlreadyLaunching) {
    logger.info(`[intent-router] Service '${intent}' is already launching; queued ${actionStr}`);
    return { status: 'launching' };
  }

  let chosenLighter = selectLighterEntry(lighterRegistry[intent], targetAppId);
  if (!chosenLighter && typeof ctx?.getAllMatchboxToml === 'function') {
    await ctx.getAllMatchboxToml();
    chosenLighter = selectLighterEntry(lighterRegistry[intent], targetAppId);
  }
  if (chosenLighter) {
    const { computer, packageName, wid } = chosenLighter;
    await sendXIntentIntentV0(X, routerWin, {
      targetWin: wid,
      senderWin: routerWin,
      txId: 0,
      payload: {
        intent: 'sys.Launch',
        computer,
        package: packageName,
        intendedIntent: intent,
        targetApp: targetAppId || undefined,
      },
    });
  } else {
    logger.error(`no launchable service found for ${actionStr}`);
  }
  return { status: 'launching' };
}

async function evaluateRoutePolicy(ctx) {
  const {
    xchannelFrame,
    intent,
    parsedPayload,
    intentRegistry,
    windowRegistry,
    lighterRegistry,
    formatActionString,
    sendXIntentIntentV0,
    X,
    routerWin,
  } = ctx;
  const { senderWin } = xchannelFrame;
  const actionStr = formatActionString ? formatActionString(xchannelFrame) : intent;
  const registryEntries = intentRegistry[intent] || [];
  const availableTargets = registryEntries.map((e) => e.matchboxToml?.app?.id).filter(Boolean);
  const lighterEntries = lighterRegistry?.[intent] || [];
  const launchableTargets = lighterEntries
    .map((e) => e.packageName || e.name)
    .filter(Boolean);

  const routeDecision = await queryPolicyEngineDecision({
    X,
    routerWin,
    sendXIntentIntentV0,
    xchannelFrame,
    senderWin,
    intent,
    parsedPayload,
    availableTargets,
    launchableTargets,
  });

  if (routeDecision?.decision === 'handled') {
    logger.info(`[intent-router] PolicyEngine directly handled intent ${intent} (handledBy: ${routeDecision.handledBy || 'policy-router'})`);
    return {
      status: 'handled',
      decision: 'handled',
      handledBy: routeDecision.handledBy || 'policy-router',
      responsePayload: routeDecision.responsePayload || null,
    };
  }

  if (isRejectedDecision(routeDecision?.decision)) {
    logger.info(`[intent-router] PolicyEngine rejected intent ${intent} (decision: ${routeDecision.decision})`);
    return { status: 'rejected', decision: routeDecision?.decision };
  }

  const targetAppId = routeDecision?.targetApp || parsedPayload?.app || parsedPayload?.targetApp;
  if (registryEntries.length > 0) {
    const selectedEntry = selectTargetServiceEntry(
      registryEntries,
      windowRegistry,
      intent,
      targetAppId,
      lighterEntries
    );
    if (selectedEntry) {
      return { status: 'matched', selectedEntry, targetAppId };
    }
  }

  return await queueAndLaunchService({ ...ctx, actionStr, targetAppId });
}

module.exports = {
  evaluateRoutePolicy,
  resolvePolicyResponse,
  cancelPendingPolicyRequestsForWindow,
  getActivePolicyRouterWindow,
};
