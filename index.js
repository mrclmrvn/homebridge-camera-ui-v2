/**
 * v5
 *
 * @url https://github.com/mrclmrvn/homebridge-camera-ui-v2
 * @author SeydX <seydx@outlook.de>
 *
 **/
'use-strict';

import { HomebridgeCameraUI } from './src/platform.js';

export default (api) => {
  api.registerPlatform('@mrclmrvn/homebridge-camera-ui-v2', 'CameraUI', HomebridgeCameraUI, true);
};
