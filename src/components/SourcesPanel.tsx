import { listingsData, pedestrian, subway } from '../lib/data';
import { shortDate } from '../lib/format';
import { timeseries } from '../lib/timeseries';
import { camera, cameras } from '../lib/camera';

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
          <h3 className="section-title">Sidewalk counts</h3>
          <p>
            <a href={pedestrian.source.url} target="_blank" rel="noreferrer">
              {pedestrian.source.name}
            </a>
            , published by {pedestrian.source.publisher}. Dataset last updated{' '}
            {shortDate(pedestrian.source.datasetUpdated)}, retrieved{' '}
            {shortDate(pedestrian.source.retrieved)} and bundled with this app.
          </p>
          <p className="muted">{pedestrian.source.method}</p>
          <ul>
            <li>{pedestrian.source.windows.am}</li>
            <li>{pedestrian.source.windows.pm}</li>
            <li>{pedestrian.source.windows.md}</li>
          </ul>
          <p>
            Those are the only hours counted, and each count is a screenline on one pavement,
            mid-block. This is the measure the storefront comparison uses, because a shop sits
            mid-block rather than on a corner.
          </p>

          <h3 className="section-title">Calculated values</h3>
          <p>
            Relevant traffic, footfall per $1,000 of rent and annual rent per square foot are
            arithmetic on the figures above, shown in full on each storefront. Weekly totals multiply
            a single counted day by the days in the week, which assumes the counted day is typical.
          </p>

          <h3 className="section-title">Storefronts and rent</h3>
          <p>
            <a href={listingsData.source.url} target="_blank" rel="noreferrer">
              {listingsData.source.name}
            </a>
            , {listingsData.source.publisher}. {listingsData.source.law}, which makes the owner of
            every ground and second floor commercial premises file the unit, its size, its lease and
            its rent once a year. Reporting year {listingsData.source.reportingYear}, retrieved{' '}
            {shortDate(listingsData.source.retrieved)}. This is what tenants signed, not what
            landlords advertise.
          </p>
          <p>
            DOF publishes it as two datasets. One lists{' '}
            <a href={listingsData.source.url} target="_blank" rel="noreferrer">
              every registered storefront
            </a>{' '}
            with its address and no rent; the other gives{' '}
            <a href={listingsData.source.statsUrl} target="_blank" rel="noreferrer">
              rent and floor area
            </a>{' '}
            aggregated to census tract with no addresses. So the rent shown against an address is the
            median paid per square foot in that storefront's own census tract, a few blocks, times
            the median registered size there. Two shops in the same tract therefore carry the same
            figure: the tract is as fine as the published rent goes. Where DOF suppressed a tract for
            having too few filings, the app shows no data. A rent you enter yourself overrides it and
            is labelled as yours.
          </p>

          <h3 className="section-title">Camera counts measure junctions</h3>
          <p>
            Stills from{' '}
            <a href={camera.source.url} target="_blank" rel="noreferrer">
              public NYC DOT traffic cameras
            </a>
            , every one of the {cameras.length} online in Manhattan, with an object detection model,{' '}
            {camera.source.model}, counting the people in each frame.
          </p>
          <p>
            These cameras sit at junctions and point at the roadway. What they see is activity at an
            intersection: people crossing, waiting at the kerb, turning the corner. That is a
            different quantity from the number of people passing a shopfront in the middle of a
            block, and usually a larger one, because a junction gathers four pavements and the
            crossings between them. Camera figures are reported per junction and are not fed into the
            storefront comparison.
          </p>
          <p>
            On the {cameras.filter((c) => c.priority).length} corridor cameras the counting is done
            the way agencies do it. The cameras refresh about every two seconds, so a burst of a dozen
            frames makes a short clip, and people are followed through it and counted once each
            however many boxes they draw. Anything that does not move across the burst is set aside as
            a fixed object. The result is a flow: people per minute through that junction.
          </p>
          <p>
            Everywhere else the figure is people visible in a single frame, which cannot tell one
            person from several boxes drawn on them. Published accuracy for frame-based counting runs
            from about 30 to 90 percent and is worst in crowds. Those numbers are an index of how busy
            a junction is against other junctions and other hours.
          </p>

          <h3 className="section-title">What the camera counts get wrong</h3>
          <p>
            At this resolution a bollard, a sign post or a traffic cone is a narrow vertical shape of
            roughly human proportions, and confidence does not separate them from people. Three things
            reduce it: detections that keep appearing in the same few pixels across frames minutes
            apart are treated as fixed objects; each camera learns how tall a person looks in each
            part of its picture and drops boxes the wrong size for their position; and boxes too close
            together to be different people are merged. In a packed crowd that last rule can merge
            neighbours, so the busiest frames read low.
          </p>
          <p>
            Some cameras are not counting people at all. Pedestrian traffic across Manhattan is quiet
            at four in the morning and busy at midday, so every camera is scored on how well its own
            daily shape matches the city's. Fifth Avenue at 42nd, 49th and 57th score 0.97. The West
            Side Highway at 49th, which points at a line of bollards, scores below zero. Cameras that
            fail are marked unusable rather than averaged in. All nine corridor cameras pass.
          </p>
          <p>
            Frames taken in the dark are marked and read as indicative. Measured on night frames, real
            pedestrians scored between 0.47 and 0.60 while street furniture reached 0.92.
          </p>

          <h3 className="section-title">Hourly activity, MTA subway ridership</h3>
          <p>
            <a href={timeseries.source.url} target="_blank" rel="noreferrer">
              {timeseries.source.name}
            </a>
            , {timeseries.source.publisher}, retrieved {shortDate(timeseries.source.retrieved)}. Hourly
            entries at the seven stations serving this corridor, from January 2025 onward.{' '}
            {timeseries.source.measure} It is shown on its own and never added to the sidewalk counts.
          </p>

          <h3 className="section-title">Transit</h3>
          <p>
            <a href={subway.source.url} target="_blank" rel="noreferrer">
              {subway.source.name}
            </a>{' '}
            from {subway.source.publisher}, retrieved {shortDate(subway.source.retrieved)}.
          </p>

          <h3 className="section-title">Coverage</h3>
          <p>
            Storefront data covers one pilot corridor: the avenues between 50th and 51st Street in
            Midtown Manhattan, where NYC DOT counts pedestrians at eleven points. Camera coverage is
            Manhattan wide but measures junctions, not blockfronts. The citywide map layer shows the
            other DOT count locations, with no storefront data attached.
          </p>
        </div>
      </div>
    </div>
  );
}
