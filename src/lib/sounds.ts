export class SoundManager {
    private static instance: SoundManager;
    public isMuted: boolean = false;
    private audioCtx: AudioContext | null = null;

    private constructor() {}

    public static getInstance(): SoundManager {
        if (!SoundManager.instance) {
            SoundManager.instance = new SoundManager();
        }
        return SoundManager.instance;
    }

    private getContext(): AudioContext | null {
        if (typeof window === 'undefined') return null;
        if (!this.audioCtx) {
            try {
                this.audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
            } catch (e) {
                console.error("Web Audio API not supported", e);
            }
        }
        return this.audioCtx;
    }

    public toggleMute() {
        this.isMuted = !this.isMuted;
    }

    public setMuted(muted: boolean) {
        this.isMuted = muted;
        if (!muted && this.audioCtx && this.audioCtx.state === 'suspended') {
            this.audioCtx.resume().catch(() => {});
        }
    }

    private playTone(freq: number, type: OscillatorType | string, duration: number, vol: number, pan: number = 0, isNoise: boolean = false) {
        if (this.isMuted) return;
        const ctx = this.getContext();
        if (!ctx) return;

        if (ctx.state === 'suspended') {
            ctx.resume();
        }

        const outNode = ctx.destination;
        let panner: PannerNode | StereoPannerNode | undefined;
        
        // Use StereoPanner if available, else fallback to 3D Panner
        if (ctx.createStereoPanner) {
            panner = ctx.createStereoPanner();
            panner.pan.setValueAtTime(pan, ctx.currentTime);
        } else {
            panner = ctx.createPanner();
            panner.panningModel = 'equalpower';
            panner.setPosition(pan, 0, 1 - Math.abs(pan));
        }
        
        panner.connect(outNode);

        const gain = ctx.createGain();
        gain.connect(panner);

        if (isNoise) {
            const bufferSize = ctx.sampleRate * duration;
            const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) {
                data[i] = Math.random() * 2 - 1;
            }
            const noise = ctx.createBufferSource();
            noise.buffer = buffer;

            // Filter for felt/cloth sound
            const filter = ctx.createBiquadFilter();
            filter.type = (type as BiquadFilterType) || 'bandpass';
            filter.frequency.setValueAtTime(freq, ctx.currentTime);
            filter.Q.value = 1;

            noise.connect(filter);
            filter.connect(gain);

            gain.gain.setValueAtTime(vol, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration);

            noise.start();
            return;
        }

        const osc = ctx.createOscillator();
        osc.type = type as OscillatorType;
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        
        gain.gain.setValueAtTime(vol, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration);

        osc.connect(gain);

        osc.start();
        osc.stop(ctx.currentTime + duration);
    }

    public playWin(pan: number = 0) {
        if (this.isMuted) return;
        const ctx = this.getContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') ctx.resume();

        // Refined two-note luxury casino harmonic chime (complements pot-sweep cloth audio)
        setTimeout(() => {
            this.playTone(659.25, 'sine', 0.36, 0.08, pan); // E5
        }, 420);
        setTimeout(() => {
            this.playTone(987.77, 'sine', 0.55, 0.09, pan); // B5
            this.playTone(1318.5, 'triangle', 0.5, 0.04, pan); // E6 shimmer
        }, 560);
    }

    public playChip(pan: number = 0) {
        // High click sound for chip, stereo
        this.playTone(2000, 'square', 0.05, 0.05, pan);
        setTimeout(() => this.playTone(2200, 'square', 0.05, 0.05, pan), 30);
    }

    /**
     * Synthesizes clay casino chips sliding/rubbing smoothly across wool felt cloth
     * when pushed from a player's seat into the pot.
     */
    public playChipSlide(pan: number = 0) {
        if (this.isMuted) return;
        const ctx = this.getContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
        }

        const now = ctx.currentTime;
        const duration = 0.28;
        const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);

        // Pink-tinted textured friction noise (softer & warmer than harsh white noise)
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < bufferSize; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.997 * b0 + white * 0.029;
            b1 = 0.985 * b1 + white * 0.032;
            b2 = 0.950 * b2 + white * 0.048;
            data[i] = (b0 + b1 + b2 + white * 0.14) * 0.55;
        }

        const outNode = ctx.destination;
        let panner: PannerNode | StereoPannerNode;
        if (ctx.createStereoPanner) {
            panner = ctx.createStereoPanner();
            panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);
        } else {
            panner = ctx.createPanner();
            panner.panningModel = 'equalpower';
            panner.setPosition(pan, 0, 1 - Math.abs(pan));
        }
        panner.connect(outNode);

        // Layer 1: Primary woven baize cloth friction sweep (1450 Hz -> 780 Hz)
        const noise = ctx.createBufferSource();
        noise.buffer = buffer;

        const bandpass = ctx.createBiquadFilter();
        bandpass.type = 'bandpass';
        bandpass.Q.setValueAtTime(1.65, now);
        bandpass.frequency.setValueAtTime(1450, now);
        bandpass.frequency.exponentialRampToValueAtTime(780, now + duration);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.24, now + 0.035);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

        noise.connect(bandpass);
        bandpass.connect(gain);
        gain.connect(panner);
        noise.start(now);
        noise.stop(now + duration);

        // Layer 2: Soft low-frequency felt body weight (520 Hz lowpass)
        const bodyNoise = ctx.createBufferSource();
        bodyNoise.buffer = buffer;

        const lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.setValueAtTime(520, now);

        const bodyGain = ctx.createGain();
        bodyGain.gain.setValueAtTime(0.001, now);
        bodyGain.gain.linearRampToValueAtTime(0.11, now + 0.04);
        bodyGain.gain.exponentialRampToValueAtTime(0.001, now + duration * 0.9);

        bodyNoise.connect(lowpass);
        lowpass.connect(bodyGain);
        bodyGain.connect(panner);
        bodyNoise.start(now);
        bodyNoise.stop(now + duration);

        // Layer 3: Gentle muted clay settle tap as the chips come to rest in the pot
        const tapTime = now + 0.21;
        const tapOsc = ctx.createOscillator();
        const tapGain = ctx.createGain();
        tapOsc.type = 'triangle';
        tapOsc.frequency.setValueAtTime(2350, tapTime);
        tapOsc.frequency.exponentialRampToValueAtTime(1650, tapTime + 0.025);
        tapGain.gain.setValueAtTime(0.0001, tapTime);
        tapGain.gain.linearRampToValueAtTime(0.028, tapTime + 0.003);
        tapGain.gain.exponentialRampToValueAtTime(0.0001, tapTime + 0.032);
        tapOsc.connect(tapGain);
        tapGain.connect(panner);
        tapOsc.start(tapTime);
        tapOsc.stop(tapTime + 0.035);
    }

    /**
     * Longer, fuller felt cloth sweep as the dealer pushes the winning pot
     * of chips across the baize to the winning player.
     */
    public playPotSweep(pan: number = 0) {
        if (this.isMuted) return;
        const ctx = this.getContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
        }

        const now = ctx.currentTime;
        const duration = 0.52;
        const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);

        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < bufferSize; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.997 * b0 + white * 0.029;
            b1 = 0.985 * b1 + white * 0.032;
            b2 = 0.950 * b2 + white * 0.048;
            data[i] = (b0 + b1 + b2 + white * 0.13) * 0.55;
        }

        const outNode = ctx.destination;
        let panner: PannerNode | StereoPannerNode;
        if (ctx.createStereoPanner) {
            panner = ctx.createStereoPanner();
            panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);
        } else {
            panner = ctx.createPanner();
            panner.panningModel = 'equalpower';
            panner.setPosition(pan, 0, 1 - Math.abs(pan));
        }
        panner.connect(outNode);

        const noise = ctx.createBufferSource();
        noise.buffer = buffer;

        const bandpass = ctx.createBiquadFilter();
        bandpass.type = 'bandpass';
        bandpass.Q.setValueAtTime(1.4, now);
        bandpass.frequency.setValueAtTime(1320, now);
        bandpass.frequency.exponentialRampToValueAtTime(640, now + duration);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.28, now + 0.06);
        gain.gain.linearRampToValueAtTime(0.20, now + 0.30);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

        noise.connect(bandpass);
        bandpass.connect(gain);
        gain.connect(panner);
        noise.start(now);
        noise.stop(now + duration);

        // Soft cascading clay clinks as the pushed pot settles at the winner's stack
        [0.34, 0.40, 0.46].forEach((offset, idx) => {
            const t = now + offset;
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(2200 + idx * 140, t);
            osc.frequency.exponentialRampToValueAtTime(1550, t + 0.028);
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(0.032 - idx * 0.006, t + 0.004);
            g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
            osc.connect(g);
            g.connect(panner);
            osc.start(t);
            osc.stop(t + 0.038);
        });
    }

    public playCardDeal(pan: number = 0) {
        // Fast filtered noise for card sliding on felt cloth, sharp "si-si" scratch
        this.playTone(6000, 'bandpass', 0.08, 0.15, pan, true);
        setTimeout(() => this.playTone(8000, 'bandpass', 0.05, 0.05, pan, true), 30);
    }

    public playClick(pan: number = 0) {
        // UI click
        this.playTone(1000, 'sine', 0.05, 0.1, pan);
    }

    public playShuffle(pan: number = 0) {
        if (this.isMuted) return;
        const ctx = this.getContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') ctx.resume();

        for(let i=0; i<15; i++) {
            setTimeout(() => this.playTone(3000 + Math.random()*2000, 'bandpass', 0.08, 0.04, (Math.random()*2 - 1) * 0.5, true), i*35);
        }
    }

    public playLose(pan: number = 0) {
        if (this.isMuted) return;
        const ctx = this.getContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') ctx.resume();

        // Quick, short, low pitch thud
        this.playTone(100, 'sawtooth', 0.1, 0.1, pan);
        setTimeout(() => {
            this.playTone(60, 'sawtooth', 0.15, 0.1, pan);
        }, 80);
    }

    public playTick(pan: number = 0) {
        if (this.isMuted) return;
        this.playTone(800, 'sine', 0.05, 0.2, pan);
    }

    public playBell(pan: number = 0) {
        if (this.isMuted) return;
        const ctx = this.getContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') ctx.resume();

        const outNode = ctx.destination;
        let panner: PannerNode | StereoPannerNode | undefined;
        
        // Use StereoPanner if available, else fallback to 3D Panner
        if (ctx.createStereoPanner) {
            panner = ctx.createStereoPanner();
            panner.pan.setValueAtTime(pan, ctx.currentTime);
        } else {
            panner = ctx.createPanner();
            panner.panningModel = 'equalpower';
            panner.setPosition(pan, 0, 1 - Math.abs(pan));
        }
        
        panner.connect(outNode);

        // Small bell ding ding ding
        const baseFreq = 1661.22; // G#6, higher pitch for a small bell
        const now = ctx.currentTime;

        const partials = [
            { ratio: 1, gain: 0.5, decay: 0.8 },
            { ratio: 2.15, gain: 0.3, decay: 0.4 },
            { ratio: 3.44, gain: 0.1, decay: 0.2 }
        ];

        // Play 2 rapid dings
        for (let i = 0; i < 2; i++) {
            const timeOffset = now + (i * 0.15); // 150ms between dings
            
            partials.forEach(partial => {
                const osc = ctx.createOscillator();
                const gainNode = ctx.createGain();
                
                osc.type = 'sine';
                osc.frequency.setValueAtTime(baseFreq * partial.ratio, timeOffset);
                
                // Fast attack, short exponential decay
                gainNode.gain.setValueAtTime(0, timeOffset);
                gainNode.gain.linearRampToValueAtTime(partial.gain, timeOffset + 0.005);
                gainNode.gain.exponentialRampToValueAtTime(0.001, timeOffset + partial.decay);
                
                osc.connect(gainNode);
                gainNode.connect(panner!);
                
                osc.start(timeOffset);
                osc.stop(timeOffset + partial.decay);
            });
        }
    }
}

export const soundManager = SoundManager.getInstance();
