# Video script (about 5 minutes)

micro1 allows up to 5 minutes and suggests this shape: the problem, how a task looks and is graded, the results with one or two failure transcripts walked through, and the takeaway. You don't need to show your face, and an AI-generated voice is fine. [BRACKETS] are filled from the frozen results. You hold the rights to the images, so real task images can go on screen.

## 0:00 — The problem (1 min)

*Show: a flat sheet of card with an arrow drawn on it. Fold it into a box.*

"I'm Stephen Fitzgerald, and I've designed packaging for 20 years. This flat sheet is called a dieline. Solid lines get cut, dashed lines get folded, and it becomes a box. The artwork is printed while the sheet is flat, so the designer has to know, before anything is made, which way it will point on the finished box. Get that wrong and the logo is upside down on a hundred thousand cartons. That can mean thousands of dollars in reprints, and your reputation.

So I asked: can frontier AI models do this? Can they look at the flat drawing and reason about the object it becomes? I tested reading first. All four models scored 100 percent on flat-reading questions, so reading a drawing is not the limit. What about the folded object?"

## 1:00 — How a task looks and how it is graded (1.5 min)

*Show: one task image and its prompt. Then the line "The model sees pixels. The grader sees geometry."*

"This is one task. The model gets this image and this question, and nothing else. Hold the box this way up, look at this panel: which way does the arrow point?

The rule is: the model sees pixels, the grader sees geometry. The correct answer comes from exact cut and crease geometry. For each task, a search tries every way the folds could go, and only tasks with one possible answer are kept. The grader is plain code, and I tested it on hundreds of right, wrong and hedged answers before any model saw a task.

I first built three real boxes and asked 47 questions. Every model got every valid 'do these panels meet?' question right. The only clean failures were about which way artwork points after folding, so I aimed the final test there.

The final test uses two structures no model had been shown, which I proved from the logs of every earlier request. Eight tasks, answers balanced across all four directions, and on every one the flat sheet points the wrong way. Each model answered each task five times. That number was fixed, and everything frozen with file hashes, before any model saw a task."

## 2:30 — Results and two failures (2 min)

*Show: the results table. Then two transcripts, side by side with the 3D view of that task.*

"Out of 40 answers each: GPT-6 Astra got all 40. Gemini 4 Argon got 38, Claude Opus 5.5 got 36, and GPT-5.6 Sol got 31. Astra was right on all eight tasks every time, Gemini on seven, Claude on six and Sol on five.

Every one of the 15 wrong answers was the exact opposite of the right one. Here is a failure. On this tray, Sol puts the panel on the left wall, the same side it is on in the flat sheet. But with the print on the outside, the base underneath and this wall facing you, the sheet has been turned over, and that swaps left and right. Sol got this wrong four times out of five.

And here is one where the models came close. On this box panel, Claude was right twice and wrong three times. Two of those times it set up mirrored axes, and everything after that was a careful description of the mirror image of the box."

## 4:30 — Takeaway (30 s)

*Show: the command `pnpm submission:verify`.*

"Models can fold; they lose the mirror. And that is the mistake a designer fears most, because the flat art looks fine and nothing is wrong until the carton is made.

Eight tasks is a small set, and one model got everything right, so this is not something AI cannot do. It is something most of them do not do reliably. I confirmed the held-out answers from 3D pictures, not built samples. The model I used to help build this is also one of those evaluated, and the entry says so. You can rebuild every score from the recorded replies with one command."
