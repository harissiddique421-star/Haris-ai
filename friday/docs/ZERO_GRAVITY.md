# Friday Zero Gravity: missions

The newer stages (finding and making capabilities, permission levels, delivery) are described in [GODMODE.md](GODMODE.md).

One command becomes one checked result. "Build a complete professional website for Sunrise Bakery" makes a plan, several agents
do the parts, the real files are checked, what is wrong is repaired, and only then is the mission called finished.

## Using it

| Where | How |
| --- | --- |
| PC, typed or spoken | "start a mission: ...", or "build a website / web page / dashboard / portfolio ...". A mission tab opens with tasks, progress and the result. |
| Phone, on the phone itself | Settings > Missions > Start on this phone; typed "start a mission: ..."; or by voice, "mission shuru karo". Result: Save and open, in Downloads/FRIDAY (Android 10+). |
| Phone, on the connected PC | Settings > Missions > Start on the PC. PC missions show there with Approve, No, Stop and Continue. |

PC results are in `Documents/FRIDAY Missions/<name>`. Nothing new has to be installed or configured: missions use the Gemini key that
FRIDAY already has, the existing model settings (`MYRAA_REASONING_MODEL`, `MYRAA_CODE_MODEL`, ...) and the existing
`MYRAA_PERMISSION_*` switches. There are no new environment variables. A mission makes many model calls (limit 70 on the PC, 30 on
the phone), which count against the quota of that key.

## What was there and what was added

| Reused | For |
| --- | --- |
| `models/router.ts`, Gemini client | every agent call, with fallback and quota handling; `webSearch` added for Google Search with its sources |
| `permissions/` (engine, confirmations, audit) | every risky step; same dialog, same audit log |
| `agent/` (cancellation, command policy, shell, desktop agent) | Stop, commands, desktop work |
| `cognition/taskGraph.ts` | dependency and cycle checks, moved out of the goal manager and shared with it |
| `link/` | missions between phone and PC over the existing sealed connection |
| golden home, task dialog, phone Settings | the screens |

Missing before: several agents with separate rights, parallel work with file ownership, a check of the real result, a prediction of
a change's effect, and learning from finished missions. These are in `mission/`. Conflicts found and settled: the goal manager already
had a task graph (shared, not copied); the emergency stop now ends missions first; a phone request could already start a PC task
(mission words start a mission, everything else works as before); stopping a command on Windows now ends its whole process tree.

## How it works

```
objective -> Planning agent -> task graph -> agents (up to 3 at once) -> checks -> finished
                  ^                 ^                                      |
             Mission DNA       Recovery agent <------ problems ------------+ (2 repair rounds)
```

- `control.ts` Mission Control: states, queue (one mission at a time), dependencies, parallel work, time limits, retries, cancel, continue.
- `agents.ts` Research, Planning, Coding, Testing, Security and Recovery. Each has its own list of tools; a tool that is not on the list is refused, whatever the model says.
- `tools.ts`, `security.ts` the only way to act. Paths cannot leave the mission folder, also not through links.
- `ghost.ts` Ghost Engine: a twin of the mission folder that predicts broken links, affected files and conflicts before a change. It is not a simulation of the computer.
- `verify.ts` files exist, links resolve, scripts and JSON parse, no secrets or dangerous code; then a separate review against the objective.
- `dna.ts` Mission DNA: what a finished mission was about, its order of work, mistakes and fixes, without secrets. The planner gets similar ones as advice. No model is trained or changed, and no old plan is repeated blindly.
- `node/` folder, files, models and permissions on the PC. `src/mobile/mission.ts` and `MissionPhone.java` the same for the phone.

Missions are saved (`<data folder>/missions/`, on the phone in the app's own storage). After a restart nothing continues alone: press Continue, and finished files are checked again first.

## Permissions

| Without a question | After your yes | Never |
| --- | --- | --- |
| research, planning, reading and making files in the mission folder, checks, reports | deleting a file, running a command, installing, changing sensitive settings files, desktop work that asks today | destructive commands, files outside the mission folder, another agent's file while it is being worked on |

A no is final for that step. The phone can answer only questions of missions, not other questions of the PC. On the phone there are no commands and no desktop work at all. Switches turned off in FRIDAY's permissions stay off for agents.

## API on the PC (local only)

`GET/POST /api/missions`, `GET /api/missions/agents`, `GET /api/missions/:id`, `POST /api/missions/:id/cancel|continue|open`. Live events: `mission.event`.

## Tests

`npm run test:mission` covers creation, planning, parallel work, dependencies, file conflicts, messages between agents, tool limits, recovery, timeouts, cancel, permissions, dangerous commands, repair after failed checks, restart, Mission DNA, Ghost Engine, folder limits, the phone link and the phone's own missions. The agents in these tests are simulated, the rest is the real code with a real folder. Report of this development:

- All TypeScript suites pass. Skipped on Linux: 2 in `test:golden`, 1 in `test:agent`, 1 in `test:characters` (Windows or model files). Python: 38 tests, 3 skipped.
- The built PC app was run with a simulated Gemini in a browser: the bakery website was planned, deletion was asked and approved, the review found a missing contact section, one repair round fixed it, 9 checks passed.
- The phone page was run in a browser with a simulated Android: start, question, finish, save, and a yes to a PC mission.

## Known limits

- Not tested yet with a real Gemini key, on a real Windows PC or on a real phone.
- The security check looks for known patterns. It is not a full audit.
- Code is checked for syntax. It is run only when an agent asks for a command and you say yes.
- The phone works only while FRIDAY is open on the screen; if Android closes it, press Continue. It makes self-contained pages and texts, at most 5 tasks. Big work belongs on the PC.
- One mission runs at a time; four more can wait.
- Web research needs Gemini. With another provider, a research task without sources is not accepted as done.
