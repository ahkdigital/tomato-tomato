import GLib from 'gi://GLib';

export const Phase = {
    WORK: 'work',
    SHORT_BREAK: 'short-break',
    LONG_BREAK: 'long-break',
};

export function formatTime(totalSeconds) {
    const clamped = Math.max(0, Math.floor(totalSeconds));
    const mins = Math.floor(clamped / 60);
    const secs = clamped % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export class TimerEngine {
    constructor(settings, callbacks = {}) {
        this._settings = settings;
        this._onUpdate = callbacks.onUpdate ?? (() => {});
        this._onPhaseComplete = callbacks.onPhaseComplete ?? (() => {});

        this._phase = Phase.WORK;
        this._running = false;
        this._hasStarted = false;
        this._completedInCycle = 0;
        this._completedToday = 0;

        this._totalSeconds = this.getDurationForPhase(this._phase);
        this._remainingSeconds = this._totalSeconds;
        this._endTimeUs = 0;
        this._timeoutId = 0;
    }

    get phase() {
        return this._phase;
    }

    get running() {
        return this._running;
    }

    get hasStarted() {
        return this._hasStarted;
    }

    get isPaused() {
        return !this._running && this._hasStarted && this._remainingSeconds < this._totalSeconds;
    }

    get remainingSeconds() {
        return this._remainingSeconds;
    }

    get totalSeconds() {
        return this._totalSeconds;
    }

    get progress() {
        if (this._totalSeconds <= 0)
            return 0;
        return Math.max(0, Math.min(1, 1 - (this._remainingSeconds / this._totalSeconds)));
    }

    get completedInCycle() {
        return this._completedInCycle;
    }

    get completedToday() {
        return this._completedToday;
    }

    get cyclesBeforeLongBreak() {
        return Math.max(1, this._settings.get_int('cycles-before-long-break'));
    }

    getDurationForPhase(phase) {
        switch (phase) {
        case Phase.SHORT_BREAK:
            return Math.max(1, this._settings.get_int('short-break-minutes')) * 60;
        case Phase.LONG_BREAK:
            return Math.max(1, this._settings.get_int('long-break-minutes')) * 60;
        case Phase.WORK:
        default:
            return Math.max(1, this._settings.get_int('work-minutes')) * 60;
        }
    }

    getNextPhaseInfo() {
        const target = this.cyclesBeforeLongBreak;
        if (this._phase === Phase.WORK) {
            const nextCompleted = this._completedInCycle + 1;
            if (nextCompleted >= target) {
                return {
                    phase: Phase.LONG_BREAK,
                    minutes: this._settings.get_int('long-break-minutes'),
                    label: 'Long Break',
                };
            }
            return {
                phase: Phase.SHORT_BREAK,
                minutes: this._settings.get_int('short-break-minutes'),
                label: 'Short Break',
            };
        }
        return {
            phase: Phase.WORK,
            minutes: this._settings.get_int('work-minutes'),
            label: 'Focus',
        };
    }

    onSettingsChanged() {
        const newTotal = this.getDurationForPhase(this._phase);
        if (!this._running && (!this._hasStarted || this._remainingSeconds === this._totalSeconds)) {
            this._totalSeconds = newTotal;
            this._remainingSeconds = newTotal;
        } else if (this._remainingSeconds > newTotal) {
            this._totalSeconds = newTotal;
            this._remainingSeconds = newTotal;
            if (this._running)
                this._endTimeUs = GLib.get_monotonic_time() + this._remainingSeconds * 1_000_000;
        }
        this._emitUpdate();
    }

    start() {
        if (this._running)
            return;
        if (this._remainingSeconds <= 0) {
            this._totalSeconds = this.getDurationForPhase(this._phase);
            this._remainingSeconds = this._totalSeconds;
        }
        this._running = true;
        this._hasStarted = true;
        this._endTimeUs = GLib.get_monotonic_time() + this._remainingSeconds * 1_000_000;
        this._ensureTicker();
        this._emitUpdate();
    }

    pause() {
        if (!this._running)
            return;
        this._syncRemaining();
        this._running = false;
        this._clearTicker();
        this._emitUpdate();
    }

    toggleStartPause() {
        if (this._running)
            this.pause();
        else
            this.start();
    }

    resetCurrentPhase() {
        this._clearTicker();
        this._running = false;
        this._hasStarted = false;
        this._totalSeconds = this.getDurationForPhase(this._phase);
        this._remainingSeconds = this._totalSeconds;
        this._emitUpdate();
    }

    resetCycle() {
        this._clearTicker();
        this._running = false;
        this._hasStarted = false;
        this._phase = Phase.WORK;
        this._completedInCycle = 0;
        this._totalSeconds = this.getDurationForPhase(Phase.WORK);
        this._remainingSeconds = this._totalSeconds;
        this._emitUpdate();
    }

    /** Manually transition directly to a specific phase. */
    setPhase(targetPhase, {autoStart = null} = {}) {
        const wasRunning = this._running;
        this._clearTicker();
        this._running = false;

        this._phase = targetPhase;
        this._totalSeconds = this.getDurationForPhase(targetPhase);
        this._remainingSeconds = this._totalSeconds;

        const shouldStart = autoStart !== null ? autoStart : wasRunning;
        if (shouldStart) {
            this._hasStarted = true;
            this.start();
        } else {
            this._hasStarted = false;
            this._emitUpdate();
        }
    }

    /** Manually skip forward to the next logical phase in the Pomodoro cycle. */
    skipPhase() {
        const wasRunning = this._running;
        const target = this.cyclesBeforeLongBreak;
        let nextPhase;

        if (this._phase === Phase.WORK) {
            this._completedInCycle = Math.min(target, this._completedInCycle + 1);
            nextPhase = this._completedInCycle >= target ? Phase.LONG_BREAK : Phase.SHORT_BREAK;
        } else {
            if (this._phase === Phase.LONG_BREAK)
                this._completedInCycle = 0;
            nextPhase = Phase.WORK;
        }

        this.setPhase(nextPhase, {autoStart: wasRunning});
    }

    _ensureTicker() {
        if (this._timeoutId)
            return;
        this._timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            if (!this._running) {
                this._timeoutId = 0;
                return GLib.SOURCE_REMOVE;
            }
            this._syncRemaining();
            if (this._remainingSeconds <= 0) {
                this._handlePhaseCompleted();
                return this._running ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE;
            }
            this._emitUpdate();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _clearTicker() {
        if (this._timeoutId) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = 0;
        }
    }

    _syncRemaining() {
        const nowUs = GLib.get_monotonic_time();
        const diffUs = this._endTimeUs - nowUs;
        this._remainingSeconds = Math.max(0, Math.ceil(diffUs / 1_000_000));
    }

    _handlePhaseCompleted() {
        const fromPhase = this._phase;
        const target = this.cyclesBeforeLongBreak;
        let toPhase;
        let soundEvent;

        if (fromPhase === Phase.WORK) {
            this._completedToday += 1;
            this._completedInCycle += 1;
            if (this._completedInCycle >= target) {
                toPhase = Phase.LONG_BREAK;
                soundEvent = 'long-break';
            } else {
                toPhase = Phase.SHORT_BREAK;
                soundEvent = 'work-complete';
            }
        } else {
            if (fromPhase === Phase.LONG_BREAK)
                this._completedInCycle = 0;
            toPhase = Phase.WORK;
            soundEvent = 'break-complete';
        }

        this._phase = toPhase;
        this._totalSeconds = this.getDurationForPhase(toPhase);
        this._remainingSeconds = this._totalSeconds;

        const autoTransition = this._settings.get_boolean('auto-transition');
        if (autoTransition) {
            this._running = true;
            this._hasStarted = true;
            this._endTimeUs = GLib.get_monotonic_time() + this._remainingSeconds * 1_000_000;
            this._ensureTicker();
        } else {
            this._running = false;
            this._hasStarted = false;
            this._clearTicker();
        }

        this._onPhaseComplete({
            fromPhase,
            toPhase,
            soundEvent,
            autoStarted: autoTransition,
            completedToday: this._completedToday,
            completedInCycle: this._completedInCycle,
        });
        this._emitUpdate();
    }

    _emitUpdate() {
        this._onUpdate(this);
    }

    destroy() {
        this._clearTicker();
        this._running = false;
    }
}
