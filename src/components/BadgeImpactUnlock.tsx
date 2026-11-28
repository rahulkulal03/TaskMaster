import React, { useEffect, useRef } from 'react';
import { RankTier } from '../utils/ranking';

interface BadgeImpactUnlockProps {
  tier: RankTier;
  currentStreak: number;
  onClose: () => void;
}

const FALL = 0.9;
const CRACKS = [
  '0,0 18,-6 34,-4 52,-16 70,-14 92,-30',
  '0,0 14,10 30,8 44,22 66,24 90,40',
  '0,0 -16,-8 -32,-4 -50,-18 -72,-16 -94,-28',
  '0,0 -12,12 -30,10 -46,26 -68,26 -92,42',
  '0,0 4,-18 -2,-36 8,-56 4,-78',
  '0,0 -4,16 2,34 -8,54 -2,80',
  '0,0 30,-24 50,-30 64,-48 88,-56',
  '0,0 -28,22 -48,30 -66,46 -88,56',
];

const normalizeHex6 = (hex: string): string => {
  const clean = (hex || '#FFD36B').trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(clean)) return clean;
  if (/^#[0-9A-Fa-f]{3}$/.test(clean)) {
    return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`;
  }
  return '#FFD36B';
};

export function BadgeImpactUnlock({
  tier,
  currentStreak,
  onClose,
}: BadgeImpactUnlockProps) {
  const src = tier.badgeImage;
  const title = `${tier.name} Rank`;
  const description = `${currentStreak} Day Streak • Day ${tier.badgeUnlockDay} Milestone — ${tier.motivation}`;
  const accent = normalizeHex6(tier.accentColor);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const tiltRef = useRef<HTMLDivElement | null>(null);
  const fallRef = useRef<HTMLDivElement | null>(null);
  const reduce =
    typeof window !== 'undefined' &&
    typeof window.matchMedia !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (reduce) return;
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const R = (a: number, b: number) => a + Math.random() * (b - a);
    let W = window.innerWidth;
    let H = window.innerHeight;
    let cx = W / 2;
    let cy = H / 2;
    let fy = cy + 120;
    let raf = 0;
    let t = 0;
    let last = performance.now();
    let hit = false;
    let emberT = 0;

    const resize = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      cv.width = W * dpr;
      cv.height = H * dpr;
      const r = stageRef.current?.getBoundingClientRect();
      if (r) {
        cx = r.left + r.width / 2;
        cy = r.top + r.height / 2;
        fy = r.top + r.height * 0.96;
      }
    };

    const sprite = (c: string) => {
      const s = document.createElement('canvas');
      s.width = 64;
      s.height = 64;
      const g = s.getContext('2d');
      if (g) {
        const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, '#ffffff');
        gr.addColorStop(0.2, c);
        gr.addColorStop(1, c + '00');
        g.fillStyle = gr;
        g.fillRect(0, 0, 64, 64);
      }
      return s;
    };

    resize();
    window.addEventListener('resize', resize);

    const sa = sprite(accent);
    const sw = sprite('#ffffff');
    const sd = sprite('#9aa3c7');

    interface SparkParticle {
      x: number;
      y: number;
      vx: number;
      vy: number;
      g: number;
      d: number;
      al: number;
      age: number;
      life: number;
      s: number;
      w: boolean;
      sw?: boolean;
      ph?: number;
    }

    interface DustParticle {
      x: number;
      y: number;
      vx: number;
      vy: number;
      age: number;
      life: number;
      s: number;
    }

    const ps: SparkParticle[] = [];
    const dust: DustParticle[] = [];
    const add = (
      o: Partial<SparkParticle> &
        Pick<SparkParticle, 'x' | 'y' | 'vx' | 'vy' | 'life' | 's'>
    ) => ps.push({ g: 0, d: 0.4, al: 1, age: 0, w: false, ...o });

    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      t += dt;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, W, H);

      for (let i = dust.length - 1; i >= 0; i--) {
        const p = dust[i];
        p.age += dt;
        if (p.age >= p.life) {
          dust.splice(i, 1);
          continue;
        }
        const u = p.age / p.life;
        const s = p.s * (1 + u * 2.2);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.pow(0.35, dt);
        ctx.globalAlpha = 0.3 * (1 - u);
        ctx.drawImage(sd, p.x - s, p.y - s, s * 2, s * 2);
      }

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'lighter';

      if (t < FALL) {
        const q = t / FALL;
        const e = q * q * q;
        const y = -(cy + 320) * (1 - e);
        const s = 0.4 + 0.6 * e;
        const by = cy + y;
        if (fallRef.current) {
          fallRef.current.style.transform = `translateY(${y}px) scale(${s}) rotate(${-24 * (1 - e)}deg)`;
        }
        const len = 520 * s + 80;
        const w = 120 * s;
        let g = ctx.createLinearGradient(0, by, 0, by - len);
        g.addColorStop(0, accent + 'cc');
        g.addColorStop(1, accent + '00');
        ctx.fillStyle = g;
        ctx.fillRect(cx - w / 2, by - len, w, len);
        g = ctx.createLinearGradient(0, by, 0, by - len * 0.7);
        g.addColorStop(0, '#ffffffdd');
        g.addColorStop(1, '#ffffff00');
        ctx.fillStyle = g;
        ctx.fillRect(cx - w / 6, by - len * 0.7, w / 3, len * 0.7);
        for (let i = 0; i < 5; i++) {
          add({
            x: cx + R(-w / 2, w / 2),
            y: by + R(-30, 30) * s,
            vx: R(-40, 40),
            vy: -R(20, 120),
            life: R(0.4, 0.8),
            s: R(8, 20) * s + 3,
            w: Math.random() < 0.3,
            d: 0.3,
          });
        }
      } else if (!hit) {
        hit = true;
        if (fallRef.current) fallRef.current.style.transform = 'none';
        for (let i = 0; i < 200; i++) {
          const a = -Math.PI * R(0.1, 0.9);
          const v = R(300, 1100);
          add({
            x: cx,
            y: fy,
            vx: Math.cos(a) * v,
            vy: Math.sin(a) * v,
            g: 1500,
            d: 0.45,
            life: R(0.8, 1.6),
            s: R(3, 10),
            w: Math.random() < 0.4,
          });
        }
        for (let i = 0; i < 60; i++) {
          const a = (Math.random() < 0.5 ? 0 : Math.PI) + R(-0.15, 0.15);
          const v = R(300, 900);
          add({
            x: cx,
            y: fy,
            vx: Math.cos(a) * v,
            vy: Math.sin(a) * v,
            g: 200,
            d: 0.3,
            life: R(0.6, 1.1),
            s: R(3, 8),
            w: Math.random() < 0.4,
          });
        }
        for (let i = 0; i < 28; i++) {
          dust.push({
            x: cx + R(-30, 30),
            y: fy + R(-6, 6),
            vx: (i % 2 ? 1 : -1) * R(50, 260),
            vy: -R(5, 50),
            age: 0,
            life: R(1.2, 2),
            s: R(25, 45),
          });
        }
      }

      if (hit) {
        emberT += dt;
        while (emberT > 0.06) {
          emberT -= 0.06;
          add({
            x: cx + R(-W * 0.45, W * 0.45),
            y: cy + R(0, H * 0.4),
            vx: 0,
            vy: -R(25, 70),
            d: 1,
            ph: R(0, 6),
            sw: true,
            al: 0.55,
            life: R(2.5, 4.5),
            s: R(2, 6),
          });
        }
      }

      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        p.age += dt;
        if (p.age >= p.life) {
          ps.splice(i, 1);
          continue;
        }
        const u = p.age / p.life;
        p.vy += p.g * dt;
        const d = Math.pow(p.d, dt);
        p.vx *= d;
        p.vy *= d;
        if (p.sw) p.vx = Math.sin(p.age * 2 + (p.ph || 0)) * 22;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const s = p.s * (1 - u * 0.5);
        ctx.globalAlpha = (1 - u) * p.al;
        ctx.drawImage(p.w ? sw : sa, p.x - s, p.y - s, s * 2, s * 2);
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [accent, reduce]);

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const nx = e.clientX / window.innerWidth - 0.5;
    const ny = e.clientY / window.innerHeight - 0.5;
    if (tiltRef.current) {
      tiltRef.current.style.transform = `rotateY(${nx * 20}deg) rotateX(${-ny * 20}deg)`;
    }
  };

  return (
    <div
      className="bi"
      style={{ '--c': accent } as React.CSSProperties}
      role="dialog"
      aria-modal="true"
      aria-label={`Rank unlocked: ${title}`}
      onClick={onClose}
      onPointerMove={onMove}
    >
      <style>{IMPACT_CSS}</style>
      <canvas ref={canvasRef} className="bi-fx" />
      <div className="bi-flash" />

      <div className="bi-wrap" onClick={(e) => e.stopPropagation()}>
        <div className="bi-stage" ref={stageRef}>
          <div className="bi-pillar" />
          <div className="bi-ground">
            <i className="bi-pool" />
            <i className="bi-ring" />
            <i className="bi-ring bi-ring2" />
            <svg viewBox="-100 -100 200 200" className="bi-cracks" aria-hidden="true">
              {CRACKS.map((c, i) => (
                <polyline key={i} points={c} pathLength={1} />
              ))}
            </svg>
          </div>
          <div className="bi-halo" />
          <div className="bi-tilt" ref={tiltRef}>
            <div
              className="bi-fall"
              ref={fallRef}
              style={reduce ? undefined : { transform: 'translateY(-120vh)' }}
            >
              <div className="bi-squash">
                <div className="bi-card">
                  <img src={src} alt={title} draggable={false} />
                  <div
                    className="bi-shine"
                    style={{ '--m': `url(${src})` } as React.CSSProperties}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <p className="bi-label">Rank unlocked</p>
        <h2 className="bi-title">{title}</h2>
        <div className="bi-bar" />
        <p className="bi-desc">{description}</p>
        <button type="button" className="bi-btn" onClick={onClose} autoFocus>
          Continue
        </button>
      </div>
    </div>
  );
}

const IMPACT_CSS = `
.bi{position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;padding:24px;overflow:hidden;
  background:radial-gradient(ellipse at 50% 60%,color-mix(in srgb,var(--c) 16%,#0a0c1c) 0%,#04050d 72%);animation:bi-fade 300ms ease-out backwards;perspective:1100px}
.bi-fx{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.bi-flash{position:absolute;inset:0;opacity:0;pointer-events:none;background:radial-gradient(circle at 50% 55%,#fff 0%,color-mix(in srgb,var(--c) 60%,#fff) 40%,transparent 80%);
  animation:bi-flash 600ms ease-out 900ms backwards}
.bi-wrap{position:relative;display:flex;flex-direction:column;align-items:center;text-align:center;color:#fff;
  font-family:"Avenir Next","Segoe UI",system-ui,sans-serif;animation:bi-punch 750ms ease-out 900ms}
.bi-stage{position:relative;width:min(62vw,270px);aspect-ratio:1;margin-bottom:44px}

.bi-pillar{position:absolute;left:30%;width:40%;bottom:4%;height:170vh;transform-origin:50% 100%;opacity:0;mix-blend-mode:screen;
  background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--c) 75%,transparent),#fff 50%,color-mix(in srgb,var(--c) 75%,transparent),transparent);
  -webkit-mask-image:linear-gradient(to top,#000 10%,transparent);mask-image:linear-gradient(to top,#000 10%,transparent);
  animation:bi-pillar 1500ms ease-out 900ms backwards}
.bi-ground{position:absolute;left:50%;top:96%;width:260%;aspect-ratio:1;transform:translate(-50%,-50%) perspective(700px) rotateX(74deg)}
.bi-pool{position:absolute;inset:25%;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--c) 80%,transparent),transparent 70%);animation:bi-fade 800ms ease-out 900ms backwards}
.bi-ring{position:absolute;inset:30%;border-radius:50%;border:5px solid var(--c);opacity:0;box-shadow:0 0 40px var(--c),inset 0 0 40px var(--c);
  animation:bi-ring 1200ms cubic-bezier(.1,.7,.3,1) 900ms backwards}
.bi-ring2{animation-delay:1050ms;border-width:2px}
.bi-cracks{position:absolute;inset:0;width:100%;height:100%;overflow:visible;opacity:.7}
.bi-cracks polyline{fill:none;stroke:#fff;stroke-width:1.1;stroke-linejoin:round;stroke-dasharray:1;stroke-dashoffset:0;
  filter:drop-shadow(0 0 3px var(--c)) drop-shadow(0 0 6px var(--c));animation:bi-crack 500ms ease-out 900ms backwards}
.bi-halo{position:absolute;inset:-12%;border-radius:50%;border:2px dashed color-mix(in srgb,var(--c) 65%,transparent);
  animation:bi-spin 26s linear infinite reverse,bi-fade 900ms ease-out 1300ms backwards}

.bi-tilt{position:absolute;inset:0;transform-style:preserve-3d;transition:transform 140ms ease-out}
.bi-fall{position:absolute;inset:0}
.bi-squash{position:absolute;inset:0;transform-origin:50% 85%;animation:bi-squash 650ms ease-out 900ms,bi-bob 4s ease-in-out 1700ms infinite alternate}
.bi-card{position:absolute;left:50%;top:50%;width:105%;aspect-ratio:1;transform:translate(-50%,-50%)}
.bi-card img{display:block;width:100%;height:100%;object-fit:contain;user-select:none;
  filter:drop-shadow(0 22px 28px rgba(0,0,0,.6)) drop-shadow(0 0 30px color-mix(in srgb,var(--c) 55%,transparent))}
.bi-shine{position:absolute;inset:0;mix-blend-mode:screen;pointer-events:none;-webkit-mask-image:var(--m);mask-image:var(--m);
  -webkit-mask-size:contain;mask-size:contain;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;-webkit-mask-position:center;mask-position:center;
  background-size:300% 100%;background-position:150% 0;
  background-image:linear-gradient(105deg,transparent 42%,rgba(255,255,255,.95) 50%,transparent 58%);animation:bi-shine 4.5s ease-in-out 1900ms infinite backwards}

.bi-label{margin:0 0 4px;font-size:15px;font-weight:600;color:var(--c);animation:bi-rise 450ms ease-out 1300ms backwards}
.bi-title{margin:0;font-size:clamp(30px,8vw,46px);font-weight:900;line-height:1.1;text-shadow:0 0 26px color-mix(in srgb,var(--c) 75%,transparent);
  animation:bi-slam 520ms cubic-bezier(.2,1.3,.4,1) 1150ms backwards}
.bi-bar{width:130px;height:3px;margin:10px 0 12px;border-radius:2px;background:linear-gradient(90deg,transparent,var(--c),transparent);
  box-shadow:0 0 14px var(--c);animation:bi-bar 600ms ease-out 1500ms backwards}
.bi-desc{margin:0 0 24px;max-width:30ch;font-size:15px;line-height:1.5;color:#cfd3ee;animation:bi-rise 450ms ease-out 1650ms backwards}
.bi-btn{border:0;border-radius:999px;padding:13px 32px;font:700 16px system-ui,sans-serif;cursor:pointer;background:var(--c);color:#10121f;
  box-shadow:0 0 28px color-mix(in srgb,var(--c) 60%,transparent);transition:transform .15s ease,filter .15s ease;
  animation:bi-rise 450ms ease-out 1850ms backwards}
.bi-btn:hover{filter:brightness(1.06);transform:translateY(-1px)}
.bi-btn:active{transform:scale(.97)}
.bi-btn:focus-visible{outline:3px solid #fff;outline-offset:3px}

@keyframes bi-fade{from{opacity:0}}
@keyframes bi-flash{0%{opacity:0}10%{opacity:1}100%{opacity:0}}
@keyframes bi-punch{0%{transform:scale(1.12)}14%{transform:scale(1.06) translate(-9px,7px)}30%{transform:scale(1.03) translate(8px,-6px)}
  50%{transform:scale(1.01) translate(-5px,4px)}75%{transform:translate(2px,-2px)}100%{transform:none}}
@keyframes bi-pillar{0%{opacity:1;transform:scaleY(0)}22%{opacity:1;transform:scaleY(1)}100%{opacity:0;transform:scaleY(1)}}
@keyframes bi-ring{from{opacity:1;transform:scale(.08)}to{opacity:0;transform:scale(1.7)}}
@keyframes bi-crack{from{stroke-dashoffset:1}}
@keyframes bi-squash{0%{transform:scale(1.25,.7)}35%{transform:scale(.92,1.1)}65%{transform:scale(1.04,.97)}100%{transform:none}}
@keyframes bi-bob{to{transform:translateY(-10px)}}
@keyframes bi-spin{to{transform:rotate(360deg)}}
@keyframes bi-shine{0%{background-position:150% 0}28%,100%{background-position:-50% 0}}
@keyframes bi-slam{from{opacity:0;transform:scale(2.4);filter:blur(14px);letter-spacing:.3em}}
@keyframes bi-bar{from{transform:scaleX(0);opacity:0}}
@keyframes bi-rise{from{opacity:0;transform:translateY(14px)}}

@media (prefers-reduced-motion:reduce){.bi,.bi *{animation:none !important}.bi-fx,.bi-flash,.bi-pillar{display:none}}
`;
