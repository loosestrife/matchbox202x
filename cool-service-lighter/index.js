// cool-service-lighter/index.js
const os = require('os');
const TOML = require('@iarna/toml');
const x11 = require('../x11-promises/x11-promises');
const xintent = require('../x11-promises/xintent');
const { Logger } = require('../server-tools');
const pickFiles = require('./file-picker');
const xaudioNode = require('./xaudio-node');
const supervisor = require('./process-supervisor');
const launcher = require('./daemon-launcher');
const dispatcher = require('./intent-dispatcher');
const registry = require('./intent-registry');

const logger = new Logger({ module: 'index.js' });
xintent.init({ logger: new Logger({ module: 'libxintent' }) });
logger.setProjectName('cool-service-lighter');

function parseCliArgs(argv = process.argv.slice(2), env = process.env) {
  const opts = {
    replace: false,
    intentRouter: env.INTENT_ROUTER || null,
    blobHost: env.BLOB_HOST || null,
    busmaster: env.XCHANNEL_BUSMASTER || null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--replace') {
      opts.replace = true;
    } else if (arg === '--intent-router' && i + 1 < argv.length) {
      opts.intentRouter = argv[++i];
    } else if (arg.startsWith('--intent-router=')) {
      opts.intentRouter = arg.slice('--intent-router='.length);
    } else if (arg === '--blob-host' && i + 1 < argv.length) {
      opts.blobHost = argv[++i];
    } else if (arg.startsWith('--blob-host=')) {
      opts.blobHost = arg.slice('--blob-host='.length);
    } else if ((arg === '--xchannel-busmaster' || arg === '--busmaster') && i + 1 < argv.length) {
      opts.busmaster = argv[++i];
    } else if (arg.startsWith('--xchannel-busmaster=')) {
      opts.busmaster = arg.slice('--xchannel-busmaster='.length);
    } else if (arg.startsWith('--busmaster=')) {
      opts.busmaster = arg.slice('--busmaster='.length);
    }
  }

  return opts;
}

const cliOptions = parseCliArgs();
const hostname = xintent.getLocalHostname();
const sinkName = `${hostname}-speakers`;
const hasReplaceFlag = cliOptions.replace;

const matchboxToml = `
[app]
id = "cool-service-lighter"

[intents]
"sys.Launch" = true
"fs.PickFile" = true
"fs.PickFilePath" = true

[XAudioSink]
name = "${sinkName}"
`;

const ATOM_MAP_SPEC = {
  xintentIntentV0Atom: 'XINTENT_INTENT_V0',
  xintentEventV0Atom: 'XINTENT_EVENT_V0',
  xaudioPlaySoundBlobAtom: 'XAUDIO_PLAY_V0',
  xaudioPrefetchSoundBlobAtom: 'XAUDIO_PREFETCH_SOUND_BLOB_V0',
  xaudioPlayStreamAtom: 'XAUDIO_PLAY_STREAM_V0',
  xaudioControlStreamAtom: 'XAUDIO_CONTROL_V0',
  xaudioSeekStreamAtom: 'XAUDIO_SEEK_STREAM_V0',
  xblobBroadcastAtom: 'XBLOB_BROADCAST_V0',
  xblobStreamClosedAtom: 'XBLOB_STREAM_CLOSED_V0',
  xblobDestructorAtom: 'XBLOB_DESTRUCTOR_V0',
  xblobCreateResponseAtom: 'XBLOB_CREATE_RESPONSE_V0',
  xintentDataAtom: 'XINTENT_DATA',
};

async function internLighterAtoms(X) {
  const atoms = {};
  for (const [key, atomName] of Object.entries(ATOM_MAP_SPEC)) {
    atoms[key] = await X.InternAtom(false, atomName);
  }
  return atoms;
}

async function startLighter(options = cliOptions) {
  logger.info('got manifesto', TOML.stringify(registry.xintentServicesManifesto));
  supervisor.setupSignalHandlers();

  const { X, rawX, root } = await x11.createClientWithPromises();

  const lighterWin = X.AllocID();
  X.CreateWindow(lighterWin, root, 0, 0, 1, 1, 0, 0, 0, 0, { eventMask: x11.eventMask.PropertyChange });

  const { trackChild } = supervisor;
  await pickFiles.init({ X, lighterWin, trackChild });
  xaudioNode.init({ X, lighterWin, sinkName, trackChild });

  const serviceManifestTomlAtom = await X.InternAtom(false, 'SERVICE_MANIFEST_TOML');
  const matchboxTomlAtom = await X.InternAtom(false, 'MATCHBOX_TOML');
  const netWmPidAtom = await X.InternAtom(false, '_NET_WM_PID');
  const atoms = await internLighterAtoms(X);

  X.ChangeProperty(0, lighterWin, X.atoms.WM_NAME, X.atoms.STRING, 8, 'MATCHBOX_SERVICE_LIGHTER');
  X.ChangeProperty(0, lighterWin, matchboxTomlAtom, X.atoms.STRING, 8, matchboxToml);
  X.ChangeProperty(0, lighterWin, serviceManifestTomlAtom, X.atoms.STRING, 8, TOML.stringify(registry.xintentServicesManifesto));

  const speakersClaim = await xintent.claimManagerSelection(X, lighterWin, 'SESSION_SPEAKERS', {
    replace: options.replace ?? hasReplaceFlag,
  });
  if (speakersClaim.claimed) {
    logger.info(`Claimed SESSION_SPEAKERS selection for lighterWin (0x${lighterWin.toString(16)})`);
  } else {
    logger.info(`SESSION_SPEAKERS already owned by 0x${(speakersClaim.owner || 0).toString(16)}; leaving intact`);
  }

  const pidBuf = Buffer.alloc(4);
  pidBuf.writeUInt32LE(process.pid, 0);
  X.ChangeProperty(0, lighterWin, netWmPidAtom, X.atoms.CARDINAL, 32, pidBuf);
  logger.info(`Registered services on lighterWin (0x${lighterWin.toString(16)})`);

  rawX.on('event', async (ev) => {
    await dispatcher.handleClientMessageEvent({
      ev,
      X,
      lighterWin,
      atoms,
      packageRegistry: registry.packageRegistry,
      pickFiles,
      xaudioNode,
      trackChild,
    });
  });

  const [routerWin] = await Promise.all([
    launcher.ensureXIntentRouter(X, root, {
      busmaster: options.busmaster,
      intentRouter: options.intentRouter,
      replace: options.replace,
    }),
    launcher.ensureHttpBridge(),
    launcher.ensureXdgPortalBridge(),
  ]);

  await launcher.ensureXBlobHost(X, root, {
    blobHost: options.blobHost,
    replace: options.replace,
  });

  if (routerWin) {
    await launcher.launchInitialXhtmlCard(X, routerWin, lighterWin);
  }

  logger.info('Listening for incoming launch intents and XAudio commands...');
}

if (require.main === module) {
  startLighter().catch(console.error);
}

module.exports = {
  parseCliArgs,
  startLighter,
};
