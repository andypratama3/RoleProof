import { useEffect, useRef, useState } from 'react';

/** Clipboard access needs a secure context; the local UI is served from 127.0.0.1, so it is one. */
async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  // Fallback for browsers that hide the async clipboard API: a temporary textarea + execCommand.
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.top = '-1000px';
  document.body.append(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  if (!ok) throw new Error('The browser refused to copy.');
}

interface CopyButtonProps {
  /** Called on click, so the text is always the current state of the screen. */
  text(): string;
  label: string;
  /** Accessible name when the visible label is not descriptive enough on its own. */
  description?: string;
  className?: string;
}

type CopyState = 'idle' | 'copied' | 'failed';

/** Copies text and reports the result inline; the visible label never changes width on success. */
export function CopyButton({ text, label, description, className = '' }: CopyButtonProps) {
  const [state, setState] = useState<CopyState>('idle');
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onClick = async () => {
    try {
      await copyText(text());
      setState('copied');
    } catch {
      setState('failed');
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), 2000);
  };

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={onClick}
        aria-label={description}
        className={`rounded-md border border-edge px-2 py-1 text-xs font-medium hover:bg-raised ${className}`}
      >
        {label}
      </button>
      <span role="status" aria-live="polite" className="text-xs text-muted">
        {state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : ''}
      </span>
    </span>
  );
}
