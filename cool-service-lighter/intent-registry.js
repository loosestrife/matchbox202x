// intent-registry.js

const fs = require('node:fs');
const os = require('os');
const path = require('node:path');
const TOML = require('@iarna/toml');
const {Logger} = require('../server-tools');

const logger = new Logger({module: 'intent-registry'});

const MATCHBOX_PATH = [
  '~/.local/share/matchbox/packages',
  __dirname.split('/').slice(0,-1).join('/'),
];

const intentRegistry = {};
const packageRegistry = {};
const providesRegistry = {};

function extractProvides(parsed) {
  const entries = new Map();

  const addEntry = (serviceName, cfg) => {
    if (!serviceName || typeof serviceName !== 'string') return;
    if (cfg && typeof cfg === 'object' && !Array.isArray(cfg)) {
      entries.set(serviceName, {
        exec: cfg.exec || null,
        args: Array.isArray(cfg.args) ? cfg.args : [],
        env: cfg.env && typeof cfg.env === 'object' ? cfg.env : null,
        execDir: cfg.execDir || null,
        priority: Number.isFinite(Number(cfg.priority)) ? Number(cfg.priority) : 0,
      });
    } else if (cfg !== false) {
      entries.set(serviceName, {
        exec: null,
        args: [],
        env: null,
        execDir: null,
        priority: 0,
      });
    }
  };

  if (Array.isArray(parsed.app?.provides)) {
    for (const serviceName of parsed.app.provides) {
      addEntry(serviceName, true);
    }
  }
  if (Array.isArray(parsed.provides)) {
    for (const serviceName of parsed.provides) {
      addEntry(serviceName, true);
    }
  } else if (parsed.provides && typeof parsed.provides === 'object') {
    for (const [serviceName, cfg] of Object.entries(parsed.provides)) {
      addEntry(serviceName, cfg);
    }
  }

  return entries;
}

function registerPackage(tomlPath) {
  try {
    const rawContent = fs.readFileSync(tomlPath, 'utf-8');
    const parsed = TOML.parse(rawContent);
    const packageId = parsed.app?.id;
    if (!packageId) return;
    if (packageRegistry[packageId]) {
      logger.warn(`dup package ${packageId}`, packageRegistry[packageId]._path, tomlPath);
      return;
    };
    parsed._path = path.dirname(tomlPath);
    parsed._rawToml = rawContent;
    packageRegistry[packageId] = parsed;
    if (parsed.intents) {
      for(const intentName of Object.keys(parsed.intents)){
        if (!intentRegistry[intentName]) {
          intentRegistry[intentName] = [];
        }
        if (!intentRegistry[intentName].includes(packageId)) {
          intentRegistry[intentName].push(packageId);
        }
      }        
    }
    const providedServices = extractProvides(parsed);
    for (const [serviceName, cfg] of providedServices.entries()) {
      if (!providesRegistry[serviceName]) {
        providesRegistry[serviceName] = [];
      }
      if (!providesRegistry[serviceName].some((entry) => entry.packageId === packageId)) {
        providesRegistry[serviceName].push({
          packageId,
          serviceName,
          ...cfg,
          pkg: parsed,
        });
      }
    }
  } catch (err) {
    logger.error(`Failed to parse TOML at ${tomlPath}:`, err);
  }
}

function buildRegistries() {
  logger.info('rebuilding package registry with path', MATCHBOX_PATH);
  [intentRegistry, packageRegistry, providesRegistry].forEach(r =>
    Object.keys(r).forEach(k =>
      delete r[k]
    )
  );
  for(const packageDir of MATCHBOX_PATH.filter(fs.existsSync)){
    const entries = fs.readdirSync(packageDir, { withFileTypes: true });
    for (const entry of entries) {
      let entryTomlPath;
      const fullPath = path.join(packageDir, entry.name);
      if (entry.isDirectory()) {
        // Check for directory/matchbox.toml
        const indexPath = path.join(fullPath, 'matchbox.toml');
        if (fs.existsSync(indexPath)) {
          entryTomlPath = indexPath;
        }
      } else if (entry.isFile() && entry.name.endsWith('.toml')) {
        entryTomlPath = fullPath;
      }
      if(entryTomlPath){
        registerPackage(entryTomlPath)
      }
    }
  }
  for (const serviceName of Object.keys(providesRegistry)) {
    providesRegistry[serviceName].sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return a.packageId.localeCompare(b.packageId);
    });
  }
  const providesSummary = Object.fromEntries(
    Object.entries(providesRegistry).map(([svc, list]) => [svc, list.map((p) => p.packageId)])
  );
  logger.info('Package registry built:', {
    intentRegistry,
    providesRegistry: providesSummary,
    packages: Object.keys(packageRegistry),
  });
}

function getProviders(serviceName) {
  return providesRegistry[serviceName] || [];
}

function resolveProvider(serviceName, preferredPackageId) {
  const providers = getProviders(serviceName);
  if (providers.length === 0) {
    return null;
  }
  if (preferredPackageId) {
    const match = providers.find(
      (p) => p.packageId === preferredPackageId || path.basename(p.pkg._path || '') === preferredPackageId
    );
    if (match) {
      return match;
    }
    logger.warn(
      `Unknown provider '${preferredPackageId}' for service '${serviceName}' (available: ${providers.map((p) => p.packageId).join(', ')}). Falling back to '${providers[0].packageId}'.`
    );
  }
  return providers[0];
}

buildRegistries();
const xintentServicesManifesto = {};
function genServicesManifesto() {
  xintentServicesManifesto.computer = {
    host: os.hostname(),
    user: os.userInfo().username,
  };
  xintentServicesManifesto.packages = {};
  for(const pakName in packageRegistry){
    const pak = packageRegistry[pakName];
    const hasCards = Array.isArray(pak.cards) && pak.cards.length > 0;
    const mainCard = pak.app?.main?.card || (hasCards ? pak.cards[0]?.id : null);
    const providedServices = Array.from(extractProvides(pak).keys());
    const hasProvides = providedServices.length > 0;
    if(!pak.intents && !hasCards && !mainCard && !hasProvides){
      continue;
    }
    xintentServicesManifesto.packages[pakName] = {
      name: pak.app?.name || pakName,
      description: pak.app?.description || '',
      publicKeyHash: '0xdeadbeef',
      intents: {},
    };
    if (mainCard) {
      xintentServicesManifesto.packages[pakName].mainCard = mainCard;
    }
    if (hasCards) {
      xintentServicesManifesto.packages[pakName].cards = pak.cards
        .map((c) => (typeof c === 'string' ? c : c?.id))
        .filter(Boolean);
    }
    if (hasProvides) {
      xintentServicesManifesto.packages[pakName].provides = providedServices;
    }
    if (pak.intents) {
      for(const intent in pak.intents){
        xintentServicesManifesto.packages[pakName].intents[intent] = pak.intents[intent];
      }
    }
  }
}
genServicesManifesto();

module.exports = {
  intentRegistry,
  packageRegistry,
  providesRegistry,
  buildRegistries,
  getProviders,
  resolveProvider,
  xintentServicesManifesto,
};