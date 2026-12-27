'use strict';
(function (root) {
  const PRIMARY_FLAG = 0x80000000;
  const SECONDARY_FLAG = 0x40000000;
  const DARK_BASE_FLAG = 0x20000000;
  const MATTE = 0x10000000, METALLIC = 0x08000000;
  const FLAG_MASK = (PRIMARY_FLAG | SECONDARY_FLAG | DARK_BASE_FLAG | MATTE | METALLIC) >>> 0;
  const BODY_FLAGS = 1 | 256; // textured, specular
  const PROTECTED_FLAGS = 2 | 64 | 512 | 0x800000; // alpha-test, luminous, texture-alpha, secret sheet
  const NEEDLE = 'var c = t * col;';

  function validHex(value) {
    return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  }

  // Static texture IDs are local to the car, before the cabinet atlas offset.
  // Keep slot order stable: SRP1 and driver profiles store these indices.
  const banner = ['Windshield',0xf70300];
  const decals = [
    [banner,['Elf',0x707403c0],["Chicco d'Oro",0x70f50300],['Crest',0x26a0180],
      ['Charriol',0x72a40600],['Pirelli',0x70bd0200],['911 GT',0x723803a0]],
    [banner,['Cica',0x706502c0],['Viper GTS-R',0x72bc0380],['Jardines',0x727e0280],
      ['Viper crest',0x26a01c0],['Viper',0x70be0380],['GTS-R',0x70bf0380]],
    [banner,['Behr',0x2780200],['Shield',0x26801c0],['BPR',0xbc0200],
      ['Badge',0x2680180],['Igol',0x72bc0280],['Ferrari',0xbb0380],['Pirelli',0x70bd0200]],
    [banner,['Gulf',0x74a00600],['Powered by BMW',0x70f60300],['McLaren',0xaf0680],
      ['Michelin',0x70b80280],['GTR',0x2be0200],['BMW',0x706402c0]]
  ];
  const details = id => ['glass','ink','paper',...decals[id].map((_,i)=>'decal'+i),'rearRims','sidewall','tread'];
  const codeLimit = 160;

  function paintCode(id, paint) {
    if (!Number.isInteger(id) || id < 0 || id > 3) throw new Error('Invalid GT car');
    const color = hex => {
      if (hex == null) return 'STOCK';
      if (!validHex(hex)) throw new Error('Invalid paint');
      return hex.slice(1).toUpperCase();
    };
    const code = ['SRP1', id, color(paint.primary), color(paint.secondary)].join('-');
    const extra = details(id).map((key,i)=>paint[key] == null ? '' :
      i.toString(16).toUpperCase()+color(paint[key])).join('');
    return code + (paint.finish === 'matte' ? '-M' : paint.finish === 'metallic' ? '-G' : '') +
      (paint.rims ? '-W' + color(paint.rims) : '') +
      (/^\d{2}$/.test(paint.number) ? '-N' + paint.number : '') + (paint.glass && +paint.frost>0 ? '-F'+Math.min(100,Math.round(+paint.frost)) : '') + (extra ? '-X'+extra : '');
  }

  function parsePaintCode(text) {
    const parts = String(text).trim().toUpperCase().split('-X');
    if (parts.length>2 || String(text).trim().length>codeLimit) return null;
    const m = /^SRP1-([0-3])-(STOCK|[A-F0-9]{6})-(STOCK|[A-F0-9]{6})(?:-([MG]))?(?:-W([A-F0-9]{6}))?(?:-N([0-9]{2}))?(?:-F(100|[1-9][0-9]?))?$/.exec(parts[0]);
    if (!m) return null;
    const color = value => value === 'STOCK' ? null : '#' + value.toLowerCase();
    const extra = {};
    if (parts.length===2) {
      if (!/^(?:[0-9A-F]{7})+$/.test(parts[1])) return null;
      const keys=details(+m[1]);
      for (const token of parts[1].match(/.{7}/g)) {
        const key=keys[parseInt(token[0],16)];
        if (!key || extra[key]) return null;
        extra[key]=color(token.slice(1));
      }
    }
    if (m[7] && !extra.glass) return null;
    if (m[7]) extra.frost=m[7];
    return { id: Number(m[1]), ...extra, ...(m[6] ? {number:m[6]} : {}), ...(m[5] ? {rims:color(m[5])} : {}), primary: color(m[2]), secondary: color(m[3]), finish: m[4] === 'M' ? 'matte' : m[4] === 'G' ? 'metallic' : 'standard' };
  }

  function encodeTarget(micro, hex) {
    if (!validHex(hex)) throw new Error('Paint color must be a six-digit HEX value.');
    const rgb = parseInt(hex.slice(1), 16);
    // Model 3 micro-texture sampling only consumes the low byte. Keep it intact
    // and store the RGB target in the otherwise unused upper 24 bits.
    return ((((rgb & 0xffffff) << 8) | (micro & 0xff)) >>> 0);
  }

  // The pinned renderer stores two adjacent 128x128 reflection maps per GT.
  // Order follows carCursor 4..7, not the left-to-right order on screen.
  const RACE_BASE = 0x4a00400;
  const PRIMARY = 1, SECONDARY = 2;
  const LIVERIES = [
    { showroom: 0x4800400, first: PRIMARY,   dark: 0 },         // Porsche: yellow, red
    { showroom: 0x4880400, first: PRIMARY,   dark: SECONDARY }, // Viper: white, blue
    { showroom: 0x4800600, first: SECONDARY, dark: SECONDARY }, // Ferrari: blue, yellow
    { showroom: 0x4880600, first: PRIMARY,   dark: PRIMARY },   // McLaren: blue, orange
  ];

  const SHOWROOM_BASES = LIVERIES.map(car => car.showroom);

  // The vertex tint alone is usually white for BOTH maps. Match only opaque
  // textured, specular body panels. The third map (+0x100) belongs to glass.
  function panelRole(id, showroom, tex, flags, rgba) {
    if (!LIVERIES[id]) return 0;
    const base = showroom ? SHOWROOM_BASES[id] : RACE_BASE;
    // The Viper bumper continues the stripe with a non-specular material.
    const stripe = flags===0x700031 && ((id===1 && tex===base+0x80) || (id===0 && tex===base));
    if ((!stripe && (flags & BODY_FLAGS) !== BODY_FLAGS) ||
        (flags & PROTECTED_FLAGS) || (rgba >>> 24) !== 255) return 0;
    if (tex !== base && tex !== base + 0x80) return 0;
    const first = LIVERIES[id].first;
    return tex === base ? first : (first === PRIMARY ? SECONDARY : PRIMARY);
  }

  function panelFlags(id, role, finish) {
    const marker = role === PRIMARY ? PRIMARY_FLAG : SECONDARY_FLAG;
    const material = finish === 'matte' ? MATTE : finish === 'metallic' ? METALLIC : 0;
    return (marker | material | (LIVERIES[id].dark === role ? DARK_BASE_FLAG : 0)) >>> 0;
  }

  // Results add a fifth body section before the wheels. Match the
  // colour-table layout and verify both axles in the car's local coordinates.
  const wheelLayouts = [[30,1.06,1.29], [48,1.22,1.22], [29,1.16,1.40], [42,1.14,1.59]];
  function vehicleBase(words, model, result) {
    const layout = wheelLayouts[model];
    if (!layout) return -1;
    const f = new Float32Array(words.buffer, words.byteOffset, words.length);
    const last = Math.min(words.length - 160, 20 * 128);
    for (let b=0; b<=last; b+=20) {
      if (words[b+16] !== 0) continue;
      // The extra section shares the body origin. The Viper also switches
      // palette tables in this layout. Always verify all four wheel positions.
      const extra = words[b+89] === words[b+9] && words[b+90] === words[b+10] &&
        words[b+91] === words[b+11];
      const bodyCount = extra ? 5 : 4;
      const wheels = b + bodyCount*20;
      if (wheels+80 > words.length || words[wheels+16] !==
          (extra && model===1 ? 44 : layout[0])) continue;
      let valid = true;
      for (let i=0; i<4; i++) {
        const w = wheels + i*20;
        const x = f[w+9]-f[b+9], y = f[w+10]-f[b+10], z = f[w+11]-f[b+11];
        const side = x*f[b]+y*f[b+1]+z*f[b+2];
        const axle = x*f[b+6]+y*f[b+7]+z*f[b+8];
        if (!(Math.abs(side - (i%2 ? .72 : -.72)) < .22 &&
              Math.abs(axle - (i<2 ? -layout[1] : layout[2])) < .18)) {
          valid = false;
          break;
        }
      }
      if (valid) {
        if (result) result.bodyCount = bodyCount;
        return b;
      }
    }
    return -1;
  }

  // Condensed racing numerals. Each hex triplet describes a 12-pixel row.
  // Pack adjacent rows into one word for the fragment shader.
  const digits = [
    '0f0 3fc 7fe 78e f0f f0f f0f f0f f0f f0f f0f f0f 78e 7fe 3fc 0f0',
    '038 078 0f8 3f8 7f8 738 038 038 038 038 038 038 038 038 038 038',
    '1f8 3fc 7fe f0f f0f 00f 01e 03e 07c 0f8 1f0 3c0 780 fff fff fff',
    '1f8 3fc 7fe f0f 00f 01e 0fc 0f8 0fc 01e 00f f0f f0f 7fe 3fc 1f8',
    '01e 03e 07e 07e 0fe 1ee 1ce 38e 70e 70e fff fff fff 00e 00e 00e',
    '7fe 7fe 7fe 700 700 7f8 ffc ffe f0f 00f 00f f0f f0f 7fe 3fc 1f8',
    '0f8 3fc 7fe 787 700 e00 ef8 ffc ffe f0f f0f f0f 78f 7fe 3fc 1f8',
    'fff fff fff 00f 01e 03c 038 078 070 0f0 0e0 1e0 1e0 1c0 1c0 1c0',
    '1f8 3fc 7fe 70e 70e 70e 3fc 1f8 3fc 78e f0f f0f f0f 7fe 3fc 1f8',
    '1f8 3fc 7fe f1e f0f f0f f0f 7ff 3ff 1f7 007 00e e1e 7fe 3fc 1f0',
  ].map(rows => rows.split(' ').map(row => parseInt(row,16)));
  const fontWords = digits.flatMap(rows => Array.from({length:8},
    (_,i) => rows[i*2] | (rows[i*2+1] << 12)));

  function patchPaintShader(source) {
    if (typeof source !== 'string' || source.split(NEEDLE).length !== 2) {
      throw new Error('Unsupported r3d.wgsl: expected exactly one paint shader insertion point.');
    }
    const lookup = decals.map((rows,id)=>'case '+id+'u: { switch st { '+
      rows.map(([,tex],i)=>'case '+tex+'u: { slot = '+i+'u; }').join(' ')+
      ' default: {} } }').join('\n');
    source = source.replace('@location(9) clip_w: f32,',
      '@location(9) clip_w: f32, @location(10) @interpolate(flat) inks: vec2<u32>,');
    const printed = [...new Set(decals.flat().map(([,tex])=>tex))]
      .map(tex=>'st == '+tex+'u').join(' || ');
    source = source.replace(/  return emit\(v\);\r?\n\}/, `  var result = emit(v);
  result.inks = inks;
  // A small reverse-Z offset keeps coplanar prints above the body panels.
  if ((v.flags & (ALPHA_TEST | TEX_ALPHA)) != 0u &&
      ((st & 0xffffff3fu) == 0x02660400u || ${printed})) {
    result.position.z *= 1.00012;
  }
  return result;
}`);
    source = source.replace('if ((flags & INVERT_RGB)', `if ((flags & 0x02000000u) != 0u) {
      // Keep the original 64x64 decal, including sponsor strips, outline
      // and transparency. The unbranded 27 plate has a larger number field.
      let uv = fract(i.uv) * 64.0;
      let tile = (i.micro >> 16u) & 3u;
      let wide = tile == 1u;
      let top = select(18.0, 13.0, wide);
      let bottom = select(45.0, 49.0, wide);
      let halfWidth = select(22.0, 29.0, wide);
      let d = (i.micro >> 8u) & 255u;
      if (abs(uv.x-32.0) < halfWidth && uv.y >= top && uv.y < bottom) {
        // Reconstruct the paper gradient from clean texels on either
        // side of the factory ink at the same height.
        let base = vec2<i32>(i32(i.tex & 2047u), i32((i.tex >> 11u) & 2047u));
        let x = i32(32.0-halfWidth);
        let l = decode(textureLoad(texture_ram, base+vec2<i32>(x,i32(uv.y)), 0).r, 0u);
        let r = decode(textureLoad(texture_ram, base+vec2<i32>(63-x,i32(uv.y)), 0).r, 0u);
        let stockPaper = mix(l.rgb,r.rgb,(uv.x-f32(x)-0.5)/f32(63-2*x));
        let paper = select(stockPaper,unpack4x8unorm(i.inks.y).bgr * stockPaper, i.inks.y != 0u);
        let pigment = select(paper*0.035, unpack4x8unorm(i.inks.x).bgr * stockPaper, i.inks.x != 0u);
        if (d == 255u) {
          // Preserve the factory font, including red digits.
          let coverage = 1.0-smoothstep(0.20,0.75,t.g/max(stockPaper.g,0.01));
          let original = select(t.rgb, pigment, i.inks.x != 0u);
          t = vec4<f32>(mix(paper,original,coverage),t.a);
        } else {
        let index = select(d / 10u, d % 10u, uv.x >= 32.0);
        let font = array<u32,80>(${fontWords.map(n=>n+'u').join(',')});
        let center = 32.0 + select(-0.46,0.46,uv.x>=32.0)*halfWidth;
        let p = vec2<f32>((uv.x-center)*14.0/halfWidth+5.5,
                          (uv.y-top-1.0)*16.0/(bottom-top-2.0)-0.5);
        // Bilinear coverage softens the ink at fractional camera angles.
        var ink = 0.0;
        for (var j=0; j<4; j++) {
          let cell = vec2<i32>(floor(p)) + vec2<i32>(j%2,j/2);
          if (all(cell>=vec2<i32>(0)) && cell.x<12 && cell.y<16) {
            let row = font[index*8u + u32(cell.y/2)];
            let bit = u32(11-cell.x+12*(cell.y%2));
            let weight = 1.0-abs(p-vec2<f32>(cell));
            ink += f32((row >> bit) & 1u)*weight.x*weight.y;
          }
        }
        t = vec4<f32>(mix(paper, pigment, ink), t.a);
        }
      }
    }
    if ((flags & INVERT_RGB)`);
    source = source.replace('v.micro = statics[b + 22u];', `v.micro = statics[b + 22u];
  // The pinned instance layout reserves words 18 and 19. Tag player
  // body plates and rims separately, leaving tyre textures untouched.
  let rim = instances[ib + 18u];
  var inks = vec2<u32>(0u);
  if ((rim >> 27u) == 22u || rim == 0xb8000000u) {
    let origin = ib - ((rim >> 25u) & 7u)*20u;
    let plate = instances[origin + 19u];
    if ((plate >> 24u) == 0xA8u) {
      let model = (plate >> 8u) & 3u;
      // F40 windshield ends use solid vertices. The headlamp surrounds use
      // a separate palette beneath the clear lenses, independent of window tint.
      if (model == 2u) {
        let strip = st == 0u && rgb == 0xe7ffu;
        let housing = st == 0x3b02e0u && rgb == 0xe8ffu;
        let trim = select(instances[origin+79u], instances[origin+18u], strip && (instances[origin+18u] & 0x01000000u) != 0u);
        if ((strip || housing) && trim != 0u) {
          v.color = vec4f(unpack4x8unorm(trim).bgr,v.color.a);
        }
      }
      if ((st & 0xffffff3fu) == 0x02660400u) {
        inks = vec2<u32>(instances[origin+39u],instances[origin+59u]);
        if ((plate & 255u) < 100u || any(inks != vec2<u32>(0u))) {
          v.flags |= 0x02000000u;
          v.micro = ((st & 192u) << 10u) | ((plate & 255u) << 8u) | (v.micro & 255u);
        }
      } else {
        var slot = 8u;
        switch model {
          ${lookup}
          default: {}
        }
        if (slot < 8u) {
          let swatch = instances[origin + 20u*slot + select(18u,19u,slot>=4u)];
          if ((swatch & 0x01000000u) != 0u) {
            v.flags |= 0x01000000u;
            v.color = vec4<f32>(unpack4x8unorm(swatch).bgr, v.color.a);
          }
        }
      }
    }
  }
  // Four adjacent wheel instances carry the palette in their spare words.
  // Model-local texture IDs distinguish rubber from the reflective rim.
  let tag = rim >> 24u;
  let isRim = st == 0x74ac0080u || st == 0x74a80080u || st == 0x74a80000u || st == 0x74ac0000u;
  var wheelColor = 0u;
  if (tag == 0xA7u && isRim) {
    wheelColor = rim;
  } else if ((tag & 248u) == 192u) {
    let index = (tag >> 1u) & 3u;
    let start = ib - index * 20u;
    if (isRim || st == 0x04b40080u || st == 0x04b40000u) {
      let slot = select(select(3u,2u,st == 0x04b40080u),index / 2u,isRim);
      wheelColor = instances[start + slot*20u + 18u];
    }
  }
  if ((wheelColor & 0x01000000u) != 0u) {
    v.flags |= select(0x0c000000u,0x04000000u,isRim);
    v.micro = (wheelColor << 8u) | (v.micro & 255u);
  }`);
    return source.replace(NEEDLE, `var c = t * col;
  if ((flags & 0x01000000u) != 0u) {
    let value = dot(t.rgb, vec3<f32>(0.30,0.59,0.11));
    c = vec4<f32>(col.rgb * (0.24 + 0.76*value), c.a);
  }
  // ScudAP paint targets travel in the unused upper 24 bits of micro. The
  // low byte remains untouched for the game's micro-texture selection.
  if ((flags & 0x04000000u) != 0u) {
    let wheel = unpack4x8unorm(i.micro).wzy;
    let light = dot(t.rgb, vec3<f32>(0.3, 0.6, 0.1));
    let rubber = (flags & 0x08000000u) != 0u;
    let metal = mix(wheel * (0.10 + light), vec3f(1.), smoothstep(.65,1.,light)*.72);
    let tire = wheel * (.32 + .68 * sqrt(light));
    c = vec4f(select(metal, tire, rubber), c.a);
  }
  if ((flags & 0xC0000000u) == 0xC0000000u) {
    // Keep the sampled factory hue. Compress highlights on matte panels,
    // deepen the shadows and pick out bright reflections on metallic ones.
    let peak = max(t.r, max(t.g, t.b));
    let matte = t.rgb * (0.40 + 0.36 / max(peak, 0.25));
    let reflection = smoothstep(0.68, 1.0, peak);
    let metallic = mix(t.rgb * (0.52 + 0.55 * peak), vec3f(1.), 0.18 * reflection);
    c = vec4f(select(matte, metallic, (flags & 0x08000000u) != 0u) * col.rgb, c.a);
  } else if ((flags & 0xC0000000u) != 0u) {
    let packed_paint = i.micro >> 8u;
    let paint_rgb = vec3<f32>(
      f32((packed_paint >> 16u) & 255u),
      f32((packed_paint >> 8u) & 255u),
      f32(packed_paint & 255u)
    ) / 255.0;
    // These maps contain factory paint baked into the reflection. Keep its
    // shading and specular peaks, without mixing the old hue into the new one.
    let peak = max(t.r, max(t.g, t.b));
    let low = min(t.r, min(t.g, t.b));
    let gain = select(1.0, 1.9, (flags & 0x20000000u) != 0u);
    let shade = min(1.0, peak * gain);
    let glint = smoothstep(0.83, 1.0, low * gain);
    let matte = (flags & 0x10000000u) != 0u;
    let metal = (flags & 0x08000000u) != 0u;
    let tone = select(shade, 0.42 + 0.48 * shade, matte);
    let shine = select(glint, 0.04 * glint, matte);
    let coated = mix(paint_rgb * tone, vec3<f32>(1.0), shine);
    let metallic = mix(paint_rgb * shade * shade, mix(paint_rgb, vec3<f32>(1.0), 0.72),
                       0.52 * smoothstep(0.65, 1.0, peak * gain) + 0.48 * glint);
    let painted = select(coated, metallic, metal);
    c = vec4<f32>(painted * col.rgb, c.a);
    if ((flags & 0xF8000000u) == 0x98000000u) {
      let frost = clamp((col.a * 255.0 - 140.0) / 114.0, 0.0, 1.0);
      let reflection = dot(t.rgb,vec3f(.30,.59,.11));
      let pane = paint_rgb * mix(.62 + .48 * reflection,.94,frost);
      c = vec4f(pane + vec3f(.26 * reflection * (1.0-frost)), col.a);
    }
  }`);
  }

  const api = {
    details, decals, codeLimit, RACE_BASE, FLAG_MASK, SHOWROOM_BASES, PRIMARY, SECONDARY,
    digits, vehicleBase, validHex, paintCode, parsePaintCode, encodeTarget, panelRole, panelFlags, patchPaintShader,
  };
  root.ScudAPPaint = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
