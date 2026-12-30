# DielineBench: eval description

_For the description box on HackerRank. The form asks for a short description, the same as the one at the top of the README: use that, and add from here only if the box has room. Replace the [BRACKETED] items after the run. Every number must match the results._

**Domain:** structural packaging design and prepress.

**The limitation:** printed artwork is laid out on a flat dieline, so the designer has to know which way it will point once the sheet is folded. Models read flat drawings well: all four scored 41/41 on a flat-reading test. DielineBench asks whether they can follow that drawing into the object it becomes. Getting this wrong means artwork upside down or on the wrong face of a finished carton.

**The eval:** eight tasks on two packaging structures that no model had been shown, four per structure, with answers balanced across up, right, down and left. Each task is one flat image and one question. On all eight, the correct answer differs from the way the artwork points on the flat sheet, so the reader has to fold it mentally. Each reference answer comes from an exhaustive search over the folds, and the grader is plain code: the model sees pixels, the grader sees geometry. Everything was frozen by hash before any model answered.

**Models tested:** Claude Opus 5.5, GPT-5.6 Sol, GPT-6 Astra and Gemini 4 Argon, with 5 trials per task, a number fixed before any request.

**Headline finding:** All four models did well overall, from 78% to 100% of 160 answers, and GPT-6 Astra made no mistakes. Claude Opus 5.5, Gemini 4 Argon and GPT-5.6 Sol each repeatedly gave the exact opposite of the right answer on specific tasks, usually because they put a panel on the mirror-image side of the box.

**How to check it:** `pnpm install` then `pnpm submission:verify` rebuilds every score from the raw replies, with no keys and no cost. `pnpm submission:rerun` asks a model again with your own key.

**Limits:** eight tasks on two structures, reviewed by one designer. The held-out answers were confirmed from 3D pictures, not built samples. The benchmark was built with Claude Code, and Claude Opus 5.5 is one of the models tested; the entry discloses this.
