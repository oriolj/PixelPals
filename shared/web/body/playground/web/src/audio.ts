/** A handful of soft sounds on the shared synth. Pops climb a pentatonic scale, so any order sounds right. */
import { midiHz, Synth } from '@shared/audio/synth.ts';
import type { Event } from './sim.ts';

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];

export function createAudio() {
  const synth = new Synth();
  let climb = 0, lastPop = 0;
  return {
    unlock: () => synth.unlock(),
    setMuted: (on: boolean) => synth.setMuted(on),
    linked: () => [0, 4, 7].forEach((n, i) => synth.tone({ freq: midiHz(72 + n), gain: 0.12, decay: 0.25, delay: i * 0.08 })),
    play(events: readonly Event[], time: number, lanes: number) {
      for (const e of events) {
        const pan = Math.max(-0.7, Math.min(0.7, e.x / (lanes * 2.5)));
        if (e.type === 'pop') {
          if (!synth.allow('pop', 0.03)) continue;
          climb = time - lastPop > 1.5 ? 0 : Math.min(SCALE.length - 1, climb + 1);
          lastPop = time;
          const freq = midiHz(67 + SCALE[climb]);
          synth.tone({ freq: freq * 0.7, glideTo: freq, glideTime: 0.04, gain: 0.2, decay: 0.22, pan, send: 0.2 });
          synth.noise({ gain: 0.08, decay: 0.03, filter: 'highpass', cutoff: 3000, pan });
        } else if (e.type === 'jump') synth.tone({ freq: 170, glideTo: 420, glideTime: 0.18, gain: 0.2, decay: 0.3, type: 'triangle', pan });
        else if (e.type === 'star') synth.tone({ freq: 1500, glideTo: 700, glideTime: 0.25, gain: 0.09, decay: 0.3, pan, send: 0.3 });
        else if (e.type === 'arrive') synth.tone({ freq: midiHz(60 + e.lane * 4), gain: 0.16, decay: 0.5, pan, send: 0.3 });
        else [60, 64, 67, 72, 76].forEach((n) => synth.tone({ freq: midiHz(n), gain: 0.1, decay: 1.4, send: 0.5 }));
      }
    },
  };
}
