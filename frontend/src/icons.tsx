// Lobby's marks. Stroke icons in currentColor; the logo is the L mark.
type Name = 'stamp' | 'unstamped' | 'uv' | 'check';

export function Logo() {
  // Two chamfered pieces that make an L. Drawn from the brand mark, filled with the current colour.
  return (
    <svg viewBox="0 0 285 320" aria-hidden="true" className="logo">
      <polygon fill="currentColor" points="71,0 71,250 285,250 215,320 0,320 0,69" />
      <polygon fill="currentColor" points="215,0 215,109 285,109 215,179 143,179 143,69" />
    </svg>
  );
}

export function Icon({ name }: { name: Name }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`ic ic-${name}`}>
      {name === 'unstamped' && <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="3 3" />}
      {(name === 'stamp' || name === 'uv') && <>
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M9 7v10h7" fill="none" stroke="currentColor" strokeWidth="2.4" />
      </>}
      {name === 'uv' && <path d="M2 3l3 2M22 3l-3 2" stroke="currentColor" strokeWidth="1.8" />}
      {name === 'check' && <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

export function StampMark() {
  return (
    <svg className="stamp" viewBox="0 0 150 150" role="img" aria-label="Lobby door stamp">
      <circle className="ink" cx="75" cy="75" r="66" />
      <circle className="ink thin" cx="75" cy="75" r="52" />
      <text x="75" y="88" textAnchor="middle" fontSize="42">LOBBY</text>
      <text x="75" y="112" textAnchor="middle" fontSize="13" letterSpacing="3">ONE HUMAN</text>
    </svg>
  );
}
