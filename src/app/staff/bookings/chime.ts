let ctx: AudioContext | null = null;
let waiting = false;

/** Browsers play sound only after the person has clicked or typed in the page: the first time they do, sound is on. */
export function readyChime(): void {
  if (waiting || typeof AudioContext === 'undefined') return;
  waiting = true;
  const wake = () => {
    ctx ??= new AudioContext();
    ctx
      .resume()
      .then(() => ['pointerdown', 'keydown'].forEach((e) => document.removeEventListener(e, wake, true)))
      .catch(() => undefined);
  };
  ['pointerdown', 'keydown'].forEach((e) => document.addEventListener(e, wake, true));
}

/** Two soft notes for a booking, three rising ones for a receipt that waits for a review. */
export function chime(receipt: boolean): void {
  if (typeof AudioContext === 'undefined') return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
    const at = ctx.currentTime + 0.03;
    (receipt ? [659.25, 783.99, 1046.5] : [880, 659.25]).forEach((hz, i) => note(ctx!, hz, at + i * 0.18));
  } catch {
    // no sound device
  }
}

function note(c: AudioContext, hz: number, at: number): void {
  const tone = c.createOscillator();
  const volume = c.createGain();
  tone.type = 'sine';
  tone.frequency.value = hz;
  volume.gain.setValueAtTime(0.0001, at);
  volume.gain.exponentialRampToValueAtTime(0.35, at + 0.02);
  volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
  tone.connect(volume).connect(c.destination);
  tone.start(at);
  tone.stop(at + 0.55);
}
