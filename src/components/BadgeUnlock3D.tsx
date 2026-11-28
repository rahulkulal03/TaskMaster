import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RankTier } from '../utils/ranking';

interface BadgeUnlock3DProps {
  show?: boolean;
  tier: RankTier;
  currentStreak: number;
  onClose: () => void;
}

const TI = 1.7;
const BASEY = 0.55;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const eo3 = (x: number) => 1 - Math.pow(1 - x, 3);
const eoExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
const eoBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const damp = (a: number, b: number, k: number, dt: number) =>
  a + (b - a) * (1 - Math.exp(-k * dt));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

const normalizeHex6 = (hex: string): string => {
  const clean = (hex || '#FFD36B').trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(clean)) return clean;
  if (/^#[0-9A-Fa-f]{3}$/.test(clean)) {
    return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`;
  }
  return '#FFD36B';
};

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function canvasTex(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) draw(ctx, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function BadgeUnlock3D({
  show = true,
  tier,
  currentStreak,
  onClose,
}: BadgeUnlock3DProps) {
  const src = tier.badgeImage;
  const title = `${tier.name} Rank`;
  const description = `${currentStreak} Day Streak • Day ${tier.badgeUnlockDay} Milestone — ${tier.motivation}`;
  const accent = normalizeHex6(tier.accentColor);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const flashRef = useRef<HTMLDivElement | null>(null);
  const pointer = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (!show) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [show, onClose]);

  useEffect(() => {
    if (!show || !src) return;
    const host = mountRef.current;
    const root = rootRef.current;
    if (!host || !root) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const m = reduce ? 0 : 1;
    const isSoftwareGl = detectSoftwareGl();
    const col = new THREE.Color(accent);
    const hot = col.clone().multiplyScalar(1.25);
    const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.75);

    let raf = 0;
    let pollTimer = 0;
    let disposed = false;
    let built = false;
    let start: number | null = null;
    let last = performance.now();
    let useBloom = !isSoftwareGl;
    let slowFrames = 0;
    let burst = false;
    let goDone = false;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(dpr);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.domElement.style.display = 'block';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05060f);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);

    const composer = new EffectComposer(
      renderer,
      new THREE.WebGLRenderTarget(1, 1, {
        type: THREE.HalfFloatType,
        samples: isSoftwareGl ? 0 : 4,
      })
    );
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.45, 0.95);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    let baseFov = 32;
    const resize = () => {
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      renderer.setSize(w, h);
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
      camera.aspect = w / h;
      baseFov = camera.aspect < 0.9 ? 48 : 32;
    };
    resize();
    window.addEventListener('resize', resize);

    scene.add(new THREE.AmbientLight(0x8890ff, 0.28));
    const key = new THREE.DirectionalLight(0xffffff, 0.95);
    key.position.set(3, 4, 6);
    scene.add(key);
    const rim1 = new THREE.PointLight(col, 0, 14, 2);
    scene.add(rim1);
    const rim2 = new THREE.PointLight(0xffffff, 0, 14, 2);
    scene.add(rim2);

    const glow = canvasTex(128, (g, s) => {
      const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      r.addColorStop(0, 'rgba(255,255,255,1)');
      r.addColorStop(0.25, 'rgba(255,255,255,.55)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, s, s);
    });
    glow.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const raysTex = canvasTex(256, (g, s) => {
      g.translate(s / 2, s / 2);
      const n = 22;
      for (let i = 0; i < n; i++) {
        g.beginPath();
        g.moveTo(0, 0);
        g.arc(
          0,
          0,
          s / 2,
          (i / n) * Math.PI * 2,
          (i / n) * Math.PI * 2 + (Math.PI / n) * 0.9
        );
        g.closePath();
        g.fillStyle = '#fff';
        g.fill();
      }
      g.globalCompositeOperation = 'destination-in';
      const r = g.createRadialGradient(0, 0, 0, 0, 0, s / 2);
      r.addColorStop(0, 'rgba(255,255,255,.9)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r;
      g.fillRect(-s / 2, -s / 2, s, s);
    });
    raysTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const additive = (extra: THREE.MeshBasicMaterialParameters) =>
      new THREE.MeshBasicMaterial({
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        ...extra,
      });

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glow,
        color: col,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        transparent: true,
        opacity: 0,
      })
    );
    halo.position.set(0, BASEY, -0.8);
    scene.add(halo);

    const rays = new THREE.Mesh(
      new THREE.PlaneGeometry(15, 15),
      additive({ map: raysTex, color: col, opacity: 0 })
    );
    rays.position.set(0, BASEY, -1.5);
    scene.add(rays);

    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(5.5, 64),
      additive({ map: glow, color: col, opacity: 0 })
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = -2.15;
    scene.add(pool);

    const ringGeo = new THREE.RingGeometry(0.92, 1, 128);
    const waves = [
      { flat: true, d: 0, dur: 1.5, s0: 0.3, s1: 11, o: 0.9 },
      { flat: true, d: 0.18, dur: 1.7, s0: 0.3, s1: 14, o: 0.5 },
      { flat: false, d: 0, dur: 0.9, s0: 0.2, s1: 9, o: 0.8 },
    ].map((w) => {
      const mesh = new THREE.Mesh(
        ringGeo,
        additive({ color: hot, opacity: 0, side: THREE.DoubleSide })
      );
      if (w.flat) {
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = -2.12;
      } else {
        mesh.position.set(0, BASEY, 0.2);
      }
      mesh.visible = false;
      scene.add(mesh);
      return { ...w, mesh };
    });

    const coreW = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glow,
        color: 0xffffff,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        transparent: true,
      })
    );
    const coreC = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glow,
        color: hot,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        transparent: true,
      })
    );
    coreW.position.set(0, BASEY, 0);
    coreC.position.set(0, BASEY, 0);
    scene.add(coreC, coreW);

    const COUNT = reduce ? 0 : 1800;
    const pos = new Float32Array(COUNT * 3);
    const clr = new Float32Array(COUNT * 3);
    const P = Array.from({ length: COUNT }, () => {
      const white = Math.random() < 0.3;
      return {
        a: rnd(0, Math.PI * 2),
        r0: rnd(3.5, 9.5),
        h0: rnd(-2.5, 2.5),
        spin: rnd(1.5, 4) * (Math.random() < 0.5 ? -1 : 1),
        t0: rnd(0, 0.6),
        dur: rnd(0.9, 1.15),
        vx: 0,
        vy: 0,
        vz: 0,
        life: rnd(1.2, 3),
        bright: rnd(0.5, 1.5),
        tr: white ? 1 : hot.r,
        tg: white ? 1 : hot.g,
        tb: white ? 1 : hot.b,
      };
    });
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(clr, 3));
    const points = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        size: 0.11,
        map: glow,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
    );
    points.frustumCulled = false;
    scene.add(points);

    const DUST = 240;
    const dPos = new Float32Array(DUST * 3);
    const dClr = new Float32Array(DUST * 3);
    for (let i = 0; i < DUST; i++) {
      dPos.set([rnd(-6, 6), rnd(-2.2, 4), rnd(-3, 2)], i * 3);
      const v = rnd(0.2, 0.6);
      dClr.set([hot.r * v, hot.g * v, hot.b * v], i * 3);
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    dGeo.setAttribute('color', new THREE.BufferAttribute(dClr, 3));
    const dust = new THREE.Points(
      dGeo,
      new THREE.PointsMaterial({
        size: 0.05,
        map: glow,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        opacity: 0,
      })
    );
    dust.frustumCulled = false;
    scene.add(dust);

    const badgeGrp = new THREE.Group();
    badgeGrp.visible = false;
    scene.add(badgeGrp);

    const orbit = new THREE.Group();
    badgeGrp.add(orbit);
    const orbitRings = [
      [1.8, 0.4, 0.2],
      [2.15, 1.1, -0.5],
      [2.55, -0.3, 0.9],
    ].map(([r, rx, ry]) => {
      const mesh = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.011, 12, 180),
        additive({ color: hot, opacity: 0.55 })
      );
      mesh.rotation.set(rx, ry, 0);
      orbit.add(mesh);
      return mesh;
    });
    const slabGeo = new THREE.PlaneGeometry(1, 1);

    new THREE.TextureLoader().load(
      src,
      (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
        const PW = 3.7;
        const PH = PW * (tex.image.height / tex.image.width);
        const T = 0.32;
        const N = reduce ? 6 : 18;
        for (let i = 0; i < N; i++) {
          const k = i / (N - 1);
          const mat = new THREE.MeshStandardMaterial({
            map: tex,
            emissiveMap: tex,
            emissive: 0xffffff,
            emissiveIntensity: 0.02 + 0.08 * k * k,
            metalness: 0.3,
            roughness: 0.55,
            envMapIntensity: 0.45,
            side: THREE.DoubleSide,
            alphaTest: 0.5,
            alphaToCoverage: !isSoftwareGl,
          });
          mat.color.setScalar(0.26 + 0.74 * Math.pow(k, 1.5));
          const layer = new THREE.Mesh(slabGeo, mat);
          layer.scale.set(PW, PH, 1);
          layer.position.z = -T / 2 + k * T;
          badgeGrp.add(layer);
        }
        if (!isSoftwareGl) {
          renderer.compile(scene, camera);
        }
        built = true;
      },
      undefined,
      () => {
        root.classList.add('go');
      }
    );

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            pollTimer = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            pollTimer = window.setTimeout(cb, 80);
          }
        };
        pollTimer = window.setTimeout(poll, 5);
      } else {
        pollTimer = window.setTimeout(cb, 80);
      }
    };

    const scheduleNext = () => {
      if (disposed) return;
      if (isSoftwareGl) {
        afterDraw(() => {
          if (!disposed) frame(performance.now());
        });
      } else {
        raf = requestAnimationFrame(frame);
      }
    };

    const tilt = { x: 0, y: 0 };
    const frame = (now: number) => {
      if (disposed) return;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!built) {
        renderer.render(scene, camera);
        scheduleNext();
        return;
      }
      if (start === null) start = now;
      const t = reduce ? 6 : (now - start) / 1000;
      const tau = t - TI;
      const after = tau >= 0;

      if (after && !burst) {
        burst = true;
        for (const p of P) {
          const u = rnd(-1, 1);
          const ph = rnd(0, Math.PI * 2);
          const s = Math.sqrt(1 - u * u);
          const sp = 1.5 + Math.pow(Math.random(), 1.6) * 8;
          p.vx = s * Math.cos(ph) * sp;
          p.vy = u * sp * 0.9 + 1;
          p.vz = s * Math.sin(ph) * sp;
        }
      }
      if (!goDone && t >= TI + 0.35) {
        goDone = true;
        root.classList.add('go');
      }

      const fit = Math.max(
        1,
        4.4 / (2 * Math.tan((baseFov * Math.PI) / 360) * camera.aspect) / 7.4
      );
      const zBase =
        t < TI ? 11 - 3.4 * eo3(t / TI) : 7.6 - 0.4 * eo3(clamp(tau / 1.6));
      const sh = after ? 0.09 * Math.pow(1 - clamp(tau / 0.7), 2) * m : 0;
      const drift = after
        ? Math.sin(t * 0.4) * 0.3 * eo3(clamp(tau / 1.5)) * m
        : 0;
      camera.position.set(
        Math.sin(t * 53) * sh + drift,
        0.9 + Math.sin(t * 47 + 1) * sh,
        zBase * fit
      );
      camera.lookAt(0, 0.35, 0);
      camera.fov =
        baseFov + (after ? 4 * Math.pow(1 - clamp(tau / 0.5), 2) : 0);
      camera.updateProjectionMatrix();

      if (!after) {
        const g = Math.pow(clamp(t / TI), 3);
        coreW.scale.setScalar(0.2 + 1.6 * g + 0.08 * Math.sin(t * 40) * g);
        coreC.scale.setScalar(1 + 5 * g);
        const coreOp = 0.3 + 0.7 * g;
        coreW.material.opacity = coreOp;
        coreC.material.opacity = coreOp;
      } else {
        const q = clamp(tau / 0.35);
        coreW.scale.setScalar(1.8 + 12 * eo3(q));
        coreC.scale.setScalar(6 + 14 * eo3(q));
        coreW.material.opacity = 1 - q;
        coreC.material.opacity = 1 - q;
      }

      for (let i = 0; i < COUNT; i++) {
        const p = P[i];
        let x = 0;
        let y = 0;
        let z = 0;
        let k = 0;
        if (!after) {
          const q = clamp((t - p.t0) / p.dur);
          if (q > 0 && q < 1) {
            const e = q * q * q;
            const r = p.r0 * (1 - e);
            const ang = p.a + p.spin * q;
            x = Math.cos(ang) * r;
            z = Math.sin(ang) * r * 0.9;
            y = BASEY + p.h0 * (1 - e) * 0.8;
            k = 0.25 + 1.1 * q;
          }
        } else if (tau < p.life) {
          const kk = 1.5;
          const s = (1 - Math.exp(-kk * tau)) / kk;
          x = p.vx * s;
          y = BASEY + p.vy * s - 0.9 * tau * tau;
          z = p.vz * s;
          k =
            Math.pow(1 - tau / p.life, 1.5) *
            p.bright *
            (0.7 + 0.3 * Math.sin(tau * 25 + i));
        }
        const j = i * 3;
        pos[j] = x;
        pos[j + 1] = y;
        pos[j + 2] = z;
        clr[j] = p.tr * k;
        clr[j + 1] = p.tg * k;
        clr[j + 2] = p.tb * k;
      }
      pGeo.attributes.position.needsUpdate = true;
      pGeo.attributes.color.needsUpdate = true;
      for (let i = 0; i < DUST; i++) {
        const j = i * 3 + 1;
        dPos[j] += dt * 0.12 * (0.5 + (i % 5) * 0.2);
        if (dPos[j] > 4) dPos[j] = -2.2;
      }
      dGeo.attributes.position.needsUpdate = true;
      dust.material.opacity = clamp(t) * 0.8;

      for (const w of waves) {
        const q = clamp((tau - w.d) / w.dur);
        w.mesh.visible = after && q > 0 && q < 1;
        if (w.mesh.visible) {
          w.mesh.scale.setScalar(w.s0 + (w.s1 - w.s0) * eoExpo(q));
          (w.mesh.material as THREE.MeshBasicMaterial).opacity =
            (1 - q) * (1 - q) * w.o;
        }
      }

      const glowIn = after ? eo3(clamp(tau / 0.8)) : 0;
      halo.material.opacity = glowIn * 0.26;
      halo.scale.setScalar(8.2 + 0.5 * Math.sin(t * 1.6) * m);
      (rays.material as THREE.MeshBasicMaterial).opacity = glowIn * 0.22;
      rays.rotation.z = t * 0.12 * m;
      (pool.material as THREE.MeshBasicMaterial).opacity =
        glowIn * (0.4 + 0.08 * Math.sin(t * 2) * m);

      badgeGrp.visible = after;
      if (after) {
        const sc = Math.max(0.0001, eoBack(clamp(tau / 0.9)));
        const idle = eo3(clamp((tau - 1.2) / 1.2)) * m;
        tilt.x = damp(tilt.x, pointer.current.y, 6, dt) * m;
        tilt.y = damp(tilt.y, pointer.current.x, 6, dt) * m;
        badgeGrp.scale.setScalar(sc);
        badgeGrp.position.y =
          BASEY -
          0.6 * (1 - eo3(clamp(tau / 0.8))) +
          Math.sin(tau * 1.4) * 0.08 * idle;
        badgeGrp.rotation.set(
          Math.sin(tau * 0.9 + 1) * 0.06 * idle + tilt.x * 0.35,
          (1 - eoExpo(clamp(tau / 1.6))) * Math.PI * 4 * m +
            Math.sin(tau * 0.7) * 0.28 * idle +
            tilt.y * 0.5,
          -0.5 * (1 - eo3(clamp(tau / 1.2))) * m
        );
        const oq = eoBack(clamp((tau - 0.2) / 0.9));
        const orb = Math.max(0.0001, oq);
        orbit.scale.setScalar(orb);
        orbitRings[0].rotation.x = 0.4 + tau * 0.6 * m;
        orbitRings[1].rotation.y = -0.5 - tau * 0.5 * m;
        orbitRings[2].rotation.z = tau * 0.4 * m;
        const li = eo3(clamp((tau + 0.2) / 0.6));
        rim1.intensity = 12 * li;
        rim2.intensity = 7 * li;
        rim1.position.set(
          Math.cos(t * 0.9) * 4,
          1.2 + Math.sin(t * 0.6) * 1.5,
          2.5 + Math.sin(t * 0.9) * 2
        );
        rim2.position.set(
          -Math.cos(t * 0.9) * 4,
          0.2 + Math.cos(t * 0.7) * 1.5,
          2.5 - Math.sin(t * 0.9) * 2
        );
      }

      if (flashRef.current) {
        flashRef.current.style.opacity = after
          ? String(0.45 * Math.pow(1 - clamp(tau / 0.35), 2))
          : '0';
      }
      bloom.strength = after
        ? 0.2 + 0.55 * Math.pow(1 - clamp(tau / 0.55), 2)
        : 0.22 + 0.3 * Math.pow(clamp(t / TI), 2);

      if (useBloom && tau > 1 && dt > 1 / 38 && ++slowFrames > 40) {
        useBloom = false;
        renderer.setPixelRatio(Math.min(dpr, 1.25));
        resize();
      }

      if (useBloom) composer.render(dt);
      else renderer.render(scene, camera);

      scheduleNext();
    };

    if (isSoftwareGl) {
      frame(performance.now());
    } else {
      raf = requestAnimationFrame(frame);
    }
    if (reduce) root.classList.add('go');

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(pollTimer);
      window.removeEventListener('resize', resize);
      scene.traverse((o) => {
        const meshObj = o as THREE.Mesh;
        meshObj.geometry?.dispose?.();
        const mats = Array.isArray(meshObj.material)
          ? meshObj.material
          : meshObj.material
          ? [meshObj.material]
          : [];
        mats.forEach((mt) => {
          const std = mt as THREE.MeshStandardMaterial;
          std.map?.dispose?.();
          mt.dispose?.();
        });
      });
      [glow, raysTex, envTex].forEach((t) => t.dispose());
      pmrem.dispose();
      composer.dispose?.();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [show, src, accent]);

  if (!show) return null;

  return (
    <div
      className="b3"
      ref={rootRef}
      style={{ '--c': accent } as React.CSSProperties}
      role="dialog"
      aria-modal="true"
      aria-label={`Rank unlocked: ${title}`}
      onClick={onClose}
      onPointerMove={(e) => {
        pointer.current.x = e.clientX / window.innerWidth - 0.5;
        pointer.current.y = e.clientY / window.innerHeight - 0.5;
      }}
    >
      <style>{B3_CSS}</style>
      <div className="b3-gl" ref={mountRef} />
      <div className="b3-flash" ref={flashRef} />
      <div className="b3-text" onClick={(e) => e.stopPropagation()}>
        <p className="b3-label">Rank unlocked</p>
        <h2 className="b3-title">{title}</h2>
        {description && <p className="b3-desc">{description}</p>}
        <button type="button" className="b3-btn" onClick={onClose} autoFocus>
          Continue
        </button>
      </div>
    </div>
  );
}

const B3_CSS = `
.b3{position:fixed;inset:0;z-index:70;background:#05060f;touch-action:none;overflow:hidden;animation:b3-fade 300ms ease-out backwards}
.b3-gl{position:absolute;inset:0}
.b3-flash{position:absolute;inset:0;opacity:0;pointer-events:none;
  background:radial-gradient(circle at 50% 42%,#fff 0%,color-mix(in srgb,var(--c) 60%,#fff) 40%,transparent 80%)}
.b3-text{position:absolute;left:0;right:0;bottom:max(5vh,28px);padding:0 24px;display:flex;flex-direction:column;align-items:center;
  text-align:center;color:#fff;font-family:"Avenir Next","Segoe UI",system-ui,sans-serif}
.b3-text > *{opacity:0;transform:translateY(18px);filter:blur(6px);
  transition:opacity .7s cubic-bezier(.2,.9,.2,1),transform .7s cubic-bezier(.2,.9,.2,1),filter .7s cubic-bezier(.2,.9,.2,1)}
.go .b3-text > *{opacity:1;transform:none;filter:none}
.go .b3-title{transition-delay:.12s}.go .b3-desc{transition-delay:.3s}.go .b3-btn{transition-delay:.45s}
.b3-label{margin:0 0 4px;font-size:15px;font-weight:600;color:var(--c)}
.b3-title{margin:0 0 6px;font-size:clamp(34px,9vw,52px);font-weight:800;line-height:1.1;
  text-shadow:0 0 28px color-mix(in srgb,var(--c) 75%,transparent)}
.b3-desc{margin:0 0 20px;max-width:28ch;font-size:16px;line-height:1.5;color:#cfd3ee}
.b3-btn{border:0;border-radius:999px;padding:13px 32px;font:700 16px system-ui,sans-serif;cursor:pointer;background:var(--c);color:#10121f;
  box-shadow:0 0 28px color-mix(in srgb,var(--c) 60%,transparent)}
.b3-btn:focus-visible{outline:3px solid #fff;outline-offset:3px}
@keyframes b3-fade{from{opacity:0}}
@media (prefers-reduced-motion:reduce){.b3,.b3 *{animation:none !important;transition:none !important}}
`;
