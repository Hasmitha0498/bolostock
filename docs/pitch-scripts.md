# BoloStock pitch scripts

Central line: **"Knowing what's left is useful. Knowing whether you can serve tomorrow's customers is what changes how you run the business."**

All numbers come from the canonical scenario in `lib/demo/scenario.ts` and are checked against the app in
[BoloStock_Readiness_Check.xlsx](BoloStock_Readiness_Check.xlsx). Saluna Studio is a fictional sample salon.

Honesty rules for every version: show only what the app really does. Live voice works when the server has
its keys (Gnani speech-to-text, Gemini via OpenRouter); every spoken entry is still checked and confirmed
before it saves. Typed entries and ready examples go through exactly the same checks.

## The scenario (memorise this)

| Step | Recorded bleach | Tomorrow needs | Result |
|---|---|---|---|
| Start | 120 g | 2 lightening × 50 g = 100 g | Covered, 20 g to spare |
| "Priya used 40 grams of bleach powder for service 218." | 80 g | 100 g | About 20 g short |
| What-if: one more lightening appointment | 80 g | 150 g | About 70 g short (nothing booked) |
| "We received one tin of bleach powder." (500 g) | 580 g | 100 g | Covered again |

## 30 seconds

> A salon owner doesn't really ask "how much bleach is left?". She asks "can we do tomorrow's appointments?"
>
> BoloStock answers that. Someone says "Priya used 40 grams of bleach for service 218." It's checked, confirmed and saved.
> Bleach drops from 120 to 80 grams, and Home changes straight away: tomorrow's two lightening appointments need 100 grams.
> About 20 grams short. Check the shelf, or call the supplier today.
>
> Knowing what's left is useful. Knowing whether you can serve tomorrow's customers is what changes how you run the business.

## 60 seconds

> In a salon, many hands take small amounts from the same shelf all day. Nobody fills in stock forms,
> so the owner finds out tomorrow morning, with a customer in the chair, that the bleach ran out.
>
> BoloStock is voice-first stock for small businesses. *Bolo* means speak.
> One sentence, "Priya used 40 grams of bleach powder for service 218", becomes a checked entry. The person confirms, and the ledger saves it.
>
> Then it answers the question that matters: are we ready for tomorrow?
> Two lightening appointments are booked. Each needs about 50 grams. That's 100 grams, and only 80 are recorded. About 20 grams short.
> BoloStock says what to do: check the shelf, and since the supplier takes three days, ask for approved supplies today.
>
> Can we take one more? 150 grams needed, 70 short. It's a what-if, nothing gets booked.
> A tin arrives, someone says so, and tomorrow is covered again.
>
> Knowing what's left is useful. Knowing whether you can serve tomorrow's customers is what changes how you run the business.

## 2 minutes

> **Problem (20 s).** Small businesses in India run on many people sharing one shelf. In a salon, every colour and lightening
> service uses a little product. Nobody stops to write it down. Records drift, and the owner learns about a shortage
> when it is already too late to fix: the customer is booked, and the supplier takes three days.
>
> **Insight (15 s).** Stock apps answer "how much is left?". Owners need "can we deliver what we've promised?"
> Knowing what's left is useful. Knowing whether you can serve tomorrow's customers is what changes how you run the business.
>
> **Demo (55 s).** This is Saluna Studio, a sample salon. Home asks one question: are we ready for tomorrow?
> Two lightening appointments are booked. Each needs about 50 grams of bleach, the salon's own estimate. 100 grams needed, 120 recorded. Covered.
>
> Now an entry: "Priya used 40 grams of bleach powder for service 218." BoloStock shows it back, the person confirms,
> and it's saved to the ledger. Bleach goes from 120 to 80 grams, and the saved screen says: this also changes tomorrow's plan. About 20 grams short.
>
> Tomorrow's plan shows the maths and the next steps: check the shelf first, because records can differ from what's there;
> the usual supplier takes about three days, so ask for approved supplies today; or review the appointments with the team.
>
> Can we take one more lightening appointment? 150 grams needed, 70 short. It's a what-if: nothing is booked and stock doesn't change.
> Then the delivery: "We received one tin of bleach powder." 580 grams. Tomorrow looks covered again.
>
> **How it's built (20 s).** Every number comes from a PostgreSQL ledger: atomic saves, no double counting, corrections that keep the original.
> Readiness is plain arithmetic: planned appointments times the salon's estimate, against recorded stock. No AI guesses a number.
> Speak the sentence: Gnani transcribes it, Gemini turns it into a draft, and you confirm before anything is saved. You can also type the same sentence.
>
> **Close (10 s).** BoloStock: say what you used, and know before tomorrow begins whether you can deliver.
