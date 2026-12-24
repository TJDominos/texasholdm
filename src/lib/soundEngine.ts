export type ScheduledRender = (ctx: AudioContext, startTime: number) => void;

const RESUME_FRESHNESS_MS = 140;
const NOISE_BUFFER_SECONDS = 1.0;

/**
 * Low-level Web Audio lifecycle, interactive-latency context, capture-phase
 * gesture unlock, hardware warm-up, and reusable noise buffer cache.
 */
export class LowLatencyAudioEngine {
    private audioCtx: AudioContext | null = null;
    private masterGain: GainNode | null = null;
    public whiteNoiseBuffer: AudioBuffer | null = null;
    public pinkFeltBuffer: AudioBuffer | null = null;
    private silentBuffer: AudioBuffer | null = null;
    private resumePromise: Promise<void> | null = null;
    private hardwareWarmed: boolean = false;
    private listenersInstalled: boolean = false;

    constructor() {
        this.installUnlockListeners();
    }

    public prime(): void {
        this.installUnlockListeners();
        if (typeof navigator !== 'undefined') {
            const activation = (navigator as Navigator & { userActivation?: { hasBeenActive?: boolean } }).userActivation;
            if (activation?.hasBeenActive) {
                this.unlockNow();
            }
        }
    }

    private installUnlockListeners(): void {
        if (this.listenersInstalled || typeof window === 'undefined') return;
        this.listenersInstalled = true;

        const handleGestureUnlock = () => this.unlockNow();
        const captureOpts: AddEventListenerOptions = { capture: true, passive: true };
        window.addEventListener('pointerdown', handleGestureUnlock, captureOpts);
        window.addEventListener('touchstart', handleGestureUnlock, captureOpts);
        window.addEventListener('mousedown', handleGestureUnlock, captureOpts);
        window.addEventListener('keydown', handleGestureUnlock, captureOpts);

        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible' && this.audioCtx?.state === 'suspended') {
                    this.resumeContext(this.audioCtx);
                }
            });
        }
    }

    public unlockNow(): void {
        const ctx = this.getContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') {
            this.resumeContext(ctx);
        }
        if (!this.hardwareWarmed || ctx.state === 'running') {
            this.triggerSilentWarmup(ctx);
        }
    }

    public resumeIfSuspended(): void {
        if (this.audioCtx && this.audioCtx.state === 'suspended') {
            this.resumeContext(this.audioCtx);
        }
    }

    private triggerSilentWarmup(ctx: AudioContext): void {
        try {
            if (!this.silentBuffer) {
                this.silentBuffer = ctx.createBuffer(1, 1, ctx.sampleRate);
            }
            const src = ctx.createBufferSource();
            src.buffer = this.silentBuffer;
            src.connect(this.masterGain ?? ctx.destination);
            src.start(0);
            if (ctx.state === 'running') {
                this.hardwareWarmed = true;
            }
        } catch {
            // Ignore hardware warmup errors before gesture permission
        }
    }

    private resumeContext(ctx: AudioContext): Promise<void> {
        if (ctx.state === 'running') return Promise.resolve();
        if (!this.resumePromise) {
            this.resumePromise = ctx
                .resume()
                .then(() => {
                    if (ctx.state === 'running' && !this.hardwareWarmed) {
                        this.triggerSilentWarmup(ctx);
                    }
                })
                .catch(() => {})
                .finally(() => {
                    this.resumePromise = null;
                });
        }
        return this.resumePromise;
    }

    public getContext(): AudioContext | null {
        if (typeof window === 'undefined') return null;
        if (!this.audioCtx) {
            try {
                const AudioCtxCtor =
                    window.AudioContext ||
                    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
                if (!AudioCtxCtor) return null;
                try {
                    this.audioCtx = new AudioCtxCtor({ latencyHint: 'interactive' });
                } catch {
                    this.audioCtx = new AudioCtxCtor();
                }
                this.masterGain = this.audioCtx.createGain();
                this.masterGain.gain.setValueAtTime(1, this.audioCtx.currentTime);
                this.masterGain.connect(this.audioCtx.destination);
                this.initNoiseBuffers(this.audioCtx);
            } catch (e) {
                console.error('Web Audio API not supported', e);
            }
        }
        return this.audioCtx;
    }

    private initNoiseBuffers(ctx: AudioContext): void {
        const length = Math.max(1, Math.floor(ctx.sampleRate * NOISE_BUFFER_SECONDS));

        const whiteBuf = ctx.createBuffer(1, length, ctx.sampleRate);
        const whiteData = whiteBuf.getChannelData(0);
        for (let i = 0; i < length; i++) {
            whiteData[i] = Math.random() * 2 - 1;
        }
        this.whiteNoiseBuffer = whiteBuf;

        const pinkBuf = ctx.createBuffer(1, length, ctx.sampleRate);
        const pinkData = pinkBuf.getChannelData(0);
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        for (let i = 0; i < length; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.997 * b0 + white * 0.029;
            b1 = 0.985 * b1 + white * 0.032;
            b2 = 0.950 * b2 + white * 0.048;
            pinkData[i] = (b0 + b1 + b2 + white * 0.14) * 0.55;
        }
        this.pinkFeltBuffer = pinkBuf;
    }

    public createOutputNode(ctx: AudioContext, pan: number, atTime: number): AudioNode {
        const dest = this.masterGain ?? ctx.destination;
        const clampedPan = Math.max(-1, Math.min(1, pan));
        if (Math.abs(clampedPan) < 0.01) {
            return dest;
        }
        if (ctx.createStereoPanner) {
            const panner = ctx.createStereoPanner();
            panner.pan.setValueAtTime(clampedPan, atTime);
            panner.connect(dest);
            return panner;
        }
        const panner = ctx.createPanner();
        panner.panningModel = 'equalpower';
        panner.setPosition(clampedPan, 0, 1 - Math.abs(clampedPan));
        panner.connect(dest);
        return panner;
    }

    public scheduleWhenReady(
        isMuted: () => boolean,
        render: ScheduledRender,
        delaySec: number = 0,
        onCancel?: () => void
    ): () => void {
        if (isMuted()) return () => {};
        const ctx = this.getContext();
        if (!ctx) return () => {};

        let cancelled = false;
        const safeDelay = Math.max(0, delaySec);

        if (ctx.state === 'running') {
            render(ctx, ctx.currentTime + safeDelay);
            return () => {
                cancelled = true;
                onCancel?.();
            };
        }

        const requestedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
        void this.resumeContext(ctx).then(() => {
            if (cancelled || isMuted() || ctx.state !== 'running') return;
            const elapsedMs =
                (typeof performance !== 'undefined' ? performance.now() : Date.now()) - requestedAt;
            if (elapsedMs > RESUME_FRESHNESS_MS && safeDelay === 0) return;
            const remainingDelay = Math.max(0, safeDelay - elapsedMs / 1000);
            render(ctx, ctx.currentTime + remainingDelay);
        });

        return () => {
            cancelled = true;
            onCancel?.();
        };
    }

    public renderToneAt(
        ctx: AudioContext,
        startTime: number,
        freq: number,
        type: OscillatorType | BiquadFilterType,
        duration: number,
        vol: number,
        pan: number = 0,
        isNoise: boolean = false,
        endFreq?: number
    ): AudioScheduledSourceNode {
        const outNode = this.createOutputNode(ctx, pan, startTime);
        const gain = ctx.createGain();
        gain.connect(outNode);

        if (isNoise && this.whiteNoiseBuffer) {
            const noise = ctx.createBufferSource();
            noise.buffer = this.whiteNoiseBuffer;

            const filter = ctx.createBiquadFilter();
            filter.type = (type as BiquadFilterType) || 'bandpass';
            filter.frequency.setValueAtTime(freq, startTime);
            filter.Q.setValueAtTime(1.1, startTime);

            noise.connect(filter);
            filter.connect(gain);

            gain.gain.setValueAtTime(0.0001, startTime);
            gain.gain.linearRampToValueAtTime(vol, startTime + 0.003);
            gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

            const maxOffset = Math.max(0, this.whiteNoiseBuffer.duration - duration - 0.01);
            const offset = maxOffset > 0 ? Math.random() * maxOffset : 0;
            noise.start(startTime, offset, duration);
            return noise;
        }

        const osc = ctx.createOscillator();
        osc.type = type as OscillatorType;
        osc.frequency.setValueAtTime(freq, startTime);
        if (typeof endFreq === 'number') {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
        }

        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(vol, startTime + 0.002);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

        osc.connect(gain);
        osc.start(startTime);
        osc.stop(startTime + duration + 0.004);
        return osc;
    }
}
