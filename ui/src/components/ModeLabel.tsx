export type ModeLabelKind = 'DEMO' | 'REPLAY' | 'PRELIMINARY';

const SIZE = {
  sm: 'rounded border-2 px-1.5 py-px text-xs',
  xl: 'rounded-[10px] border-[3px] px-[16px] py-[2px] text-[32px]',
};

/**
 * DEMO, REPLAY and PRELIMINARY are honesty labels: whenever the condition holds they stay visible.
 * PRELIMINARY gets a dashed border because its results are not final.
 */
export function ModeLabel({
  kind,
  size = 'sm',
}: {
  kind: ModeLabelKind;
  size?: keyof typeof SIZE;
}) {
  return (
    <span
      className={`inline-block border-ink bg-raised font-bold tracking-wider text-ink ${
        kind === 'PRELIMINARY' ? 'border-dashed' : ''
      } ${SIZE[size]}`}
    >
      {kind}
    </span>
  );
}
