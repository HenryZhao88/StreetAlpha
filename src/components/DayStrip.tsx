import type { WindowResult } from '../lib/metrics';
import { rampColor } from '../lib/scale';

const DAYS = [
  { key: 'weekday', label: 'Mon to Fri', windows: ['am', 'pm'] },
  { key: 'sat', label: 'Saturday', windows: ['sat'] },
  { key: 'sun', label: 'Sunday', windows: [] as string[] },
];

const HOURS: Record<string, number[]> = { am: [7, 8], pm: [16, 17, 18], sat: [12, 13] };

export function DayStrip({ windows, scaleMax }: { windows: WindowResult[]; scaleMax: number }) {
  const byId = Object.fromEntries(windows.map((w) => [w.id, w]));

  return (
    <div className="strip">
      {DAYS.map((day) => (
        <div className="strip-row" key={day.key}>
          <span className="day">{day.label}</span>
          <div className="cells">
            {Array.from({ length: 24 }, (_, hour) => {
              const wid = day.windows.find((id) => HOURS[id].includes(hour));
              const w = wid ? byId[wid] : undefined;
              if (!w || w.perHour === null) {
                return (
                  <i
                    key={hour}
                    className="cell uncounted"
                    title={`${labelHour(hour)}, ${day.label}: not counted`}
                  />
                );
              }
              return (
                <i
                  key={hour}
                  className="cell"
                  style={{ background: rampColor(w.perHour, scaleMax) }}
                  title={`${labelHour(hour)}, ${day.label}: about ${w.perHour.toLocaleString(
                    'en-US',
                  )} people per hour (${w.count?.toLocaleString('en-US')} counted over ${w.clock})`}
                />
              );
            })}
          </div>
        </div>
      ))}
      <div className="hours-axis">
        {Array.from({ length: 24 }, (_, h) => (
          <span key={h}>{h % 6 === 0 ? h : ''}</span>
        ))}
      </div>
    </div>
  );
}

function labelHour(h: number) {
  const suffix = h < 12 ? 'am' : 'pm';
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour} ${suffix}`;
}
