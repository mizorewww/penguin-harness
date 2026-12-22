/**
 * A model group's mark, the way the kit site draws vendor marks (packages/kit-site/src/site/brand-mark.tsx):
 * Simple Icons (CC0) in the brand's own colour, a near-black or near-white brand following the
 * text colour so it reads on both themes. PenguinHarness's own group, Penguin Go, wears the
 * product's logo. Simple Icons has no mark for OpenAI, TokenDance, SiliconFlow or Fireworks; theirs
 * are the official ones upstream's `ProviderLogo` carries, in the text colour. A brand mark is
 * never drawn by hand, so Zhipu and Atlas Cloud (which that component only approximates), Runcrate
 * and Jina, the custom group and every user-defined group get the kit's one provider glyph
 * (`ModelSelectorLogo` with no logo: a box). No group is drawn as a letter of its name.
 *
 * `ProviderMark` is the one way a group's logo is drawn in this library and the picker.
 */
import type * as React from "react";
import {
  siAnthropic,
  siDeepseek,
  siGooglegemini,
  siMinimax,
  siMoonshotai,
  siOllama,
  siOpencode,
  siOpenrouter,
  siQwen,
  siVllm,
  type SimpleIcon,
} from "simple-icons";
import { AppIcon, ModelSelectorLogo, cn } from "@prismshadow/penguin-kit";
import { ProviderLogo } from "@prismshadow/penguin-ui";
import { PENGUIN_LOGO_URL } from "@prismshadow/penguin-web/internal";

/** The groups PenguinHarness runs itself: they wear the product's own logo. */
const OWN_GROUPS = new Set(["penguin-go"]);

const MARKS: Record<string, SimpleIcon> = {
  anthropic: siAnthropic,
  deepseek: siDeepseek,
  google: siGooglegemini,
  minimax: siMinimax,
  moonshot: siMoonshotai,
  ollama: siOllama,
  "opencode-go": siOpencode,
  openrouter: siOpenrouter,
  "qwen-token-plan": siQwen,
  "qwen-pay-as-you-go": siQwen,
  vllm: siVllm,
};

/**
 * The brand's own colour, or null when it is so dark or so light it would vanish on one of the
 * two themes (Anthropic, Moonshot, OpenCode): those follow the text colour.
 */
export function brandColor(icon: SimpleIcon): string | null {
  const n = parseInt(icon.hex, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return l < 0.03 || l > 0.8 ? null : `#${icon.hex}`;
}

/** The groups whose official mark is upstream's (`ProviderLogo`), as Simple Icons has none. */
const OFFICIAL = new Set(["openai", "tokendance", "siliconflow", "fireworks"]);

/** A group's own mark as an svg, or null when neither set has it. */
export function brandMark(providerId: string): React.ReactElement | null {
  if (OFFICIAL.has(providerId)) return <ProviderLogo provider={providerId} />;
  const icon = Object.hasOwn(MARKS, providerId) ? MARKS[providerId] : undefined;
  if (icon === undefined) return null;
  return (
    <svg viewBox="0 0 24 24" fill={brandColor(icon) ?? "currentColor"} aria-hidden>
      <path d={icon.path} />
    </svg>
  );
}

/**
 * A group's mark in the kit's logo slot: its brand mark, the product's logo for its own group, or
 * the kit's provider glyph.
 */
export function ProviderMark({
  id,
  label,
  className,
}: {
  /** The group id (`anthropic`, `custom`, a user-defined id). */
  id: string;
  /** The group's name, for the slot's `data-provider`; it is never drawn. */
  label: string;
  className?: string;
}) {
  const mark = brandMark(id);
  if (mark !== null)
    return (
      <ModelSelectorLogo provider={label} className={cn(className)}>
        {mark}
      </ModelSelectorLogo>
    );
  return (
    <ModelSelectorLogo
      provider={label}
      className={cn(OWN_GROUPS.has(id) && "rounded-[22%]", className)}
      {...(OWN_GROUPS.has(id) && { src: PENGUIN_LOGO_URL })}
    />
  );
}

/** A brand's mark as a card's icon: in its own colour (ink, for one too dark or light) on the white app tile. */
export function BrandTile({ id, size = 40 }: { id: keyof typeof MARKS; size?: number }) {
  const icon = MARKS[id]!;
  const ink = brandColor(icon) ?? "#1e2227";
  // The mark over the middle of the tile, in the space the app drawings keep.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-9 -9 42 42"><path fill="${ink}" d="${icon.path}"/></svg>`;
  return <AppIcon image={`data:image/svg+xml,${encodeURIComponent(svg)}`} size={size} />;
}
