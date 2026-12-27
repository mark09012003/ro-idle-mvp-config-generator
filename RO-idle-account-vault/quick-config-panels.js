(function (root) {
  const M = root.QuickConfigModel;
  const S = root.QuickConfigSmart;

  const SKILL_USE_OPTIONS = [
    ["attack", "攻擊"],
    ["buff", "輔助"],
    ["heal", "回復"],
    ["escape", "逃生"],
  ];
  const SKILL_REPEAT_OPTIONS = [
    ["continuous", "持續施放"],
    ["once", "每怪一次"],
  ];
  const UNAVAILABLE_MODES = [
    ["recover", "安全回復"],
    ["fly", "隨機瞬移"],
    ["butterfly", "返回城鎮"],
    ["teleport", "瞬移技能"],
  ];
  const EQUIP_SLOTS = [
    ["weapon", "武器"], ["shield", "盾／左手"], ["ammo", "箭矢"],
    ["headTop", "頭上"], ["headMid", "頭中"], ["headLow", "頭下"],
    ["armor", "鎧甲"], ["garment", "披肩"], ["shoes", "鞋子"],
    ["accessory1", "飾品1"], ["accessory2", "飾品2"],
  ];

  // Official target dropdown labels matching AutoSkillConfig.tsx
  function targetOptionsForSkill(skillId) {
    if (skillId === "PR_SUFFRAGIUM") return [["", "只對隊友"], ["self", "只對自己"]];
    if (skillId === "AS_ENCHANTPOISON") return [["", "只對自己"], ["allies", "只對隊友"]];
    return [["", "自己優先，再給隊友"], ["allies", "只對隊友"], ["self", "只對自己"]];
  }

  function showPercentForSkill(sk) {
    if (sk.use === "attack") return { label: "SP≥", unit: "%" };
    if (sk.use === "escape") return { label: "HP<", unit: "%" };
    if (sk.use === "heal") {
      if (sk.skill === "AL_BLESSING" || sk.skill === "SA_DISPELL") return null;
      if (sk.skill === "MO_ABSORBSPIRITS") return { label: "SP<", unit: "%" };
      return { label: "HP<", unit: "%" };
    }
    return null; // buff does NOT use percent in official game!
  }

  function buildEnumSummary(vals, pairs) {
    const map = new Map(pairs || []);
    return vals.map((v) => map.get(v) || v).join("、");
  }

  // ==========================================================================
  // Official Add-on-Demand Condition Block Editor (Zero Clutter, 1-line Rows)
  // ==========================================================================
  function buildCondEditor(ctx, condObj, onCondChange, opts = {}) {
    const { el, catalogs, makeNumInput, makeSelect, buildSmartMapPicker, buildSmartSkillPicker, skillName, monsterName } = ctx;
    const hideTarget = opts.kind === "escape";
    const c = condObj && typeof condObj === "object" ? condObj : {};
    const defs = (M.COND_BLOCK_DEFS || []).filter((d) => !(hideTarget && d.group === "正在打的怪"));
    const defByKey = new Map(defs.map((d) => [d.key, d]));
    const activeKeys = Object.keys(c).filter((k) => {
      const v = c[k];
      if (v === undefined || v === null || v === "") return false;
      if (Array.isArray(v) && !v.length) return false;
      return true;
    });

    const patch = (key, val, shouldRender = false) => {
      const next = { ...c };
      if (val === undefined || val === null || val === "" || (Array.isArray(val) && !val.length)) {
        delete next[key];
      } else {
        next[key] = val;
      }
      onCondChange(M.cleanCondObject(next));
      if (shouldRender && ctx.render) ctx.render();
    };

    const rows = [];
    for (const key of activeKeys) {
      const def = defByKey.get(key) || { key, label: key, type: "raw" };
      const val = c[key];
      let editorNode = null;

      if (def.type === "num") {
        editorNode = el("span", { class: "qc-num-unit" }, [
          makeNumInput(Number(val) || 0, def.min ?? 0, def.max ?? 9999, (v) => patch(key, v, false)),
          def.unit || "",
        ]);
      } else if (def.type === "bool") {
        editorNode = makeSelect(
          [["true", def.trueLabel || "是"], ["false", def.falseLabel || "否"]],
          val === true ? "true" : "false",
          (v) => patch(key, v === "true", false)
        );
      } else if (def.type === "statusList" || def.type === "mobStatusList") {
        const list = Array.isArray(val) ? val : [];
        const labelMap = def.type === "mobStatusList" ? M.MOB_STATUS_LABELS : { ...M.AILMENT_LABELS, ...(catalogs?.skills || {}) };
        const statusOpts = S ? S.buildStatusOptions({ kind: def.type === "mobStatusList" ? "mob" : "player", model: M, catalogs }) : [];
        editorNode = el("div", { class: "qc-cond-multi" }, [
          list.length ? el("div", { class: "qc-sel-pills" }, list.map((sid) => el("span", { class: "qc-sel-pill" }, [
            labelMap[sid] || sid,
            el("button", { class: "qc-chip-x", type: "button", onClick: () => patch(key, list.filter((x) => x !== sid), true) }, ["×"]),
          ]))) : null,
          S ? S.createSmartCombobox(el, {
            options: statusOpts,
            value: "",
            placeholder: "搜尋狀態名稱或 ID…",
            emptyLabel: "+ 加入狀態…",
            actionLabel: "+ 加",
            activeSet: new Set(list),
            compact: true,
            onSelect: (sid) => {
              if (!sid) return;
              const next = list.includes(sid) ? list.filter((x) => x !== sid) : [...list, sid];
              patch(key, next, true);
            },
          }) : null,
        ]);
      } else if (def.type === "jobList") {
        const list = Array.isArray(val) ? val : [];
        const famPairs = M.getJobFamilyOptions ? M.getJobFamilyOptions(catalogs.jobLabels) : M.JOB_FAMILY_OPTIONS;
        const jobOpts = famPairs.map(([jid, jlabel]) => ({
          value: jid, label: jlabel, subtitle: jid, tags: ["all"], recommended: false, recScore: 0,
        }));
        editorNode = el("div", { class: "qc-cond-multi" }, [
          list.length ? el("div", { class: "qc-sel-pills" }, list.map((jid) => el("span", { class: "qc-sel-pill" }, [
            buildEnumSummary([jid], famPairs),
            el("button", { class: "qc-chip-x", type: "button", onClick: () => patch(key, list.filter((x) => x !== jid), true) }, ["×"]),
          ]))) : null,
          S ? S.createSmartCombobox(el, {
            options: jobOpts,
            value: "",
            placeholder: "搜尋職業…",
            emptyLabel: "+ 加入職業…",
            actionLabel: "+ 加",
            activeSet: new Set(list),
            compact: true,
            onSelect: (jid) => {
              if (!jid) return;
              const next = list.includes(jid) ? list.filter((x) => x !== jid) : [...list, jid];
              patch(key, next, true);
            },
          }) : null,
        ]);
      } else if (def.type === "enumList") {
        const list = Array.isArray(val) ? val : [];
        const pairs = def.options || [];
        const enumOpts = pairs.map(([eid, ename]) => ({
          value: eid, label: ename, subtitle: eid, tags: ["all"], recommended: false, recScore: 0,
        }));
        editorNode = el("div", { class: "qc-cond-multi" }, [
          list.length ? el("div", { class: "qc-sel-pills" }, list.map((eid) => el("span", { class: "qc-sel-pill" }, [
            buildEnumSummary([eid], pairs),
            el("button", { class: "qc-chip-x", type: "button", onClick: () => patch(key, list.filter((x) => x !== eid), true) }, ["×"]),
          ]))) : null,
          S ? S.createSmartCombobox(el, {
            options: enumOpts,
            value: "",
            placeholder: `搜尋${def.label}…`,
            emptyLabel: `+ 選擇${def.label}…`,
            actionLabel: "+ 加",
            activeSet: new Set(list),
            compact: true,
            onSelect: (eid) => {
              if (!eid) return;
              const next = list.includes(eid) ? list.filter((x) => x !== eid) : [...list, eid];
              patch(key, next, true);
            },
          }) : null,
        ]);
      } else if (def.type === "monsterList") {
        const list = Array.isArray(val) ? val.map(Number) : [];
        const monOpts = S ? S.buildMonsterOptions({ catalogs, draft: ctx.qstate.draft, recentIds: S.loadRecent("monster") }) : [];
        editorNode = el("div", { class: "qc-cond-multi" }, [
          list.length ? el("div", { class: "qc-sel-pills" }, list.map((mid) => el("span", { class: "qc-sel-pill" }, [
            monsterName(mid),
            el("button", { class: "qc-chip-x", type: "button", onClick: () => patch(key, list.filter((x) => x !== mid), true) }, ["×"]),
          ]))) : null,
          S ? S.createSmartCombobox(el, {
            options: monOpts,
            value: "",
            placeholder: "搜尋怪物名稱或 ID…",
            emptyLabel: "+ 加入怪物…",
            actionLabel: "+ 加",
            activeSet: new Set(list.map(String)),
            compact: true,
            onSelect: (midStr) => {
              const mid = Number(midStr);
              if (!mid) return;
              const next = list.includes(mid) ? list.filter((x) => x !== mid) : [...list, mid];
              patch(key, next, true);
            },
          }) : null,
        ]);
      } else if (def.type === "mapList") {
        const list = Array.isArray(val) ? val : [];
        editorNode = el("div", { class: "qc-cond-multi" }, [
          list.length ? el("div", { class: "qc-sel-pills" }, list.map((mid) => el("span", { class: "qc-sel-pill" }, [
            catalogs?.mapById?.get(mid)?.name || mid,
            el("button", { class: "qc-chip-x", type: "button", onClick: () => patch(key, list.filter((x) => x !== mid), true) }, ["×"]),
          ]))) : null,
          buildSmartMapPicker ? buildSmartMapPicker("", (mid) => {
            if (!mid) return;
            const next = list.includes(mid) ? list.filter((x) => x !== mid) : [...list, mid];
            patch(key, next, true);
          }, { actionLabel: "+ 限定", emptyLabel: "+ 加入地圖…", activeSet: new Set(list), compact: true }) : null,
        ]);
      } else if (def.type === "skillList") {
        const list = Array.isArray(val) ? val : [];
        editorNode = el("div", { class: "qc-cond-multi" }, [
          list.length ? el("div", { class: "qc-sel-pills" }, list.map((sid) => el("span", { class: "qc-sel-pill" }, [
            skillName(sid),
            el("button", { class: "qc-chip-x", type: "button", onClick: () => patch(key, list.filter((x) => x !== sid), true) }, ["×"]),
          ]))) : null,
          buildSmartSkillPicker ? buildSmartSkillPicker("", (sid) => {
            if (!sid) return;
            const next = list.includes(sid) ? list.filter((x) => x !== sid) : [...list, sid];
            patch(key, next, true);
          }, { actionLabel: "+ 加", emptyLabel: "+ 加入技能…", activeSet: new Set(list), compact: true }) : null,
        ]);
      } else {
        editorNode = el("span", { class: "qc-hint" }, [JSON.stringify(val)]);
      }

      rows.push(el("div", { class: "qc-cond-row" }, [
        el("div", { class: "qc-cond-head" }, [
          el("span", { class: "qc-cond-label" }, [def.label]),
          el("button", { class: "qc-chip-x", type: "button", title: "移除此條件", onClick: () => patch(key, undefined, true) }, ["×"]),
        ]),
        editorNode,
      ]));
    }

    // Single-line SmartCombobox to add any official condition block on demand
    const addableOpts = defs
      .filter((d) => !activeKeys.includes(d.key))
      .map((d) => ({
        value: d.key,
        label: d.label,
        subtitle: d.group,
        badge: d.group,
        recommended: ["selfHas", "selfLacks", "allyLacks", "allyTargetLacks", "allyTargetJobs", "minEnemies", "targetLacks", "spAbove"].includes(d.key),
        recScore: ["selfHas", "selfLacks", "allyLacks", "allyTargetLacks", "allyTargetJobs", "minEnemies"].includes(d.key) ? 90 : 40,
        tags: [d.group, ["selfHas", "selfLacks", "allyLacks", "allyTargetLacks", "allyTargetJobs", "minEnemies"].includes(d.key) ? "rec" : "", "all"].filter(Boolean),
        searchFields: [d.key, d.group],
      }));

    const addCondCombo = S
      ? S.createSmartCombobox(el, {
          options: addableOpts,
          value: "",
          placeholder: "搜尋條件（如 狀態、隊友、職業、負重、圍攻）…",
          emptyLabel: "+ 新增條件（自身／隊友／目標／周圍）…",
          actionLabel: "+ 新增",
          filters: [
            { id: "all", label: "全部" },
            { id: "自己", label: "自己" },
            { id: "隊友", label: "隊友" },
            ...(!hideTarget ? [{ id: "正在打的怪", label: "目標" }] : []),
            { id: "周圍", label: "周圍" },
          ],
          defaultFilter: "all",
          maxShown: 45,
          onSelect: (condKey) => {
            const def = defByKey.get(condKey);
            if (!def) return;
            const nextVal = Array.isArray(def.defaultVal) ? [] : def.defaultVal;
            if (Array.isArray(nextVal)) {
              // Seed placeholder so row shows up immediately for picking items
              const next = { ...c, [condKey]: ["__empty__"] };
              // Store directly as empty array in draft by mutating via caller then cleaning on save
              // Actually simpler: keep UI open key marker or store empty array directly
              onCondChange({ ...c, [condKey]: [] });
            } else {
              onCondChange({ ...c, [condKey]: nextVal });
            }
            if (ctx.render) ctx.render();
          },
        })
      : null;

    // Also render any pending empty-array conditions that user just clicked "+ 新增" on
    // (Wait: Object.keys(c) includes them if cleanCondObject wasn't called yet!)
    const pendingListKeys = Object.keys(c).filter((k) => Array.isArray(c[k]) && c[k].length === 0 && !activeKeys.includes(k));
    for (const pk of pendingListKeys) {
      const def = defByKey.get(pk);
      if (!def) continue;
      let picker = null;
      if (def.type === "statusList" || def.type === "mobStatusList") {
        const statusOpts = S ? S.buildStatusOptions({ kind: def.type === "mobStatusList" ? "mob" : "player", model: M, catalogs }) : [];
        picker = S.createSmartCombobox(el, {
          options: statusOpts, value: "", placeholder: "搜尋狀態…", emptyLabel: "+ 加入狀態…", actionLabel: "+ 加", compact: true,
          onSelect: (sid) => { if (sid) patch(pk, [sid], true); },
        });
      } else if (def.type === "jobList") {
        picker = S.createSmartCombobox(el, {
          options: M.JOB_FAMILY_OPTIONS.map(([jid, jl]) => ({ value: jid, label: jl, subtitle: jid, tags: ["all"] })),
          value: "", placeholder: "搜尋職業…", emptyLabel: "+ 加入職業…", actionLabel: "+ 加", compact: true,
          onSelect: (jid) => { if (jid) patch(pk, [jid], true); },
        });
      } else if (def.type === "enumList") {
        picker = S.createSmartCombobox(el, {
          options: (def.options || []).map(([eid, elbl]) => ({ value: eid, label: elbl, subtitle: eid, tags: ["all"] })),
          value: "", placeholder: `搜尋${def.label}…`, emptyLabel: `+ 選擇${def.label}…`, actionLabel: "+ 加", compact: true,
          onSelect: (eid) => { if (eid) patch(pk, [eid], true); },
        });
      } else if (def.type === "monsterList") {
        const monOpts = S ? S.buildMonsterOptions({ catalogs, draft: ctx.qstate.draft, recentIds: S.loadRecent("monster") }) : [];
        picker = S.createSmartCombobox(el, {
          options: monOpts, value: "", placeholder: "搜尋怪物…", emptyLabel: "+ 加入怪物…", actionLabel: "+ 加", compact: true,
          onSelect: (mid) => { if (mid) patch(pk, [Number(mid)], true); },
        });
      } else if (def.type === "mapList" && buildSmartMapPicker) {
        picker = buildSmartMapPicker("", (mid) => { if (mid) patch(pk, [mid], true); }, { actionLabel: "+ 限定", emptyLabel: "+ 加入地圖…", compact: true });
      } else if (def.type === "skillList" && buildSmartSkillPicker) {
        picker = buildSmartSkillPicker("", (sid) => { if (sid) patch(pk, [sid], true); }, { actionLabel: "+ 加", emptyLabel: "+ 加入技能…", compact: true });
      }
      rows.push(el("div", { class: "qc-cond-row" }, [
        el("div", { class: "qc-cond-head" }, [
          el("span", { class: "qc-cond-label" }, [def.label]),
          el("button", { class: "qc-chip-x", type: "button", onClick: () => patch(pk, undefined, true) }, ["×"]),
        ]),
        picker,
      ]));
    }

    return el("div", { class: "qc-cond-list" }, [
      ...(rows.length ? rows : [el("span", { class: "qc-hint" }, ["尚無額外條件（全部成立才觸發）"])]),
      addCondCombo,
    ]);
  }

  // ==========================================================================
  // TAB 4: Compact 1-Line Skills (Categorized by Skill Type) & Equip UID
  // ==========================================================================
  function buildSkillsAndEquipTab(ctx) {
    const {
      el, qstate, catalogs, updateDraft, skillName, itemName, monsterName,
      makeNumInput, makeSelect, makeCheckboxRow,
      buildSmartSkillPicker, buildSmartTeammatePicker,
    } = ctx;
    const d = qstate.draft;
    const learned = qstate.snapshot?.learnedSkills || {};
    const skillViewMode = qstate.skillViewMode === "order" ? "order" : "category";

    const addSkillRule = (sid, opt) => {
      if (!sid || d.skills.length >= 30) return;
      const inferred = S ? S.inferSkillUse(sid) : { use: "attack", percent: 10 };
      const use = opt?.inferredUse || inferred.use;
      const pct = use === "buff" ? 0 : (opt?.inferredPercent ?? inferred.percent);
      const maxLv = Number(learned[sid]) || opt?.maxLv || 10;
      updateDraft((cfg) => {
        cfg.skills.push({
          skill: sid,
          lv: M.clampInt(maxLv, 1, 10, 10),
          use,
          percent: pct,
        });
      }, true);
    };

    const addSkillCombo = buildSmartSkillPicker("", (sid, opt) => addSkillRule(sid, opt), {
      actionLabel: "+ 新增",
      emptyLabel: "+ 依類型篩選或搜尋新增掛機技能…",
      disabled: d.skills.length >= 30,
      activeSet: new Set(d.skills.map((x) => x.skill)),
    });

    const hasBardContext = Boolean(
      learned.BD_ADAPTATION
      || /bard|clown|dancer|gypsy/i.test(String(qstate.snapshot?.job || ""))
      || d.skills.some((s) => M.isSongOrDanceSkill?.(s.skill) || s.skill === "BD_ADAPTATION")
    );
    const interruptQuickBtn = hasBardContext ? el("button", {
      type: "button",
      class: "qc-mc-batch-btn is-accent",
      title: "一鍵新增或更新「臨機應變・演奏已超過 3 秒」中斷規則（置頂）",
      disabled: d.skills.length >= 30 && !d.skills.some((s) => s.skill === "BD_ADAPTATION"),
      onClick: () => {
        let info = { index: 0, created: false };
        updateDraft((cfg) => { info = M.upsertSongInterruptRule(cfg, 3); }, true);
        qstate.openDetails[`skill_edit_${info.index}`] = true;
        if (ctx.setStatus) ctx.setStatus(info.created ? "✓ 已新增「臨機應變（演奏超過 3 秒中斷）」並置頂" : "✓ 已更新「臨機應變」為演奏超過 3 秒中斷", "ok");
        ctx.render();
      },
    }, ["⚡ 臨機應變(3秒中斷)"]) : null;

    const viewToggle = d.skills.length ? el("span", { class: "qc-seg", role: "group", "aria-label": "掛機技能檢視方式" }, [
      el("button", {
        type: "button",
        class: `qc-seg-btn${skillViewMode === "category" ? " is-active" : ""}`,
        onClick: () => { qstate.skillViewMode = "category"; ctx.render(); },
      }, ["依類型"]),
      el("button", {
        type: "button",
        class: `qc-seg-btn${skillViewMode === "order" ? " is-active" : ""}`,
        onClick: () => { qstate.skillViewMode = "order"; ctx.render(); },
      }, ["依順位"]),
    ]) : null;

    const skillCard = el("div", { class: "qc-card" }, [
      el("div", { class: "qc-card-title" }, [
        el("span", {}, ["掛機技能 ", el("span", { class: "qc-pill-tag" }, [`${d.skills.length}/30`])]),
        viewToggle,
      ]),
      addSkillCombo,
      interruptQuickBtn ? el("div", { class: "qc-song-quick" }, [
        el("span", { class: "qc-song-lbl" }, ["歌舞快設"]),
        interruptQuickBtn,
      ]) : null,
    ]);

    const appendSkillItem = (container, sk, idx, showCatPill) => {
      const enabled = sk.enabled !== false;
      const detKey = `skill_edit_${idx}`;
      const isOpen = Boolean(qstate.openDetails[detKey]);
      const pctDef = showPercentForSkill(sk);
      const scope = M.SUPPORT_SCOPE?.[sk.skill] || "";
      const cat = S?.classifySkillCategory ? S.classifySkillCategory(sk.skill) : null;
      const condCount = sk.cond ? Object.keys(sk.cond).filter((k) => sk.cond[k] !== undefined && (!Array.isArray(sk.cond[k]) || sk.cond[k].length)).length : 0;
      const useLabel = (SKILL_USE_OPTIONS.find((x) => x[0] === sk.use) || [sk.use, sk.use])[1];
      const summaryParts = [`${useLabel}`, `Lv${sk.lv || 1}`];
      if (pctDef) summaryParts.push(`${pctDef.label}${sk.percent ?? 0}%`);
      if (sk.use === "buff" && sk.cond?.spAbove) summaryParts.push(`SP≥${sk.cond.spAbove}%`);
      if (sk.target === "self") summaryParts.push("僅自己");
      else if (sk.target === "allies") summaryParts.push("僅隊友");
      if (sk.repeat === "once") summaryParts.push("一次");
      if (Array.isArray(sk.cond?.allyLacks) && sk.cond.allyLacks.includes(sk.skill)) summaryParts.push("隊友無此歌");
      else if (Array.isArray(sk.cond?.allyAnyLacks) && sk.cond.allyAnyLacks.includes(sk.skill)) summaryParts.push("有隊友無此歌");
      if (sk.cond?.performingSec) summaryParts.push(`演奏>${sk.cond.performingSec}s`);
      if (learned[sk.skill] === 0 || (Object.keys(learned).length && !learned[sk.skill])) summaryParts.push("未學");

      const rowBar = el("div", { class: `qc-sk-bar${enabled ? "" : " is-off"}${isOpen ? " is-open" : ""}` }, [
        el("input", {
          type: "checkbox",
          checked: enabled,
          title: "啟用／停用",
          onChange: (e) => updateDraft((cfg) => {
            if (e.target.checked) delete cfg.skills[idx].enabled;
            else cfg.skills[idx].enabled = false;
          }, true),
        }),
        el("button", {
          type: "button",
          class: "qc-sk-main",
          onClick: () => { qstate.openDetails[detKey] = !isOpen; ctx.render(); },
        }, [
          el("span", { class: "qc-sk-ord", title: `施放順位 #${idx + 1}` }, [`#${idx + 1}`]),
          showCatPill && cat ? el("span", { class: `qc-sk-cat-pill is-cat-${cat.id}` }, [cat.short]) : null,
          el("span", { class: "qc-sk-name", title: `${skillName(sk.skill)} (${sk.skill})` }, [skillName(sk.skill)]),
          el("span", { class: "qc-sk-meta" }, [summaryParts.join(" · ")]),
          condCount ? el("span", { class: "qc-pill-tag warn" }, [`${condCount}條`]) : null,
        ]),
        el("span", { class: "qc-sk-acts" }, [
          el("button", { class: "qc-ico-btn", type: "button", disabled: idx === 0, title: "上移施放順位", onClick: () => updateDraft((cfg) => { cfg.skills = M.moveItem(cfg.skills, idx, idx - 1); }, true) }, ["↑"]),
          el("button", { class: "qc-ico-btn", type: "button", disabled: idx === d.skills.length - 1, title: "下移施放順位", onClick: () => updateDraft((cfg) => { cfg.skills = M.moveItem(cfg.skills, idx, idx + 1); }, true) }, ["↓"]),
          el("button", { class: "qc-ico-btn", type: "button", title: "刪除", onClick: () => updateDraft((cfg) => { cfg.skills.splice(idx, 1); }, true) }, ["×"]),
        ]),
      ]);

      container.append(rowBar);

      if (isOpen) {
        const allyList = Array.isArray(sk.allyNames) ? sk.allyNames : [];
        const showAllyPicker = (sk.use === "buff" || sk.use === "heal")
          && (scope === "single" || scope === "others")
          && sk.target !== "self"
          && !(sk.skill === "AS_ENCHANTPOISON" && sk.target !== "allies");

        const isSong = Boolean(M.isSongOrDanceSkill?.(sk.skill));
        const isAdaptation = sk.skill === "BD_ADAPTATION";
        const hasAllyLacksSelf = Array.isArray(sk.cond?.allyLacks) && sk.cond.allyLacks.includes(sk.skill);
        const hasAllyAnyLacksSelf = Array.isArray(sk.cond?.allyAnyLacks) && sk.cond.allyAnyLacks.includes(sk.skill);
        const curPerfSec = Number(sk.cond?.performingSec) || 0;

        const songQuickBar = isSong ? el("div", { class: "qc-song-quick" }, [
          el("span", { class: "qc-song-lbl" }, ["歌舞快設"]),
          el("button", {
            type: "button",
            class: `qc-mc-batch-btn${hasAllyLacksSelf ? " is-accent" : ""}`,
            title: `設定「隊友身上沒有『${skillName(sk.skill)}』」才演奏（輪唱標準用法）`,
            onClick: () => updateDraft((cfg) => { M.toggleSongAllyLackCond(cfg.skills[idx], "allyLacks"); }, true),
          }, [`隊友身上沒有「${skillName(sk.skill)}」`]),
          el("button", {
            type: "button",
            class: `qc-mc-batch-btn${hasAllyAnyLacksSelf ? " is-accent" : ""}`,
            title: `只要任一位隊友沒有「${skillName(sk.skill)}」就補唱`,
            onClick: () => updateDraft((cfg) => { M.toggleSongAllyLackCond(cfg.skills[idx], "allyAnyLacks"); }, true),
          }, ["有隊友沒有"]),
        ]) : null;

        const interruptBar = isAdaptation ? el("div", { class: "qc-song-quick" }, [
          el("span", { class: "qc-song-lbl" }, ["中斷唱歌"]),
          el("span", { class: "qc-seg" }, [3, 5, 10, 25].map((sec) => el("button", {
            type: "button",
            class: `qc-seg-btn${curPerfSec === sec ? " is-active" : ""}`,
            onClick: () => updateDraft((cfg) => {
              const next = { ...(cfg.skills[idx].cond || {}), performingSec: sec };
              cfg.skills[idx].cond = M.cleanCondObject(next);
            }, true),
          }, [`${sec}秒`]))),
          el("span", { class: "qc-num-unit" }, [
            "自訂",
            makeNumInput(curPerfSec || 3, 1, 300, (v) => updateDraft((cfg) => {
              const next = { ...(cfg.skills[idx].cond || {}), performingSec: v };
              cfg.skills[idx].cond = M.cleanCondObject(next);
            })),
            "s",
          ]),
        ]) : null;

        const editor = el("div", { class: "qc-sk-editor" }, [
          songQuickBar,
          interruptBar,
          el("div", { class: "qc-grid-2" }, [
            el("label", { class: "qc-field" }, [
              "用途",
              makeSelect(SKILL_USE_OPTIONS, sk.use, (v) => updateDraft((cfg) => {
                cfg.skills[idx].use = v;
                if (v === "buff") cfg.skills[idx].percent = 0;
              }, true)),
            ]),
            el("label", { class: "qc-field" }, [
              `施放等級（上限 ${learned[sk.skill] || 10}）`,
              makeNumInput(sk.lv || 1, 1, Math.max(1, Number(learned[sk.skill]) || 10), (v) => updateDraft((cfg) => { cfg.skills[idx].lv = v; })),
            ]),
            pctDef ? el("label", { class: "qc-field" }, [
              `觸發門檻（${pctDef.label}${pctDef.unit}）`,
              makeNumInput(sk.percent ?? 0, 0, 100, (v) => updateDraft((cfg) => { cfg.skills[idx].percent = v; })),
            ]) : null,
            (sk.use === "buff" || sk.use === "heal") ? el("label", { class: "qc-field" }, [
              "自己 SP ≥ % 才放（0=不限）",
              makeNumInput(sk.cond?.spAbove || 0, 0, 100, (v) => updateDraft((cfg) => {
                const next = { ...(cfg.skills[idx].cond || {}) };
                if (v > 0) next.spAbove = v; else delete next.spAbove;
                const clean = M.cleanCondObject(next);
                if (clean) cfg.skills[idx].cond = clean; else delete cfg.skills[idx].cond;
              })),
            ]) : null,
            sk.use === "buff" && scope === "single" ? el("label", { class: "qc-field" }, [
              "給誰（施放對象）",
              makeSelect(targetOptionsForSkill(sk.skill), sk.target || "", (v) => updateDraft((cfg) => {
                if (v) cfg.skills[idx].target = v; else delete cfg.skills[idx].target;
              }, true)),
            ]) : null,
            sk.use === "buff" && (scope === "single" || scope === "party") ? el("label", { class: "qc-field" }, [
              scope === "party" ? "全隊施放 Lv（0=沿用）" : "隊友施放 Lv（0=沿用）",
              makeNumInput(sk.allyLv || 0, 0, Math.max(1, Number(learned[sk.skill]) || 10), (v) => updateDraft((cfg) => {
                if (v > 0) cfg.skills[idx].allyLv = v; else delete cfg.skills[idx].allyLv;
              })),
            ]) : null,
            sk.use === "attack" ? el("label", { class: "qc-field" }, [
              "施放頻率",
              makeSelect(SKILL_REPEAT_OPTIONS, sk.repeat === "once" ? "once" : "continuous", (v) => updateDraft((cfg) => {
                if (v === "once") cfg.skills[idx].repeat = "once"; else delete cfg.skills[idx].repeat;
              }, true)),
            ]) : null,
            sk.use === "attack" && sk.repeat !== "once" ? el("label", { class: "qc-field" }, [
              "同怪最多試幾次（0=不限）",
              makeNumInput(sk.maxAttempts || 0, 0, 99, (v) => updateDraft((cfg) => {
                if (v > 0) cfg.skills[idx].maxAttempts = v; else delete cfg.skills[idx].maxAttempts;
              })),
            ]) : null,
          ]),
          showAllyPicker ? el("div", { class: "qc-field" }, [
            "指定施放隊友（留空＝全部隊友）",
            allyList.length ? el("div", { class: "qc-sel-pills" }, allyList.map((nm) => el("span", { class: "qc-sel-pill" }, [
              nm,
              el("button", {
                class: "qc-chip-x", type: "button",
                onClick: () => updateDraft((cfg) => {
                  const next = (cfg.skills[idx].allyNames || []).filter((x) => x !== nm);
                  if (next.length) cfg.skills[idx].allyNames = next; else delete cfg.skills[idx].allyNames;
                }, true),
              }, ["×"]),
            ]))) : null,
            buildSmartTeammatePicker(allyList, (nm) => updateDraft((cfg) => {
              const cur = Array.isArray(cfg.skills[idx].allyNames) ? cfg.skills[idx].allyNames.slice() : [];
              const next = cur.includes(nm) ? cur.filter((x) => x !== nm) : [...cur, nm];
              if (next.length) cfg.skills[idx].allyNames = next; else delete cfg.skills[idx].allyNames;
            }, true), "+ 選擇或輸入指定隊友…"),
          ]) : null,
          sk.use === "heal" && sk.skill === "AM_POTIONPITCHER" ? makeCheckboxRow("藥水投擲也補自己的生命體", Boolean(sk.homun), (v) => updateDraft((cfg) => {
            if (v) cfg.skills[idx].homun = true; else delete cfg.skills[idx].homun;
          })) : null,
          sk.use !== "heal" ? el("div", { class: "qc-field" }, [
            "連段接著施放",
            el("div", { class: "qc-row" }, [
              buildSmartSkillPicker(sk.then?.skill || "", (v, opt) => updateDraft((cfg) => {
                if (!v) delete cfg.skills[idx].then;
                else cfg.skills[idx].then = { skill: v, lv: cfg.skills[idx].then?.lv || Number(learned[v]) || opt?.maxLv || 10 };
              }, true), { allowEmpty: true, emptyLabel: "無連段", compact: true }),
              sk.then?.skill ? el("span", { class: "qc-num-unit" }, [
                "Lv",
                makeNumInput(sk.then.lv || 1, 1, 10, (v) => updateDraft((cfg) => {
                  if (cfg.skills[idx].then) cfg.skills[idx].then.lv = v;
                })),
              ]) : null,
            ]),
          ]) : null,
          el("div", { class: "qc-field" }, [
            "進階條件積木（全部成立才施放）",
            buildCondEditor(ctx, sk.cond, (nextCond) => updateDraft((cfg) => {
              if (nextCond && Object.keys(nextCond).length) cfg.skills[idx].cond = nextCond;
              else delete cfg.skills[idx].cond;
            }), { kind: sk.use }),
          ]),
        ]);
        container.append(editor);
      }
    };

    if (!d.skills.length) {
      skillCard.append(el("span", { class: "qc-hint" }, ["尚無掛機技能規則，可從上方依技能類型篩選或搜尋新增。"]));
    } else if (skillViewMode === "category" && S?.groupSkillRulesByCategory) {
      const groupedWrap = el("div", { class: "qc-sk-groups" });
      const groups = S.groupSkillRulesByCategory(d.skills);
      groups.forEach(({ category, items }) => {
        const groupEl = el("div", { class: "qc-sk-cat-group" }, [
          el("div", { class: "qc-sk-cat-head" }, [
            el("span", { class: `qc-sk-cat-dot is-cat-${category.id}`, "aria-hidden": "true" }),
            el("span", { class: "qc-sk-cat-title" }, [category.label]),
            el("span", { class: "qc-sk-cat-cnt" }, [`${items.length}`]),
          ]),
        ]);
        const listWrap = el("div", { class: "qc-sk-list" });
        items.forEach(({ rule, index }) => appendSkillItem(listWrap, rule, index, false));
        groupEl.append(listWrap);
        groupedWrap.append(groupEl);
      });
      skillCard.append(groupedWrap);
    } else {
      const listWrap = el("div", { class: "qc-sk-list" });
      d.skills.forEach((sk, idx) => appendSkillItem(listWrap, sk, idx, true));
      skillCard.append(listWrap);
    }

    // Duel skills compact details
    const duelSkills = d.duel?.skills || [];
    const duelDet = el("details", { class: "qc-details", open: Boolean(qstate.openDetails.duel) }, [
      el("summary", { onClick: () => { qstate.openDetails.duel = !duelDet.open; } }, [
        "好友切磋專用技能（duel）",
        el("span", { class: "qc-pill-tag" }, [`${duelSkills.length} 筆`]),
      ]),
      el("div", { class: "qc-details-body" }, [
        makeCheckboxRow("切磋時只用技能（不普攻）", Boolean(d.duel?.skillOnly), (v) => updateDraft((cfg) => {
          cfg.duel = { skills: cfg.duel?.skills || [], skillOnly: v };
        })),
        ...duelSkills.map((sk, idx) => el("div", { class: "qc-sk-bar" }, [
          el("span", { class: "qc-sk-name" }, [skillName(sk.skill)]),
          el("span", { class: "qc-num-unit" }, ["Lv", makeNumInput(sk.lv || 1, 1, 10, (v) => updateDraft((cfg) => { cfg.duel.skills[idx].lv = v; }))]),
          el("span", { class: "qc-num-unit" }, ["SP≥", makeNumInput(sk.percent || 0, 0, 100, (v) => updateDraft((cfg) => { cfg.duel.skills[idx].percent = v; }))]),
          el("button", { class: "qc-ico-btn", type: "button", onClick: () => updateDraft((cfg) => {
            cfg.duel.skills.splice(idx, 1);
            if (!cfg.duel.skills.length && !cfg.duel.skillOnly) delete cfg.duel;
          }, true) }, ["×"]),
        ])),
        buildSmartSkillPicker("", (sid, opt) => {
          if (!sid || duelSkills.length >= 10) return;
          updateDraft((cfg) => {
            if (!cfg.duel) cfg.duel = { skills: [], skillOnly: false };
            cfg.duel.skills.push({ skill: sid, lv: Number(learned[sid]) || opt?.maxLv || 10, use: "attack", percent: 10 });
          }, true);
        }, { actionLabel: "+ 切磋", emptyLabel: "+ 搜尋新增切磋技能…", disabled: duelSkills.length >= 10 }),
      ]),
    ]);
    skillCard.append(duelDet);

    // Compact Equip Rules Card (1-line rows + worn import + gear + cond + slot-filtered SmartCombobox)
    const inv = Array.isArray(qstate.snapshot?.inventory) ? qstate.snapshot.inventory : [];
    const invByUid = new Map(inv.filter((it) => it && it.uid != null).map((it) => [Number(it.uid), it]));
    const worn = qstate.snapshot?.equipment && typeof qstate.snapshot.equipment === "object" ? qstate.snapshot.equipment : {};
    const job = qstate.snapshot?.job || "";
    const hasWornInBag = Object.values(worn).some((u) => invByUid.has(Number(u)));

    const formatUidLabel = (uid) => {
      const it = invByUid.get(Number(uid));
      if (!it) return `不在背包 (#${uid})`;
      const ref = Number(it.refine) > 0 ? `+${it.refine} ` : "";
      const cards = Array.isArray(it.cards) && it.cards.length ? ` [${it.cards.length}卡]` : "";
      return `${ref}${itemName(it.itemId)}${cards}`;
    };

    const buildSlotEquipPicker = (slot, currentUid, onPick, extraOpts = {}) => {
      const opts = S
        ? S.buildEquipOptions({ slot, inventory: inv, catalogs, job, equipment: worn, excludeUids: extraOpts.excludeUids || null })
        : [["", "（不更換）"], ...inv.map((it) => [String(it.uid), `${itemName(it.itemId)} (#${it.uid})`])].map(([v, l]) => ({ value: v, label: l, tags: ["slot", "all"] }));
      return S
        ? S.createSmartCombobox(el, {
            options: opts,
            value: currentUid ? String(currentUid) : "",
            placeholder: "搜尋裝備名稱、卡片、精煉或 UID…",
            emptyLabel: extraOpts.emptyLabel || "（不更換此部位）",
            actionLabel: extraOpts.actionLabel || "",
            filters: [{ id: "slot", label: "★ 符合部位" }, { id: "all", label: "全部背包" }],
            defaultFilter: "slot",
            maxShown: 45,
            compact: true,
            onSelect: (val) => onPick(val ? Number(val) : 0),
          })
        : makeSelect(opts.map((o) => [o.value, o.label]), currentUid ? String(currentUid) : "", (v) => onPick(v ? Number(v) : 0));
    };

    const equipCard = el("div", { class: "qc-card" }, [
      el("h3", { class: "qc-card-title" }, [
        "自動換裝規則",
        el("span", { style: "display:inline-flex;gap:4px;align-items:center" }, [
          hasWornInBag ? el("button", {
            class: "btn tiny",
            type: "button",
            title: "建立一條包含目前穿戴裝備的預設規則（可放最下面當平常裝備）",
            disabled: d.equipRules.length >= 20,
            onClick: () => {
              const rule = M.buildEquipRuleFromWorn(worn, inv);
              if (!Object.keys(rule).length) return;
              updateDraft((cfg) => { cfg.equipRules.push(rule); }, true);
              if (ctx.setStatus) ctx.setStatus("✓ 已帶入目前穿戴裝備為新規則（未設條件＝平常裝備）", "ok");
            },
          }, ["+ 帶入目前穿戴"]) : null,
          el("button", {
            class: "btn tiny primary",
            type: "button",
            disabled: d.equipRules.length >= 20,
            onClick: () => {
              const nextIdx = d.equipRules.length;
              updateDraft((cfg) => { cfg.equipRules.push({}); }, true);
              qstate.openDetails[`equip_detail_${nextIdx}`] = true;
              ctx.render();
            },
          }, ["+ 新增規則"]),
        ]),
      ]),
      el("p", { class: "qc-hint" }, ["一次只套用一條符合的規則：要同時換弓與箭請寫在同一條；無條件規則放在最下面當平常裝備。"]),
    ]);

    if (!d.equipRules.length) {
      equipCard.append(el("span", { class: "qc-hint" }, ["尚無換裝規則，點右上「+ 帶入目前穿戴」或「+ 新增規則」。"]));
    } else {
      const eqList = el("div", { class: "qc-sk-list" });
      d.equipRules.forEach((eq, idx) => {
        const enabled = eq.enabled !== false;
        const detKey = `equip_detail_${idx}`;
        const isOpen = Boolean(qstate.openDetails[detKey]);
        const descParts = [];
        if (eq.whileSitting) descParts.push("坐下時");
        if (eq.monsters?.length) descParts.push(eq.monsters.slice(0, 2).map(monsterName).join("、") + (eq.monsters.length > 2 ? "…" : ""));
        if (eq.elements?.length) {
          const lvTxt = eq.elementLevels?.length ? `Lv${eq.elementLevels.join(",")}` : "";
          descParts.push(`屬:${buildEnumSummary(eq.elements, M.ELEMENTS)}${lvTxt}`);
        }
        if (eq.races?.length) descParts.push(`族:${buildEnumSummary(eq.races, M.RACES)}`);
        if (eq.sizes?.length) descParts.push(`體:${buildEnumSummary(eq.sizes, M.SIZES)}`);
        if (!descParts.length) descParts.push("平常預設裝");

        const gearParts = [];
        let hasMissing = false;
        for (const [k, label] of [["weapon", "武"], ["shield", "盾"], ["ammo", "箭"]]) {
          if (!eq[k]) continue;
          if (!invByUid.has(Number(eq[k]))) hasMissing = true;
          else gearParts.push(formatUidLabel(eq[k]));
        }
        if (Array.isArray(eq.gear) && eq.gear.length) {
          const missingGear = eq.gear.filter((u) => !invByUid.has(Number(u))).length;
          if (missingGear > 0) hasMissing = true;
          gearParts.push(`+${eq.gear.length}其他`);
        }
        const condCount = eq.cond ? Object.keys(eq.cond).filter((k) => eq.cond[k] !== undefined && (!Array.isArray(eq.cond[k]) || eq.cond[k].length)).length : 0;

        eqList.append(el("div", { class: `qc-sk-bar${enabled ? "" : " is-off"}${isOpen ? " is-open" : ""}` }, [
          el("input", {
            type: "checkbox",
            checked: enabled,
            onChange: (e) => updateDraft((cfg) => {
              if (e.target.checked) delete cfg.equipRules[idx].enabled; else cfg.equipRules[idx].enabled = false;
            }, true),
          }),
          el("button", {
            type: "button",
            class: "qc-sk-main",
            onClick: () => { qstate.openDetails[detKey] = !isOpen; ctx.render(); },
          }, [
            el("span", { class: "qc-sk-name" }, [`#${idx + 1} ${descParts.join(" · ")}`]),
            gearParts.length ? el("span", { class: "qc-eq-gear-meta" }, [`→ ${gearParts.slice(0, 2).join(" · ")}${gearParts.length > 2 ? "…" : ""}`]) : null,
            hasMissing ? el("span", { class: "qc-mc-tag is-mvp" }, ["缺裝"]) : null,
            condCount ? el("span", { class: "qc-pill-tag warn" }, [`${condCount}條`]) : null,
          ]),
          el("span", { class: "qc-sk-acts" }, [
            el("button", { class: "qc-ico-btn", type: "button", disabled: idx === 0, onClick: () => updateDraft((cfg) => { cfg.equipRules = M.moveItem(cfg.equipRules, idx, idx - 1); }, true) }, ["↑"]),
            el("button", { class: "qc-ico-btn", type: "button", disabled: idx === d.equipRules.length - 1, onClick: () => updateDraft((cfg) => { cfg.equipRules = M.moveItem(cfg.equipRules, idx, idx + 1); }, true) }, ["↓"]),
            el("button", { class: "qc-ico-btn", type: "button", onClick: () => updateDraft((cfg) => { cfg.equipRules.splice(idx, 1); }, true) }, ["×"]),
          ]),
        ]));

        if (isOpen) {
          const monList = Array.isArray(eq.monsters) ? eq.monsters : [];
          const elemLevels = Array.isArray(eq.elementLevels) ? eq.elementLevels : [];
          const gearList = Array.isArray(eq.gear) ? eq.gear : [];
          const monOpts = S ? S.buildMonsterOptions({ catalogs, draft: d, recentIds: S.loadRecent("monster") }) : [];
          const enumToggle = (field, pairs) => {
            const cur = Array.isArray(eq[field]) ? eq[field] : [];
            return el("div", { class: "qc-cond-multi" }, [
              cur.length ? el("div", { class: "qc-sel-pills" }, cur.map((v) => el("span", { class: "qc-sel-pill" }, [
                buildEnumSummary([v], pairs),
                el("button", {
                  class: "qc-chip-x", type: "button",
                  onClick: () => updateDraft((cfg) => {
                    const next = (cfg.equipRules[idx][field] || []).filter((x) => x !== v);
                    if (next.length) cfg.equipRules[idx][field] = next; else delete cfg.equipRules[idx][field];
                  }, true),
                }, ["×"]),
              ]))) : null,
              S ? S.createSmartCombobox(el, {
                options: pairs.map(([v, l]) => ({ value: v, label: l, tags: ["all"] })),
                value: "",
                placeholder: "搜尋…",
                emptyLabel: "+ 選擇條件…",
                actionLabel: "+ 加",
                activeSet: new Set(cur),
                compact: true,
                onSelect: (v) => updateDraft((cfg) => {
                  const arr = Array.isArray(cfg.equipRules[idx][field]) ? cfg.equipRules[idx][field].slice() : [];
                  const next = arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
                  if (next.length) cfg.equipRules[idx][field] = next; else delete cfg.equipRules[idx][field];
                }, true),
              }) : null,
            ]);
          };

          const slotRow = (slotKey, label) => {
            const uid = eq[slotKey];
            const missing = Boolean(uid && !invByUid.has(Number(uid)));
            return el("div", { class: "qc-field" }, [
              el("span", {}, [label]),
              buildSlotEquipPicker(slotKey, uid, (val) => updateDraft((cfg) => {
                if (val) cfg.equipRules[idx][slotKey] = val; else delete cfg.equipRules[idx][slotKey];
              }, true)),
              missing ? el("div", { class: "qc-eq-warn" }, [
                `⚠ 不在背包（UID #${uid}），此部位會略過`,
                el("button", {
                  type: "button",
                  class: "qc-ico-btn",
                  title: "清除此格",
                  onClick: () => updateDraft((cfg) => { delete cfg.equipRules[idx][slotKey]; }, true),
                }, ["×"]),
              ]) : null,
            ]);
          };

          const condDetKey = `equip_cond_${idx}`;
          const condDet = el("details", { class: "qc-details", open: Boolean(qstate.openDetails[condDetKey]) }, [
            el("summary", { onClick: () => { qstate.openDetails[condDetKey] = !condDet.open; } }, [
              "進階換裝條件（全部成立才換）",
              el("span", { class: "qc-pill-tag" }, [`${condCount} 條`]),
            ]),
            el("div", { class: "qc-details-body" }, [
              buildCondEditor(ctx, eq.cond, (nextCond) => updateDraft((cfg) => {
                if (nextCond && Object.keys(nextCond).length) cfg.equipRules[idx].cond = nextCond;
                else delete cfg.equipRules[idx].cond;
              }), { kind: "rule" }),
            ]),
          ]);

          eqList.append(el("div", { class: "qc-sk-editor" }, [
            makeCheckboxRow("坐下休息時套用（whileSitting，不看怪物）", Boolean(eq.whileSitting), (v) => updateDraft((cfg) => {
              if (v) cfg.equipRules[idx].whileSitting = true; else delete cfg.equipRules[idx].whileSitting;
            }, true)),
            !eq.whileSitting ? el("div", { class: "qc-field" }, [
              "指定怪物（空白＝不限）",
              monList.length ? el("div", { class: "qc-sel-pills" }, monList.map((mid) => el("span", { class: "qc-sel-pill" }, [
                monsterName(mid),
                el("button", {
                  class: "qc-chip-x", type: "button",
                  onClick: () => updateDraft((cfg) => {
                    const next = (cfg.equipRules[idx].monsters || []).filter((x) => x !== mid);
                    if (next.length) cfg.equipRules[idx].monsters = next; else delete cfg.equipRules[idx].monsters;
                  }, true),
                }, ["×"]),
              ]))) : null,
              S ? S.createSmartCombobox(el, {
                options: monOpts,
                value: "",
                placeholder: "搜尋怪物名稱或 ID…",
                emptyLabel: "+ 加入目標怪物…",
                actionLabel: "+ 加",
                activeSet: new Set(monList.map(String)),
                compact: true,
                onSelect: (mid) => updateDraft((cfg) => {
                  const next = M.toggleIdInList(cfg.equipRules[idx].monsters || [], Number(mid));
                  if (next.length) cfg.equipRules[idx].monsters = next; else delete cfg.equipRules[idx].monsters;
                }, true),
              }) : null,
            ]) : null,
            !eq.whileSitting ? el("div", { class: "qc-grid-2" }, [
              el("div", { class: "qc-field" }, ["屬性", enumToggle("elements", M.ELEMENTS)]),
              el("div", { class: "qc-field" }, ["種族", enumToggle("races", M.RACES)]),
            ]) : null,
            !eq.whileSitting ? el("div", { class: "qc-grid-2" }, [
              el("div", { class: "qc-field" }, ["體型", enumToggle("sizes", M.SIZES)]),
              el("div", { class: "qc-field" }, [
                "屬性等級（都不選＝不限）",
                el("span", { class: "qc-seg" }, [1, 2, 3, 4].map((lv) => el("button", {
                  type: "button",
                  class: `qc-seg-btn${elemLevels.includes(lv) ? " is-active" : ""}`,
                  onClick: () => updateDraft((cfg) => {
                    const cur = Array.isArray(cfg.equipRules[idx].elementLevels) ? cfg.equipRules[idx].elementLevels.slice() : [];
                    const next = cur.includes(lv) ? cur.filter((x) => x !== lv) : [...cur, lv].sort((a, b) => a - b);
                    if (next.length) cfg.equipRules[idx].elementLevels = next; else delete cfg.equipRules[idx].elementLevels;
                  }, true),
                }, [`Lv${lv}`]))),
              ]),
            ]) : null,
            slotRow("weapon", "武器（背包 UID）"),
            slotRow("shield", "盾牌／左手（背包 UID）"),
            slotRow("ammo", "箭矢（背包 UID）"),
            el("div", { class: "qc-field" }, [
              `其他部位（頭飾／鎧甲／披肩／鞋子／飾品，${gearList.length}/8）`,
              gearList.length ? el("div", { class: "qc-sel-pills" }, gearList.map((uid) => {
                const miss = !invByUid.has(Number(uid));
                return el("span", { class: `qc-sel-pill${miss ? " is-missing" : ""}` }, [
                  formatUidLabel(uid),
                  el("button", {
                    class: "qc-chip-x", type: "button",
                    onClick: () => updateDraft((cfg) => {
                      const next = (cfg.equipRules[idx].gear || []).filter((x) => Number(x) !== Number(uid));
                      if (next.length) cfg.equipRules[idx].gear = next; else delete cfg.equipRules[idx].gear;
                    }, true),
                  }, ["×"]),
                ]);
              })) : null,
              gearList.length < 8 ? buildSlotEquipPicker("gear", 0, (val) => {
                if (!val) return;
                updateDraft((cfg) => {
                  const cur = Array.isArray(cfg.equipRules[idx].gear) ? cfg.equipRules[idx].gear.slice() : [];
                  if (!cur.includes(val) && cur.length < 8) cfg.equipRules[idx].gear = [...cur, val];
                }, true);
              }, {
                excludeUids: new Set(gearList.map(Number)),
                emptyLabel: "+ 加入頭飾、鎧甲、披肩、鞋子、飾品…",
                actionLabel: "+ 加",
              }) : null,
            ]),
            condDet,
          ]));
        }
      });
      equipCard.append(eqList);
    }

    return [skillCard, equipCard];
  }

  // ==========================================================================
  // TAB 5: Compact Combat/Party/AssistNames + Homun + Pet Capture + Auto Stats
  // ==========================================================================
  function buildPartyPetStatsTab(ctx) {
    const { el, qstate, catalogs, updateDraft, monsterName, makeNumInput, makeSelect, makeCheckboxRow, buildSmartTeammatePicker } = ctx;
    const d = qstate.draft;
    const assistNames = Array.isArray(d.partyAssistNames) ? d.partyAssistNames : [];

    const combatPartyCard = el("div", { class: "qc-card" }, [
      el("h3", { class: "qc-card-title" }, ["戰鬥・組隊・停止條件"]),
      el("div", { class: "qc-row" }, [
        makeCheckboxRow("只用技能（不普攻）", d.combat.skillOnly, (v) => updateDraft((cfg) => { cfg.combat.skillOnly = v; })),
        makeSelect(UNAVAILABLE_MODES, d.combat.unavailable, (v) => updateDraft((cfg) => { cfg.combat.unavailable = v; })),
      ]),
      el("div", { class: "qc-row-wrap" }, [
        makeCheckboxRow("組隊主動協助", d.partyAssist, (v) => updateDraft((cfg) => { cfg.partyAssist = v; })),
        makeCheckboxRow("協助略過逃生怪", Boolean(d.partyAssistSkipEscape), (v) => updateDraft((cfg) => {
          if (v) cfg.partyAssistSkipEscape = true; else delete cfg.partyAssistSkipEscape;
        })),
        makeCheckboxRow("自動輔助／補血", d.partySupport, (v) => updateDraft((cfg) => { cfg.partySupport = v; })),
        makeCheckboxRow("狂暴狀態自動開", d.autoBerserk, (v) => updateDraft((cfg) => { cfg.autoBerserk = v; })),
      ]),
      el("div", { class: "qc-field" }, [
        "只協助這些隊友打怪（空＝全部隊友）",
        assistNames.length ? el("div", { class: "qc-sel-pills" }, assistNames.map((nm) => el("span", { class: "qc-sel-pill" }, [
          nm,
          el("button", {
            class: "qc-chip-x", type: "button",
            onClick: () => updateDraft((cfg) => {
              const next = (cfg.partyAssistNames || []).filter((x) => x !== nm);
              if (next.length) cfg.partyAssistNames = next; else delete cfg.partyAssistNames;
            }, true),
          }, ["×"]),
        ]))) : null,
        buildSmartTeammatePicker(assistNames, (nm) => updateDraft((cfg) => {
          const cur = Array.isArray(cfg.partyAssistNames) ? cfg.partyAssistNames.slice() : [];
          const next = cur.includes(nm) ? cur.filter((x) => x !== nm) : [...cur, nm];
          if (next.length) cfg.partyAssistNames = next; else delete cfg.partyAssistNames;
        }, true), "+ 選擇或輸入協助隊友…"),
      ]),
      el("div", { class: "qc-row" }, [
        makeCheckboxRow("死後自動復掛", d.autoResumeAfterDeath, (v) => updateDraft((cfg) => { cfg.autoResumeAfterDeath = v; })),
        el("span", { class: "qc-num-unit" }, [
          "連死上限",
          makeNumInput(d.deathLimit, 0, 99, (v) => updateDraft((cfg) => { cfg.deathLimit = v; })),
          "次",
        ]),
      ]),
      el("div", { class: "qc-row-wrap" }, [
        makeCheckboxRow("負重 90% 停掛", d.stopOnOverweight, (v) => updateDraft((cfg) => { cfg.stopOnOverweight = v; })),
        makeCheckboxRow("無收益停掛", d.stopOnNoIncome, (v) => updateDraft((cfg) => { cfg.stopOnNoIncome = v; })),
      ]),
      el("div", { class: "qc-grid-2" }, [
        el("label", { class: "qc-field" }, [
          "達 Base Lv 停掛（0=不限）",
          makeNumInput(d.stopAtLv?.base || 0, 0, 99, (v) => updateDraft((cfg) => {
            const next = { ...(cfg.stopAtLv || {}) };
            if (v > 0) next.base = v; else delete next.base;
            if (Object.keys(next).length) cfg.stopAtLv = next; else delete cfg.stopAtLv;
          })),
        ]),
        el("label", { class: "qc-field" }, [
          "達 Job Lv 停掛（0=不限）",
          makeNumInput(d.stopAtLv?.job || 0, 0, 70, (v) => updateDraft((cfg) => {
            const next = { ...(cfg.stopAtLv || {}) };
            if (v > 0) next.job = v; else delete next.job;
            if (Object.keys(next).length) cfg.stopAtLv = next; else delete cfg.stopAtLv;
          })),
        ]),
      ]),
    ]);

    // Homun (collapsible)
    const formatHomunSkillOption = (sid, prefix) => {
      const skName = ctx.skillName ? ctx.skillName(sid) : (catalogs.skills?.[sid] || sid);
      const spName = catalogs.homunLabels?.[prefix] || "";
      return spName && !/^#[0-9A-Z]{6,}$/.test(spName) ? `${skName}（${spName}）` : skName;
    };
    const homunSkillOptions = M.HOMUN_SKILLS.map(([sid, prefix]) => [sid, formatHomunSkillOption(sid, prefix)]);
    const homunSkillSel = makeSelect(homunSkillOptions, homunSkillOptions[0][0], () => {});
    const homunDet = el("details", { class: "qc-details", open: Boolean(qstate.openDetails.homunCard) }, [
      el("summary", { onClick: () => { qstate.openDetails.homunCard = !homunDet.open; } }, [
        "人工生命體",
        el("span", { class: "qc-pill-tag" }, [`${(d.homun.skills || []).length} 技`]),
      ]),
      el("div", { class: "qc-details-body" }, [
        el("div", { class: "qc-grid-2" }, [
          el("label", { class: "qc-field" }, ["飢餓 ≤ 自動餵食", makeNumInput(d.homun.feedBelow, 1, 90, (v) => updateDraft((cfg) => { cfg.homun.feedBelow = v; }))]),
          el("label", { class: "qc-field" }, ["生命體 HP ≥ % 才出戰", makeNumInput(d.homun.fightAboveHp, 0, 99, (v) => updateDraft((cfg) => { cfg.homun.fightAboveHp = v; }))]),
        ]),
        makeCheckboxRow("無食物且飢餓危險時自動安息", d.homun.restWhenStarving, (v) => updateDraft((cfg) => { cfg.homun.restWhenStarving = v; })),
        ...(d.homun.skills || []).map((hs, idx) => {
          const label = (homunSkillOptions.find((x) => x[0] === hs.skill) || [hs.skill, ctx.skillName ? ctx.skillName(hs.skill) : hs.skill])[1];
          return el("div", { class: "qc-sk-bar" }, [
            el("span", { class: "qc-sk-name" }, [label]),
            el("span", { class: "qc-num-unit" }, ["Lv", makeNumInput(hs.lv || 5, 1, 5, (v) => updateDraft((cfg) => { cfg.homun.skills[idx].lv = v; }))]),
            el("span", { class: "qc-num-unit" }, ["%", makeNumInput(hs.percent || 0, 0, 100, (v) => updateDraft((cfg) => { cfg.homun.skills[idx].percent = v; }))]),
            el("button", { class: "qc-ico-btn", type: "button", onClick: () => updateDraft((cfg) => { cfg.homun.skills.splice(idx, 1); }, true) }, ["×"]),
          ]);
        }),
        el("div", { class: "qc-row" }, [
          homunSkillSel,
          el("button", {
            class: "btn tiny",
            type: "button",
            disabled: (d.homun.skills || []).length >= 8,
            onClick: () => updateDraft((cfg) => { cfg.homun.skills.push({ skill: homunSkillSel.value, lv: 5, percent: 20 }); }, true),
          }, ["+ 加入"]),
        ]),
      ]),
    ]);

    // Pet Capture (collapsible + 1-line SmartCombobox, zero chip cloud)
    const petCapList = d.pet.capture || [];
    const petMonOpts = S ? S.buildMonsterOptions({ catalogs, draft: d, recentIds: S.loadRecent("monster") }) : [];
    const petDet = el("details", { class: "qc-details", open: Boolean(qstate.openDetails.petCard) }, [
      el("summary", { onClick: () => { qstate.openDetails.petCard = !petDet.open; } }, [
        "寵物自動捕捉",
        el("span", { class: "qc-pill-tag" }, [`${petCapList.length}/8`]),
      ]),
      el("div", { class: "qc-details-body" }, [
        ...petCapList.map((r, idx) => el("div", { class: "qc-sk-bar" }, [
          el("input", {
            type: "checkbox",
            checked: r.enabled !== false,
            onChange: (e) => updateDraft((cfg) => {
              if (e.target.checked) delete cfg.pet.capture[idx].enabled; else cfg.pet.capture[idx].enabled = false;
            }, true),
          }),
          el("span", { class: "qc-sk-name" }, [monsterName(r.monsterId)]),
          el("span", { class: "qc-num-unit" }, ["HP<", makeNumInput(r.hpBelow || 30, 1, 100, (v) => updateDraft((cfg) => { cfg.pet.capture[idx].hpBelow = v; })), "%"]),
          el("button", { class: "qc-ico-btn", type: "button", onClick: () => updateDraft((cfg) => { cfg.pet.capture.splice(idx, 1); }, true) }, ["×"]),
        ])),
        S ? S.createSmartCombobox(el, {
          options: petMonOpts,
          value: "",
          placeholder: "搜尋怪物名稱或 ID 加入自動捕捉…",
          emptyLabel: "+ 新增捕捉目標（含本圖推薦）…",
          actionLabel: "+ 捕捉",
          activeSet: new Set(petCapList.map((x) => String(x.monsterId))),
          disabled: petCapList.length >= 8,
          onSelect: (midStr) => {
            const mid = Number(midStr);
            if (!mid) return;
            S.recordRecent("monster", mid);
            updateDraft((cfg) => {
              if (!Array.isArray(cfg.pet.capture)) cfg.pet.capture = [];
              if (cfg.pet.capture.length < 8 && !cfg.pet.capture.some((x) => x.monsterId === mid)) {
                cfg.pet.capture.push({ monsterId: mid, hpBelow: 30 });
              }
            }, true);
          },
        }) : null,
      ]),
    ]);

    // Quick Instant Stat Allocation (/str 99 command + 6-stat target inputs)
    const snapStats = qstate.snapshot?.stats || { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 };
    const snapPoints = Number(qstate.snapshot?.statPoints) || 0;
    if (!qstate.quickStat) {
      qstate.quickStat = { cmd: "", targets: {}, busy: false, msg: "", msgTone: "" };
    }
    const qs = qstate.quickStat;

    const executeStatTargets = async (targetsObj, sourceLabel = "") => {
      if (qs.busy || qstate.busy || !qstate.charId) return;
      const res = M.planStatAllocation(snapStats, snapPoints, targetsObj);
      if (!res.ok) {
        qs.msg = res.error;
        qs.msgTone = "error";
        render();
        return;
      }
      const confirmMsg = `確定要為「${qstate.charName}」分配屬性點？\n${res.summary}\n（屬性點送出後無法自行退回）`;
      if (!window.confirm(confirmMsg)) return;
      qs.busy = true;
      qs.msg = "正在分配屬性點…";
      qs.msgTone = "";
      render();
      try {
        for (let i = 0; i < res.commands.length; i += 1) {
          const cmd = res.commands[i];
          const r = await ctx.sendCommand(qstate.charId, cmd);
          if (!r || !r.ok) throw new Error(r?.error || "伺服器拒絕分配屬性點");
          if (i < res.commands.length - 1) await new Promise((resolve) => setTimeout(resolve, 110));
        }
        qs.cmd = "";
        qs.targets = {};
        qs.msg = `✓ ${sourceLabel ? `${sourceLabel}：` : ""}${res.summary}`;
        qs.msgTone = "ok";
        await loadCharacter(qstate.charId, qstate.charName);
        setStatus(`✓ 已分配屬性：${res.summary}`, "ok");
      } catch (err) {
        qs.msg = `分配失敗：${err?.message || String(err)}`;
        qs.msgTone = "error";
        render();
      } finally {
        qs.busy = false;
      }
    };

    const cmdPreviewEl = el("p", { class: "qc-hint", style: "margin:0" });
    const updateCmdPreview = (text) => {
      const trimmed = String(text || "").trim();
      if (!trimmed) {
        cmdPreviewEl.textContent = "支援 /str 99、/agi 80（是點到該數值，不是加多少）；也可一次打多項如 /str 99 /dex 50。";
        cmdPreviewEl.style.color = "";
        return;
      }
      const parsed = M.parseStatCommandText(trimmed);
      if (!parsed.ok) {
        cmdPreviewEl.textContent = parsed.error;
        cmdPreviewEl.style.color = "#b91c1c";
        return;
      }
      const plan = M.planStatAllocation(snapStats, snapPoints, parsed.targets);
      cmdPreviewEl.textContent = plan.ok ? `預覽：${plan.summary}` : plan.error;
      cmdPreviewEl.style.color = plan.ok ? "var(--accent)" : "#b91c1c";
    };

    const cmdInput = el("input", {
      type: "text",
      class: "qc-search",
      placeholder: "輸入指令如 /str 99 或 /str 99 /agi 80…",
      value: qs.cmd,
      disabled: qs.busy || qstate.busy,
      onInput: (e) => {
        qs.cmd = e.target.value;
        updateCmdPreview(qs.cmd);
      },
      onKeyDown: (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const parsed = M.parseStatCommandText(qs.cmd);
          if (!parsed.ok) {
            qs.msg = parsed.error;
            qs.msgTone = "error";
            render();
            return;
          }
          void executeStatTargets(parsed.targets);
        }
      },
    });
    updateCmdPreview(qs.cmd);

    const gridPreviewEl = el("p", { class: "qc-hint", style: "margin:0", hidden: true });
    const gridApplyBtn = el("button", {
      type: "button",
      class: "btn tiny primary",
      disabled: true,
      onClick: () => void executeStatTargets(qs.targets),
    }, ["套用六圍目標"]);
    const refreshGridPreview = () => {
      const hasAny = Object.values(qs.targets || {}).some((v) => Number(v) > 0);
      if (!hasAny) {
        gridPreviewEl.hidden = true;
        gridApplyBtn.disabled = true;
        return;
      }
      const plan = M.planStatAllocation(snapStats, snapPoints, qs.targets);
      gridPreviewEl.hidden = false;
      gridPreviewEl.textContent = plan.ok ? `預覽：${plan.summary}` : plan.error;
      gridPreviewEl.style.color = plan.ok ? "var(--accent)" : "#b91c1c";
      gridApplyBtn.disabled = !plan.ok || qs.busy || qstate.busy;
    };

    const statGrid = el("div", { class: "qc-stat-quick-grid" }, M.STAT_KEYS.map((s) => {
      const cur = Number(snapStats[s.id]) || 1;
      const inp = el("input", {
        type: "number",
        class: "qc-input-num",
        min: cur,
        max: 99,
        placeholder: String(cur),
        value: qs.targets?.[s.id] ?? "",
        disabled: qs.busy || qstate.busy || cur >= 99,
        "aria-label": `${s.label} 目標值`,
        onInput: (e) => {
          const raw = e.target.value.trim();
          if (!raw) delete qs.targets[s.id];
          else qs.targets[s.id] = Number(raw);
          refreshGridPreview();
        },
      });
      return el("div", { class: "qc-stat-cell" }, [
        el("span", { class: "qc-stat-lbl" }, [s.label]),
        el("span", { class: "qc-stat-cur" }, [`${cur}→`]),
        inp,
      ]);
    }));
    refreshGridPreview();

    const quickStatCard = el("div", { class: "qc-card" }, [
      el("h3", { class: "qc-card-title" }, [
        "⚡ 快速設定屬性值（即時配點）",
        el("span", { class: "qc-pill-tag" }, [`剩餘 ${snapPoints} 點`]),
      ]),
      el("div", { class: "qc-row" }, [
        cmdInput,
        el("button", {
          type: "button",
          class: "btn tiny primary",
          disabled: qs.busy || qstate.busy,
          onClick: () => {
            const parsed = M.parseStatCommandText(qs.cmd);
            if (!parsed.ok) {
              qs.msg = parsed.error;
              qs.msgTone = "error";
              render();
              return;
            }
            void executeStatTargets(parsed.targets);
          },
        }, [qs.busy ? "配點中…" : "執行"]),
      ]),
      cmdPreviewEl,
      statGrid,
      gridPreviewEl,
      el("div", { class: "qc-row" }, [
        el("span", { class: "qc-hint", style: "margin:0" }, ["填入想要點到的數字（非增量），上限 99"]),
        gridApplyBtn,
      ]),
      qs.msg ? el("p", {
        class: "qc-mc-inline-msg",
        "data-tone": qs.msgTone || "",
        style: "cursor:pointer",
        title: "點擊關閉",
        onClick: () => { qs.msg = ""; render(); },
      }, [qs.msg]) : null,
    ]);

    // Auto Stats (collapsible)
    const addStatSel = makeSelect(M.STAT_KEYS.map((s) => [s.id, s.label]), "str", () => {});
    let addStatTarget = 50;
    const addStatNum = makeNumInput(50, 1, 99, (v) => { addStatTarget = v; });
    const statsDet = el("details", { class: "qc-details", open: Boolean(qstate.openDetails.statsCard) }, [
      el("summary", { onClick: () => { qstate.openDetails.statsCard = !statsDet.open; } }, [
        `六圍自動配點順序（${d.statsAddAuto.enabled ? "啟用" : "關閉"}）`,
        el("span", { class: "qc-pill-tag" }, [`${(d.statsAddAuto.list || []).length} 項`]),
      ]),
      el("div", { class: "qc-details-body" }, [
        makeCheckboxRow("啟用自動配點", d.statsAddAuto.enabled, (v) => updateDraft((cfg) => { cfg.statsAddAuto.enabled = v; })),
        ...(d.statsAddAuto.list || []).map((row, idx) => el("div", { class: "qc-sk-bar" }, [
          el("span", { class: "qc-sk-name" }, [`#${idx + 1} ${String(row.stat || "").toUpperCase()} →`]),
          makeNumInput(row.target || 10, 1, 99, (v) => updateDraft((cfg) => { cfg.statsAddAuto.list[idx].target = v; })),
          el("button", { class: "qc-ico-btn", type: "button", disabled: idx === 0, onClick: () => updateDraft((cfg) => { cfg.statsAddAuto.list = M.moveItem(cfg.statsAddAuto.list, idx, idx - 1); }, true) }, ["↑"]),
          el("button", { class: "qc-ico-btn", type: "button", disabled: idx === d.statsAddAuto.list.length - 1, onClick: () => updateDraft((cfg) => { cfg.statsAddAuto.list = M.moveItem(cfg.statsAddAuto.list, idx, idx + 1); }, true) }, ["↓"]),
          el("button", { class: "qc-ico-btn", type: "button", onClick: () => updateDraft((cfg) => { cfg.statsAddAuto.list.splice(idx, 1); }, true) }, ["×"]),
        ])),
        el("div", { class: "qc-row" }, [
          addStatSel,
          el("span", { class: "qc-num-unit" }, ["目標", addStatNum]),
          el("button", { class: "btn tiny primary", type: "button", onClick: () => updateDraft((cfg) => { cfg.statsAddAuto.list.push({ stat: addStatSel.value, target: addStatTarget }); }, true) }, ["+ 新增"]),
        ]),
      ]),
    ]);

    return [quickStatCard, combatPartyCard, homunDet, petDet, statsDet];
  }

  // ==========================================================================
  // TAB 6: Profile CRUD + JSON Export/Import + ProfileSwitch + Macros
  // ==========================================================================
  // Keep single-macro copies independent of the cross-account settings clipboard.
  const MACRO_CLIP_KEY = "pq_single_macro_v1";
  let sessionMacro = null;

  function buildMacrosAndProfilesTab(ctx) {
    const {
      el, catalogs, qstate, updateDraft, runInstantCommand, loadCharacter, setStatus,
      makeNumInput, makeSelect, makeCheckboxRow,
      buildSmartMapPicker, buildSmartSkillPicker, buildSmartItemSinglePicker,
    } = ctx;
    const d = qstate.draft;
    const profiles = Array.isArray(qstate.snapshot?.profiles) ? qstate.snapshot.profiles : [];
    const profNames = profiles.map((p) => p.name);

    const newProfInput = el("input", {
      type: "text",
      class: "qc-search",
      placeholder: "配置名稱（如 01、練功、掛王）…",
      maxlength: 20,
    });
    const jsonFileInput = el("input", {
      type: "file",
      accept: ".json,application/json",
      hidden: true,
      onChange: async (e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        try {
          const parsed = M.parseImportedAutoConfigJson(await file.text());
          qstate.draft = M.ensureDraftShape({ ...d, ...parsed.config });
          setStatus(`✓ 已載入 JSON「${parsed.name}」到草稿，確認後請點底部「套用設定」`, "ok");
          ctx.render();
        } catch (err) {
          setStatus(`匯入 JSON 失敗：${err?.message || String(err)}`, "error");
        }
      },
    });

    const profCard = el("div", { class: "qc-card" }, [
      el("h3", { class: "qc-card-title" }, [
        "配置檔管理與 JSON 匯出入",
        el("span", { class: "qc-pill-tag" }, [`${profiles.length}/10`]),
      ]),
      el("div", { class: "qc-row" }, [
        newProfInput,
        el("button", {
          class: "btn tiny primary",
          type: "button",
          disabled: qstate.busy,
          onClick: async () => {
            const name = newProfInput.value.trim();
            if (!name) return setStatus("請先輸入配置檔名稱", "error");
            if (profiles.length >= 10 && !profNames.includes(name)) return setStatus("已達 10 份配置檔上限，請先刪除舊檔或覆寫同名檔", "error");
            const merged = qstate.editingProfile ? M.profileDraftCommand(qstate.snapshot, qstate.editingProfile, qstate.baseConfig, d).config : M.mergeConfigChanges(qstate.baseConfig, d, qstate.snapshot?.config || d);
            await runInstantCommand({ type: "profileSave", name, config: merged }, `另存配置檔「${name}」`);
            await loadCharacter(qstate.charId, qstate.charName);
          },
        }, ["另存目前"]),
      ]),
      ...profiles.map((p) => {
        const isCur = p.name === qstate.snapshot?.activeProfile;
        return el("div", { class: "qc-sk-bar" }, [
          el("span", { class: "qc-sk-name" }, [`${p.name}${isCur ? "（目前）" : ""}`]),
          el("button", { class: "btn tiny", type: "button", disabled: qstate.busy, onClick: async () => { await runInstantCommand({ type: "profileApply", name: p.name }, `套用配置「${p.name}」`); await loadCharacter(qstate.charId, qstate.charName); } }, ["套用"]),
          el("button", { class: "btn tiny", type: "button", disabled: qstate.busy, onClick: async () => { const merged = qstate.editingProfile ? M.profileDraftCommand(qstate.snapshot, qstate.editingProfile, qstate.baseConfig, d).config : M.mergeConfigChanges(qstate.baseConfig, d, qstate.snapshot?.config || d); await runInstantCommand({ type: "profileSave", name: p.name, config: merged }, `覆寫配置「${p.name}」`); await loadCharacter(qstate.charId, qstate.charName); } }, ["覆寫"]),
          el("button", { class: "qc-ico-btn", type: "button", title: "刪除", disabled: qstate.busy, onClick: async () => { if (!window.confirm(`確定要刪除配置檔「${p.name}」？`)) return; await runInstantCommand({ type: "profileDelete", name: p.name }, `刪除配置「${p.name}」`); await loadCharacter(qstate.charId, qstate.charName); } }, ["×"]),
        ]);
      }),
      el("div", { class: "qc-row-wrap" }, [
        el("button", {
          class: "btn tiny",
          type: "button",
          onClick: () => {
            const payload = M.exportAutoConfigJson(d, { name: qstate.charName || "帳號櫃匯出", job: qstate.snapshot?.job || "" });
            const blob = new Blob([JSON.stringify(payload, null, 2) + "\n"], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `${(qstate.charName || "char").replace(/[\\/:*?"<>|]/g, "_")}.ro-idle.json`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1500);
            setStatus("✓ 已匯出目前設定 JSON 檔", "ok");
          },
        }, ["⬇ 匯出 JSON"]),
        el("button", { class: "btn tiny", type: "button", onClick: () => jsonFileInput.click() }, ["⬆ 匯入 JSON 檔"]),
        jsonFileInput,
      ]),
    ]);

    // ProfileSwitch (collapsible)
    const psCard = el("div", { class: "qc-card" }, [
      el("h3", { class: "qc-card-title" }, [
        "自動切換配置檔（profileSwitch）",
        el("button", {
          class: "btn tiny primary",
          type: "button",
          disabled: d.profileSwitch.length >= 10 || !profNames.length,
          onClick: () => updateDraft((cfg) => { cfg.profileSwitch.push({ profile: profNames[0] || "01", cond: { weightAbove: 70 } }); }, true),
        }, ["+ 新增"]),
      ]),
    ]);
    if (!d.profileSwitch.length) {
      psCard.append(el("span", { class: "qc-hint" }, ["尚無自動切換規則（整隻角色共用）。"]));
    } else {
      d.profileSwitch.forEach((ps, idx) => {
        const detKey = `ps_${idx}`;
        const isOpen = Boolean(qstate.openDetails[detKey]);
        psCard.append(el("div", { class: `qc-sk-bar${ps.enabled === false ? " is-off" : ""}` }, [
          el("input", {
            type: "checkbox",
            checked: ps.enabled !== false,
            onChange: (e) => updateDraft((cfg) => {
              if (e.target.checked) delete cfg.profileSwitch[idx].enabled; else cfg.profileSwitch[idx].enabled = false;
            }, true),
          }),
          el("button", { type: "button", class: "qc-sk-main", onClick: () => { qstate.openDetails[detKey] = !isOpen; ctx.render(); } }, [
            el("span", { class: "qc-sk-name" }, [`切到「${ps.profile}」`]),
            el("span", { class: "qc-sk-meta" }, [`${Object.keys(ps.cond || {}).length} 條件`]),
          ]),
          el("button", { class: "qc-ico-btn", type: "button", onClick: () => updateDraft((cfg) => { cfg.profileSwitch.splice(idx, 1); }, true) }, ["×"]),
        ]));
        if (isOpen) {
          psCard.append(el("div", { class: "qc-sk-editor" }, [
            el("div", { class: "qc-row" }, [
              "目標配置",
              makeSelect(profNames.map((n) => [n, n]), ps.profile, (v) => updateDraft((cfg) => { cfg.profileSwitch[idx].profile = v; })),
            ]),
            buildCondEditor(ctx, ps.cond, (nextCond) => updateDraft((cfg) => {
              if (nextCond && Object.keys(nextCond).length) cfg.profileSwitch[idx].cond = nextCond; else delete cfg.profileSwitch[idx].cond;
            })),
          ]));
        }
      });
    }

    // Event Macros (compact 1-line bars)
    const macroCard = el("div", { class: "qc-card" }, [
      el("h3", { class: "qc-card-title" }, [
        "事件巨集",
        el("button", {
          type: "button", class: "btn tiny",
          disabled: qstate.busy || d.macros.length >= 10,
          title: d.macros.length >= 10 ? "已達 10 條巨集上限" : "附加到目前草稿，不覆寫其他巨集",
          onClick: async () => {
            try {
              const store = root.chrome?.storage?.session;
              const source = store ? (await store.get(MACRO_CLIP_KEY))[MACRO_CLIP_KEY] : sessionMacro;
              if (qstate.draft !== d || qstate.busy) return;
              updateDraft(cfg => {
                const copy = M.appendMacroCopy(cfg.macros, source);
                qstate.openDetails["macro_" + (cfg.macros.length - 1)] = true;
                setStatus("已貼上「" + copy.name + "」至草稿，請確認後儲存。", "ok");
              }, true);
            } catch (err) { setStatus(err.message, "error"); }
          },
        }, ["貼上巨集"]),
        el("button", {
          class: "btn tiny primary",
          type: "button",
          disabled: d.macros.length >= 10,
          onClick: () => updateDraft((cfg) => {
            cfg.macros.push({ name: `巨集 ${cfg.macros.length + 1}`, cooldownSec: 30, steps: [{ do: "town", storage: true }] });
          }, true),
        }, ["+ 新增巨集"]),
      ]),
    ]);
    if (!d.macros.length) {
      macroCard.append(el("span", { class: "qc-hint" }, ["尚無事件巨集（最多 10 條，每條最多 10 步驟）。"]));
    } else {
      d.macros.forEach((mc, idx) => {
        const enabled = mc.enabled !== false;
        const detKey = `macro_${idx}`;
        const isOpen = Boolean(qstate.openDetails[detKey]);
        const steps = Array.isArray(mc.steps) ? mc.steps : [];

        macroCard.append(el("div", { class: `qc-sk-bar${enabled ? "" : " is-off"}${isOpen ? " is-open" : ""}` }, [
          el("input", {
            type: "checkbox",
            checked: enabled,
            onChange: (e) => updateDraft((cfg) => {
              if (e.target.checked) delete cfg.macros[idx].enabled; else cfg.macros[idx].enabled = false;
            }, true),
          }),
          el("button", { type: "button", class: "qc-sk-main", onClick: () => { qstate.openDetails[detKey] = !isOpen; ctx.render(); } }, [
            el("span", { class: "qc-sk-name" }, [mc.name || `巨集 ${idx + 1}`]),
            el("span", { class: "qc-sk-meta" }, [`${steps.length}步 · CD ${mc.cooldownSec || 10}s`]),
          ]),
          el("span", { class: "qc-sk-acts" }, [
            el("button", {
              type: "button", class: "btn tiny", title: "複製單一巨集，保留條件與步驟",
              onClick: async () => {
                const copy = M.clone(mc);
                try {
                  const store = root.chrome?.storage?.session;
                  if (store) await store.set({ [MACRO_CLIP_KEY]: copy });
                  else sessionMacro = copy;
                  setStatus("已複製「" + (copy.name || "巨集") + "」，可切換配置或角色後按「貼上巨集」。", "ok");
                } catch (err) { setStatus("複製失敗：" + err.message, "error"); }
              },
            }, ["複製"]),
            el("button", { class: "qc-ico-btn", type: "button", disabled: idx === 0, onClick: () => updateDraft((cfg) => { cfg.macros = M.moveItem(cfg.macros, idx, idx - 1); }, true) }, ["↑"]),
            el("button", { class: "qc-ico-btn", type: "button", disabled: idx === d.macros.length - 1, onClick: () => updateDraft((cfg) => { cfg.macros = M.moveItem(cfg.macros, idx, idx + 1); }, true) }, ["↓"]),
            el("button", { class: "qc-ico-btn", type: "button", onClick: () => updateDraft((cfg) => { cfg.macros.splice(idx, 1); }, true) }, ["×"]),
          ]),
        ]));

        if (isOpen) {
          const stepList = el("div", { style: "display:flex;flex-direction:column;gap:4px" }, steps.map((st, sIdx) => {
            const valWidgets = [];
            if (st.do === "wait") {
              valWidgets.push(el("span", { class: "qc-num-unit" }, [makeNumInput(st.sec || 3, 1, 600, (v) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].sec = v; })), "秒"]));
            } else if (st.do === "profile") {
              valWidgets.push(makeSelect(profNames.length ? profNames.map((n) => [n, n]) : [["01", "01"]], st.name || "01", (v) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].name = v; })));
            } else if (st.do === "map") {
              valWidgets.push(buildSmartMapPicker(st.mapId || "", (mid) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].mapId = mid; }, true), { emptyLabel: "選擇目標地圖…" }));
            } else if (st.do === "town") {
              valWidgets.push(makeCheckboxRow("順便開倉", Boolean(st.storage), (v) => updateDraft((cfg) => {
                if (v) cfg.macros[idx].steps[sIdx].storage = true; else delete cfg.macros[idx].steps[sIdx].storage;
              })));
            } else if (st.do === "item" || st.do === "equip") {
              valWidgets.push(buildSmartItemSinglePicker(st.itemId || 0, st.do === "equip" ? "macroEquip" : "macroItem", (iid) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].itemId = iid; }, true), { emptyLabel: st.do === "equip" ? "搜尋裝備…" : "搜尋道具…" }));
            } else if (st.do === "unequip") {
              valWidgets.push(makeSelect(EQUIP_SLOTS, st.slot || "weapon", (v) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].slot = v; })));
            } else if (st.do === "skill") {
              valWidgets.push(buildSmartSkillPicker(st.skill || "", (sid, opt) => updateDraft((cfg) => {
                cfg.macros[idx].steps[sIdx].skill = sid;
                if (opt?.maxLv) cfg.macros[idx].steps[sIdx].lv = M.clampInt(opt.maxLv, 1, 10, 10);
              }, true), { emptyLabel: "搜尋技能…" }));
              valWidgets.push(el("span", { class: "qc-num-unit" }, ["Lv", makeNumInput(st.lv || 1, 1, 10, (v) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].lv = v; }))]));
            } else if (st.do === "log") {
              valWidgets.push(el("input", { type: "text", class: "qc-search", style: "width:120px", placeholder: "紀錄文字", value: st.text || "", onChange: (e) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].text = e.target.value; }) }));
            } else if (st.do === "macro") {
              valWidgets.push(el("input", { type: "text", class: "qc-search", style: "width:110px", placeholder: "目標巨集名", value: st.name || "", onChange: (e) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].name = e.target.value; }) }));
            }

            const macroStepOpts = M.MACRO_STEP_DEFS.map((x) => {
              if (!x.itemId) return [x.do, x.label];
              const name = catalogs.itemById?.get?.(x.itemId)?.name || "";
              return [x.do, name && !/^#[0-9A-Z]{6,}$/.test(name) ? name : x.label];
            });
            return el("div", { class: "qc-picker-item", style: "flex-wrap:wrap" }, [
              makeSelect(macroStepOpts, st.do, (nextDo) => updateDraft((cfg) => {
                const defaults = {
                  wait: { do: "wait", sec: 3 },
                  profile: { do: "profile", name: profNames[0] || "01" },
                  map: { do: "map", mapId: d.lockMap || "gl_knt02" },
                  town: { do: "town", storage: true },
                  item: { do: "item", itemId: 601 },
                  equip: { do: "equip", itemId: 1201 },
                  unequip: { do: "unequip", slot: "weapon" },
                  skill: { do: "skill", skill: "AL_BLESSING", lv: 10 },
                  log: { do: "log", text: "巨集觸發" },
                  macro: { do: "macro", name: "" },
                };
                cfg.macros[idx].steps[sIdx] = defaults[nextDo] || { do: nextDo };
              }, true)),
              ...valWidgets,
              el("button", { class: "qc-ico-btn", type: "button", onClick: () => updateDraft((cfg) => { cfg.macros[idx].steps.splice(sIdx, 1); }, true) }, ["×"]),
            ]);
          }));

          macroCard.append(el("div", { class: "qc-sk-editor" }, [
            el("div", { class: "qc-row" }, [
              el("input", { type: "text", class: "qc-search", style: "flex:1", value: mc.name || "", placeholder: "巨集名稱", onChange: (e) => updateDraft((cfg) => { cfg.macros[idx].name = e.target.value.trim() || `巨集 ${idx + 1}`; }) }),
              el("span", { class: "qc-num-unit" }, ["CD", makeNumInput(mc.cooldownSec || 10, 5, 86400, (v) => updateDraft((cfg) => { cfg.macros[idx].cooldownSec = v; })), "秒"]),
            ]),
            makeCheckboxRow("每次開始掛機僅觸發一次（once）", Boolean(mc.once), (v) => updateDraft((cfg) => {
              if (v) cfg.macros[idx].once = true; else delete cfg.macros[idx].once;
            })),
            stepList,
            el("button", {
              class: "btn tiny",
              type: "button",
              disabled: steps.length >= 10,
              onClick: () => updateDraft((cfg) => {
                if (!Array.isArray(cfg.macros[idx].steps)) cfg.macros[idx].steps = [];
                cfg.macros[idx].steps.push({ do: "wait", sec: 3 });
              }, true),
            }, ["+ 新增步驟"]),
            el("div", { class: "qc-field" }, [
              "觸發條件（cond）",
              buildCondEditor(ctx, mc.cond, (nextCond) => updateDraft((cfg) => {
                if (nextCond && Object.keys(nextCond).length) cfg.macros[idx].cond = nextCond; else delete cfg.macros[idx].cond;
              })),
            ]),
          ]));
        }
      });
    }

    return [profCard, qstate.editingProfile ? el("p", { class: "qc-hint" }, ["自動切換規則為角色共用，請在即時設定編輯。"]) : psCard, macroCard];
  }

  root.QuickConfigPanels = {
    buildCondEditor,
    buildSkillsAndEquipTab,
    buildPartyPetStatsTab,
    buildMacrosAndProfilesTab,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
