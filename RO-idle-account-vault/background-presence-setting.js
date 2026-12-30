(() => {
  if (globalThis.__roBackgroundPresenceBridge) return;
  globalThis.__roBackgroundPresenceBridge = true;
  const WATCH_SMOOTH_KEY = "pq_watch_smooth_v1";
  const RO_DAMAGE_FX_KEY = "pq_ro_damage_fx_v1";
  const RO_CRIT_SHAKE_KEY = "pq_ro_crit_shake_v1";

  function publish(enabled) {
    window.postMessage({source: "ro-vault:background-presence-setting", enabled}, location.origin);
  }
  function publishWatchSmooth(enabled) {
    window.postMessage({source: "ro-vault:watch-smooth-setting", enabled: enabled !== false}, location.origin);
  }
  function publishRoDamageFx(enabled) {
    window.postMessage({source: "ro-vault:ro-damage-fx-setting", enabled: enabled !== false}, location.origin);
  }
  function publishRoCritShake(enabled) {
    window.postMessage({source: "ro-vault:ro-crit-shake-setting", enabled: enabled !== false}, location.origin);
  }

  chrome.runtime.onMessage.addListener(message => {
    if (message?.type === "ro-vault:background-presence") publish(message.enabled === true);
    if (message?.type === "ro-vault:watch-smooth") publishWatchSmooth(message.enabled !== false);
    if (message?.type === "ro-vault:ro-damage-fx") publishRoDamageFx(message.enabled !== false);
    if (message?.type === "ro-vault:ro-crit-shake") publishRoCritShake(message.enabled !== false);
  });
  chrome.runtime.sendMessage({type: "ro-vault:background-presence-status"})
    .then(result => publish(result?.enabled === true)).catch(() => publish(false));

  if (chrome.storage?.local) {
    chrome.storage.local.get({[WATCH_SMOOTH_KEY]: true, [RO_DAMAGE_FX_KEY]: true, [RO_CRIT_SHAKE_KEY]: true})
      .then(stored => {
        publishWatchSmooth(stored?.[WATCH_SMOOTH_KEY] !== false);
        publishRoDamageFx(stored?.[RO_DAMAGE_FX_KEY] !== false);
        publishRoCritShake(stored?.[RO_CRIT_SHAKE_KEY] !== false);
      })
      .catch(() => {
        publishWatchSmooth(true);
        publishRoDamageFx(true);
        publishRoCritShake(true);
      });
    chrome.storage.onChanged?.addListener((changes, area) => {
      if (area === "local" && changes[WATCH_SMOOTH_KEY]) {
        publishWatchSmooth(changes[WATCH_SMOOTH_KEY].newValue !== false);
      }
      if (area === "local" && changes[RO_DAMAGE_FX_KEY]) {
        publishRoDamageFx(changes[RO_DAMAGE_FX_KEY].newValue !== false);
      }
      if (area === "local" && changes[RO_CRIT_SHAKE_KEY]) {
        publishRoCritShake(changes[RO_CRIT_SHAKE_KEY].newValue !== false);
      }
    });
  }
})();
