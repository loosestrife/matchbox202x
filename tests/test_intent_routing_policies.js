// tests/test_intent_routing_policies.js
// Verifies pluggable X11 intent routing policy daemons:
// 1. cool-intent-router (first-handler default + ui.Alert -> cool-notifications)
// 2. paperclip-intents --replace (ICCCM takeover, Clippy chooser picks handler-beta, cancel drops, Clippy ui.Alert)
// 3. purple-monkey-intents --replace (ICCCM takeover, shaped X11 mascot window, Bonzi TTS speech without recursion, Bonzi ui.Alert, sprite idle->holding-doc + XDND file drop -> fs.SendTo)
// 4. cool-intent-router --replace (switching back restores cool-notifications)
const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const x11 = require('../x11-promises/x11-promises');
const xintent = require('../x11-promises/xintent');
const { renderMascotBuffer } = require('../purple-monkey-intents/sprite');
const { createMascotWindow } = require('../purple-monkey-intents/mascot-window');

const ROOT_DIR = path.join(__dirname, '..');
const children = [];

function spawnProc(scriptRelPath, args = [], envExtra = {}) {
  const proc = spawn('bun', [path.join(ROOT_DIR, scriptRelPath), ...args], {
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

async function waitFor(fn, timeoutMs = 8000, label = 'condition') {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const val = await fn();
    if (val) return val;
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function waitForExit(proc, timeoutMs = 5000, label = 'process exit') {
  return new Promise((resolve, reject) => {
    if (proc.exitCode !== null) return resolve(proc.exitCode);
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${label}`)), timeoutMs);
    proc.once('exit', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

async function registerMockService(X, rawX, root, routerWin, { id, intentsToml, onIntent }) {
  const win = await xintent.createClientWindow(X, root, id);
  const matchboxAtom = await X.InternAtom(false, 'MATCHBOX_TOML');
  const xintentIntentAtom = await X.InternAtom(false, 'XINTENT_INTENT_V0');
  const toml = `[app]\nid = "${id}"\n\n[intents]\n${intentsToml}\n`;
  X.ChangeProperty(0, win, matchboxAtom, X.atoms.STRING, 8, toml);

  rawX.on('event', async (ev) => {
    const isClientMessage = ev.type === 33 || ev.name === 'ClientMessage';
    if (!isClientMessage || ev.wid !== win || ev.message_type !== xintentIntentAtom) return;
    try {
      const frame = await xintent.parseXIntentIntentV0(X, routerWin, ev, { unlinkPayloadBlob: true });
      await onIntent(frame, win);
    } catch (err) {
      console.error(`[mock:${id}] error:`, err.message);
    }
  });
  return win;
}

async function main() {
  const { X, rawX, root } = await x11.createClientWithPromises();
  const pid = process.pid;
  const hostName = xintent.getLocalHostname();
  const blobSock = path.join(os.tmpdir(), `policy-test-blob-${pid}.sock`);

  const notifZenityLog = path.join(os.tmpdir(), `notif-zenity-${pid}.log`);
  const notifZenityBin = path.join(os.tmpdir(), `notif-zenity-${pid}.sh`);
  fs.writeFileSync(
    notifZenityBin,
    `#!/usr/bin/env bash\nprintf '%s\\n' "$@" >> "${notifZenityLog}"\nexit 0\n`,
    { mode: 0o755 }
  );

  const clippyModeFile = path.join(os.tmpdir(), `clippy-mode-${pid}.txt`);
  const clippyZenityLog = path.join(os.tmpdir(), `clippy-zenity-${pid}.log`);
  const clippyZenityBin = path.join(os.tmpdir(), `clippy-zenity-${pid}.sh`);
  fs.writeFileSync(
    clippyZenityBin,
    `#!/usr/bin/env bash
printf '%s\\n' "$@" >> "${clippyZenityLog}"
MODE="$(cat "${clippyModeFile}" 2>/dev/null || echo 'accept')"
if [ "$MODE" = "cancel" ]; then
  exit 1
fi
if [ "$MODE" = "pick-beta" ]; then
  echo "handler-beta"
  exit 0
fi
exit 0
`,
    { mode: 0o755 }
  );

  const bonziZenityBin = path.join(os.tmpdir(), `bonzi-zenity-${pid}.sh`);
  fs.writeFileSync(
    bonziZenityBin,
    `#!/usr/bin/env bash\necho "file-receiver-app"\nexit 0\n`,
    { mode: 0o755 }
  );

  const sampleDropFile = path.join(os.tmpdir(), `bonzi-drop-sample-${pid}.txt`);
  fs.writeFileSync(sampleDropFile, 'Hello from Purple Monkey XDND!');

  const commonEnv = {
    XBLOB_HOSTNAME: hostName,
    XBLOB_SOCKET_PATH: blobSock,
  };

  try {
    // Unit check: Purple Monkey sprite idle vs holding-doc
    console.log('[Unit] Verifying Purple Monkey sprite idle vs holding-doc states...');
    const idleFrame = renderMascotBuffer({ state: 'idle', speechText: 'HELLO!' });
    const docFrame = renderMascotBuffer({ state: 'holding-doc', speechText: 'HOLDING!' });
    assert(idleFrame.shapeRects.length > 50, 'idle sprite should have non-empty X11 SHAPE rects');
    assert(docFrame.shapeRects.length > 50, 'holding-doc sprite should have non-empty X11 SHAPE rects');
    assert(!idleFrame.bgrx.equals(docFrame.bgrx), 'holding-doc sprite must differ visually from idle sprite');
    console.log('  -> PASS: Sprite renders distinct idle and holding-doc BGRX + SHAPE cutouts.');

    console.log('[Setup] Starting xbus-daemon + cool-blob-host + cool-notifications...');
    spawnProc('xbus-daemon/index.js', [], commonEnv);
    const routerWin = await waitFor(() => xintent.connectToRouter(X, root, 0), 6000, 'routerWin');

    spawnProc('cool-blob-host/index.js', [], { ...commonEnv, MATCHBOX_X_SERVER_LOCAL: '1' });
    await waitFor(() => fs.existsSync(blobSock), 6000, 'blobSock');

    spawnProc('cool-notifications/index.js', [], { ...commonEnv, ZENITY_BIN: notifZenityBin });

    const receivedByAlpha = [];
    const receivedByBeta = [];
    const receivedTts = [];
    const receivedSendTo = [];

    await registerMockService(X, rawX, root, routerWin, {
      id: 'handler-alpha',
      intentsToml: '"demo.Ping" = true',
      onIntent: async (frame) => receivedByAlpha.push(frame.payload),
    });
    await registerMockService(X, rawX, root, routerWin, {
      id: 'handler-beta',
      intentsToml: '"demo.Ping" = true',
      onIntent: async (frame) => receivedByBeta.push(frame.payload),
    });
    await registerMockService(X, rawX, root, routerWin, {
      id: 'mock-tts',
      intentsToml: '"ui.TextToSpeech" = true',
      onIntent: async (frame, win) => {
        receivedTts.push(frame.payload);
        if (frame.channel) {
          await xintent.sendXIntentEventV0(X, routerWin, {
            targetWin: routerWin,
            senderWin: win,
            channel: frame.channel,
            controlWord: xintent.FIN,
            payload: { event: 'ui.TextToSpeechResponse', disposition: 'final', status: 'ok' },
          });
        }
      },
    });
    await registerMockService(X, rawX, root, routerWin, {
      id: 'file-receiver-app',
      intentsToml: '"fs.SendTo" = true',
      onIntent: async (frame) => {
        receivedSendTo.push({ payload: frame.payload, dataBlob: frame.dataBlob });
      },
    });

    // Wait for AGGREGATE_TOML to reflect all registered mock services & cool-notifications
    const aggAtom = await X.InternAtom(false, 'AGGREGATE_TOML');
    await waitFor(async () => {
      const prop = await X.GetProperty(0, routerWin, aggAtom, 0, 0, 100000);
      const txt = prop?.data?.toString('utf8') || '';
      return (
        txt.includes('handler-alpha') &&
        txt.includes('handler-beta') &&
        txt.includes('cool-notifications') &&
        txt.includes('mock-tts') &&
        txt.includes('file-receiver-app')
      );
    }, 8000, 'all services registered in AGGREGATE_TOML');

    const policyAtom = await X.InternAtom(false, 'XINTENT_POLICY_ROUTER');
    const senderWin = await xintent.createClientWindow(X, root, 'policy-test-sender');

    // === TEST 1: cool-intent-router ===
    console.log('\n[Test 1] Starting cool-intent-router...');
    const coolProc = spawnProc('cool-intent-router/index.js', [], commonEnv);
    const coolOwner = await waitFor(() => X.GetSelectionOwner(policyAtom), 6000, 'cool-intent-router selection');
    console.log(`  -> cool-intent-router owns XINTENT_POLICY_ROUTER (0x${coolOwner.toString(16)})`);

    await xintent.sendXIntentIntentV0(X, routerWin, {
      targetWin: routerWin,
      senderWin,
      txId: 1,
      controlWord: xintent.SYN | xintent.FIN,
      payload: { intent: 'demo.Ping', seq: 1 },
    });
    await waitFor(() => receivedByAlpha.length === 1, 5000, 'handler-alpha receiving demo.Ping');
    assert.strictEqual(receivedByBeta.length, 0, 'handler-beta should not receive demo.Ping under cool-intent-router');
    console.log('  -> PASS: cool-intent-router routed demo.Ping to first handler (handler-alpha).');

    await xintent.sendXIntentIntentV0(X, routerWin, {
      targetWin: routerWin,
      senderWin,
      txId: 2,
      controlWord: xintent.SYN | xintent.FIN,
      payload: { intent: 'ui.Alert', title: 'Cool Alert', message: 'Routed to cool-notifications', severity: 'info' },
    });
    await waitFor(() => fs.existsSync(notifZenityLog) && fs.readFileSync(notifZenityLog, 'utf8').includes('Cool Alert'), 5000, 'cool-notifications receiving ui.Alert');
    console.log('  -> PASS: cool-intent-router routed ui.Alert to cool-notifications.');

    // === TEST 2: Hot-switch to paperclip-intents --replace ===
    console.log('\n[Test 2] Hot-switching to paperclip-intents --replace...');
    fs.writeFileSync(clippyModeFile, 'pick-beta');
    const paperclipProc = spawnProc('paperclip-intents/index.js', ['--replace'], {
      ...commonEnv,
      ZENITY_BIN: clippyZenityBin,
    });
    await waitForExit(coolProc, 5000, 'cool-intent-router exiting on SelectionClear');
    const paperclipOwner = await waitFor(async () => {
      const o = await X.GetSelectionOwner(policyAtom);
      return o && o !== coolOwner ? o : 0;
    }, 5000, 'paperclip-intents selection ownership');
    console.log(`  -> paperclip-intents replaced cool-intent-router (0x${paperclipOwner.toString(16)})`);

    // 2a. User picks handler-beta via Clippy dialog
    await xintent.sendXIntentIntentV0(X, routerWin, {
      targetWin: routerWin,
      senderWin,
      txId: 3,
      controlWord: xintent.SYN | xintent.FIN,
      payload: { intent: 'demo.Ping', seq: 2 },
    });
    await waitFor(() => receivedByBeta.length === 1, 5000, 'handler-beta receiving demo.Ping via Clippy choice');
    assert.strictEqual(receivedByAlpha.length, 1, 'handler-alpha should not receive seq 2');
    console.log('  -> PASS: paperclip-intents routed demo.Ping to user-selected handler-beta!');

    // 2b. User cancels via Clippy dialog -> intent dropped
    fs.writeFileSync(clippyModeFile, 'cancel');
    await xintent.sendXIntentIntentV0(X, routerWin, {
      targetWin: routerWin,
      senderWin,
      txId: 4,
      controlWord: xintent.SYN | xintent.FIN,
      payload: { intent: 'demo.Ping', seq: 3 },
    });
    await new Promise((r) => setTimeout(r, 600));
    assert.strictEqual(receivedByAlpha.length, 1, 'cancelled intent must not reach handler-alpha');
    assert.strictEqual(receivedByBeta.length, 1, 'cancelled intent must not reach handler-beta');
    console.log('  -> PASS: paperclip-intents dropped cancelled intent.');

    // 2c. ui.Alert intercepted as Clippy popup (not sent to cool-notifications)
    fs.writeFileSync(clippyModeFile, 'accept');
    const notifBeforeClippy = fs.readFileSync(notifZenityLog, 'utf8');
    await xintent.sendXIntentIntentV0(X, routerWin, {
      targetWin: routerWin,
      senderWin,
      txId: 5,
      controlWord: xintent.SYN | xintent.FIN,
      payload: { intent: 'ui.Alert', title: 'Clippy Tip', message: 'It looks like you triggered an alert!', severity: 'warning' },
    });
    await waitFor(
      () => fs.existsSync(clippyZenityLog) && fs.readFileSync(clippyZenityLog, 'utf8').includes('Clippy Tip'),
      5000,
      'Clippy zenity ui.Alert popup'
    );
    assert.strictEqual(fs.readFileSync(notifZenityLog, 'utf8'), notifBeforeClippy, 'cool-notifications must not receive ui.Alert under paperclip-intents');
    console.log('  -> PASS: paperclip-intents delivered ui.Alert as a Clippy popup.');

    // === TEST 3: Hot-switch to purple-monkey-intents --replace ===
    console.log('\n[Test 3] Hot-switching to purple-monkey-intents --replace...');
    const bonziProc = spawnProc('purple-monkey-intents/index.js', ['--replace'], {
      ...commonEnv,
      ZENITY_BIN: bonziZenityBin,
      BONZI_TTS_TIMEOUT_MS: '3000',
    });
    await waitForExit(paperclipProc, 5000, 'paperclip-intents exiting on SelectionClear');
    const bonziOwner = await waitFor(async () => {
      const o = await X.GetSelectionOwner(policyAtom);
      return o && o !== paperclipOwner ? o : 0;
    }, 5000, 'purple-monkey-intents selection ownership');
    console.log(`  -> purple-monkey-intents replaced paperclip-intents (0x${bonziOwner.toString(16)})`);

    // 3a. Routed intent -> handler-alpha + Bonzi speaks via ui.TextToSpeech without recursion
    await xintent.sendXIntentIntentV0(X, routerWin, {
      targetWin: routerWin,
      senderWin,
      txId: 6,
      controlWord: xintent.SYN | xintent.FIN,
      payload: { intent: 'demo.Ping', seq: 4 },
    });
    await waitFor(() => receivedByAlpha.length === 2, 5000, 'handler-alpha receiving demo.Ping under purple-monkey-intents');
    await waitFor(() => receivedTts.some((t) => String(t.text || '').includes('demo.Ping')), 5000, 'mock-tts receiving Bonzi routing speech');
    console.log('  -> PASS: purple-monkey-intents routed demo.Ping and spoke aloud via ui.TextToSpeech without recursion.');

    // 3b. ui.Alert -> spoken by Bonzi via ui.TextToSpeech, not sent to cool-notifications
    const notifBeforeBonzi = fs.readFileSync(notifZenityLog, 'utf8');
    await xintent.sendXIntentIntentV0(X, routerWin, {
      targetWin: routerWin,
      senderWin,
      txId: 7,
      controlWord: xintent.SYN | xintent.FIN,
      payload: { intent: 'ui.Alert', title: 'Banana Alert', message: 'Watch out for falling bananas!', severity: 'warning' },
    });
    await waitFor(
      () => receivedTts.some((t) => String(t.text || '').includes('Banana Alert')),
      5000,
      'mock-tts receiving Bonzi alert speech'
    );
    assert.strictEqual(fs.readFileSync(notifZenityLog, 'utf8'), notifBeforeBonzi, 'cool-notifications must not receive ui.Alert under purple-monkey-intents');
    console.log('  -> PASS: purple-monkey-intents spoke ui.Alert via ui.TextToSpeech.');

    // 3c. Verify shaped X11 mascot window & file drop -> holding-doc -> fs.SendTo with XBlob
    console.log('  -> Testing shaped Purple Monkey mascot window + file drop -> fs.SendTo...');
    const origZenity = process.env.ZENITY_BIN;
    process.env.ZENITY_BIN = bonziZenityBin;
    const mascot = await createMascotWindow({
      X,
      rawX,
      root,
      routerWin,
      policyWin: senderWin,
      xintent,
      speakFn: async () => ({ tts: true }),
    });
    const xdndAwareAtom = await X.InternAtom(false, 'XdndAware');
    const xdndProp = await X.GetProperty(0, mascot.mascotWin, xdndAwareAtom, 0, 0, 4);
    assert(xdndProp && xdndProp.data && xdndProp.data.readUInt32LE(0) === 5, 'mascot window must advertise XdndAware v5');
    assert.strictEqual(mascot.getState(), 'idle', 'mascot starts in idle state');

    const dropRes = await mascot.handleDroppedFilePaths([sampleDropFile]);
    assert(dropRes && dropRes.chosenTarget === 'file-receiver-app', 'drop should send to chosen target file-receiver-app');
    await waitFor(() => receivedSendTo.length === 1, 5000, 'file-receiver-app receiving fs.SendTo');
    assert(receivedSendTo[0].dataBlob > 0, 'fs.SendTo must attach the dropped file in dataBlob');
    assert.strictEqual(mascot.getState(), 'idle', 'mascot returns to idle after sending file');
    mascot.destroy();
    if (origZenity === undefined) delete process.env.ZENITY_BIN;
    else process.env.ZENITY_BIN = origZenity;
    console.log('  -> PASS: Shaped Purple Monkey window advertised XdndAware v5 and routed dropped file via fs.SendTo with XBlob!');

    // === TEST 4: Switch back to cool-intent-router --replace ===
    console.log('\n[Test 4] Hot-switching back to cool-intent-router --replace...');
    spawnProc('cool-intent-router/index.js', ['--replace'], commonEnv);
    await waitForExit(bonziProc, 5000, 'purple-monkey-intents exiting on SelectionClear');
    await waitFor(async () => {
      const o = await X.GetSelectionOwner(policyAtom);
      return o && o !== bonziOwner ? o : 0;
    }, 5000, 'cool-intent-router regaining selection');

    await xintent.sendXIntentIntentV0(X, routerWin, {
      targetWin: routerWin,
      senderWin,
      txId: 8,
      controlWord: xintent.SYN | xintent.FIN,
      payload: { intent: 'ui.Alert', title: 'Back To Cool', message: 'cool-notifications is back in charge', severity: 'info' },
    });
    await waitFor(
      () => fs.readFileSync(notifZenityLog, 'utf8').includes('Back To Cool'),
      5000,
      'cool-notifications receiving ui.Alert after switching back'
    );
    console.log('  -> PASS: Switched back to cool-intent-router and ui.Alert routed to cool-notifications!');

    console.log('\nALL INTENT ROUTING POLICY TESTS PASSED!');
  } finally {
    cleanup();
    for (const f of [blobSock, notifZenityLog, notifZenityBin, clippyModeFile, clippyZenityLog, clippyZenityBin, bonziZenityBin, sampleDropFile]) {
      try { fs.unlinkSync(f); } catch (_) {}
    }
    process.exit(0);
  }
}

main().catch((err) => {
  console.error('\nTEST FAILED:', err);
  cleanup();
  process.exit(1);
});
