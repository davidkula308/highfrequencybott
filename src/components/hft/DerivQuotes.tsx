import { useState } from "react";
import { searchDeriv, spreadPoints } from "@/lib/deriv";
import type { DerivFeed } from "@/lib/use-deriv-quotes";

function Price({ value, digits, dir }: { value: number; digits: number; dir: 1 | -1 | 0 }) {
  const text = value.toFixed(digits);
  const cut = Math.max(0, text.length - 2);
  return <span className={`font-mono ${dir < 0 ? "text-destructive" : "text-primary"}`}><span className="text-sm">{text.slice(0, cut)}</span><span className="text-xl font-bold">{text.slice(cut)}</span></span>;
}

/** MT5-style quotes list of Deriv indices: live bid/ask, spread and minimum lot; tap a row to trade it. */
export function DerivQuotes({ feed, selected, onSelect }: { feed: DerivFeed; selected: string; onSelect: (name: string) => void }) {
  const [text, setText] = useState("");
  const rows = searchDeriv(feed.symbols, text);
  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="p-2">
        <input type="search" aria-label="Search Deriv indices" placeholder="🔍 enter symbol for search" className="field" value={text} onChange={(e) => setText(e.target.value)} />
        <p className="mt-1 px-1 text-xs text-muted-foreground" role="status">
          {feed.status === "live" ? `Live from Deriv · ${feed.symbols.length} indices` : feed.status === "offline" ? "Deriv prices are not answering — reconnecting…" : "Loading Deriv indices…"}
        </p>
      </div>
      <ul className="max-h-96 divide-y divide-border overflow-y-auto" aria-label="Deriv indices">
        {rows.map((s) => {
          const q = feed.quotes[s.code];
          const on = s.name === selected;
          return (
            <li key={s.code}>
              <button type="button" aria-pressed={on} onClick={() => onSelect(s.name)} className={`grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-3 py-2 text-left ${on ? "bg-primary-soft" : ""}`}>
                <span className="min-w-0">
                  <span className="block truncate font-bold">{s.name}</span>
                  <span className="block text-xs text-muted-foreground">Spread {q ? spreadPoints(q.bid, q.ask, s.pip) : "…"} · Min lot {s.minLot}{s.open ? "" : " · Closed"}</span>
                </span>
                {q ? <><Price value={q.bid} digits={s.digits} dir={q.dir} /><Price value={q.ask} digits={s.digits} dir={q.dir} /></> : <span className="col-span-2 font-mono text-muted-foreground">…</span>}
              </button>
            </li>
          );
        })}
        {rows.length === 0 && feed.status !== "loading" && <li className="px-3 py-4 text-center text-sm text-muted-foreground">No index matches “{text}”.</li>}
      </ul>
    </div>
  );
}
