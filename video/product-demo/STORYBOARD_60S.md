# 60-second demo and extended walkthrough: storyboard

Rules:
- Every command is Hasmitha's own recorded voice (`RECORDING_KIT.md`), played into the live site's mic, so the real speech engine does the recognition.
- Narration is an AI narrator, deliberately a different voice, and never overlaps a command.
- Ambience is original (`make_ambience.py`) and ducks 10 dB under commands.
- A beat is only included if the live app supports it at capture time.

## A. Hackathon demo (55–60 s)
| Time | Beat | Picture (live app) | Audio | Needs |
|---|---|---|---|---|
| 0:00–0:05 | Hook | Salon Home; tomorrow's card | Narrator: "Running a salon is busy. Keeping track of every product should not be." | – |
| 0:05–0:12 | Introduce | Mic button, listening state, live transcript | Narrator: "With BoloStock, you can manage your stock just by speaking." | Global mic UI (web-app session) |
| 0:12–0:22 | Add bookings | Transcript → "3 hair colour appointments tomorrow" → confirm → tomorrow's plan updates | **Command `book`**: "Add three hair colour appointments for tomorrow." | Voice booking creation (web-app session) |
| 0:22–0:32 | Check readiness | Readiness answer with needed vs recorded | **Command `ready`**: "Do I have enough stock for tomorrow?" | Readiness question by voice |
| 0:32–0:42 | Record use | Review → confirm → count-down → readiness refresh | **Command `used`**: "We used 40 grams of bleach powder." | Consumption without a service ID |
| 0:42–0:51 | Take action | Order recommendation from real data | **Command `order`**: "What should I order?" | Live (LOW_STOCK / RECOMMENDED_ACTION) |
| 0:51–0:60 | Close | Bookings, stock and readiness side by side; end card "Speak. Check. Stay ready." | Narrator: "BoloStock turns everyday conversations into clearer inventory decisions." | – |

## B. Extended walkthrough (90–120 s)
The nine workflows below, each with confirmation and the recalculation shown. A workflow is captured only once it's live; otherwise it's left out.

1. Booking creation (`book`)
2. Service-to-material requirements (tomorrow's plan lines)
3. Readiness (`ready`)
4. Consumption (`used`)
5. Shortage (readiness card)
6. Purchase recommendation (`order`)
7. What-if (`whatif`)
8. Booking change (`move`) and receiving stock (`receive`)
9. Correction (`fix`), undo (`undo`) and history (`history`)

## Status (1 Dec 2026)
- **Live today:** voice entry (Gnani + Gemini), readiness, recommended action, what-if, receiving, corrections.
- **Being built by the web-app session:** voice booking creation, the global mic UI, booking changes and undo.
- **Waiting on Hasmitha:** recordings of `book`, `ready`, `used` and `order` (the 60-second set), plus the optional walkthrough lines.
