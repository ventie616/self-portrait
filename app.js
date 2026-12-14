/* 把字排成手。 — the page's three scripts: the little menu, the clock, the word-field. */
(() => {
  "use strict";

  /* ------------------------------------------------------------------ */
  /* the disclosure menu on narrow screens                              */
  /* ------------------------------------------------------------------ */
  const menu = document.querySelector(".nav-menu");
  if (menu) {
    const summary = menu.querySelector("summary");
    menu.addEventListener("click", (event) => {
      if (event.target.closest("a")) menu.open = false;
    });
    document.addEventListener("pointerdown", (event) => {
      if (menu.open && !menu.contains(event.target)) menu.open = false;
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && menu.open) {
        menu.open = false;
        if (summary) summary.focus();
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* the clock: the visitor's screen time, in Shanghai                  */
  /* ------------------------------------------------------------------ */
  const hourMinute = document.querySelector("[data-clock-hm]");
  const seconds = document.querySelector("[data-clock-sec]");
  const clockEl = document.querySelector(".clock");
  if (hourMinute && seconds && clockEl) {
    const formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Shanghai",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    const tick = () => {
      try {
        const parts = formatter.formatToParts(new Date());
        const get = (type) => (parts.find((p) => p.type === type)?.value || "00").padStart(2, "0");
        hourMinute.textContent = `${get("hour")}:${get("minute")}`;
        seconds.textContent = `:${get("second")}`;
        clockEl.setAttribute("datetime", new Date().toISOString());
      } catch (_) {
        /* keep the page's own time */
      }
    };
    tick();
    window.setInterval(tick, 1000);
  }

  /* ------------------------------------------------------------------ */
  /* the word-field                                                     */
  /* ------------------------------------------------------------------ */
  const data = window.__ZIWO__;
  const hero = document.querySelector(".hero");
  const canvas = document.getElementById("hero-field");
  const poster = document.querySelector(".hero__poster");
  const button = document.querySelector("[data-morph]");
  const statusEl = document.querySelector("[data-field-status]");
  if (!hero || !canvas || !poster || !button || !data) {
    if (hero) hero.classList.add("no-gl");
    return;
  }

  const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reduced = reduceQuery.matches;

  let gl = null;
  try {
    gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      powerPreference: "high-performance",
    });
  } catch (_) {
    gl = null;
  }
  if (!gl) {
    hero.classList.add("no-gl");
    return;
  }

  const VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aQuad;
layout(location = 1) in vec2 aA;
layout(location = 2) in vec2 aB;
layout(location = 3) in vec4 aRand;

uniform vec2 uRes;
uniform vec2 uPlaqueCenter;
uniform float uPlaqueSize;
uniform float uWordH;
uniform float uWords;
uniform float uCols;
uniform float uRows;
uniform float uMorph;
uniform float uBurst;
uniform float uTime;
uniform float uGust;
uniform vec2 uPointer;
uniform vec2 uPointerMove;
uniform sampler2D uNoise;

out vec2 vUv;
out float vTone;
out float vAlpha;
out float vEdge;
out vec2 vPlaque;
out float vScatter;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

void main() {
  float wordId = floor(aRand.x * uWords);
  vTone = aRand.y;
  vAlpha = hash11(aRand.x * 91.7 + aRand.z * 13.1);

  float local = clamp((uMorph - aRand.w * 0.14) / 0.86, 0.0, 1.0);
  float mixT = local * local * (3.0 - 2.0 * local);
  vec2 base = mix(aA, aB, mixT);

  float scatterT = sin(clamp(uMorph, 0.0, 1.0) * 3.14159265359);
  scatterT = pow(scatterT, 0.72);
  float scatterW = max(scatterT, uBurst);

  vec2 mid = mix(aA, aB, 0.5);
  float ang = aRand.w * 6.2831853 + aRand.z * 5.0 + wordId * 0.7;
  float rr = 0.05 + 0.24 * aRand.z;
  vec2 scatter = mid + vec2(cos(ang), sin(ang) * 0.82) * rr;
  vec2 flow = texture(uNoise, mid * 1.6 + vec2(uTime * 0.035, -uTime * 0.022) + vec2(aRand.w * 0.21)).rg - 0.5;
  scatter += flow * 0.26;
  scatter.x += (texture(uNoise, mid * 2.7 + vec2(0.3 + aRand.w * 0.7, uTime * 0.05)).b - 0.5) * 0.10;

  vec2 p = mix(base, scatter, scatterW);

  vec2 rel = p - uPointer;
  float dist = length(rel);
  float fall = smoothstep(0.36, 0.02, dist) * uGust;
  vec2 dir = normalize(rel + vec2(0.0001));
  vec2 swirl = vec2(-rel.y, rel.x) * (1.1 + aRand.z * 0.9) + uPointerMove * 0.45;
  p += (swirl * 0.09 + dir * 0.06) * fall * (0.55 + 0.45 * aRand.w);
  p += flow * fall * 0.035;

  float h = uWordH * (0.62 + 0.50 * aRand.z);
  vec2 quad = aQuad * vec2(h * 4.0, h);
  vec2 posCss = uPlaqueCenter + vec2(p.x, -p.y) * uPlaqueSize + quad;
  gl_Position = vec4(posCss.x / uRes.x * 2.0 - 1.0, 1.0 - posCss.y / uRes.y * 2.0, 0.0, 1.0);
  vPlaque = vec2(p.x + quad.x / uPlaqueSize, p.y - quad.y / uPlaqueSize);
  vScatter = scatterW;

  float col = mod(wordId, uCols);
  float row = floor(wordId / uCols);
  vec2 cell = vec2(aQuad.x + 0.5, aQuad.y + 0.5);
  vUv = vec2((col + cell.x) / uCols, (row + cell.y) / uRows);

  vec2 stagePx = uPlaqueCenter + vec2(p.x, -p.y) * uPlaqueSize;
  vec2 edgePx = min(stagePx, uRes - stagePx);
  vEdge = smoothstep(2.0, 26.0, min(edgePx.x, edgePx.y));
}`;

  const FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
in float vTone;
in float vAlpha;
in float vEdge;
in vec2 vPlaque;
in float vScatter;

uniform sampler2D uAtlas;
uniform sampler2D uMask;
uniform float uShape;
uniform vec3 uBone;
uniform vec3 uMuted;
uniform vec3 uAccent;

out vec4 outColor;

void main() {
  float a = texture(uAtlas, vUv).a;
  if (a < 0.012) discard;
  vec2 maskUv = vec2(vPlaque.x + 0.5, 0.5 - vPlaque.y);
  float m = mix(texture(uMask, maskUv).r, texture(uMask, maskUv).g, uShape);
  m = smoothstep(0.25, 0.75, m);
  float clip = mix(1.0, m, 1.0 - smoothstep(0.15, 0.60, vScatter));
  vec3 col = uBone;
  float op = 1.0;
  if (vTone < 0.085) {
    col = uAccent;
    op = 1.0;
  } else if (vTone < 0.22) {
    col = uMuted;
    op = mix(0.75, 0.95, vAlpha);
  }
  outColor = vec4(col, a * op * vEdge * clip);
}`;

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      throw new Error(gl.getShaderInfoLog(shader) || "shader");
    }
    return shader;
  };

  let program = null;
  try {
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "link");
    }
  } catch (_) {
    hero.classList.add("no-gl");
    return;
  }

  const U = {};
  for (const name of [
    "uRes", "uPlaqueCenter", "uPlaqueSize", "uWordH", "uWords", "uCols", "uRows",
    "uMorph", "uBurst", "uTime", "uGust", "uPointer", "uPointerMove",
    "uNoise", "uAtlas", "uMask", "uShape", "uBone", "uMuted", "uAccent",
  ]) {
    U[name] = gl.getUniformLocation(program, name);
  }

  /* the per-particle layout came out of build.py, base64-encoded floats */
  const bytesFromBase64 = (b64) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return bytes;
  };
  const field = new Float32Array(bytesFromBase64(data.field).buffer);
  const count = data.particles;

  const quadBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);

  const fieldBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, fieldBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, field, gl.STATIC_DRAW);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, fieldBuffer);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 32, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 8);
  gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, 16);
  gl.vertexAttribDivisor(3, 1);
  gl.bindVertexArray(null);

  /* the three colours the shader uses come from the CSS tokens */
  const rootStyles = getComputedStyle(document.documentElement);
  const hex3 = (name) => {
    const value = rootStyles.getPropertyValue(name).trim();
    const match = /^#([0-9a-f]{6})$/i.exec(value);
    if (!match) return [1, 1, 1];
    const n = parseInt(match[1], 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  };
  const BONE = hex3("--gl-bone");
  const MUTED = hex3("--gl-muted");
  const ACCENT = hex3("--gl-accent");

  const loadImage = (src) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("texture"));
    img.src = src;
  });

  const finish = (atlasImage, noiseImage, maskImage) => {
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);

    const atlasTexture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasImage);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const noiseTexture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, noiseTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, noiseImage);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);

    const maskTexture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, maskTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, maskImage);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.useProgram(program);
    gl.uniform1i(U.uAtlas, 0);
    gl.uniform1i(U.uNoise, 1);
    gl.uniform1i(U.uMask, 2);
    gl.uniform3f(U.uBone, BONE[0], BONE[1], BONE[2]);
    gl.uniform3f(U.uMuted, MUTED[0], MUTED[1], MUTED[2]);
    gl.uniform3f(U.uAccent, ACCENT[0], ACCENT[1], ACCENT[2]);

    let width = 1;
    let height = 1;
    let plaque = 1;
    let wordHeight = 1;
    let centerX = 0;
    let centerY = 0;

    const measure = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      const pixelWidth = Math.max(1, Math.round(width * dpr));
      const pixelHeight = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      gl.viewport(0, 0, pixelWidth, pixelHeight);
      const narrow = width < 620;
      plaque = narrow
        ? Math.min(width * 0.80, height * 0.88)
        : Math.min(width * 0.74, height * 0.86, 680);
      wordHeight = Math.max(8, plaque * (narrow ? 0.066 : 0.058));
      centerX = width / 2;
      centerY = height / 2;
    };

    const pointer = { x: 0, y: 0, vx: 0, vy: 0, lastX: 0, lastY: 0, lastT: 0, activeUntil: 0 };
    let gust = 0;
    let morph = 0;
    let target = 0;
    let tween = null;
    let enter = 0;
    let clock = 0;
    let raf = 0;
    let frameLast = 0;
    let pointerTimer = 0;
    let ready = false;

    const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

    const draw = () => {
      if (!ready) return;
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.uniform2f(U.uRes, width, height);
      gl.uniform2f(U.uPlaqueCenter, centerX, centerY);
      gl.uniform1f(U.uPlaqueSize, plaque);
      gl.uniform1f(U.uWordH, wordHeight);
      gl.uniform1f(U.uWords, data.words);
      gl.uniform1f(U.uCols, data.atlasCols);
      gl.uniform1f(U.uRows, data.atlasRows);
      gl.uniform1f(U.uMorph, morph);
      gl.uniform1f(U.uShape, morph * morph * (3 - 2 * morph));
      gl.uniform1f(U.uBurst, Math.pow(1 - enter, 2.6));
      gl.uniform1f(U.uTime, clock);
      gl.uniform1f(U.uGust, gust);
      gl.uniform2f(U.uPointer, pointer.x, pointer.y);
      gl.uniform2f(U.uPointerMove, pointer.vx, pointer.vy);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, noiseTexture);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, maskTexture);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      gl.bindVertexArray(null);
      if (!hero.classList.contains("is-gl")) {
        hero.classList.add("is-gl");
        poster.hidden = true;
      }
    };

    const frame = (now) => {
      raf = 0;
      if (!ready) return;
      const dt = Math.min(0.05, Math.max(0, (now - frameLast) / 1000));
      frameLast = now;
      let animating = false;

      if (enter < 1) {
        if (reduced) enter = 1;
        else {
          enter = Math.min(1, enter + dt / 1.4);
          animating = true;
        }
      }

      if (tween) {
        const t = Math.min(1, (now - tween.start) / tween.dur);
        morph = tween.from + (tween.to - tween.from) * easeInOut(t);
        if (t >= 1) {
          morph = tween.to;
          tween = null;
        } else {
          animating = true;
        }
      }

      const active = !reduced && now < pointer.activeUntil;
      const gustTarget = active ? 1 : 0;
      if (Math.abs(gustTarget - gust) > 0.0015) {
        const tau = gustTarget > gust ? 0.085 : 0.26;
        gust += (gustTarget - gust) * (1 - Math.exp(-dt / tau));
        animating = true;
      } else {
        gust = gustTarget;
      }

      if (active) {
        pointer.vx *= Math.exp(-dt / 0.14);
        pointer.vy *= Math.exp(-dt / 0.14);
        animating = true;
      } else {
        pointer.vx *= Math.exp(-dt / 0.12);
        pointer.vy *= Math.exp(-dt / 0.12);
        if (Math.abs(pointer.vx) + Math.abs(pointer.vy) > 0.002) animating = true;
        else {
          pointer.vx = 0;
          pointer.vy = 0;
        }
      }

      if (animating) clock += dt;
      draw();
      if (animating) schedule();
    };

    const schedule = () => {
      if (raf) return;
      frameLast = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const onPointer = (event) => {
      if (reduced || !ready) return;
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      if (x < 0 || x > rect.width || y < 0 || y > rect.height) return;
      const px = (x - centerX) / plaque;
      const py = -(y - centerY) / plaque;
      const now = performance.now();
      if (!pointer.lastT || now - pointer.lastT > 120) {
        pointer.vx = 0;
        pointer.vy = 0;
      } else {
        const dt = Math.max(0.008, (now - pointer.lastT) / 1000);
        const vx = (px - pointer.lastX) / dt;
        const vy = (py - pointer.lastY) / dt;
        pointer.vx = Math.max(-0.9, Math.min(0.9, pointer.vx * 0.55 + vx * 0.45));
        pointer.vy = Math.max(-0.9, Math.min(0.9, pointer.vy * 0.55 + vy * 0.45));
      }
      pointer.x = px;
      pointer.y = py;
      pointer.lastX = px;
      pointer.lastY = py;
      pointer.lastT = now;
      pointer.activeUntil = now + 140;
      window.clearTimeout(pointerTimer);
      pointerTimer = window.setTimeout(() => {
        pointer.activeUntil = 0;
        schedule();
      }, 150);
      schedule();
    };

    const setTarget = (next) => {
      if (!ready) return;
      target = next;
      if (reduced) {
        morph = target;
        tween = null;
      } else {
        const delta = Math.abs(target - morph);
        tween = { from: morph, to: target, start: performance.now(), dur: 800 + 900 * delta };
      }
      button.textContent = target ? "变回我" : "排成手";
      canvas.setAttribute(
        "aria-label",
        target
          ? "许多小词排成的“手”字。按“变回我”，字会散开，再排回“我”。"
          : "许多小词排成的“我”字。按“排成手”，字会散开，再排成“手”。"
      );
      if (statusEl) statusEl.textContent = target ? "字排成了手。" : "字排回了我。";
      schedule();
    };

    button.addEventListener("click", () => setTarget(target ? 0 : 1));
    hero.addEventListener("pointermove", onPointer, { passive: true });
    hero.addEventListener("pointerdown", onPointer, { passive: true });

    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      hero.classList.remove("is-gl");
      poster.hidden = false;
      hero.classList.add("no-gl");
    });

    const onReducedChange = () => {
      reduced = reduceQuery.matches;
      if (reduced) {
        tween = null;
        morph = target;
        enter = 1;
        gust = 0;
        pointer.vx = 0;
        pointer.vy = 0;
        pointer.activeUntil = 0;
        draw();
      } else {
        schedule();
      }
    };
    if (reduceQuery.addEventListener) reduceQuery.addEventListener("change", onReducedChange);

    if (typeof ResizeObserver !== "undefined") {
      const resizeObserver = new ResizeObserver(() => {
        measure();
        if (ready) {
          draw();
          schedule();
        }
      });
      resizeObserver.observe(canvas.parentElement);
    } else {
      window.addEventListener("resize", () => {
        measure();
        if (ready) {
          draw();
          schedule();
        }
      });
    }

    measure();
    ready = true;
    button.disabled = false;
    if (reduced) {
      enter = 1;
      draw();
    } else {
      schedule();
    }
  };

  button.disabled = true;
  Promise.all([loadImage(data.atlas), loadImage(data.noise), loadImage(data.mask)])
    .then(([atlasImage, noiseImage, maskImage]) => finish(atlasImage, noiseImage, maskImage))
    .catch(() => {
      hero.classList.add("no-gl");
    });
})();
