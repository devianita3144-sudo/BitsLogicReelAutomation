import assert from "node:assert";
const R = new URL("../../", import.meta.url).pathname;
process.env.AGENT_TEST_MODE = "1";
const yt = await import(R + "lib/youtube.mjs");
for (const [name, fn] of [["upload", () => yt.upload("x.mp4", { title: "t", description: "d", tags: [] })], ["reply", () => yt.reply("c1", "hi")], ["thumbnail", () => yt.setThumbnail("v", "x.jpg")]])
  await assert.rejects(fn, /TEST MODE is on/, name + " was NOT blocked in test mode");
console.log("ok");
