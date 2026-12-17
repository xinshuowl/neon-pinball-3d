// Test-only tap downstream of the game master. Capture rendered PCM before
// RAF or Playwright can miss a short strike. This node itself outputs silence.
const blockSize = 2048;

class XpOutputProbe extends AudioWorkletProcessor {
  constructor() {
    super();
    this.at = 0;
    this.allocate();
  }

  allocate() {
    this.pcm = [new Float32Array(blockSize), new Float32Array(blockSize)];
  }

  process(inputs) {
    const [left, right = left] = inputs[0];
    if (!left?.length) return true;
    for (let offset = 0; offset < left.length;) {
      if (!this.at) this.first = currentFrame + offset;
      const count = Math.min(blockSize - this.at, left.length - offset);
      const end = offset + count;
      this.pcm[0].set(left.subarray(offset, end), this.at);
      this.pcm[1].set(right.subarray(offset, end), this.at);
      offset = end;
      this.at += count;
      if (this.at === blockSize) {
        this.port.postMessage({ first: this.first, pcm: this.pcm }, this.pcm.map(samples => samples.buffer));
        this.allocate();
        this.at = 0;
      }
    }
    return true;
  }
}

registerProcessor('xp-output-probe', XpOutputProbe);
