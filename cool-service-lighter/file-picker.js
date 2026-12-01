// file-picker.js for cool-service-lighter — handles fs.PickFile / fs.PickFilePath and soft-linked writeback
const { isUtf8 } = require('node:buffer');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const xintent = require('../x11-promises/xintent');

let X;
let lighterWin;
let trackChild = (proc) => proc;
const softLinks = {};

function execShell(command) {
  return new Promise((resolve, reject) => {
    const proc = spawn(command, {
      shell: true,
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    trackChild(proc);

    let stdout = '';
    proc.stdout.on('data', (chunk) => { stdout += chunk; });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) {
        resolve(stdout.trim());
      } else {
        reject(new Error(`Command "${command}" failed with exit code ${code}`));
      }
    });
  });
}

const pickFilePath = async (xiIntent) => {
  try {
    const pathname = await execShell('zenity --file-selection');
    if (!pathname) throw new Error('File selection cancelled');
    const dataBlob = await xintent.XBlobCreate(X, xintent.routerWin, lighterWin, {
      xblobType: 'Blob',
      type: 'text/pathname',
      _dataType: 'text',
      data: pathname,
    });
    xintent.XBlobTransfer(X, xintent.routerWin, lighterWin, dataBlob, xintent.routerWin);
    await xintent.sendXIntentEventV0(X, xintent.routerWin, {
      targetWin: xintent.routerWin,
      senderWin: lighterWin,
      channel: xiIntent.channel,
      controlWord: 2, // FIN = 2
      payload: {
        event: 'fs.PickFileResponse',
        disposition: 'final',
      },
      dataBlob,
    });
  } catch (err) {
    await xintent.sendXIntentEventV0(X, xintent.routerWin, {
      targetWin: xintent.routerWin,
      senderWin: lighterWin,
      channel: xiIntent.channel,
      controlWord: 2, // FIN = 2
      payload: {
        event: 'http.500InternalServerError',
        disposition: 'error',
        message: err.message || 'File selection cancelled',
      },
    });
  }
};

const pickFile = async (xiIntent) => {
  try {
    const payload = xiIntent.payload;
    const pathname = await execShell('zenity --file-selection');
    if (!pathname) throw new Error('File selection cancelled');
    const data = fs.readFileSync(pathname);
    const isText = isUtf8(data);
    const dataBlob = await xintent.XBlobCreate(X, xintent.routerWin, lighterWin, {
      xblobType: 'File',
      name: path.basename(pathname),
      type: isText ? 'text/plain' : 'application/octet-stream',
      _dataType: isText ? 'text' : 'base64',
      data: isText ? data.toString('utf-8') : data.toString('base64'),
    });
    if (payload.holdOpenForWrites) {
      xintent.XBlobSoftLink(X, xintent.routerWin, lighterWin, dataBlob);
      softLinks[dataBlob] = pathname;
    }
    xintent.XBlobTransfer(X, xintent.routerWin, lighterWin, dataBlob, xintent.routerWin);
    await xintent.sendXIntentEventV0(X, xintent.routerWin, {
      targetWin: xintent.routerWin,
      senderWin: lighterWin,
      channel: xiIntent.channel,
      controlWord: 2, // FIN = 2
      payload: {
        event: 'fs.PickFileResponse',
        disposition: 'final',
      },
      dataBlob,
    });
  } catch (err) {
    await xintent.sendXIntentEventV0(X, xintent.routerWin, {
      targetWin: xintent.routerWin,
      senderWin: lighterWin,
      channel: xiIntent.channel,
      controlWord: 2, // FIN = 2
      payload: {
        event: 'http.500InternalServerError',
        disposition: 'error',
        message: err.message || 'File selection cancelled',
      },
    });
  }
};

const xblobBroadcast = async (message) => {
  if (!softLinks[message.blob]) return;
  const data = await xintent.XBlobRead(X, xintent.routerWin, message.blob, message.host, message.version);
  let buf;
  if (data._dataType === 'text') {
    buf = Buffer.from(data.data, 'utf-8');
  } else if (data._dataType === 'base64') {
    buf = Buffer.from(data.data, 'base64');
  } else if (Buffer.isBuffer(data.data)) {
    buf = data.data;
  }
  if (buf) {
    fs.writeFileSync(softLinks[message.blob], buf);
  }
};

const xblobDestructor = async (message) => {
  const blob = message.blob;
  if (softLinks[blob]) {
    delete softLinks[blob];
    if (X && lighterWin && xintent.routerWin) {
      xintent.XBlobSoftUnlink(X, xintent.routerWin, lighterWin, blob);
    }
  }
};

const init = async (g) => {
  X = g.X;
  lighterWin = g.lighterWin;
  if (g.trackChild) {
    trackChild = g.trackChild;
  }
};

module.exports = {
  init,
  pickFilePath,
  pickFile,
  xblobBroadcast,
  xblobDestructor,
  softLinks,
};
