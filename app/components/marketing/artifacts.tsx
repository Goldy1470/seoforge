import { CountUp } from "./count-up";

/**
 * Product artifacts drawn in HTML for the marketing site. All data here is
 * illustrative (a made-up bakery) and every artifact is labelled as an example.
 */

function SampleNote({ children = "Example · sample data" }: { children?: React.ReactNode }) {
  return <span className="mono text-[0.6875rem] uppercase tracking-[0.08em] text-mute">{children}</span>;
}

function Row({ i, children }: { i: number; children: React.ReactNode }) {
  return (
    <li className="rise border-t border-line px-5 py-4 first:border-t-0" style={{ "--i": i } as React.CSSProperties}>
      {children}
    </li>
  );
}

/** Hero artifact: one week of the agent's change log. */
export function WorkLog() {
  return (
    <figure className="sheet sheet-shadow relative overflow-hidden" aria-label="Example of Rankra's weekly change log">
      <span className="working-bar" aria-hidden="true" />
      <figcaption className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line bg-paper-deep/60 px-5 py-3">
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="live-dot" aria-hidden="true" />
          <span className="mono text-ink-2">juniperbakery.example</span>
        </span>
        <SampleNote>Week 14 · sample data</SampleNote>
      </figcaption>

      <ol className="text-[0.9375rem]">
        <Row i={2}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">Rewrote page title</p>
            <span className="tag tag-auto">Applied</span>
          </div>
          <p className="mono mt-1 text-mute">/wedding-cakes</p>
          <div className="mt-3 space-y-1">
            <span className="diff-del">Wedding Cakes | Home</span>
            <span className="diff-add">Custom Wedding Cakes in Austin | Juniper Bakery</span>
          </div>
        </Row>

        <Row i={3}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">Added LocalBusiness schema</p>
            <span className="tag tag-auto">Applied</span>
          </div>
          <p className="mono mt-1 text-mute">/contact · hours, address, phone</p>
        </Row>

        <Row i={4}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">Drafted a new page</p>
            <span className="tag tag-ask">Needs you</span>
          </div>
          <p className="mt-1 text-ink-2">“How much does a wedding cake cost in Austin?”</p>
          <div className="mt-3 flex gap-2">
            <span className="btn btn-ink btn-sm" aria-hidden="true">
              Approve
            </span>
            <span className="btn btn-line btn-sm" aria-hidden="true">
              Reject
            </span>
          </div>
        </Row>

        <Row i={5}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">Checked a change from 3 weeks ago</p>
            <span className="tag tag-plain">Improved</span>
          </div>
          <p className="mono mt-1 text-mute">/birthday-cakes · 7 days before vs after</p>
          <p className="mt-2 flex items-baseline gap-2">
            <span className="font-serif text-3xl leading-none">
              41 → <CountUp from={41} to={58} />
            </span>
            <span className="text-sm text-mute">clicks from Google</span>
          </p>
        </Row>
      </ol>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line bg-paper-deep/60 px-5 py-3">
        <span className="mono text-mute">3 of 10 weekly changes used</span>
        <span className="mono text-ink-2 underline decoration-line underline-offset-4">Undo any change</span>
      </div>
    </figure>
  );
}

/** Outcome measurement card: 7 days before vs 7 days after. */
export function OutcomeCard() {
  const before = [5, 7, 6, 4, 6, 7, 6];
  const after = [8, 9, 7, 8, 9, 8, 9];
  const max = 9;
  const bar = (v: number, i: number, tone: string) => (
    <span
      key={i}
      className={`bar-grow w-full rounded-t-[3px] ${tone}`}
      style={{ height: `${(v / max) * 100}%`, "--i": i } as React.CSSProperties}
      aria-hidden="true"
    />
  );
  return (
    <figure className="sheet sheet-shadow p-6" aria-label="Example of a measured result">
      <div className="flex items-center justify-between gap-3">
        <span className="tag tag-auto">Verdict: improved</span>
        <SampleNote />
      </div>
      <p className="mt-4 font-medium">Title change on /birthday-cakes</p>
      <p className="mono mt-1 text-mute">Clicks from Google, same page, same query</p>

      <div className="mt-6 grid grid-cols-2 gap-6">
        <div>
          <div className="flex h-24 items-end gap-1.5">{before.map((v, i) => bar(v, i, "bg-line"))}</div>
          <p className="mono mt-2 text-mute">7 days before</p>
          <p className="font-serif text-4xl leading-tight">41</p>
        </div>
        <div>
          <div className="flex h-24 items-end gap-1.5">{after.map((v, i) => bar(v, i, "bg-leaf"))}</div>
          <p className="mono mt-2 text-mute">7 days after</p>
          <p className="font-serif text-4xl leading-tight">
            <CountUp from={41} to={58} />
          </p>
        </div>
      </div>
      <figcaption className="rule mt-6 pt-4 text-sm text-ink-2">
        Recorded once, after the full week has passed. If there isn’t enough data, the verdict says so.
      </figcaption>
    </figure>
  );
}

/** AI crawler access check. */
export function BotAccessCard() {
  const rows: { bot: string; who: string; ok: boolean }[] = [
    { bot: "GPTBot", who: "OpenAI training", ok: true },
    { bot: "OAI-SearchBot", who: "ChatGPT search", ok: false },
    { bot: "ClaudeBot", who: "Anthropic", ok: true },
    { bot: "PerplexityBot", who: "Perplexity", ok: false },
    { bot: "Google-Extended", who: "Gemini", ok: true },
  ];
  return (
    <figure className="overflow-hidden rounded-[14px] border border-line-dark bg-[#1d1d16]" aria-label="Example AI crawler access check">
      <figcaption className="flex items-center justify-between gap-3 border-b border-line-dark px-5 py-3">
        <span className="mono text-paper">robots.txt · AI crawlers</span>
        <span className="mono text-[0.6875rem] uppercase tracking-[0.08em] text-mute-dark">Example</span>
      </figcaption>
      <ul>
        {rows.map((r) => (
          <li key={r.bot} className="flex items-center justify-between gap-4 border-t border-line-dark px-5 py-3 first:border-t-0">
            <span>
              <span className="mono text-paper">{r.bot}</span>
              <span className="ml-3 text-sm text-mute-dark">{r.who}</span>
            </span>
            <span className={`mono ${r.ok ? "text-lime" : "text-[#f0a48f]"}`}>{r.ok ? "can read" : "blocked"}</span>
          </li>
        ))}
      </ul>
      <p className="border-t border-line-dark px-5 py-3 text-sm text-mute-dark">
        Two assistants can’t read this site. Rankra fixes the rules and logs the change.
      </p>
    </figure>
  );
}

/** Weekly report email. */
export function ReportEmail() {
  return (
    <figure className="sheet sheet-shadow overflow-hidden" aria-label="Example weekly report email">
      <figcaption className="border-b border-line px-6 py-4">
        <div className="flex items-center justify-between gap-3">
          <p className="mono text-mute">From: Rankra · Monday 8:00</p>
          <SampleNote />
        </div>
        <p className="mt-1 text-lg font-medium">Your site this week: 3 fixes made, 1 needs you</p>
      </figcaption>
      <div className="space-y-5 px-6 py-5 text-[0.9375rem]">
        <div>
          <p className="eyebrow">What I changed</p>
          <ul className="mt-2 space-y-1.5 text-ink-2">
            <li>Rewrote the title on your wedding cakes page.</li>
            <li>Added opening hours and address data to your contact page.</li>
            <li>Wrote missing descriptions for 6 gallery photos.</li>
          </ul>
        </div>
        <div>
          <p className="eyebrow">What moved</p>
          <p className="mt-2 text-ink-2">
            Birthday cakes page: clicks went from 41 to 58 in the week after its title change.
          </p>
        </div>
        <div>
          <p className="eyebrow">What needs you</p>
          <p className="mt-2 text-ink-2">One new page draft is waiting for your approval.</p>
        </div>
      </div>
    </figure>
  );
}
