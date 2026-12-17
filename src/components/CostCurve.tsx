import { motion } from 'motion/react';
import { MAX_VOTES } from '../lib/costs';
import { useReducedMotion } from '../lib/usePreferences';

interface CostCurveProps {
  maxVotes?: number;
  selectedVotes?: number;
  currentVotes?: number;
  topVotes?: number;
  mini?: boolean;
  animatedReveal?: boolean;
}

export function CostCurve({
  maxVotes = MAX_VOTES,
  selectedVotes,
  currentVotes = 0,
  topVotes = 0,
  mini = false,
  animatedReveal = false,
}: CostCurveProps) {
  const reduced = useReducedMotion();
  const width = mini ? 140 : 280;
  const height = mini ? 62 : 124;
  const padX = mini ? 8 : 16;
  const padY = mini ? 8 : 14;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const toX = (v: number) => padX + (v / maxVotes) * innerW;
  const toY = (v: number) => padY + innerH - ((v * v) / (maxVotes * maxVotes)) * innerH;

  const points: string[] = [];
  const pathSegments: string[] = [];
  for (let v = 0; v <= maxVotes; v += 1) {
    const px = toX(v).toFixed(1);
    const py = toY(v).toFixed(1);
    points.push(`${px},${py}`);
    pathSegments.push(`${v === 0 ? 'M' : 'L'}${px} ${py}`);
  }
  const polylinePoints = points.join(' ');
  const pathData = pathSegments.join(' ');
  const areaPoints = `${padX},${padY + innerH} ${polylinePoints} ${padX + innerW},${padY + innerH}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto overflow-visible"
      role="img"
      aria-label={`Quadratic cost curve from 0 to ${maxVotes} votes`}
    >
      {/* Reference baseline */}
      <line
        x1={padX}
        y1={padY + innerH}
        x2={padX + innerW}
        y2={padY + innerH}
        stroke="#242A3D"
        strokeWidth={1}
      />
      <line
        x1={padX}
        y1={padY}
        x2={padX}
        y2={padY + innerH}
        stroke="#242A3D"
        strokeWidth={1}
      />

      {/* Area fill */}
      <polygon points={areaPoints} fill="#F2B84B" fillOpacity={0.1} />

      {/* Quadratic v^2 curve */}
      {animatedReveal && !reduced ? (
        <motion.g
          style={{ transformOrigin: `${padX}px ${padY + innerH}px` }}
          initial={{ scaleX: 0, opacity: 0.25 }}
          whileInView={{ scaleX: 1, opacity: 1 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        >
          <path
            fill="none"
            stroke="#F2B84B"
            strokeWidth={mini ? 1.8 : 2.2}
            strokeLinecap="round"
            d={pathData}
          />
        </motion.g>
      ) : (
        <path
          fill="none"
          stroke="#F2B84B"
          strokeWidth={mini ? 1.8 : 2.2}
          strokeLinecap="round"
          d={pathData}
        />
      )}

      {/* Top bid marker */}
      {topVotes > 0 && topVotes <= maxVotes && (
        <circle
          cx={toX(topVotes)}
          cy={toY(topVotes)}
          r={mini ? 2.8 : 3.5}
          fill="#8B7CFF"
        />
      )}

      {/* User current bid marker */}
      {currentVotes > 0 && currentVotes <= maxVotes && (
        <circle
          cx={toX(currentVotes)}
          cy={toY(currentVotes)}
          r={mini ? 3 : 4}
          fill="#3FD0C9"
        />
      )}

      {/* Target selected bid marker */}
      {selectedVotes !== undefined && selectedVotes > 0 && selectedVotes <= maxVotes && (
        <g>
          <line
            x1={toX(selectedVotes)}
            y1={padY + innerH}
            x2={toX(selectedVotes)}
            y2={toY(selectedVotes)}
            stroke="#F2B84B"
            strokeDasharray="2 2"
            strokeWidth={1}
          />
          <circle
            cx={toX(selectedVotes)}
            cy={toY(selectedVotes)}
            r={mini ? 3.5 : 5}
            fill="#F2B84B"
            stroke="#0B0D14"
            strokeWidth={1.5}
          />
        </g>
      )}
    </svg>
  );
}
