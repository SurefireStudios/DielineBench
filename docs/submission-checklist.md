# Submission checklist

**micro1 Eval Hackathon. Closes November 8, 2026, 9:15 PM PST.** Resubmitting is allowed until then, and only the latest complete entry counts. Winners are announced November 23.

The review, freeze and all 160 live requests are done. Everything left needs the owner. Do them in this order.

## 1. Read the wrong answers — You (about 15 minutes)

Read `docs/wrong-replies.md`. It holds all 15 wrong replies in full, about 2,100 words. For each one ask: did the model go wrong, or did the grader misread it?

If you think a stated answer is wrong, stop and say so. The results stay frozen, and the problem gets documented rather than fixed.

Optional, five minutes: fold any sheet of paper into a tray with the printed side out, and check that a panel on the right of the flat sheet ends on your left. That tests the mirror finding on real card. The entry can only say you did this if you did.

## 2. Finish the entry — You

Edit `docs/submission-template.md`, then run `pnpm submission:fill`, which overwrites `docs/submission.md`.

Your name, background, cost example and licence are in. Only you can write this:

- **Failure analysis and hot take.** Claude drafted these from the transcripts. The guide asks for your own analysis, and judges look for signs that no expert reviewed the work. Rewrite them in your words. If you keep Claude's draft, say so in the AI-use section.

Then check every [CONFIRM] line, above all the two in Known limits and the AI-use section. The brief says no model was used to invent physical semantics, but Gate 4A's first saves were filled from photos by an outside AI assistant before you re-marked every fold. Keep the entry's wording unless you know better; a judge could treat an overclaim as an integrity problem.

Your first-results write-up says every answer is checked against a physical sample. That isn't true of the held-out set, so don't reuse that sentence.

## 3. Video — You (up to 5 minutes)

Required. Claude built a full draft from the script: `dist/dielinebench-video-draft.mp4`, 3 minutes 54 seconds, slides with a voice-over in your ElevenLabs ONYX voice. Watch it, and either use it or record your own from `docs/video-script.md`. If you rewrite the analysis, the video should say the same thing.

Hosted on your Google Drive, anyone with the link can view: https://drive.google.com/file/d/1VKfdZrt4Ru2LtkjTKLUrld7xUQ6CWLzq/view?usp=sharing. The link is already in the entry. Open it signed out to check it plays with sound. If you move it to YouTube, change the link in the template. It must cover the problem, why models fail, how the eval works and what the results show. You don't need to show your face, and an AI-generated voice is fine.

Put the link in the template and run `pnpm submission:fill`.

## 4. Build the ZIP

```bash
pnpm submission:bundle
```

It writes `dist/dielinebench-submission.zip` and refuses if it is over 50 MB or holds a real API key. The ZIP's README is the entry. It holds the eight task images, prompts, answers, proofs, your review and every raw reply, but no corpus files or kits. Build it after the last edit, and search the README for `[` to make sure no bracket is left.

The agreement gives micro1 a perpetual, irrevocable, sublicensable licence to anything submitted, including for AI training. You told Claude on November 6 that you hold the rights to these images for any use, so they go in. Claude has not seen the licence; if any doubt remains, that is a question for you or a lawyer.

## 5. Submit on HackerRank — You

Accept the micro1 Participant Agreement, then upload the ZIP and fill in the video link and short description. The short description is at the top of the README; `docs/eval-description.md` has more if the box has room. Keep the repository private if you like, since the ZIP is what counts.

The form's own list, before you submit:

- [ ] Your README includes the video link and short description, and both fields are filled in
- [ ] The video link opens without requesting access and plays with audio
- [ ] The eval runs from scratch using only your README
- [ ] Your results, raw outputs and model versions are included
- [ ] Your zip opens, is under 50 MB and contains no keys or private data
- [ ] You've accepted the micro1 Participant Agreement

## Rubric self-check (100 points)

| Criterion | Points | Where the entry stands |
|---|---|---|
| Real-world relevance | 15 | Written, with your cost of failure: reputation and thousands of dollars in reprints |
| Task design | 20 | Eight proven tasks, reference answers reviewed by you, everything graded is in the prompt |
| Grader reliability | 20 | Code grader, 184/184 right accepted and 648/648 wrong or hedged refused; no invalid replies on the real run |
| Evidence of model limitations | 15 | Five trials, a clear spread (78% to 100%) and explained failures. The weak spot: the best model scored 100%, which the guide warns about. The entry says so |
| Reproducibility | 15 | `submission:verify` passes from a clean unzip. `submission:rerun` has not sent a real request itself, though it uses the same requests and connection as the run |
| Human expertise and review | 10 | Fold rules and tasks reviewed by you. Analysis must be yours |
| Insight / hot take | 5 | Drafted: "models can fold; they lose the mirror". Make it yours |

## Guide's final checklist

- [x] Every task has a reference solution that passes its grader
- [x] Deliberately wrong answers fail the grader
- [x] Everything the grader checks is stated in the task
- [x] At least one frontier model tested, with multiple trials per task
- [ ] I've read the failing transcripts and can explain why models fail
- [x] README explains how to run and reproduce, including versions, cost and runtime
- [ ] ZIP opens, is under 50 MB, and contains no videos (check the final build)
- [ ] No API keys, passwords, confidential or private data anywhere in the ZIP (check the final build)
- [ ] Prior work (if any) is clearly disclosed (needs your [CONFIRM])
- [ ] Video link opens without permission and plays with audio
- [ ] Description is filled in
- [x] Representative transcripts are included for every model you report
- [ ] I've scored my own project against the judging rubric
- [ ] I've reviewed every task, reference answer and grading rule myself

## Already done

- Your review of all eight tasks, saved on task set `bd6ac188…da66`.
- Final freeze `5c0296e5…14a8`, 93/93 files.
- All 160 requests answered; results freeze `b8cb3329…e41e`, 376/376 files.
- All earlier freezes verify: Gate 1 19/19, Gate 2 78/78, Gate 3 101/101, Gate 4A 92/92, Gate 4B questions 163/163, Gate 4B results 407/407.
