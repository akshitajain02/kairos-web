import { useEffect, useMemo, useRef, useState } from 'react';
import type { Resource, Slot, UserSlotPosition } from '../lib/client/KairosClient';
import { formatUnixDayLabel, startOfDayUnix } from '../lib/time';
import { useFinePointer, useReducedMotion } from '../lib/usePreferences';
import { Skeleton } from './Skeleton';
import { SlotCell } from './SlotCell';
import { TimeLens } from './TimeLens';

interface SlotBoardProps {
  resource: Resource | null;
  slots: Slot[];
  positions: Record<string, UserSlotPosition>;
  contractTime: number;
  maxVotes: number;
  loading: boolean;
  selectedSlotId: string | null;
  pulsedSlotId: string | null;
  onSelectSlot: (slotId: string) => void;
}

export function SlotBoard({
  resource,
  slots,
  positions,
  contractTime,
  maxVotes,
  loading,
  selectedSlotId,
  pulsedSlotId,
  onSelectSlot,
}: SlotBoardProps) {
  const fine = useFinePointer();
  const reduced = useReducedMotion();
  const lensEnabled = fine && !reduced;

  const gridRef = useRef<HTMLDivElement>(null);
  const cellRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const touchStartX = useRef<number | null>(null);

  // TimeLens rAF + lerp state (stored in refs to avoid React re-renders per frame)
  const [lensVisible, setLensVisible] = useState(false);
  const [lensDwell, setLensDwell] = useState(false);
  const [lensPos, setLensPos] = useState({ x: 0, y: 0 });
  const [hoveredSlotId, setHoveredSlotId] = useState<string | null>(null);

  const targetRef = useRef({ x: 0, y: 0 });
  const currentRef = useRef({ x: 0, y: 0 });
  const activeHoverRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const dwellTimerRef = useRef<number | null>(null);

  const resourceSlots = useMemo(() => {
    if (!resource) return [];
    return slots
      .filter((s) => s.resourceId === resource.id)
      .sort((a, b) => Number(a.start - b.start));
  }, [resource, slots]);

  // Build day columns: 7-day window around contractTime + any extra days with slots
  const days = useMemo(() => {
    const DAY = 86400;
    const todayStart = startOfDayUnix(contractTime);
    const daySet = new Set<number>();
    for (let d = -2; d <= 4; d += 1) {
      daySet.add(todayStart + d * DAY);
    }
    for (const s of resourceSlots) {
      daySet.add(startOfDayUnix(Number(s.start)));
    }
    return Array.from(daySet).sort((a, b) => a - b);
  }, [contractTime, resourceSlots]);

  // Mobile single-day tab index (default to today once on load)
  const [mobileDayIdx, setMobileDayIdx] = useState(0);
  const didInitMobileDayRef = useRef(false);
  useEffect(() => {
    if (didInitMobileDayRef.current || days.length === 0) return;
    const todayStart = startOfDayUnix(contractTime);
    const idx = days.findIndex((d) => d === todayStart);
    if (idx >= 0) {
      setMobileDayIdx(idx);
      didInitMobileDayRef.current = true;
    }
  }, [days, contractTime]);

  // Hour rows present across slots (or sensible defaults)
  const hours = useMemo(() => {
    const hourSet = new Set<number>();
    for (const s of resourceSlots) {
      const d = new Date(Number(s.start) * 1000);
      hourSet.add(d.getHours());
    }
    if (hourSet.size === 0) {
      return [9, 12, 15, 18];
    }
    return Array.from(hourSet).sort((a, b) => a - b);
  }, [resourceSlots]);

  // Map (dayStart, hour) -> Slot[]
  const cellMap = useMemo(() => {
    const map = new Map<string, Slot[]>();
    for (const s of resourceSlots) {
      const startSec = Number(s.start);
      const dayKey = startOfDayUnix(startSec);
      const hour = new Date(startSec * 1000).getHours();
      const key = `${dayKey}:${hour}`;
      const list = map.get(key) ?? [];
      list.push(s);
      map.set(key, list);
    }
    return map;
  }, [resourceSlots]);

  // Stop lens rAF cleanly on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (dwellTimerRef.current !== null) window.clearTimeout(dwellTimerRef.current);
    };
  }, []);

  const resetDwellTimer = () => {
    setLensDwell(false);
    if (dwellTimerRef.current !== null) {
      window.clearTimeout(dwellTimerRef.current);
    }
    dwellTimerRef.current = window.setTimeout(() => {
      if (activeHoverRef.current) {
        setLensDwell(true);
      }
    }, 600);
  };

  const startLensLoop = () => {
    if (rafRef.current !== null) return;
    const step = () => {
      if (!activeHoverRef.current) {
        rafRef.current = null;
        return;
      }
      const dx = targetRef.current.x - currentRef.current.x;
      const dy = targetRef.current.y - currentRef.current.y;
      currentRef.current.x += dx * 0.22;
      currentRef.current.y += dy * 0.22;
      setLensPos({ x: currentRef.current.x, y: currentRef.current.y });
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!lensEnabled || !gridRef.current) return;
    const rect = gridRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const movedDist = Math.hypot(x - targetRef.current.x, y - targetRef.current.y);
    targetRef.current = { x, y };

    if (!activeHoverRef.current) {
      activeHoverRef.current = true;
      currentRef.current = { x, y };
      setLensVisible(true);
      startLensLoop();
    }

    const targetEl = (e.target as HTMLElement | null)?.closest('[data-slot-id]');
    const nextSlotId = targetEl?.getAttribute('data-slot-id') ?? null;

    if (nextSlotId !== hoveredSlotId || movedDist > 6) {
      setHoveredSlotId(nextSlotId);
      if (nextSlotId) {
        resetDwellTimer();
      } else {
        setLensDwell(false);
        if (dwellTimerRef.current !== null) window.clearTimeout(dwellTimerRef.current);
      }
    }
  };

  const handlePointerLeave = () => {
    activeHoverRef.current = false;
    setLensVisible(false);
    setLensDwell(false);
    setHoveredSlotId(null);
    if (dwellTimerRef.current !== null) window.clearTimeout(dwellTimerRef.current);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  // Keyboard arrow navigation across visible slots in the grid
  const navigateFrom = (currentSlot: Slot, dir: 'up' | 'down' | 'left' | 'right') => {
    const startSec = Number(currentSlot.start);
    const curDayIdx = days.indexOf(startOfDayUnix(startSec));
    const curHourIdx = hours.indexOf(new Date(startSec * 1000).getHours());
    if (curDayIdx < 0 || curHourIdx < 0) return;

    const dDay = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
    const dHour = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;

    let r = curHourIdx + dHour;
    let c = curDayIdx + dDay;

    while (r >= 0 && r < hours.length && c >= 0 && c < days.length) {
      const candidates = cellMap.get(`${days[c]}:${hours[r]}`);
      if (candidates && candidates.length > 0) {
        const target = candidates[0]!;
        const el = cellRefs.current.get(target.id.toString());
        if (el) {
          el.focus();
          return;
        }
      }
      r += dHour;
      c += dDay;
    }

    // Fallback: move to adjacent slot in chronological order if orthogonal cell is empty
    const idx = resourceSlots.findIndex((s) => s.id === currentSlot.id);
    if (idx >= 0) {
      const step = dir === 'left' || dir === 'up' ? -1 : 1;
      const next = resourceSlots[idx + step];
      if (next) {
        cellRefs.current.get(next.id.toString())?.focus();
      }
    }
  };

  const hoveredSlot = useMemo(
    () => resourceSlots.find((s) => s.id.toString() === hoveredSlotId) ?? null,
    [resourceSlots, hoveredSlotId],
  );

  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {Array.from({ length: 8 }).map((_, idx) => (
          <Skeleton key={idx} className="h-28 w-full" />
        ))}
      </div>
    );
  }

  if (!resource) {
    return (
      <div className="rounded-xl border border-line bg-surface p-8 text-center text-sm text-muted">
        Select or create a resource to inspect its schedule.
      </div>
    );
  }

  const clampedMobileIdx = Math.max(0, Math.min(days.length - 1, mobileDayIdx));
  const activeMobileDay = days[clampedMobileIdx] ?? days[0] ?? startOfDayUnix(contractTime);
  const mobileDaySlots = resourceSlots.filter(
    (s) => startOfDayUnix(Number(s.start)) === activeMobileDay,
  );

  return (
    <div>
      {/* Mobile Day Tabs + Swipe Container (< md) */}
      <div className="md:hidden">
        <div
          role="tablist"
          aria-label="Schedule days"
          className="flex gap-1.5 overflow-x-auto pb-2"
        >
          {days.map((d, idx) => {
            const count = resourceSlots.filter(
              (s) => startOfDayUnix(Number(s.start)) === d,
            ).length;
            const active = idx === clampedMobileIdx;
            return (
              <button
                key={d}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMobileDayIdx(idx)}
                className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-amber bg-amber/15 text-amber'
                    : 'border-line bg-surface text-muted'
                }`}
              >
                {formatUnixDayLabel(d)}
                {count > 0 && (
                  <span className="ml-1.5 font-mono text-[10px] opacity-80">({count})</span>
                )}
              </button>
            );
          })}
        </div>

        <div
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return;
            const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
            const delta = endX - touchStartX.current;
            touchStartX.current = null;
            if (Math.abs(delta) > 48) {
              if (delta < 0 && clampedMobileIdx < days.length - 1) {
                setMobileDayIdx(clampedMobileIdx + 1);
              } else if (delta > 0 && clampedMobileIdx > 0) {
                setMobileDayIdx(clampedMobileIdx - 1);
              }
            }
          }}
          className="mt-2 space-y-2.5"
        >
          {mobileDaySlots.length === 0 ? (
            <div className="rounded-xl border border-line/70 bg-surface/60 p-6 text-center text-xs text-muted">
              No slots opened for {formatUnixDayLabel(activeMobileDay)}. Swipe or tap another day.
            </div>
          ) : (
            mobileDaySlots.map((slot) => (
              <SlotCell
                key={slot.id.toString()}
                slot={slot}
                slotDurationSeconds={resource.slotSeconds}
                contractTime={contractTime}
                myVotes={positions[slot.id.toString()]?.votes ?? 0}
                maxVotes={maxVotes}
                isSelected={selectedSlotId === slot.id.toString()}
                isPulsed={pulsedSlotId === slot.id.toString()}
                isLensHovered={false}
                onSelect={() => onSelectSlot(slot.id.toString())}
              />
            ))
          )}
        </div>
      </div>

      {/* Desktop Weekly Grid (>= md) with TimeLens & Keyboard Arrow Nav */}
      <div
        ref={gridRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className="relative hidden md:block overflow-x-auto rounded-2xl border border-line bg-surface/50 p-4"
      >
        {lensEnabled && (
          <TimeLens
            visible={lensVisible}
            dwell={lensDwell}
            x={lensPos.x}
            y={lensPos.y}
            hoveredSlot={hoveredSlot}
            contractTime={contractTime}
            maxVotes={maxVotes}
          />
        )}

        <div
          className="grid gap-2.5 min-w-[760px]"
          style={{
            gridTemplateColumns: `64px repeat(${days.length}, minmax(112px, 1fr))`,
          }}
        >
          {/* Header Row */}
          <div className="flex items-end pb-2 font-mono text-[11px] uppercase tracking-wider text-muted">
            Hour
          </div>
          {days.map((d) => {
            const isToday = d === startOfDayUnix(contractTime);
            return (
              <div
                key={d}
                className={`rounded-lg border px-2.5 py-2 text-center text-xs font-medium ${
                  isToday
                    ? 'border-amber/50 bg-amber/10 text-amber'
                    : 'border-line/70 bg-ink/60 text-bone'
                }`}
              >
                {formatUnixDayLabel(d)}
                {isToday && (
                  <span className="ml-1.5 font-mono text-[10px] uppercase">Today</span>
                )}
              </div>
            );
          })}

          {/* Hour Rows */}
          {hours.map((hour) => (
            <div key={`row-${hour}`} className="contents">
              <div className="flex items-center font-mono text-xs text-muted">
                {String(hour).padStart(2, '0')}:00
              </div>
              {days.map((day) => {
                const cellSlots = cellMap.get(`${day}:${hour}`) ?? [];
                return (
                  <div
                    key={`${day}:${hour}`}
                    className="min-h-[92px] rounded-xl border border-dashed border-line/40 bg-ink/30 p-1 flex flex-col gap-1.5"
                  >
                    {cellSlots.map((slot) => {
                      const sid = slot.id.toString();
                      return (
                        <SlotCell
                          key={sid}
                          slot={slot}
                          slotDurationSeconds={resource.slotSeconds}
                          contractTime={contractTime}
                          myVotes={positions[sid]?.votes ?? 0}
                          maxVotes={maxVotes}
                          isSelected={selectedSlotId === sid}
                          isPulsed={pulsedSlotId === sid}
                          isLensHovered={hoveredSlotId === sid}
                          onSelect={() => onSelectSlot(sid)}
                          onKeyNavigate={(dir) => navigateFrom(slot, dir)}
                          buttonRef={(el) => {
                            if (el) cellRefs.current.set(sid, el);
                            else cellRefs.current.delete(sid);
                          }}
                        />
                      );
                    })}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {resourceSlots.length === 0 && (
          <p className="mt-4 text-center text-xs text-muted">
            No slots have been opened for this resource yet. A steward can open slots in the Steward Console.
          </p>
        )}
      </div>
    </div>
  );
}
