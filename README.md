# Tomato Tomato 🍅
Pronounced: Toe•may•toe Toe•mah•toe

A colorful, pastel-themed Pomodoro timer extension for GNOME Shell (46–52).

<img width="2554" height="1599" alt="image" src="https://github.com/user-attachments/assets/b3450555-f7df-4d58-a9e2-074d42d0aaa1" />
<img width="2554" height="1599" alt="image" src="https://github.com/user-attachments/assets/f814f387-f6a1-44f7-ab91-2f7e16b62e01" />

## Features

- **Pastel Tomato Aesthetic:** Color-coded tomato tray icons and tinted UI pills tailored for dark/frosted GNOME Shell themes:
  - **Focus:** Pastel Tomato Coral (`#FF8A80` / `#FF9AA2`) with Pastel Sage leaves (`#A8E6CF`)
  - **Short Break:** Pastel Mint (`#98E2C6`)
  - **Long Break:** Pastel Periwinkle / Lavender (`#B5B9FF`)
  - **Paused / Idle:** Pastel Peach (`#FFD3B6`)
- **Three Display Modes** (switchable live from the popup menu or Preferences):
  - **Clock Timer (`clock`):** Classic `MM:SS` countdown pill with slim progress bar in the popup
  - **Bar Graph Timer (`bar`):** Glossy rounded progress bar in the top bar + playful striped bar in the popup
  - **Circle Timer (`circle`):** Radial Cairo progress ring in the top bar + large glowing ring in the popup
- **Standard Pomodoro Defaults & Full Customization:**
  - Defaults to **25 min** focus, **5 min** short break, **15 min** long break, and **4 sessions/cycle** — all configurable via Preferences
- **Automatic & Manual Phase Transitions:**
  - Automatically flows between Focus → Short Break → Focus → … → Long Break (toggleable)
  - Manual **Start/Pause** (or **middle-click** the tray icon), **Reset**, **Skip**, and one-click jump directly to **Focus**, **Short**, or **Long**
- **Built-In Chimes & Custom Sound Uploads:**
  - Includes three synthesized marimba/bell alert chimes (`work-complete.wav`, `break-complete.wav`, `long-break.wav`)
  - Upload your own `.wav`, `.ogg`, `.mp3`, `.flac`, or `.m4a` alert sounds in Preferences (copied locally to `~/.local/share/tomato-tomato/sounds/`) with instant preview and one-click reset
- **Battery-Friendly:** Zero timer wakeups when paused or idle; uses drift-free monotonic time when running.

## Installation

```bash
git clone https://github.com/ahkdigital/tomato-tomato.git
cd tomato-tomato
./install.sh
```

On Wayland, log out and log back in once so GNOME Shell discovers the new extension, then enable it (if not already enabled):

```bash
gnome-extensions enable tomato-tomato@ahkdigital.github.io
gnome-extensions prefs tomato-tomato@ahkdigital.github.io
```

## Regenerating Default Sounds

The bundled WAV chimes in `sounds/` are generated with pure Python (standard library only):

```bash
python3 scripts/generate-sounds.py
```

## Repository Layout

- `extension.js` — GNOME Shell panel indicator and popup menu
- `prefs.js` — GTK4 / libadwaita preferences window & custom sound uploader
- `lib/timerEngine.js` — Drift-free Pomodoro state machine
- `lib/timerVisuals.js` — Pastel palette and Cairo renderers for Bar Graph and Circle modes
- `lib/soundPlayer.js` — Native GNOME `SoundPlayer` + PipeWire/GStreamer fallback for custom audio formats
- `icons/` — Pastel color-coded tomato SVG icons
- `sounds/` — Default synthesized alert chimes
- `schemas/` — GSettings schema (`org.gnome.shell.extensions.tomato-tomato`)
