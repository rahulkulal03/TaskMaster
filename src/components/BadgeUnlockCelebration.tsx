import React from 'react';
import { RankTier } from '../utils/ranking';
import { BadgeAnimationStyleId } from '../constants';
import { BadgeRevealUnlock } from './BadgeRevealUnlock';
import { BadgeRevealUltraUnlock } from './BadgeRevealUltraUnlock';
import { BadgeImpactUnlock } from './BadgeImpactUnlock';
import { CinematicBadgeUnlock } from './CinematicBadgeUnlock';
import { BadgeUnlock3D } from './BadgeUnlock3D';

interface BadgeUnlockCelebrationProps {
  tier: RankTier | null;
  currentStreak: number;
  rankPoints?: number;
  isDark?: boolean;
  animationStyle?: BadgeAnimationStyleId;
  unlockedDate?: string;
  onClose: () => void;
}

export function BadgeUnlockCelebration({
  tier,
  currentStreak,
  rankPoints,
  animationStyle = 'cinematic_particle_reveal',
  unlockedDate,
  onClose,
}: BadgeUnlockCelebrationProps) {
  if (!tier) return null;

  if (animationStyle === 'meteor_ground_impact') {
    return (
      <BadgeImpactUnlock
        key={`${tier.id}-meteor-ground-impact`}
        tier={tier}
        currentStreak={currentStreak}
        onClose={onClose}
      />
    );
  }

  if (animationStyle === 'cinematic_particle_reveal') {
    return (
      <BadgeRevealUnlock
        key={`${tier.id}-cinematic-particle-reveal-${unlockedDate || 'unlock'}`}
        tier={tier}
        currentStreak={currentStreak}
        rankPoints={rankPoints}
        unlockedDate={unlockedDate}
        onClose={onClose}
      />
    );
  }

  if (animationStyle === 'cinematic_3d_portal') {
    return (
      <CinematicBadgeUnlock
        key={`${tier.id}-cinematic-3d-portal`}
        tier={tier}
        currentStreak={currentStreak}
        onClose={onClose}
      />
    );
  }

  if (animationStyle === 'badge_unlock_3d') {
    return (
      <BadgeUnlock3D
        key={`${tier.id}-badge-unlock-3d`}
        tier={tier}
        currentStreak={currentStreak}
        onClose={onClose}
      />
    );
  }

  return (
    <BadgeRevealUltraUnlock
      key={`${tier.id}-ultra-orbital-shatter`}
      tier={tier}
      currentStreak={currentStreak}
      onClose={onClose}
    />
  );
}
