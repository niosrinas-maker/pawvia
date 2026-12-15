import { INTRO_TOTAL_MS } from "@/lib/config";

/**
 * Minified synchronous <head> gate script (< 600 bytes).
 * Sets html[data-intro="play"] ONLY on home routes (/en or /ar), first visit in session,
 * with motion allowed, Save-Data off, and NEXT_PUBLIC_INTRO_ENABLED !== "false".
 */
export function buildIntroGateScript(introEnabled = process.env.NEXT_PUBLIC_INTRO_ENABLED !== "false"): string {
  if (!introEnabled) {
    return 'document.documentElement.dataset.intro="skip";';
  }
  return 'try{var d=document.documentElement,c=navigator.connection,m=window.matchMedia;d.dataset.intro=(/^\\/(en|ar)\\/?$/.test(location.pathname)&&sessionStorage.getItem("pawvia:intro")!=="1"&&!(m&&m("(prefers-reduced-motion:reduce)").matches)&&!(c&&c.saveData))?"play":"skip"}catch(e){document.documentElement.dataset.intro="skip"}';
}

export const INTRO_GATE_SCRIPT = buildIntroGateScript(true);

export function IntroHeadScript({ nonce }: { nonce?: string }) {
  const code = buildIntroGateScript(process.env.NEXT_PUBLIC_INTRO_ENABLED !== "false");
  return (
    <script
      id="pawvia-intro-gate"
      nonce={nonce}
      dangerouslySetInnerHTML={{ __html: code }}
    />
  );
}

/**
 * Server-rendered pure HTML/CSS Signature Intro Curtain.
 * Invisible by default (display:none) unless html[data-intro="play"] is set by <IntroHeadScript />.
 * No <img> tags or heavy assets so LCP stays unaffected, and no-JS exits cleanly via CSS keyframe fill.
 */
export function IntroCurtain() {
  return (
    <div
      id="pawvia-intro-curtain"
      data-testid="intro-curtain"
      aria-hidden="true"
      data-total-ms={INTRO_TOTAL_MS}
      className="intro-curtain"
    >
      <div className="intro-panel-left" />
      <div className="intro-panel-right" />

      <div className="intro-emblem">
        <div className="intro-paw-icon flex items-center justify-center">
          <svg
            viewBox="0 0 184 52"
            className="h-12 w-auto text-espresso sm:h-14"
            aria-hidden="true"
          >
            <g transform="translate(4, 5)">
              <path
                d="M10 42V10C10 5.5 13.5 2 18 2H29C39 2 46 8.5 46 18C46 27.5 39 34 29 34H20V42C20 44.8 17.8 47 15 47C12.2 47 10 44.8 10 42Z"
                fill="currentColor"
              />
              <ellipse cx="28" cy="21" rx="5.2" ry="4.2" fill="var(--cream)" />
              <circle cx="22.2" cy="14.5" r="2.1" fill="var(--rose)" />
              <circle cx="26.3" cy="12.1" r="2.1" fill="var(--rose)" />
              <circle cx="31.2" cy="12.3" r="2.1" fill="var(--rose)" />
              <circle cx="34.6" cy="15.1" r="2.1" fill="var(--rose)" />
            </g>
            <text
              x="52"
              y="39"
              fill="currentColor"
              fontFamily="var(--font-locale-display), 'Fredoka', system-ui, sans-serif"
              fontSize="35"
              fontWeight="700"
              letterSpacing="-0.5"
            >
              awvia
            </text>
          </svg>
        </div>

        <div className="intro-hairline-track">
          <div className="intro-hairline-fill" />
        </div>
      </div>
    </div>
  );
}
