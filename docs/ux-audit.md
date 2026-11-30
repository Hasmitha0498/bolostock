# BoloStock UX audit and strategy map

Audit of every screen (Home, Make an entry, Type an entry, Is this correct?, Saved,
My stock, product detail, Things to do, Activity, entry detail, Ask BoloStock) for copy,
navigation, visuals and storytelling. Date: 30 Nov 2026.

## Principles used

1. One screen, one job, one primary button.
2. Say each thing once. No repeated reassurance, no technical or "AI" wording.
3. Never show a control that doesn't work. Hide it instead of disabling it with an excuse.
4. The story must work on the live site even while voice is switched off.
5. Honesty stays: sample data is labelled once, estimates are called estimates.

## Story map (what the visitor should feel at each step)

| Step | Screen | Job | Primary action |
|---|---|---|---|
| 1. Understand | Home | "This salon has 3 things to check" | Make an entry |
| 2. Record | Make an entry | See real stock and a ready example | Tap an example (voice off) or Tap to speak |
| 3. Check | Is this correct? | See exactly what will change and what it costs | Confirm and save |
| 4. See impact | Saved | Before and after, cost, new or cleared alert | See updated dashboard |
| 5. Act | Things to do | What to order, what was wasted, what may be too much | See how much to order |
| 6. Ask | Ask BoloStock | One sentence answer backed by records | Tap a question |

## Findings and changes

| Area | Finding | Change |
|---|---|---|
| Make an entry | "Live voice is not connected yet" appeared twice (title and text), plus a third typing link | One title "Voice isn't switched on yet", one line, one button "Type your entry" |
| Make an entry | "Just speak normally" and "say it your own way" shown when voice is off | Shown only when voice is on |
| Make an entry | Example sentences led nowhere when voice was off | Examples are tappable and open the typed form already filled in |
| Make an entry (mobile) | Switched-off voice panel pushed the useful examples below the fold | When voice is off, products and examples come first |
| Mic panel | "Your stock changes only after you confirm" printed twice | Printed once |
| Type an entry | "It goes through the same checks" (system wording); form titled "Edit details" on a new entry | "Choose what happened and add the products. You'll check everything before it's saved."; no form title; "Filled in from the example" note |
| Type an entry | Person option "Not said" | "Not specified" |
| Is this correct? | Disabled "Correct by voice" button with an apology line | Button shown only when voice works |
| Is this correct? | Two separate "nothing changes until you confirm" notices | One short line under the buttons |
| Saved | "updated after your confirmation" | "2 products updated." |
| Product detail | "Names we recognise: mocha, 5.3..." (voice internals, not useful to an owner) | Removed |
| Ask BoloStock | "Every number comes from your saved entries" and a voice caveat | "Quick answers from your stock records." Voice note only when voice works |
| Things to do, Home | Every insight card had a filled primary button, competing with Make an entry | Card actions are outline buttons; Make an entry stays the only filled action |
| Activity | "Sample history" on every row | Explained once in the page header; rows show the source only for new entries |
| Home | Product promise not stated | Hero tagline "Say it. Track it. Know what to do next." |
| Reset demo | Client-side refresh could briefly show old numbers | Full reload after reset |

## Kept on purpose

- "Sample salon" badge and sidebar note: required honesty for judges.
- "Here's how we worked that out": approved copy, collapsed by default.
- "This is an estimate for you to review. BoloStock does not place orders.": prevents over-claiming.
- "These amounts are based on your recorded entries. A physical count can confirm what is actually there.": approved, shown once per screen.
- Development simulator: only exists in development builds, labelled as not live speech.

## Next opportunities (not done)

- Once Satish's voice package is in, re-check the listening and processing states with real audio.
- A short first-visit hint on Home ("Try making an entry to see the numbers change") if judges hesitate.
- Activity and Ask are reachable from Home on mobile but not from the bottom bar; revisit if testing shows people miss them.
