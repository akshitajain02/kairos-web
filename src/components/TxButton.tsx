import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useKairos } from '../state/useKairos';
import { AlertTriangleIcon, CheckCircleIcon } from './Icons';

interface TxButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  txKey: string;
  onClick: () => void | Promise<void>;
  disabledReason?: string | null;
  variant?: 'primary' | 'secondary' | 'danger' | 'teal';
  children: ReactNode;
}

export function TxButton({
  txKey,
  onClick,
  disabled,
  disabledReason,
  variant = 'primary',
  className = '',
  children,
  ...props
}: TxButtonProps) {
  const status = useKairos((s) => s.txStatuses[txKey]);
  const phase = status?.phase ?? 'idle';
  const isDisabled = Boolean(disabled || disabledReason || phase === 'pending');

  const variantClasses: Record<NonNullable<TxButtonProps['variant']>, string> = {
    primary: 'bg-amber text-ink hover:bg-amber/90 border-amber',
    secondary: 'bg-surface text-bone hover:bg-line/50 border-line',
    danger: 'bg-coral/15 text-coral hover:bg-coral/25 border-coral/50',
    teal: 'bg-teal/15 text-teal hover:bg-teal/25 border-teal/50',
  };

  const phaseClasses =
    phase === 'pending'
      ? 'bg-violet/20 text-violet border-violet/60 cursor-wait'
      : phase === 'success'
        ? 'bg-teal/20 text-teal border-teal/60'
        : phase === 'failure'
          ? 'bg-coral/15 text-coral border-coral/60'
          : isDisabled
            ? 'bg-surface/60 text-muted border-line/70 cursor-not-allowed opacity-70'
            : variantClasses[variant];

  return (
    <div className="relative group inline-flex flex-col">
      <button
        type="button"
        disabled={isDisabled}
        onClick={() => void onClick()}
        title={disabledReason ?? undefined}
        aria-busy={phase === 'pending'}
        className={`relative inline-flex items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors duration-150 ${phaseClasses} ${className}`}
        {...props}
      >
        {phase === 'pending' && (
          <span className="relative inline-flex h-4 w-4 items-center justify-center" aria-hidden="true">
            <svg className="h-4 w-4 animate-spin text-violet" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
              <path
                d="M12 3a9 9 0 0 1 9 9"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
          </span>
        )}
        {phase === 'success' && <CheckCircleIcon className="h-4 w-4 text-teal shrink-0" />}
        {phase === 'failure' && <AlertTriangleIcon className="h-4 w-4 text-coral shrink-0" />}
        <span>
          {phase === 'pending'
            ? 'Confirming…'
            : phase === 'success'
              ? 'Confirmed'
              : children}
        </span>
      </button>

      {disabledReason && phase === 'idle' && (
        <span
          role="tooltip"
          className="pointer-events-none mt-1 text-xs text-muted"
        >
          {disabledReason}
        </span>
      )}

      {phase === 'failure' && status?.error && (
        <p role="alert" className="mt-1.5 text-xs text-coral">
          {status.error}
        </p>
      )}
    </div>
  );
}
