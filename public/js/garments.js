/* Vector product imagery for MENZ STYLE.
   Renders each garment as an SVG in whatever colour/pattern the shopper picks. */
(function (root) {
  'use strict';
  let uid = 0;

  function hexToRgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function shade(hex, amt) {
    const f = (c) => Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt);
    return '#' + hexToRgb(hex).map((c) => Math.max(0, Math.min(255, f(c))).toString(16).padStart(2, '0')).join('');
  }
  function lum(hex) {
    const [r, g, b] = hexToRgb(hex);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  function patternDef(id, hex, pattern) {
    const line = lum(hex) > 0.5 ? '#000' : '#fff';
    if (pattern === 'stripe')
      return `<pattern id="${id}" width="40" height="18" patternUnits="userSpaceOnUse"><rect width="40" height="7" y="2" fill="${line}" opacity=".3"/></pattern>`;
    if (pattern === 'check')
      return `<pattern id="${id}" width="44" height="44" patternUnits="userSpaceOnUse"><rect width="44" height="10" y="17" fill="${line}" opacity=".28"/><rect width="10" height="44" x="17" fill="${line}" opacity=".28"/></pattern>`;
    if (pattern === 'denim')
      return `<pattern id="${id}" width="7" height="7" patternUnits="userSpaceOnUse"><path d="M0 7 L7 0" stroke="${line}" stroke-width="1" opacity=".13"/></pattern>`;
    return '';
  }

  /* ---------- garment shapes (coordinate space 400 x 480) ---------- */
  const G = {};

  G.tshirt = (c, o) => {
    const dk = shade(c.hex, -0.35);
    const body = 'M140 70 L90 92 L42 165 L92 195 L116 162 L116 412 L284 412 L284 162 L308 195 L358 165 L310 92 L260 70 Q200 125 140 70 Z';
    let s = '';
    if (o.style === 'oversized') s += '<g transform="translate(-30 4) scale(1.15 1)">';
    s += c.shape(body);
    if (o.style === 'raglan') {
      const sleeve = shade(lum(c.hex) > 0.6 ? '#111111' : '#f5f5f5', 0);
      s += `<path d="M140 70 L90 92 L42 165 L92 195 L116 162 L150 108 Q145 90 140 70 Z" fill="${sleeve}" stroke="${dk}" stroke-width="3" stroke-linejoin="round"/>`;
      s += `<path d="M260 70 L310 92 L358 165 L308 195 L284 162 L250 108 Q255 90 260 70 Z" fill="${sleeve}" stroke="${dk}" stroke-width="3" stroke-linejoin="round"/>`;
    }
    s += `<path d="M140 70 Q200 125 260 70" fill="none" stroke="${dk}" stroke-width="7" stroke-linecap="round"/>`;
    s += `<path d="M116 394 H284" stroke="${dk}" stroke-width="2" opacity=".35"/>`;
    if (o.style === 'polo') {
      s += `<path d="M140 70 L200 112 L172 134 L128 92 Z" fill="${shade(c.hex, 0.12)}" stroke="${dk}" stroke-width="3" stroke-linejoin="round"/>`;
      s += `<path d="M260 70 L200 112 L228 134 L272 92 Z" fill="${shade(c.hex, 0.12)}" stroke="${dk}" stroke-width="3" stroke-linejoin="round"/>`;
      s += `<path d="M200 112 V200" stroke="${dk}" stroke-width="3"/>`;
      s += `<circle cx="200" cy="140" r="4" fill="${dk}"/><circle cx="200" cy="172" r="4" fill="${dk}"/>`;
    }
    if (o.style === 'henley') {
      s += `<path d="M200 118 V210" stroke="${dk}" stroke-width="3"/>`;
      s += `<circle cx="200" cy="142" r="4" fill="${dk}"/><circle cx="200" cy="170" r="4" fill="${dk}"/><circle cx="200" cy="198" r="4" fill="${dk}"/>`;
    }
    if (o.style === 'oversized') s += '</g>';
    return s;
  };

  G.shirt = (c) => {
    const dk = shade(c.hex, -0.35);
    const lt = shade(c.hex, 0.14);
    let s = c.shape('M138 78 L84 100 L36 335 L84 346 L116 210 L116 432 L284 432 L284 210 L316 346 L364 335 L316 100 L262 78 L200 118 Z');
    s += `<path d="M36 335 L84 346" stroke="${dk}" stroke-width="9" stroke-linecap="round"/><path d="M364 335 L316 346" stroke="${dk}" stroke-width="9" stroke-linecap="round"/>`;
    s += `<path d="M200 118 V432" stroke="${dk}" stroke-width="2.5" opacity=".7"/>`;
    s += `<rect x="226" y="190" width="40" height="46" rx="3" fill="none" stroke="${dk}" stroke-width="2.5" opacity=".8"/>`;
    s += `<path d="M138 78 L200 118 L172 144 L126 98 Z" fill="${lt}" stroke="${dk}" stroke-width="3" stroke-linejoin="round"/>`;
    s += `<path d="M262 78 L200 118 L228 144 L274 98 Z" fill="${lt}" stroke="${dk}" stroke-width="3" stroke-linejoin="round"/>`;
    [165, 215, 265, 315, 365, 412].forEach((y) => { s += `<circle cx="200" cy="${y}" r="3.6" fill="${dk}" opacity=".85"/>`; });
    return s;
  };

  G.jeans = (c) => {
    const dk = shade(c.hex, -0.4);
    const stitch = '#e2a93b';
    let s = c.shape('M118 56 L282 56 L302 432 L212 432 L200 200 L188 432 L98 432 Z');
    s += `<path d="M118 56 H282 V86 H118 Z" fill="${shade(c.hex, -0.1)}" stroke="${dk}" stroke-width="3" stroke-linejoin="round"/>`;
    [140, 200, 260].forEach((x) => { s += `<rect x="${x - 5}" y="50" width="10" height="42" rx="2" fill="${shade(c.hex, -0.2)}" stroke="${dk}" stroke-width="1.5"/>`; });
    s += `<circle cx="200" cy="72" r="6" fill="#c9a24a" stroke="${dk}" stroke-width="1.5"/>`;
    s += `<path d="M200 86 V200 Q176 190 174 140" fill="none" stroke="${stitch}" stroke-width="2" stroke-dasharray="5 4"/>`;
    s += `<path d="M122 90 Q156 104 164 146" fill="none" stroke="${stitch}" stroke-width="2" stroke-dasharray="5 4"/>`;
    s += `<path d="M278 90 Q244 104 236 146" fill="none" stroke="${stitch}" stroke-width="2" stroke-dasharray="5 4"/>`;
    s += `<path d="M200 200 L188 432 M200 200 L212 432" stroke="${dk}" stroke-width="2" opacity=".5"/>`;
    s += `<path d="M98 420 H188 M212 420 H302" stroke="${stitch}" stroke-width="2" stroke-dasharray="5 4"/>`;
    return s;
  };

  G.pants = (c, o) => {
    const dk = shade(c.hex, -0.38);
    let d = 'M122 56 L278 56 L292 432 L214 432 L200 212 L186 432 L108 432 Z';
    if (o.style === 'jogger') d = 'M120 56 L280 56 L304 330 L278 424 L216 424 L200 212 L184 424 L122 424 L96 330 Z';
    let s = c.shape(d);
    s += `<path d="M122 56 H278 V82 H122 Z" fill="${shade(c.hex, -0.1)}" stroke="${dk}" stroke-width="3" stroke-linejoin="round"/>`;
    if (o.style === 'jogger') {
      s += `<path d="M186 82 Q192 110 184 128 M214 82 Q208 110 216 128" fill="none" stroke="${lum(c.hex) > 0.5 ? '#111' : '#f5f5f5'}" stroke-width="3" stroke-linecap="round"/>`;
      s += `<rect x="122" y="410" width="62" height="20" rx="4" fill="${shade(c.hex, -0.2)}" stroke="${dk}" stroke-width="2"/>`;
      s += `<rect x="216" y="410" width="62" height="20" rx="4" fill="${shade(c.hex, -0.2)}" stroke="${dk}" stroke-width="2"/>`;
    } else {
      [140, 200, 260].forEach((x) => { s += `<rect x="${x - 4}" y="52" width="8" height="38" rx="2" fill="${shade(c.hex, -0.18)}" stroke="${dk}" stroke-width="1.5"/>`; });
      s += `<path d="M124 88 L162 138 M276 88 L238 138" stroke="${dk}" stroke-width="2.5" fill="none"/>`;
      s += `<path d="M200 82 V212" stroke="${dk}" stroke-width="2" opacity=".6"/>`;
    }
    if (o.style === 'chino' || o.style === 'formal') {
      s += `<path d="M148 160 L140 432 M252 160 L260 432" stroke="${dk}" stroke-width="2" opacity=".28"/>`;
    }
    if (o.style === 'formal') s += `<path d="M164 90 L168 150 M236 90 L232 150" stroke="${dk}" stroke-width="2" opacity=".45"/>`;
    if (o.style === 'cargo') {
      [[98, 268], [270, 268]].forEach(([x, y]) => {
        s += `<rect x="${x}" y="${y}" width="40" height="64" rx="3" fill="${shade(c.hex, 0.06)}" stroke="${dk}" stroke-width="2.5"/>`;
        s += `<path d="M${x} ${y + 18} H${x + 40}" stroke="${dk}" stroke-width="2"/><circle cx="${x + 20}" cy="${y + 18}" r="3" fill="${dk}"/>`;
      });
    }
    return s;
  };

  G.hoodie = (c, o) => {
    const dk = shade(c.hex, -0.38);
    const cord = lum(c.hex) > 0.55 ? '#222' : '#eee';
    let s = c.shape('M138 108 L84 130 L38 340 L92 352 L118 230 L118 422 L282 422 L282 230 L308 352 L362 340 L316 130 L262 108 Z');
    // hood
    s += `<path d="M136 112 Q132 18 200 18 Q268 18 264 112 Q200 158 136 112 Z" fill="${shade(c.hex, -0.08)}" stroke="${dk}" stroke-width="3" stroke-linejoin="round"/>`;
    s += `<path d="M158 104 Q158 48 200 48 Q242 48 242 104 Q200 134 158 104 Z" fill="${shade(c.hex, -0.5)}" stroke="${dk}" stroke-width="2"/>`;
    // ribbing
    s += `<rect x="118" y="404" width="164" height="18" fill="${shade(c.hex, -0.16)}" stroke="${dk}" stroke-width="2"/>`;
    s += `<path d="M38 340 L92 352 M362 340 L308 352" stroke="${dk}" stroke-width="10" stroke-linecap="round"/>`;
    if (o.style === 'zip') {
      s += `<path d="M200 140 V404" stroke="${shade(c.hex, -0.5)}" stroke-width="5"/><path d="M200 140 V404" stroke="#c9ccd1" stroke-width="2" stroke-dasharray="3 3"/>`;
      s += `<rect x="195" y="146" width="10" height="20" rx="3" fill="#c9ccd1" stroke="${dk}" stroke-width="1.5"/>`;
      s += `<path d="M130 330 L150 392 M270 330 L250 392" stroke="${dk}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
    } else {
      s += `<path d="M140 304 L260 304 L280 398 L120 398 Z" fill="${shade(c.hex, -0.06)}" stroke="${dk}" stroke-width="3" stroke-linejoin="round"/>`;
      s += `<path d="M180 304 V398 M220 304 V398" stroke="${dk}" stroke-width="1.5" opacity=".25"/>`;
      s += `<path d="M186 134 V206" stroke="${cord}" stroke-width="4" stroke-linecap="round"/><path d="M214 134 V206" stroke="${cord}" stroke-width="4" stroke-linecap="round"/>`;
      s += `<circle cx="186" cy="209" r="4" fill="${cord}"/><circle cx="214" cy="209" r="4" fill="${cord}"/>`;
    }
    return s;
  };

  const FAMILY = { tshirts: 'tshirt', shirts: 'shirt', jeans: 'jeans', pants: 'pants', hoodies: 'hoodie' };

  /**
   * opts: { category, style, hex, pattern, view: 'front'|'dark'|'detail'|'none', label }
   */
  function garmentSVG(opts) {
    const id = 'g' + (++uid);
    const family = FAMILY[opts.category] || 'tshirt';
    const hex = opts.hex || '#111111';
    const pattern = opts.pattern || 'plain';
    const dk = shade(hex, -0.38);
    const patId = 'pt' + id;
    const def = pattern !== 'plain' ? patternDef(patId, hex, pattern) : '';

    const ctx = {
      hex,
      shape(d) {
        let out = `<path d="${d}" fill="${hex}" stroke="${dk}" stroke-width="3" stroke-linejoin="round"/>`;
        if (def) out += `<path d="${d}" fill="url(#${patId})"/>`;
        return out;
      },
    };
    const art = G[family](ctx, { style: opts.style });

    const view = opts.view || 'front';
    let vb = '0 0 400 480';
    let bg = '';
    let shadow = '';
    if (view === 'front') {
      bg = `<rect x="-200" y="-200" width="800" height="900" fill="url(#bg${id})"/>`;
      shadow = '<ellipse cx="200" cy="452" rx="115" ry="9" fill="#000" opacity=".09"/>';
    } else if (view === 'dark') {
      // use a white disc behind orange-ish garments so they don't vanish into the orange backdrop
      const [r, g, b] = hexToRgb(hex);
      const nearOrange = Math.abs(r - 255) < 70 && Math.abs(g - 106) < 70 && b < 90;
      bg = `<rect x="-200" y="-200" width="800" height="900" fill="#0f0f0f"/><circle cx="200" cy="250" r="165" fill="${nearOrange ? '#f5f5f5' : '#ff6a00'}" opacity=".95"/>`;
    } else if (view === 'detail') {
      vb = '70 10 260 312';
      bg = `<rect x="-200" y="-200" width="800" height="900" fill="#fff1e6"/>`;
    }
    const label = opts.label ? `<title>${String(opts.label).replace(/[<>&"]/g, '')}</title>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${String(opts.label || 'Product image').replace(/[<>&"]/g, '')}">${label}
<defs><linearGradient id="bg${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6f6f6"/><stop offset="1" stop-color="#e4e4e4"/></linearGradient>${def}</defs>
${bg}${shadow}<g transform="translate(0 8)">${art}</g></svg>`;
  }

  root.garmentSVG = garmentSVG;
})(window);
