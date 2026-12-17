import { type ReactNode, useEffect, useRef } from 'react';
import { useFinePointer, useReducedMotion } from '../lib/usePreferences';

interface MagneticButtonProps {
  children: ReactNode;
  onClick?: () => void;
  className?: string;
  maxPull?: number;
  type?: 'button' | 'submit';
  disabled?: boolean;
}

export function MagneticButton({
  children,
  onClick,
  className = '',
  maxPull = 8,
  type = 'button',
  disabled = false,
}: MagneticButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const rafRef = useRef<number | null>(null);
  const reduced = useReducedMotion();
  const fine = useFinePointer();
  const active = !reduced && fine && !disabled;

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!active || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const dx = ((e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)) * maxPull;
    const dy = ((e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)) * maxPull;
    const clampedX = Math.max(-maxPull, Math.min(maxPull, dx));
    const clampedY = Math.max(-maxPull, Math.min(maxPull, dy));

    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      if (ref.current) {
        ref.current.style.transform = `translate3d(${clampedX.toFixed(2)}px, ${clampedY.toFixed(2)}px, 0)`;
      }
    });
  };

  const handleLeave = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    if (ref.current) {
      ref.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
  };

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      onClick={onClick}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      className={`transition-transform duration-200 ease-out will-change-transform ${className}`}
    >
      {children}
    </button>
  );
}
