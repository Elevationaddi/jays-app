import { DEMO_PERSONA_LABELS, DEMO_PERSONAS, type DemoPersona } from '@jays/contracts';
import { redirect } from 'next/navigation';

type Params = Promise<{ persona: string }>;

/** Shown when a switch link arrives from outside our own pages: one click to confirm. */
export default async function ConfirmPage({ params }: { params: Params }) {
  const { persona } = await params;
  if (!(DEMO_PERSONAS as readonly string[]).includes(persona)) redirect('/demo-portal');
  return (
    <section className="card narrow" style={{ maxWidth: 480 }}>
      <h1>Open {DEMO_PERSONA_LABELS[persona as DemoPersona]}?</h1>
      <p className="muted">This link came from another page. Confirm to switch demo accounts.</p>
      <form method="post" action={`/demo-portal/go/${persona}`}>
        <button className="btn block" type="submit">
          Open {DEMO_PERSONA_LABELS[persona as DemoPersona]}
        </button>
      </form>
      <p>
        <a href="/demo-portal">Back to the demo portal</a>
      </p>
    </section>
  );
}
