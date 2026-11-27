// test_atd_data_transfer.js - End-to-End Android ATD Data Transfer (ui.Copy & fs.SendTo) Test
// Verifies Flammenwerfer advertises ui.Copy & fs.SendTo, receives desktop transfers via final-copy-pro.js,
// pops up Android notifications, opens the Save/Share/Copy screen, and copies/saves/shares the data.
const assert = require('assert');
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

const HTTP_PORT = parseInt(process.env.PORT || process.env.XINTENT_PORT || '12358', 10);
const HTTP_BASE_URL = `http://localhost:${HTTP_PORT}`;
const XVFB_DISPLAY = process.env.XVFB_DISPLAY || ':98';
const ADB_BIN = '/home/user/Android/Sdk/platform-tools/adb';
const EMULATOR_BIN = '/home/user/Android/Sdk/emulator/emulator';
const ATD_AVD_NAME = process.env.ATD_AVD_NAME || 'flammenwerfer_atd';
const GLOBAL_TIMEOUT_MS = 120000;

let xvfbProc = null;
let lighterProc = null;
let instrumentProc = null;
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

function fetchTagsJson() {
  return new Promise((resolve) => {
    http.get(`${HTTP_BASE_URL}/api/tags`, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        try { resolve(JSON.parse(body)); } catch (_) { resolve(null); }
      });
    }).on('error', () => resolve(null));
  });
}

async function waitForFlammenwerferAdvertised(timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const tags = await fetchTagsJson();
    const copyApps = tags?.intents?.['ui.Copy'] || [];
    const sendToApps = tags?.intents?.['fs.SendTo'] || [];
    if (copyApps.includes('user-phone:flammenwerfer') && sendToApps.includes('user-phone:flammenwerfer')) {
      return tags;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Timed out waiting for user-phone:flammenwerfer to advertise ui.Copy and fs.SendTo in /api/tags');
}

async function cleanup() {
  if (globalTimeoutTimer) clearTimeout(globalTimeoutTimer);
  for (const proc of [instrumentProc, lighterProc]) {
    if (proc) try { proc.kill('SIGTERM'); } catch (_) {}
  }
  await new Promise((r) => setTimeout(r, 200));
  for (const proc of [instrumentProc, lighterProc, xvfbProc, spawnedEmulatorProc]) {
    if (proc) try { proc.kill('SIGKILL'); } catch (_) {}
  }
  try { execSync(`fuser -k ${HTTP_PORT}/tcp 2>/dev/null || true`); } catch (_) {}
  await new Promise((r) => setTimeout(r, 200));
}

async function runTest() {
  console.log('=== Starting ATD Flammenwerfer Data Transfer (ui.Copy & fs.SaveAs) E2E Test ===');
  process.env.PORT = String(HTTP_PORT);
  process.env.XINTENT_PORT = String(HTTP_PORT);

  try { execSync(`fuser -k ${HTTP_PORT}/tcp 2>/dev/null || true`); } catch (_) {}

  globalTimeoutTimer = setTimeout(async () => {
    console.error('\n!!! GLOBAL TEST TIMEOUT EXCEEDED !!!');
    await cleanup();
    process.exit(1);
  }, GLOBAL_TIMEOUT_MS);

  // 1. Boot / verify ATD emulator & install updated debug + androidTest APKs
  await ensureAtdEmulatorOnline();
  execSync(`${ADB_BIN} reverse tcp:${HTTP_PORT} tcp:${HTTP_PORT}`);
  const appApk = path.join(__dirname, '..', 'Flammenwerfer', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
  const testApk = path.join(__dirname, '..', 'Flammenwerfer', 'app', 'build', 'outputs', 'apk', 'androidTest', 'debug', 'app-debug-androidTest.apk');
  execSync(`${ADB_BIN} install -r "${appApk}"`, { stdio: 'inherit' });
  execSync(`${ADB_BIN} install -r "${testApk}"`, { stdio: 'inherit' });
  try {
    execSync(`${ADB_BIN} shell pm grant org.xintent.flammenwerfer android.permission.POST_NOTIFICATIONS`);
  } catch (_) {}
  console.log(`[Step 1] ATD emulator online, APKs installed, POST_NOTIFICATIONS granted, adb reverse tcp:${HTTP_PORT} active`);

  // 2. Start Xvfb and cool-service-lighter (xbus-daemon + cool-http-bridge)
  xvfbProc = spawn('Xvfb', [XVFB_DISPLAY, '-screen', '0', '1280x1024x24'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 400));
  process.env.DISPLAY = XVFB_DISPLAY;

  const lighterScript = path.join(__dirname, '..', 'cool-service-lighter', 'index.js');
  lighterProc = spawn('bun', [lighterScript], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, DISPLAY: XVFB_DISPLAY, PORT: String(HTTP_PORT), XINTENT_PORT: String(HTTP_PORT) },
    stdio: process.env.DEBUG_LOGS ? 'inherit' : 'ignore',
  });
  await pollHttpReady();
  console.log(`[Step 2] cool-http-bridge & xbus-daemon online on port ${HTTP_PORT} (Display ${XVFB_DISPLAY})`);

  // 3. Launch DataTransferInstrumentedTest on ATD emulator (connects WS and advertises ui.Copy & fs.SaveAs)
  let instrumentOutput = '';
  const instrumentPromise = new Promise((resolve, reject) => {
    instrumentProc = spawn(
      ADB_BIN,
      [
        'shell',
        'am',
        'instrument',
        '-w',
        '-r',
        '-e',
        'class',
        'org.xintent.flammenwerfer.DataTransferInstrumentedTest#advertiseAndHandleUiCopyAndFsSaveAsDataTransfers',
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
    instrumentProc.stdout.on('data', (chunk) => {
      instrumentOutput += chunk.toString('utf8');
    });
    instrumentProc.stderr.on('data', (chunk) => {
      instrumentOutput += chunk.toString('utf8');
    });
    instrumentProc.on('close', (code) => resolve({ code, output: instrumentOutput }));
    instrumentProc.on('error', reject);
  });

  // 4. Wait until Flammenwerfer advertises ui.Copy and fs.SaveAs in /api/tags
  await waitForFlammenwerferAdvertised();
  console.log('[Step 3] Verified /api/tags advertises user-phone:flammenwerfer for ui.Copy and fs.SaveAs!');

  // 5. Send desktop ui.Copy text transfer via final-copy-pro.js (real X11 + XBlob path)
  const finalCopyScript = path.join(__dirname, '..', 'final-copy-pro.js');
  console.log('[Step 4] Sending ui.Copy text transfer via final-copy-pro.js...');
  execSync(
    `bun "${finalCopyScript}" --intent ui.Copy --app user-phone:flammenwerfer --echo "Hello from desktop ui.Copy 2026!"`,
    {
      cwd: path.join(__dirname, '..'),
      env: { ...process.env, DISPLAY: XVFB_DISPLAY, PORT: String(HTTP_PORT), XINTENT_PORT: String(HTTP_PORT) },
      stdio: 'inherit',
    }
  );

  // 6. Send desktop fs.SendTo binary PNG file transfer via final-copy-pro.js
  const samplePngPath = '/tmp/test_transfer_sample.png';
  const samplePngBytes = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
  ]);
  fs.writeFileSync(samplePngPath, samplePngBytes);

  await new Promise((r) => setTimeout(r, 1000));
  console.log('[Step 5] Sending fs.SendTo binary PNG transfer via final-copy-pro.js...');
  execSync(
    `bun "${finalCopyScript}" --intent fs.SendTo --app user-phone:flammenwerfer "${samplePngPath}"`,
    {
      cwd: path.join(__dirname, '..'),
      env: { ...process.env, DISPLAY: XVFB_DISPLAY, PORT: String(HTTP_PORT), XINTENT_PORT: String(HTTP_PORT) },
      stdio: 'inherit',
    }
  );

  // 7. Wait for ATD instrumented test to finish verifying notifications, Save/Share/Copy screen, and Android Clipboard/SAF/Share intents
  const result = await instrumentPromise;
  console.log(`[Step 6] ATD Instrumented Test output:\n${result.output.trim()}`);
  assert(
    result.output.includes('OK (1 test)'),
    `Expected DataTransferInstrumentedTest to pass with 'OK (1 test)', got:\n${result.output}`
  );

  console.log('\n====================================================================================================');
  console.log('=== ATD Flammenwerfer Data Transfer (ui.Copy & fs.SaveAs) E2E TEST PASSED!                       ===');
  console.log('====================================================================================================\n');
}

runTest()
  .then(async () => {
    await cleanup();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('\n!!! ATD Flammenwerfer Data Transfer E2E TEST FAILED !!!\n', err);
    await cleanup();
    process.exit(1);
  });
