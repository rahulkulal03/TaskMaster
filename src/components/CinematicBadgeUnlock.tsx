import React, { useEffect, useMemo } from 'react';
import { RankTier } from '../utils/ranking';

interface CinematicBadgeUnlockProps {
  show?: boolean;
  tier: RankTier;
  currentStreak: number;
  onClose: () => void;
}

export function CinematicBadgeUnlock({
  show = true,
  tier,
  currentStreak,
  onClose,
}: CinematicBadgeUnlockProps) {
  const title = `${tier.name} Rank`;
  const description = `${currentStreak} Day Streak • Day ${tier.badgeUnlockDay} Milestone — ${tier.motivation}`;
  const badgeSrc = tier.badgeImage;
  const accent = tier.accentColor || '#75d9ff';
  const rarity = `DAY ${tier.badgeUnlockDay} MILESTONE`;

  const particles = useMemo(
    () =>
      Array.from({ length: 64 }, (_, i) => ({
        id: i,
        angle: (i * 360) / 64,
        distance: 110 + ((i * 37) % 190),
        delay: `${(i % 12) * 0.025}s`,
        size: `${2 + (i % 4)}px`,
      })),
    []
  );

  useEffect(() => {
    if (!show) return;
    const keyHandler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', keyHandler);
    return () => window.removeEventListener('keydown', keyHandler);
  }, [show, onClose]);

  if (!show) return null;

  return (
    <div
      className="cbu-overlay"
      style={{ '--accent': accent } as React.CSSProperties}
      role="dialog"
      aria-modal="true"
      aria-label={`Rank unlocked: ${title}`}
      onClick={onClose}
    >
      <style>{CSS}</style>
      <div className="cbu-vignette" />
      <div className="cbu-stars" />
      <div className="cbu-portal">
        <i className="cbu-portal-ring ring-a" />
        <i className="cbu-portal-ring ring-b" />
        <i className="cbu-portal-ring ring-c" />
        <i className="cbu-portal-core" />
      </div>
      <div className="cbu-particles" aria-hidden="true">
        {particles.map((p) => (
          <i
            key={p.id}
            className="cbu-particle"
            style={
              {
                '--angle': `${p.angle}deg`,
                '--distance': `${p.distance}px`,
                '--delay': p.delay,
                '--size': p.size,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      <main className="cbu-content" onClick={(e) => e.stopPropagation()}>
        <div className="cbu-rarity">
          <span />
          {rarity}
          <span />
        </div>

        <div className="cbu-stage">
          <div className="cbu-aura" />
          <div className="cbu-beam" />
          <div className="cbu-orbit orbit-a" />
          <div className="cbu-orbit orbit-b" />
          <div className="cbu-orbit orbit-c" />
          <div className="cbu-floor" />

          <div className="cbu-medallion">
            {badgeSrc ? (
              <>
                <div className="cbu-depth depth-3">
                  <img src={badgeSrc} alt="" draggable={false} />
                </div>
                <div className="cbu-depth depth-2">
                  <img src={badgeSrc} alt="" draggable={false} />
                </div>
                <div className="cbu-depth depth-1">
                  <img src={badgeSrc} alt="" draggable={false} />
                </div>
                <div className="cbu-face">
                  <img src={badgeSrc} alt={title} draggable={false} />
                  <div className="cbu-shine" />
                  <div className="cbu-glint" />
                </div>
              </>
            ) : (
              <div className="cbu-icon">🏆</div>
            )}
          </div>
          <div className="cbu-shockwave" />
        </div>

        <section className="cbu-copy">
          <div className="cbu-unlocked">✦ &nbsp; RANK UNLOCKED &nbsp; ✦</div>
          <h2>{title}</h2>
          <div className="cbu-line" />
          <p>{description}</p>
          <button type="button" className="cbu-button" onClick={onClose} autoFocus>
            CONTINUE <span>→</span>
          </button>
        </section>
      </main>
    </div>
  );
}

const CSS = `
.cbu-overlay {
  --accent:#75d9ff; position:fixed; inset:0; z-index:99999; display:grid; place-items:center;
  overflow:hidden; padding:20px; color:#fff; isolation:isolate; perspective:1200px;
  background:radial-gradient(ellipse at 50% 42%,color-mix(in srgb,var(--accent) 18%,#172039),#080b17 52%,#020309 100%);
  font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;
  animation:cbu-fade .55s ease-out both;
}
.cbu-vignette,.cbu-stars{position:absolute;inset:0;pointer-events:none}
.cbu-vignette{z-index:-1;background:radial-gradient(ellipse,transparent 20%,#0005 68%,#000d 115%)}
.cbu-stars{opacity:.35;background-image:radial-gradient(1px 1px at 15% 20%,white 98%,transparent),radial-gradient(2px 2px at 78% 28%,var(--accent) 98%,transparent),radial-gradient(1px 1px at 68% 78%,white 98%,transparent),radial-gradient(2px 2px at 24% 75%,var(--accent) 98%,transparent);background-size:230px 210px;animation:cbu-stars 18s linear infinite}
.cbu-content{position:relative;z-index:5;display:flex;flex-direction:column;align-items:center;width:min(100%,560px);text-align:center}
.cbu-rarity{display:flex;align-items:center;gap:12px;color:color-mix(in srgb,var(--accent) 80%,white);font-size:10px;font-weight:900;letter-spacing:.28em;text-shadow:0 0 16px var(--accent);animation:cbu-rise .7s .2s both}
.cbu-rarity span{width:34px;height:1px;background:linear-gradient(90deg,transparent,var(--accent));box-shadow:0 0 9px var(--accent)}
.cbu-rarity span:last-child{transform:scaleX(-1)}
.cbu-stage{position:relative;width:min(76vw,350px);aspect-ratio:1;margin:4px 0 0;display:grid;place-items:center;transform-style:preserve-3d}
.cbu-aura{position:absolute;inset:8%;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--accent) 40%,transparent),transparent 68%);filter:blur(22px);opacity:0;animation:cbu-aura 1.5s .4s both,cbu-pulse 4s 2s infinite}
.cbu-beam{position:absolute;left:50%;top:-15%;height:130%;width:28%;transform:translateX(-50%) scaleY(.05);opacity:0;background:linear-gradient(transparent,color-mix(in srgb,var(--accent) 35%,transparent),#fff9,var(--accent),transparent);filter:blur(14px);animation:cbu-beam 1.2s .5s both}
.cbu-portal{position:absolute;left:50%;top:46%;width:min(68vw,310px);aspect-ratio:1;transform:translate(-50%,-50%);pointer-events:none}
.cbu-portal-ring,.cbu-orbit{position:absolute;inset:0;border:1px solid color-mix(in srgb,var(--accent) 75%,transparent);border-radius:50%;opacity:0;box-shadow:0 0 18px color-mix(in srgb,var(--accent) 35%,transparent),inset 0 0 15px color-mix(in srgb,var(--accent) 20%,transparent)}
.ring-a{transform:rotateX(70deg) scaleY(.72);animation:cbu-ring .9s .7s both,cbu-spin 18s 1.6s linear infinite}
.ring-b{inset:9%;transform:rotateY(68deg) scaleX(.72);border-style:dashed;animation:cbu-ring .9s .85s both,cbu-spin-rev 24s 1.6s linear infinite}
.ring-c{inset:18%;border-style:dotted;animation:cbu-ring .9s 1s both,cbu-spin 30s 1.6s linear infinite}
.cbu-portal-core{position:absolute;inset:30%;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--accent) 32%,transparent),transparent 70%);filter:blur(12px);opacity:0;animation:cbu-aura 1s .8s both}
.cbu-orbit{inset:12%;pointer-events:none}
.orbit-a{transform:rotateX(70deg);animation:cbu-ring 1s 1s both,cbu-spin 22s 2s linear infinite}
.orbit-b{inset:4%;transform:rotateY(70deg);border-style:dashed;animation:cbu-ring 1s 1.1s both,cbu-spin-rev 28s 2s linear infinite}
.orbit-c{inset:21%;border-style:dotted;animation:cbu-ring 1s 1.2s both,cbu-spin 34s 2s linear infinite}
.cbu-medallion{position:relative;z-index:3;width:80%;height:80%;transform-style:preserve-3d;opacity:0;filter:drop-shadow(0 24px 22px #0009);animation:cbu-enter 1.55s 1.05s cubic-bezier(.13,.82,.18,1) both,cbu-float 5s 2.8s ease-in-out infinite}
.cbu-depth,.cbu-face{position:absolute;inset:0;display:grid;place-items:center;transform-style:preserve-3d}
.cbu-depth img,.cbu-face img{width:100%;height:100%;object-fit:contain;user-select:none;-webkit-user-drag:none}
.cbu-depth{filter:brightness(.48) saturate(.8)}
.depth-3{transform:translateZ(-13px) translateY(7px) scale(.99)}
.depth-2{transform:translateZ(-8px) translateY(5px);filter:brightness(.62)}
.depth-1{transform:translateZ(-3px) translateY(2px);filter:brightness(.8)}
.cbu-face{transform:translateZ(5px);filter:drop-shadow(0 0 18px color-mix(in srgb,var(--accent) 35%,transparent))}
.cbu-shine{position:absolute;inset:3%;pointer-events:none;background:linear-gradient(112deg,transparent 35%,#fff1 44%,#fffe 50%,#fff1 57%,transparent 66%);background-size:250% 100%;background-position:150% 0;mix-blend-mode:screen;animation:cbu-shine 4s 2.8s ease-in-out infinite}
.cbu-glint{position:absolute;left:50%;top:43%;width:8%;aspect-ratio:1;border-radius:50%;background:white;opacity:0;filter:blur(10px);box-shadow:0 0 25px 13px var(--accent);animation:cbu-glint 3.8s 2.5s ease-in-out infinite}
.cbu-icon{display:grid;place-items:center;width:68%;height:68%;border:5px solid #eaf5ff;border-radius:28%;background:linear-gradient(145deg,#7189aa,#172944 65%,#080d18);box-shadow:inset 0 0 25px #fff5,0 0 45px var(--accent);font-size:90px;transform:translateZ(15px)}
.cbu-floor{position:absolute;left:16%;right:16%;bottom:8%;height:12%;border-radius:50%;background:radial-gradient(ellipse,color-mix(in srgb,var(--accent) 75%,transparent),transparent 70%);filter:blur(15px);opacity:0;animation:cbu-floor 1s 1.8s both}
.cbu-shockwave{position:absolute;inset:14%;border:2px solid var(--accent);border-radius:50%;opacity:0;box-shadow:0 0 22px var(--accent),inset 0 0 20px var(--accent);animation:cbu-shock .9s 2.45s ease-out both}
.cbu-particles{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:2}
.cbu-particle{position:absolute;left:50%;top:47%;width:var(--size);height:var(--size);border-radius:50%;background:var(--accent);box-shadow:0 0 8px 2px var(--accent),0 0 18px white;opacity:0;animation:cbu-particle 1.8s 2.35s var(--delay) cubic-bezier(.12,.65,.22,1) both}
.cbu-copy{width:100%;margin-top:-3px}
.cbu-unlocked{color:color-mix(in srgb,var(--accent) 78%,white);font-size:10px;font-weight:900;letter-spacing:.27em;text-shadow:0 0 18px var(--accent);animation:cbu-rise .65s 2.65s both}
.cbu-copy h2{margin:10px 0 0;font-size:clamp(29px,7vw,45px);font-weight:900;line-height:1.08;letter-spacing:-.045em;text-shadow:0 0 28px color-mix(in srgb,var(--accent) 55%,transparent);animation:cbu-title .8s 2.8s both}
.cbu-line{width:86px;height:2px;margin:13px auto 0;background:linear-gradient(90deg,transparent,var(--accent),white,var(--accent),transparent);box-shadow:0 0 13px var(--accent);transform:scaleX(0);animation:cbu-line .6s 3s both}
.cbu-copy p{max-width:32ch;margin:12px auto 19px;color:#dfe9f5cc;font-size:14px;line-height:1.55;animation:cbu-rise .65s 3.05s both}
.cbu-button{display:inline-flex;align-items:center;justify-content:center;gap:17px;min-width:165px;padding:13px 24px;border:1px solid color-mix(in srgb,var(--accent) 85%,white);border-radius:999px;color:#07101b;background:linear-gradient(110deg,color-mix(in srgb,var(--accent) 72%,white),var(--accent));box-shadow:0 0 24px color-mix(in srgb,var(--accent) 38%,transparent),inset 0 1px white;cursor:pointer;font-size:11px;font-weight:900;letter-spacing:.16em;animation:cbu-rise .65s 3.2s both;transition:transform .2s,filter .2s}
.cbu-button:hover{transform:translateY(-2px);filter:brightness(1.1);box-shadow:0 0 34px var(--accent)}
.cbu-button:focus-visible{outline:2px solid white;outline-offset:4px}
.cbu-button span{font-size:17px}
@keyframes cbu-fade{from{opacity:0}to{opacity:1}}
@keyframes cbu-stars{to{background-position:230px -210px}}
@keyframes cbu-rise{from{opacity:0;transform:translateY(17px);filter:blur(6px)}to{opacity:1;transform:translateY(0);filter:blur(0)}}
@keyframes cbu-aura{0%{opacity:0;transform:scale(.25)}65%{opacity:1}100%{opacity:.75;transform:scale(1.12)}}
@keyframes cbu-pulse{0%,100%{opacity:.55}50%{opacity:.95}}
@keyframes cbu-beam{0%{opacity:0;transform:translateX(-50%) scaleY(.05)}35%{opacity:.9}100%{opacity:.12;transform:translateX(-50%) scaleY(1)}}
@keyframes cbu-ring{from{opacity:0;scale:.35}to{opacity:.7;scale:1}}
@keyframes cbu-spin{to{rotate:360deg}}
@keyframes cbu-spin-rev{to{rotate:-360deg}}
@keyframes cbu-enter{0%{opacity:0;transform:translateZ(-350px) scale(.28) rotateY(650deg) rotateX(38deg);filter:blur(14px) brightness(2)}58%{opacity:1;filter:blur(0) brightness(1.5)}76%{transform:translateZ(40px) scale(1.09) rotateY(-13deg) rotateX(-5deg)}100%{opacity:1;transform:translateZ(0) scale(1) rotateY(0) rotateX(0);filter:none}}
@keyframes cbu-float{0%,100%{translate:0 0;rotate:0deg}50%{translate:0 -9px;rotate:.7deg}}
@keyframes cbu-shine{0%,30%{background-position:150% 0}65%,100%{background-position:-150% 0}}
@keyframes cbu-glint{0%,20%,100%{opacity:0;transform:scale(.3)}36%{opacity:.9;transform:scale(1.5)}50%{opacity:.08;transform:scale(2.3)}}
@keyframes cbu-floor{from{opacity:0;transform:scaleX(.2)}to{opacity:.9;transform:scaleX(1)}}
@keyframes cbu-shock{0%{opacity:.9;transform:scale(.35)}100%{opacity:0;transform:scale(1.9)}}
@keyframes cbu-particle{0%{opacity:0;transform:rotate(var(--angle)) translateX(0) scale(.2)}12%{opacity:1}100%{opacity:0;transform:rotate(var(--angle)) translateX(var(--distance)) scale(.1)}}
@keyframes cbu-title{from{opacity:0;transform:translateY(20px) scale(.88);filter:blur(8px)}to{opacity:1;transform:translateY(0) scale(1);filter:blur(0)}}
@keyframes cbu-line{to{transform:scaleX(1)}}
@media(max-width:520px){.cbu-overlay{padding:14px}.cbu-stage{width:min(83vw,320px)}.cbu-rarity{font-size:9px;letter-spacing:.2em}.cbu-copy p{font-size:13px}}
@media(prefers-reduced-motion:reduce){.cbu-overlay *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
`;
