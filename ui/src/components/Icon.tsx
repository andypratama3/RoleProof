import type { ReactNode } from 'react';
import type { CellStatus } from '../lib/outcome';

export type IconName = 'check' | 'cross' | 'no-entry' | 'question' | 'dash' | 'ring';

const PATHS: Record<IconName, ReactNode> = {
  check: <path d="M4.5 12.5 9.5 17.5 19.5 6.5" />,
  cross: <path d="M6 6 18 18M18 6 6 18" />,
  'no-entry': (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M6 6 18 18" />
    </>
  ),
  question: (
    <>
      <path d="M9 9.25a3 3 0 1 1 4.5 2.6c-.9.52-1.5 1.15-1.5 2.15v.5" />
      <path d="M12 18.5h.01" />
    </>
  ),
  dash: <path d="M6 12h12" />,
  ring: <circle cx="12" cy="12" r="7.5" strokeDasharray="2 3.2" />,
};

/** Each status has its own shape, so it never depends on color alone. */
export const STATUS_ICON: Record<CellStatus, IconName> = {
  OK: 'check',
  LEAK: 'cross',
  BLOCKED: 'no-entry',
  REVIEW: 'question',
  NOT_TESTED: 'dash',
  PENDING: 'ring',
};

/** Decorative inline SVG; the accessible text always sits next to it. */
export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {PATHS[name]}
    </svg>
  );
}
