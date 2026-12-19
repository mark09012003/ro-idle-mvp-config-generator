(() => {
  const isPreview = new URLSearchParams(location.search).has("preview");
  const hasExtensionRuntime = Boolean(
    isPreview || (globalThis.chrome?.runtime?.id && globalThis.chrome?.storage?.local)
  );
  if (!hasExtensionRuntime) {
    const p = document.createElement("p");
    p.style.cssText = "padding:24px;text-align:center;font:14px system-ui,sans-serif;color:#5a687a;";
    p.textContent = "請從帳號櫃擴充功能側邊欄開啟實用工具。";
    document.body.replaceChildren(p);
    return;
  }
  import("./tools.js").catch((err) => {
    const ch = document.getElementById("character");
    const st = document.getElementById("status");
    if (ch) ch.textContent = "工具載入失敗";
    if (st) st.textContent = err?.message || "請前往 chrome://extensions 重新載入此擴充功能後再試一次。";
  });
})();
