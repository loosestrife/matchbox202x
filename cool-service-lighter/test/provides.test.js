const test = require('node:test');
const assert = require('node:assert');
const TOML = require('@iarna/toml');

const {
  providesRegistry,
  buildRegistries,
  getProviders,
  resolveProvider,
  xintentServicesManifesto,
} = require('../intent-registry');
const { parseCliArgs } = require('../index');

test('providesRegistry discovers intent-router, blob-host, and xchannel-busmaster providers', () => {
  buildRegistries();

  const routers = getProviders('intent-router').map((p) => p.packageId);
  assert.deepStrictEqual(routers, [
    'cool-intent-router',
    'paperclip-intents',
    'purple-monkey-intents',
  ]);

  const blobHosts = getProviders('blob-host').map((p) => p.packageId);
  assert.deepStrictEqual(blobHosts, ['cool-blob-host']);

  const busmasters = getProviders('xchannel-busmaster').map((p) => p.packageId);
  assert.deepStrictEqual(busmasters, ['xbus-daemon']);

  assert.ok('intent-router' in providesRegistry);
  assert.ok('blob-host' in providesRegistry);
  assert.ok('xchannel-busmaster' in providesRegistry);
});

test('resolveProvider selects preferred provider and falls back to highest priority', () => {
  buildRegistries();

  assert.strictEqual(resolveProvider('intent-router').packageId, 'cool-intent-router');
  assert.strictEqual(
    resolveProvider('intent-router', 'purple-monkey-intents').packageId,
    'purple-monkey-intents'
  );
  assert.strictEqual(
    resolveProvider('intent-router', 'paperclip-intents').packageId,
    'paperclip-intents'
  );
  assert.strictEqual(
    resolveProvider('intent-router', 'does-not-exist').packageId,
    'cool-intent-router'
  );
  assert.strictEqual(resolveProvider('blob-host').packageId, 'cool-blob-host');
  assert.strictEqual(resolveProvider('xchannel-busmaster').packageId, 'xbus-daemon');
  assert.strictEqual(resolveProvider('unknown-service'), null);
});

test('xintentServicesManifesto includes provided services and serializes to valid TOML', () => {
  assert.deepStrictEqual(
    xintentServicesManifesto.packages['purple-monkey-intents'].provides,
    ['intent-router']
  );
  assert.deepStrictEqual(
    xintentServicesManifesto.packages['cool-blob-host'].provides,
    ['blob-host']
  );
  assert.deepStrictEqual(
    xintentServicesManifesto.packages['xbus-daemon'].provides,
    ['xchannel-busmaster']
  );

  const serialized = TOML.stringify(xintentServicesManifesto);
  const reparsed = TOML.parse(serialized);
  assert.deepStrictEqual(
    reparsed.packages['cool-intent-router'].provides,
    ['intent-router']
  );
});

test('parseCliArgs parses --intent-router, --blob-host, --xchannel-busmaster, and --replace', () => {
  const opts1 = parseCliArgs(['--intent-router', 'purple-monkey-intents'], {});
  assert.strictEqual(opts1.intentRouter, 'purple-monkey-intents');
  assert.strictEqual(opts1.replace, false);

  const opts2 = parseCliArgs(
    [
      '--intent-router=paperclip-intents',
      '--blob-host=cool-blob-host',
      '--xchannel-busmaster=xbus-daemon',
      '--replace',
    ],
    {}
  );
  assert.strictEqual(opts2.intentRouter, 'paperclip-intents');
  assert.strictEqual(opts2.blobHost, 'cool-blob-host');
  assert.strictEqual(opts2.busmaster, 'xbus-daemon');
  assert.strictEqual(opts2.replace, true);

  const opts3 = parseCliArgs([], { INTENT_ROUTER: 'purple-monkey-intents' });
  assert.strictEqual(opts3.intentRouter, 'purple-monkey-intents');
});
