import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const configSchema = JSON.parse(fs.readFileSync(new URL('../config.schema.json', import.meta.url), 'utf8'));

function conditionsIn(value) {
  if (!value || typeof value !== 'object') {
    return [];
  }

  return [
    ...(value.condition?.functionBody ? [value.condition.functionBody] : []),
    ...Object.values(value).flatMap((child) => conditionsIn(child)),
  ];
}

test('disabling a camera does not hide its configuration', () => {
  const cameraLayout = configSchema.layout
    .flatMap((section) => section.items || [])
    .find((item) => item.key === 'cameras');
  const conditions = [...conditionsIn(configSchema.schema.cameras.items), ...conditionsIn(cameraLayout)];

  for (const active of [false, true]) {
    for (const index of [0, 1]) {
      const camera = { name: 'Camera', hsv: active, prebuffering: active, motion: active, doorbell: active };
      const model = {
        cameras: [{ ...camera }, { ...camera }],
        mqtt: { active },
        smtp: { active },
      };

      for (const body of conditions) {
        const evaluate = new Function('model', 'arrayIndices', body);
        model.cameras[index].disable = false;
        const enabledVisibility = evaluate(model, [index]);
        model.cameras[index].disable = true;
        assert.equal(evaluate(model, [index]), enabledVisibility, body);
      }
    }
  }
});
