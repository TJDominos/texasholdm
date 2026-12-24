import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadTsModule } from "./_loadTs.mjs";

export default async function versionBuildScenario({ assert }) {
  const pkg = JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf8"));
  const lock = JSON.parse(readFileSync(resolve(process.cwd(), "package-lock.json"), "utf8"));

  assert.equal(
    lock.packages?.[""]?.dependencies?.["@randseed/game-sdk"],
    pkg.dependencies["@randseed/game-sdk"],
    "package-lock root matches @randseed/game-sdk pin",
  );
  assert.equal(
    lock.packages?.["node_modules/@randseed/game-sdk"]?.version,
    pkg.dependencies["@randseed/game-sdk"],
    "installed lock entry matches @randseed/game-sdk version",
  );
  assert.ok(
    typeof lock.packages?.["node_modules/@randseed/server-sdk"]?.resolved === "string" &&
      lock.packages["node_modules/@randseed/server-sdk"].resolved.includes("#"),
    "server-sdk lock entry pins an exact commit SHA",
  );

  // Verify resolveRoomBaseUrl preserves multi-segment Play/Preview/Sandbox path prefixes.
  const prevWindow = globalThis.window;
  try {
    globalThis.window = {
      location: { href: "https://dev.randseed.org/play/game-123/v2/t/table_2" },
    };
    const { resolveRoomBaseUrl } = await loadTsModule("src/lib/randseed/env.ts");
    assert.equal(
      resolveRoomBaseUrl(),
      "https://dev.randseed.org/play/game-123/v2/",
      "resolveRoomBaseUrl preserves multi-segment path prefix while stripping /t/table_2",
    );
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }

  // Verify roomActionScope and reconciler isolate pending actions across match/room scope changes.
  const { createRoomActionReconciler, roomActionScope } = await loadTsModule(
    "src/lib/randseed/roomActionReconciliation.ts",
  );
  const mem = new Map();
  const reconciler = createRoomActionReconciler({
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, v),
  });
  const alloc1 = {
    roomId: "room-1",
    playerId: "p1",
    scope: { gameId: "g1", environment: "test", versionId: "v1" },
  };
  const snap1 = { scope: alloc1.scope, matchId: "m1", matchSeq: 1, tick: 1, state: {} };
  const snap2 = { scope: alloc1.scope, matchId: "m2", matchSeq: 2, tick: 1, state: {} };

  const key1 = roomActionScope(alloc1, snap1, { action: "fold", tableId: "table_1" });
  const key2 = roomActionScope(alloc1, snap2, { action: "fold", tableId: "table_1" });
  assert.ok(key1 !== key2, "turn action scope changes cleanly across matches");
  assert.equal(reconciler.begin(key1, "act-1", alloc1, "m1"), true, "pending action begins cleanly");
  assert.equal(reconciler.check(key2, alloc1, snap2), null, "new match scope is not blocked by prior match action");
}
