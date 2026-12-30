import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import ProjectBrief from "@/components/projects/ProjectBrief";
import ProjectDecisions from "@/components/projects/ProjectDecisions";
import ProjectEvolution from "@/components/projects/ProjectEvolution";
import ProjectPictures from "@/components/projects/ProjectPictures";
import type { ProjectEntry } from "@/hooks/useProjects";

const entry = (over: Partial<ProjectEntry>) =>
  ({ problem: null, solution: null, differentiation: null, role: null, outcome: null, ...over }) as ProjectEntry;

const headings = () => screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);

describe("the project page's new sections (#951)", () => {
  it("asks the five questions in order, and only the answered ones", () => {
    const { container } = render(<ProjectBrief entry={entry({ outcome: "O", differentiation: "D", problem: "P", solution: "S" })} />);
    expect([...container.querySelectorAll("dt")].map((d) => d.textContent)).toEqual([
      "The problem",
      "The solution",
      "What sets it apart",
      "What came of it",
    ]);
  });

  it("splits decisions by kind and keeps the untagged under the general heading", () => {
    const decisions = [
      { title: "A", body: "a", kind: "product" as const },
      { title: "B", body: "b", kind: "engineering" as const },
      { title: "C", body: "c" },
    ];
    render(
      <>
        <ProjectDecisions decisions={decisions} kind="product" />
        <ProjectDecisions decisions={decisions} kind="engineering" />
        <ProjectDecisions decisions={decisions} />
      </>,
    );
    expect(headings()).toEqual(["Product decisions", "Engineering decisions", "Decisions worth defending"]);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["A", "B", "C"]);
  });

  it("lists how it grew, and nothing at all without a step", () => {
    const { container, rerender } = render(<ProjectEvolution steps={[]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<ProjectEvolution steps={[{ when: "2025", what: "First release" }]} />);
    expect(headings()).toEqual(["How it grew"]);
    expect(screen.getByRole("listitem")).toHaveTextContent("2025First release");
  });

  it("shows further pictures with their captions, and nothing at all without one", () => {
    const { container, rerender } = render(<ProjectPictures pictures={[]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<ProjectPictures pictures={[{ src: "/projects/mao_dig.jpg", alt: "A spade in a hillside", caption: "Digging" }]} />);
    expect(headings()).toEqual(["Pictures"]);
    expect(screen.getByRole("img", { name: "A spade in a hillside" })).toHaveAttribute("loading", "lazy");
    expect(screen.getByRole("figure")).toHaveTextContent("Digging");
  });
});
