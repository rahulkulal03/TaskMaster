import { ALARM_SOUNDS } from '../constants';

const activeAudioInstances = new Set<{ stop: () => void }>();

export const stopAllAlarmSounds = () => {
  activeAudioInstances.forEach(instance => {
    try {
      instance.stop();
    } catch (e) {
      console.warn('Error stopping audio instance:', e);
    }
  });
  activeAudioInstances.clear();
};

let audioUnlocked = false;
export const unlockAudioContext = async (): Promise<boolean> => {
  if (typeof window === 'undefined') return false;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => undefined);
    }
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    source.connect(gain);
    gain.connect(ctx.destination);
    source.start(0);
    audioUnlocked = true;
    window.setTimeout(() => {
      try {
        void ctx.close();
      } catch {
        // Ignore close error
      }
    }, 150);
    return audioUnlocked;
  } catch {
    return audioUnlocked;
  }
};

const AUDIO_DB_NAME = 'TaskMasterAudioDB';
const AUDIO_DB_VERSION = 2;
const AUDIO_STORE_NAME = 'audio';

function openAudioDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(AUDIO_DB_NAME, AUDIO_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(AUDIO_STORE_NAME)) {
          db.createObjectStore(AUDIO_STORE_NAME);
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(AUDIO_STORE_NAME)) {
          try {
            db.close();
          } catch {
            // ignore close error
          }
          resolve(null);
          return;
        }
        resolve(db);
      };
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export const getCustomRingtone = async (): Promise<string | null> => {
  const local = localStorage.getItem('custom_ringtone');
  if (local) return local;

  const db = await openAudioDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
      const store = tx.objectStore(AUDIO_STORE_NAME);
      const getReq = store.get('custom_ringtone');
      getReq.onsuccess = () => resolve(getReq.result || null);
      getReq.onerror = () => resolve(null);
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {}
      };
      tx.onerror = () => {
        try {
          db.close();
        } catch {}
        resolve(null);
      };
    } catch {
      try {
        db.close();
      } catch {}
      resolve(null);
    }
  });
};

export const saveCustomRingtone = async (dataUrl: string, name: string): Promise<boolean> => {
  let savedToLocal = false;
  try {
    localStorage.setItem('custom_ringtone', dataUrl);
    savedToLocal = true;
  } catch {
    console.warn('localStorage full for custom sound, will store in IndexedDB');
  }
  try {
    localStorage.setItem('custom_ringtone_name', name);
  } catch {
    // ignore storage quota errors for metadata
  }

  const db = await openAudioDb();
  if (!db) return savedToLocal;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      const store = tx.objectStore(AUDIO_STORE_NAME);
      store.put(dataUrl, 'custom_ringtone');
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {}
        resolve(true);
      };
      tx.onerror = () => {
        try {
          db.close();
        } catch {}
        resolve(savedToLocal);
      };
    } catch {
      try {
        db.close();
      } catch {}
      resolve(savedToLocal);
    }
  });
};

export const deleteCustomRingtone = async (): Promise<void> => {
  localStorage.removeItem('custom_ringtone');
  localStorage.removeItem('custom_ringtone_name');
  localStorage.removeItem('custom_ringtone_duration');

  const db = await openAudioDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      tx.objectStore(AUDIO_STORE_NAME).delete('custom_ringtone');
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {}
        resolve();
      };
      tx.onerror = () => {
        try {
          db.close();
        } catch {}
        resolve();
      };
    } catch {
      try {
        db.close();
      } catch {}
      resolve();
    }
  });
};

export const playAlarmSound = (
  id: string,
  loop: boolean = false,
  onEnded?: () => void
): { stop: () => void } => {
  // If custom ringtone is present in localStorage or IndexedDB
  if (id === 'custom') {
    const customRingtone = localStorage.getItem('custom_ringtone');
    let currentAudio: HTMLAudioElement | null = null;
    let isStopped = false;

    const controller = {
      stop: () => {
        isStopped = true;
        if (currentAudio) {
          try {
            currentAudio.pause();
            currentAudio.currentTime = 0;
          } catch (err) {}
        }
        activeAudioInstances.delete(controller);
      }
    };
    activeAudioInstances.add(controller);

    const playSrc = (src: string) => {
      if (isStopped) return;
      try {
        currentAudio = new Audio(src);
        currentAudio.loop = loop;
        const playPromise = currentAudio.play();
        if (playPromise !== undefined) {
          playPromise.catch(e => console.warn('Custom audio playback ignored', e instanceof Error ? e.message : e));
        }
        currentAudio.onended = () => {
          if (!loop && onEnded) onEnded();
        };
      } catch (e) {
        console.warn('Custom audio playback error', e instanceof Error ? e.message : e);
      }
    };

    if (customRingtone) {
      playSrc(customRingtone);
    } else {
      getCustomRingtone().then(asyncSrc => {
        if (asyncSrc && !isStopped) {
          playSrc(asyncSrc);
        }
      });
    }

    return controller;
  }

  // If a URL-based audio is specified
  const soundConfig = ALARM_SOUNDS.find(s => s.id === id);
  if (soundConfig && soundConfig.url && soundConfig.id !== 'custom') {
    try {
      const audio = new Audio(soundConfig.url);
      audio.loop = loop;
      const playPromise = audio.play();
      if (playPromise !== undefined) {
        playPromise.catch(e => console.warn('Audio playback failed', e instanceof Error ? e.message : e));
      }
      audio.onended = () => {
        if (!loop && onEnded) onEnded();
      };
      const controller = {
        stop: () => {
          try {
            audio.pause();
            audio.currentTime = 0;
          } catch (err) {}
          activeAudioInstances.delete(controller);
        }
      };
      activeAudioInstances.add(controller);
      return controller;
    } catch (e) {
      console.warn('Audio playback failed', e instanceof Error ? e.message : e);
      return { stop: () => {} };
    }
  }

  // Web Audio API Synthesis for 10-Second Alarm Sounds
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return { stop: () => {} };
    const audioCtx = new AudioContextClass();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }

    const masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(0.75, audioCtx.currentTime);
    masterGain.connect(audioCtx.destination);

    let isPlaying = true;
    let loopTimeout: any = null;
    let endTimeout: any = null;

    // Helper: Play a tone with ADSR envelope
    const playTone = (
      freq: number,
      type: OscillatorType,
      duration: number,
      vol: number,
      startTime: number,
      attack: number = 0.02,
      decay: number = 0.1
    ) => {
      if (!isPlaying) return;
      try {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, startTime);

        const peakVol = Math.max(0.0001, vol);
        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(peakVol, startTime + attack);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        osc.connect(gain);
        gain.connect(masterGain);

        osc.start(startTime);
        osc.stop(startTime + duration + 0.05);
      } catch (err) {
        console.warn('Error scheduling note:', err);
      }
    };

    // Helper: Inharmonic bell strike with overtone partials
    const playBellStrike = (
      freq: number,
      duration: number,
      vol: number,
      startTime: number
    ) => {
      if (!isPlaying) return;
      const partials = [
        { mult: 1.0, gain: 0.6, decay: duration },
        { mult: 2.0, gain: 0.25, decay: duration * 0.7 },
        { mult: 2.76, gain: 0.18, decay: duration * 0.5 },
        { mult: 4.07, gain: 0.1, decay: duration * 0.35 }
      ];
      partials.forEach(p => {
        playTone(freq * p.mult, 'sine', p.decay, vol * p.gain, startTime, 0.005);
      });
    };

    // Helper: Bamboo flute note with vibrato LFO
    const playFluteNote = (
      freq: number,
      duration: number,
      vol: number,
      startTime: number
    ) => {
      if (!isPlaying) return;
      try {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const filter = audioCtx.createBiquadFilter();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, startTime);

        // 5Hz vibrato
        const lfo = audioCtx.createOscillator();
        const lfoGain = audioCtx.createGain();
        lfo.frequency.setValueAtTime(5.2, startTime);
        lfoGain.gain.setValueAtTime(freq * 0.015, startTime);
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(freq * 3, startTime);

        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(vol, startTime + 0.15);
        gain.gain.setValueAtTime(vol * 0.85, startTime + duration - 0.2);
        gain.gain.linearRampToValueAtTime(0.0001, startTime + duration);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(masterGain);

        lfo.start(startTime);
        osc.start(startTime);
        lfo.stop(startTime + duration + 0.05);
        osc.stop(startTime + duration + 0.05);
      } catch (err) {
        console.warn('Flute note failed:', err);
      }
    };

    // Helper: Ocean wave swell using filtered noise
    const playOceanSwell = (
      duration: number,
      vol: number,
      startTime: number
    ) => {
      if (!isPlaying) return;
      try {
        const bufferSize = audioCtx.sampleRate * 2;
        const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          data[i] = Math.random() * 2 - 1;
        }

        const noise = audioCtx.createBufferSource();
        noise.buffer = buffer;
        noise.loop = true;

        const filter = audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(150, startTime);
        filter.frequency.linearRampToValueAtTime(650, startTime + 4.5);
        filter.frequency.linearRampToValueAtTime(180, startTime + duration);

        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(vol, startTime + 4.5);
        gain.gain.linearRampToValueAtTime(0.0001, startTime + duration);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(masterGain);

        noise.start(startTime);
        noise.stop(startTime + duration);
      } catch (err) {
        console.warn('Ocean swell failed:', err);
      }
    };

    // Helper: Kick punch
    const playSubKick = (startTime: number) => {
      if (!isPlaying) return;
      try {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(140, startTime);
        osc.frequency.exponentialRampToValueAtTime(45, startTime + 0.12);

        gain.gain.setValueAtTime(0.7, startTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.15);

        osc.connect(gain);
        gain.connect(masterGain);

        osc.start(startTime);
        osc.stop(startTime + 0.16);
      } catch (err) {}
    };

    // Helper: Siren pitch-swept tone
    const playSirenSweep = (
      startFreq: number,
      endFreq: number,
      duration: number,
      vol: number,
      startTime: number,
      type: OscillatorType = 'sawtooth'
    ) => {
      if (!isPlaying) return;
      try {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(startFreq, startTime);
        osc.frequency.linearRampToValueAtTime(endFreq, startTime + duration);

        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(vol, startTime + 0.02);
        gain.gain.setValueAtTime(vol, startTime + Math.max(0.02, duration - 0.02));
        gain.gain.linearRampToValueAtTime(0.0001, startTime + duration);

        osc.connect(gain);
        gain.connect(masterGain);

        osc.start(startTime);
        osc.stop(startTime + duration + 0.05);
      } catch (err) {
        console.warn('Siren sweep failed:', err);
      }
    };

    // Schedules a 20-second track starting at trackStart
    const schedule10SecondTrack = (trackId: string, trackStart: number) => {
      const validId = ALARM_SOUNDS.some(s => s.id === trackId) ? trackId : 'alarm_1';

      switch (validId) {
        case 'alarm_1': {
          // 1. Sunrise Melody: Pentatonic morning progression in C Major
          // Ambient warm pad
          playTone(130.81, 'triangle', 4.5, 0.25, trackStart, 0.4); // C3
          playTone(196.0, 'sine', 4.5, 0.2, trackStart, 0.4);      // G3
          playTone(174.61, 'triangle', 5.0, 0.25, trackStart + 4.5, 0.4); // F3
          playTone(261.63, 'sine', 5.0, 0.2, trackStart + 4.5, 0.4);      // C4

          // Ascending morning chime melody
          const notes = [
            { f: 261.63, t: 0.0, d: 0.7 }, // C4
            { f: 329.63, t: 0.8, d: 0.7 }, // E4
            { f: 392.00, t: 1.6, d: 0.8 }, // G4
            { f: 440.00, t: 2.4, d: 0.9 }, // A4
            { f: 523.25, t: 3.4, d: 0.7 }, // C5
            { f: 587.33, t: 4.2, d: 0.7 }, // D5
            { f: 659.25, t: 5.0, d: 0.8 }, // E5
            { f: 783.99, t: 5.9, d: 1.1 }, // G5
            { f: 659.25, t: 7.1, d: 0.5 }, // E5
            { f: 587.33, t: 7.7, d: 0.5 }, // D5
            { f: 523.25, t: 8.3, d: 0.6 }  // C5
          ];
          notes.forEach(n => {
            playTone(n.f, 'sine', n.d, 0.45, trackStart + n.t, 0.04);
            playTone(n.f * 2, 'sine', n.d * 0.7, 0.15, trackStart + n.t, 0.04);
          });
          // Sustained warm major chord resolution from 8.8s to 10.0s
          [261.63, 329.63, 392.00, 523.25].forEach(freq => {
            playTone(freq, 'sine', 1.2, 0.35, trackStart + 8.8, 0.05);
          });
          break;
        }

        case 'alarm_2': {
          // 2. Gentle Chimes: Sparkling crystal wind chimes
          const chimes = [
            { f: 659.25, t: 0.0, d: 1.4 },  // E5
            { f: 987.77, t: 1.1, d: 1.4 },  // B5
            { f: 830.61, t: 2.2, d: 1.4 },  // G#5
            { f: 1108.73, t: 3.3, d: 1.4 }, // C#6
            { f: 1318.51, t: 4.4, d: 1.4 }, // E6
            { f: 987.77, t: 5.5, d: 1.5 },  // B5
            { f: 1661.22, t: 5.6, d: 1.5 }, // G#6
            // Sparkling cascade
            { f: 659.25, t: 6.8, d: 1.2 },
            { f: 830.61, t: 7.0, d: 1.2 },
            { f: 987.77, t: 7.2, d: 1.2 },
            { f: 1108.73, t: 7.4, d: 1.2 },
            { f: 1318.51, t: 7.6, d: 1.4 },
            // Farewell triad
            { f: 659.25, t: 8.3, d: 1.6 },
            { f: 987.77, t: 8.3, d: 1.6 },
            { f: 1318.51, t: 8.3, d: 1.6 }
          ];
          chimes.forEach(c => {
            playBellStrike(c.f, c.d, 0.5, trackStart + c.t);
          });
          break;
        }

        case 'alarm_3': {
          // 3. Energetic Pulse: Upbeat EDM fitness wake alarm
          // Rhythmic sub-kicks every 0.8s
          for (let i = 0; i < 12; i++) {
            playSubKick(trackStart + i * 0.8);
          }
          // Phase 1: Dual-tone pulse (0s - 3.2s)
          for (let i = 0; i < 4; i++) {
            const baseT = trackStart + i * 0.8;
            playTone(880, 'square', 0.1, 0.35, baseT, 0.01);
            playTone(1175, 'square', 0.1, 0.35, baseT + 0.18, 0.01);
            playTone(880, 'square', 0.12, 0.35, baseT + 0.36, 0.01);
          }
          // Phase 2: Motivating arpeggio (3.2s - 6.4s)
          const arp = [440, 554.37, 659.25, 880, 1108.73, 880, 659.25, 554.37];
          arp.forEach((f, idx) => {
            playTone(f, 'sawtooth', 0.18, 0.3, trackStart + 3.2 + idx * 0.38, 0.01);
          });
          // Phase 3: Triple-staccato climax (6.4s - 9.4s)
          for (let i = 0; i < 3; i++) {
            const t = trackStart + 6.5 + i * 0.9;
            playTone(1318.51, 'square', 0.08, 0.4, t, 0.01);
            playTone(1567.98, 'square', 0.08, 0.4, t + 0.15, 0.01);
            playTone(1760.00, 'square', 0.12, 0.45, t + 0.3, 0.01);
          }
          // Punchy resolve
          playTone(1760.0, 'square', 0.15, 0.45, trackStart + 9.5, 0.01);
          playTone(2093.0, 'square', 0.25, 0.5, trackStart + 9.7, 0.01);
          break;
        }

        case 'alarm_4': {
          // 4. Harmonic Bells: Resonant sanctuary temple & cathedral bronze bells
          playBellStrike(329.63, 3.2, 0.65, trackStart + 0.0); // E4
          playBellStrike(440.00, 3.0, 0.65, trackStart + 2.5); // A4
          playBellStrike(554.37, 2.8, 0.65, trackStart + 5.0); // C#5
          // Grand resonant chord strike at 7.2s ringing through 10.0s
          playBellStrike(329.63, 2.8, 0.55, trackStart + 7.2);
          playBellStrike(440.00, 2.8, 0.55, trackStart + 7.2);
          playBellStrike(554.37, 2.8, 0.55, trackStart + 7.2);
          playBellStrike(659.25, 2.8, 0.5, trackStart + 7.2);
          break;
        }

        case 'alarm_5': {
          // 5. Zen Flute Flow: Mindful bamboo Shakuhachi flute melody with vibrato
          playFluteNote(293.66, 2.1, 0.45, trackStart + 0.0); // D4
          playFluteNote(349.23, 1.2, 0.45, trackStart + 2.2); // F4
          playFluteNote(392.00, 1.0, 0.45, trackStart + 3.4); // G4
          playFluteNote(440.00, 2.2, 0.5, trackStart + 4.5);  // A4
          playFluteNote(523.25, 0.9, 0.45, trackStart + 6.8); // C5
          playFluteNote(440.00, 0.7, 0.45, trackStart + 7.7); // A4
          playFluteNote(293.66, 1.7, 0.45, trackStart + 8.4); // D4 closing resolve
          break;
        }

        case 'alarm_6': {
          // 6. Cosmic Synthwave: 80s retro synth arpeggio progression
          const patternA = [220, 261.63, 329.63, 440, 523.25, 659.25, 523.25, 440]; // Am
          const patternF = [174.61, 220, 261.63, 349.23, 440, 523.25, 440, 349.23]; // F
          const patternG = [196.00, 246.94, 293.66, 392, 493.88, 587.33, 493.88, 392]; // G

          // Am section (0s - 3.2s)
          patternA.forEach((f, i) => {
            playTone(f, 'sawtooth', 0.22, 0.3, trackStart + i * 0.2, 0.01);
            playTone(f * 2, 'sine', 0.2, 0.12, trackStart + i * 0.2, 0.01);
          });
          // F section (3.2s - 6.4s)
          patternF.forEach((f, i) => {
            playTone(f, 'sawtooth', 0.22, 0.3, trackStart + 3.2 + i * 0.2, 0.01);
            playTone(f * 2, 'sine', 0.2, 0.12, trackStart + 3.2 + i * 0.2, 0.01);
          });
          // G section (6.4s - 8.6s)
          patternG.forEach((f, i) => {
            playTone(f, 'sawtooth', 0.22, 0.32, trackStart + 6.4 + i * 0.18, 0.01);
          });
          // Sustained retro synth pad wash (8.6s - 10.0s)
          [220, 329.63, 440, 523.25, 659.25].forEach(freq => {
            playTone(freq, 'sawtooth', 1.4, 0.25, trackStart + 8.6, 0.05);
          });
          break;
        }

        case 'alarm_7': {
          // 7. Uplifting Arpeggio: Radiant acoustic harp / kalimba cascades in D Major
          const cascadeD = [293.66, 369.99, 440, 587.33, 739.99, 880];
          const cascadeG = [392.00, 493.88, 587.33, 783.99, 987.77, 1174.66];
          const cascadeA = [440.00, 554.37, 659.25, 880, 1108.73, 1318.51];

          cascadeD.forEach((f, idx) => {
            playTone(f, 'triangle', 0.8, 0.45, trackStart + idx * 0.18, 0.01);
            playTone(f, 'sine', 0.8, 0.2, trackStart + idx * 0.18, 0.01);
          });
          cascadeG.forEach((f, idx) => {
            playTone(f, 'triangle', 0.8, 0.45, trackStart + 2.5 + idx * 0.18, 0.01);
            playTone(f, 'sine', 0.8, 0.2, trackStart + 2.5 + idx * 0.18, 0.01);
          });
          cascadeA.forEach((f, idx) => {
            playTone(f, 'triangle', 0.8, 0.45, trackStart + 5.0 + idx * 0.18, 0.01);
            playTone(f, 'sine', 0.8, 0.2, trackStart + 5.0 + idx * 0.18, 0.01);
          });
          // Grand final flourish landing on high D6
          const grandFlourish = [587.33, 739.99, 880, 1108.73, 1174.66];
          grandFlourish.forEach((f, idx) => {
            playTone(f, 'triangle', idx === 4 ? 1.6 : 0.6, 0.5, trackStart + 7.5 + idx * 0.18, 0.01);
            playTone(f, 'sine', idx === 4 ? 1.6 : 0.6, 0.25, trackStart + 7.5 + idx * 0.18, 0.01);
          });
          break;
        }

        case 'alarm_8': {
          // 8. Radiant Marimba: Tropical wooden percussive marimba groove
          const playMarimba = (f: number, t: number, vol: number = 0.5) => {
            playTone(f, 'sine', 0.35, vol, trackStart + t, 0.005);
            playTone(f * 3, 'sine', 0.12, vol * 0.35, trackStart + t, 0.005);
          };

          // Section 1 (0s - 2.5s)
          [392, 493.88, 587.33, 783.99, 587.33, 493.88, 392].forEach((f, i) => {
            playMarimba(f, i * 0.35);
          });
          // Section 2 (2.5s - 5.0s)
          [523.25, 659.25, 783.99, 1046.5, 783.99, 659.25, 523.25].forEach((f, i) => {
            playMarimba(f, 2.5 + i * 0.35);
          });
          // Section 3 (5.0s - 7.5s)
          [587.33, 739.99, 880, 1174.66, 880, 739.99].forEach((f, i) => {
            playMarimba(f, 5.0 + i * 0.35);
          });
          // Section 4 (7.5s - 10.0s): Joyful mallet roll + final strike on high G5
          for (let i = 0; i < 6; i++) {
            playMarimba(587.33 + i * 35, 7.5 + i * 0.15, 0.4);
          }
          playMarimba(783.99, 8.6, 0.65);
          playMarimba(1567.98, 8.6, 0.3);
          break;
        }

        case 'alarm_9': {
          // 9. Crisp Digital Wake: Clean modern smart-device wake pattern
          // 0s - 2.5s: Modern two-pip pattern
          for (let i = 0; i < 3; i++) {
            const t = trackStart + i * 0.8;
            playTone(1200, 'sine', 0.08, 0.45, t, 0.005);
            playTone(1600, 'square', 0.08, 0.3, t + 0.1, 0.005);
          }
          // 2.5s - 5.0s: Accelerating triple-pip
          for (let i = 0; i < 4; i++) {
            const t = trackStart + 2.5 + i * 0.6;
            playTone(1400, 'sine', 0.06, 0.45, t, 0.005);
            playTone(1800, 'square', 0.06, 0.3, t + 0.08, 0.005);
            playTone(1400, 'sine', 0.06, 0.45, t + 0.16, 0.005);
          }
          // 5.0s - 7.5s: 4-pulse pattern
          for (let i = 0; i < 4; i++) {
            const t = trackStart + 5.0 + i * 0.55;
            playTone(1600, 'square', 0.05, 0.4, t, 0.005);
            playTone(2000, 'sine', 0.05, 0.4, t + 0.07, 0.005);
            playTone(1600, 'square', 0.05, 0.4, t + 0.14, 0.005);
            playTone(2000, 'sine', 0.07, 0.45, t + 0.21, 0.005);
          }
          // 7.5s - 10.0s: Wake cadence resolution
          const finalBeeps = [1200, 1500, 1800, 2200, 2600];
          finalBeeps.forEach((f, idx) => {
            playTone(f, 'sine', 0.08, 0.5, trackStart + 7.6 + idx * 0.14, 0.005);
            playTone(f * 0.5, 'square', 0.08, 0.2, trackStart + 7.6 + idx * 0.14, 0.005);
          });
          playTone(2000, 'sine', 0.1, 0.5, trackStart + 8.8, 0.005);
          playTone(2500, 'sine', 0.2, 0.55, trackStart + 9.0, 0.005);
          break;
        }

        case 'alarm_10': {
          // 10. Oceanic Harmony: Ambient wave swell + Major 7th sunrise chord
          playOceanSwell(9.8, 0.35, trackStart);

          // Ethereal sunrise chord pads: Fmaj7 (F3, A3, C4, E4, G4)
          const padFreqs = [174.61, 220.00, 261.63, 329.63, 392.00];
          padFreqs.forEach((f, idx) => {
            playTone(f, 'sine', 9.5, 0.22, trackStart + 0.5 + idx * 0.2, 1.5);
            playTone(f, 'triangle', 9.5, 0.12, trackStart + 0.5 + idx * 0.2, 1.5);
          });

          // Celestial sparkling drops over the wave
          [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
            playBellStrike(f, 2.0, 0.35, trackStart + 4.5 + idx * 0.7);
          });
          break;
        }

        case 'siren_1': {
          // 11. Emergency Wail Siren: Classic rising and falling emergency vehicle wail
          // 5 cycles of 2.0s each (rising 1s: 650Hz->1350Hz, falling 1s: 1350Hz->650Hz)
          const cycleCount = 5;
          const cycleDuration = 2.0;
          for (let i = 0; i < cycleCount; i++) {
            const cycleStart = trackStart + i * cycleDuration;
            // Primary sawtooth piercing wail
            playSirenSweep(650, 1350, 1.0, 0.75, cycleStart, 'sawtooth');
            playSirenSweep(1350, 650, 1.0, 0.75, cycleStart + 1.0, 'sawtooth');
            // Detuned secondary triangle wave for acoustic presence & thick body
            playSirenSweep(654, 1358, 1.0, 0.45, cycleStart, 'triangle');
            playSirenSweep(1358, 654, 1.0, 0.45, cycleStart + 1.0, 'triangle');
          }
          break;
        }

        case 'siren_2': {
          // 12. Rapid Yelp Siren: High-frequency rapid police intersection yelp
          // Fast 0.35s upward sweeps (28 sweeps over 20s)
          const yelpDuration = 0.35;
          const yelpCount = Math.floor(10.0 / yelpDuration);
          for (let i = 0; i < yelpCount; i++) {
            const yelpStart = trackStart + i * yelpDuration;
            playSirenSweep(750, 1650, 0.32, 0.85, yelpStart, 'sawtooth');
            playSirenSweep(755, 1660, 0.32, 0.45, yelpStart, 'triangle');
          }
          break;
        }

        case 'siren_3': {
          // 13. Air Raid Siren: Spooling dual-port mechanical air raid horn
          // Dual rotor chord (1.0x and 1.2x minor 3rd) with spool-up and dramatic wails
          const airRaidSegments = [
            { start: 0.0, dur: 2.2, f1: 380, f2: 1050 },
            { start: 2.2, dur: 2.5, f1: 1050, f2: 920 },
            { start: 4.7, dur: 2.5, f1: 920, f2: 1120 },
            { start: 7.2, dur: 2.7, f1: 1120, f2: 1150 }
          ];
          airRaidSegments.forEach(seg => {
            playSirenSweep(seg.f1, seg.f2, seg.dur, 0.75, trackStart + seg.start, 'sawtooth');
            playSirenSweep(seg.f1 * 1.2, seg.f2 * 1.2, seg.dur, 0.55, trackStart + seg.start, 'sawtooth');
            playSirenSweep(seg.f1 * 0.5, seg.f2 * 0.5, seg.dur, 0.35, trackStart + seg.start, 'triangle');
          });
          // Add rhythmic port chopping tremolo pulses
          for (let t = 0; t < 10.0; t += 0.2) {
            playTone(1100, 'sine', 0.1, 0.25, trackStart + t, 0.02, 0.05);
          }
          break;
        }

        case 'siren_4': {
          // 14. Hi-Lo Two-Tone Siren: European ambulance / emergency vehicle horn
          // Alternates between 960 Hz (Hi) and 720 Hz (Lo) every 0.5s for 10 full seconds
          for (let i = 0; i < 10; i++) {
            const hiTime = trackStart + i * 1.0;
            const loTime = trackStart + i * 1.0 + 0.5;
            // High tone (960 Hz)
            playTone(960, 'sawtooth', 0.48, 0.75, hiTime, 0.01, 0.02);
            playTone(960, 'square', 0.48, 0.4, hiTime, 0.01, 0.02);
            // Low tone (720 Hz)
            playTone(720, 'sawtooth', 0.48, 0.75, loTime, 0.01, 0.02);
            playTone(720, 'square', 0.48, 0.4, loTime, 0.01, 0.02);
          }
          break;
        }

        case 'siren_5': {
          // 15. Piercing Strobe Siren: Ultra-high emergency strobe alert
          // Staccato high-frequency alert chirps followed by steep pitch dive
          for (let i = 0; i < 8; i++) {
            const burstStart = trackStart + i * 1.25;
            // 4 piercing ultra-high pulses
            const highFreqs = [1900, 2300, 2700, 3100];
            highFreqs.forEach((hf, idx) => {
              playTone(hf, 'sawtooth', 0.09, 0.85, burstStart + idx * 0.11, 0.005, 0.02);
              playTone(hf, 'square', 0.09, 0.4, burstStart + idx * 0.11, 0.005, 0.02);
            });
            // Sharp emergency dive
            playSirenSweep(2800, 1200, 0.65, 0.85, burstStart + 0.55, 'sawtooth');
            playSirenSweep(2800 * 0.5, 600, 0.65, 0.4, burstStart + 0.55, 'triangle');
          }
          break;
        }

        case 'loud_1': {
          // 16. Twin Bell Alarm Clock: Loud alternating metallic bell strikes (1760Hz & 2349Hz)
          // 2 bursts of rapid mechanical clapper ringing with short breathing pauses
          for (let burst = 0; burst < 2; burst++) {
            const burstStart = trackStart + burst * 5.0;
            const strikeCount = 32; // 16 pairs of alternating bell strikes over 4.2 seconds
            for (let s = 0; s < strikeCount; s++) {
              const strikeTime = burstStart + s * 0.13;
              const isBellOne = s % 2 === 0;
              const f = isBellOne ? 1760.0 : 2349.3;
              // Main bell strike tone
              playTone(f, 'sine', 0.12, 0.75, strikeTime, 0.003, 0.05);
              playTone(f, 'triangle', 0.10, 0.45, strikeTime, 0.003, 0.04);
              // Metallic inharmonic overtones
              playTone(f * 2.76, 'sine', 0.08, 0.25, strikeTime, 0.002, 0.03);
              playTone(f * 4.2, 'sine', 0.05, 0.15, strikeTime, 0.002, 0.02);
            }
          }
          break;
        }

        case 'loud_2': {
          // 17. Crystal Morning Flute: Bright, pure high-register morning flute melody in G Major
          const fluteNotes = [
            { f: 783.99, d: 0.6, t: 0.0 },   // G5
            { f: 987.77, d: 0.6, t: 0.7 },   // B5
            { f: 1174.66, d: 0.8, t: 1.4 },  // D6
            { f: 1318.51, d: 0.9, t: 2.3 },  // E6
            { f: 1567.98, d: 1.4, t: 3.3 },  // G6
            // Phrase 2
            { f: 1174.66, d: 0.5, t: 5.0 },  // D6
            { f: 1318.51, d: 0.5, t: 5.6 },  // E6
            { f: 1567.98, d: 0.7, t: 6.2 },  // G6
            { f: 1760.00, d: 1.8, t: 7.1 }   // A6
          ];
          fluteNotes.forEach(n => {
            playFluteNote(n.f, n.d, 0.65, trackStart + n.t);
            playBellStrike(n.f * 0.5, 1.2, 0.25, trackStart + n.t);
          });
          break;
        }

        case 'loud_3': {
          // 18. Vibrant Digital Clock: High-urgency 4-stage digital alarm clock at 2048Hz & 2560Hz
          // Stage 1 (0-2.5s): Double-beeps
          [0.0, 0.2, 1.2, 1.4].forEach(t => {
            playTone(2048, 'square', 0.08, 0.6, trackStart + t, 0.002, 0.02);
            playTone(2048, 'sine', 0.08, 0.7, trackStart + t, 0.002, 0.02);
          });
          // Stage 2 (2.5-5.0s): Triple-beeps with harmony
          [2.5, 2.7, 2.9, 3.8, 4.0, 4.2].forEach(t => {
            playTone(2048, 'square', 0.08, 0.65, trackStart + t, 0.002, 0.02);
            playTone(2560, 'sine', 0.08, 0.5, trackStart + t, 0.002, 0.02);
          });
          // Stage 3 (5.0-7.5s): Quadruple-beeps
          [5.0, 5.18, 5.36, 5.54, 6.3, 6.48, 6.66, 6.84].forEach(t => {
            playTone(2048, 'square', 0.08, 0.7, trackStart + t, 0.002, 0.02);
            playTone(2560, 'square', 0.08, 0.5, trackStart + t, 0.002, 0.02);
          });
          // Stage 4 (7.5-10.0s): Rapid continuous alert pulses (8 per sec)
          for (let p = 0; p < 18; p++) {
            const pt = trackStart + 7.5 + p * 0.13;
            playTone(2048, 'square', 0.07, 0.8, pt, 0.002, 0.02);
            playTone(2560, 'sawtooth', 0.07, 0.6, pt, 0.002, 0.02);
          }
          break;
        }

        case 'loud_4': {
          // 19. Rooster Dawn Call: Bright morning rooster crow + celebratory chimes
          const crows = [0.0, 4.8];
          crows.forEach(cStart => {
            // Rising glide rooster crow
            playSirenSweep(480, 720, 0.35, 0.7, trackStart + cStart, 'sawtooth');
            playSirenSweep(720, 960, 0.45, 0.8, trackStart + cStart + 0.35, 'sawtooth');
            playSirenSweep(960, 680, 0.6, 0.75, trackStart + cStart + 0.8, 'sawtooth');

            // Morning bells accompaniment
            [523.25, 659.25, 783.99, 1046.5].forEach((bf, bIdx) => {
              playBellStrike(bf, 1.8, 0.4, trackStart + cStart + 1.5 + bIdx * 0.4);
            });
          });
          break;
        }

        case 'loud_5': {
          // 20. High Radar Pulse: Futuristic sonar radar ping (2400Hz) and ascending crystal alert
          for (let r = 0; r < 7; r++) {
            const rt = trackStart + r * 1.4;
            // High sonar ping
            playTone(2400, 'sine', 0.45, 0.85, rt, 0.002, 0.15);
            playTone(4800, 'sine', 0.15, 0.35, rt, 0.002, 0.05);

            // Ascending crystal alert tones
            [1200, 1600, 2000, 2400].forEach((af, aIdx) => {
              playTone(af, 'triangle', 0.12, 0.4, rt + 0.4 + aIdx * 0.12, 0.01, 0.03);
            });
          }
          break;
        }

        default:
          break;
      }
    };

    const TRACK_DURATION = 20.0;
    const initialTime = audioCtx.currentTime;
    let loopIteration = 0;

    // Schedule 20-second pass (two seamlessly connected 20s movements)
    schedule10SecondTrack(id, initialTime);
    schedule10SecondTrack(id, initialTime + 10.0);

    if (loop) {
      const scheduleNextLoop = () => {
        if (!isPlaying) return;
        loopIteration++;
        const nextTime = initialTime + loopIteration * TRACK_DURATION;
        schedule10SecondTrack(id, nextTime);
        schedule10SecondTrack(id, nextTime + 10.0);
        loopTimeout = setTimeout(scheduleNextLoop, (TRACK_DURATION - 0.2) * 1000);
      };
      loopTimeout = setTimeout(scheduleNextLoop, (TRACK_DURATION - 0.2) * 1000);
    } else {
      endTimeout = setTimeout(() => {
        if (isPlaying) {
          controller.stop();
          if (onEnded) onEnded();
        }
      }, TRACK_DURATION * 1000);
    }

    const controller = {
      stop: () => {
        isPlaying = false;
        if (loopTimeout) {
          clearTimeout(loopTimeout);
          loopTimeout = null;
        }
        if (endTimeout) {
          clearTimeout(endTimeout);
          endTimeout = null;
        }
        try {
          masterGain.gain.setValueAtTime(masterGain.gain.value, audioCtx.currentTime);
          masterGain.gain.linearRampToValueAtTime(0.0001, audioCtx.currentTime + 0.05);
          setTimeout(() => {
            try {
              audioCtx.close();
            } catch (err) {}
          }, 80);
        } catch (e) {
          console.warn('Audio context close error:', e);
        }
        activeAudioInstances.delete(controller);
      }
    };

    activeAudioInstances.add(controller);
    return controller;
  } catch (e) {
    console.warn('Audio playback failed', e instanceof Error ? e.message : e);
    return { stop: () => {} };
  }
};

export const playBadgeUnlockSound = () => {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.55, ctx.currentTime);
    masterGain.connect(ctx.destination);

    const scheduleNote = (
      freq: number,
      type: OscillatorType,
      startOffset: number,
      duration: number,
      peakVol: number,
      attack: number = 0.015
    ) => {
      const t0 = ctx.currentTime + startOffset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(peakVol, t0 + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

      osc.connect(gain);
      gain.connect(masterGain);

      osc.start(t0);
      osc.stop(t0 + duration + 0.03);
    };

    // 1. Rising crystalline shimmer arpeggio (0.00s - 0.24s)
    const riseNotes = [587.33, 739.99, 880.0, 1108.73, 1174.66]; // D5 F#5 A5 C#6 D6
    riseNotes.forEach((freq, i) => {
      scheduleNote(freq, 'triangle', i * 0.052, 0.28, 0.22, 0.008);
      scheduleNote(freq * 2, 'sine', i * 0.052, 0.22, 0.09, 0.006);
    });

    // 2. Hero Triumph Chord Impact synced to badge slam (0.26s)
    scheduleNote(146.83, 'triangle', 0.26, 0.9, 0.34, 0.012); // D3 warm punch
    scheduleNote(293.66, 'triangle', 0.26, 1.35, 0.32, 0.015); // D4
    scheduleNote(440.0, 'triangle', 0.26, 1.35, 0.26, 0.015); // A4
    scheduleNote(587.33, 'sine', 0.26, 1.45, 0.3, 0.015); // D5
    scheduleNote(739.99, 'sine', 0.27, 1.45, 0.26, 0.018); // F#5
    scheduleNote(880.0, 'sine', 0.27, 1.5, 0.24, 0.018); // A5
    scheduleNote(1174.66, 'sine', 0.28, 1.65, 0.28, 0.02); // D6

    // 3. Celestial Sparkle Bell Tail (0.48s - 0.85s)
    scheduleNote(1479.98, 'sine', 0.46, 0.85, 0.16, 0.008); // F#6
    scheduleNote(1760.0, 'sine', 0.56, 0.95, 0.18, 0.008); // A6
    scheduleNote(2349.32, 'sine', 0.68, 1.15, 0.15, 0.008); // D7 sparkle

    setTimeout(() => {
      try {
        ctx.close();
      } catch {
        // ignore close error
      }
    }, 2200);
  } catch (e) {
    console.warn('Badge audio playback failed', e instanceof Error ? e.message : e);
  }
};

