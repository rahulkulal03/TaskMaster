import React, { useEffect, useRef } from 'react';
import { RankTier } from '../utils/ranking';

interface BadgeRevealUnlockProps {
  show?: boolean;
  tier: RankTier;
  currentStreak: number;
  rankPoints?: number;
  unlockedDate?: string;
  onClose: () => void;
}

const normalizeHex6 = (hex: string): string => {
  const clean = (hex || '#FFD36B').trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(clean)) return clean;
  if (/^#[0-9A-Fa-f]{3}$/.test(clean)) {
    return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`;
  }
  return '#FFD36B';
};

export function BadgeRevealUnlock({
  show = true,
  tier,
  currentStreak,
  rankPoints,
  unlockedDate,
  onClose,
}: BadgeRevealUnlockProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const tiltRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!show) return;

    const audio = new Audio('/badge-unlock.mp3');
    audio.volume = 0.8;
    audioRef.current = audio;

    audio.play().catch(() => {});

    return () => {
      audio.pause();
      audio.currentTime = 0;
    };
  }, [show]);

  const title = `${tier.name} Rank`;
  const badgeLabel = unlockedDate ? 'Earned Rank' : 'Rank unlocked';
  const displayPoints = rankPoints ?? currentStreak;
  const description = unlockedDate
    ? `Unlocked ${unlockedDate} • ${tier.badgeUnlockDay} Points Milestone — ${tier.motivation}`
    : `${displayPoints} Rank Points • ${tier.badgeUnlockDay} Points Milestone — ${tier.motivation}`;
  const accent = normalizeHex6(tier.accentColor);
  const src = tier.badgeImage;

  useEffect(() => {
    if (!show) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [show, onClose]);

  /* Particle engine: charge-in -> burst -> rising embers */
  useEffect(() => {
    if (!show || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let W = window.innerWidth;
    let H = window.innerHeight;
    let cx = W / 2;
    let cy = H / 2;
    let raf = 0;
    let t = 0;
    let last = performance.now();
    let burst = false;
    let emberT = 0;

    const R = (a: number, b: number) => a + Math.random() * (b - a);

    const resize = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      cv.width = W * dpr;
      cv.height = H * dpr;
      const rect = stageRef.current?.getBoundingClientRect();
      if (rect) {
        cx = rect.left + rect.width / 2;
        cy = rect.top + rect.height / 2;
      } else {
        cx = W / 2;
        cy = H / 2;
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

    type Particle =
      | {
          k: 0;
          a: number;
          r0: number;
          spin: number;
          t0: number;
          dur: number;
          s: number;
          w: boolean;
        }
      | {
          k: 1 | 2;
          x: number;
          y: number;
          vx: number;
          vy: number;
          ph?: number;
          age: number;
          life: number;
          s: number;
          w: boolean;
        };

    const ps: Particle[] = [];
    const far = Math.max(W, H);
    for (let i = 0; i < 170; i++) {
      ps.push({
        k: 0,
        a: R(0, 6.28),
        r0: R(far * 0.25, far * 0.6),
        spin: R(1.5, 3.5) * (Math.random() < 0.5 ? -1 : 1),
        t0: R(0, 0.5),
        dur: R(0.6, 0.9),
        s: R(5, 13),
        w: Math.random() < 0.3,
      });
    }

    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      t += dt;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';

      if (!burst && t >= 1.4) {
        burst = true;
        for (let i = 0; i < 220; i++) {
          const a = R(0, 6.28);
          const v = R(120, 720);
          ps.push({
            k: 1,
            x: cx,
            y: cy,
            vx: Math.cos(a) * v,
            vy: Math.sin(a) * v - 80,
            age: 0,
            life: R(0.8, 1.9),
            s: R(3, 11),
            w: Math.random() < 0.35,
          });
        }
      }

      if (t > 1.7) {
        emberT += dt;
        while (emberT > 0.06) {
          emberT -= 0.06;
          ps.push({
            k: 2,
            x: cx + R(-W * 0.45, W * 0.45),
            y: cy + R(0, H * 0.4),
            vx: 0,
            vy: -R(25, 70),
            ph: R(0, 6),
            age: 0,
            life: R(2.5, 4.5),
            s: R(2, 6),
            w: false,
          });
        }
      }

      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        let x = 0;
        let y = 0;
        let al = 0;
        let s = 0;

        if (p.k === 0) {
          const q = (t - p.t0) / p.dur;
          if (q >= 1) {
            ps.splice(i, 1);
            continue;
          }
          if (q < 0) continue;
          const r = p.r0 * (1 - q * q * q);
          const ang = p.a + p.spin * q;
          x = cx + Math.cos(ang) * r;
          y = cy + Math.sin(ang) * r;
          al = 0.25 + 0.75 * q;
          s = p.s * (0.6 + q);
        } else {
          p.age += dt;
          if (p.age >= p.life) {
            ps.splice(i, 1);
            continue;
          }
          const u = p.age / p.life;
          if (p.k === 1) {
            p.vy += 380 * dt;
            const d = Math.pow(0.18, dt);
            p.vx *= d;
            p.vy *= d;
          } else {
            p.vx = Math.sin(p.age * 2 + (p.ph || 0)) * 22;
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          x = p.x;
          y = p.y;
          al = (1 - u) * (p.k === 1 ? 1 : 0.55);
          s = p.s * (1 - u * 0.5);
        }

        ctx.globalAlpha = al;
        ctx.drawImage(p.w ? sw : sa, x - s, y - s, s * 2, s * 2);
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [show, accent]);

  if (!show) return null;

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const nx = e.clientX / window.innerWidth - 0.5;
    const ny = e.clientY / window.innerHeight - 0.5;
    if (tiltRef.current) {
      tiltRef.current.style.transform = `rotateY(${nx * 22}deg) rotateX(${-ny * 22}deg)`;
    }
  };

  return (
    <div
      className="bh"
      style={{ '--c': accent } as React.CSSProperties}
      role="dialog"
      aria-modal="true"
      aria-label={`Rank unlocked: ${title}`}
      onClick={onClose}
      onPointerMove={onMove}
    >
      <style>{BH_CSS}</style>
      <canvas ref={canvasRef} className="bh-fx" />
      <div className="bh-flash" />

      <div className="bh-wrap" onClick={(e) => e.stopPropagation()}>
        <div className="bh-stage" ref={stageRef}>
          <div className="bh-rays" />
          <div className="bh-core" />
          <i className="bh-wave" />
          <i className="bh-wave bh-wave2" />
          <div className="bh-floor" />

          <div className="bh-tilt" ref={tiltRef}>
            <div className="bh-float">
              <div className="bh-card">
                <img src={src} alt={title} draggable={false} />
                <div
                  className="bh-shine"
                  style={{ '--m': `url(${src})` } as React.CSSProperties}
                />
              </div>
            </div>
          </div>
        </div>

        <p className="bh-label">{badgeLabel}</p>
        <h2 className="bh-title" aria-label={title}>
          {[...title].map((ch, i) => (
            <span
              key={i}
              aria-hidden="true"
              style={{ '--i': i } as React.CSSProperties}
            >
              {ch === ' ' ? '\u00A0' : ch}
            </span>
          ))}
        </h2>
        <p className="bh-desc">{description}</p>
        <button type="button" className="bh-btn" onClick={onClose} autoFocus>
          Continue
        </button>
      </div>
    </div>
  );
}

const BH_CSS = `
.bh{position:fixed;inset:0;z-index:90;display:flex;align-items:center;justify-content:center;padding:24px;overflow:hidden;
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
.bh-card{position:absolute;left:50%;top:50%;width:105%;aspect-ratio:1;transform:translate(-50%,-50%);
  animation:bh-spinin 1200ms cubic-bezier(.18,.9,.25,1) 1400ms backwards}
.bh-card img{display:block;width:100%;height:100%;object-fit:contain;user-select:none;
  filter:drop-shadow(0 22px 28px rgba(0,0,0,.6)) drop-shadow(0 0 30px color-mix(in srgb,var(--c) 55%,transparent))}
.bh-shine{position:absolute;inset:0;mix-blend-mode:screen;pointer-events:none;
  -webkit-mask-image:var(--m);mask-image:var(--m);-webkit-mask-size:contain;mask-size:contain;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;-webkit-mask-position:center;mask-position:center;
  background:linear-gradient(105deg,transparent 42%,rgba(255,255,255,.95) 50%,transparent 58%);background-size:300% 100%;background-position:150% 0;
  animation:bh-shine 4.5s ease-in-out 2500ms infinite backwards}

.bh-label{margin:0 0 6px;font-size:15px;font-weight:600;color:var(--c);animation:bh-rise 500ms ease-out 1800ms backwards}
.bh-title{margin:0 0 8px;font-size:clamp(30px,8vw,44px);font-weight:800;line-height:1.1;text-shadow:0 0 24px color-mix(in srgb,var(--c) 70%,transparent)}
.bh-title span{display:inline-block;animation:bh-letter 650ms cubic-bezier(.2,.9,.2,1) calc(1900ms + var(--i) * 50ms) backwards}
.bh-desc{margin:0 0 26px;max-width:30ch;font-size:15px;line-height:1.5;color:#cfd3ee;animation:bh-rise 500ms ease-out 2300ms backwards}
.bh-btn{margin-top:0;border:0;border-radius:999px;padding:13px 32px;font:700 16px system-ui,sans-serif;cursor:pointer;
  background:var(--c);color:#10121f;box-shadow:0 0 28px color-mix(in srgb,var(--c) 60%,transparent);transition:transform .15s ease,filter .15s ease;
  animation:bh-rise 500ms ease-out 2450ms backwards}
.bh-btn:hover{filter:brightness(1.06);transform:translateY(-1px)}
.bh-btn:active{transform:scale(.97)}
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
