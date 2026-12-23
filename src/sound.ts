/** 全部用 Web Audio 生成，沒有音檔。 */
export class Sound {
  private ctx?: AudioContext; private out!: GainNode; private noise!: AudioBuffer;
  private air!: { gain: GainNode; band: BiquadFilterNode; body: GainNode };
  private lastDrip = 0; private grind!: { gain: GainNode; band: BiquadFilterNode };
  muted = false;

  constructor() {
    try { this.muted = localStorage.getItem('spray64-muted') === '1'; } catch { /* 無痕模式 */ }
    // 手機要等「放開」才算使用者互動，所以按下與放開都試著啟動
    for (const k of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(k, () => this.wake(), { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) void this.ctx?.suspend(); else this.wake(); });
  }

  private wake() {
    if (!this.ctx) this.build();
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  private build() {
    if (typeof AudioContext === 'undefined') return;
    const c = (this.ctx = new AudioContext());
    this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 1; this.out.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // 氣流：帶通（嘶）+ 低通（氣管的悶聲）
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const band = c.createBiquadFilter(); band.type = 'bandpass';
    const low = c.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 420;
    const gain = c.createGain(), body = c.createGain(); gain.gain.value = body.gain.value = 0;
    src.connect(band).connect(gain).connect(this.out); src.connect(low).connect(body).connect(this.out);
    src.start();
    this.air = { gain, band, body };
    // 摩擦聲：鋸、磨、刮共用一條
    const gb = c.createBiquadFilter(), gg = c.createGain(); gb.type = 'bandpass'; gb.Q.value = 1.2; gg.gain.value = 0; src.connect(gb).connect(gg).connect(this.out); this.grind = { gain: gg, band: gb };
  }

  setMuted(v: boolean) {
    this.muted = v;
    if (this.ctx) this.out.gain.setTargetAtTime(v ? 0 : 1, this.ctx.currentTime, 0.02);
    try { localStorage.setItem('spray64-muted', v ? '1' : '0'); } catch { /* 無痕模式 */ }
  }

  /** cm：噴槍距離；speed：0 停住 .. 1 很快。沒在噴時 on = false */
  spray(on: boolean, cm: number, speed: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, far = (cm - 5) / 20, { gain, band, body } = this.air;
    gain.gain.setTargetAtTime(on ? 0.2 - 0.05 * far + 0.07 * speed : 0, t, on ? 0.025 : 0.05);
    body.gain.setTargetAtTime(on ? 0.1 + 0.14 * far : 0, t, on ? 0.03 : 0.07);
    if (!on) return;
    band.frequency.setTargetAtTime((7200 - 4600 * far) * (1 + 0.28 * speed), t, 0.05); // 近：尖；遠：鬆散
    band.Q.setTargetAtTime(1.9 - 1.5 * far, t, 0.05);
  }

  /** 噴槍按鈕：按下比放開清楚一點 */
  click(down: boolean) { this.knock(0, down ? 1900 : 1250, 3, down ? 0.32 : 0.2, 0.028); }
  /** 轉盤的棘輪，v 是轉多快（0..1） */
  tick(v: number) { this.knock(0, 1500 + 1300 * v, 6, 0.1 + 0.12 * v, 0.02); }
  /** 搖漆罐：鋼珠在罐子裡來回敲 */
  shake() { for (let i = 0; i < 8; i++) this.knock(0.02 + (i >> 1) * 0.15 + (i & 1) * 0.055 + Math.random() * 0.012, (i & 1 ? 3300 : 2700) + Math.random() * 300, 9, i & 1 ? 0.5 : 0.8, 0.05); }
  /** 持續的摩擦：v 是多用力（0 = 停），freq 越高越尖 */
  rub(v: number, freq = 2400, q = 1.2) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime; this.grind.gain.gain.setTargetAtTime(Math.min(1, v) * 0.42, t, 0.025);
    if (v > 0) { this.grind.band.frequency.setTargetAtTime(freq, t, 0.03); this.grind.band.Q.setTargetAtTime(q, t, 0.03); }
  }
  /** 起子滑掉：一串喀喀聲 */
  slip() { for (let i = 0; i < 4; i++) this.knock(i * 0.035, 2600 - i * 260, 5, 0.6 - i * 0.1, 0.03); this.buzz([12, 20, 12]); }
  /** 零件卡進定位、螺絲鎖到底 */
  clunk(v = 1) { this.knock(0, 420, 1.6, 0.9 * v, 0.07); this.knock(0.012, 1500, 4, 0.5 * v, 0.04); this.buzz(18); }
  /** 塑膠彈開、扣上：短而脆 */
  snap(v = 1) { this.knock(0, 3400, 2, 0.95 * v, 0.016); this.knock(0.006, 1900, 5, 0.7 * v, 0.04); this.knock(0.032, 4400, 6, 0.28 * v, 0.03); this.buzz(14); }
  /** 紙板彈開、插回去：悶一點 */
  card(v = 1) { this.knock(0, 1100, 1, 0.8 * v, 0.035); this.knock(0.012, 420, 1.4, 0.55 * v, 0.08); this.buzz(10); }
  /** 膠擠出來、零件拔開的小聲音 */
  pop(freq = 700, v = 0.4) { this.knock(0, freq, 7, v, 0.06); }
  private buzz(p: number | number[]) { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(p); }
  private knock(delay: number, freq: number, q: number, vol: number, len: number) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + len + 0.01);
  }

  /** 一塊完成：一次比一次高的清脆鈴聲。steps 給多個音就是和弦琶音 */
  ding(steps: number[]) {
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(steps.length > 1 ? [20, 40, 30] : 24);
    if (!this.ctx) return;
    const c = this.ctx, scale = [0, 2, 4, 7, 9, 12, 14, 16, 19];
    steps.forEach((s, k) => [1, 2.76].forEach((mul, h) => {
      const t = c.currentTime + k * 0.085, o = c.createOscillator(), g = c.createGain();
      o.frequency.value = 659.3 * 2 ** (scale[Math.min(s, scale.length - 1)] / 12) * mul;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(h ? 0.05 : 0.2, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0004, t + (h ? 0.35 : 1));
      o.connect(g).connect(this.out); o.start(t); o.stop(t + 1.05);
    }));
  }
  /** 撕膠帶：一小段一小段的爆裂聲，撕越快越密 */
  rip(speed: number) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = 1500 + 2600 * speed + Math.random() * 700; f.Q.value = 1.1;
    g.gain.setValueAtTime(0.16 + 0.3 * speed, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.045);
    s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + 0.05);
    navigator.vibrate?.(6);
  }

  /** 流漆了：一聲小水滴 + 短震動 */
  drip() {
    const now = performance.now();
    if (now - this.lastDrip < 160) return;
    this.lastDrip = now;
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(16);
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(), f = 620 + Math.random() * 160;
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.9, t + 0.07);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.12);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.14);
  }
}
