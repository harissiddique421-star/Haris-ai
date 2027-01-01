# Project Godmode: universal mission executor and capability factory

Godmode extends [Zero Gravity](ZERO_GRAVITY.md). It is the same Mission Control, with new stages in front of and behind
the work. There is no second engine, no second permission system and no second store. The same code runs on the PC and
on the phone; each device connects only the parts it really has.

```
request -> ANALYZING -> PLANNING -> DISCOVERING_CAPABILITIES <-> BUILDING_CAPABILITY
        -> RUNNING <-> WAITING_APPROVAL -> VERIFYING <-> RECOVERING -> delivery -> COMPLETED
                                     (FAILED and CANCELLED are possible at every point)
```

## What was there, and what is used again

| Needed | Existing part that is used | New |
|---|---|---|
| Engine, retries, undo, cancel | `mission/control.ts` | stages for discovery, building and delivery |
| Permissions and questions | `permissions/`, confirmation cards, the phone's yes | three levels (`mission/capabilities.ts`) |
| Connected services | `api_hub/` (verified, read-only adapters) and its public catalogue | offered to missions as `service:<id>` |
| Taught workflows | `cognition/skillManager.ts` (verified ones) | offered as `workflow:<name>`, as guidance and never replayed blindly |
| Memory | Mission DNA, mission files | domain, tools, skills, missing parts, approvals, recoveries, results |
| PC and phone | the encrypted phone link (`link/`) | "Send to my phone", the details of a mission on the phone |

## The agents

Mission planner, Research, Tool discovery, Capability builder, Coding, Execution, Testing, Security, Recovery,
Verification and Delivery (`mission/agents.ts`). Delivery works by fixed rules, without an AI model. Independent tasks
run in parallel; tasks that depend on each other wait; two agents never hold the same file.

## The capability factory

For each thing a plan needs (`needs`), in this order:

1. Use what is there: a tool, a kept skill (its tests run again first), a connected service or a workflow.
2. Otherwise the discovery agent compares the need with everything on this device and with the catalogue.
3. Build a small skill (`mission/factory.ts`): write, inspect, run its tests, repair, test again, and let a second agent
   judge the real results. At most 3 tries for each skill and 3 skills in a mission (2 on the phone).
4. Ask before contact with a service that is new, even when the network is allowed.
5. Keep it in the library (`missions/skills.v1.json`, on the phone inside the app).
6. If it is not possible: the exact limitation, and an alternative if there is one. Without an alternative the mission
   ends as FAILED with that reason. With one it goes on, and the report says what was done instead.

**The isolated room** (`mission/sandbox.ts`) is QuickJS compiled to WebAssembly: a separate JavaScript engine without
files, network, timers or the app's own objects. A run stops after 0.7 seconds or 64 MB. A skill is data in, data out.
If it needs live data, it names one fixed https address without a key; the app reads that address, not the skill.
A skill whose file was changed after its tests is not used. This fingerprint notices damage and edits; it is not a
protection against someone who already controls the computer.

## Three permission levels

| Level | What | How |
|---|---|---|
| 1 Autonomous | reading and making files in the mission folder, planning, checks, skills in the isolated room | no question |
| 2 Controlled | web, services, ordinary commands, work in apps | the permission set in Settings decides |
| 3 Explicit approval | deleting, sending, buying, installing, accounts, security and system settings, power, high-risk commands | asks every time, also when the permission says "allow"; an answer is never remembered |

A permission that is switched off always wins. Destructive commands that were refused before are still refused.

## Recovery

A failed task is undone, the cause is looked for, and the next try gets the advice. The same error twice makes the
agent change its method. Recovery can give the task to another agent, or order a missing skill. Finished work of other
tasks is kept. Everything is limited: 3 tries for a task, 2 repair rounds, a number of model calls and one hour.
A wrong key, no quota or a "no" ends it at once, because trying again cannot help.

## Results

COMPLETED needs all of it: the checks made by code, the Verification agent, and a last reading of the finished files.
Each result is listed with its size and fingerprint.

## Use

- PC: Home, Missions, or say "mission shuru karo, ...". The tab shows stage, tasks, what it needed, results, and under
  "How it was done" the agents, tools, your answers and recoveries. Kept skills can be removed in the Missions panel.
- Phone: Settings, Missions, or by voice. PC missions show there too: answer, stop, continue, "Send to this phone".
- Nothing to configure. `npm install` brings the two small packages of the isolated room. Routes:
  `GET /api/missions/abilities`, `GET /api/missions/skills`, `POST /api/missions/skills/remove`,
  `POST /api/missions/:id/deliver`.

## Tests

`npm run test:mission`. `tests/godmode.test.ts` has the ten scenarios: existing tools, discovery, a new skill, failure
and recovery, approval, cancel, honest failure, parallel, dependent, and a result that can be checked on disk. It also
tries to break out of the isolated room. The model is simulated; engine, room, checks and folder are real.
Compatibility: old mission files load unchanged, all new fields are optional, and all earlier mission tests pass.

## Limits, plainly

- **Project ECHO** is not in this repository, so nothing could be connected to it. The skill library is the place for it:
  give `MissionPorts` another list of abilities, as `services` does.
- **Smart home:** no system is connected to FRIDAY. Such a mission says so and can write the steps instead. A later
  adapter for, for example, Home Assistant would be a service in the API hub.
- **New agents** are roles with limits in `mission/agents.ts`. FRIDAY makes new skills by itself, not new agents with
  rights: that would let a model widen its own permissions.
- Skills are small data functions. Programs with files and libraries are made by the Coding agent in the mission folder,
  and running them asks first.
- The phone has no commands, no desktop apps and no service reading. Its missions pause when the app is closed.
- Results still depend on the model. The checks catch missing and broken things, not every wrong fact.
