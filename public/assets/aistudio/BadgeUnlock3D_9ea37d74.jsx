import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/*
  BadgeUnlock3D — real 3D badge reveal (Three.js, needs three r155 or newer).

  Your badge PNG becomes a thick, metal-lit slab (stacked layers give real depth
  from every angle). Sequence:
  0–1.7s   1800 energy particles spiral into a charging core while the camera dollies in
  1.7s     impact: flash + bloom spike, 3 shockwaves, particle burst, camera shake;
           the badge spins in from nothing with a springy overshoot
  2.1s+    orbiting rings, light rays, rim lights circling the badge so its edges
           catch light; the badge floats and tilts with finger/mouse (damped)
  Frame-rate adaptive: if the device struggles, bloom is dropped automatically.

  <BadgeUnlock3D show={show} onClose={() => setShow(false)}
    badge={{ src: "/badges/master.png", title: "Master", description: "You mastered it all.", accent: "#FFD36B" }} />
  accent must be a 6-digit hex color.
*/

const TI = 1.7; // impact time (s)
const BASEY = 0.55;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const eo3 = (x) => 1 - Math.pow(1 - x, 3);
const eoExpo = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
const eoBack = (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const rnd = (a, b) => a + Math.random() * (b - a);

function canvasTex(size, draw) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export default function BadgeUnlock3D({ show, onClose, badge = {} }) {
  const { src, title = "Badge unlocked", description = "", accent = "#FFD36B" } = badge;
  const rootRef = useRef(null), mountRef = useRef(null), flashRef = useRef(null);
  const pointer = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (!show) return;
    const onKey = (e) => e.key === "Escape" && onClose?.();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [show, onClose]);

  useEffect(() => {
    if (!show || !src) return;
    const host = mountRef.current, root = rootRef.current;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const m = reduce ? 0 : 1; // motion multiplier
    const col = new THREE.Color(accent);
    const hot = col.clone().multiplyScalar(1.7); // >1 so bloom picks it up
    const dpr = Math.min(devicePixelRatio || 1, 1.75);
    let raf = 0, disposed = false, built = false, start = null, last = performance.now();
    let useBloom = true, slowFrames = 0, burst = false, goDone = false;

    /* renderer, scene, camera, post */
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(dpr);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.style.display = "block";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05060f);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);

    const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.7, 0.82);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    let baseFov = 32;
    const resize = () => {
      const w = host.clientWidth, h = host.clientHeight;
      renderer.setSize(w, h);
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
      camera.aspect = w / h;
      baseFov = camera.aspect < 0.9 ? 48 : 32;
    };
    resize();
    addEventListener("resize", resize);

    /* lights */
    scene.add(new THREE.AmbientLight(0x8890ff, 0.25));
    const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(3, 4, 6); scene.add(key);
    const rim1 = new THREE.PointLight(col, 0, 14, 2); scene.add(rim1);
    const rim2 = new THREE.PointLight(0xffffff, 0, 14, 2); scene.add(rim2);

    /* shared textures */
    const glow = canvasTex(128, (g, s) => {
      const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.25, "rgba(255,255,255,.55)"); r.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = r; g.fillRect(0, 0, s, s);
    });
    const raysTex = canvasTex(256, (g, s) => {
      g.translate(s / 2, s / 2);
      const n = 22;
      for (let i = 0; i < n; i++) {
        g.beginPath(); g.moveTo(0, 0);
        g.arc(0, 0, s / 2, (i / n) * Math.PI * 2, (i / n) * Math.PI * 2 + (Math.PI / n) * 0.9);
        g.closePath(); g.fillStyle = "#fff"; g.fill();
      }
      g.globalCompositeOperation = "destination-in";
      const r = g.createRadialGradient(0, 0, 0, 0, 0, s / 2);
      r.addColorStop(0, "rgba(255,255,255,.9)"); r.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = r; g.fillRect(-s / 2, -s / 2, s, s);
    });
    const additive = (extra) => new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, ...extra });

    /* backdrop: glow, light rays, floor pool, shockwaves */
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: col, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true, opacity: 0 }));
    halo.position.set(0, BASEY, -0.8); scene.add(halo);
    const rays = new THREE.Mesh(new THREE.PlaneGeometry(15, 15), additive({ map: raysTex, color: col, opacity: 0 }));
    rays.position.set(0, BASEY, -1.5); scene.add(rays);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(5.5, 64), additive({ map: glow, color: col, opacity: 0 }));
    pool.rotation.x = -Math.PI / 2; pool.position.y = -2.15; scene.add(pool);

    const ringGeo = new THREE.RingGeometry(0.92, 1, 128);
    const waves = [
      { flat: true, d: 0, dur: 1.5, s0: 0.3, s1: 11, o: 0.9 },
      { flat: true, d: 0.18, dur: 1.7, s0: 0.3, s1: 14, o: 0.5 },
      { flat: false, d: 0, dur: 0.9, s0: 0.2, s1: 9, o: 0.8 },
    ].map((w) => {
      const mesh = new THREE.Mesh(ringGeo, additive({ color: hot, opacity: 0, side: THREE.DoubleSide }));
      if (w.flat) { mesh.rotation.x = -Math.PI / 2; mesh.position.y = -2.12; } else mesh.position.set(0, BASEY, 0.2);
      mesh.visible = false; scene.add(mesh); return { ...w, mesh };
    });

    /* energy core */
    const coreW = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }));
    const coreC = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: hot, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }));
    coreW.position.set(0, BASEY, 0); coreC.position.set(0, BASEY, 0); scene.add(coreC, coreW);

    /* particles: vortex in -> burst out */
    const COUNT = reduce ? 0 : 1800;
    const pos = new Float32Array(COUNT * 3), clr = new Float32Array(COUNT * 3);
    const P = Array.from({ length: COUNT }, () => {
      const white = Math.random() < 0.3;
      return {
        a: rnd(0, Math.PI * 2), r0: rnd(3.5, 9.5), h0: rnd(-2.5, 2.5), spin: rnd(1.5, 4) * (Math.random() < 0.5 ? -1 : 1),
        t0: rnd(0, 0.6), dur: rnd(0.9, 1.15), vx: 0, vy: 0, vz: 0, life: rnd(1.2, 3), bright: rnd(0.5, 1.5),
        tr: white ? 1 : hot.r, tg: white ? 1 : hot.g, tb: white ? 1 : hot.b,
      };
    });
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    pGeo.setAttribute("color", new THREE.BufferAttribute(clr, 3));
    const points = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.11, map: glow, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    points.frustumCulled = false; scene.add(points);

    const DUST = 240, dPos = new Float32Array(DUST * 3), dClr = new Float32Array(DUST * 3);
    for (let i = 0; i < DUST; i++) {
      dPos.set([rnd(-6, 6), rnd(-2.2, 4), rnd(-3, 2)], i * 3);
      const v = rnd(0.2, 0.6); dClr.set([hot.r * v, hot.g * v, hot.b * v], i * 3);
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute("position", new THREE.BufferAttribute(dPos, 3));
    dGeo.setAttribute("color", new THREE.BufferAttribute(dClr, 3));
    const dust = new THREE.Points(dGeo, new THREE.PointsMaterial({ size: 0.05, map: glow, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0 }));
    dust.frustumCulled = false; scene.add(dust);

    /* the badge: stacked PBR layers = a solid slab */
    const badgeGrp = new THREE.Group(); badgeGrp.visible = false; scene.add(badgeGrp);
    const orbit = new THREE.Group(); badgeGrp.add(orbit);
    const orbitRings = [[1.8, 0.4, 0.2], [2.15, 1.1, -0.5], [2.55, -0.3, 0.9]].map(([r, rx, ry]) => {
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 12, 180), additive({ color: hot, opacity: 0.85 }));
      mesh.rotation.set(rx, ry, 0); orbit.add(mesh); return mesh;
    });
    const slabGeo = new THREE.PlaneGeometry(1, 1);

    new THREE.TextureLoader().load(
      src,
      (tex) => {
        if (disposed) { tex.dispose(); return; }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
        const PW = 3.7, PH = PW * (tex.image.height / tex.image.width), T = 0.32, N = reduce ? 6 : 18;
        for (let i = 0; i < N; i++) {
          const k = i / (N - 1); // 0 = back, 1 = front
          const mat = new THREE.MeshStandardMaterial({
            map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.05 + 0.5 * k * k,
            metalness: 0.5, roughness: 0.4, envMapIntensity: 0.9, side: THREE.DoubleSide,
            alphaTest: 0.5, alphaToCoverage: true,
          });
          mat.color.setScalar(0.22 + 0.78 * Math.pow(k, 1.6)); // darker toward the back = edge depth
          const layer = new THREE.Mesh(slabGeo, mat);
          layer.scale.set(PW, PH, 1); layer.position.z = -T / 2 + k * T;
          badgeGrp.add(layer);
        }
        built = true;
      },
      undefined,
      () => { console.error("BadgeUnlock3D: could not load", src); root.classList.add("go"); }
    );

    /* main loop */
    const tilt = { x: 0, y: 0 };
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000, 0.05); last = now;
      if (!built) { renderer.render(scene, camera); return; }
      if (start === null) start = now;
      const t = reduce ? 6 : (now - start) / 1000;
      const tau = t - TI; // seconds since impact
      const after = tau >= 0;

      if (after && !burst) {
        burst = true;
        for (const p of P) {
          const u = rnd(-1, 1), ph = rnd(0, Math.PI * 2), s = Math.sqrt(1 - u * u), sp = 1.5 + Math.pow(Math.random(), 1.6) * 8;
          p.vx = s * Math.cos(ph) * sp; p.vy = u * sp * 0.9 + 1; p.vz = s * Math.sin(ph) * sp;
        }
      }
      if (!goDone && t >= TI + 0.35) { goDone = true; root.classList.add("go"); }

      /* camera: dolly in, impact kick, shake, slow parallax drift */
      const fit = Math.max(1, 4.4 / (2 * Math.tan((baseFov * Math.PI) / 360) * camera.aspect) / 7.4);
      const zBase = t < TI ? 11 - 3.4 * eo3(t / TI) : 7.6 - 0.4 * eo3(clamp(tau / 1.6));
      const sh = after ? 0.09 * Math.pow(1 - clamp(tau / 0.7), 2) * m : 0;
      const drift = after ? Math.sin(t * 0.4) * 0.3 * eo3(clamp(tau / 1.5)) * m : 0;
      camera.position.set(Math.sin(t * 53) * sh + drift, 0.9 + Math.sin(t * 47 + 1) * sh, zBase * fit);
      camera.lookAt(0, 0.35, 0);
      camera.fov = baseFov + (after ? 4 * Math.pow(1 - clamp(tau / 0.5), 2) : 0);
      camera.updateProjectionMatrix();

      /* energy core */
      if (!after) {
        const g = Math.pow(clamp(t / TI), 3);
        coreW.scale.setScalar(0.2 + 1.6 * g + 0.08 * Math.sin(t * 40) * g); coreC.scale.setScalar(1 + 5 * g);
        coreW.material.opacity = coreC.material.opacity = 0.3 + 0.7 * g;
      } else {
        const q = clamp(tau / 0.35);
        coreW.scale.setScalar(1.8 + 12 * eo3(q)); coreC.scale.setScalar(6 + 14 * eo3(q));
        coreW.material.opacity = coreC.material.opacity = 1 - q;
      }

      /* particles */
      for (let i = 0; i < COUNT; i++) {
        const p = P[i]; let x = 0, y = 0, z = 0, k = 0;
        if (!after) {
          const q = clamp((t - p.t0) / p.dur);
          if (q > 0 && q < 1) {
            const e = q * q * q, r = p.r0 * (1 - e), ang = p.a + p.spin * q;
            x = Math.cos(ang) * r; z = Math.sin(ang) * r * 0.9; y = BASEY + p.h0 * (1 - e) * 0.8; k = 0.25 + 1.1 * q;
          }
        } else if (tau < p.life) {
          const kk = 1.5, s = (1 - Math.exp(-kk * tau)) / kk;
          x = p.vx * s; y = BASEY + p.vy * s - 0.9 * tau * tau; z = p.vz * s;
          k = Math.pow(1 - tau / p.life, 1.5) * p.bright * (0.7 + 0.3 * Math.sin(tau * 25 + i));
        }
        const j = i * 3; pos[j] = x; pos[j + 1] = y; pos[j + 2] = z;
        clr[j] = p.tr * k; clr[j + 1] = p.tg * k; clr[j + 2] = p.tb * k;
      }
      pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
      for (let i = 0; i < DUST; i++) { const j = i * 3 + 1; dPos[j] += dt * 0.12 * (0.5 + (i % 5) * 0.2); if (dPos[j] > 4) dPos[j] = -2.2; }
      dGeo.attributes.position.needsUpdate = true;
      dust.material.opacity = clamp(t) * 0.8;

      /* shockwaves */
      for (const w of waves) {
        const q = clamp((tau - w.d) / w.dur);
        w.mesh.visible = after && q > 0 && q < 1;
        if (w.mesh.visible) {
          w.mesh.scale.setScalar(w.s0 + (w.s1 - w.s0) * eoExpo(q));
          w.mesh.material.opacity = (1 - q) * (1 - q) * w.o;
        }
      }

      /* backdrop glow */
      const glowIn = after ? eo3(clamp(tau / 0.8)) : 0;
      halo.material.opacity = glowIn * 0.55; halo.scale.setScalar(9 + 0.6 * Math.sin(t * 1.6) * m);
      rays.material.opacity = glowIn * 0.5; rays.rotation.z = t * 0.12 * m;
      pool.material.opacity = glowIn * (0.55 + 0.1 * Math.sin(t * 2) * m);

      /* the badge itself */
      badgeGrp.visible = after;
      if (after) {
        const sc = Math.max(0.0001, eoBack(clamp(tau / 0.9)));
        const idle = eo3(clamp((tau - 1.2) / 1.2)) * m;
        tilt.x = damp(tilt.x, pointer.current.y, 6, dt) * m; tilt.y = damp(tilt.y, pointer.current.x, 6, dt) * m;
        badgeGrp.scale.setScalar(sc);
        badgeGrp.position.y = BASEY - 0.6 * (1 - eo3(clamp(tau / 0.8))) + Math.sin(tau * 1.4) * 0.08 * idle;
        badgeGrp.rotation.set(
          Math.sin(tau * 0.9 + 1) * 0.06 * idle + tilt.x * 0.35,
          (1 - eoExpo(clamp(tau / 1.6))) * Math.PI * 4 * m + Math.sin(tau * 0.7) * 0.28 * idle + tilt.y * 0.5,
          -0.5 * (1 - eo3(clamp(tau / 1.2))) * m
        );
        const oq = eoBack(clamp((tau - 0.2) / 0.9)), orb = Math.max(0.0001, oq);
        orbit.scale.setScalar(orb);
        orbitRings[0].rotation.x = 0.4 + tau * 0.6 * m; orbitRings[1].rotation.y = -0.5 - tau * 0.5 * m; orbitRings[2].rotation.z = tau * 0.4 * m;
        const li = eo3(clamp((tau + 0.2) / 0.6));
        rim1.intensity = 45 * li; rim2.intensity = 25 * li;
        rim1.position.set(Math.cos(t * 0.9) * 4, 1.2 + Math.sin(t * 0.6) * 1.5, 2.5 + Math.sin(t * 0.9) * 2);
        rim2.position.set(-Math.cos(t * 0.9) * 4, 0.2 + Math.cos(t * 0.7) * 1.5, 2.5 - Math.sin(t * 0.9) * 2);
      }

      /* flash + bloom */
      if (flashRef.current) flashRef.current.style.opacity = after ? 0.9 * Math.pow(1 - clamp(tau / 0.55), 2) : 0;
      bloom.strength = after ? 0.5 + 1.8 * Math.pow(1 - clamp(tau / 0.9), 2) : 0.5 + 0.6 * Math.pow(clamp(t / TI), 2);

      /* adaptive quality */
      if (useBloom && tau > 1 && dt > 1 / 38 && ++slowFrames > 40) {
        useBloom = false; renderer.setPixelRatio(Math.min(dpr, 1.25)); resize();
      }
      if (useBloom) composer.render(dt); else renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(frame);
    if (reduce) root.classList.add("go");

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      removeEventListener("resize", resize);
      scene.traverse((o) => {
        o.geometry?.dispose?.();
        [].concat(o.material || []).forEach((mt) => mt.dispose?.());
      });
      [glow, raysTex, envTex].forEach((t) => t.dispose());
      pmrem.dispose(); composer.dispose?.(); renderer.dispose();
      renderer.domElement.remove();
    };
  }, [show, src, accent]);

  if (!show) return null;

  return (
    <div className="b3" ref={rootRef} style={{ "--c": accent }} role="dialog" aria-modal="true"
      aria-label={`Badge unlocked: ${title}`} onClick={onClose}
      onPointerMove={(e) => { pointer.current.x = e.clientX / innerWidth - 0.5; pointer.current.y = e.clientY / innerHeight - 0.5; }}>
      <style>{CSS}</style>
      <div className="b3-gl" ref={mountRef} />
      <div className="b3-flash" ref={flashRef} />
      <div className="b3-text" onClick={(e) => e.stopPropagation()}>
        <p className="b3-label">Badge unlocked</p>
        <h2 className="b3-title">{title}</h2>
        {description && <p className="b3-desc">{description}</p>}
        <button className="b3-btn" onClick={onClose} autoFocus>Continue</button>
      </div>
    </div>
  );
}

/* Preview all badges — remove once wired into your app */
const BADGES = [
  ["Awakening", "awakening", "#3DDC97", "Your journey begins."], ["Warrior", "warrior", "#4DB8FF", "You fight through every challenge."],
  ["Elite", "elite", "#9FE3FF", "Few reach this level."], ["Celestial", "celestial", "#B67CFF", "Written in the stars."],
  ["Conqueror", "conqueror", "#FFC94D", "Nothing stands in your way."], ["Dominator", "dominator", "#FF4D4D", "Total control."],
  ["Master", "master", "#FFD36B", "You have mastered it all."], ["Titan", "titan", "#A56BFF", "Unmatched strength."],
  ["Minimalist", "minimalist", "#34D399", "Simple. Sharp. Precise."], ["Champion", "champion", "#FFC94D", "Victory is yours."],
];
export function BadgeUnlock3DDemo() {
  const [pick, setPick] = useState(null);
  return (
    <div style={{ padding: 24, display: "flex", flexWrap: "wrap", gap: 8 }}>
      {BADGES.map((b, i) => <button key={b[1]} onClick={() => setPick(i)}>{b[0]}</button>)}
      <BadgeUnlock3D show={pick !== null} onClose={() => setPick(null)}
        badge={pick !== null ? { src: `/badges/${BADGES[pick][1]}.png`, title: BADGES[pick][0], accent: BADGES[pick][2], description: BADGES[pick][3] } : {}} />
    </div>
  );
}

const CSS = `
.b3{position:fixed;inset:0;z-index:1000;background:#05060f;touch-action:none;overflow:hidden;animation:b3-fade 300ms ease-out backwards}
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
