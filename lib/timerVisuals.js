import Cairo from 'cairo';

export const PHASE_THEMES = {
    'work': {
        label: 'Focus Time',
        shortLabel: 'Focus',
        emoji: '🍅',
        icon: 'tomato-work.svg',
        hex: '#FF8A80',
        primary: [1.0, 0.541, 0.502],      // #FF8A80 Pastel Tomato Coral
        highlight: [1.0, 0.604, 0.635],    // #FF9AA2 Soft Coral Pink
        track: [1.0, 0.541, 0.502, 0.24],
        cssClass: 'phase-work',
    },
    'short-break': {
        label: 'Short Break',
        shortLabel: 'Short Break',
        emoji: '🌿',
        icon: 'tomato-short-break.svg',
        hex: '#98E2C6',
        primary: [0.596, 0.886, 0.776],    // #98E2C6 Pastel Mint
        highlight: [0.765, 0.961, 0.886],  // #C3F5E2 Soft Mint Highlight
        track: [0.596, 0.886, 0.776, 0.24],
        cssClass: 'phase-short-break',
    },
    'long-break': {
        label: 'Long Break',
        shortLabel: 'Long Break',
        emoji: '🏖️',
        icon: 'tomato-long-break.svg',
        hex: '#B5B9FF',
        primary: [0.710, 0.725, 1.0],      // #B5B9FF Pastel Periwinkle / Lavender
        highlight: [0.831, 0.843, 1.0],    // #D4D7FF Soft Lavender Highlight
        track: [0.710, 0.725, 1.0, 0.24],
        cssClass: 'phase-long-break',
    },
    'paused': {
        label: 'Paused',
        shortLabel: 'Paused',
        emoji: '⏸️',
        icon: 'tomato-paused.svg',
        hex: '#FFD3B6',
        primary: [1.0, 0.827, 0.714],      // #FFD3B6 Pastel Peach
        highlight: [1.0, 0.902, 0.831],    // #FFE6D4 Soft Peach Highlight
        track: [1.0, 0.827, 0.714, 0.24],
        cssClass: 'phase-paused',
    },
    'idle': {
        label: 'Ready',
        shortLabel: 'Ready',
        emoji: '🍅',
        icon: 'tomato-idle.svg',
        hex: '#FFD3B6',
        primary: [1.0, 0.827, 0.714],      // #FFD3B6 Pastel Peach
        highlight: [1.0, 0.604, 0.635],    // #FF9AA2 Soft Coral Pink
        track: [1.0, 0.827, 0.714, 0.22],
        cssClass: 'phase-idle',
    },
};

export function getVisualTheme(engine) {
    if (engine.isPaused)
        return PHASE_THEMES.paused;
    return PHASE_THEMES[engine.phase] ?? PHASE_THEMES.work;
}

export function drawRoundedRect(cr, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    if (radius <= 0) {
        cr.rectangle(x, y, w, h);
        return;
    }
    cr.newSubPath();
    cr.arc(x + w - radius, y + radius, radius, -Math.PI / 2, 0);
    cr.arc(x + w - radius, y + h - radius, radius, 0, Math.PI / 2);
    cr.arc(x + radius, y + h - radius, radius, Math.PI / 2, Math.PI);
    cr.arc(x + radius, y + radius, radius, Math.PI, 3 * Math.PI / 2);
    cr.closePath();
}

/** Compact colorful rounded bar graph for the GNOME top bar. */
export function drawPanelBar(cr, w, h, progress, theme) {
    const padX = 1;
    const barH = Math.min(10, Math.max(7, h - 6));
    const y = (h - barH) / 2;
    const barW = Math.max(4, w - padX * 2);
    const radius = barH / 2;

    // Background track
    drawRoundedRect(cr, padX, y, barW, barH, radius);
    cr.setSourceRGBA(...theme.track);
    cr.fill();

    // Subtle track border
    drawRoundedRect(cr, padX + 0.5, y + 0.5, barW - 1, barH - 1, radius);
    cr.setSourceRGBA(1, 1, 1, 0.14);
    cr.setLineWidth(1);
    cr.stroke();

    // Remaining fraction fills from left (drains as time elapses) — or show progress >= 0.04 minimum pill
    const remaining = Math.max(0, Math.min(1, 1 - progress));
    const fillW = Math.max(remaining > 0 ? barH : 0, barW * remaining);
    if (fillW > 0.5) {
        cr.save();
        drawRoundedRect(cr, padX, y, barW, barH, radius);
        cr.clip();

        const grad = new Cairo.LinearGradient(padX, y, padX + barW, y);
        grad.addColorStopRGB(0, ...theme.primary);
        grad.addColorStopRGB(1, ...theme.highlight);
        drawRoundedRect(cr, padX, y, fillW, barH, radius);
        cr.setSource(grad);
        cr.fill();

        // Subtle glossy top highlight
        drawRoundedRect(cr, padX + 1, y + 1, Math.max(0, fillW - 2), barH * 0.42, radius);
        cr.setSourceRGBA(1, 1, 1, 0.28);
        cr.fill();
        cr.restore();
    }
}

/** Compact colorful circular ring timer for the GNOME top bar. */
export function drawPanelCircle(cr, w, h, progress, theme) {
    const cx = w / 2;
    const cy = h / 2;
    const lineW = Math.max(2.6, Math.min(w, h) * 0.16);
    const radius = Math.min(w, h) / 2 - lineW / 2 - 1;

    // Background ring
    cr.arc(cx, cy, radius, 0, Math.PI * 2);
    cr.setSourceRGBA(...theme.track);
    cr.setLineWidth(lineW);
    cr.stroke();

    // Remaining arc starting at 12 o'clock
    const remaining = Math.max(0, Math.min(1, 1 - progress));
    if (remaining > 0.005) {
        const startAngle = -Math.PI / 2;
        const endAngle = startAngle + remaining * Math.PI * 2;
        cr.arc(cx, cy, radius, startAngle, endAngle);
        cr.setSourceRGB(...theme.primary);
        cr.setLineWidth(lineW);
        cr.setLineCap(Cairo.LineCap.ROUND);
        cr.stroke();
    }

    // Center vibrant dot
    cr.arc(cx, cy, Math.max(1.8, radius * 0.28), 0, Math.PI * 2);
    cr.setSourceRGB(...theme.highlight);
    cr.fill();
}

/** Large playful colorful bar graph for the popup hero card. */
export function drawPopupBar(cr, w, h, progress, theme) {
    const padX = 2;
    const barH = Math.min(22, Math.max(14, h - 6));
    const y = (h - barH) / 2;
    const barW = Math.max(10, w - padX * 2);
    const radius = barH / 2;

    // Track
    drawRoundedRect(cr, padX, y, barW, barH, radius);
    cr.setSourceRGBA(...theme.track);
    cr.fill();

    // Fill (remaining fraction)
    const remaining = Math.max(0, Math.min(1, 1 - progress));
    const fillW = remaining > 0 ? Math.max(barH, barW * remaining) : 0;

    if (fillW > 1) {
        cr.save();
        drawRoundedRect(cr, padX, y, barW, barH, radius);
        cr.clip();

        const grad = new Cairo.LinearGradient(padX, y, padX + barW, y);
        grad.addColorStopRGB(0, ...theme.primary);
        grad.addColorStopRGB(1, ...theme.highlight);
        drawRoundedRect(cr, padX, y, fillW, barH, radius);
        cr.setSource(grad);
        cr.fill();

        // Fun subtle diagonal candy stripes inside the bar
        cr.setSourceRGBA(1, 1, 1, 0.14);
        cr.setLineWidth(6);
        for (let sx = -barH; sx < fillW + barH; sx += 18) {
            cr.moveTo(padX + sx, y + barH + 2);
            cr.lineTo(padX + sx + barH * 0.85, y - 2);
        }
        cr.stroke();

        // Top gloss
        drawRoundedRect(cr, padX + 2, y + 2, Math.max(0, fillW - 4), barH * 0.36, radius);
        cr.setSourceRGBA(1, 1, 1, 0.25);
        cr.fill();
        cr.restore();
    }

    // Crisp outer rim
    drawRoundedRect(cr, padX + 0.5, y + 0.5, barW - 1, barH - 1, radius);
    cr.setSourceRGBA(1, 1, 1, 0.16);
    cr.setLineWidth(1);
    cr.stroke();
}

/** Large radial ring timer for the popup hero card (time text overlays center). */
export function drawPopupCircle(cr, w, h, progress, theme) {
    const cx = w / 2;
    const cy = h / 2;
    const lineW = Math.max(9, Math.min(w, h) * 0.085);
    const radius = Math.min(w, h) / 2 - lineW - 4;

    // Soft tinted interior fill
    cr.arc(cx, cy, radius - lineW * 0.55, 0, Math.PI * 2);
    cr.setSourceRGBA(theme.primary[0], theme.primary[1], theme.primary[2], 0.09);
    cr.fill();

    // Track ring
    cr.arc(cx, cy, radius, 0, Math.PI * 2);
    cr.setSourceRGBA(...theme.track);
    cr.setLineWidth(lineW);
    cr.stroke();

    // Remaining arc from 12 o'clock clockwise
    const remaining = Math.max(0, Math.min(1, 1 - progress));
    if (remaining > 0.002) {
        const startAngle = -Math.PI / 2;
        const endAngle = startAngle + remaining * Math.PI * 2;

        // Soft outer glow
        cr.arc(cx, cy, radius, startAngle, endAngle);
        cr.setSourceRGBA(theme.primary[0], theme.primary[1], theme.primary[2], 0.24);
        cr.setLineWidth(lineW + 5);
        cr.setLineCap(Cairo.LineCap.ROUND);
        cr.stroke();

        // Vibrant main arc
        const grad = new Cairo.LinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
        grad.addColorStopRGB(0, ...theme.highlight);
        grad.addColorStopRGB(1, ...theme.primary);
        cr.arc(cx, cy, radius, startAngle, endAngle);
        cr.setSource(grad);
        cr.setLineWidth(lineW);
        cr.setLineCap(Cairo.LineCap.ROUND);
        cr.stroke();

        // Cute white knob at the moving tip
        const tipX = cx + Math.cos(endAngle) * radius;
        const tipY = cy + Math.sin(endAngle) * radius;
        cr.arc(tipX, tipY, lineW * 0.34, 0, Math.PI * 2);
        cr.setSourceRGBA(1, 1, 1, 0.92);
        cr.fill();
    }
}
