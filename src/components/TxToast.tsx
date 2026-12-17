import { AnimatePresence, motion } from 'motion/react';
import { shortHash } from '../lib/format';
import { useReducedMotion } from '../lib/usePreferences';
import { useKairos } from '../state/useKairos';
import { AlertTriangleIcon, CheckCircleIcon, ClockDialIcon, CloseIcon } from './Icons';

export function TxToast() {
  const toasts = useKairos((s) => s.toasts);
  const dismissToast = useKairos((s) => s.dismissToast);
  const reduced = useReducedMotion();

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 pointer-events-none"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const border =
            t.kind === 'pending'
              ? 'border-violet/60'
              : t.kind === 'success'
                ? 'border-teal/60'
                : t.kind === 'error'
                  ? 'border-coral/60'
                  : 'border-amber/50';

          return (
            <motion.div
              key={t.id}
              initial={reduced ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18 }}
              role={t.kind === 'error' ? 'alert' : 'status'}
              className={`pointer-events-auto rounded-xl border ${border} bg-surface/95 px-3.5 py-3 shadow-xl backdrop-blur-sm`}
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 shrink-0">
                  {t.kind === 'pending' && (
                    <span className="inline-block h-4 w-4 rounded-full border-2 border-violet/30 border-t-violet animate-spin" />
                  )}
                  {t.kind === 'success' && <CheckCircleIcon className="h-4 w-4 text-teal" />}
                  {t.kind === 'error' && <AlertTriangleIcon className="h-4 w-4 text-coral" />}
                  {t.kind === 'info' && <ClockDialIcon className="h-4 w-4 text-amber" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-bone">{t.title}</p>
                  {t.detail && <p className="mt-0.5 text-xs text-muted break-words">{t.detail}</p>}
                  {t.txHash && (
                    <span className="mt-1.5 inline-flex items-center rounded border border-line bg-ink px-1.5 py-0.5 font-mono text-[11px] text-muted">
                      tx {shortHash(t.txHash)}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  aria-label="Dismiss notification"
                  className="rounded p-1 text-muted hover:bg-line/40 hover:text-bone"
                >
                  <CloseIcon className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
