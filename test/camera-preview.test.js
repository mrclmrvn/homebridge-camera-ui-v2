import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function loadComponent(homebridge) {
  const component = fs.readFileSync(new URL('../homebridge-ui/ui/src/views/Cameras.vue', import.meta.url), 'utf8');
  const scriptStart = component.indexOf('<script>') + '<script>'.length;
  const script = component.slice(scriptStart, component.indexOf('</script>', scriptStart));
  const context = {
    module: { exports: {} },
    Uint8Array,
    setTimeout: (callback) => callback(),
    window: { homebridge },
  };
  vm.runInNewContext(script.replace(/^import .*;\s*$/gm, '').replace('export default', 'module.exports ='), context);

  return context.module.exports;
}

test('camera preview delivers serialized stream chunks as byte buffers', async () => {
  const listeners = new Map();
  const component = loadComponent({
    request: async () => [{ name: 'Camera' }],
    addEventListener: (name, callback) => listeners.set(name, callback),
  });
  const chunks = [];
  const state = {
    player: {
      name: 'Camera',
      source: { write: (chunk) => chunks.push(chunk) },
    },
  };
  await component.mounted.call(state);
  listeners.get('stream/Camera')({ data: { data: [0, 71, 255] } });

  assert.ok(chunks[0] instanceof Uint8Array);
  assert.equal(chunks[0].byteLength, 3);
  assert.deepEqual([...chunks[0]], [0, 71, 255]);
});

test('disabled camera preview requires confirmation, and cancel leaves the current stream alone', async () => {
  const requests = [];
  const component = loadComponent({
    request: async (...arguments_) => requests.push(arguments_),
    toast: { info() {} },
  });
  const state = {
    ...component.data(),
    cameras: [{ name: 'Enabled' }, { name: 'Disabled', disable: true }],
    cameraPanel: 0,
    preparePlayer: (name) => requests.push(['preparePlayer', name]),
  };
  for (const [name, method] of Object.entries(component.methods)) {
    if (name !== 'preparePlayer') state[name] = method.bind(state);
  }

  state.showCamera(state.cameras[1], 1);
  assert.equal(state.pendingCamera.camera.name, 'Disabled');
  assert.equal(state.cameraPanel, 0);
  assert.equal(requests.length, 0);

  state.cancelPreview();
  assert.equal(state.pendingCamera, null);
  assert.equal(requests.length, 0);

  state.showCamera(state.cameras[1], 1);
  state.confirmPreview();
  await Promise.resolve();
  assert.equal(state.pendingCamera, null);
  assert.equal(state.cameraPanel, 1);
  assert.deepEqual(requests, [
    ['/stopStream', 'Enabled'],
    ['preparePlayer', 'Disabled'],
    ['/startStream', 'Disabled'],
  ]);
});

test('enabled cameras preview without confirmation and close without prompting', async () => {
  const requests = [];
  const component = loadComponent({
    request: async (...arguments_) => requests.push(arguments_),
    toast: { info() {} },
  });
  const state = {
    ...component.data(),
    cameras: [{ name: 'Enabled' }],
    preparePlayer: () => {},
  };
  for (const [name, method] of Object.entries(component.methods)) {
    if (name !== 'preparePlayer') state[name] = method.bind(state);
  }

  state.showCamera(state.cameras[0], 0);
  await Promise.resolve();
  assert.equal(state.pendingCamera, null);
  assert.equal(state.cameraPanel, 0);
  assert.deepEqual(requests, [['/startStream', 'Enabled']]);

  state.showCamera(state.cameras[0], 0);
  assert.equal(state.cameraPanel, null);
  assert.equal(state.pendingCamera, null);
  assert.deepEqual(requests[1], ['/stopStream', 'Enabled']);
});
