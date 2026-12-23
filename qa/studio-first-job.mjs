import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

const src = readFileSync(new URL("../studio-9k4m2x/popup.js", import.meta.url), "utf8");
const functions = ["totalSkillPointsFor", "getSkillTierBreakdown", "resolveFirstJobLv"].map(name => {
  const start = src.indexOf("function " + name + "(");
  assert.ok(start >= 0);
  return src.slice(start, src.indexOf("\n}", start) + 2);
});
const first = {id:"first", maxLv:60};
const job = {tier:2, from:"base", maxJobLv:70, skillTree:[first, {id:"second", maxLv:20}, {id:"quest", maxLv:1, questJobLv:2}]};
const ctx = {jobMap:new Map([["base", {skillTree:[first]}]])};
vm.runInNewContext(functions.join("\n"), ctx);
const c = {jobLv:11, skills:{first:42, second:5, quest:1}, skillPoints:2};
assert.equal(ctx.resolveFirstJobLv(c, job), 40);
assert.equal(ctx.resolveFirstJobLv({...c, firstJobLv:41}, job), 41);
assert.equal(ctx.resolveFirstJobLv(c, job, 47), 47);
assert.equal(ctx.resolveFirstJobLv({...c, skillPoints:null}, job), 43);
assert.equal(ctx.resolveFirstJobLv({...c, skills:{} ,skillPoints:49}, job), 40);
for (let lv=40; lv<=50; lv++) {
  const skills = {first:lv-1, second:5};
  assert.equal(ctx.resolveFirstJobLv({jobLv:11, skills}, job), lv);
  const bd = ctx.getSkillTierBreakdown(job, skills, 11, lv);
  assert.equal(bd.secondLocked, false);
  assert.equal(bd.totalMax, 9 + lv - 1 + 10);
}
