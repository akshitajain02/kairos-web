import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CostCurve } from '../components/CostCurve';
import { AwardIcon, ClockDialIcon, VesselIcon } from '../components/Icons';
import { MagneticButton } from '../components/MagneticButton';
import { useFinePointer, useReducedMotion } from '../lib/usePreferences';

const DIAL_TICKS = Array.from({ length: 24 }, (_, i) => i * 15);

export default function Landing() {
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const fine = useFinePointer();

  const heroRef = useRef<HTMLElement>(null);
  const ticksRef = useRef<HTMLDivElement>(null);
  const dialRef = useRef<HTMLDivElement>(null);
  const headlineRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const [heroVisible, setHeroVisible] = useState(true);

  // Pause hero animation when off-screen
  useEffect(() => {
    const el = heroRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        setHeroVisible(entries[0]?.isIntersecting ?? true);
      },
      { threshold: 0.05 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (reduced || !fine || !heroVisible || !heroRef.current) return;
    const rect = heroRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;

    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      if (ticksRef.current) {
        ticksRef.current.style.transform = `translate3d(${(nx * 18).toFixed(1)}px, ${(ny * 14).toFixed(1)}px, 0)`;
      }
      if (dialRef.current) {
        dialRef.current.style.transform = `translate3d(${(nx * -12).toFixed(1)}px, ${(ny * -10).toFixed(1)}px, 0)`;
      }
      if (headlineRef.current) {
        headlineRef.current.style.transform = `translate3d(${(nx * 6).toFixed(1)}px, ${(ny * 5).toFixed(1)}px, 0)`;
      }
    });
  };

  const resetParallax = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    [ticksRef.current, dialRef.current, headlineRef.current].forEach((el) => {
      if (el) el.style.transform = 'translate3d(0px, 0px, 0)';
    });
  };

  return (
    <div className="space-y-24 pb-20">
      {/* Full-viewport Hero with 3 parallax layers & 24-tick rotating observatory dial */}
      <section
        ref={heroRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={resetParallax}
        className="relative flex min-h-[calc(100vh-5rem)] flex-col items-center justify-center overflow-hidden px-4 text-center"
      >
        {/* Parallax Layer 1: Outer 24-tick observatory ring */}
        <div
          ref={ticksRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center will-change-transform transition-transform duration-300 ease-out"
        >
          <svg
            viewBox="0 0 500 500"
            className="h-[min(86vw,540px)] w-[min(86vw,540px)] text-line/80"
          >
            <circle cx="250" cy="250" r="228" fill="none" stroke="currentColor" strokeWidth="1" />
            {DIAL_TICKS.map((deg) => (
              <line
                key={deg}
                x1="250"
                y1="14"
                x2="250"
                y2={deg % 90 === 0 ? '36' : '26'}
                stroke={deg % 90 === 0 ? '#F2B84B' : 'currentColor'}
                strokeOpacity={deg % 90 === 0 ? 0.55 : 0.7}
                strokeWidth={deg % 90 === 0 ? 2 : 1.2}
                transform={`rotate(${deg} 250 250)`}
              />
            ))}
          </svg>
        </div>

        {/* Parallax Layer 2: Slowly rotating clockmaker dial */}
        <div
          ref={dialRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center will-change-transform transition-transform duration-300 ease-out"
        >
          <motion.svg
            viewBox="0 0 400 400"
            className="h-[min(70vw,420px)] w-[min(70vw,420px)]"
            animate={!reduced && heroVisible ? { rotate: 360 } : { rotate: 0 }}
            transition={
              !reduced && heroVisible
                ? { repeat: Infinity, duration: 96, ease: 'linear' }
                : { duration: 0 }
            }
          >
            <circle
              cx="200"
              cy="200"
              r="168"
              fill="none"
              stroke="#242A3D"
              strokeWidth="1.2"
              strokeDasharray="4 8"
            />
            <circle
              cx="200"
              cy="200"
              r="122"
              fill="none"
              stroke="#F2B84B"
              strokeOpacity="0.22"
              strokeWidth="1"
            />
            <line
              x1="200"
              y1="200"
              x2="200"
              y2="54"
              stroke="#F2B84B"
              strokeOpacity="0.45"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <circle cx="200" cy="54" r="3.5" fill="#F2B84B" fillOpacity="0.7" />
          </motion.svg>
        </div>

        {/* Parallax Layer 3: Foreground Headline & Magnetic CTA */}
        <div
          ref={headlineRef}
          className="relative z-10 max-w-2xl space-y-6 will-change-transform transition-transform duration-300 ease-out"
        >
          <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/90 px-3.5 py-1 font-mono text-xs uppercase tracking-widest text-amber">
            <ClockDialIcon className="h-3.5 w-3.5" />
            Quadratic Resource Allocation
          </p>

          <h1 className="font-display text-4xl font-semibold tracking-tight text-bone sm:text-6xl">
            Fair time on shared things.
          </h1>

          <p className="mx-auto max-w-xl text-base text-muted sm:text-lg">
            Lab GPUs, 3D printers, and acoustic rooms scheduled by truthful second-price
            quadratic bidding—where showing up unlocks your change and no-shows fund the commons.
          </p>

          <div className="pt-2">
            <MagneticButton
              onClick={() => navigate('/resources')}
              className="inline-flex items-center gap-2.5 rounded-xl border border-amber bg-amber px-7 py-3.5 text-sm font-semibold text-ink shadow-lg hover:bg-amber/90"
            >
              <span>Enter Kairos</span>
              <span aria-hidden="true">→</span>
            </MagneticButton>
          </div>
        </div>
      </section>

      {/* Three scroll-reveal explanatory sections */}
      <section className="mx-auto grid max-w-5xl grid-cols-1 gap-6 px-4 md:grid-cols-3">
        <motion.article
          initial={reduced ? { opacity: 1 } : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.35 }}
          className="rounded-2xl border border-line bg-surface p-6 flex flex-col justify-between gap-5"
        >
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-amber">01 · Quadratic Cost</p>
            <h2 className="mt-2 font-display text-xl font-semibold text-bone">
              Voices scale gently, dominance costs²
            </h2>
            <p className="mt-2 text-sm text-muted">
              Casting <span className="font-mono text-bone">v</span> votes locks{' '}
              <span className="font-mono text-amber">v² × 0.001 ETH</span> (max 20 votes). Small
              needs stay cheap; hoarding slots gets exponentially expensive.
            </p>
          </div>
          <div className="rounded-xl border border-line/70 bg-ink/70 p-3">
            <CostCurve animatedReveal selectedVotes={12} currentVotes={5} />
          </div>
        </motion.article>

        <motion.article
          initial={reduced ? { opacity: 1 } : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.35, delay: reduced ? 0 : 0.08 }}
          className="rounded-2xl border border-line bg-surface p-6 flex flex-col justify-between gap-5"
        >
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-teal">02 · Second-Price</p>
            <h2 className="mt-2 font-display text-xl font-semibold text-bone">
              Win the slot, pay the runner-up
            </h2>
            <p className="mt-2 text-sm text-muted">
              When bidding closes, the highest bidder wins (earlier bids break ties) and settles at
              the second-highest bid cost. Losers claim a 100% refund right away.
            </p>
          </div>
          <div className="rounded-xl border border-line/70 bg-ink/70 p-4 space-y-2 font-mono text-xs">
            <div className="flex justify-between text-muted">
              <span>Top bid (10 votes)</span>
              <span className="text-bone">0.100 ETH locked</span>
            </div>
            <div className="flex justify-between text-teal">
              <span>2nd bid (6 votes)</span>
              <span>0.036 ETH price</span>
            </div>
            <div className="border-t border-line pt-2 flex justify-between text-amber">
              <span>Refund on check-in</span>
              <span>+0.064 ETH</span>
            </div>
          </div>
        </motion.article>

        <motion.article
          initial={reduced ? { opacity: 1 } : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.35, delay: reduced ? 0 : 0.16 }}
          className="rounded-2xl border border-line bg-surface p-6 flex flex-col justify-between gap-5"
        >
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-coral">
              03 · Forfeit to Commons
            </p>
            <h2 className="mt-2 font-display text-xl font-semibold text-bone">
              Show up or fund the workshop
            </h2>
            <p className="mt-2 text-sm text-muted">
              The steward checks in the winner on arrival to release their excess stake. A no-show
              forfeits the entire locked deposit into the resource&apos;s commons vessel.
            </p>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-line/70 bg-ink/70 p-4">
            <div className="flex items-center gap-2.5 text-teal text-xs">
              <AwardIcon className="h-5 w-5" />
              <span>Attended → Refunded</span>
            </div>
            <div className="flex items-center gap-2.5 text-coral text-xs">
              <VesselIcon className="h-5 w-5" />
              <span>No-Show → Commons</span>
            </div>
          </div>
        </motion.article>
      </section>
    </div>
  );
}
