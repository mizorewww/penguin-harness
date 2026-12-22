import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { S } from "@prismshadow/penguin-web/internal";
import { BrandTile, ProviderMark } from "../brand-mark";

function logo(id: string, label: string) {
  return renderToStaticMarkup(createElement(ProviderMark, { id, label, className: "size-4" }));
}

describe("the provider mark shared by chat and the model picker", () => {
  it("uses the kit logo slot for brand marks and the custom group", () => {
    const brand = logo("deepseek", "DeepSeek");
    expect(brand).toContain('data-slot="model-selector-logo"');
    expect(brand).toContain("size-4");
    expect(brand).toContain("<path");
    expect(logo("custom", "Custom")).toContain("lucide-box");
  });

  it("gives OpenAI and TokenDance, which Simple Icons has not, each its own official mark", () => {
    const marks = ["openai", "tokendance", "siliconflow", "fireworks"].map((id) => logo(id, id));
    for (const mark of marks) {
      expect(mark).toContain('data-slot="model-selector-logo"');
      expect(mark).toContain("<path");
      expect(mark).not.toContain("lucide-box");
    }
    const drawings = marks.map((mark) => /<path[^>]* d="([^"]+)"/.exec(mark)?.[1]);
    expect(new Set(drawings).size).toBe(marks.length);
  });

  it("puts each model example's service on its card by its own mark, on the white tile", () => {
    const ids = S.models.aiAddExamples.map((example) => example.key);
    const icons = ids.map((id) => renderToStaticMarkup(createElement(BrandTile, { id })));
    for (const icon of icons) expect(icon).toContain("data:image/svg+xml,");
    expect(new Set(icons).size).toBe(ids.length);
  });

  it("draws the generic provider glyph for unknown groups, never a letter from the label", () => {
    for (const mark of [logo("local", "Work"), logo("constructor", "自建")]) {
      expect(mark).toContain('data-slot="model-selector-logo-glyph"');
      expect(mark).not.toMatch(/>[^<]+<\/span>/);
    }
  });
});
