// purple-monkey-intents/mascot-window.js
// Native undecorated shaped X11 window (xeyes-style via X11 SHAPE extension) at bottom-right of screen,
// with clickable buttons and native XDND v5 file drag-and-drop that transforms the purple monkey into
// holding a document and asks where to send the file (fs.SendTo).
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const TOML = require('@iarna/toml');
const { WIDTH, HEIGHT, renderMascotBuffer, hitTestButton } = require('./sprite');
const { Logger } = require('../server-tools');

const logger = new Logger({ module: 'purple-monkey-mascot' });

function parseUriList(rawText) {
  const paths = [];
  for (const line of String(rawText || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (trimmed.startsWith('file://')) {
      try {
        const u = new URL(trimmed);
        paths.push(decodeURIComponent(u.pathname));
      } catch (_) {
        paths.push(decodeURIComponent(trimmed.replace(/^file:\/\//, '')));
      }
    } else if (trimmed.startsWith('/')) {
      paths.push(trimmed);
    }
  }
  return paths;
}

function guessMimeType(filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  const map = {
    '.txt': 'text/plain',
    '.md': 'text/markdown',
    '.json': 'application/json',
    '.html': 'text/html',
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.mp4': 'video/mp4',
  };
  return map[ext] || 'application/octet-stream';
}

function runZenity(args) {
  return new Promise((resolve) => {
    const zenityBin = process.env.ZENITY_BIN || 'zenity';
    let stdout = '';
    let settled = false;
    const proc = spawn(zenityBin, args, { stdio: ['ignore', 'pipe', 'ignore'] });
    if (proc.stdout) {
      proc.stdout.on('data', (chunk) => {
        stdout += chunk.toString('utf8');
      });
    }
    proc.on('error', (err) => {
      if (settled) return;
      settled = true;
      resolve({ spawnError: true, exitCode: -1, stdout: '', error: err.message });
    });
    proc.on('close', (code) => {
      if (settled) return;
      settled = true;
      resolve({ spawnError: false, exitCode: code ?? 1, stdout: stdout.trim() });
    });
  });
}

async function discoverSendToTargets(X, routerWin) {
  const targets = [];
  const seen = new Set();
  if (!X || !routerWin) return targets;
  try {
    const aggAtom = await X.InternAtom(false, 'AGGREGATE_TOML');
    const prop = await X.GetProperty(0, routerWin, aggAtom, 0, 0, 1000000);
    if (!prop || !prop.data || !prop.data.length) return targets;
    const parsed = TOML.parse(prop.data.toString('utf8'));

    const addFromMap = (obj, label) => {
      if (!obj || typeof obj !== 'object') return;
      for (const [id, info] of Object.entries(obj)) {
        const intents = info?.intents || {};
        if (intents['fs.SendTo'] || intents['fs.Open']) {
          const appId = info?.app?.id || id;
          if (appId && !seen.has(appId)) {
            seen.add(appId);
            targets.push({ id: appId, status: label });
          }
        }
      }
    };

    if (parsed.intents) {
      for (const intentKey of ['fs.SendTo', 'fs.Open']) {
        const list = parsed.intents[intentKey];
        if (Array.isArray(list)) {
          for (const item of list) {
            const appId = typeof item === 'string' ? item : item?.app || item?.id || item?.packageName;
            if (appId && !seen.has(appId)) {
              seen.add(appId);
              targets.push({ id: appId, status: intentKey });
            }
          }
        }
      }
    }
    addFromMap(parsed.windows, 'running');
    addFromMap(parsed.apps, 'app');
    addFromMap(parsed.packages, 'launchable');
  } catch (err) {
    logger.warn(`Failed reading AGGREGATE_TOML for fs.SendTo targets: ${err.message}`);
  }
  return targets;
}

async function createMascotWindow({ X, rawX, root, routerWin, policyWin, xintent, speakFn, onButtonAction }) {
  const screen = rawX.display?.screen?.[0];
  const screenW = screen?.pixel_width || 1280;
  const screenH = screen?.pixel_height || 720;
  const depth = screen?.root_depth || 24;

  let winX = Math.max(0, screenW - WIDTH - 24);
  let winY = Math.max(0, screenH - HEIGHT - 48);

  const mascotWin = X.AllocID();
  const gc = X.AllocID();

  const x11 = require('x11');
  const eventMask =
    x11.eventMask.Exposure |
    x11.eventMask.ButtonPress |
    x11.eventMask.ButtonRelease |
    x11.eventMask.PointerMotion |
    x11.eventMask.LeaveWindow |
    x11.eventMask.StructureNotify;

  X.CreateWindow(mascotWin, root, winX, winY, WIDTH, HEIGHT, 0, 0, 0, 0, {
    backgroundPixel: 0x000000,
    eventMask,
  });
  X.CreateGC(gc, mascotWin, {});

  // Intern window hints & XDND atoms
  const atomNames = [
    '_MOTIF_WM_HINTS',
    '_NET_WM_WINDOW_TYPE',
    '_NET_WM_WINDOW_TYPE_UTILITY',
    '_NET_WM_STATE',
    '_NET_WM_STATE_ABOVE',
    '_NET_WM_STATE_STICKY',
    '_NET_WM_PID',
    'XdndAware',
    'XdndEnter',
    'XdndPosition',
    'XdndStatus',
    'XdndLeave',
    'XdndDrop',
    'XdndFinished',
    'XdndSelection',
    'XdndActionCopy',
    'text/uri-list',
    'UTF8_STRING',
    'BONZI_XDND_DATA',
  ];
  const A = {};
  await Promise.all(
    atomNames.map(async (name) => {
      A[name] = await X.InternAtom(false, name);
    })
  );

  // Undecorated borderless window hints (like xeyes) + always on top + sticky
  X.ChangeProperty(0, mascotWin, X.atoms.WM_NAME, X.atoms.STRING, 8, 'Purple Monkey Intents');

  const motifHints = Buffer.alloc(20);
  motifHints.writeUInt32LE(2, 0); // MWM_HINTS_DECORATIONS
  motifHints.writeUInt32LE(0, 8); // decorations = 0 (none)
  X.ChangeProperty(0, mascotWin, A._MOTIF_WM_HINTS, A._MOTIF_WM_HINTS, 32, motifHints);

  const winTypeBuf = Buffer.alloc(4);
  winTypeBuf.writeUInt32LE(A._NET_WM_WINDOW_TYPE_UTILITY, 0);
  X.ChangeProperty(0, mascotWin, A._NET_WM_WINDOW_TYPE, X.atoms.ATOM, 32, winTypeBuf);

  const winStateBuf = Buffer.alloc(8);
  winStateBuf.writeUInt32LE(A._NET_WM_STATE_ABOVE, 0);
  winStateBuf.writeUInt32LE(A._NET_WM_STATE_STICKY, 4);
  X.ChangeProperty(0, mascotWin, A._NET_WM_STATE, X.atoms.ATOM, 32, winStateBuf);

  const pidBuf = Buffer.alloc(4);
  pidBuf.writeUInt32LE(process.pid, 0);
  X.ChangeProperty(0, mascotWin, A._NET_WM_PID, X.atoms.CARDINAL, 32, pidBuf);

  // Advertise XDND v5
  const xdndVerBuf = Buffer.alloc(4);
  xdndVerBuf.writeUInt32LE(5, 0);
  X.ChangeProperty(0, mascotWin, A.XdndAware, X.atoms.ATOM, 32, xdndVerBuf);

  // Acquire X11 SHAPE extension (for xeyes-style non-rectangular cutout)
  const Shape = await new Promise((resolve) => {
    rawX.require('shape', (err, ext) => {
      if (err) {
        logger.warn(`X11 SHAPE extension unavailable: ${err.message}`);
        resolve(null);
      } else {
        resolve(ext);
      }
    });
  });

  let currentState = 'idle';
  let currentSpeech = 'DROP A FILE ON ME!';
  let hoveredButton = null;
  let isHandlingDrop = false;
  let xdndSourceWin = 0;
  let dragOffset = null;

  function redraw() {
    try {
      const { bgrx, shapeRects } = renderMascotBuffer({
        state: currentState,
        speechText: currentSpeech,
        hoveredButton,
      });

      if (Shape && shapeRects.length > 0) {
        Shape.Rectangles(Shape.Op.Set, Shape.Kind.Bounding, mascotWin, 0, 0, shapeRects, Shape.Ordering.YXBanded);
      }

      // Send image in 64-row horizontal strips so PutImage works on every X server
      const rowsPerChunk = 64;
      for (let y = 0; y < HEIGHT; y += rowsPerChunk) {
        const h = Math.min(rowsPerChunk, HEIGHT - y);
        const start = y * WIDTH * 4;
        const end = (y + h) * WIDTH * 4;
        X.PutImage(2, mascotWin, gc, WIDTH, h, 0, y, 0, depth, bgrx.subarray(start, end));
      }
    } catch (err) {
      logger.warn(`Mascot redraw failed: ${err.message}`);
    }
  }

  function setMascotState(nextState, nextSpeech) {
    if (nextState) currentState = nextState;
    if (nextSpeech !== undefined) currentSpeech = nextSpeech;
    redraw();
  }

  async function handleDroppedFilePaths(filePaths) {
    if (!Array.isArray(filePaths) || filePaths.length === 0) {
      setMascotState('idle', 'DROP A FILE ON ME!');
      return null;
    }
    const filePath = filePaths[0];
    const fileName = path.basename(filePath);
    const mimeType = guessMimeType(filePath);

    isHandlingDrop = true;
    setMascotState('holding-doc', `WHERE TO SEND ${fileName}?`);

    try {
      if (!fs.existsSync(filePath)) {
        setMascotState('idle', 'COULD NOT FIND FILE!');
        return null;
      }

      if (typeof speakFn === 'function') {
        speakFn(`Ooh! You gave me ${fileName}! Where would you like me to send it, friend?`).catch(() => {});
      }

      const targets = await discoverSendToTargets(X, routerWin);
      let chosenTarget = null;

      if (targets.length === 0) {
        await runZenity([
          '--info',
          '--title',
          '🟣🐵 Purple Monkey Intents',
          '--text',
          `You dropped '${fileName}', but no fs.SendTo handlers are currently registered on the bus.`,
          '--no-markup',
        ]);
        setMascotState('idle', 'NO SEND-TO APPS FOUND!');
        return null;
      }

      const args = [
        '--list',
        '--radiolist',
        '--title',
        '🟣🐵 Purple Monkey — Send File',
        '--text',
        `Ooh! I'm holding '${fileName}'!\nWhere would you like me to send this file, friend?`,
        '--column',
        'Pick',
        '--column',
        'App',
        '--column',
        'Type',
        '--print-column=2',
        '--no-markup',
      ];
      targets.forEach((t, idx) => {
        args.push(idx === 0 ? 'TRUE' : 'FALSE', t.id, t.status);
      });

      const res = await runZenity(args);
      if (res.spawnError) {
        chosenTarget = targets[0].id;
      } else if (res.exitCode !== 0) {
        setMascotState('idle', 'MAYBE NEXT TIME!');
        return null;
      } else {
        chosenTarget = res.stdout.split('\n')[0].trim() || targets[0].id;
      }

      // Upload file as XBlob (kept strictly in dataBlob field per monorepo rule)
      const fileBytes = fs.readFileSync(filePath);
      const fileBlobId = await xintent.XBlobCreate(X, routerWin, policyWin, {
        xblobType: 'File',
        name: fileName,
        type: mimeType,
        size: fileBytes.length,
        _dataType: 'base64',
        data: fileBytes.toString('base64'),
      });

      await xintent.sendXIntentIntentV0(X, routerWin, {
        targetWin: routerWin,
        senderWin: policyWin,
        txId: 0,
        controlWord: xintent.SYN | xintent.FIN,
        payload: {
          intent: 'fs.SendTo',
          app: chosenTarget,
          filename: fileName,
          mimeType,
        },
        dataBlob: fileBlobId,
      });

      xintent.XBlobUnlink(X, routerWin, policyWin, fileBlobId).catch(() => {});
      setMascotState('idle', `SENT TO ${chosenTarget}!`);
      if (typeof speakFn === 'function') {
        speakFn(`All done, friend! I sent ${fileName} to ${chosenTarget}!`).catch(() => {});
      }
      return { filePath, fileName, chosenTarget, fileBlobId };
    } catch (err) {
      logger.error(`Error sending dropped file: ${err.message}`);
      setMascotState('idle', 'OOPS! SEND FAILED!');
      return null;
    } finally {
      isHandlingDrop = false;
    }
  }

  rawX.on('event', async (ev) => {
    if (ev.wid !== mascotWin && ev.window !== mascotWin && ev.requestor !== mascotWin) return;

    if (ev.name === 'Expose') {
      redraw();
      return;
    }

    if (ev.name === 'MotionNotify') {
      if (dragOffset) {
        winX = ev.rootx - dragOffset.x;
        winY = ev.rooty - dragOffset.y;
        X.MoveWindow(mascotWin, winX, winY);
        return;
      }
      const btn = hitTestButton(ev.x, ev.y);
      const nextHover = btn ? btn.id : null;
      if (nextHover !== hoveredButton) {
        hoveredButton = nextHover;
        redraw();
      }
      return;
    }

    if (ev.name === 'LeaveWindow') {
      if (hoveredButton !== null) {
        hoveredButton = null;
        redraw();
      }
      return;
    }

    if (ev.name === 'ButtonPress' && ev.keycode === 1) {
      const btn = hitTestButton(ev.x, ev.y);
      if (!btn) {
        dragOffset = { x: ev.x, y: ev.y };
      }
      return;
    }

    if (ev.name === 'ButtonRelease' && ev.keycode === 1) {
      if (dragOffset) {
        dragOffset = null;
        return;
      }
      const btn = hitTestButton(ev.x, ev.y);
      if (btn) {
        if (btn.id === 'hide') {
          X.UnmapWindow(mascotWin);
          return;
        }
        if (typeof onButtonAction === 'function') {
          onButtonAction(btn.id, { setMascotState, handleDroppedFilePaths });
        }
      }
      return;
    }

    // Native XDND v5 ClientMessage handling
    const isClientMessage = ev.type === 33 || ev.name === 'ClientMessage';
    if (isClientMessage) {
      if (ev.message_type === A.XdndEnter) {
        xdndSourceWin = ev.data[0];
        setMascotState('holding-doc', 'DROP FILE TO SEND!');
        return;
      }
      if (ev.message_type === A.XdndPosition) {
        const src = ev.data[0] || xdndSourceWin;
        xdndSourceWin = src;
        if (currentState !== 'holding-doc') {
          setMascotState('holding-doc', 'DROP FILE TO SEND!');
        }
        if (src) {
          await xintent.XClientMessage(X, src, A.XdndStatus, [mascotWin, 1, 0, 0, A.XdndActionCopy]);
        }
        return;
      }
      if (ev.message_type === A.XdndLeave) {
        xdndSourceWin = 0;
        if (!isHandlingDrop) {
          setMascotState('idle', 'DROP A FILE ON ME!');
        }
        return;
      }
      if (ev.message_type === A.XdndDrop) {
        const src = ev.data[0] || xdndSourceWin;
        xdndSourceWin = src;
        const timestamp = ev.data[2] || 0;
        setMascotState('holding-doc', 'HOLDING YOUR FILE!');
        X.ConvertSelection(mascotWin, A.XdndSelection, A['text/uri-list'], A.BONZI_XDND_DATA, timestamp);
        return;
      }
    }

    if (ev.name === 'SelectionNotify' && ev.selection === A.XdndSelection) {
      if (ev.property === 0) {
        if (ev.target === A['text/uri-list'] && A.UTF8_STRING) {
          X.ConvertSelection(mascotWin, A.XdndSelection, A.UTF8_STRING, A.BONZI_XDND_DATA, ev.time || 0);
          return;
        }
        if (xdndSourceWin) {
          await xintent.XClientMessage(X, xdndSourceWin, A.XdndFinished, [mascotWin, 0, 0, 0, 0]).catch(() => {});
          xdndSourceWin = 0;
        }
        setMascotState('idle', 'DROP A FILE ON ME!');
        return;
      }

      if (ev.property !== A.BONZI_XDND_DATA) return;

      let uris = '';
      try {
        const prop = await X.GetProperty(1, mascotWin, A.BONZI_XDND_DATA, 0, 0, 65536);
        if (prop && prop.data && prop.data.length > 0) {
          uris = prop.data.toString('utf8');
        }
      } catch (err) {
        logger.warn(`Failed reading XDND selection property: ${err.message}`);
      }
      if (xdndSourceWin) {
        await xintent.XClientMessage(X, xdndSourceWin, A.XdndFinished, [mascotWin, 1, A.XdndActionCopy, 0, 0]).catch(() => {});
        xdndSourceWin = 0;
      }
      const paths = parseUriList(uris);
      await handleDroppedFilePaths(paths);
    }
  });

  // Map window at bottom-right corner and paint initial frame
  X.MapWindow(mascotWin);
  X.MoveWindow(mascotWin, winX, winY);
  redraw();

  logger.info(`🟣🐵 Shaped Purple Monkey window mapped at (${winX}, ${winY}) on 0x${mascotWin.toString(16)}`);

  return {
    mascotWin,
    getState: () => currentState,
    getSpeech: () => currentSpeech,
    setMascotState,
    handleDroppedFilePaths,
    destroy: () => {
      try { X.DestroyWindow(mascotWin); } catch (_) {}
    },
  };
}

module.exports = {
  createMascotWindow,
  parseUriList,
  discoverSendToTargets,
};
