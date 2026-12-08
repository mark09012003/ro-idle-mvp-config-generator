(() => {
  const hasExtensionRuntime = Boolean(
    globalThis.chrome?.runtime?.id &&
    globalThis.chrome?.storage?.local
  );

  const scriptEl = document.currentScript;
  const toolName = scriptEl?.dataset.toolName || "RO 放置仙境擴充工具";
  const scriptsAttr = scriptEl?.dataset.scripts || "";

  if (!hasExtensionRuntime) {
    const style = document.createElement("style");
    style.textContent = [
      "html,body{margin:0;padding:0;min-height:100vh;background:#eef2f7;color:#1c2430;font:14px/1.55 system-ui,-apple-system,'Segoe UI','Noto Sans TC',sans-serif;}",
      "@media(prefers-color-scheme:dark){html,body{background:#0f1621;color:#e8eff8;}.context-gate{background:#17202e;border-color:#2a3a50;}.context-gate p,.context-gate li{color:#94a6bd;}.context-gate-btn-outline{background:#1e2a3c;color:#e8eff8;border-color:#3c506b;}}",
      ".context-gate-wrap{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px 16px;box-sizing:border-box;}",
      ".context-gate{max-width:480px;width:100%;background:#ffffff;border:1px solid #d7e0eb;border-radius:12px;padding:24px;box-shadow:0 3px 10px rgba(15,23,42,.08);}",
      ".context-gate-badge{display:inline-block;padding:3px 10px;border-radius:999px;background:#1e40af;color:#fff;font-size:12px;font-weight:700;margin-bottom:10px;}",
      ".context-gate h1{margin:0 0 8px;font-size:18px;line-height:1.3;}",
      ".context-gate p{margin:0 0 12px;color:#5a687a;}",
      ".context-gate ol{margin:0 0 18px;padding-left:20px;color:#5a687a;}",
      ".context-gate li{margin-bottom:6px;}",
      ".context-gate-actions{display:flex;flex-wrap:wrap;gap:8px;}",
      ".context-gate-btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 16px;border-radius:8px;font-size:14px;font-weight:700;text-decoration:none;border:1px solid transparent;cursor:pointer;}",
      ".context-gate-btn-primary{background:#2563eb;color:#ffffff;}",
      ".context-gate-btn-outline{background:#f5f8fc;color:#1c2430;border-color:#bac7d8;}",
      ".context-gate-btn:focus-visible{outline:2px solid #2563eb;outline-offset:2px;}",
    ].join("");
    document.head.append(style);

    const wrap = document.createElement("div");
    wrap.className = "context-gate-wrap";
    const card = document.createElement("main");
    card.className = "context-gate";
    card.setAttribute("role", "main");

    const badge = document.createElement("span");
    badge.className = "context-gate-badge";
    badge.textContent = "Chrome 擴充功能專用頁";

    const h1 = document.createElement("h1");
    h1.textContent = `${toolName}需從 Chrome 擴充功能開啟`;

    const desc = document.createElement("p");
    desc.textContent = "目前是在一般網頁分頁中開啟此網址，瀏覽器未提供擴充功能儲存空間與分頁權限，因此已停用本頁初始化。";

    const steps = document.createElement("ol");
    for (const txt of [
      "在 Chrome 安裝並啟用此擴充功能。",
      "登入並開啟 ro-idle.app 遊戲分頁。",
      "點擊瀏覽器右上角擴充圖示開啟側欄或工具視窗。",
    ]) {
      const li = document.createElement("li");
      li.textContent = txt;
      steps.append(li);
    }

    const actions = document.createElement("div");
    actions.className = "context-gate-actions";
    for (const [label, href, primary] of [
      ["回到巡迴配置產生器", "../", true],
      ["單怪 DPS 試算", "../RO-idle-dps/", false],
      ["配點與魔物終結塔", "../studio-9k4m2x/", false],
    ]) {
      const a = document.createElement("a");
      a.className = `context-gate-btn ${primary ? "context-gate-btn-primary" : "context-gate-btn-outline"}`;
      a.href = href;
      a.textContent = label;
      actions.append(a);
    }

    card.append(badge, h1, desc, steps, actions);
    wrap.append(card);
    document.body.replaceChildren(wrap);
    return;
  }

  const list = scriptsAttr.split(",").map(s => s.trim()).filter(Boolean);
  for (const src of list) {
    const s = document.createElement("script");
    s.src = src;
    s.async = false;
    document.body.append(s);
  }
})();
