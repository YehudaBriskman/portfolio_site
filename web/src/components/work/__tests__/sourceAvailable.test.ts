import { describe, expect, it } from "vitest";
import { kindOf } from "@/components/projects/catalogue";
import { stateWord } from "@/components/work/words";
import { STATE_KEYS, stateKey } from "@/content/schema";
import { projects } from "@/data/projects";

/* BothyBox is FSL-1.1-MIT: the source is available, the licence is not open source (#951). */
describe("source available", () => {
  it("is a state with a word in both languages, counted with the published work", () => {
    expect(STATE_KEYS).toContain("source-available");
    expect(stateKey("Source available")).toBe("source-available");
    expect(stateWord("source-available", "en")).toBe("Source available");
    expect(stateWord("source-available", "he")).toBe("קוד זמין");
    expect(kindOf("source-available")).toBe("open");
  });

  it("is what the fallback says of BothyBox", () => {
    const bothy = projects.find((p) => p.slug === "bothy")!;
    expect([bothy.state, bothy.status]).toEqual(["source-available", "Source available, self-hosted"]);
  });
});
