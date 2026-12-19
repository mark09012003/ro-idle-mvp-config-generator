const test = require("node:test");
const assert = require("node:assert/strict");
require("../lib.js");
const { replaceSession } = globalThis.AccountVault;

const cookie = {name:"session", value:"old", domain:"playpq.com", hostOnly:true,
  path:"/", secure:true, httpOnly:true, sameSite:"lax", storeId:"0"};
const profile = {accountId:12, cookies:[{...cookie, value:"new"}]};

function mockCookies() {
  const jar = [cookie, {...cookie, storeId:"1"}, {...cookie, domain:"discord.com"}];
  globalThis.chrome = {cookies:{
    getAll: async () => jar.slice(),
    remove: async ({url, storeId, name}) => {
      const index = jar.findIndex(c => c.domain === new URL(url).hostname && c.storeId === storeId && c.name === name);
      return index < 0 ? null : jar.splice(index, 1)[0];
    },
    set: async ({url, ...details}) => {
      const saved = {...details, domain:new URL(url).hostname};
      jar.push(saved);
      return saved;
    },
  }};
  return jar;
}

test("switch verifies ID, preserves HttpOnly and isolates domains and stores", async () => {
  const jar = mockCookies();
  await replaceSession("0", profile, async () => {
    assert.equal(jar.at(-1).value, "new");
    return "12";
  });
  assert.equal(jar.at(-1).httpOnly, true);
  assert.equal(jar.at(-1).sameSite, "lax");
  assert.deepEqual(jar.map(c => c.value), ["old","old","new"]);
});

test("wrong account or failed verification restores prior session", async () => {
  for (const verify of [async () => 13, async () => null, async () => { throw Error("offline"); }]) {
    const jar = mockCookies();
    await assert.rejects(replaceSession("0", profile, verify));
    assert.deepEqual(jar.map(c => c.value), ["old","old","old"]);
  }
});

test("expired, foreign, or empty sessions leave current cookies untouched", async () => {
  for (const patch of [{expirationDate:1}, {storeId:"1"}, {domain:"discord.com"}, {name:"ro_lb2"}]) {
    const jar = mockCookies();
    await assert.rejects(replaceSession("0", {...profile, cookies:[{...cookie,...patch}]}, async () => 12));
    assert.equal(jar[0], cookie);
  }
});

test("new Discord login clears only the selected game store", async () => {
  const jar = mockCookies();
  await replaceSession("0", null);
  assert.equal(jar.length, 2);
  assert.equal(jar[0].storeId, "1");
  assert.equal(jar[1].domain, "discord.com");
});

test("write failure rolls back, reports when recovery also fails", async () => {
  const jar = mockCookies();
  const set = chrome.cookies.set;
  chrome.cookies.set = details => details.value === "new" ? null : set(details);
  await assert.rejects(replaceSession("0", profile), /無法還原遊戲/);
  assert.equal(jar.at(-1).value, "old");
  chrome.cookies.set = () => null;
  await assert.rejects(replaceSession("0", profile), /無法還原原帳號/);
});

test("backup excludes game session data and import cannot replace a local session", () => {
  const vault = globalThis.AccountVault;
  const saved = {...profile, id:"a", account:"user", provider:"discord",
    fingerprint:"secret", localStorageData:{token:"secret"}, sessionStorageData:{token:"secret"}};
  const backup = vault.buildVaultBackup({profiles:[saved]});
  assert.equal(JSON.stringify(backup).includes("secret"), false);
  assert.equal(backup.profiles[0].cookies, undefined);
  backup.profiles[0].cookies = [{...cookie,value:"foreign"}];
  const parsed = vault.parseVaultBackup(JSON.stringify(backup));
  const merged = vault.mergeVaultBackup({profiles:[saved]}, parsed);
  assert.deepEqual(merged.profiles[0].cookies, saved.cookies);
});

test("sidepanel CSP allows connect-src to https://playpq.com", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const html = fs.readFileSync(path.join(__dirname, "..", "sidepanel.html"), "utf8");
  const match = html.match(/http-equiv=["']Content-Security-Policy["'][^>]*content="([^"]+)"/i);
  assert.ok(match, "sidepanel.html must declare Content-Security-Policy meta tag");
  const connectSrc = match[1].match(/(?:^|;\s*)connect-src\s+([^;]+)/i);
  assert.ok(connectSrc, "CSP must declare connect-src");
  assert.match(connectSrc[1], /(?:^|\s)https:\/\/playpq\.com(?:\s|$)/);
});
