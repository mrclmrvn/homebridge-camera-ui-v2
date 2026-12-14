import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import Config from '../services/config/config.service.js';
import Logger from '../services/logger/logger.service.js';
import Handler from '../src/services/handler.service.js';
import { normalizeFFmpegVersion, redactFFmpegArguments } from '../services/config/ffmpeg.utils.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const packageLock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));

function sourceFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      return sourceFiles(entryPath);
    }

    return entry.isFile() && entry.name.endsWith('.js') ? [entryPath] : [];
  });
}

test('package metadata declares the Homebridge and Node.js compatibility range', () => {
  assert.equal(packageJson.name, '@mrclmrvn/homebridge-camera-ui-v2');
  assert.equal(packageJson.version, '6.0.4-beta.1');
  assert.equal(packageJson.engines.homebridge, '^1.6.0 || ^2.0.0');
  assert.equal(packageJson.engines.node, '^22.12.0 || ^24 || ^26');
  assert.equal(packageLock.name, packageJson.name);
  assert.equal(packageLock.version, packageJson.version);
});

test('Homebridge registration uses the package identifier', () => {
  const indexSource = fs.readFileSync(path.join(root, 'index.js'), 'utf8');
  const platformSource = fs.readFileSync(path.join(root, 'src/platform.js'), 'utf8');

  assert.match(indexSource, new RegExp(`registerPlatform\\('${packageJson.name}'`));
  assert.match(platformSource, new RegExp(`const PLUGIN_NAME = '${packageJson.name}'`));
});

test('HomeKit-only mode survives config normalization', () => {
  assert.equal(new Config({ disableCameraUi: true }).disableCameraUi, true);
  assert.equal(new Config({ disableCameraUi: false }).disableCameraUi, false);
});

test('motion events work without a camera.ui instance', async () => {
  const previousLog = Logger.log;
  Logger.log = {
    info() {},
    warn() {},
    error() {},
    debug() {},
  };

  const motionDetected = { value: false };
  const accessory = {
    displayName: 'Test Camera',
    UUID: 'test-camera',
    context: {
      config: {
        hsv: false,
        motionTimeout: 0,
        useInterfaceTimer: false,
      },
    },
    getService() {
      return {
        getCharacteristic() {
          return motionDetected;
        },
        updateCharacteristic(_characteristic, value) {
          motionDetected.value = value;
        },
      };
    },
    getServiceById() {
      return null;
    },
  };

  try {
    const handler = new Handler(
      {
        Service: {
          MotionSensor: 'MotionSensor',
          Switch: 'Switch',
          Doorbell: 'Doorbell',
        },
        Characteristic: {
          MotionDetected: 'MotionDetected',
          On: 'On',
        },
      },
      null
    );
    handler.finishLoading([accessory]);

    await handler.handle('motion', accessory.displayName, true, true);

    assert.equal(motionDetected.value, true);
  } finally {
    Logger.log = previousLog;
  }
});

test('plugin UI utilities dependency and lockfile agree on the Homebridge v2 release', () => {
  assert.equal(packageJson.dependencies['@homebridge/plugin-ui-utils'], '^2.3.1');
  assert.equal(packageLock.packages[''].dependencies['@homebridge/plugin-ui-utils'], '^2.3.1');
  assert.equal(packageLock.packages['node_modules/@homebridge/plugin-ui-utils'].version, '2.3.1');
  assert.equal(packageLock.dependencies['@homebridge/plugin-ui-utils'].version, '2.3.1');
});

test('camera accessories use the supported CameraController API', () => {
  const cameraSource = fs.readFileSync(path.join(root, 'src/accessories/camera.js'), 'utf8');

  assert.match(cameraSource, /new this\.api\.hap\.CameraController\(/);
  assert.doesNotMatch(cameraSource, /configureCameraSource\s*\(/);
});

test('FFmpeg version normalization supports bundled and git build identifiers', () => {
  assert.equal(normalizeFFmpegVersion('8.0-homebridge-linux-x86_64'), '8.0');
  assert.equal(normalizeFFmpegVersion('n8.0.1'), '8.0.1');
  assert.equal(normalizeFFmpegVersion('N-120000-gabcdef'), '5.0.0');
  assert.equal(normalizeFFmpegVersion('not-a-version'), 'not-a-version');
  assert.equal(typeof normalizeFFmpegVersion(), 'undefined');
});

test('FFmpeg command arguments redact URL credentials for logging', () => {
  const arguments_ = ['-i', 'rtsp://camera-user:camera-pass@camera.local/stream', 'https://camera.local/stream'];

  assert.deepEqual(redactFFmpegArguments(arguments_), [
    '-i',
    'rtsp://<redacted>@camera.local/stream',
    'https://camera.local/stream',
  ]);
  assert.equal(arguments_[1], 'rtsp://camera-user:camera-pass@camera.local/stream');
});

test('FFmpeg command argument redaction accepts mixed and nested values', () => {
  assert.deepEqual(redactFFmpegArguments(['-r', 30, ['-map', '0:a:0']]), [
    '-r',
    '30',
    '-map',
    '0:a:0',
  ]);
});

test('all FFmpeg argument compatibility checks receive normalized version strings', () => {
  const callSites = [
    path.join(root, 'homebridge-ui/server.js'),
    path.join(root, 'src/accessories/camera.js'),
    path.join(root, 'src/services/recording.service.js'),
  ];

  for (const file of callSites) {
    const source = fs.readFileSync(file, 'utf8');

    assert.match(source, /checkDeprecatedFFmpegArguments\(\s*normalizeFFmpegVersion\(/, path.relative(root, file));
  }
});

test('camera.ui FFmpeg probe normalizes its version before startup probing', () => {
  const platformSource = fs.readFileSync(path.join(root, 'src/platform.js'), 'utf8');
  const probePatchIndex = platformSource.indexOf('normalizeProbedFFmpegVersion(mediaService.default)');
  const cameraUiStartIndex = platformSource.indexOf('await this.cameraUi.start()');

  assert.notEqual(probePatchIndex, -1);
  assert.ok(cameraUiStartIndex > probePatchIndex);
});

test('plugin source avoids Homebridge APIs removed in v2', () => {
  const files = [
    ...sourceFiles(path.join(root, 'src')),
    ...sourceFiles(path.join(root, 'services')),
    path.join(root, 'index.js'),
    path.join(root, 'homebridge-ui/server.js'),
  ];
  const removedApis = [
    /\.getValue\s*\(/,
    /\.getServiceByUUIDAndSubType\s*\(/,
    /\.updateReachability\s*\(/,
    /accessory\.setPrimaryService\s*\(/,
    /\.publishCameraAccessories\s*\(/,
    /\.configureCameraSource\s*\(/,
  ];

  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');

    for (const removedApi of removedApis) {
      assert.doesNotMatch(source, removedApi, `${path.relative(root, file)} uses a removed API`);
    }
  }
});
