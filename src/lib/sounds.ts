import { LowLatencyAudioEngine, type ScheduledRender } from './soundEngine';

const PRESS_DEDUPE_WINDOW_MS = 320;

export class SoundManager {
    private static instance: SoundManager;
    public isMuted: boolean = false;
    private readonly engine: LowLatencyAudioEngine;
    private lastPressClickMs: number = -Infinity;

    private constructor() {
        this.engine = new LowLatencyAudioEngine();
    }

    public static getInstance(): SoundManager {
        if (!SoundManager.instance) {
            SoundManager.instance = new SoundManager();
        }
        return SoundManager.instance;
    }

    public prime(): void {
        this.engine.prime();
    }

    public unlockNow(): void {
        this.engine.unlockNow();
    }

    public toggleMute(): void {
        this.isMuted = !this.isMuted;
    }

    public setMuted(muted: boolean): void {
        this.isMuted = muted;
        if (!muted) {
            this.engine.resumeIfSuspended();
        }
    }

    private schedule(render: ScheduledRender, delaySec: number = 0, onCancel?: () => void): () => void {
        return this.engine.scheduleWhenReady(() => this.isMuted, render, delaySec, onCancel);
    }

    /**
     * Immediate tactile press click designed for `onPointerDown` on buttons.
     * Records a short dedupe timestamp so the subsequent `onClick` handler's
     * `playClick()` does not double-trigger for the same press.
     */
    public playPress(pan: number = 0): void {
        this.lastPressClickMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        this.schedule((ctx, t) => {
            this.engine.renderToneAt(ctx, t, 1180, 'sine', 0.038, 0.1, pan, false, 840);
        });
    }

    public playClick(pan: number = 0): void {
        const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (nowMs - this.lastPressClickMs < PRESS_DEDUPE_WINDOW_MS) {
            return;
        }
        this.schedule((ctx, t) => {
            this.engine.renderToneAt(ctx, t, 1180, 'sine', 0.038, 0.1, pan, false, 840);
        });
    }

    public playWin(pan: number = 0): void {
        this.schedule((ctx, now) => {
            const first = now + 0.02;
            const second = now + 0.14;
            this.engine.renderToneAt(ctx, first, 659.25, 'sine', 0.36, 0.08, pan); // E5
            this.engine.renderToneAt(ctx, second, 987.77, 'sine', 0.55, 0.09, pan); // B5
            this.engine.renderToneAt(ctx, second, 1318.5, 'triangle', 0.5, 0.04, pan); // E6 shimmer
        });
    }

    public playChip(pan: number = 0): void {
        this.schedule((ctx, now) => {
            this.engine.renderToneAt(ctx, now, 2000, 'square', 0.045, 0.05, pan);
            this.engine.renderToneAt(ctx, now + 0.028, 2200, 'square', 0.045, 0.05, pan);
        });
    }

    /**
     * Synthesizes clay casino chips sliding/rubbing smoothly across wool felt cloth
     * when pushed from a player's seat into the pot.
     */
    public playChipSlide(pan: number = 0): void {
        this.schedule((ctx, now) => {
            const feltBuffer = this.engine.pinkFeltBuffer;
            if (!feltBuffer) return;
            const duration = 0.26;
            const maxOffset = Math.max(0, feltBuffer.duration - duration - 0.02);
            const offset = maxOffset > 0 ? Math.random() * maxOffset : 0;
            const outNode = this.engine.createOutputNode(ctx, pan, now);

            // Layer 1: Primary woven baize cloth friction sweep (1450 Hz -> 780 Hz)
            const noise = ctx.createBufferSource();
            noise.buffer = feltBuffer;

            const bandpass = ctx.createBiquadFilter();
            bandpass.type = 'bandpass';
            bandpass.Q.setValueAtTime(1.65, now);
            bandpass.frequency.setValueAtTime(1450, now);
            bandpass.frequency.exponentialRampToValueAtTime(780, now + duration);

            const gain = ctx.createGain();
            gain.gain.setValueAtTime(0.001, now);
            gain.gain.linearRampToValueAtTime(0.24, now + 0.012);
            gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

            noise.connect(bandpass);
            bandpass.connect(gain);
            gain.connect(outNode);
            noise.start(now, offset, duration);

            // Layer 2: Soft low-frequency felt body weight (520 Hz lowpass)
            const bodyNoise = ctx.createBufferSource();
            bodyNoise.buffer = feltBuffer;

            const lowpass = ctx.createBiquadFilter();
            lowpass.type = 'lowpass';
            lowpass.frequency.setValueAtTime(520, now);

            const bodyGain = ctx.createGain();
            bodyGain.gain.setValueAtTime(0.001, now);
            bodyGain.gain.linearRampToValueAtTime(0.11, now + 0.014);
            bodyGain.gain.exponentialRampToValueAtTime(0.001, now + duration * 0.9);

            bodyNoise.connect(lowpass);
            lowpass.connect(bodyGain);
            bodyGain.connect(outNode);
            bodyNoise.start(now, offset, duration);

            // Layer 3: Gentle muted clay settle tap as the chips come to rest in the pot
            const tapTime = now + 0.19;
            const tapOsc = ctx.createOscillator();
            const tapGain = ctx.createGain();
            tapOsc.type = 'triangle';
            tapOsc.frequency.setValueAtTime(2350, tapTime);
            tapOsc.frequency.exponentialRampToValueAtTime(1650, tapTime + 0.025);
            tapGain.gain.setValueAtTime(0.0001, tapTime);
            tapGain.gain.linearRampToValueAtTime(0.028, tapTime + 0.003);
            tapGain.gain.exponentialRampToValueAtTime(0.0001, tapTime + 0.032);
            tapOsc.connect(tapGain);
            tapGain.connect(outNode);
            tapOsc.start(tapTime);
            tapOsc.stop(tapTime + 0.035);
        });
    }

    /**
     * Longer, fuller felt cloth sweep as the dealer pushes the winning pot
     * of chips across the baize to the winning player.
     */
    public playPotSweep(pan: number = 0): void {
        this.schedule((ctx, now) => {
            const feltBuffer = this.engine.pinkFeltBuffer;
            if (!feltBuffer) return;
            const duration = 0.48;
            const maxOffset = Math.max(0, feltBuffer.duration - duration - 0.02);
            const offset = maxOffset > 0 ? Math.random() * maxOffset : 0;
            const outNode = this.engine.createOutputNode(ctx, pan, now);

            const noise = ctx.createBufferSource();
            noise.buffer = feltBuffer;

            const bandpass = ctx.createBiquadFilter();
            bandpass.type = 'bandpass';
            bandpass.Q.setValueAtTime(1.4, now);
            bandpass.frequency.setValueAtTime(1320, now);
            bandpass.frequency.exponentialRampToValueAtTime(640, now + duration);

            const gain = ctx.createGain();
            gain.gain.setValueAtTime(0.001, now);
            gain.gain.linearRampToValueAtTime(0.28, now + 0.018);
            gain.gain.linearRampToValueAtTime(0.2, now + 0.26);
            gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

            noise.connect(bandpass);
            bandpass.connect(gain);
            gain.connect(outNode);
            noise.start(now, offset, duration);

            // Soft cascading clay clinks as the pushed pot settles at the winner's stack
            [0.31, 0.37, 0.43].forEach((clinkOffset, idx) => {
                const t = now + clinkOffset;
                const osc = ctx.createOscillator();
                const g = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(2200 + idx * 140, t);
                osc.frequency.exponentialRampToValueAtTime(1550, t + 0.028);
                g.gain.setValueAtTime(0.0001, t);
                g.gain.linearRampToValueAtTime(0.032 - idx * 0.006, t + 0.004);
                g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
                osc.connect(g);
                g.connect(outNode);
                osc.start(t);
                osc.stop(t + 0.038);
            });
        });
    }

    /**
     * Schedules a crisp felt card-slide sound on the hardware audio clock.
     * Supports an optional `delaySec` for multi-card deal choreography with zero
     * `setTimeout` drift, and returns a cancel handle for component unmount.
     */
    public playCardDeal(pan: number = 0, delaySec: number = 0): () => void {
        const scheduledNodes: AudioScheduledSourceNode[] = [];
        return this.schedule(
            (ctx, startAt) => {
                scheduledNodes.push(
                    this.engine.renderToneAt(ctx, startAt, 6000, 'bandpass', 0.075, 0.15, pan, true),
                    this.engine.renderToneAt(ctx, startAt + 0.026, 8000, 'bandpass', 0.045, 0.05, pan, true)
                );
            },
            delaySec,
            () => {
                for (const node of scheduledNodes) {
                    try {
                        node.stop();
                    } catch {
                        // Already stopped or started in past
                    }
                }
            }
        );
    }

    public playShuffle(pan: number = 0): void {
        this.schedule((ctx, now) => {
            for (let i = 0; i < 15; i++) {
                const offset = i * 0.032;
                const freq = 3000 + Math.random() * 2000;
                const burstPan = Math.max(-1, Math.min(1, pan + (Math.random() * 2 - 1) * 0.5));
                this.engine.renderToneAt(ctx, now + offset, freq, 'bandpass', 0.07, 0.04, burstPan, true);
            }
        });
    }

    public playLose(pan: number = 0): void {
        this.schedule((ctx, now) => {
            this.engine.renderToneAt(ctx, now, 100, 'sawtooth', 0.1, 0.1, pan);
            this.engine.renderToneAt(ctx, now + 0.075, 60, 'sawtooth', 0.14, 0.1, pan);
        });
    }

    public playTick(pan: number = 0): void {
        this.schedule((ctx, now) => {
            this.engine.renderToneAt(ctx, now, 800, 'sine', 0.045, 0.18, pan);
        });
    }

    public playBell(pan: number = 0): void {
        this.schedule((ctx, now) => {
            const outNode = this.engine.createOutputNode(ctx, pan, now);
            const baseFreq = 1661.22; // G#6
            const partials = [
                { ratio: 1, gain: 0.45, decay: 0.72 },
                { ratio: 2.15, gain: 0.26, decay: 0.36 },
                { ratio: 3.44, gain: 0.09, decay: 0.18 },
            ];

            for (let i = 0; i < 2; i++) {
                const timeOffset = now + i * 0.14;
                for (const partial of partials) {
                    const osc = ctx.createOscillator();
                    const gainNode = ctx.createGain();
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(baseFreq * partial.ratio, timeOffset);
                    gainNode.gain.setValueAtTime(0.0001, timeOffset);
                    gainNode.gain.linearRampToValueAtTime(partial.gain, timeOffset + 0.003);
                    gainNode.gain.exponentialRampToValueAtTime(0.001, timeOffset + partial.decay);
                    osc.connect(gainNode);
                    gainNode.connect(outNode);
                    osc.start(timeOffset);
                    osc.stop(timeOffset + partial.decay + 0.005);
                }
            }
        });
    }
}

export const soundManager = SoundManager.getInstance();
