import React, { useEffect, useMemo, useRef } from 'react';
import { RankTier } from '../utils/ranking';

interface BadgeRevealUltraUnlockProps {
  tier: RankTier;
  currentStreak: number;
  onClose: () => void;
}

const normalizeHex6 = (hex: string): string => {
  const clean = (hex || '#75D9FF').trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(clean)) return clean;
  if (/^#[0-9A-Fa-f]{3}$/.test(clean)) {
    return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`;
  }
  return '#75D9FF';
};

export function BadgeRevealUltraUnlock({
  tier,
  currentStreak,
  onClose,
}: BadgeRevealUltraUnlockProps) {
  const src = tier.badgeImage;
  const title = `${tier.name} Rank`;
  const description = `${currentStreak} Day Streak • Day ${tier.badgeUnlockDay} Milestone — ${tier.motivation}`;
  const accent = normalizeHex6(tier.accentColor);
  const rarity = `DAY ${tier.badgeUnlockDay} MILESTONE`;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const fragments = useMemo(
    () => [
      'polygon(0 0, 50% 0, 50% 50%, 0 50%)',
      'polygon(50% 0, 100% 0, 100% 50%, 50% 50%)',
      'polygon(0 50%, 50% 50%, 50% 100%, 0 100%)',
      'polygon(50% 50%, 100% 50%, 100% 100%, 50% 100%)',
      'polygon(25% 0, 75% 0, 50% 50%)',
      'polygon(100% 25%, 100% 75%, 50% 50%)',
      'polygon(25% 100%, 75% 100%, 50% 50%)',
      'polygon(0 25%, 0 75%, 50% 50%)',
    ],
    []
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const context = canvas.getContext('2d');
    if (!context) return undefined;

    const reduceMotion = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    if (reduceMotion) return undefined;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let frame = 0;
    let startTime = 0;
    let lastTime = 0;
    let burstDone = false;

    type UltraParticle =
      | {
          kind: 'inward';
          angle: number;
          radius: number;
          spin: number;
          delay: number;
          duration: number;
          size: number;
          alpha: number;
        }
      | {
          kind: 'burst' | 'ember';
          x: number;
          y: number;
          vx: number;
          vy: number;
          gravity?: number;
          drag?: number;
          age: number;
          life: number;
          size: number;
          alpha: number;
        };

    const particles: UltraParticle[] = [];
    const random = (min: number, max: number) => min + Math.random() * (max - min);

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const centre = () => {
      const rect = stageRef.current?.getBoundingClientRect();
      return {
        x: rect ? rect.left + rect.width / 2 : width / 2,
        y: rect ? rect.top + rect.height / 2 : height * 0.4,
      };
    };

    const createParticle = (kind: 'inward' | 'burst', cx: number, cy: number): UltraParticle => {
      const angle = random(0, Math.PI * 2);
      const distance = random(Math.max(width, height) * 0.22, Math.max(width, height) * 0.62);
      if (kind === 'inward') {
        return {
          kind: 'inward',
          angle,
          radius: distance,
          spin: random(1.4, 3.8) * (Math.random() > 0.5 ? 1 : -1),
          delay: random(0, 0.75),
          duration: random(0.75, 1.45),
          size: random(1.5, 4.5),
          alpha: random(0.35, 0.9),
        };
      }
      const speed = random(100, 650);
      return {
        kind: 'burst',
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gravity: random(70, 260),
        drag: random(0.975, 0.992),
        age: 0,
        life: random(0.65, 1.65),
        size: random(1.5, 5.5),
        alpha: random(0.5, 1),
      };
    };

    const drawGlow = (x: number, y: number, radius: number, color: string, alpha: number) => {
      const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, `rgba(255,255,255,${alpha})`);
      gradient.addColorStop(0.22, color);
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      context.fillStyle = gradient;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    };

    resize();
    const initial = centre();
    for (let i = 0; i < 190; i++) {
      particles.push(createParticle('inward', initial.x, initial.y));
    }

    const render = (now: number) => {
      if (!startTime) startTime = now;
      const delta = Math.min((now - (lastTime || now)) / 1000, 0.04);
      lastTime = now;
      const elapsed = (now - startTime) / 1000;
      const { x: cx, y: cy } = centre();

      context.clearRect(0, 0, width, height);
      context.save();
      context.globalCompositeOperation = 'lighter';

      if (elapsed < 1.55) {
        const pulse = 0.75 + Math.sin(elapsed * 13) * 0.18;
        drawGlow(cx, cy, 80 + elapsed * 52, `rgba(91,190,255,${0.12 * pulse})`, 0.48);
        drawGlow(cx, cy, 24 + elapsed * 20, `rgba(255,255,255,${0.22 * pulse})`, 0.8);
      }

      if (!burstDone && elapsed > 1.48) {
        burstDone = true;
        for (let i = 0; i < 210; i++) {
          particles.push(createParticle('burst', cx, cy));
        }
      }

      if (elapsed > 1.9 && Math.random() < 0.42) {
        particles.push({
          kind: 'ember',
          x: random(width * 0.18, width * 0.82),
          y: height + 8,
          vx: random(-13, 13),
          vy: random(-28, -78),
          age: 0,
          life: random(2.2, 4.5),
          size: random(1, 3.4),
          alpha: random(0.25, 0.7),
        });
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        let x = 0;
        let y = 0;
        let opacity = 0;

        if (p.kind === 'inward') {
          const progress = (elapsed - p.delay) / p.duration;
          if (progress >= 1) {
            particles.splice(i, 1);
            continue;
          }
          if (progress < 0) continue;

          const eased = 1 - Math.pow(1 - progress, 3);
          const radius = p.radius * (1 - eased);
          const angle = p.angle + p.spin * progress;
          x = cx + Math.cos(angle) * radius;
          y = cy + Math.sin(angle) * radius;
          opacity = p.alpha * (0.25 + eased * 0.75);
          drawGlow(x, y, p.size * 3.4, `rgba(94,190,255,${opacity * 0.22})`, opacity * 0.65);
        } else {
          p.age += delta;
          if (p.age >= p.life) {
            particles.splice(i, 1);
            continue;
          }
          const progress = p.age / p.life;
          if (p.kind === 'burst') {
            const drag = p.drag ?? 0.985;
            const gravity = p.gravity ?? 150;
            p.vx *= drag;
            p.vy = p.vy * drag + gravity * delta;
          } else {
            p.vx += Math.sin(p.age * 2.4) * 0.35;
          }
          p.x += p.vx * delta;
          p.y += p.vy * delta;
          x = p.x;
          y = p.y;
          opacity = p.alpha * (1 - progress);
        }

        context.globalAlpha = opacity;
        context.fillStyle = Math.random() > 0.72 ? '#FFFFFF' : accent;
        context.beginPath();
        context.arc(x, y, p.size, 0, Math.PI * 2);
        context.fill();
      }

      context.restore();
      frame = window.requestAnimationFrame(render);
    };

    frame = window.requestAnimationFrame(render);
    window.addEventListener('resize', resize);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, [accent]);

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    if (!stage || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const rect = stage.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    stage.style.setProperty('--tilt-x', `${-y * 9}deg`);
    stage.style.setProperty('--tilt-y', `${x * 11}deg`);
  };

  const resetTilt = () => {
    stageRef.current?.style.setProperty('--tilt-x', '0deg');
    stageRef.current?.style.setProperty('--tilt-y', '0deg');
  };

  return (
    <div
      className="ultra-badge"
      style={{ '--badge-accent': accent } as React.CSSProperties}
      role="dialog"
      aria-modal="true"
      aria-label={`Rank unlocked: ${title}`}
      onClick={onClose}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
    >
      <style>{ULTRA_STYLES}</style>
      <div className="ultra-vignette" />
      <canvas ref={canvasRef} className="ultra-particles" aria-hidden="true" />
      <div className="ultra-flash" aria-hidden="true" />
      <div className="ultra-scanlines" aria-hidden="true" />

      <main className="ultra-content" onClick={(event) => event.stopPropagation()}>
        <div className="ultra-overline">
          <span className="ultra-overline-line" />
          <span>{rarity}</span>
          <span className="ultra-overline-line" />
        </div>

        <div className="ultra-stage" ref={stageRef}>
          <div className="ultra-aura" />
          <div className="ultra-orbit ultra-orbit-one" />
          <div className="ultra-orbit ultra-orbit-two" />
          <div className="ultra-orbit ultra-orbit-three" />
          <div className="ultra-radial-rays" />
          <div className="ultra-energy-column" />
          <div className="ultra-ground-light" />

          {src && (
            <>
              <div className="ultra-badge-shadow">
                <img src={src} alt="" />
              </div>
              <div className="ultra-fragments" aria-hidden="true">
                {fragments.map((clip, index) => (
                  <div
                    className="ultra-fragment"
                    key={index}
                    style={{ '--clip': clip, '--piece': index } as React.CSSProperties}
                  >
                    <img src={src} alt="" draggable={false} />
                  </div>
                ))}
              </div>
              <div className="ultra-badge-tilt">
                <div className="ultra-badge-float">
                  <div className="ultra-badge-image">
                    <img src={src} alt={title} draggable={false} />
                    <div
                      className="ultra-image-shine"
                      style={{ '--badge-mask': `url(${src})` } as React.CSSProperties}
                    />
                    <div className="ultra-image-glint" />
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        <section className="ultra-copy">
          <div className="ultra-unlocked">
            <span>✦</span> ACHIEVEMENT UNLOCKED <span>✦</span>
          </div>
          <h2 className="ultra-title">{title}</h2>
          <div className="ultra-title-underline" />
          <p className="ultra-description">{description}</p>
          <button className="ultra-continue" type="button" onClick={onClose} autoFocus>
            <span>CONTINUE</span>
            <span className="ultra-continue-arrow">→</span>
          </button>
        </section>
      </main>
    </div>
  );
}

const ULTRA_STYLES = `
.ultra-badge {
  --badge-accent: #75D9FF;
  position: fixed;
  inset: 0;
  z-index: 70;
  display: grid;
  place-items: center;
  overflow: hidden;
  padding: 22px;
  color: #fff;
  background:
    radial-gradient(ellipse at 50% 42%, color-mix(in srgb, var(--badge-accent) 17%, #11182a) 0%, #070a13 43%, #020309 100%);
  isolation: isolate;
  perspective: 1300px;
  animation: ultra-backdrop-in 650ms cubic-bezier(.16,1,.3,1) both;
}
.ultra-vignette, .ultra-scanlines, .ultra-particles, .ultra-flash {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.ultra-vignette {
  z-index: -1;
  background: radial-gradient(ellipse, transparent 22%, rgba(0,0,0,.28) 67%, rgba(0,0,0,.82) 115%);
}
.ultra-scanlines {
  opacity: .12;
  background: repeating-linear-gradient(0deg, transparent 0 3px, rgba(180,220,255,.09) 4px, transparent 5px);
  mix-blend-mode: screen;
}
.ultra-particles { z-index: 4; }
.ultra-flash {
  z-index: 5;
  opacity: 0;
  background: radial-gradient(circle at 50% 40%, #fff 0%, color-mix(in srgb, var(--badge-accent) 75%, white) 13%, transparent 58%);
  animation: ultra-flash 900ms ease-out 1450ms both;
}
.ultra-content {
  position: relative;
  z-index: 6;
  display: flex;
  width: min(100%, 620px);
  flex-direction: column;
  align-items: center;
  text-align: center;
  transform: translateY(8px);
}
.ultra-overline {
  display: flex;
  align-items: center;
  gap: 13px;
  margin-bottom: -4px;
  color: color-mix(in srgb, var(--badge-accent) 82%, white);
  font: 700 10px/1.2 system-ui, sans-serif;
  letter-spacing: .32em;
  text-shadow: 0 0 16px var(--badge-accent);
  animation: ultra-rise 700ms ease-out 250ms both;
}
.ultra-overline-line {
  width: 34px;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--badge-accent));
  box-shadow: 0 0 9px var(--badge-accent);
}
.ultra-overline-line:last-child { transform: scaleX(-1); }
.ultra-stage {
  --tilt-x: 0deg;
  --tilt-y: 0deg;
  position: relative;
  width: min(72vw, 320px);
  aspect-ratio: 1;
  margin: 0 auto 4px;
  transform-style: preserve-3d;
  transform: rotateX(var(--tilt-x)) rotateY(var(--tilt-y));
  transition: transform 180ms ease-out;
  animation: ultra-stage-shake 850ms ease-out 1250ms both;
}
.ultra-aura {
  position: absolute;
  inset: 11%;
  border-radius: 50%;
  background: radial-gradient(circle, color-mix(in srgb, var(--badge-accent) 34%, transparent), transparent 68%);
  filter: blur(20px);
  opacity: 0;
  animation: ultra-aura 1800ms ease-out 650ms both, ultra-aura-pulse 3.5s ease-in-out 2600ms infinite;
}
.ultra-radial-rays {
  position: absolute;
  inset: -39%;
  border-radius: 50%;
  opacity: 0;
  background: repeating-conic-gradient(from 0deg, color-mix(in srgb, var(--badge-accent) 30%, transparent) 0deg 1.2deg, transparent 1.2deg 12deg);
  -webkit-mask: radial-gradient(circle, #000 0 26%, transparent 69%);
  mask: radial-gradient(circle, #000 0 26%, transparent 69%);
  animation: ultra-ray-reveal 1.3s ease-out 1100ms both, ultra-ray-spin 34s linear 2400ms infinite;
}
.ultra-orbit {
  position: absolute;
  inset: 12%;
  border: 1px solid color-mix(in srgb, var(--badge-accent) 68%, transparent);
  border-radius: 50%;
  opacity: 0;
  box-shadow: 0 0 15px color-mix(in srgb, var(--badge-accent) 30%, transparent), inset 0 0 15px color-mix(in srgb, var(--badge-accent) 13%, transparent);
}
.ultra-orbit-one { transform: rotateX(68deg) scaleY(.72); animation: ultra-orbit-in 1s ease-out 950ms both, ultra-orbit-spin 18s linear 2200ms infinite; }
.ultra-orbit-two { inset: 4%; transform: rotateY(68deg) scaleX(.72); border-style: dashed; animation: ultra-orbit-in 1s ease-out 1100ms both, ultra-orbit-spin-reverse 24s linear 2200ms infinite; }
.ultra-orbit-three { inset: 19%; border-style: dotted; animation: ultra-orbit-in 900ms ease-out 1250ms both, ultra-orbit-spin 30s linear 2200ms infinite; }
.ultra-energy-column {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 22%;
  height: 130%;
  transform: translate(-50%,-50%) scaleY(.05);
  opacity: 0;
  background: linear-gradient(180deg, transparent, color-mix(in srgb, var(--badge-accent) 18%, transparent), rgba(255,255,255,.75), color-mix(in srgb, var(--badge-accent) 30%, transparent), transparent);
  filter: blur(12px);
  animation: ultra-column 1.2s ease-out 650ms both;
}
.ultra-ground-light {
  position: absolute;
  left: 16%;
  right: 16%;
  bottom: 7%;
  height: 13%;
  border-radius: 50%;
  background: radial-gradient(ellipse, color-mix(in srgb, var(--badge-accent) 75%, transparent), transparent 70%);
  filter: blur(16px);
  opacity: 0;
  animation: ultra-ground 1s ease-out 1700ms both;
}
.ultra-badge-shadow {
  position: absolute;
  inset: 12%;
  display: grid;
  place-items: center;
  opacity: 0;
  filter: blur(22px) brightness(1.8);
  transform: scale(.55);
  animation: ultra-shadow-in 1.1s ease-out 1450ms both;
}
.ultra-badge-shadow img { width: 100%; height: 100%; object-fit: contain; }
.ultra-fragments {
  position: absolute;
  inset: 9%;
  opacity: 0;
  animation: ultra-fragments-container 1ms linear 1450ms forwards;
}
.ultra-fragment {
  position: absolute;
  inset: 0;
  overflow: hidden;
  clip-path: var(--clip);
  opacity: 0;
  transform: translate3d(calc((var(--piece) - 3.5) * 22px), calc((3.5 - var(--piece)) * 24px), 100px) rotateZ(calc((var(--piece) - 3.5) * 13deg)) scale(.72);
  animation: ultra-fragment-form 1050ms cubic-bezier(.16,.9,.22,1) calc(1450ms + var(--piece) * 35ms) both;
}
.ultra-fragment img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  filter: brightness(1.35) drop-shadow(0 0 12px var(--badge-accent));
}
.ultra-badge-tilt {
  position: absolute;
  inset: 0;
  transform-style: preserve-3d;
  animation: ultra-badge-entrance 1500ms cubic-bezier(.12,.85,.18,1) 1450ms both;
}
.ultra-badge-float {
  position: absolute;
  inset: 7%;
  animation: ultra-float 4.5s ease-in-out 3s infinite alternate;
}
.ultra-badge-image {
  position: relative;
  width: 100%;
  height: 100%;
  filter: drop-shadow(0 25px 24px rgba(0,0,0,.58)) drop-shadow(0 0 24px color-mix(in srgb, var(--badge-accent) 44%, transparent));
}
.ultra-badge-image > img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  user-select: none;
  -webkit-user-drag: none;
}
.ultra-image-shine {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(112deg, transparent 35%, rgba(255,255,255,.05) 43%, rgba(255,255,255,.92) 50%, rgba(255,255,255,.08) 57%, transparent 66%);
  background-size: 260% 100%;
  background-position: 150% 0;
  mix-blend-mode: screen;
  -webkit-mask-image: var(--badge-mask, none);
  mask-image: var(--badge-mask, none);
  -webkit-mask-size: contain;
  mask-size: contain;
  -webkit-mask-repeat: no-repeat;
  mask-repeat: no-repeat;
  -webkit-mask-position: center;
  mask-position: center;
  animation: ultra-shine 4.2s ease-in-out 3s infinite;
}
.ultra-image-glint {
  position: absolute;
  left: 50%;
  top: 48%;
  width: 9%;
  aspect-ratio: 1;
  border-radius: 50%;
  background: white;
  opacity: 0;
  filter: blur(12px);
  box-shadow: 0 0 24px 12px var(--badge-accent);
  animation: ultra-glint 3.8s ease-in-out 2.8s infinite;
}
.ultra-copy { width: 100%; margin-top: -3px; }
.ultra-unlocked {
  color: color-mix(in srgb, var(--badge-accent) 78%, white);
  font: 800 11px/1.4 system-ui, sans-serif;
  letter-spacing: .28em;
  text-shadow: 0 0 18px color-mix(in srgb, var(--badge-accent) 70%, transparent);
  animation: ultra-rise 650ms cubic-bezier(.16,1,.3,1) 2050ms both;
}
.ultra-unlocked span { padding: 0 7px; }
.ultra-title {
  margin: 9px 0 0;
  color: #fff;
  font: 900 clamp(28px, 7vw, 44px)/1.05 system-ui, sans-serif;
  letter-spacing: -.045em;
  text-shadow: 0 3px 0 rgba(0,0,0,.35), 0 0 30px color-mix(in srgb, var(--badge-accent) 55%, transparent);
  animation: ultra-title-in 850ms cubic-bezier(.16,1,.3,1) 2200ms both;
}
.ultra-title-underline {
  width: 86px;
  height: 2px;
  margin: 14px auto 0;
  background: linear-gradient(90deg, transparent, var(--badge-accent), white, var(--badge-accent), transparent);
  box-shadow: 0 0 13px var(--badge-accent);
  transform: scaleX(0);
  animation: ultra-line-in 700ms ease-out 2450ms both;
}
.ultra-description {
  max-width: 34ch;
  margin: 13px auto 21px;
  color: rgba(226,235,250,.78);
  font: 400 14px/1.55 system-ui, sans-serif;
  animation: ultra-rise 650ms ease-out 2550ms both;
}
.ultra-continue {
  display: inline-flex;
  min-width: 174px;
  align-items: center;
  justify-content: center;
  gap: 17px;
  padding: 13px 23px;
  border: 1px solid color-mix(in srgb, var(--badge-accent) 85%, white);
  border-radius: 999px;
  color: #07101c;
  background: linear-gradient(110deg, color-mix(in srgb, var(--badge-accent) 75%, white), var(--badge-accent));
  box-shadow: 0 0 22px color-mix(in srgb, var(--badge-accent) 36%, transparent), inset 0 1px 0 rgba(255,255,255,.75);
  cursor: pointer;
  font: 850 11px/1 system-ui, sans-serif;
  letter-spacing: .17em;
  transition: transform 180ms ease, box-shadow 180ms ease, filter 180ms ease;
  animation: ultra-rise 650ms ease-out 2700ms both;
}
.ultra-continue:hover { transform: translateY(-2px); filter: brightness(1.12); box-shadow: 0 0 32px color-mix(in srgb, var(--badge-accent) 60%, transparent); }
.ultra-continue:active { transform: translateY(1px) scale(.98); }
.ultra-continue:focus-visible { outline: 2px solid white; outline-offset: 4px; }
.ultra-continue-arrow { font-size: 17px; line-height: 8px; }

@keyframes ultra-backdrop-in { from { opacity: 0; backdrop-filter: blur(0); } to { opacity: 1; backdrop-filter: blur(7px); } }
@keyframes ultra-flash { 0% { opacity: 0; } 12% { opacity: .92; } 100% { opacity: 0; } }
@keyframes ultra-aura { 0% { opacity: 0; transform: scale(.2); } 65% { opacity: 1; } 100% { opacity: .72; transform: scale(1.15); } }
@keyframes ultra-aura-pulse { 0%,100% { opacity: .55; transform: scale(1); } 50% { opacity: .9; transform: scale(1.12); } }
@keyframes ultra-ray-reveal { from { opacity: 0; transform: rotate(-35deg) scale(.35); } to { opacity: .72; transform: rotate(0) scale(1); } }
@keyframes ultra-ray-spin { to { rotate: 360deg; } }
@keyframes ultra-orbit-in { from { opacity: 0; scale: .35; } to { opacity: .7; scale: 1; } }
@keyframes ultra-orbit-spin { to { rotate: 360deg; } }
@keyframes ultra-orbit-spin-reverse { to { rotate: -360deg; } }
@keyframes ultra-column { 0% { opacity: 0; transform: translate(-50%,-50%) scaleY(.05); } 40% { opacity: .9; } 100% { opacity: .12; transform: translate(-50%,-50%) scaleY(1); } }
@keyframes ultra-ground { from { opacity: 0; transform: scaleX(.2); } to { opacity: .9; transform: scaleX(1); } }
@keyframes ultra-shadow-in { 0% { opacity: 0; transform: scale(.55); } 65% { opacity: .55; } 100% { opacity: .24; transform: scale(1.1); } }
@keyframes ultra-fragments-container { to { opacity: 1; } }
@keyframes ultra-fragment-form {
  0% { opacity: 0; transform: translate3d(calc((var(--piece) - 3.5) * 22px), calc((3.5 - var(--piece)) * 24px), 100px) rotateZ(calc((var(--piece) - 3.5) * 13deg)) scale(.72); filter: blur(8px) brightness(2); }
  65% { opacity: .9; filter: blur(0) brightness(1.55); }
  100% { opacity: 0; transform: translate3d(0,0,0) rotateZ(0) scale(1); filter: blur(0) brightness(1); }
}
@keyframes ultra-badge-entrance {
  0% { opacity: 0; transform: translateZ(-260px) scale(.35) rotateY(680deg) rotateX(35deg); filter: blur(15px) brightness(2.2); }
  58% { opacity: 1; filter: blur(0) brightness(1.55); }
  78% { transform: translateZ(35px) scale(1.08) rotateY(-12deg) rotateX(-4deg); }
  100% { opacity: 1; transform: translateZ(0) scale(1) rotateY(0) rotateX(0); filter: none; }
}
@keyframes ultra-float { from { transform: translateY(0) rotateZ(-.6deg); } to { transform: translateY(-9px) rotateZ(.6deg); } }
@keyframes ultra-shine { 0%,35% { background-position: 150% 0; } 65%,100% { background-position: -150% 0; } }
@keyframes ultra-glint { 0%,20%,100% { opacity: 0; transform: scale(.3); } 35% { opacity: .85; transform: scale(1.4); } 48% { opacity: .08; transform: scale(2.2); } }
@keyframes ultra-rise { from { opacity: 0; transform: translateY(18px); filter: blur(7px); } to { opacity: 1; transform: translateY(0); filter: blur(0); } }
@keyframes ultra-title-in { from { opacity: 0; transform: translateY(22px) scale(.88); filter: blur(10px); } to { opacity: 1; transform: translateY(0) scale(1); filter: blur(0); } }
@keyframes ultra-line-in { to { transform: scaleX(1); } }
@keyframes ultra-stage-shake {
  0%,100% { translate: 0 0; }
  20% { translate: -2px 1px; }
  40% { translate: 2px -1px; }
  60% { translate: -1px 2px; }
  80% { translate: 1px -1px; }
}
@media (max-width: 520px) {
  .ultra-badge { padding: 16px; }
  .ultra-stage { width: min(80vw, 300px); margin-bottom: 2px; }
  .ultra-overline { font-size: 9px; letter-spacing: .22em; }
  .ultra-description { margin-bottom: 17px; font-size: 13px; }
}
@media (prefers-reduced-motion: reduce) {
  .ultra-badge *, .ultra-badge *::before, .ultra-badge *::after {
    animation-duration: .01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .01ms !important;
  }
  .ultra-particles, .ultra-flash, .ultra-scanlines { display: none; }
}
`;
