import React from 'react';
import { motion } from 'motion/react';
import { Sparkles } from 'lucide-react';
import { RankTier } from '../utils/ranking';

export type AnimatedBadgeVariant = 'card' | 'strip' | 'list' | 'showcase';

interface AnimatedBadgeProps {
  tier: RankTier;
  variant: AnimatedBadgeVariant;
  active?: boolean;
  grayscale?: boolean;
  imgClassName?: string;
}

export function AnimatedBadge({
  tier,
  variant,
  active = true,
  grayscale = false,
  imgClassName = '',
}: AnimatedBadgeProps) {
  const isStrip = variant === 'strip';
  const isShowcase = variant === 'showcase';
  const isCard = variant === 'card';
  const showFx = active && !grayscale;

  const STRIP_OPTICAL_SCALE: Record<string, number> = {
    awakening: 1.42,
    warrior: 1.28,
    champion: 1.35,
    hunter: 1.46,
    master: 1.37,
    dominator: 1.29,
    conqueror: 1.26,
  };

  const stripScale = STRIP_OPTICAL_SCALE[tier.id] ?? 1.1;

  const baseScaleClass = isShowcase
    ? 'scale-[1.3]'
    : isStrip
    ? ''
    : 'scale-125';

  // Tier-specific main emblem motion variants (10 distinct motion personalities)
  const getEmblemMotion = () => {
    if (!showFx || isStrip) return {};

    switch (tier.id) {
      case 'awakening':
        // 1. Organic sprouting sway & breath
        return {
          animate: {
            rotate: [-3, 3, -3],
            scale: [1, 1.045, 1],
          },
          transition: {
            duration: 3.4,
            repeat: Infinity,
            ease: 'easeInOut' as const,
          },
        };

      case 'warrior':
        // 2. Electric surge snap & high-energy readiness
        return {
          animate: {
            x: [0, -1.5, 1.5, -1, 0, 0, 0],
            rotate: [0, -2, 2.2, -1, 0, 0, 0],
            scale: [1, 1.05, 1.01, 1, 1, 1, 1],
          },
          transition: {
            duration: 2.8,
            repeat: Infinity,
            times: [0, 0.06, 0.12, 0.18, 0.24, 0.7, 1],
            ease: 'easeInOut' as const,
          },
        };

      case 'champion':
        // 3. Olympic torch rhythmic rise & glow
        return {
          animate: {
            y: [0, -3.5, 0],
            scale: [1, 1.05, 1],
          },
          transition: {
            duration: 2.5,
            repeat: Infinity,
            ease: 'easeInOut' as const,
          },
        };

      case 'hunter':
        // 4. Aerodynamic falcon hover glide
        return {
          animate: {
            y: [0, -4, -1, -3, 0],
            rotate: [-1.5, 1.5, -1.5],
          },
          transition: {
            duration: 3.2,
            repeat: Infinity,
            ease: 'easeInOut' as const,
          },
        };

      case 'titan':
        // 5. Heavy monumental heartbeat pulse
        return {
          animate: {
            scale: [1, 1.075, 1, 1.03, 1],
          },
          transition: {
            duration: 2.4,
            repeat: Infinity,
            times: [0, 0.2, 0.45, 0.6, 1],
            ease: 'easeOut' as const,
          },
        };

      case 'master':
        // 6. Regal crown levitation
        return {
          animate: {
            y: [0, -4.5, 0],
            rotateY: [-6, 6, -6],
          },
          transition: {
            duration: 3.6,
            repeat: Infinity,
            ease: 'easeInOut' as const,
          },
        };

      case 'dominator':
        // 7. Fierce inferno flicker pulse
        return {
          animate: {
            scale: [1, 1.06, 1.01, 1.07, 1],
            rotate: [0, 1.5, -1.5, 1, 0],
          },
          transition: {
            duration: 1.9,
            repeat: Infinity,
            ease: 'easeInOut' as const,
          },
        };

      case 'conqueror':
        // 8. Imperial shield proud march
        return {
          animate: {
            scale: [1, 1.055, 1],
            y: [0, -2.5, 0],
          },
          transition: {
            duration: 2.8,
            repeat: Infinity,
            ease: 'easeInOut' as const,
          },
        };

      case 'legend':
        // 9. Celestial astral float
        return {
          animate: {
            y: [0, -5, 0],
            rotate: [-2, 2, -2],
            scale: [1, 1.04, 1],
          },
          transition: {
            duration: 4.0,
            repeat: Infinity,
            ease: 'easeInOut' as const,
          },
        };

      case 'elite':
      default:
        // 10. Iridescent 3D diamond prism tilt
        return {
          animate: {
            rotateY: [-10, 10, -10],
            y: [0, -4.5, 0],
            scale: [1, 1.06, 1],
          },
          transition: {
            duration: 3.2,
            repeat: Infinity,
            ease: 'easeInOut' as const,
          },
        };
    }
  };

  const emblemMotion = getEmblemMotion();

  // Ambient aura & special tier FX layer (rendered behind/around badge)
  const renderTierFx = () => {
    if (!showFx) return null;

    if (isStrip) {
      // Centered glowing aura pulse for compact Earned Badges strip
      return (
        <motion.div
          animate={{ opacity: [0.28, 0.68, 0.28], scale: [0.86, 1.06, 0.86] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute inset-1 rounded-full blur-[6px]"
          style={{ backgroundColor: tier.accentColor }}
        />
      );
    }

    switch (tier.id) {
      case 'awakening':
        return (
          <>
            <motion.div
              animate={{ scale: [0.75, 1.18], opacity: [0.6, 0] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: 'easeOut' }}
              className="pointer-events-none absolute inset-1 rounded-full border"
              style={{ borderColor: tier.accentColor }}
            />
            <motion.div
              animate={{ opacity: [0.25, 0.55, 0.25] }}
              transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute inset-2 rounded-full blur-md"
              style={{ backgroundColor: tier.accentColor }}
            />
            {(isShowcase || isCard) &&
              [-12, 14].map((xPos, i) => (
                <motion.span
                  key={i}
                  animate={{ y: [10, -16], opacity: [0, 0.9, 0], scale: [0.6, 1, 0.4] }}
                  transition={{
                    duration: 2.2,
                    delay: i * 0.9,
                    repeat: Infinity,
                    ease: 'easeOut',
                  }}
                  className="pointer-events-none absolute bottom-2 w-1.5 h-1.5 rounded-full"
                  style={{ left: `calc(50% + ${xPos}px)`, backgroundColor: '#34D399' }}
                />
              ))}
          </>
        );

      case 'warrior':
        return (
          <>
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 5, repeat: Infinity, ease: 'linear' }}
              className="pointer-events-none absolute inset-1 rounded-full border border-dashed opacity-65"
              style={{ borderColor: '#38BDF8' }}
            />
            <motion.div
              animate={{ opacity: [0.15, 0.75, 0.15, 0.65, 0.15] }}
              transition={{ duration: 2.2, repeat: Infinity, times: [0, 0.1, 0.25, 0.35, 1] }}
              className="pointer-events-none absolute inset-2 rounded-full blur-md"
              style={{ backgroundColor: '#38BDF8' }}
            />
          </>
        );

      case 'champion':
        return (
          <>
            <motion.div
              animate={{ opacity: [0.3, 0.65, 0.3], scale: [0.92, 1.06, 0.92] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute inset-2 rounded-full blur-md"
              style={{ backgroundColor: '#F59E0B' }}
            />
            <motion.div
              animate={{ x: ['-130%', '150%'], opacity: [0, 0.6, 0] }}
              transition={{ duration: 1.3, repeat: Infinity, repeatDelay: 2.2, ease: 'easeInOut' }}
              className="pointer-events-none absolute inset-0 z-20 rounded-xl"
              style={{
                background: 'linear-gradient(120deg, transparent 35%, rgba(253,224,71,0.5) 50%, transparent 65%)',
              }}
            />
          </>
        );

      case 'hunter':
        return (
          <>
            <motion.div
              animate={{ rotate: -360 }}
              transition={{ duration: 8, repeat: Infinity, ease: 'linear' }}
              className="pointer-events-none absolute inset-1 rounded-full border border-dotted opacity-70"
              style={{ borderColor: '#2DD4BF' }}
            />
            <motion.div
              animate={{ scale: [0.85, 1.12, 0.85], opacity: [0.22, 0.5, 0.22] }}
              transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute inset-2 rounded-full blur-md"
              style={{ backgroundColor: '#2DD4BF' }}
            />
          </>
        );

      case 'titan':
        return (
          <>
            <motion.div
              animate={{ scale: [0.7, 1.28], opacity: [0.7, 0] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }}
              className="pointer-events-none absolute inset-1 rounded-2xl border-2"
              style={{ borderColor: '#A855F7' }}
            />
            <motion.div
              animate={{ opacity: [0.28, 0.6, 0.28] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute inset-2 rounded-full blur-md"
              style={{ backgroundColor: '#A855F7' }}
            />
          </>
        );

      case 'master':
        return (
          <>
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 10, repeat: Infinity, ease: 'linear' }}
              className="pointer-events-none absolute inset-1 rounded-full border border-dashed opacity-60"
              style={{ borderColor: '#FBBF24' }}
            />
            <motion.div
              animate={{ opacity: [0.3, 0.65, 0.3] }}
              transition={{ duration: 2.5, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute inset-2 rounded-full blur-md"
              style={{ backgroundColor: '#FBBF24' }}
            />
            {(isShowcase || isCard) && (
              <motion.div
                animate={{ scale: [0, 1.15, 0], rotate: [0, 45, 90], opacity: [0, 1, 0] }}
                transition={{ duration: 1.8, repeat: Infinity, repeatDelay: 0.7 }}
                className="pointer-events-none absolute top-1 right-1 z-20 text-amber-300"
              >
                <Sparkles className={isShowcase ? 'w-4 h-4' : 'w-3 h-3'} />
              </motion.div>
            )}
          </>
        );

      case 'dominator':
        return (
          <>
            <motion.div
              animate={{
                scale: [0.9, 1.12, 0.95, 1.15, 0.9],
                opacity: [0.4, 0.8, 0.45, 0.85, 0.4],
              }}
              transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute inset-1.5 rounded-full blur-md"
              style={{ backgroundColor: '#EF4444' }}
            />
            {(isShowcase || isCard) &&
              [-14, 0, 14].map((xPos, i) => (
                <motion.span
                  key={i}
                  animate={{ y: [8, -20], opacity: [0, 0.95, 0], scale: [0.7, 1.1, 0.3] }}
                  transition={{
                    duration: 1.5,
                    delay: i * 0.45,
                    repeat: Infinity,
                    ease: 'easeOut',
                  }}
                  className="pointer-events-none absolute bottom-1 w-1.5 h-1.5 rounded-full bg-orange-400"
                  style={{ left: `calc(50% + ${xPos}px)` }}
                />
              ))}
          </>
        );

      case 'conqueror':
        return (
          <>
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 14, repeat: Infinity, ease: 'linear' }}
              className="pointer-events-none absolute inset-0 rounded-full opacity-35"
              style={{
                background: 'repeating-conic-gradient(from 0deg, #60A5FA55 0deg 18deg, transparent 18deg 45deg)',
                WebkitMaskImage: 'radial-gradient(circle, black 35%, transparent 72%)',
                maskImage: 'radial-gradient(circle, black 35%, transparent 72%)',
              }}
            />
            <motion.div
              animate={{ x: ['-140%', '160%'], opacity: [0, 0.65, 0] }}
              transition={{ duration: 1.2, repeat: Infinity, repeatDelay: 2.4, ease: 'easeInOut' }}
              className="pointer-events-none absolute inset-0 z-20 rounded-xl"
              style={{
                background: 'linear-gradient(115deg, transparent 35%, rgba(147,197,253,0.55) 50%, transparent 65%)',
              }}
            />
          </>
        );

      case 'legend':
        return (
          <>
            <motion.div
              animate={{ opacity: [0.35, 0.7, 0.35], scale: [0.92, 1.08, 0.92] }}
              transition={{ duration: 3.0, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute inset-1.5 rounded-full blur-md"
              style={{ backgroundColor: '#C084FC' }}
            />
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
              className="pointer-events-none absolute inset-0.5 rounded-full"
            >
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-purple-200 shadow-[0_0_8px_#E9D5FF]" />
              <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-violet-300 shadow-[0_0_8px_#C084FC]" />
            </motion.div>
          </>
        );

      case 'elite':
      default:
        return (
          <>
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 12, repeat: Infinity, ease: 'linear' }}
              className="pointer-events-none absolute inset-0 rounded-full opacity-45"
              style={{
                background: 'repeating-conic-gradient(from 0deg, #7DD3FC66 0deg 14deg, transparent 14deg 36deg)',
                WebkitMaskImage: 'radial-gradient(circle, black 35%, transparent 72%)',
                maskImage: 'radial-gradient(circle, black 35%, transparent 72%)',
              }}
            />
            <motion.div
              animate={{ rotate: -360 }}
              transition={{ duration: 7, repeat: Infinity, ease: 'linear' }}
              className="pointer-events-none absolute inset-1 rounded-full border border-dashed opacity-75"
              style={{ borderColor: '#7DD3FC' }}
            />
            <motion.div
              animate={{ x: ['-140%', '160%'], opacity: [0, 0.85, 0] }}
              transition={{ duration: 1.05, repeat: Infinity, repeatDelay: 1.9, ease: 'easeInOut' }}
              className="pointer-events-none absolute inset-0 z-20 rounded-xl"
              style={{
                background:
                  'linear-gradient(115deg, transparent 30%, rgba(255,255,255,0.65) 50%, rgba(125,211,252,0.45) 60%, transparent 72%)',
              }}
            />
          </>
        );
    }
  };

  return (
    <div
      className="relative w-full h-full flex items-center justify-center overflow-hidden rounded-[inherit]"
      style={{ perspective: 700 }}
    >
      {renderTierFx()}
      <motion.div
        {...emblemMotion}
        className="relative z-10 w-full h-full flex items-center justify-center"
        style={{ transformStyle: 'preserve-3d' }}
      >
        <img
          src={tier.badgeImage}
          alt={`${tier.name} Rank`}
          className={`w-full h-full object-contain object-center ${baseScaleClass} transition-all ${
            grayscale ? 'grayscale opacity-35' : ''
          } ${imgClassName}`}
          style={
            isStrip
              ? {
                  transform: `scale(${stripScale})`,
                  ...(showFx ? { filter: `drop-shadow(0 0 8px ${tier.glowRgba})` } : {}),
                }
              : showFx && (isShowcase || isCard)
              ? { filter: `drop-shadow(0 6px 14px ${tier.glowRgba})` }
              : undefined
          }
        />
      </motion.div>
    </div>
  );
}
