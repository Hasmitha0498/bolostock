# Narration for the product demo

Record each line as its own voice note (WhatsApp, Voice Memos or a phone recorder all work) and save them in this folder
as `n1` … `n8` (any audio format). Speak warmly and simply, at a relaxed pace, in a quiet room.
Then run `python3 video/product-demo/build.py` from the repo root: each line is placed in its scene, trimmed, and the music ducks under it.

| File | Scene | Line |
|---|---|---|
| n1 | Opening | This is Saluna Studio, a small salon. Tomorrow, two lightening clients are booked. |
| n2 | Home | Those two services need about a hundred grams of bleach. The record shows one hundred and twenty. Looks fine. |
| n3 | Make an entry | Priya finishes a service and simply says what she used. |
| n4 | Review | BoloStock shows it back. Nothing is saved until she confirms. |
| n5 | Saved, then Home | Bleach drops to eighty grams. Tomorrow is now about twenty grams short, and BoloStock flags it today. |
| n6 | What to do | It says what to check: the shelf first, then the supplier, who takes about three days. |
| n7 | What-if | Before taking one more booking, she can check that too. Nothing gets booked. |
| n8 | Ending | BoloStock. Know what tomorrow needs, before tomorrow begins. |

Priya's spoken lines ("Priya used 40 grams of bleach powder for service 218." and "What should I do?") are separate
recordings in `voice/`, played into the live site's microphone.
