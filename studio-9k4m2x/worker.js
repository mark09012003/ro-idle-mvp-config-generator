import {attackSkills, builderCatalog, copyTowerFromIdle, equipmentCatalog, monsterSkills, previewCharacter, recommendOneStep, scenarioCatalog, simulate, simulateTower, suggestTowerSettings, supportSkills, targets, testMonsterSkill, testPlayerSkill, towerCatalog} from "../RO-idle-dps/engine.js?v=pq-e91feeda9-1";

self.onmessage = ({data: {id, action, snapshot, options}}) => {
  try {
    if (action === "simulateTower") {
      let lastReportAt = 0;
      const result = simulateTower(options.members, options.simOptions, progress => {
        const now = Date.now();
        if (now - lastReportAt >= 120 || progress.floor === options.simOptions?.endFloor) {
          lastReportAt = now;
          self.postMessage({id, progress});
        }
      });
      self.postMessage({id, result});
      return;
    }
    if (action === "recommendOneStep") {
      const result = recommendOneStep(snapshot, options, progress => {
        self.postMessage({id, progress});
      });
      self.postMessage({id, result});
      return;
    }
    const result = {
      targets: () => targets,
      builder: () => builderCatalog(),
      towerCatalog: () => towerCatalog(),
      suggestTowerSettings: () => suggestTowerSettings(options.snapshot, options.partySize),
      copyTowerFromIdle: () => copyTowerFromIdle(options.snapshot),
      recommendOneStep: () => recommendOneStep(snapshot, options),
      mobSkills: () => monsterSkills(options.monsterId),
      testMobSkill: () => testMonsterSkill(snapshot, options),
      testSkill: () => testPlayerSkill(snapshot, options),
      skills: () => attackSkills(snapshot),
      supportSkills: () => supportSkills(snapshot),
      scenario: () => scenarioCatalog(snapshot),
      equipment: () => equipmentCatalog(snapshot),
      character: () => previewCharacter(snapshot, options.scenario, options.mode, options.monsterId),
      simulate: () => simulate(snapshot, options),
    }[action]();
    self.postMessage({id, result});
  } catch (error) {
    self.postMessage({id, error: error.message});
  }
};
