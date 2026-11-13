# Tasks

## 1. Reliable Notification Transport

- [x] 1.1 Replace the single overwrite-prone notice slot with a per-session queue of uniquely named, atomically published notification files; verify HTA runtime tests preserve multiple queued messages and ignore incomplete temporary files.
- [x] 1.2 Consume notifications in arrival order and remove each only after successful display; verify queue ordering, cleanup, and retry/fallback behavior with focused C# native tests.

## 2. Visible Goal Presentation

- [x] 2.1 Add a non-activating speech-bubble window anchored to the pet, with readable text, at least five seconds of display, and position updates while the pet moves; verify timing, geometry, and no overlap in native tests.
- [x] 2.2 Route goal messages to the card toast when the card is visible and to the pet bubble when only the pet is visible; preserve the current once-per-day and highest-crossed-goal rules, verifying coffee/rent crossings and ordinary-reminder coexistence in HTA runtime tests.

## 3. Documentation and Integration

- [x] 3.1 Update `README.md` to describe goal-message presentation, queuing, fallback behavior, and the absence of voice/TTS; verify it matches the implemented settings and UI.
- [x] 3.2 Run `node --test tests/*.test.js` and `node tools/build-exe.js`, then verify a pet-only runtime crossing produces a visible, non-overwritten goal bubble.
