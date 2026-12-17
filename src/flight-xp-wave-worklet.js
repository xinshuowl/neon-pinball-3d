import { createWaveMix } from './flight-xp-wave-mix.js';

class XpWaveMixProcessor extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    const { pcm, profile, active } = processorOptions;
    this.mixer = createWaveMix(pcm, sampleRate, profile, active);
    this.port.onmessage = ({ data }) => {
      if (data.active !== undefined) this.mixer.setActive(data.active, data.frame);
      else this.mixer.play(data.id, data.frame, data.tick);
    };
  }
  process(_inputs, outputs) {
    const channels = outputs[0];
    if (!channels?.length) return true;
    this.mixer.render(channels[0], currentFrame);
    // Imported effects are mono; WaveMix's stereo configuration sends
    // the same full-volume samples to both physical output channels.
    for (let i = 1; i < channels.length; i++) channels[i].set(channels[0]);
    return true;
  }
}

registerProcessor('cadet-xp-wave-mix', XpWaveMixProcessor);
