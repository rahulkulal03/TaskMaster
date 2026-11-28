import React from 'react';

export interface YogaIconProps extends React.SVGProps<SVGSVGElement> {
  size?: number | string;
  className?: string;
}

/**
 * Modern vector line-art Yoga & Meditation Icon
 * Designed in the exact visual language of Lucide / Feather icons (Home, Bell, Dumbbell).
 */
export const YogaIcon: React.FC<YogaIconProps> = ({
  size = 24,
  className = 'w-6 h-6',
  ...props
}) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {/* Head */}
      <circle cx="12" cy="4" r="2" />
      {/* Spine & Torso */}
      <path d="M12 6v7" />
      {/* Arms resting on knees in meditative posture */}
      <path d="m8 10-3 3 2 1" />
      <path d="m16 10 3 3-2 1" />
      {/* Lotus cross-legged foundation */}
      <path d="M4 19c2.5-3 5-3 8-1 3-2 5.5-2 8 1" />
      <path d="M7 16c2 1 3.5 1 5 1s3 0 5-1" />
    </svg>
  );
};

export default YogaIcon;
