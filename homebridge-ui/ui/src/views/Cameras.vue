<template lang="pug">
.tw-mt-5.tw-w-full
  v-progress-circular(indeterminate color="var(--cui-primary)" v-if="loading")
  div(v-else-if="cameras.length")
    v-expansion-panels(v-model="cameraPanel" accordion readonly)
      v-expansion-panel(v-for="(camera, index) in cameras" :key="camera.name" @click="showCamera(camera, index)")
        v-expansion-panel-header
          .camera-header
            span {{ camera.name }}
            v-chip(v-if="camera.disable" small label) Disabled
        v-expansion-panel-content
          canvas.canvas(:ref="camera.name" width="1280" height="720")
  .text-muted(v-else) No Cameras :(
  v-dialog(:value="!!pendingCamera" @input="!$event && cancelPreview()" max-width="500")
    v-card
      v-card-title Camera disabled
      v-card-text
        | {{ pendingCamera && pendingCamera.camera.name }} is disabled in the configuration. Continuing may connect and stream video, but the preview may not work. The Cameras list may already have connected to it to check the stream.
      v-card-actions
        v-spacer
        v-btn(text @click="cancelPreview") Cancel
        v-btn(color="primary" text @click="confirmPreview") Continue
</template>

<script>
import JSMpeg from '@seydx/jsmpeg';
import JSMpegWritableSource from '@/common/jsmpeg-source';

const timeout = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default {
  name: 'Cameras',

  data() {
    return {
      cameraPanel: null,
      cameras: [],
      loading: true,
      pendingCamera: null,
      player: null,
    };
  },

  async mounted() {
    this.cameras = await window.homebridge.request('/cameras');

    this.cameras.forEach((camera) => {
      window.homebridge.addEventListener(`stream/${camera.name}`, (buffer) => {
        if (this.player && this.player.name === camera.name) {
          this.player.source.write(new Uint8Array(buffer.data.data));
        }
      });
    });

    await timeout(1000);
    this.loading = false;
  },

  beforeDestroy() {
    if (this.player) {
      this.player = null;
      window.homebridge.request('/stopStreams');
      window.homebridge.toast.info('Streams were stopped!');
    }
  },

  methods: {
    showCamera(camera, index) {
      if (this.cameraPanel === index) {
        this.cameraPanel = null;
        window.homebridge.request('/stopStream', camera.name);
      } else if (camera.disable) {
        this.pendingCamera = { camera, index };
      } else {
        this.startPreview(camera, index);
      }
    },

    cancelPreview() {
      this.pendingCamera = null;
    },

    confirmPreview() {
      const { camera, index } = this.pendingCamera;
      this.pendingCamera = null;
      this.startPreview(camera, index);
    },

    async startPreview(camera, index) {
      if (this.cameraPanel !== null) {
        window.homebridge.request('/stopStream', this.cameras[this.cameraPanel].name);
      }

      this.cameraPanel = index;
      await timeout(250);
      if (this.cameraPanel !== index) return;

      this.preparePlayer(camera.name);
      window.homebridge.toast.info(`${camera.name}: Loading stream...`);

      try {
        await window.homebridge.request('/startStream', camera.name);
        console.log('DONE');
      } catch (err) {
        console.log(err);
        window.homebridge.toast.error(err.message);
        window.homebridge.request('/stopStream', camera.name);
      }
    },

    preparePlayer(cameraName) {
      this.player = new JSMpeg.Player(null, {
        source: JSMpegWritableSource,
        canvas: this.$refs[cameraName][0],
        audio: false,
        disableWebAssembly: true,
        pauseWhenHidden: false,
        videoBufferSize: 1024 * 1024,
        onSourceEstablished: () => {
          window.homebridge.toast.success(`${cameraName}: Connection established!`);
        },
      });

      this.player.volume = 0;
      this.player.name = cameraName;
    },
  },
};
</script>

<style scoped>
.camera-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-right: 12px;
}

.canvas {
  background: #000000;
  margin: 0;
  padding: 0;
  display: block;
  width: 100%;
  border: 1px solid var(--cui-bg-app-bar-border);
}

.theme--light.v-expansion-panels .v-expansion-panel {
  background-color: var(--cui-bg-dialog) !important;
  color: var(--cui-text-default) !important;
}

div >>> .theme--light.v-expansion-panels .v-expansion-panel-header .v-expansion-panel-header__icon .v-icon {
  color: var(--cui-text-default) !important;
}
</style>
