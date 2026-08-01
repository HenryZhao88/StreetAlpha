import { useMemo, useState } from 'react';
import { RAMP } from '../lib/scale';

export type Point = { label: string; value: number | null };

type Props = {
  data: Point[];
  kind?: 'bar' | 'line';
  height?: number;
  format?: (v: number) => string;
  tickEvery?: number;
  colorByValue?: boolean;
  emptyNote?: string;
};

const PAD = { left: 46, right: 8, top: 10, bottom: 22 };

export function Chart({
  data,
  kind = 'bar',
  height = 170,
  format = (v) => v.toLocaleString('en-US'),
  tickEvery,
  colorByValue = false,
  emptyNote = 'No data available for this range',
}: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const width = 640;

  const values = data.map((d) => d.value).filter((v): v is number => v !== null);
  const max = values.length ? Math.max(...values) : 0;
  const plotW = width - PAD.left - PAD.right;
  const plotH = height - PAD.top - PAD.bottom;

  const ticks = useMemo(() => {
    if (max <= 0) return [0];
    const step = Math.pow(10, Math.floor(Math.log10(max)));
    const nice = Math.ceil(max / step) * step;
    return [0, nice / 2, nice];
  }, [max]);
  const top = ticks[ticks.length - 1] || 1;

  const x = (i: number) => PAD.left + (data.length <= 1 ? plotW / 2 : (i / (data.length - 1)) * plotW);
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;

  if (!values.length) {
    return <p className="none" style={{ margin: '8px 0' }}>{emptyNote}</p>;
  }

  const every = tickEvery ?? Math.max(1, Math.ceil(data.length / 8));
  const barW = Math.max(1, plotW / data.length - (data.length > 60 ? 0.5 : 2));

  const linePath = data
    .map((d, i) => (d.value === null ? null : `${i === 0 ? 'M' : 'L'}${x(i)},${y(d.value)}`))
    .filter(Boolean)
    .join(' ');

  const active = hover !== null ? data[hover] : null;

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className="grid" />
            <text x={PAD.left - 6} y={y(t) + 4} className="axis" textAnchor="end">
              {format(t)}
            </text>
          </g>
        ))}

        {kind === 'line' ? (
          <path d={linePath} className="line" />
        ) : (
          data.map((d, i) =>
            d.value === null ? null : (
              <rect
                key={d.label}
                x={x(i) - barW / 2}
                y={y(d.value)}
                width={barW}
                height={Math.max(0, PAD.top + plotH - y(d.value))}
                fill={
                  colorByValue
                    ? RAMP[Math.min(RAMP.length - 1, Math.floor((d.value / (max || 1)) * RAMP.length))]
                    : undefined
                }
                className={colorByValue ? 'bar' : 'bar plain'}
              />
            ),
          )
        )}

        {hover !== null && data[hover].value !== null && (
          <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + plotH} className="cursor" />
        )}

        {data.map((d, i) =>
          i % every === 0 ? (
            <text key={`${d.label}-t`} x={x(i)} y={height - 6} className="axis" textAnchor="middle">
              {d.label.length > 7 ? d.label.slice(5) : d.label}
            </text>
          ) : null,
        )}

        <rect
          x={PAD.left}
          y={PAD.top}
          width={plotW}
          height={plotH}
          fill="transparent"
          onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => {
            const box = (e.target as SVGRectElement).getBoundingClientRect();
            const ratio = (e.clientX - box.left) / box.width;
            setHover(Math.max(0, Math.min(data.length - 1, Math.round(ratio * (data.length - 1)))));
          }}
        />
      </svg>
      <div className={`chart-read ${active ? '' : 'idle'}`}>
        {active ? (
          <>
            <b className="mono">{active.value === null ? 'No data' : format(active.value)}</b> {active.label}
          </>
        ) : (
          'Hover the chart to read a value'
        )}
      </div>
    </div>
  );
}
