import { statusLabel, type CellStatus } from '../lib/outcome';
import type { PolicyStatus } from '../types';
import { Icon, STATUS_ICON } from './Icon';

export interface Tone {
  /** Border, background and text classes of the status box. */
  box: string;
  /** Icon color; empty when the icon takes the box's text color. */
  icon: string;
}

/** Color of each status icon on the dark panels. */
export const STATUS_COLOR: Record<CellStatus, string> = {
  LEAK: 'text-leak',
  BLOCKED: 'text-blocked',
  REVIEW: 'text-review',
  OK: 'text-ok',
  NOT_TESTED: 'text-muted',
  PENDING: 'text-muted',
};

/** Proven findings (LEAK, BLOCKED) are solid boxes; everything else stays quiet. */
const BOX: Record<CellStatus, string> = {
  LEAK: 'border-leak bg-leak text-canvas',
  BLOCKED: 'border-blocked bg-blocked text-canvas',
  REVIEW: 'border-review/60 bg-review/10 text-ink',
  OK: 'border-ok/60 bg-ok/10 text-ink',
  NOT_TESTED: 'border-dashed border-edge text-muted',
  PENDING: 'border-dotted border-line text-muted',
};

/** Under a preliminary policy LEAK and BLOCKED are not proven, so they lose the solid fill. */
const PRELIMINARY_BOX: Partial<Record<CellStatus, string>> = {
  LEAK: 'border-leak bg-leak/15 text-ink',
  BLOCKED: 'border-blocked bg-blocked/15 text-ink',
};

export function statusTone(status: CellStatus, policyStatus: PolicyStatus): Tone {
  const preliminaryBox = policyStatus === 'preliminary' ? PRELIMINARY_BOX[status] : undefined;
  if (preliminaryBox) return { box: preliminaryBox, icon: STATUS_COLOR[status] };
  const solid = status === 'LEAK' || status === 'BLOCKED';
  return { box: BOX[status], icon: solid ? '' : STATUS_COLOR[status] };
}

/** Icon plus text, with the PRELIMINARY suffix when the policy is not approved. */
export function StatusBadge({
  status,
  policyStatus,
}: {
  status: CellStatus;
  policyStatus: PolicyStatus;
}) {
  const tone = statusTone(status, policyStatus);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border-2 px-2 py-0.5 text-sm font-semibold whitespace-nowrap ${tone.box}`}
    >
      <Icon name={STATUS_ICON[status]} className={`size-4 shrink-0 ${tone.icon}`} />
      {statusLabel(status, policyStatus)}
    </span>
  );
}
