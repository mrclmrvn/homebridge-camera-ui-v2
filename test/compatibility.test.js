import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { normalizeFFmpegVersion } from '../services/config/ffmpeg.utils.js';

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
  assert.equal(packageJson.version, '6.0.1');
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
  assert.equal(normalizeFFmpegVersion(undefined), undefined);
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
