import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {SoundPlayer} from './lib/soundPlayer.js';

const DISPLAY_MODES = [
    {id: 'clock', label: 'Clock Timer (MM:SS)'},
    {id: 'bar', label: 'Bar Graph Timer'},
    {id: 'circle', label: 'Circle Ring Timer'},
];

const SOUND_EVENTS = [
    {
        eventName: 'work-complete',
        key: 'work-complete-sound',
        title: 'Focus Complete Sound',
        subtitle: 'Played when a work session finishes and a short break starts',
    },
    {
        eventName: 'break-complete',
        key: 'break-complete-sound',
        title: 'Break Complete Sound',
        subtitle: 'Played when a break finishes and it is time to focus again',
    },
    {
        eventName: 'long-break',
        key: 'long-break-sound',
        title: 'Long Break Sound',
        subtitle: 'Played when you finish a full cycle and earn a long break',
    },
];

function getManagedSoundsDir() {
    return GLib.build_filenamev([GLib.get_user_data_dir(), 'tomato-tomato', 'sounds']);
}

function removeIfManagedCopy(path) {
    if (!path)
        return;
    const managedDir = getManagedSoundsDir();
    if (path.startsWith(`${managedDir}/`) && GLib.file_test(path, GLib.FileTest.IS_REGULAR)) {
        try {
            Gio.File.new_for_path(path).delete(null);
        } catch (_e) {
            // Ignore cleanup failure
        }
    }
}

export default class TomatoTomatoPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const soundPlayer = new SoundPlayer(this.path, settings);

        window.set_default_size(580, 680);
        window.connect('close-request', () => {
            soundPlayer.destroy();
            return false;
        });

        // === Page 1: Timer & Display ===
        const timerPage = new Adw.PreferencesPage({
            title: 'Timer',
            icon_name: 'alarm-symbolic',
        });
        window.add(timerPage);

        // Group: Durations
        const durationsGroup = new Adw.PreferencesGroup({
            title: 'Pomodoro Durations',
            description: 'Customize your focus and break limits (defaults follow the classic 25 / 5 / 15 Pomodoro standard).',
        });
        timerPage.add(durationsGroup);

        const spinDefs = [
            ['work-minutes', 'Focus Duration (minutes)', 'Length of each work session', 1, 180],
            ['short-break-minutes', 'Short Break (minutes)', 'Length of a short break between focus sessions', 1, 60],
            ['long-break-minutes', 'Long Break (minutes)', 'Length of the extended break after a full cycle', 1, 120],
            ['cycles-before-long-break', 'Sessions per Cycle', 'Focus sessions completed before earning a long break', 1, 12],
        ];

        for (const [key, title, subtitle, min, max] of spinDefs) {
            const row = new Adw.SpinRow({
                title,
                subtitle,
                adjustment: new Gtk.Adjustment({
                    lower: min,
                    upper: max,
                    step_increment: 1,
                    page_increment: 5,
                    value: settings.get_int(key),
                }),
            });
            settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
            durationsGroup.add(row);
        }

        // Reset to Pomodoro Standard button
        const presetRow = new Adw.ActionRow({
            title: 'Classic Pomodoro Preset',
            subtitle: 'Restore 25 min focus, 5 min short break, 15 min long break, 4 sessions/cycle',
        });
        const presetBtn = new Gtk.Button({
            label: 'Restore Defaults',
            valign: Gtk.Align.CENTER,
        });
        presetBtn.connect('clicked', () => {
            settings.reset('work-minutes');
            settings.reset('short-break-minutes');
            settings.reset('long-break-minutes');
            settings.reset('cycles-before-long-break');
        });
        presetRow.add_suffix(presetBtn);
        durationsGroup.add(presetRow);

        // Group: Behavior & Display
        const displayGroup = new Adw.PreferencesGroup({
            title: 'Behavior & Display',
            description: 'Choose how Tomato Tomato looks in the top bar and transitions between phases.',
        });
        timerPage.add(displayGroup);

        const modeLabels = new Gtk.StringList();
        for (const m of DISPLAY_MODES)
            modeLabels.append(m.label);

        const modeRow = new Adw.ComboRow({
            title: 'Display Mode',
            subtitle: 'Switch between Clock, Bar Graph, or Circle Ring',
            model: modeLabels,
        });
        const syncModeFromSettings = () => {
            const cur = settings.get_string('display-mode');
            const idx = Math.max(0, DISPLAY_MODES.findIndex(m => m.id === cur));
            if (modeRow.selected !== idx)
                modeRow.selected = idx;
        };
        syncModeFromSettings();
        modeRow.connect('notify::selected', () => {
            const chosen = DISPLAY_MODES[modeRow.selected];
            if (chosen && settings.get_string('display-mode') !== chosen.id)
                settings.set_string('display-mode', chosen.id);
        });
        settings.connect('changed::display-mode', syncModeFromSettings);
        displayGroup.add(modeRow);

        const showTimeRow = new Adw.SwitchRow({
            title: 'Show Time Next to Bar / Circle',
            subtitle: 'Keep the MM:SS countdown visible beside the visual indicator in the top bar',
        });
        settings.bind('show-time-in-panel', showTimeRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        displayGroup.add(showTimeRow);

        const autoRow = new Adw.SwitchRow({
            title: 'Auto-Transition Between Phases',
            subtitle: 'Automatically start the next break or focus session when the timer finishes',
        });
        settings.bind('auto-transition', autoRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        displayGroup.add(autoRow);

        const notifyRow = new Adw.SwitchRow({
            title: 'Desktop Notifications',
            subtitle: 'Show a GNOME notification banner on phase transitions',
        });
        settings.bind('notifications-enabled', notifyRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        displayGroup.add(notifyRow);

        // === Page 2: Sounds ===
        const soundsPage = new Adw.PreferencesPage({
            title: 'Sounds',
            icon_name: 'audio-speakers-symbolic',
        });
        window.add(soundsPage);

        const soundMasterGroup = new Adw.PreferencesGroup({
            title: 'Alert Sounds',
            description: 'Use the built-in chimes or upload your own audio files (.wav, .ogg, .mp3, .flac, .m4a). Uploaded files are copied locally so they stay safe.',
        });
        soundsPage.add(soundMasterGroup);

        const soundEnableRow = new Adw.SwitchRow({
            title: 'Enable Alert Sounds',
            subtitle: 'Play an alert chime whenever a focus session or break completes',
        });
        settings.bind('sound-enabled', soundEnableRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        soundMasterGroup.add(soundEnableRow);

        const customSoundsGroup = new Adw.PreferencesGroup({
            title: 'Sound Files',
        });
        soundsPage.add(customSoundsGroup);

        for (const item of SOUND_EVENTS) {
            const row = new Adw.ActionRow({
                title: item.title,
            });

            const updateRowSubtitle = () => {
                const custom = settings.get_string(item.key).trim();
                if (custom.length > 0 && GLib.file_test(custom, GLib.FileTest.IS_REGULAR)) {
                    const base = GLib.path_get_basename(custom);
                    row.subtitle = `Custom: ${base}`;
                } else {
                    row.subtitle = `${item.subtitle} (Default chime)`;
                }
            };
            updateRowSubtitle();
            settings.connect(`changed::${item.key}`, updateRowSubtitle);

            const controls = new Gtk.Box({
                spacing: 6,
                valign: Gtk.Align.CENTER,
            });

            const testBtn = new Gtk.Button({
                icon_name: 'media-playback-start-symbolic',
                tooltip_text: 'Preview sound',
                valign: Gtk.Align.CENTER,
            });
            testBtn.connect('clicked', () => soundPlayer.playEvent(item.eventName, {force: true}));

            const uploadBtn = new Gtk.Button({
                label: 'Choose…',
                tooltip_text: 'Upload a custom sound file',
                valign: Gtk.Align.CENTER,
            });
            uploadBtn.connect('clicked', () => {
                const filter = new Gtk.FileFilter();
                filter.set_name('Audio Files');
                filter.add_mime_type('audio/*');
                for (const pat of ['*.wav', '*.ogg', '*.oga', '*.mp3', '*.flac', '*.m4a', '*.opus'])
                    filter.add_pattern(pat);

                const filters = new Gio.ListStore({item_type: Gtk.FileFilter});
                filters.append(filter);

                const dialog = new Gtk.FileDialog({
                    title: `Select ${item.title}`,
                    filters,
                    default_filter: filter,
                });

                dialog.open(window, null, (dlg, res) => {
                    let sourceFile;
                    try {
                        sourceFile = dlg.open_finish(res);
                    } catch (_e) {
                        return; // User cancelled
                    }
                    if (!sourceFile)
                        return;

                    const srcPath = sourceFile.get_path();
                    if (!srcPath)
                        return;

                    try {
                        const destDir = getManagedSoundsDir();
                        GLib.mkdir_with_parents(destDir, 0o755);

                        const origName = GLib.path_get_basename(srcPath).replace(/[^a-zA-Z0-9._-]/g, '_');
                        const destPath = GLib.build_filenamev([
                            destDir,
                            `${item.eventName}-${Date.now()}-${origName}`,
                        ]);
                        const destFile = Gio.File.new_for_path(destPath);
                        sourceFile.copy(destFile, Gio.FileCopyFlags.OVERWRITE, null, null);

                        const prevPath = settings.get_string(item.key).trim();
                        settings.set_string(item.key, destPath);
                        if (prevPath !== destPath)
                            removeIfManagedCopy(prevPath);
                    } catch (err) {
                        logError(err, 'Failed to copy custom sound file');
                    }
                });
            });

            const resetBtn = new Gtk.Button({
                icon_name: 'edit-undo-symbolic',
                tooltip_text: 'Reset to default chime',
                valign: Gtk.Align.CENTER,
            });
            resetBtn.connect('clicked', () => {
                const prevPath = settings.get_string(item.key).trim();
                settings.set_string(item.key, '');
                removeIfManagedCopy(prevPath);
            });

            controls.append(testBtn);
            controls.append(uploadBtn);
            controls.append(resetBtn);
            row.add_suffix(controls);
            customSoundsGroup.add(row);
        }
    }
}
