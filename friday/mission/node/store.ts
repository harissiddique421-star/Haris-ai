/** The mission database on the PC: two JSON files, written atomically like FRIDAY's other stores. */
import path from "node:path";
import { DebouncedJsonWriter, readJsonFile } from "../../shared/jsonFile";
import type { MissionStorage } from "../control";
import type { MissionDna } from "../dna";
import type { Mission } from "../types";

export class MissionFiles implements MissionStorage {
  private readonly files: { missions: string; dna: string };
  private readonly missions: DebouncedJsonWriter;
  private readonly dna: DebouncedJsonWriter;
  constructor(dataDir: string) {
    const dir = path.join(dataDir, "missions");
    this.files = { missions: path.join(dir, "missions.v1.json"), dna: path.join(dir, "dna.v1.json") };
    this.missions = new DebouncedJsonWriter(this.files.missions);
    this.dna = new DebouncedJsonWriter(this.files.dna);
  }
  async load() {
    const [missions, dna] = await Promise.all([readJsonFile<Mission[]>(this.files.missions, []), readJsonFile<MissionDna[]>(this.files.dna, [])]);
    return { missions: Array.isArray(missions) ? missions : [], dna: Array.isArray(dna) ? dna : [] };
  }
  save(missions: Mission[], dna: MissionDna[]): void { this.missions.schedule(() => missions); this.dna.schedule(() => dna); }
  async flush(): Promise<void> { await Promise.all([this.missions.flush(), this.dna.flush()]); }
}
