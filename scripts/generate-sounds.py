#!/usr/bin/env python3
"""Generate warm, pleasant default chime WAV files for Tomato Tomato."""

import math
import os
import struct
import wave

SAMPLE_RATE = 44100


def render_chime(notes, total_duration, volume=0.42):
    """Render overlapping warm bell/marimba notes: list of (start_s, freq_hz, dur_s, gain)."""
    n_samples = int(SAMPLE_RATE * total_duration)
    buf = [0.0] * n_samples

    for start_s, freq, dur_s, gain in notes:
        i0 = int(start_s * SAMPLE_RATE)
        n = int(dur_s * SAMPLE_RATE)
        for j in range(n):
            idx = i0 + j
            if idx >= n_samples:
                break
            t = j / SAMPLE_RATE
            # Smooth 6ms attack + warm exponential decay
            attack = min(1.0, t / 0.006)
            decay = math.exp(-t * 5.2 / max(dur_s, 0.2))
            env = attack * decay
            # Fundamental + soft 2nd & 3rd harmonics (marimba/bell timbre)
            sig = (
                1.00 * math.sin(2.0 * math.pi * freq * t)
                + 0.28 * math.sin(2.0 * math.pi * (freq * 2.0) * t) * math.exp(-t * 8.0)
                + 0.10 * math.sin(2.0 * math.pi * (freq * 3.0) * t) * math.exp(-t * 14.0)
            )
            buf[idx] += sig * env * gain

    # Gentle fade-out on last 25ms and normalize softly
    fade_n = int(0.025 * SAMPLE_RATE)
    for k in range(min(fade_n, n_samples)):
        buf[n_samples - 1 - k] *= k / fade_n

    peak = max((abs(x) for x in buf), default=1.0)
    scale = (volume / peak) if peak > 1e-6 else 1.0
    return [max(-1.0, min(1.0, x * scale)) for x in buf]


def write_wav(path, samples):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with wave.open(path, "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)  # 16-bit PCM
        wf.setframerate(SAMPLE_RATE)
        frames = b"".join(struct.pack("<h", int(s * 32767)) for s in samples)
        wf.writeframes(frames)


def main():
    out_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "sounds")

    # 1. Work complete -> cheerful warm ascending C major triad (C5, E5, G5)
    work_done = render_chime(
        [
            (0.00, 523.25, 0.55, 0.85),  # C5
            (0.14, 659.25, 0.55, 0.90),  # E5
            (0.28, 783.99, 0.85, 1.00),  # G5
        ],
        total_duration=1.20,
    )
    write_wav(os.path.join(out_dir, "work-complete.wav"), work_done)

    # 2. Break complete -> crisp, upbeat two-tone chime (G5 -> C6)
    break_done = render_chime(
        [
            (0.00, 783.99, 0.42, 0.85),  # G5
            (0.15, 1046.50, 0.72, 1.00),  # C6
        ],
        total_duration=0.95,
    )
    write_wav(os.path.join(out_dir, "break-complete.wav"), break_done)

    # 3. Long break earned -> celebratory 4-note sparkle arpeggio (C5 -> E5 -> G5 -> C6)
    long_break = render_chime(
        [
            (0.00, 523.25, 0.55, 0.80),   # C5
            (0.13, 659.25, 0.55, 0.85),   # E5
            (0.26, 783.99, 0.65, 0.90),   # G5
            (0.40, 1046.50, 1.05, 1.00),  # C6
            (0.40, 1567.98, 0.65, 0.25),  # G6 soft shimmer
        ],
        total_duration=1.55,
    )
    write_wav(os.path.join(out_dir, "long-break.wav"), long_break)

    print("Generated default chimes in:", out_dir)


if __name__ == "__main__":
    main()
