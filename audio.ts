import { prefs } from "./settings";
let ac: AudioContext, master: GainNode, crowd: GainNode;
export function audio() {
  if (!window.AudioContext) return;
  if (!ac) {
    ac = new AudioContext();
    master = ac.createGain();
    master.connect(ac.destination);
    const noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate),
      data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++)
      data[i] =
        (Math.random() * 2 - 1) *
        (0.9 + 0.1 * Math.sin((i * 2 * Math.PI) / data.length));
    const src = ac.createBufferSource(),
      bp = ac.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 740;
    bp.Q.value = 0.8;
    crowd = ac.createGain();
    crowd.gain.value = 0;
    src.buffer = noise;
    src.loop = true;
    src.connect(bp).connect(crowd).connect(master);
    src.start();
  }
  master.gain.value = prefs.volume / 100;
  void ac.resume();
}
export function ambience(level: number) {
  if (!ac) return;
  crowd.gain.setTargetAtTime(level, ac.currentTime, 0.25);
}
export function tone(hz = 560, duration = 0.06, end = 410, level = 0.12) {
  if (!ac) return;
  const o = ac.createOscillator(),
    g = ac.createGain(),
    now = ac.currentTime;
  o.connect(g).connect(master);
  o.frequency.value = hz;
  o.frequency.exponentialRampToValueAtTime(end, now + duration);
  g.gain.value = level;
  g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  o.start();
  o.stop(now + duration);
}
