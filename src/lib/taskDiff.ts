import type { ImageTask } from "../types";

type DiffSource = Pick<ImageTask, "model" | "size" | "prompt" | "mode">;

const MAX_WORDS = 6;

function words(text: string) {
  return text.toLowerCase().match(/[\p{L}\p{N}'-]+/gu) ?? [];
}

function listWords(list: string[]) {
  return list.length > MAX_WORDS ? `${list.slice(0, MAX_WORDS).join(" ")}…` : list.join(" ");
}

/** Short "what changed" parts between a task and the one it came from, e.g. ["size 1024x1024→1536x1024", "+standing"]. */
export function describeTaskDiff(parent: DiffSource, child: DiffSource): string[] {
  const parts: string[] = [];
  if (parent.model !== child.model) parts.push(`${parent.model}→${child.model}`);
  if (parent.size !== child.size) parts.push(`size ${parent.size}→${child.size}`);
  if (parent.mode !== child.mode) parts.push(`${parent.mode}→${child.mode}`);

  const before = new Set(words(parent.prompt));
  const after = new Set(words(child.prompt));
  const added = [...after].filter((word) => !before.has(word));
  const removed = [...before].filter((word) => !after.has(word));
  if (added.length) parts.push(`+${listWords(added)}`);
  if (removed.length) parts.push(`−${listWords(removed)}`);

  return parts;
}
