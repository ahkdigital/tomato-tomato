import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {Phase, TimerEngine, formatTime} from './lib/timerEngine.js';
import {SoundPlayer} from './lib/soundPlayer.js';
import {
    PHASE_THEMES,
    getVisualTheme,
    drawPanelBar,
    drawPanelCircle,
    drawPopupBar,
    drawPopupCircle,
} from './lib/timerVisuals.js';

const ALL_PHASE_CLASSES = [
    'phase-work',
    'phase-short-break',
    'phase-long-break',
    'phase-paused',
    'phase-idle',
];

function setPhaseClass(actor, activeClass) {
    for (const cls of ALL_PHASE_CLASSES)
        actor.remove_style_class_name(cls);
    actor.add_style_class_name(activeClass);
}

const TomatoIndicator = GObject.registerClass(
class TomatoIndicator extends PanelMenu.Button {
    _init(extension) {
        super._init(0.5, 'Tomato Tomato', false);

        this._extension = extension;
        this._settings = extension.getSettings();
        this._icons = {};
        this._settingsSignalIds = [];

        this._soundPlayer = new SoundPlayer(extension.path, this._settings);
        this._engine = new TimerEngine(this._settings, {
            onUpdate: () => this._refreshUI(),
            onPhaseComplete: info => this._onPhaseComplete(info),
        });

        this._buildPanelWidget();
        this._buildPopupMenu();
        this._connectSettings();
        this._refreshUI();
    }

    _getTomatoIcon(filename) {
        if (!this._icons[filename]) {
            const fullPath = GLib.build_filenamev([this._extension.path, 'icons', filename]);
            this._icons[filename] = Gio.icon_new_for_string(fullPath);
        }
        return this._icons[filename];
    }

    _buildPanelWidget() {
        const wrapper = new St.BoxLayout({
            style_class: 'tomato-panel-box',
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._panelPill = new St.BoxLayout({
            style_class: 'tomato-panel-pill phase-idle',
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._panelIcon = new St.Icon({
            gicon: this._getTomatoIcon('tomato-idle.svg'),
            icon_size: 16,
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._panelBar = new St.DrawingArea({
            style_class: 'tomato-panel-bar',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._panelBar.connect('repaint', area => {
            const cr = area.get_context();
            const [w, h] = area.get_surface_size();
            drawPanelBar(cr, w, h, this._engine.progress, this._currentTheme());
            cr.$dispose();
        });

        this._panelCircle = new St.DrawingArea({
            style_class: 'tomato-panel-circle',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._panelCircle.connect('repaint', area => {
            const cr = area.get_context();
            const [w, h] = area.get_surface_size();
            drawPanelCircle(cr, w, h, this._engine.progress, this._currentTheme());
            cr.$dispose();
        });

        this._panelTimeLabel = new St.Label({
            text: formatTime(this._engine.remainingSeconds),
            style_class: 'tomato-panel-time',
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._panelPill.add_child(this._panelIcon);
        this._panelPill.add_child(this._panelBar);
        this._panelPill.add_child(this._panelCircle);
        this._panelPill.add_child(this._panelTimeLabel);

        wrapper.add_child(this._panelPill);
        this.add_child(wrapper);

        // Middle-click on top bar icon toggles Start/Pause immediately
        this.connect('button-press-event', (_actor, event) => {
            if (event.get_button() === Clutter.BUTTON_MIDDLE) {
                this._engine.toggleStartPause();
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });
    }

    _buildPopupMenu() {
        const containerItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
        });
        containerItem.setOrnament(PopupMenu.Ornament.NONE);

        const root = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'tomato-popup-container',
            x_expand: true,
        });
        containerItem.add_child(root);
        this.menu.addMenuItem(containerItem);

        // 1. Vibrant Hero Card
        this._heroCard = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'tomato-hero-card phase-idle',
            x_expand: true,
        });

        const heroTop = new St.BoxLayout({
            style_class: 'tomato-hero-top',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._phaseBadge = new St.Label({
            text: '🍅 FOCUS TIME',
            style_class: 'tomato-phase-badge phase-idle',
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._todayLabel = new St.Label({
            text: '🍅 0 today',
            style_class: 'tomato-today-badge',
            x_expand: true,
            x_align: Clutter.ActorAlign.END,
            y_align: Clutter.ActorAlign.CENTER,
        });

        heroTop.add_child(this._phaseBadge);
        heroTop.add_child(this._todayLabel);
        this._heroCard.add_child(heroTop);

        // Mode A: Clock View (big time + slim progress strip)
        this._clockHeroBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._bigClockLabel = new St.Label({
            text: '25:00',
            style_class: 'tomato-big-time',
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._miniBar = new St.DrawingArea({
            style_class: 'tomato-popup-mini-bar',
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._miniBar.connect('repaint', area => {
            const cr = area.get_context();
            const [w, h] = area.get_surface_size();
            drawPanelBar(cr, w, h, this._engine.progress, this._currentTheme());
            cr.$dispose();
        });
        this._clockHeroBox.add_child(this._bigClockLabel);
        this._clockHeroBox.add_child(this._miniBar);
        this._heroCard.add_child(this._clockHeroBox);

        // Mode B: Bar Graph View (chunky candy bar + time & percent)
        this._barHeroBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._barTimeLabel = new St.Label({
            text: '25:00',
            style_class: 'tomato-big-time',
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._popupBar = new St.DrawingArea({
            style_class: 'tomato-popup-bar',
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._popupBar.connect('repaint', area => {
            const cr = area.get_context();
            const [w, h] = area.get_surface_size();
            drawPopupBar(cr, w, h, this._engine.progress, this._currentTheme());
            cr.$dispose();
        });
        this._barHeroBox.add_child(this._barTimeLabel);
        this._barHeroBox.add_child(this._popupBar);
        this._heroCard.add_child(this._barHeroBox);

        // Mode C: Circle Ring View (144x144 radial ring with time centered inside)
        this._circleHeroBox = new St.Widget({
            layout_manager: new Clutter.BinLayout(),
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._popupCircle = new St.DrawingArea({
            style_class: 'tomato-popup-circle',
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._popupCircle.connect('repaint', area => {
            const cr = area.get_context();
            const [w, h] = area.get_surface_size();
            drawPopupCircle(cr, w, h, this._engine.progress, this._currentTheme());
            cr.$dispose();
        });
        const circleCenter = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._circleTimeLabel = new St.Label({
            text: '25:00',
            style_class: 'tomato-circle-time',
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._circleSubLabel = new St.Label({
            text: '100% left',
            style_class: 'tomato-circle-sub',
            x_align: Clutter.ActorAlign.CENTER,
        });
        circleCenter.add_child(this._circleTimeLabel);
        circleCenter.add_child(this._circleSubLabel);
        this._circleHeroBox.add_child(this._popupCircle);
        this._circleHeroBox.add_child(circleCenter);
        this._heroCard.add_child(this._circleHeroBox);

        // Cycle pips + next break summary
        this._cycleRow = new St.BoxLayout({
            style_class: 'tomato-cycle-row',
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._heroCard.add_child(this._cycleRow);

        this._nextBreakLabel = new St.Label({
            text: 'Up next: Short Break (5 min)',
            style_class: 'tomato-next-label',
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._heroCard.add_child(this._nextBreakLabel);

        root.add_child(this._heroCard);

        // 2. Primary Controls (Start/Pause, Reset, Skip)
        const controlsRow = new St.BoxLayout({
            style_class: 'tomato-controls-row',
            x_expand: true,
        });

        this._startPauseBtn = new St.Button({
            label: '▶ Start',
            style_class: 'tomato-btn tomato-btn-primary phase-idle',
            x_expand: true,
            can_focus: true,
        });
        this._startPauseBtn.connect('clicked', () => this._engine.toggleStartPause());

        const resetBtn = new St.Button({
            label: '↺ Reset',
            style_class: 'tomato-btn',
            can_focus: true,
        });
        resetBtn.connect('clicked', () => this._engine.resetCurrentPhase());

        const skipBtn = new St.Button({
            label: '⏭ Skip',
            style_class: 'tomato-btn',
            can_focus: true,
        });
        skipBtn.connect('clicked', () => this._engine.skipPhase());

        controlsRow.add_child(this._startPauseBtn);
        controlsRow.add_child(resetBtn);
        controlsRow.add_child(skipBtn);
        root.add_child(controlsRow);

        // 3. Manual Phase Transitions
        root.add_child(new St.Label({
            text: 'SWITCH PHASE',
            style_class: 'tomato-section-label',
        }));

        const phaseRow = new St.BoxLayout({
            style_class: 'tomato-segment-row',
            x_expand: true,
        });

        this._phaseButtons = {};
        const phaseDefs = [
            [Phase.WORK, '🍅 Focus'],
            [Phase.SHORT_BREAK, '🌿 Short'],
            [Phase.LONG_BREAK, '🏖️ Long'],
        ];
        for (const [phaseKey, label] of phaseDefs) {
            const btn = new St.Button({
                label,
                style_class: 'tomato-seg-btn',
                x_expand: true,
                can_focus: true,
            });
            btn.connect('clicked', () => this._engine.setPhase(phaseKey));
            this._phaseButtons[phaseKey] = btn;
            phaseRow.add_child(btn);
        }
        root.add_child(phaseRow);

        // 4. Display Mode Quick Switcher
        root.add_child(new St.Label({
            text: 'DISPLAY MODE',
            style_class: 'tomato-section-label',
        }));

        const modeRow = new St.BoxLayout({
            style_class: 'tomato-segment-row',
            x_expand: true,
        });

        this._modeButtons = {};
        const modeDefs = [
            ['clock', '⏱ Clock'],
            ['bar', '▬ Bar'],
            ['circle', '◔ Circle'],
        ];
        for (const [modeKey, label] of modeDefs) {
            const btn = new St.Button({
                label,
                style_class: 'tomato-seg-btn',
                x_expand: true,
                can_focus: true,
            });
            btn.connect('clicked', () => this._settings.set_string('display-mode', modeKey));
            this._modeButtons[modeKey] = btn;
            modeRow.add_child(btn);
        }
        root.add_child(modeRow);

        // 5. Footer Quick Toggles & Settings
        const footerRow = new St.BoxLayout({
            style_class: 'tomato-footer-row',
            x_expand: true,
        });

        this._autoBtn = new St.Button({
            label: 'Auto: On',
            style_class: 'tomato-mini-btn',
            x_expand: true,
            can_focus: true,
        });
        this._autoBtn.connect('clicked', () => {
            this._settings.set_boolean('auto-transition', !this._settings.get_boolean('auto-transition'));
        });

        this._soundBtn = new St.Button({
            label: '🔊 Sound',
            style_class: 'tomato-mini-btn',
            x_expand: true,
            can_focus: true,
        });
        this._soundBtn.connect('clicked', () => {
            this._settings.set_boolean('sound-enabled', !this._settings.get_boolean('sound-enabled'));
        });

        const settingsBtn = new St.Button({
            label: '⚙',
            style_class: 'tomato-mini-btn',
            can_focus: true,
        });
        settingsBtn.connect('clicked', () => {
            this.menu.close();
            this._extension.openPreferences();
        });

        footerRow.add_child(this._autoBtn);
        footerRow.add_child(this._soundBtn);
        footerRow.add_child(settingsBtn);
        root.add_child(footerRow);
    }

    _connectSettings() {
        const timerKeys = [
            'work-minutes',
            'short-break-minutes',
            'long-break-minutes',
            'cycles-before-long-break',
        ];
        for (const key of timerKeys) {
            this._settingsSignalIds.push(
                this._settings.connect(`changed::${key}`, () => this._engine.onSettingsChanged())
            );
        }

        const uiKeys = [
            'display-mode',
            'show-time-in-panel',
            'auto-transition',
            'sound-enabled',
        ];
        for (const key of uiKeys) {
            this._settingsSignalIds.push(
                this._settings.connect(`changed::${key}`, () => this._refreshUI())
            );
        }
    }

    _currentTheme() {
        if (!this._engine.running && !this._engine.hasStarted && this._engine.phase === Phase.WORK)
            return PHASE_THEMES.idle;
        return getVisualTheme(this._engine);
    }

    _refreshUI() {
        const theme = this._currentTheme();
        const phaseTheme = PHASE_THEMES[this._engine.phase] ?? PHASE_THEMES.work;
        const mode = this._settings.get_string('display-mode');
        const showTimeInPanel = this._settings.get_boolean('show-time-in-panel');
        const timeStr = formatTime(this._engine.remainingSeconds);
        const remainingPct = Math.round((1 - this._engine.progress) * 100);

        // Panel icon & phase tint
        this._panelIcon.gicon = this._getTomatoIcon(theme.icon);
        setPhaseClass(this._panelPill, theme.cssClass);
        this._panelTimeLabel.text = timeStr;

        this._panelBar.visible = mode === 'bar';
        this._panelCircle.visible = mode === 'circle';
        this._panelTimeLabel.visible = mode === 'clock' || showTimeInPanel;

        if (mode === 'bar')
            this._panelBar.queue_repaint();
        else if (mode === 'circle')
            this._panelCircle.queue_repaint();

        // Popup Hero Card
        setPhaseClass(this._heroCard, theme.cssClass);
        setPhaseClass(this._phaseBadge, theme.cssClass);
        const badgeText = this._engine.isPaused
            ? `⏸️ PAUSED · ${phaseTheme.shortLabel.toUpperCase()}`
            : `${phaseTheme.emoji} ${phaseTheme.label.toUpperCase()}`;
        this._phaseBadge.text = badgeText;
        this._todayLabel.text = `🍅 ${this._engine.completedToday} today`;

        // Switch popup hero visual to match display mode
        this._clockHeroBox.visible = mode === 'clock';
        this._barHeroBox.visible = mode === 'bar';
        this._circleHeroBox.visible = mode === 'circle';

        this._bigClockLabel.text = timeStr;
        this._barTimeLabel.text = timeStr;
        this._circleTimeLabel.text = timeStr;
        this._circleSubLabel.text = `${remainingPct}% left`;

        if (mode === 'clock')
            this._miniBar.queue_repaint();
        else if (mode === 'bar')
            this._popupBar.queue_repaint();
        else if (mode === 'circle')
            this._popupCircle.queue_repaint();

        // Rebuild cycle pips cleanly
        this._cycleRow.destroy_all_children();
        const totalCycles = this._engine.cyclesBeforeLongBreak;
        const done = this._engine.completedInCycle;
        for (let i = 0; i < totalCycles; i++) {
            const pip = new St.Widget({style_class: 'tomato-pip'});
            if (i < done)
                pip.add_style_class_name('done');
            else if (i === done && this._engine.phase === Phase.WORK && this._engine.hasStarted)
                pip.add_style_class_name('active');
            this._cycleRow.add_child(pip);
        }
        this._cycleRow.add_child(new St.Label({
            text: `Cycle ${Math.min(done + (this._engine.phase === Phase.WORK ? 1 : 0), totalCycles)}/${totalCycles}`,
            style_class: 'tomato-cycle-text',
        }));

        // Next break / phase info
        const nextInfo = this._engine.getNextPhaseInfo();
        const autoOn = this._settings.get_boolean('auto-transition');
        this._nextBreakLabel.text = `Up next: ${nextInfo.label} (${nextInfo.minutes} min)${autoOn ? ' · Auto' : ''}`;

        // Start/Pause button
        setPhaseClass(this._startPauseBtn, theme.cssClass);
        if (this._engine.running)
            this._startPauseBtn.label = '⏸ Pause';
        else if (this._engine.isPaused)
            this._startPauseBtn.label = '▶ Resume';
        else
            this._startPauseBtn.label = '▶ Start';

        // Phase switcher highlight
        const phaseClassMap = {
            [Phase.WORK]: 'selected-work',
            [Phase.SHORT_BREAK]: 'selected-short',
            [Phase.LONG_BREAK]: 'selected-long',
        };
        for (const [key, btn] of Object.entries(this._phaseButtons)) {
            const cls = phaseClassMap[key];
            if (this._engine.phase === key)
                btn.add_style_class_name(cls);
            else
                btn.remove_style_class_name(cls);
        }

        // Display mode switcher highlight
        for (const [key, btn] of Object.entries(this._modeButtons)) {
            if (mode === key)
                btn.add_style_class_name('selected-mode');
            else
                btn.remove_style_class_name('selected-mode');
        }

        // Footer toggles
        this._autoBtn.label = autoOn ? 'Auto: On' : 'Auto: Off';
        if (autoOn)
            this._autoBtn.add_style_class_name('active');
        else
            this._autoBtn.remove_style_class_name('active');

        const soundOn = this._settings.get_boolean('sound-enabled');
        this._soundBtn.label = soundOn ? '🔊 Sound' : '🔇 Muted';
        if (soundOn)
            this._soundBtn.add_style_class_name('active');
        else
            this._soundBtn.remove_style_class_name('active');
    }

    _onPhaseComplete({fromPhase, toPhase, soundEvent, autoStarted, completedToday}) {
        this._soundPlayer.playEvent(soundEvent);

        if (!this._settings.get_boolean('notifications-enabled'))
            return;

        const nextTheme = PHASE_THEMES[toPhase] ?? PHASE_THEMES.work;
        const mins = Math.round(this._engine.getDurationForPhase(toPhase) / 60);

        let title;
        let body;
        if (fromPhase === Phase.WORK) {
            title = toPhase === Phase.LONG_BREAK
                ? '🍅 Long Break Earned!'
                : '🍅 Focus Session Complete!';
            body = autoStarted
                ? `${nextTheme.emoji} Starting ${nextTheme.label} (${mins} min) — ${completedToday} tomatoes today.`
                : `${nextTheme.emoji} Ready for ${nextTheme.label} (${mins} min) — ${completedToday} tomatoes today.`;
        } else {
            title = '🌿 Break Over — Time to Focus!';
            body = autoStarted
                ? `🍅 Starting Focus Session (${mins} min).`
                : `🍅 Ready for Focus Session (${mins} min).`;
        }

        try {
            Main.notify(title, body);
        } catch (_e) {
            // Gracefully ignore notification errors
        }
    }

    destroy() {
        for (const id of this._settingsSignalIds)
            this._settings.disconnect(id);
        this._settingsSignalIds = [];

        this._engine?.destroy();
        this._soundPlayer?.destroy();
        super.destroy();
    }
});

export default class TomatoTomatoExtension extends Extension {
    enable() {
        this._indicator = new TomatoIndicator(this);
        Main.panel.addToStatusArea(this.uuid, this._indicator, 1, 'right');
    }

    disable() {
        this._indicator?.destroy();
        this._indicator = null;
    }
}
