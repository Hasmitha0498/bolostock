# Voice recording kit (Hasmitha)

Every spoken command in the demo is **your own recorded voice**. The capture script plays each clip into Chrome's
microphone input on the live site, so Gnani speech-to-text and the rest of the real app process it exactly as if you
spoke into the laptop. No synthetic or cloned voice is used for commands, and no clip is edited after it is recognised.

Your recordings stay on this computer: `voice/` is git-ignored and never pushed.

## How to record (5 minutes)
- Phone voice memo or laptop mic, in a quiet room (no fan or AC, no music), about 20 cm from your mouth.
- Say each line naturally, at your normal speed, like you're telling a colleague. Leave a second of silence before and after.
- Record **two takes** of each line. Name them as below (the extension doesn't matter: `.m4a`, `.opus`, `.wav` and `.mp3` all work) and drop them into `video/product-demo/voice/`.
- Use the first take as `name.*` and the second as `name-2.*`. If the first is misrecognised, the capture tries the second.

## 60-second demo (needed)
| File | Line | Where it plays |
|---|---|---|
| `book` | Add three hair colour appointments for tomorrow. | 0:12–0:22, booking created |
| `ready` | Do I have enough stock for tomorrow? | 0:22–0:32, readiness answer |
| `used` | We used 40 grams of bleach powder. | 0:32–0:42, review, confirm, readiness refresh |
| `order` | What should I order? | 0:42–0:51, purchase recommendation |

## Extended walkthrough (optional, 90–120 s)
| File | Line | Workflow |
|---|---|---|
| `whatif` | Can I take one more lightening appointment tomorrow? | What-if |
| `move` | Move the three o'clock appointment to Thursday. | Booking change |
| `receive` | We received one tin of bleach powder. | Stock receiving |
| `fix` | Change the bleach from forty to thirty grams. | Correction |
| `undo` | Undo that. | Undo |
| `history` | What did we use today? | History |

The walkthrough only includes workflows the live app supports when it's captured. If one isn't ready, its line is left out rather than faked.

## Already on file
`voice/bleach.opus` ("Priya used 40 grams of bleach powder for service 218.") and `voice/what-to-do.opus`
("What should I do?") are used in the current 59.7 s demo. Please confirm whether those are your own voice. If they are
someone else's, they won't be presented as yours.
