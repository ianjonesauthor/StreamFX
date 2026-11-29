
import { LiveConnection } from "tiklive/core";
import { Effect, Stream } from "effect";

const username = (process.argv[2] || "").replace(/^@/, "").trim();

if (!username) {
    console.error("Usage: node tiklive-test.mjs YOUR_TIKTOK_USERNAME");
    process.exit(1);
}

console.log(`[StreamFX] Testing TikTok LIVE connection to @${username}`);
console.log("[StreamFX] Waiting for connection and events...");
console.log("Press Ctrl+C to stop.\n");

const program = LiveConnection.events(username).pipe(
    Stream.runForEach((event) =>
        Effect.sync(() => {
            console.log("\n--------------------------------");
            console.log("EVENT:", event.type);
            console.log(JSON.stringify(event, null, 2));
            console.log("--------------------------------\n");
        })
    ),
    Effect.provide(LiveConnection.layer())
);

Effect.runPromise(program).catch((error) => {
    console.error("\n[StreamFX] TikTok connection failed:");
    console.error(error);
    process.exitCode = 1;
});
