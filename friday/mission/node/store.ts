/** The mission database on the PC: three JSON files, written atomically like FRIDAY's other stores. */
import path from "node:path";
import { DebouncedJsonWriter, readJsonFile } from "../../shared/jsonFile";
import type { MissionStorage } from "../control";
import type { MissionDna } from "../dna";
import type { Skill } from "../skills";
import type { Mission } from "../types";

export class MissionFiles implements MissionStorage {
  private readonly files: { missions: string; dna: string; skills: string };
  private readonly missions: DebouncedJsonWriter;
  private readonly dna: DebouncedJsonWriter;
  private readonly skills: DebouncedJsonWriter;
  constructor(dataDir: string) {
    const dir = path.join(dataDir, "missions");
    this.files = { missions: path.join(dir, "missions.v1.json"), dna: path.join(dir, "dna.v1.json"), skills: path.join(dir, "skills.v1.json") };
    this.missions = new DebouncedJsonWriter(this.files.missions);
    this.dna = new DebouncedJsonWriter(this.files.dna);
    this.skills = new DebouncedJsonWriter(this.files.skills);
  }
  async load() {
    const [missions, dna, skills] = await Promise.all([readJsonFile<Mission[]>(this.files.missions, []), readJsonFile<MissionDna[]>(this.files.dna, []), readJsonFile<Skill[]>(this.files.skills, [])]);
    return { missions: Array.isArray(missions) ? missions : [], dna: Array.isArray(dna) ? dna : [], skills: Array.isArray(skills) ? skills : [] };
  }
  save(missions: Mission[], dna: MissionDna[], skills: Skill[] = []): void { this.missions.schedule(() => missions); this.dna.schedule(() => dna); this.skills.schedule(() => skills); }
  async flush(): Promise<void> { await Promise.all([this.missions.flush(), this.dna.flush(), this.skills.flush()]); }
}
