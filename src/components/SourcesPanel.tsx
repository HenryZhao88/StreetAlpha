import { counters, listingsData, pedestrian, subway } from '../lib/data';
import { shortDate } from '../lib/format';
import { rampColor } from '../lib/scale';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function SourcesPanel({ onClose }: { onClose: () => void }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" style={{ maxWidth: 820 }} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>Where the numbers come from</h2>
          <button className="linkbtn" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="sheet-body">
          <h3 className="section-title">Pedestrian counts, directly observed</h3>
          <p>
            <a href={pedestrian.source.url} target="_blank" rel="noreferrer">
              {pedestrian.source.name}
            </a>
            , published by {pedestrian.source.publisher}. Dataset last updated{' '}
            {shortDate(pedestrian.source.datasetUpdated)}, retrieved {shortDate(pedestrian.source.retrieved)}{' '}
            and bundled with this app.
          </p>
          <p className="muted">{pedestrian.source.method}</p>
          <ul>
            <li>{pedestrian.source.windows.am}</li>
            <li>{pedestrian.source.windows.pm}</li>
            <li>{pedestrian.source.windows.md}</li>
          </ul>
          <p>
            Those are the only hours counted. Nothing in this app reports pedestrian activity outside
            them, and nothing fills the gaps with an estimate.
          </p>

          <h3 className="section-title">Calculated values</h3>
          <p>
            Relevant traffic, footfall per $1,000 of rent, and annual rent per square foot are all
            arithmetic on the values above. Each storefront panel shows the arithmetic. Relevant
            traffic multiplies a single counted day by the number of days in the week, which assumes
            the counted day is typical. That assumption is ours.
          </p>

          <h3 className="section-title">Rent and listings, synthetic demo data</h3>
          <p>{listingsData.source.notice}</p>
          <p>
            No rent figure here came from a broker, a registry, or a listing site. Where a demo unit
            has no rent, the app shows no data instead of an estimate, and never substitutes a
            neighborhood average for a specific storefront. You can enter a rent you have verified
            yourself, which is then labelled as yours.
          </p>

          <h3 className="section-title">Camera-derived counts</h3>
          <p>
            Not used. This build does no camera analysis of any kind, so no storefront shows
            camera-derived traffic.
          </p>

          <h3 className="section-title">Transit</h3>
          <p>
            <a href={subway.source.url} target="_blank" rel="noreferrer">
              {subway.source.name}
            </a>{' '}
            from {subway.source.publisher}, retrieved {shortDate(subway.source.retrieved)}.
          </p>

          <h3 className="section-title">What continuous counting looks like</h3>
          <p>
            NYC DOT runs automated pedestrian counters at a handful of sites, none of them on this
            corridor. Their real 15-minute counts are shown below, summed to hour of day by day of
            week over {counters.source.window}. This is what the pilot corridor does not have.
          </p>
          {counters.sites.map((site) => {
            const max = Math.max(...site.grid.flat());
            return (
              <div key={site.id} style={{ marginBottom: 18 }}>
                <h4 style={{ fontSize: 12.5, marginBottom: 6 }}>{site.name}</h4>
                <div className="heat">
                  {site.grid.map((hours, day) => (
                    <div key={day} style={{ display: 'contents' }}>
                      <span className="lab">{DAY_LABELS[day]}</span>
                      {hours.map((v, hour) => (
                        <i
                          key={hour}
                          style={{ background: rampColor(v, max) }}
                          title={`${DAY_LABELS[day]} ${hour}:00, ${v.toLocaleString('en-US')} over the period`}
                        />
                      ))}
                    </div>
                  ))}
                  <span className="lab" />
                  {Array.from({ length: 24 }, (_, h) => (
                    <span key={h} className="lab" style={{ textAlign: 'center' }}>
                      {h % 6 === 0 ? h : ''}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
          <p className="muted">
            <a href={counters.source.url} target="_blank" rel="noreferrer">
              {counters.source.name}
            </a>
            , retrieved {shortDate(counters.source.retrieved)}. {counters.source.granularity}.
          </p>

          <h3 className="section-title">Coverage</h3>
          <p>
            Storefront data covers one pilot corridor: the avenues between 50th and 51st Street in
            Midtown Manhattan, where NYC DOT counts pedestrians at eleven points. The rest of the city
            is not covered. The citywide map layer shows the other DOT count locations only, with no
            storefront data attached.
          </p>
        </div>
      </div>
    </div>
  );
}
