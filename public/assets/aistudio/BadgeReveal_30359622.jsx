import { useEffect, useRef, useState } from "react";

/*
  BadgeReveal — cinematic badge unlock using your own badge PNGs.
  0.0–1.4s  energy particles spiral into a charging core, screen rumbles
  1.4s      flash + shockwaves + spark burst, badge spins in (3D)
  1.9s+     title rises letter by letter, rotating light rays, shine sweeps
            across the badge shape, badge floats and tilts with finger/mouse

  <BadgeReveal show={show} onClose={() => setShow(false)}
    badge={{ src: "/badges/master.png", title: "Master", description: "Finished all levels.", accent: "#FFD36B" }} />
  accent must be a 6-digit hex color.
*/

export default function BadgeReveal({ show, onClose, badge = {} }) {
  const { src, title = "Badge unlocked", description = "", accent = "#FFD36B" } = badge;
  const canvasRef = useRef(null);
  const stageRef = useRef(null);
  const tiltRef = useRef(null);

  useEffect(() => {
    if (!show) return;
    const onKey = (e) => e.key === "Escape" && onClose?.();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [show, onClose]);

  /* particle engine: charge-in -> burst -> rising embers */
  useEffect(() => {
    if (!show || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const cv = canvasRef.current, ctx = cv.getContext("2d");
    const dpr = Math.min(devicePixelRatio || 1, 2);
    let W, H, cx, cy, raf, t = 0, last = performance.now(), burst = false, emberT = 0;
    const R = (a, b) => a + Math.random() * (b - a);
    const resize = () => {
      W = innerWidth; H = innerHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      const r = stageRef.current.getBoundingClientRect();
      cx = r.left + r.width / 2; cy = r.top + r.height / 2;
    };
    const sprite = (c) => {
      const s = document.createElement("canvas"); s.width = s.height = 64;
      const g = s.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.2, c); gr.addColorStop(1, c + "00");
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return s;
    };
    resize(); addEventListener("resize", resize);
    const sa = sprite(accent), sw = sprite("#ffffff"), ps = [];
    const far = Math.max(W, H);
    for (let i = 0; i < 170; i++)
      ps.push({ k: 0, a: R(0, 6.28), r0: R(far * 0.25, far * 0.6), spin: R(1.5, 3.5) * (Math.random() < 0.5 ? -1 : 1),
        t0: R(0, 0.5), dur: R(0.6, 0.9), s: R(5, 13), w: Math.random() < 0.3 });

    const loop = (now) => {
      const dt = Math.min((now - last) / 1000, 0.05); last = now; t += dt;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = "lighter";
      if (!burst && t >= 1.4) {
        burst = true;
        for (let i = 0; i < 220; i++) {
          const a = R(0, 6.28), v = R(120, 720);
          ps.push({ k: 1, x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, age: 0, life: R(0.8, 1.9), s: R(3, 11), w: Math.random() < 0.35 });
        }
      }
      if (t > 1.7) {
        emberT += dt;
        while (emberT > 0.06) {
          emberT -= 0.06;
          ps.push({ k: 2, x: cx + R(-W * 0.45, W * 0.45), y: cy + R(0, H * 0.4), vx: 0, vy: -R(25, 70), ph: R(0, 6), age: 0, life: R(2.5, 4.5), s: R(2, 6), w: false });
        }
      }
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i]; let x, y, al, s;
        if (p.k === 0) {
          const q = (t - p.t0) / p.dur;
          if (q >= 1) { ps.splice(i, 1); continue; }
          if (q < 0) continue;
          const r = p.r0 * (1 - q * q * q), ang = p.a + p.spin * q;
          x = cx + Math.cos(ang) * r; y = cy + Math.sin(ang) * r; al = 0.25 + 0.75 * q; s = p.s * (0.6 + q);
        } else {
          p.age += dt;
          if (p.age >= p.life) { ps.splice(i, 1); continue; }
          const u = p.age / p.life;
          if (p.k === 1) { p.vy += 380 * dt; const d = Math.pow(0.18, dt); p.vx *= d; p.vy *= d; }
          else p.vx = Math.sin(p.age * 2 + p.ph) * 22;
          p.x += p.vx * dt; p.y += p.vy * dt;
          x = p.x; y = p.y; al = (1 - u) * (p.k === 1 ? 1 : 0.55); s = p.s * (1 - u * 0.5);
        }
        ctx.globalAlpha = al; ctx.drawImage(p.w ? sw : sa, x - s, y - s, s * 2, s * 2);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", resize); };
  }, [show, accent]);

  if (!show) return null;

  const onMove = (e) => {
    const nx = e.clientX / innerWidth - 0.5, ny = e.clientY / innerHeight - 0.5;
    if (tiltRef.current) tiltRef.current.style.transform = `rotateY(${nx * 22}deg) rotateX(${-ny * 22}deg)`;
  };

  return (
    <div className="bh" style={{ "--c": accent }} role="dialog" aria-modal="true" aria-label={`Badge unlocked: ${title}`}
      onClick={onClose} onPointerMove={onMove}>
      <style>{CSS}</style>
      <canvas ref={canvasRef} className="bh-fx" />
      <div className="bh-flash" />

      <div className="bh-wrap" onClick={(e) => e.stopPropagation()}>
        <div className="bh-stage" ref={stageRef}>
          <div className="bh-rays" />
          <div className="bh-core" />
          <i className="bh-wave" /><i className="bh-wave bh-wave2" />
          <div className="bh-floor" />

          <div className="bh-tilt" ref={tiltRef}>
            <div className="bh-float">
              <div className="bh-card">
                <img src={src} alt="" draggable={false} />
                <div className="bh-shine" style={{ "--m": `url(${src})` }} />
              </div>
            </div>
          </div>
        </div>

        <p className="bh-label">Badge unlocked</p>
        <h2 className="bh-title" aria-label={title}>
          {[...title].map((ch, i) => (
            <span key={i} aria-hidden="true" style={{ "--i": i }}>{ch === " " ? "\u00A0" : ch}</span>
          ))}
        </h2>
        {description && <p className="bh-desc">{description}</p>}
        <button className="bh-btn" onClick={onClose} autoFocus>Continue</button>
      </div>
    </div>
  );
}

/* Preview all badges — remove once wired into your app */
const BADGES = [
  ["Awakening", "awakening", "#3DDC97", "Your journey begins."],
  ["Warrior", "warrior", "#4DB8FF", "You fight through every challenge."],
  ["Elite", "elite", "#9FE3FF", "Few reach this level."],
  ["Celestial", "celestial", "#B67CFF", "Written in the stars."],
  ["Conqueror", "conqueror", "#FFC94D", "Nothing stands in your way."],
  ["Dominator", "dominator", "#FF4D4D", "Total control."],
  ["Master", "master", "#FFD36B", "You have mastered it all."],
  ["Titan", "titan", "#A56BFF", "Unmatched strength."],
  ["Minimalist", "minimalist", "#34D399", "Simple. Sharp. Precise."],
  ["Champion", "champion", "#FFC94D", "Victory is yours."],
];
export function BadgeRevealDemo() {
  const [pick, setPick] = useState(null);
  return (
    <div style={{ padding: 24, display: "flex", flexWrap: "wrap", gap: 8 }}>
      {BADGES.map((b, i) => (
        <button key={b[1]} onClick={() => setPick(i)}>{b[0]}</button>
      ))}
      <BadgeReveal
        show={pick !== null}
        onClose={() => setPick(null)}
        badge={pick !== null ? { src: `/badges/${BADGES[pick][1]}.png`, title: BADGES[pick][0], accent: BADGES[pick][2], description: BADGES[pick][3] } : {}}
      />
    </div>
  );
}

const CSS = `
.bh{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:24px;overflow:hidden;
  background:radial-gradient(ellipse at 50% 42%,color-mix(in srgb,var(--c) 22%,#0a0c1c) 0%,#05060f 72%);
  animation:bh-fade 400ms ease-out backwards;perspective:1100px}
.bh-fx{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.bh-flash{position:absolute;inset:0;background:radial-gradient(circle at 50% 45%,#fff 0%,color-mix(in srgb,var(--c) 70%,#fff) 35%,transparent 75%);
  opacity:0;pointer-events:none;animation:bh-flash 700ms ease-out 1400ms backwards}
.bh-wrap{position:relative;display:flex;flex-direction:column;align-items:center;text-align:center;color:#fff;
  font-family:"Avenir Next","Segoe UI",system-ui,sans-serif}
.bh-stage{position:relative;width:min(62vw,290px);aspect-ratio:1;margin-bottom:56px;animation:bh-rumble 700ms linear 700ms backwards}

.bh-rays{position:absolute;left:50%;top:50%;width:230%;aspect-ratio:1;margin:-115% 0 0 -115%;border-radius:50%;
  background:repeating-conic-gradient(color-mix(in srgb,var(--c) 38%,transparent) 0 5deg,transparent 5deg 16deg);
  -webkit-mask:radial-gradient(circle,#000 0%,transparent 62%);mask:radial-gradient(circle,#000 0%,transparent 62%);
  animation:bh-spin 28s linear infinite,bh-fade 1200ms ease-out 1400ms backwards}
.bh-core{position:absolute;left:50%;top:50%;width:46%;aspect-ratio:1;margin:-23% 0 0 -23%;border-radius:50%;opacity:0;
  background:radial-gradient(circle,#fff 0%,var(--c) 30%,transparent 70%);
  animation:bh-charge 1400ms cubic-bezier(.5,0,.9,.5) backwards,bh-corefade 350ms ease-out 1400ms backwards}
.bh-wave{position:absolute;inset:6%;border-radius:50%;border:3px solid var(--c);opacity:0;box-shadow:0 0 30px var(--c),inset 0 0 30px var(--c);
  animation:bh-wave 1100ms cubic-bezier(.1,.7,.3,1) 1400ms backwards}
.bh-wave2{animation-delay:1560ms;border-width:1.5px}
.bh-floor{position:absolute;left:10%;right:10%;bottom:-14%;height:14%;border-radius:50%;filter:blur(14px);
  background:radial-gradient(ellipse,color-mix(in srgb,var(--c) 75%,transparent),transparent 70%);animation:bh-fade 900ms ease-out 1700ms backwards}

.bh-tilt{position:absolute;inset:0;transform-style:preserve-3d;transition:transform 140ms ease-out}
.bh-float{position:absolute;inset:0;animation:bh-bob 4s ease-in-out 2600ms infinite alternate}
.bh-card{position:absolute;left:50%;top:50%;width:125%;aspect-ratio:432/578;transform:translate(-50%,-50%);
  animation:bh-spinin 1200ms cubic-bezier(.18,.9,.25,1) 1400ms backwards}
.bh-card img{display:block;width:100%;height:100%;user-select:none;
  filter:drop-shadow(0 22px 28px rgba(0,0,0,.6)) drop-shadow(0 0 30px color-mix(in srgb,var(--c) 55%,transparent))}
.bh-shine{position:absolute;inset:0;mix-blend-mode:screen;pointer-events:none;
  -webkit-mask-image:var(--m);mask-image:var(--m);-webkit-mask-size:100% 100%;mask-size:100% 100%;
  background:linear-gradient(105deg,transparent 42%,rgba(255,255,255,.95) 50%,transparent 58%);background-size:300% 100%;background-position:150% 0;
  animation:bh-shine 4.5s ease-in-out 2500ms infinite backwards}

.bh-label{margin:0 0 6px;font-size:15px;font-weight:600;color:var(--c);animation:bh-rise 500ms ease-out 1800ms backwards}
.bh-title{margin:0 0 8px;font-size:clamp(32px,9vw,46px);font-weight:800;line-height:1.1;text-shadow:0 0 24px color-mix(in srgb,var(--c) 70%,transparent)}
.bh-title span{display:inline-block;animation:bh-letter 650ms cubic-bezier(.2,.9,.2,1) calc(1900ms + var(--i) * 50ms) backwards}
.bh-desc{margin:0 0 26px;max-width:28ch;font-size:16px;line-height:1.5;color:#cfd3ee;animation:bh-rise 500ms ease-out 2300ms backwards}
.bh-btn{margin-top:0;border:0;border-radius:999px;padding:13px 32px;font:700 16px system-ui,sans-serif;cursor:pointer;
  background:var(--c);color:#10121f;box-shadow:0 0 28px color-mix(in srgb,var(--c) 60%,transparent);animation:bh-rise 500ms ease-out 2450ms backwards}
.bh-btn:focus-visible{outline:3px solid #fff;outline-offset:3px}

@keyframes bh-fade{from{opacity:0}}
@keyframes bh-flash{0%{opacity:0}12%{opacity:.95}100%{opacity:0}}
@keyframes bh-charge{0%{opacity:0;transform:scale(0)}15%{opacity:.9}100%{opacity:1;transform:scale(1.15)}}
@keyframes bh-corefade{from{opacity:1;transform:scale(1.15)}to{opacity:0;transform:scale(3.2)}}
@keyframes bh-wave{from{opacity:.9;transform:scale(.5)}to{opacity:0;transform:scale(2.6)}}
@keyframes bh-spinin{from{opacity:0;transform:translate(-50%,-50%) scale(.15) rotateY(720deg);filter:blur(14px)}
  60%{filter:blur(0)}}
@keyframes bh-spin{to{transform:rotate(360deg)}}
@keyframes bh-bob{to{transform:translateY(-10px)}}
@keyframes bh-shine{0%{background-position:150% 0}28%,100%{background-position:-50% 0}}
@keyframes bh-letter{from{opacity:0;transform:translateY(26px) scale(.85);filter:blur(8px)}}
@keyframes bh-rise{from{opacity:0;transform:translateY(14px)}}
@keyframes bh-rumble{0%{transform:translate(0,0)}20%{transform:translate(-1px,1px)}40%{transform:translate(2px,-1px)}
  60%{transform:translate(-3px,2px)}80%{transform:translate(4px,-3px)}100%{transform:translate(-5px,3px)}}

@media (prefers-reduced-motion:reduce){.bh,.bh *{animation:none !important}.bh-fx,.bh-flash{display:none}}
`;
