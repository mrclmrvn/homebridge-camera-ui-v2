import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

test('camera preview delivers serialized stream chunks as byte buffers', async () => {
  const component = fs.readFileSync(new URL('../homebridge-ui/ui/src/views/Cameras.vue', import.meta.url), 'utf8');
  const scriptStart = component.indexOf('<script>') + '<script>'.length;
  const script = component.slice(scriptStart, component.indexOf('</script>', scriptStart));
  const listeners = new Map();
  const context = {
    module: { exports: {} },
    Uint8Array,
    setTimeout: (callback) => callback(),
    window: {
      homebridge: {
        request: async () => [{ name: 'Camera' }],
        addEventListener: (name, callback) => listeners.set(name, callback),
      },
    },
  };
  vm.runInNewContext(script.replace(/^import .*;\s*$/gm, '').replace('export default', 'module.exports ='), context);

  const chunks = [];
  const state = {
    player: {
      name: 'Camera',
      source: { write: (chunk) => chunks.push(chunk) },
    },
  };
  await context.module.exports.mounted.call(state);
  listeners.get('stream/Camera')({ data: { data: [0, 71, 255] } });

  assert.ok(chunks[0] instanceof Uint8Array);
  assert.equal(chunks[0].byteLength, 3);
  assert.deepEqual([...chunks[0]], [0, 71, 255]);
});
