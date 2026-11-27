// test_atd_process_text_bible.js - End-to-End Android ATD Long-Tap PROCESS_TEXT (Action 2: cool-bible) Test
// Tests long-tapping "[Mt 28:20]" in a textbox in Flammenwerfer on ATD -> tapping "XIntent Action 2" -> pulling Matthew 28:20 from cool-bible into the textbox
const assert = require('assert');
const { spawn, execSync } = require('child_process');
const http = require('http');
const path = require('path');

const HTTP_PORT = parseInt(process.env.PORT || process.env.XINTENT_PORT || '12358', 10);
const HTTP_BASE_URL = `http://localhost:${HTTP_PORT}`;
const XVFB_DISPLAY = process.env.XVFB_DISPLAY || ':98';
const ADB_BIN = '/home/user/Android/Sdk/platform-tools/adb';
const EMULATOR_BIN = '/home/user/Android/Sdk/emulator/emulator';
const ATD_AVD_NAME = process.env.ATD_AVD_NAME || 'flammenwerfer_atd';
const GLOBAL_TIMEOUT_MS = 90000;

let xvfbProc = null;
let lighterProc = null;
let bibleProc = null;
let espressoProc = null;
let spawnedEmulatorProc = null;
let globalTimeoutTimer = null;

async function ensureAtdEmulatorOnline() {
  const devicesOut = execSync(`${ADB_BIN} devices`).toString('utf8');
  if (devicesOut.includes('emulator-')) {
    return;
  }
  console.log(`[Step 1] Booting headless ATD emulator (${ATD_AVD_NAME})...`);
  spawnedEmulatorProc = spawn(
    EMULATOR_BIN,
    ['-avd', ATD_AVD_NAME, '-no-window', '-no-audio', '-no-boot-anim', '-no-snapshot', '-gpu', 'swiftshader_indirect'],
    {
      env: { ...process.env, ANDROID_SDK_ROOT: '/home/user/Android/Sdk' },
      stdio: 'ignore',
    }
  );
  const startWait = Date.now();
  while (Date.now() - startWait < 60000) {
    try {
      const bootProp = execSync(`${ADB_BIN} shell getprop sys.boot_completed 2>/dev/null`).toString('utf8').trim();
      if (bootProp === '1') return;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Timed out waiting for ATD emulator ${ATD_AVD_NAME} to finish booting`);
}

function pollHttpReady(maxTimeoutMs = 20000) {
  const startTime = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      http.get(`${HTTP_BASE_URL}/api/tags`, (res) => {
        if (res.statusCode === 200) return resolve();
        if (Date.now() - startTime > maxTimeoutMs) return reject(new Error('HTTP bridge readiness poll timed out'));
        setTimeout(check, 250);
      }).on('error', () => {
        if (Date.now() - startTime > maxTimeoutMs) return reject(new Error('HTTP bridge readiness poll timed out'));
        setTimeout(check, 250);
      });
    };
    check();
  });
}

async function cleanup() {
  if (globalTimeoutTimer) clearTimeout(globalTimeoutTimer);
  for (const proc of [espressoProc, bibleProc, lighterProc]) {
    if (proc) {
      try { proc.kill('SIGTERM'); } catch (_) {}
    }
  }
  await new Promise((r) => setTimeout(r, 200));
  for (const proc of [espressoProc, bibleProc, lighterProc, xvfbProc, spawnedEmulatorProc]) {
    if (proc) {
      try { proc.kill('SIGKILL'); } catch (_) {}
    }
  }
  try {
    execSync(`fuser -k ${HTTP_PORT}/tcp 2>/dev/null || true`);
  } catch (_) {}
  await new Promise((r) => setTimeout(r, 200));
}

async function runTest() {
  console.log('=== Starting ATD Long-Tap PROCESS_TEXT -> XIntent Action 2 (cool-bible) [Mt 28:20] Test ===');
  process.env.PORT = String(HTTP_PORT);
  process.env.XINTENT_PORT = String(HTTP_PORT);

  try {
    execSync(`fuser -k ${HTTP_PORT}/tcp 2>/dev/null || true`);
  } catch (_) {}

  globalTimeoutTimer = setTimeout(async () => {
    console.error('\n!!! GLOBAL TEST TIMEOUT EXCEEDED !!!');
    await cleanup();
    process.exit(1);
  }, GLOBAL_TIMEOUT_MS);

  // 1. Unit-verify cool-bible bracketed reference lookup
  const bible = require('../cool-bible/bible.js');
  const directLookup = bible.lookupReferenceFormatted('[Mt 28:20]');
  assert(
    directLookup.includes('Teaching them to observe all things whatsoever I have commanded you: and, lo, I am with you alway, even unto the end of the world. Amen.'),
    `Expected cool-bible lookupReferenceFormatted('[Mt 28:20]') to return Matthew 28:20, got: ${directLookup}`
  );
  console.log(`[Step 1] Verified cool-bible parses bracketed '[Mt 28:20]' -> "${directLookup.trim()}"`);

  // 2. Ensure ATD emulator is online and configure adb reverse tunnel
  await ensureAtdEmulatorOnline();
  execSync(`${ADB_BIN} reverse tcp:${HTTP_PORT} tcp:${HTTP_PORT}`);
  console.log(`[Step 2] Verified ATD Android emulator online and set up adb reverse tcp:${HTTP_PORT} -> tcp:${HTTP_PORT}`);

  // 3. Start Xvfb :98 and cool-service-lighter + cool-bible
  xvfbProc = spawn('Xvfb', [XVFB_DISPLAY, '-screen', '0', '1280x1024x24'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 400));
  process.env.DISPLAY = XVFB_DISPLAY;

  const lighterScript = path.join(__dirname, '..', 'cool-service-lighter', 'index.js');
  lighterProc = spawn('bun', [lighterScript], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env,
      DISPLAY: XVFB_DISPLAY,
      PORT: String(HTTP_PORT),
    },
    stdio: process.env.DEBUG_LOGS ? 'inherit' : 'ignore',
  });

  await pollHttpReady();

  const bibleScript = path.join(__dirname, '..', 'cool-bible', 'index.js');
  bibleProc = spawn('bun', [bibleScript], {
    cwd: path.join(__dirname, '..', 'cool-bible'),
    env: {
      ...process.env,
      DISPLAY: XVFB_DISPLAY,
    },
    stdio: process.env.DEBUG_LOGS ? 'inherit' : 'ignore',
  });
  await new Promise((r) => setTimeout(r, 800));
  console.log(`[Step 3] cool-http-bridge & cool-bible daemon online on port ${HTTP_PORT} (Display ${XVFB_DISPLAY})`);

  // 4. Run ProcessTextBibleEspressoTest on the ATD emulator
  console.log('[Step 4] Running ProcessTextBibleEspressoTest on ATD emulator (long-tap [Mt 28:20] -> XIntent Action 2 -> cool-bible)...');
  let espressoOutput = '';
  const espressoResult = await new Promise((resolve, reject) => {
    espressoProc = spawn(
      ADB_BIN,
      [
        'shell',
        'am',
        'instrument',
        '-w',
        '-r',
        '-e',
        'class',
        'org.xintent.flammenwerfer.ProcessTextBibleEspressoTest#longTapProcessTextAction2PullsMt2820IntoTextbox',
        '-e',
        'serverUrl',
        `http://127.0.0.1:${HTTP_PORT}`,
        '-e',
        'hostname',
        'user-phone',
        'org.xintent.flammenwerfer.test/androidx.test.runner.AndroidJUnitRunner',
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
    espressoProc.stdout.on('data', (chunk) => {
      espressoOutput += chunk.toString('utf8');
    });
    espressoProc.stderr.on('data', (chunk) => {
      espressoOutput += chunk.toString('utf8');
    });
    espressoProc.on('close', (code) => resolve({ code, output: espressoOutput }));
    espressoProc.on('error', reject);
  });

  console.log(`[Step 4] ATD Espresso output:\n${espressoResult.output.trim()}`);
  assert(
    espressoResult.output.includes('OK (1 test)'),
    `Expected ProcessTextBibleEspressoTest on ATD emulator to pass with 'OK (1 test)', got:\n${espressoResult.output}`
  );
  console.log('[Step 5] Verified long-tap PROCESS_TEXT -> XIntent Action 2 pulled [Mt 28:20] from cool-bible into the Flammenwerfer textbox!');

  console.log('\n====================================================================================================');
  console.log('=== ATD Long-Tap PROCESS_TEXT -> XIntent Action 2 (cool-bible: [Mt 28:20]) TEST PASSED!          ===');
  console.log('====================================================================================================\n');
}

runTest()
  .then(async () => {
    await cleanup();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('\n!!! ATD PROCESS_TEXT cool-bible TEST FAILED !!!\n', err);
    await cleanup();
    process.exit(1);
  });
