// ssh-mux.js — discover OpenSSH ControlMaster socket for a local ssh PID and multiplex -L/-R Unix socket forwards
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { logger, peerSockets } = require('./xblob-globals');
const { queryLocalClientPid } = require('./xres-pid');

const activeForwards = new Map(); // remoteHostWin -> { controlSock, localProxySock, remoteSock, remoteRevSock, localSock, remoteHostName }

function isSshProcess(pid) {
  try {
    const comm = fs.readFileSync(`/proc/${pid}/comm`, 'utf8').trim();
    return comm === 'ssh';
  } catch (_) {
    return false;
  }
}

function getProcessSocketInodes(pid) {
  const inodes = new Set();
  try {
    const fdDir = `/proc/${pid}/fd`;
    for (const fdName of fs.readdirSync(fdDir)) {
      try {
        const target = fs.readlinkSync(path.join(fdDir, fdName));
        const match = /^socket:\[(\d+)\]$/.exec(target);
        if (match) inodes.add(match[1]);
      } catch (_) {}
    }
  } catch (_) {}
  return inodes;
}

/**
 * Inspects /proc/<pid>/fd and /proc/net/unix to find a listening Unix socket
 * owned by the ssh process (its ControlPath socket).
 */
function findControlMasterSocketForPid(pid) {
  if (!pid || !isSshProcess(pid)) return null;
  const inodes = getProcessSocketInodes(pid);
  if (inodes.size === 0) return null;

  try {
    const lines = fs.readFileSync('/proc/net/unix', 'utf8').split('\n').slice(1);
    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      // Format: Num RefCount Protocol Flags Type St Inode Path
      if (parts.length < 8) continue;
      const flags = parseInt(parts[3], 16);
      const state = parseInt(parts[5], 16);
      const inode = parts[6];
      const sockPath = parts.slice(7).join(' ');
      if (!inodes.has(inode)) continue;
      // Listening STREAM socket (SO_ACCEPTCON = 0x10000, SS_UNCONNECTED = 1) with filesystem path
      if ((flags & 0x10000) && state === 1 && sockPath.startsWith('/')) {
        if (fs.existsSync(sockPath)) {
          return sockPath;
        }
      }
    }
  } catch (_) {}
  return null;
}

function runSshControl(controlSock, args) {
  const res = spawnSync('ssh', ['-S', controlSock, ...args, 'dummy'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 5000,
  });
  return {
    ok: res.status === 0,
    status: res.status,
    stderr: res.stderr ? res.stderr.toString('utf8').trim() : '',
  };
}

async function setupControlMasterForward({
  rawX,
  remoteHostWin,
  remoteHostName,
  remoteSocketPath,
  localSocketPath,
  localHostName,
}) {
  if (!remoteHostWin || !remoteSocketPath) return null;
  const existing = activeForwards.get(remoteHostWin);
  if (existing) return existing;

  const localPid = await queryLocalClientPid(rawX, remoteHostWin);
  if (!localPid) {
    logger.debug(`[ssh-mux] XResQueryClientIds returned no local PID for 0x${remoteHostWin.toString(16)}`);
    return null;
  }

  const controlSock = findControlMasterSocketForPid(localPid);
  if (!controlSock) {
    logger.info(`[ssh-mux] No ControlMaster socket found for local PID ${localPid} (host '${remoteHostName}')`);
    return null;
  }

  const safeHost = String(remoteHostName || 'remote').replace(/[^a-zA-Z0-9._-]/g, '_');
  const localProxySock = path.join(os.tmpdir(), `xblob-fwd-${safeHost}-0x${remoteHostWin.toString(16)}.sock`);
  if (fs.existsSync(localProxySock)) {
    try { fs.unlinkSync(localProxySock); } catch (_) {}
  }

  const fwdL = runSshControl(controlSock, ['-O', 'forward', '-L', `${localProxySock}:${remoteSocketPath}`]);
  if (!fwdL.ok) {
    logger.warn(`[ssh-mux] ssh -O forward -L failed for '${remoteHostName}': ${fwdL.stderr}`);
    return null;
  }

  let remoteRevSock = null;
  if (localSocketPath) {
    const safeLocal = String(localHostName || 'master').replace(/[^a-zA-Z0-9._-]/g, '_');
    const candidateRevSock = `/tmp/xblob-rev-${safeLocal}-${process.pid}.sock`;
    const fwdR = runSshControl(controlSock, ['-O', 'forward', '-R', `${candidateRevSock}:${localSocketPath}`]);
    if (fwdR.ok) {
      remoteRevSock = candidateRevSock;
    } else {
      logger.warn(`[ssh-mux] Reverse -R forward failed for '${remoteHostName}' (non-fatal): ${fwdR.stderr}`);
    }
  }

  const record = {
    controlSock,
    localProxySock,
    remoteSock: remoteSocketPath,
    remoteRevSock,
    localSock: localSocketPath,
    remoteHostName,
  };
  activeForwards.set(remoteHostWin, record);
  peerSockets.set(remoteHostWin, localProxySock);
  logger.info(`[ssh-mux] Established ControlMaster forward for '${remoteHostName}': ${localProxySock} -> ${remoteSocketPath}`);
  return record;
}

function teardownForward(remoteHostWin) {
  const rec = activeForwards.get(remoteHostWin);
  if (!rec) return;
  activeForwards.delete(remoteHostWin);
  peerSockets.delete(remoteHostWin);
  try {
    runSshControl(rec.controlSock, ['-O', 'cancel', '-L', `${rec.localProxySock}:${rec.remoteSock}`]);
  } catch (_) {}
  if (rec.remoteRevSock && rec.localSock) {
    try {
      runSshControl(rec.controlSock, ['-O', 'cancel', '-R', `${rec.remoteRevSock}:${rec.localSock}`]);
    } catch (_) {}
  }
  if (rec.localProxySock && fs.existsSync(rec.localProxySock)) {
    try { fs.unlinkSync(rec.localProxySock); } catch (_) {}
  }
}

function teardownAllForwards() {
  for (const win of Array.from(activeForwards.keys())) {
    teardownForward(win);
  }
}

module.exports = {
  isSshProcess,
  findControlMasterSocketForPid,
  setupControlMasterForward,
  teardownForward,
  teardownAllForwards,
  activeForwards,
};
