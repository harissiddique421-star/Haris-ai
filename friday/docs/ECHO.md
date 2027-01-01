# PROJECT ECHO

ECHO is the part of FRIDAY that makes a skill when one is missing, tests it, keeps it, improves it and shares it
between the PC and the phone. It extends Godmode's skill library (`mission/skills.ts`), its isolated room
(`mission/sandbox.ts`) and its factory (`mission/factory.ts`). Nothing was replaced.

One rule stands above the others: a skill is called learned only when its tests passed and it is in the library.

## Use it

| | PC | Phone |
|---|---|---|
| Open | "open echo", or Missions > Open Echo | Settings > Echo |
| Teach | "learn to work out the profit from cost and sale price" | the same, typed or in a call |
| Use | a mission uses it by itself; in a call, say what to work out | the same |
| Decide | Use the new version, Keep the old one, Switch off, Go back to it | the same, and it can answer the PC's questions |

## What happens to a request

1. **Look first.** Skills, FRIDAY's tools, connected services and the catalogue of free public services are compared
   with the request (`discover.ts`). Use, improve, make, or say exactly what is missing.
2. **Make.** The Code agent writes the function, its input and output form, and its tests.
3. **Check without running.** Code that tries to leave the room, hides keys, asks private addresses, or uses the clock
   or chance is refused (`audit.ts`, `inspect`).
4. **Test in the room.** Every test runs twice. A second agent judges the real results, because a skill can share a
   mistake with its own tests.
5. **Repair.** The failure is named and sent back. The same kind again asks for another method. At most 3 tries, 14 AI
   calls and 10 minutes; then it ends as FAILED with the reason.
6. **Register.** With a service, or with a changed version of a skill in use, it first waits for your yes.

States: QUEUED, then what it is doing, then one of REGISTERED, REUSED, READY, WAITING_APPROVAL, FAILED, CANCELLED and
so on (`JOB_ENDED` in `echo.ts`). A mission calls the same function (`echo.request`) and gets the real state back.

## Getting better

Real use is counted. When a skill fails twice, ECHO works on a better version: once for each version, at most two a day,
and it can be switched off. Bad input and an unreachable service do not count against the skill. The new version must
pass the old tests, the cases that failed, and the tests of every skill that uses it. Then it waits for your yes.
Earlier versions are kept. A new version that mostly fails in real use goes back to the last one that worked.

## The room

QuickJS in WebAssembly: 700 ms and 64 MB for each run, no files, no internet, no clock, nothing of FRIDAY's. It is
thrown away after each run. This is the sandbox; there is no container or virtual machine.

## PC and phone

Skills go over the existing sealed Wi-Fi link (`skills` in the exchange). Each device runs the tests itself before it
keeps a skill, so "tested on phone" means tested there. Updates and going back travel. If both sides changed the same
skill, both stay and you choose. Skills that read a web service stay on the PC.

## Files and routes

- `mission/echo/`: `echo.ts` (engine and limits), `discover.ts`, `audit.ts`, `team.ts` (the ten agents, and whether each
  is AI or plain rules), `lab.ts` (what ran, memory, time), `share.ts` (sync and files), `words.ts`.
- `models/compat.ts`: which model does which work, what stands in for it, calls, failures, cost when known, and this
  computer's memory. It reports; it does not download or train models.
- Pages: `src/golden/Echo.tsx`, `src/mobile/echo.ts`. Data: `missions/echo.v1.json` beside `skills.v1.json`.
- `GET /api/echo`, `/api/echo/skill/:id`, `/api/echo/export`; `POST /api/echo/learn`, `/cancel`, `/auto`, `/import`, `/skill`.

## Tests

`npm run test:mission`. `tests/echo.test.ts` has the twelve scenarios, improving, going back, sharing over the real
encrypted link, files and old libraries. The AI model is simulated in them; the room, the tests, the checks and the link
are real. How good a skill a live model writes is not measured by these tests.

## Limits, plainly

- Skills are JavaScript functions that turn data into data, and on the PC may read one public https address without a
  key. Python, npm packages, accounts and programs are not skills: the Coding agent in a mission makes programs.
- The security check is a list of rules. It finds known dangers, not every danger. The room is the real protection.
- A skill from a file always waits for your yes. Removing or switching off a skill affects only that device.
- ECHO never changes FRIDAY's own code. That stays with FRIDAY Evolution and its pull requests.
- On the phone, the app must stay open until a skill is finished.
