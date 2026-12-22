/**
 * Which pages outside the workspace layout stay mounted (page-workspace/kept-routes.ts).
 */
import { describe, expect, it } from "vitest";
import {
  dropRoute,
  visitRoute,
  type KeptRoute,
} from "@prismshadow/penguin-library-workspace/web/page-workspace/kept-routes";

const visits = (...paths: string[]) =>
  paths.reduce<readonly KeptRoute[]>((kept, path) => visitRoute(kept, path, 3), []);
const paths = (kept: readonly KeptRoute[]) => kept.map((route) => route.path);

describe("the pages kept mounted outside the workspace", () => {
  it("keeps the last few, and lets the one left longest ago go", () => {
    expect(paths(visits("/agents", "/settings/general", "/settings/account"))).toEqual([
      "/agents",
      "/settings/general",
      "/settings/account",
    ]);
    expect(paths(visits("/agents", "/a", "/b", "/c"))).toEqual(["/a", "/b", "/c"]);
    expect(paths(visits("/agents", "/a", "/b", "/agents", "/c"))).toEqual(["/agents", "/b", "/c"]);
  });

  it("moves no slot when one is visited again, and changes nothing while it stays on screen", () => {
    const kept = visits("/agents", "/a", "/agents");
    expect(paths(kept)).toEqual(["/agents", "/a"]);
    expect(visitRoute(kept, "/agents", 3)).toBe(kept);
  });

  it("drops one page and leaves the others as they were", () => {
    const kept = visits("/agents", "/settings");
    expect(paths(dropRoute(kept, "/settings"))).toEqual(["/agents"]);
    expect(dropRoute(kept, "/elsewhere")).toBe(kept);
  });
});
