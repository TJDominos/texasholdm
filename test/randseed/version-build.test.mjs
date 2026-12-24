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

  // Verify @randseed/game-sdk@0.19.0 shell-origin & relative-baseUrl contracts.
  const envSrc = readFileSync(resolve(process.cwd(), "src/lib/randseed/env.ts"), "utf8");
  const runtimeSrc = readFileSync(resolve(process.cwd(), "src/lib/randseed/runtimeClient.ts"), "utf8");
  const bridgeSrc = readFileSync(resolve(process.cwd(), "src/lib/randseedAgentBridge.ts"), "utf8");
  const roomSrc = readFileSync(resolve(process.cwd(), "src/lib/randseed/roomClientManager.ts"), "utf8");
  const archiveSrc = readFileSync(resolve(process.cwd(), "src/lib/randseed/archiveApi.ts"), "utf8");

  assert.equal(
    /randseed-host-origin/.test(envSrc),
    false,
    "env.ts must not read private randseed-host-origin metadata",
  );
  assert.equal(
    /\bhostOrigin\b/.test(runtimeSrc),
    false,
    "RuntimeClient must not pass hostOrigin under @randseed/game-sdk 0.19.0",
  );
  assert.ok(
    /new\s+AgentGameBridge\s*\(\s*gameId\s*,\s*undefined\s*,\s*adapter\s*\)/.test(bridgeSrc),
    "AgentGameBridge must pass undefined as second argument under @randseed/game-sdk 0.19.0",
  );
  assert.equal(
    /\bbaseUrl\s*:/.test(roomSrc) || /\bbaseUrl\s*:/.test(archiveSrc),
    false,
    "RoomClient and Archive API calls should omit custom baseUrl so SDK preserves hosted relative ./ root",
  );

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
