import { DEMO_PERSONA_LABELS, DEMO_SWITCH_PERSONAS } from '@jays/contracts';
import '@jays/ui/demo.css';
import { demoEnabled, demoPortalUrl } from '../lib/demo';

/**
 * Staging-only switcher (ADR-0050). Every link goes through the protected demo portal, which
 * checks the operator's portal sign-in before it opens another demo account; the bar itself grants
 * nothing. Not rendered unless the demo portal is enabled, which production never allows.
 */
export function DemoSwitcher() {
  if (!demoEnabled()) return null;
  const portal = demoPortalUrl();
  return (
    <details className="demo-switcher">
      <summary>Demo</summary>
      <nav className="demo-switcher-menu" aria-label="Demo accounts">
        <div className="demo-switcher-note">Staging demo · fictional data</div>
        <a href={`${portal}/demo-portal`}>Return to Demo Portal</a>
        <hr />
        {DEMO_SWITCH_PERSONAS.map((persona) => (
          <a key={persona} href={`${portal}/demo-portal/go/${persona}`}>
            Switch to {DEMO_PERSONA_LABELS[persona]}
          </a>
        ))}
      </nav>
    </details>
  );
}
