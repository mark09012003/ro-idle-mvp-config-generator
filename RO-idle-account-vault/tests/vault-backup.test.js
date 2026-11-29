const assert = require("node:assert/strict");
const test = require("node:test");

require("../lib.js");
const { AccountVault } = globalThis;
const RouteApply = require("../route-apply.js");

test("buildVaultBackup and parseVaultBackup round-trip structured backup safely", () => {
  const dump = {
    teams: ["主隊", "副隊", "主隊"],
    viewTeam: "主隊",
    profiles: [
      {
        id: "p-1",
        name: "user_alpha",
        account: "user_alpha",
        accountId: 1001,
        label: "帶隊鐵匠",
        team: "主隊",
        pinned: true,
        sortOrder: 0,
        characters: [{ id: 11, name: "阿明", job: "whitesmith", baseLv: 99, jobLv: 70, running: true }],
      },
      {
        id: "p-2",
        name: "gmail@example.com",
        account: "gmail@example.com",
        provider: "google",
        accountId: 1002,
        label: "純輔神官",
        team: "主隊",
        characters: [{ id: 12, name: "小補", job: "high_priest", baseLv: 98, jobLv: 65, running: false }],
      },
    ],
    "credentials:p-1": { account: "user_alpha", password: "secret" },
    "credentials:p-2": { account: "should-not-matter", password: "ignored-on-google-merge" },
    "credentials:orphan": { account: "ghost", password: "123" },
    routeCharacterRoles: { "id:11": "output", "id:12": "support", "id:bad": "hacker" },
  };

  const backup = AccountVault.buildVaultBackup(dump);
  assert.equal(backup.format, "ro-idle-account-vault-backup");
  assert.equal(backup.version, 1);
  assert.deepEqual(backup.teams, ["主隊", "副隊"]);
  assert.equal(backup.profiles.length, 2);
  assert.equal(Boolean(backup.credentials["credentials:p-1"]), true);
  assert.equal(Boolean(backup.credentials["credentials:orphan"]), false);
  assert.deepEqual(backup.routeCharacterRoles, { "id:11": "output", "id:12": "support" });

  const parsed = AccountVault.parseVaultBackup(JSON.stringify(backup));
  assert.equal(parsed.profiles.length, 2);
  assert.equal(parsed.credentials["credentials:p-1"].password, "secret");
  assert.deepEqual(parsed.routeCharacterRoles, { "id:11": "output", "id:12": "support" });
});

test("parseVaultBackup accepts raw chrome.storage.local dump from published Web Store version", () => {
  const rawDump = {
    teams: ["主隊"],
    viewTeam: "主隊",
    profiles: [
      {
        id: "store-1",
        name: "hero01",
        account: "hero01",
        accountId: 5001,
        team: "主隊",
        characters: [{ id: 501, name: "神射手A", job: "sniper", baseLv: 99, running: true }],
      },
    ],
    "credentials:store-1": { account: "hero01", password: "pw1" },
  };

  const parsed = AccountVault.parseVaultBackup(JSON.stringify(rawDump));
  assert.equal(parsed.profiles.length, 1);
  assert.equal(parsed.profiles[0].account, "hero01");
  assert.deepEqual(parsed.credentials["credentials:store-1"], { account: "hero01", password: "pw1" });

  const merged = AccountVault.mergeVaultBackup(
    {
      profiles: [{ id: "local-existing", name: "existing", account: "existing", accountId: 9999, team: "舊隊", characters: [] }],
      teams: ["舊隊"],
      viewTeam: "",
      routeRoles: {},
    },
    parsed
  );
  assert.equal(merged.profiles.length, 2);
  assert.deepEqual(merged.teams, ["舊隊", "主隊"]);
  assert.equal(merged.stats.added, 1);
  assert.equal(merged.stats.credentialsImported, 1);
  assert.deepEqual(merged.credentialsToSet["credentials:store-1"], { account: "hero01", password: "pw1" });
});

test("mergeVaultBackup updates matching account without duplicating and strips Google credentials", () => {
  const existing = {
    profiles: [
      { id: "orig-1", name: "user_a", account: "user_a", accountId: 77, label: "舊名稱", team: "主隊", characters: [] },
      { id: "orig-g", name: "g@test.com", account: "g@test.com", provider: "google", accountId: 88, team: "主隊", characters: [] },
    ],
    teams: ["主隊"],
    viewTeam: "主隊",
    routeRoles: { "id:10": "assist" },
  };
  const backup = AccountVault.parseVaultBackup({
    format: "ro-idle-account-vault-backup",
    version: 1,
    teams: ["主隊", "二隊"],
    profiles: [
      { id: "new-id-same-acct", name: "user_a", account: "user_a", accountId: 77, label: "新名稱", team: "主隊", characters: [{ id: 10, name: "小鐵", job: "whitesmith" }] },
      { id: "new-g", name: "g@test.com", account: "g@test.com", provider: "google", accountId: 88, team: "二隊", characters: [] },
    ],
    credentials: {
      "credentials:new-id-same-acct": { account: "user_a", password: "updated-pw" },
      "credentials:new-g": { account: "g@test.com", password: "must-not-save" },
    },
    routeCharacterRoles: { "id:10": "output" },
  });

  const merged = AccountVault.mergeVaultBackup(existing, backup);
  assert.equal(merged.profiles.length, 2);
  assert.equal(merged.profiles[0].id, "orig-1");
  assert.equal(merged.profiles[0].label, "新名稱");
  assert.deepEqual(merged.credentialsToSet, { "credentials:orig-1": { account: "user_a", password: "updated-pw" } });
  assert.equal(merged.routeRoles["id:10"], "output");
  assert.equal(merged.stats.updated, 2);
  assert.equal(merged.stats.added, 0);
});

test("RouteApply.checkRoleWarning warns on role mismatch and support job as leader", () => {
  const singleSupportPack = { kind: "single", detectedSingleRole: "support" };
  const leaderChar = { id: 1, name: "神工匠", job: "whitesmith" };
  const warn1 = RouteApply.checkRoleWarning(singleSupportPack, "single", leaderChar, "output");
  assert.match(warn1, /輔助角色/);

  const multiPack = { kind: "multi" };
  const priestChar = { id: 2, name: "神官", job: "high_priest" };
  const warn2 = RouteApply.checkRoleWarning(multiPack, "output", priestChar, "output");
  assert.match(warn2, /輔助職業/);

  const ok = RouteApply.checkRoleWarning(multiPack, "support", priestChar, "support");
  assert.equal(ok, "");
});

test("parseVaultBackup rejects invalid JSON and non-vault payloads", () => {
  assert.throws(() => AccountVault.parseVaultBackup("{bad json"), /JSON/);
  assert.throws(() => AccountVault.parseVaultBackup(JSON.stringify({ hello: "world" })), /不是帳號櫃備份檔/);
});
