// Lens optics ported from liquid-glass-js 0.1.0 (https://github.com/eamonliu/liquid-glass-js),
// Copyright (c) Eamon Liu, MIT License. Notice retained as the licence requires.

export type LensOptions = {
    depth: number;
    curvature: number;
    specAngle: number;
    edge: number;
};

export type LensMaps = {
    map: string;
    spec: string;
    width: number;
    height: number;
};

const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

function roundedRectSDF(px: number, py: number, hw: number, hh: number, r: number) {
    const qx = Math.abs(px) - hw + r;
    const qy = Math.abs(py) - hh + r;
    return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
}

function canvas2d(w: number, h: number) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("liquid glass: 2D canvas unavailable");
    return { canvas, ctx };
}

export function buildLensMaps(width: number, height: number, radius: number, o: LensOptions): LensMaps {
    const W = Math.max(2, Math.round(width));
    const H = Math.max(2, Math.round(height));
    const hw = W / 2;
    const hh = H / 2;
    const rr = Math.min(radius, hw, hh);
    const bezel = Math.max(1, o.depth);
    const k = Math.max(1.2, o.curvature);
    const profile = (t: number) => Math.pow(1 - Math.pow(1 - clamp(t, 0, 1), k), 1 / k);
    const dpp = 0.5 / bezel;

    const res = Math.min(1, 360 / Math.max(W, H));
    const mw = Math.max(2, Math.round(W * res));
    const mh = Math.max(2, Math.round(H * res));
    const n = mw * mh;
    const rx = new Float32Array(n);
    const ry = new Float32Array(n);
    const sp = new Float32Array(n);
    let maxAbs = 1e-6;
    let maxSpec = 1e-6;
    const la = (o.specAngle * Math.PI) / 180;
    const lx = Math.cos(la);
    const ly = -Math.sin(la);
    const e = Math.max(0.75, 0.75 / res);
    const sdf = (x: number, y: number) => roundedRectSDF(x, y, hw, hh, rr);

    for (let y = 0, i = 0; y < mh; y++) {
        for (let x = 0; x < mw; x++, i++) {
            const px = ((x + 0.5) / mw) * W - hw;
            const py = ((y + 0.5) / mh) * H - hh;
            const din = -sdf(px, py);
            let slope = 0;
            if (din >= 0 && din <= bezel) {
                const t = din / bezel;
                slope = (profile(t + dpp) - profile(t - dpp)) / (2 * dpp);
            }
            let gx = sdf(px + e, py) - sdf(px - e, py);
            let gy = sdf(px, py + e) - sdf(px, py - e);
            const gl = Math.hypot(gx, gy) || 1;
            gx /= gl;
            gy /= gl;
            const align = gx * lx + gy * ly;
            const s = slope * (Math.pow(Math.max(0, align), 4) + 0.3 * Math.pow(Math.max(0, -align), 4));
            sp[i] = s;
            if (s > maxSpec) maxSpec = s;
            rx[i] = -gx * slope;
            ry[i] = -gy * slope;
            const m = Math.max(Math.abs(rx[i]), Math.abs(ry[i]));
            if (m > maxAbs) maxAbs = m;
        }
    }

    const d = canvas2d(mw, mh);
    const img = d.ctx.createImageData(mw, mh);
    const s = canvas2d(mw, mh);
    const simg = s.ctx.createImageData(mw, mh);
    for (let i = 0; i < n; i++) {
        const j = i * 4;
        img.data[j] = clamp((rx[i] / maxAbs) * 0.5 + 0.5, 0, 1) * 255;
        img.data[j + 1] = clamp((ry[i] / maxAbs) * 0.5 + 0.5, 0, 1) * 255;
        img.data[j + 2] = 128;
        img.data[j + 3] = 255;
        simg.data[j] = 255;
        simg.data[j + 1] = 255;
        simg.data[j + 2] = 255;
        simg.data[j + 3] = clamp(Math.pow(sp[i] / maxSpec, 0.9) * o.edge, 0, 1) * 255;
    }
    d.ctx.putImageData(img, 0, 0);
    s.ctx.putImageData(simg, 0, 0);
    return { map: d.canvas.toDataURL("image/png"), spec: s.canvas.toDataURL("image/png"), width: W, height: H };
}

export function canBackdropRefract(): boolean {
    const ua = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData;
    return !!ua?.brands.some((b) => b.brand === "Chromium");
}
