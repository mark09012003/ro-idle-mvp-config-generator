import assert from 'node:assert/strict';
import * as m from '../RO-idle-dps/engine.js';
const skill='KN_BOWLINGBASH';
const snap={character:{name:'Knight',job:'knight',baseLv:99,jobLv:50,baseExp:0,jobExp:0,statPoints:0,skillPoints:0,stats:{str:90,agi:20,vit:10,int:10,dex:80,luk:1},hp:999999,sp:999999,zeny:0,skills:{NV_BASIC:9,[skill]:10,SM_BASH:10}},inventory:[],equipment:{},buffs:[],ailments:[],cart:null,config:m.builderCatalog().defaultConfig,mapId:'prt_fild08',heldItems:[],pet:null};
const opts={monsterId:1002,skill,level:10,samples:200,scenario:{infiniteSp:true}};

const full = m.testPlayerSkill(snap, opts);
assert.equal(full.attempts, 200);
for (const roll of full.sampleRolls) {
  assert.equal(roll.parts.length, 2);
  assert.ok(roll.parts.every(n => n > 0));
  assert.equal(roll.damage, roll.parts[0] + roll.parts[1]);
}
assert.equal(full.avgDamage, full.sampleRolls[0].damage);
// Gacha food is stored outside snapshot.buffs. Stronger regular food wins.
const boosted = {...snap, boostMs: {str: 60000}};
assert.equal(m.previewCharacter(boosted).base.STR, m.previewCharacter(snap).base.STR + 5);
assert.ok(m.testPlayerSkill(boosted, opts).avgDamage > full.avgDamage);
assert.equal(m.testPlayerSkill({...snap, boostMs: {str: 0}}, opts).avgDamage, full.avgDamage);
const buffs = [{id: "strFood5", remainingMs: 60000}];
const foodOptions = {...opts, scenario: {...opts.scenario, includeActive: [0]}};
const food = m.testPlayerSkill({...snap, buffs}, foodOptions);
assert.ok(food.avgDamage > m.testPlayerSkill(boosted, opts).avgDamage);
assert.equal(m.testPlayerSkill({...boosted, buffs}, foodOptions).avgDamage, food.avgDamage);
assert.equal(boosted.boostMs.str, 60000);
const bash = m.testPlayerSkill(snap, {...opts, skill: 'SM_BASH'});
assert.equal(bash.attempts, 200);
assert.ok(bash.sampleRolls.every(r => !r.parts && r.damage > 0));

const run = {...opts, mode: 'skill', seconds: 30, trials: 1};
const boss = m.simulate(snap, {...run, monsterId: 1115});
const line = boss.lines.find(l => l.name === '怪物互擊');
assert.ok(line.hits > 0 && line.hits <= line.casts);
assert.equal(line.damage / run.seconds, boss.dps);
assert.ok(boss.timeline.some(e => e.text.includes('＋') && e.text.includes('怪物互擊')));
const lethal = m.simulate(snap, run);
assert.equal(lethal.lines[0].normal.max, full.sampleRolls[0].parts[0]);
assert.equal(lethal.lines[0].damage, lethal.monster.hp * lethal.kills);

snap.character.stats.dex = 1;
const mixed = m.testPlayerSkill(snap, {...opts, monsterId: 1115});
assert.equal(mixed.hits + mixed.misses + mixed.blocked, 200);
for (const roll of mixed.sampleRolls) {
  assert.equal(roll.damage, roll.parts[0] + roll.parts[1]);
  assert.equal(roll.miss, roll.damage === 0);
}
assert.ok(mixed.sampleRolls.some(r => !r.parts[0] && r.parts[1]));
assert.ok(mixed.sampleRolls.some(r => r.parts[0] && !r.parts[1]));
assert.ok(mixed.sampleRolls.some(r => r.miss));
console.log('Bowling Bash and Bash regression checks passed');
