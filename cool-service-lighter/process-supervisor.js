// process-supervisor.js for cool-service-lighter
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { Logger } = require('../server-tools');
const logger = new Logger({ module: 'process-supervisor' });

const children = new Set();

function trackChild(proc) {
  if (!proc || !proc.pid) return proc;
  children.add(proc);
  const cleanup = () => children.delete(proc);
  proc.on('exit', cleanup);
  proc.on('error', cleanup);
  return proc;
}

function killChild(proc, signal = 'SIGINT') {
  if (!proc || !proc.pid) return;
  try {
    if (proc.detached) {
      try {
        process.kill(-proc.pid, signal);
      } catch (_) {
        proc.kill(signal);
      }
    } else {
      proc.kill(signal);
    }
  } catch (_) {}
}

function forwardSignalAndExit(signal) {
  logger.info(`Received ${signal}. Forwarding to ${children.size} child process(es)...`);
  for (const proc of children) {
    killChild(proc, signal);
  }
  children.clear();
  process.exit(0);
}

function setupSignalHandlers() {
  process.on('SIGINT', () => forwardSignalAndExit('SIGINT'));
  process.on('SIGTERM', () => forwardSignalAndExit('SIGTERM'));
}

function spawnRuntime(cmdFile, workingDir, extraArgs = [], env = process.env) {
  const args = [cmdFile, ...extraArgs];
  const spawnOpts = {
    cwd: workingDir,
    env,
    stdio: 'inherit',
    detached: true,
  };
  try {
    const proc = spawn('bun', args, spawnOpts);
    proc.detached = true;
    trackChild(proc);
    proc.on('error', () => {
      const fallbackProc = spawn('node', args, spawnOpts);
      fallbackProc.detached = true;
      trackChild(fallbackProc);
    });
    return proc;
  } catch (_) {
    const fallbackProc = spawn('node', args, spawnOpts);
    fallbackProc.detached = true;
    trackChild(fallbackProc);
    return fallbackProc;
  }
}

function spawnProvider(provider, { extraArgs = [] } = {}) {
  if (!provider || !provider.pkg) return null;
  const baseDir = provider.pkg._path || process.cwd();
  const workingDir = provider.execDir ? path.resolve(baseDir, provider.execDir) : baseDir;
  const env = provider.env ? { ...process.env, ...provider.env } : process.env;
  const mergedArgs = [...(provider.args || []), ...extraArgs];

  if (provider.exec) {
    const bunMatch = provider.exec.trim().match(/^bun(?:\s+run)?\s+([^\s;|&$`"'<>]+)$/);
    if (bunMatch) {
      const entryFile = path.resolve(workingDir, bunMatch[1]);
      return spawnRuntime(entryFile, workingDir, mergedArgs, env);
    }

    const command = mergedArgs.length > 0
      ? `${provider.exec} ${mergedArgs.map((a) => JSON.stringify(String(a))).join(' ')}`
      : provider.exec;
    const proc = spawn(command, {
      shell: true,
      cwd: workingDir,
      env,
      stdio: 'inherit',
      detached: true,
    });
    proc.detached = true;
    trackChild(proc);
    proc.on('error', (err) => {
      logger.error(`Failed to launch provider '${provider.packageId}' for '${provider.serviceName}':`, err);
    });
    return proc;
  }

  const defaultEntry = path.join(workingDir, 'index.js');
  if (fs.existsSync(defaultEntry)) {
    return spawnRuntime(defaultEntry, workingDir, mergedArgs, env);
  }

  logger.warn(`No exec or index.js found for provider '${provider.packageId}' (${provider.serviceName})`);
  return null;
}

module.exports = {
  children,
  trackChild,
  killChild,
  forwardSignalAndExit,
  setupSignalHandlers,
  spawnRuntime,
  spawnProvider,
};
