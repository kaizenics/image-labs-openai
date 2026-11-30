// Run: node scripts/taskDiff.test.mjs (Node 23.6+ strips the TypeScript types itself).
import assert from "node:assert/strict";
import { describeTaskDiff } from "../src/lib/taskDiff.ts";

const base = { model: "gpt-image-1.5", size: "1024x1024", prompt: "A red dress, sitting pose", mode: "generate" };

assert.deepEqual(describeTaskDiff(base, base), []);
assert.deepEqual(describeTaskDiff(base, { ...base, model: "gpt-image-2", size: "1536x1024" }), [
  "gpt-image-1.5→gpt-image-2",
  "size 1024x1024→1536x1024",
]);
assert.deepEqual(describeTaskDiff(base, { ...base, prompt: "A red dress, standing pose" }), ["+standing", "−sitting"]);
assert.deepEqual(describeTaskDiff(base, { ...base, prompt: "a RED dress sitting pose" }), [], "case and punctuation are ignored");
assert.equal(describeTaskDiff(base, { ...base, prompt: `${base.prompt} one two three four five six seven` })[0], "+one two three four five six…");

console.log("taskDiff ok");
