export class Wind {
  muted = false;

  start() {
    // Phones suspend audio when the page is hidden.
    if (this.context) return void this.context.resume();
    this.context = new AudioContext();
    const buffer = this.context.createBuffer(1, this.context.sampleRate * 3, this.context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    this.noise = buffer;
    const source = new AudioBufferSourceNode(this.context, { buffer, loop: true });
    this.filter = new BiquadFilterNode(this.context, { type: "bandpass", frequency: 300, Q: 0.6 });
    this.gain = new GainNode(this.context, { gain: 0 });
    source.connect(this.filter).connect(this.gain).connect(this.context.destination);
    source.start();
  }

  update(speed, paused) {
    if (!this.context) return;
    const now = this.context.currentTime;
    const volume = this.muted || paused ? 0 : Math.min(0.22, (speed / 60) ** 2 * 0.22 + 0.01);
    this.gain.gain.setTargetAtTime(volume, now, 0.15);
    this.filter.frequency.setTargetAtTime(220 + speed * 16, now, 0.15);
  }

  splat(distance) {
    if (!this.context || this.muted) return;
    const now = this.context.currentTime;
    const source = new AudioBufferSourceNode(this.context, { buffer: this.noise });
    const filter = new BiquadFilterNode(this.context, { type: "lowpass", Q: 6 });
    const gain = new GainNode(this.context);
    gain.gain.setValueAtTime(0.5 / (1 + distance / 80), now);
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.16);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    source.connect(filter).connect(gain).connect(this.context.destination);
    source.start(now, Math.random() * 2, 0.3);
  }

  chime() {
    if (!this.context || this.muted) return;
    const now = this.context.currentTime;
    [660, 990].forEach((frequency, i) => {
      const tone = new OscillatorNode(this.context, { type: "triangle", frequency });
      const gain = new GainNode(this.context, { gain: 0 });
      gain.gain.setValueAtTime(0.16, now + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.35);
      tone.connect(gain).connect(this.context.destination);
      tone.start(now + i * 0.09);
      tone.stop(now + i * 0.09 + 0.4);
    });
  }
}
