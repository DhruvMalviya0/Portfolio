/**
 * Three.js objects for the solar system.
 *
 * Nothing here twinkles or pulses. Points are spread evenly, never drawn smaller
 * than a couple of pixels (tiny points shimmer as they move), and fade instead.
 */
import * as THREE from "three";

/** Shared by every point material: keeps sizes the same on 1x and 2x screens. */
const pixelRatio = { value: 1 };
export const setPixelRatio = (ratio: number) => { pixelRatio.value = ratio; };

const POINT_VERT = `
  uniform float uSize;
  uniform float uPixelRatio;
  attribute float aScale;
  varying float vFade;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float wanted = uSize * aScale * (280.0 / -mvPosition.z) * uPixelRatio;
    float drawn = max(wanted, 2.0 * uPixelRatio);
    vFade = clamp(wanted / drawn, 0.45, 1.0);
    gl_PointSize = drawn;
    gl_Position = projectionMatrix * mvPosition;
  }
`;
const POINT_FRAG = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vFade;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float core = 1.0 - smoothstep(0.0, 0.25, d);
    float disc = 1.0 - smoothstep(0.2, 0.5, d);
    float alpha = (core * 0.5 + disc * 0.6) * uOpacity * vFade;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(uColor + vec3(core * 0.2), alpha);
  }
`;

export function makeGlowMat(color: THREE.Color, size: number, opacity = 0.95) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSize: { value: size }, uColor: { value: color }, uOpacity: { value: opacity },
      uPixelRatio: pixelRatio,
    },
    vertexShader: POINT_VERT, fragmentShader: POINT_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

function points(positions: Float32Array, scales: Float32Array, material: THREE.Material) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aScale", new THREE.BufferAttribute(scales, 1));
  return new THREE.Points(geo, material);
}

/** An even (Fibonacci) spread over a slightly flattened sphere. */
function shell(count: number, radius: number, jitter: number, flatten: number, scale: number) {
  const pos = new Float32Array(count * 3);
  const sc = new Float32Array(count);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - ((i + 0.5) / count) * 2;
    const ring = Math.sqrt(1 - y * y);
    const r = radius * (1 + (Math.random() - 0.5) * jitter);
    pos[i * 3]     = r * ring * Math.cos(golden * i);
    pos[i * 3 + 1] = r * y * flatten;
    pos[i * 3 + 2] = r * ring * Math.sin(golden * i);
    sc[i] = scale * (0.9 + Math.random() * 0.2);
  }
  return { pos, sc };
}

/** Child 0 is the surface (hover brightens it), child 1 a faint atmosphere. */
export function createParticleSphere(count: number, radius: number, color: number, size = 1.8): THREE.Group {
  const group = new THREE.Group();
  const col = new THREE.Color(color);
  const surface = shell(Math.floor(count * 0.85), radius, 0.03, 0.82, 1);
  group.add(points(surface.pos, surface.sc, makeGlowMat(col, size)));
  const halo = shell(Math.floor(count * 0.15), radius * 1.14, 0.06, 0.84, 0.6);
  group.add(points(halo.pos, halo.sc, makeGlowMat(col, size, 0.2)));
  return group;
}

/** Flat particle band around a featured planet. */
export function createPlanetRing(innerR: number, outerR: number, color: number, count = 800): THREE.Points {
  const pos = new Float32Array(count * 3);
  const sc = new Float32Array(count);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const r = Math.sqrt(innerR ** 2 + (outerR ** 2 - innerR ** 2) * ((i + 0.5) / count));
    pos[i * 3]     = r * Math.cos(golden * i);
    pos[i * 3 + 2] = r * Math.sin(golden * i);
    sc[i] = 0.5;
  }
  return points(pos, sc, makeGlowMat(new THREE.Color(color), 1.1, 0.45));
}

/** One small moon for each extra branch, circling with the planet's spin. */
export function createMoons(planetSize: number, color: number, moons: number): THREE.Points {
  const perMoon = 45;
  const pos = new Float32Array(moons * perMoon * 3);
  const sc = new Float32Array(moons * perMoon);
  const moonR = Math.max(0.9, planetSize * 0.13);
  for (let m = 0; m < moons; m++) {
    const angle = (m / moons) * Math.PI * 2;
    const orbit = planetSize * (1.6 + (m % 2) * 0.35);
    const moon = shell(perMoon, moonR, 0.05, 1, 0.7);
    for (let j = 0; j < perMoon; j++) {
      const i = m * perMoon + j;
      pos[i * 3]     = orbit * Math.cos(angle) + moon.pos[j * 3];
      pos[i * 3 + 1] = (m % 3 - 1) * planetSize * 0.25 + moon.pos[j * 3 + 1];
      pos[i * 3 + 2] = orbit * Math.sin(angle) + moon.pos[j * 3 + 2];
      sc[i] = moon.sc[j];
    }
  }
  return points(pos, sc, makeGlowMat(new THREE.Color(color), 1.4, 0.8));
}

/** A continuous thin line: dotted orbits crawl and sparkle as the camera moves. */
export function createOrbitRing(radius: number, segments = 256): THREE.LineLoop {
  const pts = Array.from({ length: segments }, (_, i) => {
    const a = (i / segments) * Math.PI * 2;
    return new THREE.Vector3(radius * Math.cos(a), 0, radius * Math.sin(a));
  });
  return new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color: 0x8ea0c8, transparent: true, opacity: 0.14, depthWrite: false }),
  );
}

const STAR_VERT = `
  uniform float uPixelRatio;
  attribute float aSize;
  attribute float aBright;
  varying float vBright;
  void main() {
    vBright = aBright;
    gl_PointSize = aSize * uPixelRatio;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const STAR_FRAG = `
  varying float vBright;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float alpha = (1.0 - smoothstep(0.2, 0.5, d)) * vBright;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(0.88, 0.91, 1.0, alpha);
  }
`;

/**
 * A still star field. Keep it centred on the camera so the stars sit at
 * infinity and don't swim while the camera travels.
 */
export function createStars(count: number): THREE.Points {
  const pos = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const bright = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const r = 1500;
    pos[i * 3]     = r * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    pos[i * 3 + 2] = r * Math.cos(phi);
    const feature = Math.random() < 0.03;
    size[i] = feature ? 3 + Math.random() : 1.6 + Math.random() * 0.6;
    bright[i] = feature ? 0.9 : 0.25 + Math.random() * 0.45;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  geo.setAttribute("aBright", new THREE.BufferAttribute(bright, 1));
  const stars = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: { uPixelRatio: pixelRatio },
    vertexShader: STAR_VERT, fragmentShader: STAR_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  stars.frustumCulled = false;
  return stars;
}

const WARP_VERT = `
  attribute float aAlpha;
  varying float vAlpha;
  void main() {
    vAlpha = aAlpha;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const WARP_FRAG = `
  uniform float uStrength;
  varying float vAlpha;
  void main() {
    gl_FragColor = vec4(0.72, 0.82, 1.0, vAlpha * uStrength);
  }
`;

const WARP_DEPTH = 500;

/**
 * Warp streaks in camera space (add `mesh` to the camera). Stars in a tube around
 * the view axis rush toward the viewer, so perspective makes them stream out from
 * the centre. Each is a tapered sliver: bright head, tail fading to nothing.
 */
export function createWarp(count: number) {
  const stars = Array.from({ length: count }, () => {
    const angle = Math.random() * Math.PI * 2;
    const radius = 10 + Math.sqrt(Math.random()) * 150;
    return {
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      // Unit vector across the streak, for its width.
      px: -Math.sin(angle),
      py: Math.cos(angle),
      z: -Math.random() * WARP_DEPTH,
      pace: 0.75 + Math.random() * 0.5,
      bright: 0.35 + Math.random() * 0.65,
    };
  });
  const pos = new Float32Array(count * 9);
  const alpha = new Float32Array(count * 3);
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const alphaAttr = new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("position", posAttr);
  geo.setAttribute("aAlpha", alphaAttr);
  const material = new THREE.ShaderMaterial({
    uniforms: { uStrength: { value: 0 } },
    vertexShader: WARP_VERT, fragmentShader: WARP_FRAG,
    transparent: true, depthWrite: false, depthTest: false,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.visible = false;

  /** @param strength 0 (at rest) to 1 (full speed) */
  const update = (strength: number, dt: number) => {
    mesh.visible = strength > 0.01;
    if (!mesh.visible) return;
    material.uniforms.uStrength.value = strength;
    const speed = 150 + 750 * strength;
    const length = 2 + 85 * strength * strength;
    const half = 0.2;
    stars.forEach((s, i) => {
      s.z += speed * s.pace * dt;
      if (s.z > -4) s.z -= WARP_DEPTH;
      const tail = s.z - length * s.pace;
      const v = i * 9;
      pos[v]     = s.x + s.px * half; pos[v + 1] = s.y + s.py * half; pos[v + 2] = s.z;
      pos[v + 3] = s.x - s.px * half; pos[v + 4] = s.y - s.py * half; pos[v + 5] = s.z;
      pos[v + 6] = s.x;               pos[v + 7] = s.y;               pos[v + 8] = tail;
      // Fade in from the distance and out as it passes, so nothing pops.
      const fade = Math.min(1, (s.z + WARP_DEPTH) / 120) * Math.min(1, -s.z / 40);
      alpha[i * 3] = alpha[i * 3 + 1] = s.bright * fade;
      alpha[i * 3 + 2] = 0;
    });
    posAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  };

  return { mesh, update };
}

/** An occasional meteor: one line that sweeps across the sky. */
export function createShootingStar(): THREE.Line {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
  const mat = new THREE.LineBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const line = new THREE.Line(geo, mat);
  line.frustumCulled = false;
  return line;
}
