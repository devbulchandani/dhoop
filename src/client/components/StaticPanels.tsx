/** Method & assumptions disclosure and the page footer. */
import { ChevronDownIcon, LogoMark } from "./Icons";

export function MethodPanel() {
  return (
    <details className="method card" data-testid="method-details">
      <summary className="method-summary">
        <span className="method-summary-main">
          <span className="method-summary-title">How Dhoop calculates this</span>
          <span className="method-summary-hint">Method &amp; assumptions</span>
        </span>
        <ChevronDownIcon size={19} className="method-chevron" />
      </summary>

      <div className="method-body">
        <div className="method-lead">
          <p>
            Dhoop answers one narrow question with geometry: when is the sun both in the sky and high enough to clear
            the building opposite your spot? No forecasts, no guesswork, no hidden fudge factors.
          </p>
        </div>

        <div className="method-grid">
          <section className="method-block" aria-labelledby="method-sky">
            <h3 id="method-sky" className="method-h">
              The sky
            </h3>
            <p>
              The sun’s position — altitude above the horizon and azimuth clockwise from true north — comes from the
              NOAA solar-position equations, evaluated for the spot’s latitude, longitude and time zone.
            </p>
          </section>

          <section className="method-block" aria-labelledby="method-wall">
            <h3 id="method-wall" className="method-h">
              Your spot and the wall opposite
            </h3>
            <p>
              A spot is a flat facade facing the direction you choose. The sun counts as “in front” only when it sits
              within 90° either side of that facing. The building opposite is a continuous vertical wall, at the
              distance and height you enter, covering that whole in-front half-space. Its top hides the sun below{" "}
              <span className="nowrap">atan(height ÷ distance)</span> above the horizon — the wall angle shown on each
              card.
            </p>
          </section>

          <section className="method-block" aria-labelledby="method-direct">
            <h3 id="method-direct" className="method-h">
              What counts as direct sun
            </h3>
            <p>
              Direct sun needs all three at once: the sun above the horizon, inside the in-front half-space, and above
              the wall angle. Every boundary is strict, so the single instant the sun sits exactly on the horizon or
              on the wall line is not counted.
            </p>
          </section>

          <section className="method-block" aria-labelledby="method-sampling">
            <h3 id="method-sampling" className="method-h">
              Sampling and window edges
            </h3>
            <p>
              Each local calendar day is sampled every 60 seconds. Changes of state are then narrowed by binary search,
              and sun windows shorter than 60 seconds are dropped. Every total and window you see is calculated on
              the server for the date you selected.
            </p>
          </section>
        </div>

        <section className="method-block method-out" aria-labelledby="method-out">
          <h3 id="method-out" className="method-h">
            What this model leaves out
          </h3>
          <p>
            Overhangs, the balcony above, side walls, trees, gaps between buildings, glass and reflections are not
            modelled, and neither are full 3D buildings. It counts direct sun only — no diffuse skylight. There is no
            weather, cloud, haze or air-quality data. Treat every result as a clear-sky geometric estimate for
            planning.
          </p>
        </section>
      </div>
    </details>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer" aria-label="About Dhoop">
      <div className="footer-brand">
        <LogoMark size={26} />
        <span className="footer-word">dhoop.</span>
      </div>
      <div className="footer-text">
        <p className="footer-disclaimer">Estimates for planning, not navigation or architecture certification.</p>
        <p className="footer-fine">
          Demo spots are illustrative. Spot names and coordinates are stored on the server in this public shared
          workspace; there are no accounts or logins. Please don’t enter street addresses.
        </p>
      </div>
    </footer>
  );
}
