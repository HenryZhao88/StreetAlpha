import { cameras } from '../lib/camera';
import { pilotObservations } from '../lib/data';
import { listingsData } from '../lib/data';

export function Welcome({ onDemo, onClose }: { onDemo: () => void; onClose: () => void }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet welcome" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-body">
          <p className="welcome-eyebrow">StreetAlpha</p>
          <h2>Which storefront gives you the most foot traffic for the rent?</h2>
          <p className="welcome-lead">
            A busy street is not automatically a good deal. Fifth Avenue has more people walking past
            than Lexington, and rent to match. StreetAlpha puts the two numbers side by side so you can
            see what you are actually buying.
          </p>

          <div className="welcome-steps">
            <div>
              <span className="n">1</span>
              <b>Say what you are opening</b>
              <p>A coffee shop cares about the morning. A boutique cares about Saturday.</p>
            </div>
            <div>
              <span className="n">2</span>
              <b>Set your budget</b>
              <p>Filter by what you can pay a month and the space you need.</p>
            </div>
            <div>
              <span className="n">3</span>
              <b>Compare the shortlist</b>
              <p>Every number shows its source and its arithmetic.</p>
            </div>
          </div>

          <div className="welcome-data">
            <b>Where the numbers come from</b>
            <ul>
              <li>
                Sidewalk counts at {pilotObservations.length} points on the pilot corridor, from NYC DOT
              </li>
              <li>Hourly subway ridership on the same blocks, from the MTA</li>
              <li>
                People counted at {cameras.length} Manhattan traffic cameras, by this app. These
                measure the junction they sit on, not a blockfront, so they sit beside the storefront
                comparison rather than inside it
              </li>
              <li>
                {listingsData.listings.length} blockfronts on the corridor holding{' '}
                {listingsData.listings.reduce((n, l) => n + l.addresses.length, 0)} real storefront
                addresses, from the NYC Department of Finance storefront registry, priced at the
                median rent per square foot paid in their own census tract
              </li>
            </ul>
          </div>

          <div className="welcome-actions">
            <button className="btn" onClick={onDemo}>
              Show me an example
            </button>
            <button className="btn ghost" onClick={onClose}>
              Let me explore
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
