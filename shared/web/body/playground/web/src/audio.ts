/** A handful of soft sounds on the shared synth. Pops climb a pentatonic scale, so any order sounds right. */
import { midiHz, Synth } from '@shared/audio/synth.ts';
import type { FlowEvent } from '../../../base/flow.ts';
import { HEADLESS } from '../../../base/gestures.ts';
import type { Event } from './sim.ts';

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];

const HISS = 0.16; // seconds between two breaths into the balloon

export function createAudio() {
  const synth = new Synth();
  let climb = 0, lastPop = 0;
  return {
    unlock: () => synth.unlock(),
    setMuted: (on: boolean) => synth.setMuted(on),
    linked: () => [0, 4, 7].forEach((n, i) => synth.tone({ freq: midiHz(72 + n), gain: 0.12, decay: 0.25, delay: i * 0.08 })),
    /** Joining and the menu. */
    flow({ type }: FlowEvent) {
      const notes = { ready: [72, 79], start: [67, 72, 76, 79], open: [67, 62], back: [62, 67], choose: [74, 81], again: [], strong: [], droop: [] }[type];
      notes.forEach((n, i) => synth.tone({ freq: midiHz(n), gain: 0.13, decay: 0.28, delay: i * 0.09, send: 0.25 }));
    },
    /** A head that is blown up, 0..1: puffs that climb. */
    puff(swell: number) {
      if (swell < 0.04 || !synth.allow('puff', HISS)) return;
      synth.tone({ freq: 150 + 520 * swell, glideTo: 190 + 640 * swell, glideTime: HISS, gain: 0.1, decay: 0.2, type: 'triangle' });
      synth.noise({ gain: 0.03 + 0.04 * swell, decay: 0.1, filter: 'highpass', cutoff: 1800 });
    },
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
        else if (e.type === 'strong' || e.type === 'droop') [0, 4, 7, 12].forEach((n, i) => synth.tone({ freq: midiHz(60 + (e.type === 'strong' ? n : 12 - n)), gain: 0.12, decay: 0.25, delay: i * 0.06, pan, send: 0.3 }));
        else if (e.type === 'star') synth.tone({ freq: 1500, glideTo: 700, glideTime: 0.25, gain: 0.09, decay: 0.3, pan, send: 0.3 });
        else if (e.type === 'boom') {
          synth.noise({ gain: 0.32, decay: 0.28, filter: 'lowpass', cutoff: 2600, pan, send: 0.4 });
          synth.tone({ freq: 190, glideTo: 45, glideTime: 0.3, gain: 0.34, decay: 0.45, pan });
          [79, 76, 72, 84].forEach((n, i) => synth.tone({ freq: midiHz(n), gain: 0.09, decay: 0.3, delay: i < 3 ? 0.3 + i * 0.12 : HEADLESS + 0.15, pan, send: 0.3 }));
        } else if (e.type === 'arrive') synth.tone({ freq: midiHz(60 + e.lane * 4), gain: 0.16, decay: 0.5, pan, send: 0.3 });
        else [60, 64, 67, 72, 76].forEach((n) => synth.tone({ freq: midiHz(n), gain: 0.1, decay: 1.4, send: 0.5 }));
      }
    },
  };
}
