# HebrewMe learning pilot (Issue #43)
Do not claim efficacy or CEFR progression from usage counts. The initial bank assesses only target forms, not speech fluency, listening or broad proficiency.

## Protocol
- Before new practice, collect an independent baseline: 10 unseen, practical tasks (written and spoken), scored against a predeclared rubric. Keep prompts outside the training bank.
- Repeat with comparable different prompts after four weeks; include a delayed assessment at least seven days after training. Where possible blind the Hebrew-speaking rater to baseline/follow-up and record consent.
- Capture first-attempt target matches separately from recognition, delayed correct / delayed attempts, recurring misses / attempts after a miss, and self-reviewed ASR errors / reviewed utterances. Missing evidence is not a failure.
- Compare results with a baseline period of equivalent practice time. Record learner feedback and abandonment; no efficacy claim without sufficient observations.
- Voice smoke: use a real iPhone/iPad and Chromium microphone, explicitly allow access, speak 10+ turns including interruption and Hebrew/Russian code-switching, review transcript against spoken phrases, deny microphone, retry after network disruption, and cancel a pending call.
- New evidence is local-device only. Do not retain raw audio by default. Existing curriculum and its progress storage remain separate. Delete new evidence in My course without resetting old progress.

## Release gate
Run the mandatory build and Chromium / iPad WebKit CI on the exact PR head. After merge verify production deployment (not merely GitHub Actions); run a real voice smoke separately. Supabase provider configuration must be preserved and credential hardening independently validated.
