import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const BUILTIN_SOUNDS = {
    'work-complete': 'work-complete.wav',
    'break-complete': 'break-complete.wav',
    'long-break': 'long-break.wav',
};

const SETTINGS_KEYS = {
    'work-complete': 'work-complete-sound',
    'break-complete': 'break-complete-sound',
    'long-break': 'long-break-sound',
};

const CANBERRA_EXTS = new Set(['.wav', '.ogg', '.oga']);

export class SoundPlayer {
    constructor(extensionPath, settings) {
        this._extensionPath = extensionPath;
        this._settings = settings;
        this._activeProc = null;
    }

    resolveSoundPath(eventName) {
        const key = SETTINGS_KEYS[eventName];
        if (key && this._settings) {
            const custom = this._settings.get_string(key).trim();
            if (custom.length > 0 && GLib.file_test(custom, GLib.FileTest.IS_REGULAR))
                return custom;
        }
        const builtin = BUILTIN_SOUNDS[eventName] ?? 'work-complete.wav';
        return GLib.build_filenamev([this._extensionPath, 'sounds', builtin]);
    }

    playEvent(eventName, {force = false} = {}) {
        if (!force && this._settings && !this._settings.get_boolean('sound-enabled'))
            return;
        const path = this.resolveSoundPath(eventName);
        this.playFile(path, `Tomato Tomato: ${eventName}`);
    }

    playFile(path, description = 'Tomato Tomato Alert') {
        if (!path || !GLib.file_test(path, GLib.FileTest.IS_REGULAR))
            return;

        const lower = path.toLowerCase();
        const dotIdx = lower.lastIndexOf('.');
        const ext = dotIdx >= 0 ? lower.slice(dotIdx) : '';

        // Inside GNOME Shell, prefer Mutter's native SoundPlayer for .wav/.ogg (zero subprocess overhead)
        if (typeof global !== 'undefined' &&
            global?.display?.get_sound_player &&
            CANBERRA_EXTS.has(ext)) {
            try {
                const file = Gio.File.new_for_path(path);
                global.display.get_sound_player().play_from_file(file, description, null);
                return;
            } catch (_e) {
                // Fall through to PipeWire/GStreamer player below
            }
        }

        this._playViaSubprocess(path);
    }

    _playViaSubprocess(path) {
        this.stop();

        // Try pw-play first (fast PipeWire native); if it exits non-zero (e.g. .m4a), fall back to gst-launch-1.0
        const pwPlay = GLib.find_program_in_path('pw-play');
        const gstLaunch = GLib.find_program_in_path('gst-launch-1.0');
        const paplay = GLib.find_program_in_path('paplay');

        const launchGst = () => {
            if (!gstLaunch)
                return;
            try {
                const uri = Gio.File.new_for_path(path).get_uri();
                const proc = Gio.Subprocess.new(
                    [gstLaunch, '-q', 'playbin', `uri=${uri}`],
                    Gio.SubprocessFlags.NONE
                );
                this._activeProc = proc;
                proc.wait_async(null, () => {
                    if (this._activeProc === proc)
                        this._activeProc = null;
                });
            } catch (_e) {
                // Ignore playback errors gracefully
            }
        };

        const primaryBin = pwPlay ?? paplay;
        if (primaryBin) {
            try {
                const proc = Gio.Subprocess.new(
                    [primaryBin, path],
                    Gio.SubprocessFlags.STDERR_SILENCE
                );
                this._activeProc = proc;
                proc.wait_check_async(null, (p, res) => {
                    if (this._activeProc === p)
                        this._activeProc = null;
                    try {
                        p.wait_check_finish(res);
                    } catch (_err) {
                        // Format unsupported by libsndfile/pw-play -> try GStreamer playbin
                        launchGst();
                    }
                });
                return;
            } catch (_e) {
                // Fall through to GStreamer
            }
        }

        launchGst();
    }

    stop() {
        if (this._activeProc) {
            try {
                this._activeProc.force_exit();
            } catch (_e) {
                // Process already exited
            }
            this._activeProc = null;
        }
    }

    destroy() {
        this.stop();
    }
}
