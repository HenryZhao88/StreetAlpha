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
            Stills from{' '}
            <a href={camera.source.url} target="_blank" rel="noreferrer">
              public NYC DOT traffic cameras
            </a>
            , every one of the {cameras.length} online in Manhattan. StreetAlpha runs an object
            detection model, {camera.source.model}, over each frame and records how many people it
            finds above a confidence of {camera.source.threshold}. A long running collector sweeps the
            whole island every {Math.round(camera.source.sweepSeconds / 60)} minutes and samples the
            pilot corridor cameras every {camera.source.intervalSeconds} seconds, appending every
            reading to a log on disk, so the record grows for as long as it is left running.
          </p>
          <p>
            This is the only street-level pedestrian measure here that updates continuously, and the
            only one that covers the whole borough rather than a handful of count sites. You can
            reproduce it live: open any camera and press the button to pull a fresh frame and count it
            on the spot.
          </p>
          <p>
            A 352x240 frame puts someone down the block at a few pixels tall, and on a busy frame the
            detector runs out of object slots before it runs out of people. We slice each frame into
            overlapping tiles so every tile gets its own budget, which finds noticeably more of a
            crowd. When that slicing keeps finding more people, the reading is marked as a floor and
            shown as "at least N".
          </p>
          <p>
            The model also tends to draw two boxes on one person, a torso and a whole body, whose
            overlap is too small for ordinary suppression to spot. Folding away boxes that sit mostly
            inside a better one cut a Central Park frame from 51 detections to 30 without losing
            anyone. That correction is what makes it safe to count at a lower confidence, which in
            turn recovers people the old setting was throwing away: on a pedestrian street, dropping
            the bar roughly doubles the count, while on a camera pointed at bollards it barely moves,
            because the bollards were already being counted confidently.
          </p>
          <p>
            Each camera also learns how tall a person looks in each part of its picture. The ground
            is a plane, so someone further away sits higher in the frame and appears smaller, and
            that fall off is predictable once you have watched a camera for a while. Boxes that are
            the wrong size for where they sit, a fragment of a person or a box stretched over a rider
            and their bike, are dropped. This is the standard post-processing step for a fixed
            surveillance camera, though at 352x240 it only catches clear outliers.
          </p>
          <p>
            On the corridor cameras we do it the way it is meant to be done. Agencies that count
            pedestrians properly do not count boxes in a frame at all: they follow each person
            through video and count them once. These cameras serve stills, but they refresh about
            every two seconds, so we fetch a burst of a dozen frames and track people through it.
            Each person is then counted once however many boxes they drew, anything that never moved
            across the burst is set aside as a fixed object, and detections too brief to believe are
            dropped. What comes out is a flow, people per minute, which is what a shop cares about
            rather than how many happened to be in one photograph.
          </p>
          <p>
            The first measurements landed close to the city's own. On a Saturday afternoon the two
            cameras nearest DOT's Fifth Avenue screenline read 83 and 69 people a minute against the
            91 a minute DOT counted there. The two are not measuring quite the same thing, since DOT
            watches one pavement mid-block and a camera sees a whole junction, so cameras at
            junctions read higher. Away from the corridor, where a burst is too expensive to run,
            counts are still per frame, and published accuracy for that runs from about 30 to 90
            percent and is worst in crowds.
          </p>
          <p>
            The cost is that in a genuinely packed crowd, two people shoulder to shoulder can be
            merged into one, so the busiest frames read low. We would rather undercount a crush than
            report one person four times.
          </p>
          <p>
            None of this makes a per frame count exact. It is best read as an index of how busy a
            place is, compared against other places and other times, rather than a census.
          </p>
          <p>
            The opposite failure is worse. A generic detector cannot tell a standing person from a
            bollard, a sign post, a hydrant or a traffic cone: at this resolution they are all narrow
            vertical shapes of roughly human proportions, and confidence does not separate them. What
            does is time. A pole occupies the same few pixels in every frame all day, so we keep a
            short history per camera and treat a spot that keeps producing a detection as a fixed
            object rather than a stream of different people. It is tuned so that a genuinely busy
            pavement loses nothing, which means some street furniture still gets counted.
          </p>
          <p>
            Some cameras are not counting people at all. A camera pointed at a motorway, a bridge
            deck or a line of bollards produces detections that no filter can clean up, because at
            eight pixels wide a bollard genuinely does look like a person. Those cameras give
            themselves away by the clock: real pedestrian traffic across Manhattan is quiet at four in
            the morning and busy at midday, so we score every camera on how well its own daily shape
            matches the city's. Fifth Avenue at 42nd, 49th and 57th score 0.97. The West Side Highway
            at 49th scores below zero. Cameras that fail this test are marked in the app as unusable
            rather than quietly averaged in. All nine cameras on the pilot corridor pass.
          </p>
          <p>
            At night this method reaches its limit and we say so rather than dress it up. Measured on
            these frames, real pedestrians score between 0.47 and 0.60 while poles and barriers score
            as high as 0.92, so no confidence threshold separates them; the frames are also too noisy
            for frame to frame movement to help. Counts taken from dark frames are marked in the app
            and should be read as indicative. The daylight hours, which are the ones a shop actually
            trades in, are where these counts are worth something. We only count detections above a confidence of{' '}
            {camera.source.threshold} that are taller than they are wide and a sensible size for a
            person, and we mark frames that are simply too dark to trust. A count from a rainy night
            is worth far less than one taken in daylight, and the app says so rather than quietly
            reporting a crowd that was never there.
          </p>
          <p className="muted">{camera.source.limits}</p>
          <p>
            We count people and nothing else. No faces, no identities, no demographics, no vehicles or
            plates, and no attempt to follow anyone between frames or between cameras. Only the number
            per frame is stored; the frames themselves are kept only as a handful of bundled examples
            so the demo works without live access.
          </p>

          <h3 className="section-title">Transit</h3>
          <p>
            <a href={subway.source.url} target="_blank" rel="noreferrer">
              {subway.source.name}
            </a>{' '}
            from {subway.source.publisher}, retrieved {shortDate(subway.source.retrieved)}.
          </p>

          <h3 className="section-title">Hourly activity, MTA subway ridership</h3>
          <p>
            <a href={timeseries.source.url} target="_blank" rel="noreferrer">
              {timeseries.source.name}
            </a>
            , {timeseries.source.publisher}, retrieved {shortDate(timeseries.source.retrieved)}. Hourly
            entries at the seven stations serving this corridor, from January 2025 onward.
          </p>
          <p>
            This is the only dense, validated, hourly measure of activity that exists for this corridor,
            which is why the time range charts use it. {timeseries.source.measure} It is shown on its own
            and is never added to, averaged with, or substituted for the sidewalk counts.
          </p>

          <h3 className="section-title">What we deliberately do not use</h3>
          <p>
            NYC DOT runs a handful of automated pedestrian counters, but they sit on park paths and
            greenways, not retail streets, they average a few hundred people a day, and the feed is
            published unvalidated. One month of the Emmons Avenue record reads about a hundred times its
            own median, including sustained counts at three in the morning. We left that data out rather
            than clean it with a rule of our own invention.
          </p>
          <p>
            NYC traffic cameras also keep no archive, only a live snapshot, so the camera counts start
            the moment the collector is switched on. What is bundled here is the window we actually
            recorded, not a reconstruction of past weeks.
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
