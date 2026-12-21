// Batch mono 16 kHz samples into 128 ms blocks; send no audio to the speakers.
class ChezPCM extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(2048);
    this.offset = 0;
  }
  process(inputs) {
    const samples = inputs[0]?.[0];
    if (samples) {
      this.block.set(samples, this.offset);
      this.offset += samples.length;
      if (this.offset === this.block.length) {
        this.port.postMessage(this.block, [this.block.buffer]);
        this.block = new Float32Array(2048);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('chez-pcm', ChezPCM);
