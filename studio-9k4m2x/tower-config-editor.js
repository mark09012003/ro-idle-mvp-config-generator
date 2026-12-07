const ELEMENT_OPTIONS = [
  ["", "不限屬性"],
  ["fire", "火"], ["water", "水"], ["wind", "風"], ["earth", "地"],
  ["holy", "聖"], ["dark", "暗"], ["ghost", "念"], ["undead", "不死"],
  ["poison", "毒"], ["neutral", "無"],
];

const RACE_OPTIONS = [
  ["", "不限種族"],
  ["demon", "惡魔"], ["undead", "不死"], ["dragon", "龍族"], ["angel", "天使"],
  ["demihuman", "人形"], ["brute", "動物"], ["formless", "無形"],
  ["insect", "昆蟲"], ["fish", "魚貝"], ["plant", "植物"],
];

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) node.setAttribute(k, "");
    else node.setAttribute(k, String(v));
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child == null || child === false) continue;
    node.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

/** Parse "5, 10, 76-99, 101" into [[5,5],[10,10],[76,99],[101,101]] */
export function parseFloorsText(text) {
  const raw = String(text ?? "").trim();
  if (!raw) return undefined;
  const out = [];
  for (const part of raw.split(/[,，、\s]+/).filter(Boolean)) {
    const m = /^(\d+)(?:\s*[-~～]\s*(\d+))?$/.exec(part);
    if (!m) continue;
    let a = Math.max(1, Math.min(101, Number(m[1])));
    let b = m[2] != null ? Math.max(1, Math.min(101, Number(m[2]))) : a;
    if (a > b) [a, b] = [b, a];
    if (!out.some(([x, y]) => x === a && y === b)) out.push([a, b]);
  }
  return out.length ? out.slice(0, 10) : undefined;
}

export function formatFloorsText(floors) {
  if (!Array.isArray(floors) || !floors.length) return "";
  return floors.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(", ");
}

function defaultEmptyTowerSettings() {
  return {
    skills: [],
    skillOnly: false,
    hpPotion: { enabled: true, belowPercent: 55, items: [547] },
    spPotion: { enabled: true, belowPercent: 20, items: [505] },
    buffPotion: { enabled: false, belowPercent: 0, items: [] },
    cureItems: [],
    recovery: { hpBelow: 0, spBelow: 0 },
    sit: { enabled: false, hpBelow: 40, spBelow: 20, hpTo: 90, spTo: 90 },
    partyAssist: true,
    partySupport: true,
    equipRules: [],
    loot: { auto: false },
    targetFirst: [],
    bossFirst: true,
    targetOrder: "arrival",
    fountain: { hpBelow: 100, spBelow: 100 },
  };
}

export function createTowerConfigEditor(ctx) {
  let activeMemberId = null;
  let draft = null;
  let draftSupplies = null;

  function learnedSkillsFor(snapshot) {
    const bInfo = ctx.getBuilderInfo();
    const learned = { ...(snapshot?.character?.skills ?? {}) };
    const copy = snapshot?.character?.plagiarized;
    if (copy?.skill && copy.lv > 0) {
      learned[copy.skill] = Math.max(learned[copy.skill] ?? 0, Math.min(copy.lv, learned.RG_PLAGIARISM ?? 0));
    }
    const meta = new Map();
    for (const j of bInfo?.jobs ?? []) {
      for (const s of j.skillTree ?? []) {
        if (!meta.has(s.id)) meta.set(s.id, { name: s.name, kind: s.kind, attack: s.attack });
      }
    }
    for (const s of bInfo?.copyableSkills ?? []) {
      if (!meta.has(s.id)) meta.set(s.id, { name: s.name, kind: "active", attack: s.attack });
    }
    const out = [];
    for (const [id, lv] of Object.entries(learned)) {
      if (lv <= 0) continue;
      const m = meta.get(id);
      if (m?.kind === "passive") continue;
      out.push({ id, name: m?.name || id, maxLv: lv, attack: Boolean(m?.attack) });
    }
    out.sort((a, b) => a.name.localeCompare(b.name, "zh-TW"));
    return out;
  }

  function guessSkillUse(skillId, learnedList) {
    if (["AL_HEAL", "PR_SANCTUARY", "ALL_RESURRECTION", "AM_POTIONPITCHER", "CR_SLIMPITCHER"].includes(skillId)) return "heal";
    const found = learnedList.find(s => s.id === skillId);
    return found?.attack ? "attack" : "buff";
  }

  function bagEquipChoices(snapshot) {
    const out = [];
    const seen = new Set();
    for (const st of snapshot?.inventory ?? []) {
      if (!st || seen.has(st.uid)) continue;
      // Equipment items typically have qty === 1 and itemId >= 1100
      if (st.qty === 1 && st.itemId >= 1100 && st.itemId < 30000) {
        seen.add(st.uid);
        const label = `${st.refine ? `+${st.refine} ` : ""}#${st.itemId}${st.cards?.length ? ` [${st.cards.length}卡]` : ""} (UID ${st.uid})`;
        out.push({ uid: st.uid, itemId: st.itemId, label });
      }
    }
    return out;
  }

  function close() {
    activeMemberId = null;
    draft = null;
    draftSupplies = null;
    const host = ctx.$("tower-config-editor");
    if (host) {
      host.hidden = true;
      host.replaceChildren();
    }
  }

  async function open(member) {
    activeMemberId = member.id;
    draftSupplies = structuredClone(member.supplies || {});
    if (member.towerSettings) {
      draft = { ...defaultEmptyTowerSettings(), ...structuredClone(member.towerSettings) };
    } else {
      try {
        const suggested = await ctx.suggestSettings(member.snapshot);
        draft = { ...defaultEmptyTowerSettings(), ...structuredClone(suggested) };
      } catch {
        draft = defaultEmptyTowerSettings();
      }
    }
    draft.skills = Array.isArray(draft.skills) ? draft.skills : [];
    draft.equipRules = Array.isArray(draft.equipRules) ? draft.equipRules : [];
    draft.hpPotion = { enabled: false, belowPercent: 55, items: [547], ...(draft.hpPotion || {}) };
    draft.spPotion = { enabled: false, belowPercent: 20, items: [505], ...(draft.spPotion || {}) };
    draft.buffPotion = { enabled: false, belowPercent: 0, items: [], ...(draft.buffPotion || {}) };
    draft.cureItems = Array.isArray(draft.cureItems) ? draft.cureItems : [];
    draft.sit = { enabled: false, hpBelow: 40, spBelow: 20, hpTo: 90, spTo: 90, ...(draft.sit || {}) };
    draft.fountain = { hpBelow: 100, spBelow: 100, ...(draft.fountain || {}) };
    render();
    ctx.$("tower-config-editor")?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }

  function render() {
    const host = ctx.$("tower-config-editor");
    if (!host) return;
    const member = activeMemberId ? ctx.getMember(activeMemberId) : null;
    if (!member || !draft) {
      host.hidden = true;
      host.replaceChildren();
      return;
    }
    host.hidden = false;

    const towerInfo = ctx.getTowerInfo() || {};
    const learned = learnedSkillsFor(member.snapshot);
    const bagEquips = bagEquipChoices(member.snapshot);
    const teammates = ctx.getParty().filter(m => m.id !== member.id).map(m => m.name);
    const hpPots = towerInfo.hpPotions || [{ id: 547, name: "白色纖細藥水" }, { id: 504, name: "白色藥水" }, { id: 607, name: "天地樹果實" }];
    const spPots = towerInfo.spPotions || [{ id: 505, name: "藍色藥水" }, { id: 526, name: "蜂王乳" }, { id: 607, name: "天地樹果實" }];
    const buffPots = towerInfo.buffPotions || [
      { id: 645, name: "集中藥水" }, { id: 656, name: "覺醒藥水" }, { id: 657, name: "菠色克藥水" },
      { id: 12118, name: "火抵抗藥" }, { id: 12119, name: "水抵抗藥" }, { id: 12120, name: "地抵抗藥" }, { id: 12121, name: "風抵抗藥" },
    ];
    const cureList = towerInfo.cureItems || [{ id: 506, name: "綠色藥水" }, { id: 525, name: "萬能藥" }];
    const arrowList = towerInfo.arrows || [
      { id: 1751, name: "銀箭矢" }, { id: 1752, name: "火箭矢" }, { id: 1754, name: "水靈箭矢" },
      { id: 1755, name: "風靈箭矢" }, { id: 1756, name: "地靈箭矢" }, { id: 1757, name: "無形箭矢" },
      { id: 1765, name: "神之金屬箭矢" }, { id: 1767, name: "影子箭矢" }, { id: 1750, name: "箭矢" },
    ];

    const header = el("div", { class: "panel-head tower-cfg-head" }, [
      el("div", {}, [
        el("h2", {}, [`⚙ 「${member.name}」專屬魔物終結塔掛機設定`]),
        el("p", { class: "hint" }, [
          `職業：${ctx.getJobName(member.snapshot.character.job)} Lv.${member.snapshot.character.baseLv}/${member.snapshot.character.jobLv} · 儲存後將自動套用為此隊友的「終結塔設定」，可直接跑模擬驗證效果。`,
        ]),
      ]),
      el("div", { class: "btn-row" }, [
        el("button", {
          class: "btn btn-sm btn-outline",
          type: "button",
          onClick: async () => {
            try {
              const sug = await ctx.suggestSettings(member.snapshot);
              draft = { ...defaultEmptyTowerSettings(), ...structuredClone(sug), equipRules: draft.equipRules || [] };
              render();
            } catch (err) {
              ctx.setStatus(err.message || String(err), "error");
            }
          },
        }, ["自動產生建議規則"]),
        el("button", {
          class: "btn btn-sm btn-outline",
          type: "button",
          onClick: async () => {
            try {
              await navigator.clipboard.writeText(JSON.stringify(draft, null, 2));
              ctx.setStatus(`已複製「${member.name}」的終結塔設定 JSON。`, "ok");
            } catch {
              ctx.setStatus("無法自動複製到剪貼簿。", "error");
            }
          },
        }, ["複製 JSON"]),
        el("button", {
          class: "btn btn-sm btn-primary",
          type: "button",
          onClick: () => {
            ctx.saveMemberTowerSettings(member.id, structuredClone(draft), structuredClone(draftSupplies));
            close();
          },
        }, ["儲存並套用"]),
        el("button", {
          class: "btn btn-sm btn-ghost",
          type: "button",
          onClick: close,
        }, ["關閉"]),
      ]),
    ]);

    // ─── Section 1: Skills ───
    const skillRows = draft.skills.map((rule, idx) => {
      const cond = rule.cond || {};
      const setCond = (k, v) => {
        rule.cond = { ...(rule.cond || {}) };
        if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) delete rule.cond[k];
        else rule.cond[k] = v;
        if (!Object.keys(rule.cond).length) delete rule.cond;
      };
      const skInfo = learned.find(s => s.id === rule.skill);
      const maxLv = skInfo?.maxLv ?? Math.max(10, rule.lv || 1);

      const skillSel = el("select", {
        class: "tower-mini-select",
        onChange: e => {
          rule.skill = e.target.value;
          const f = learned.find(s => s.id === rule.skill);
          rule.lv = f?.maxLv ?? 1;
          rule.use = guessSkillUse(rule.skill, learned);
          if (rule.use === "heal" && !rule.percent) rule.percent = 75;
          render();
        },
      }, [
        ...(!skInfo && rule.skill ? [el("option", { value: rule.skill, selected: true }, [rule.skill])] : []),
        ...learned.map(s => el("option", { value: s.id, selected: s.id === rule.skill }, [`${s.name} (最高 Lv.${s.maxLv})`])),
      ]);

      const lvInput = el("input", {
        type: "number", min: "1", max: String(maxLv), value: String(Math.min(maxLv, rule.lv || 1)),
        class: "tower-xs-num",
        "aria-label": "技能等級",
        onChange: e => { rule.lv = Math.max(1, Math.min(maxLv, Number(e.target.value) || 1)); },
      });

      const useSel = el("select", {
        class: "tower-mini-select",
        onChange: e => { rule.use = e.target.value; render(); },
      }, [
        el("option", { value: "attack", selected: rule.use === "attack" }, ["攻擊"]),
        el("option", { value: "buff", selected: rule.use === "buff" }, ["增益"]),
        el("option", { value: "heal", selected: rule.use === "heal" }, ["回復"]),
      ]);

      const targetSel = rule.use !== "attack" ? el("select", {
        class: "tower-mini-select",
        onChange: e => {
          if (!e.target.value) delete rule.target;
          else rule.target = e.target.value;
        },
      }, [
        el("option", { value: "", selected: !rule.target || rule.target === "both" }, ["自己與隊友"]),
        el("option", { value: "self", selected: rule.target === "self" }, ["只給自己"]),
        el("option", { value: "allies", selected: rule.target === "allies" }, ["只給隊友"]),
      ]) : null;

      const pctField = rule.use === "heal" ? el("label", { class: "tower-inline-field" }, [
        "HP <",
        el("input", {
          type: "number", min: "0", max: "99", value: String(rule.percent ?? 75),
          class: "tower-xs-num",
          onChange: e => { rule.percent = Math.max(0, Math.min(99, Number(e.target.value) || 0)); },
        }),
        "%",
      ]) : null;

      const bossSel = el("select", {
        class: "tower-mini-select",
        onChange: e => setCond("boss", e.target.value === "true" ? true : e.target.value === "false" ? false : undefined),
      }, [
        el("option", { value: "", selected: cond.boss === undefined }, ["Boss不限"]),
        el("option", { value: "true", selected: cond.boss === true }, ["只對Boss"]),
        el("option", { value: "false", selected: cond.boss === false }, ["只對小怪"]),
      ]);

      const elemSel = el("select", {
        class: "tower-mini-select",
        onChange: e => setCond("elements", e.target.value ? [e.target.value] : undefined),
      }, ELEMENT_OPTIONS.map(([val, label]) => el("option", {
        value: val,
        selected: (cond.elements?.[0] || "") === val,
      }, [val ? `目標${label}屬` : label])));

      return el("div", { class: `tower-rule-row${rule.enabled === false ? " is-disabled" : ""}` }, [
        el("div", { class: "tower-rule-main" }, [
          el("input", {
            type: "checkbox",
            checked: rule.enabled !== false,
            title: "啟用此技能規則",
            onChange: e => { rule.enabled = e.target.checked; render(); },
          }),
          el("span", { class: "tower-rule-idx" }, [`#${idx + 1}`]),
          skillSel,
          el("label", { class: "tower-inline-field" }, ["Lv", lvInput]),
          useSel,
          targetSel,
          pctField,
          el("div", { class: "tower-rule-ops" }, [
            el("button", {
              class: "btn btn-sm btn-ghost", type: "button", disabled: idx === 0,
              onClick: () => { [draft.skills[idx - 1], draft.skills[idx]] = [draft.skills[idx], draft.skills[idx - 1]]; render(); },
            }, ["↑"]),
            el("button", {
              class: "btn btn-sm btn-ghost", type: "button", disabled: idx === draft.skills.length - 1,
              onClick: () => { [draft.skills[idx + 1], draft.skills[idx]] = [draft.skills[idx], draft.skills[idx + 1]]; render(); },
            }, ["↓"]),
            el("button", {
              class: "btn btn-sm btn-danger-ghost", type: "button",
              onClick: () => { draft.skills.splice(idx, 1); render(); },
            }, ["✕"]),
          ]),
        ]),
        el("div", { class: "tower-rule-conds" }, [
          el("label", { class: "tower-inline-field" }, [
            "樓層",
            el("input", {
              type: "text",
              class: "tower-floors-input",
              placeholder: "全層（例 85 或 76-99）",
              value: formatFloorsText(cond.floors),
              onChange: e => setCond("floors", parseFloorsText(e.target.value)),
            }),
          ]),
          bossSel,
          rule.use === "attack" ? elemSel : null,
          el("label", { class: "tower-inline-field" }, [
            "怪≥",
            el("input", {
              type: "number", min: "0", max: "20", value: cond.minEnemies != null ? String(cond.minEnemies) : "",
              placeholder: "—", class: "tower-xs-num",
              onChange: e => {
                const n = Number(e.target.value);
                setCond("minEnemies", n >= 1 ? Math.trunc(n) : undefined);
              },
            }),
          ]),
          el("label", { class: "tower-inline-field" }, [
            "SP≥%",
            el("input", {
              type: "number", min: "0", max: "100", value: cond.spAbove != null ? String(cond.spAbove) : "",
              placeholder: "—", class: "tower-xs-num",
              onChange: e => {
                const n = Number(e.target.value);
                setCond("spAbove", e.target.value !== "" && n > 0 ? Math.min(100, Math.trunc(n)) : undefined);
              },
            }),
          ]),
          rule.use !== "attack" && teammates.length ? el("label", { class: "tower-inline-field" }, [
            "只給隊友",
            el("select", {
              class: "tower-mini-select",
              onChange: e => {
                if (!e.target.value) delete rule.allyNames;
                else rule.allyNames = [e.target.value];
              },
            }, [
              el("option", { value: "", selected: !rule.allyNames?.length }, ["全隊友"]),
              ...teammates.map(n => el("option", { value: n, selected: rule.allyNames?.[0] === n }, [n])),
            ]),
          ]) : null,
        ]),
      ]);
    });

    const skillsSection = el("section", { class: "tower-cfg-section" }, [
      el("div", { class: "tower-cfg-section-head" }, [
        el("h3", {}, [`1. 技能規則（${draft.skills.length} 條，由上到下優先判斷）`]),
        el("button", {
          class: "btn btn-sm btn-outline",
          type: "button",
          disabled: !learned.length,
          onClick: () => {
            const first = learned[0];
            if (!first) return;
            const use = guessSkillUse(first.id, learned);
            draft.skills.push({ skill: first.id, lv: first.maxLv, use, percent: use === "heal" ? 75 : 0 });
            render();
          },
        }, ["＋ 新增技能規則"]),
      ]),
      learned.length
        ? (skillRows.length ? el("div", { class: "tower-rule-list" }, skillRows) : el("p", { class: "hint" }, ["尚未設定技能規則（將只用普攻）。點「自動產生建議規則」或「＋ 新增技能規則」。"]))
        : el("p", { class: "hint" }, ["此角色尚未學習任何主動技能，請先點「在 Studio 編輯」到技能分頁配點。"]),
    ]);

    // ─── Section 2: Floor / Element / Boss Equip & Arrow Swap Rules ───
    const equipRows = draft.equipRules.map((rule, idx) => {
      const cond = rule.cond || {};
      const setCond = (k, v) => {
        rule.cond = { ...(rule.cond || {}) };
        if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) delete rule.cond[k];
        else rule.cond[k] = v;
        if (!Object.keys(rule.cond).length) delete rule.cond;
      };
      const elemSel = el("select", {
        class: "tower-mini-select",
        onChange: e => {
          if (!e.target.value) delete rule.elements;
          else rule.elements = [e.target.value];
        },
      }, ELEMENT_OPTIONS.map(([v, label]) => el("option", { value: v, selected: (rule.elements?.[0] || "") === v }, [v ? `打${label}屬怪` : label])));

      const raceSel = el("select", {
        class: "tower-mini-select",
        onChange: e => {
          if (!e.target.value) delete rule.races;
          else rule.races = [e.target.value];
        },
      }, RACE_OPTIONS.map(([v, label]) => el("option", { value: v, selected: (rule.races?.[0] || "") === v }, [v ? `打${label}` : label])));

      const arrowSel = el("select", {
        class: "tower-mini-select",
        onChange: e => {
          const id = Number(e.target.value);
          if (id > 0) {
            rule.ammoId = id;
            delete rule.ammo;
          } else {
            delete rule.ammoId;
            delete rule.ammo;
          }
        },
      }, [
        el("option", { value: "", selected: !rule.ammoId }, ["不換箭矢"]),
        ...arrowList.map(a => el("option", { value: String(a.id), selected: rule.ammoId === a.id }, [a.name])),
      ]);

      const weaponSel = el("select", {
        class: "tower-mini-select",
        onChange: e => {
          const uidVal = Number(e.target.value);
          if (uidVal > 0) {
            rule.weapon = uidVal;
            delete rule.weaponItem;
          } else {
            delete rule.weapon;
          }
        },
      }, [
        el("option", { value: "", selected: !rule.weapon }, [bagEquips.length ? "不換背包武器" : "背包無備用武器"]),
        ...bagEquips.map(eq => el("option", { value: String(eq.uid), selected: rule.weapon === eq.uid }, [eq.label])),
      ]);

      return el("div", { class: `tower-rule-row${rule.enabled === false ? " is-disabled" : ""}` }, [
        el("div", { class: "tower-rule-main" }, [
          el("input", {
            type: "checkbox", checked: rule.enabled !== false,
            onChange: e => { rule.enabled = e.target.checked; render(); },
          }),
          el("span", { class: "tower-rule-idx" }, [`#${idx + 1}`]),
          el("label", { class: "tower-inline-field" }, [
            "樓層",
            el("input", {
              type: "text", class: "tower-floors-input",
              placeholder: "全層（例 85 或 76-99）",
              value: formatFloorsText(cond.floors),
              onChange: e => setCond("floors", parseFloorsText(e.target.value)),
            }),
          ]),
          el("label", { class: "check-chip" }, [
            el("input", {
              type: "checkbox", checked: cond.boss === true,
              onChange: e => setCond("boss", e.target.checked ? true : undefined),
            }),
            "只對Boss",
          ]),
          elemSel,
          raceSel,
          el("div", { class: "tower-rule-ops" }, [
            el("button", {
              class: "btn btn-sm btn-ghost", type: "button", disabled: idx === 0,
              onClick: () => { [draft.equipRules[idx - 1], draft.equipRules[idx]] = [draft.equipRules[idx], draft.equipRules[idx - 1]]; render(); },
            }, ["↑"]),
            el("button", {
              class: "btn btn-sm btn-ghost", type: "button", disabled: idx === draft.equipRules.length - 1,
              onClick: () => { [draft.equipRules[idx + 1], draft.equipRules[idx]] = [draft.equipRules[idx], draft.equipRules[idx + 1]]; render(); },
            }, ["↓"]),
            el("button", {
              class: "btn btn-sm btn-danger-ghost", type: "button",
              onClick: () => { draft.equipRules.splice(idx, 1); render(); },
            }, ["✕"]),
          ]),
        ]),
        el("div", { class: "tower-rule-conds" }, [
          el("label", { class: "tower-inline-field" }, ["換箭矢", arrowSel]),
          bagEquips.length ? el("label", { class: "tower-inline-field" }, ["換背包武器", weaponSel]) : null,
          el("label", { class: "tower-inline-field" }, [
            "或指定換武器ID",
            el("input", {
              type: "number", min: "0", class: "tower-id-input",
              placeholder: "例 1720",
              value: rule.weaponItem?.itemId ? String(rule.weaponItem.itemId) : "",
              onChange: e => {
                const id = Number(e.target.value);
                if (id > 0) {
                  rule.weaponItem = { itemId: id, refine: rule.weaponItem?.refine ?? 7 };
                  delete rule.weapon;
                } else {
                  delete rule.weaponItem;
                }
              },
            }),
          ]),
          el("label", { class: "tower-inline-field" }, [
            "精煉+",
            el("input", {
              type: "number", min: "0", max: "10", class: "tower-xs-num",
              value: String(rule.weaponItem?.refine ?? 7),
              onChange: e => {
                if (rule.weaponItem) rule.weaponItem.refine = Math.max(0, Math.min(10, Number(e.target.value) || 0));
              },
            }),
          ]),
        ]),
      ]);
    });

    const addQuickArrowRule = (elements, ammoId) => {
      draft.equipRules.push({ enabled: true, elements, ammoId });
      render();
    };

    const equipSection = el("section", { class: "tower-cfg-section" }, [
      el("div", { class: "tower-cfg-section-head" }, [
        el("h3", {}, [`2. 樓層／屬性／Boss 自動換裝與換箭（${draft.equipRules.length} 條）`]),
        el("div", { class: "btn-row" }, [
          el("button", { class: "btn btn-sm btn-outline", type: "button", onClick: () => { draft.equipRules.push({ enabled: true }); render(); } }, ["＋ 新增換裝規則"]),
          el("button", { class: "btn btn-sm btn-ghost", type: "button", onClick: () => addQuickArrowRule(["fire"], 1754) }, ["＋ 火屬換水箭"]),
          el("button", { class: "btn btn-sm btn-ghost", type: "button", onClick: () => addQuickArrowRule(["wind"], 1756) }, ["＋ 風屬換地箭"]),
          el("button", { class: "btn btn-sm btn-ghost", type: "button", onClick: () => addQuickArrowRule(["dark", "undead", "ghost"], 1751) }, ["＋ 暗/不死/念換銀箭"]),
        ]),
      ]),
      equipRows.length
        ? el("div", { class: "tower-rule-list" }, equipRows)
        : el("p", { class: "hint" }, ["尚無換裝／換箭規則。弓手／詩人／舞孃建議加入屬性箭切換（例如打火屬換水靈箭矢、打念屬換銀箭矢），也可設定第 85 樓或 Boss 專用武器！"]),
    ]);

    // ─── Section 3: Potions, Buff Potions, Cure, Sit ───
    const toggleIdInList = (arr, id, on) => {
      const set = new Set(arr || []);
      if (on) set.add(id); else set.delete(id);
      return [...set];
    };

    const potionSection = el("section", { class: "tower-cfg-section" }, [
      el("h3", {}, ["3. 喝水、增益藥劑、解異常與坐下"]),
      el("div", { class: "tower-supply-grid" }, [
        el("label", { class: "check-chip" }, [
          el("input", {
            type: "checkbox", checked: Boolean(draft.hpPotion.enabled),
            onChange: e => { draft.hpPotion.enabled = e.target.checked; },
          }),
          "啟用 HP 藥水",
        ]),
        el("label", {}, ["HP 藥水種類", el("select", {
          onChange: e => {
            const id = Number(e.target.value);
            draft.hpPotion.items = id > 0 ? [id] : [];
            draftSupplies.hpPotionId = id;
          },
        }, hpPots.map(p => el("option", { value: String(p.id), selected: draft.hpPotion.items?.[0] === p.id }, [p.name])))]),
        el("label", {}, ["HP 低於 % 喝", el("input", {
          type: "number", min: "1", max: "99", value: String(draft.hpPotion.belowPercent ?? 55),
          onChange: e => {
            const v = Math.max(1, Math.min(99, Number(e.target.value) || 55));
            draft.hpPotion.belowPercent = v;
            draftSupplies.hpBelow = v;
          },
        })]),
        el("label", {}, ["補帶 HP 水數量", el("input", {
          type: "number", min: "0", max: "2000", value: String(draftSupplies.hpPotionQty ?? 50),
          onChange: e => { draftSupplies.hpPotionQty = Math.max(0, Number(e.target.value) || 0); },
        })]),
        el("label", { class: "check-chip" }, [
          el("input", {
            type: "checkbox", checked: Boolean(draft.spPotion.enabled),
            onChange: e => { draft.spPotion.enabled = e.target.checked; },
          }),
          "啟用 SP 藥水",
        ]),
        el("label", {}, ["SP 藥水種類", el("select", {
          onChange: e => {
            const id = Number(e.target.value);
            draft.spPotion.items = id > 0 ? [id] : [];
            draftSupplies.spPotionId = id;
          },
        }, spPots.map(p => el("option", { value: String(p.id), selected: draft.spPotion.items?.[0] === p.id }, [p.name])))]),
        el("label", {}, ["SP 低於 % 喝", el("input", {
          type: "number", min: "1", max: "99", value: String(draft.spPotion.belowPercent ?? 20),
          onChange: e => {
            const v = Math.max(1, Math.min(99, Number(e.target.value) || 20));
            draft.spPotion.belowPercent = v;
            draftSupplies.spBelow = v;
          },
        })]),
        el("label", {}, ["補帶 SP 水數量", el("input", {
          type: "number", min: "0", max: "2000", value: String(draftSupplies.spPotionQty ?? 25),
          onChange: e => { draftSupplies.spPotionQty = Math.max(0, Number(e.target.value) || 0); },
        })]),
      ]),
      el("div", { class: "tower-cfg-subrow" }, [
        el("label", { class: "check-chip" }, [
          el("input", {
            type: "checkbox", checked: Boolean(draft.buffPotion.enabled),
            onChange: e => { draft.buffPotion.enabled = e.target.checked; },
          }),
          el("strong", {}, ["自動喝增益／抗性藥水："]),
        ]),
        ...buffPots.map(p => el("label", { class: "check-chip" }, [
          el("input", {
            type: "checkbox",
            checked: (draft.buffPotion.items || []).includes(p.id),
            onChange: e => {
              draft.buffPotion.items = toggleIdInList(draft.buffPotion.items, p.id, e.target.checked);
              if (e.target.checked) draft.buffPotion.enabled = true;
            },
          }),
          p.name,
        ])),
      ]),
      el("div", { class: "tower-cfg-subrow" }, [
        el("strong", { class: "hint" }, ["解異常道具："]),
        ...cureList.map(c => el("label", { class: "check-chip" }, [
          el("input", {
            type: "checkbox",
            checked: (draft.cureItems || []).includes(c.id),
            onChange: e => { draft.cureItems = toggleIdInList(draft.cureItems, c.id, e.target.checked); },
          }),
          c.name,
        ])),
        el("label", { class: "check-chip" }, [
          el("input", {
            type: "checkbox", checked: Boolean(draft.sit.enabled),
            onChange: e => { draft.sit.enabled = e.target.checked; },
          }),
          "未交戰時坐下回復（SP <",
          el("input", {
            type: "number", min: "1", max: "99", class: "tower-xs-num",
            value: String(draft.sit.spBelow ?? 20),
            onChange: e => { draft.sit.spBelow = Math.max(1, Math.min(99, Number(e.target.value) || 20)); },
          }),
          "%）",
        ]),
      ]),
    ]);

    // ─── Section 4: Party, Targeting & Fountain ───
    const behaviorSection = el("section", { class: "tower-cfg-section" }, [
      el("h3", {}, ["4. 隊伍協助、鎖怪順序與 101F 泉水"]),
      el("div", { class: "tower-cfg-subrow" }, [
        el("label", { class: "check-chip" }, [
          el("input", {
            type: "checkbox", checked: draft.partyAssist !== false,
            onChange: e => { draft.partyAssist = e.target.checked; draftSupplies.partyAssist = e.target.checked; },
          }),
          "協助隊友打怪（partyAssist）",
        ]),
        el("label", { class: "check-chip" }, [
          el("input", {
            type: "checkbox", checked: draft.partySupport !== false,
            onChange: e => { draft.partySupport = e.target.checked; draftSupplies.partySupport = e.target.checked; },
          }),
          "對隊友施放輔助／補血（partySupport）",
        ]),
        el("label", { class: "check-chip" }, [
          el("input", {
            type: "checkbox", checked: draft.bossFirst !== false,
            onChange: e => { draft.bossFirst = e.target.checked; draftSupplies.bossFirst = e.target.checked; },
          }),
          "每層優先打 Boss／MVP（bossFirst）",
        ]),
        el("label", { class: "check-chip" }, [
          el("input", {
            type: "checkbox", checked: Boolean(draft.skillOnly),
            onChange: e => { draft.skillOnly = e.target.checked; draftSupplies.skillOnly = e.target.checked; },
          }),
          "只用技能（不普攻）",
        ]),
      ]),
      el("div", { class: "tower-cfg-subrow" }, [
        el("label", { class: "tower-inline-field" }, [
          "其餘打怪順序",
          el("select", {
            class: "tower-mini-select",
            onChange: e => { draft.targetOrder = e.target.value; },
          }, [
            el("option", { value: "arrival", selected: (draft.targetOrder || "arrival") === "arrival" }, ["最先抵達"]),
            el("option", { value: "nearest", selected: draft.targetOrder === "nearest" }, ["最近目標"]),
            el("option", { value: "exp", selected: draft.targetOrder === "exp" }, ["經驗優先"]),
            el("option", { value: "loot", selected: draft.targetOrder === "loot" }, ["掉寶優先"]),
          ]),
        ]),
        el("label", { class: "tower-inline-field" }, [
          "101F 泉水：HP <",
          el("input", {
            type: "number", min: "0", max: "100", class: "tower-xs-num",
            value: String(draft.fountain.hpBelow ?? 100),
            onChange: e => { draft.fountain.hpBelow = Math.max(0, Math.min(100, Number(e.target.value) || 100)); },
          }),
          "% 或 SP <",
          el("input", {
            type: "number", min: "0", max: "100", class: "tower-xs-num",
            value: String(draft.fountain.spBelow ?? 100),
            onChange: e => { draft.fountain.spBelow = Math.max(0, Math.min(100, Number(e.target.value) || 100)); },
          }),
          "% 喝滿",
        ]),
      ]),
    ]);

    const footer = el("div", { class: "tower-cfg-footer" }, [
      el("button", {
        class: "btn btn-primary",
        type: "button",
        onClick: () => {
          ctx.saveMemberTowerSettings(member.id, structuredClone(draft), structuredClone(draftSupplies));
          close();
        },
      }, ["✓ 儲存並套用至「" + member.name + "」"]),
      el("button", { class: "btn btn-ghost", type: "button", onClick: close }, ["取消"]),
    ]);

    host.replaceChildren(header, skillsSection, equipSection, potionSection, behaviorSection, footer);
  }

  return { open, close, isOpenFor: id => activeMemberId === id };
}
