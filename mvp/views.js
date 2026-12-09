(() => {
  "use strict";

  const { clock, eventTypes, getDuration, getRole, html: h, roleReferenceId, roleVideos, segmentLabels, triggerUsesCount, voices } = globalThis.PersonaFlowMvp;

  const btn = (label, action, { id = "", cls = "", disabled = false } = {}) => `<button type="button"
    data-action="${action}"${id !== "" ? ` data-id="${h(id)}"` : ""}${cls ? ` class="${cls}"` : ""}${disabled ? " disabled" : ""}>${label}</button>`;

  const pill = (label, tone = "") => `<span class="pill${tone ? ` ${tone}` : ""}">${h(label)}</span>`;
  const image = (id, alt) => id ? `<img data-asset="${h(id)}" alt="${h(alt)}">` : "";
  const heading = (title, detail = "") => `<header class="heading"><div><h1>${h(title)}</h1>${detail ? `<p>${h(detail)}</p>` : ""}</div></header>`;

  const field = (name, content, id = "") => `<div class="field"><label class="field-label"${id ? ` for="${id}"` : ""}>${name}</label>${content}</div>`;
  const text = (id, value, attrs = "") => `<input id="${id}" name="${id}" value="${h(value)}" ${attrs}>`;
  const area = (id, value, attrs = "") => `<textarea id="${id}" name="${id}" ${attrs}>${h(value)}</textarea>`;
  const panel = (title, content, extra = "") => `<section class="panel"><div class="panel-header between"><h2>${title}</h2>${extra}</div>${content}</section>`;
  const selected = test => test ? " selected" : "";
  const voiceName = (id, assets) => voices.find(voice => voice.id === id)?.name ??
    assets.find(asset => asset.kind === "audio" && asset.id === id)?.name ?? "未设置音色";

  function rolesList(data) {
    const cards = data.roles.map(role => `<article class="tile panel">${image(roleReferenceId(role), role.name)}
      <h2>${h(role.name)}</h2><small>${h(voiceName(role.voice, data.assets))}</small>
      <div class="buttons"><a class="button" href="#role/${encodeURIComponent(role.id)}">编辑</a>
        <a class="button" href="#library/${encodeURIComponent(role.id)}">角色素材</a></div>
    </article>`).join("");
    return heading("直播角色") + `<div class="tile-list">${cards || '<p class="empty">还没有角色</p>'}</div>`;
  }

  function roleEditor(role, assets) {
    const reference = assets.find(item => item.id === role.referenceId);
    const referenceRow = reference ? `<div class="asset-row">${image(reference.id, reference.name)}
      <div class="asset-text"><strong>${h(reference.name)}</strong></div>
      ${btn("移除", "remove-image", { cls: "ghost", disabled: role.uploading })}
    </div>` : '<p class="empty">上传一张清晰的单人图片。</p>';
    const customVoice = assets.find(item => item.id === role.customVoiceId && item.kind === "audio");
    const voiceOptions = voices.map(voice => `<option value="${voice.id}"${selected(voice.id === role.voice)}>${voice.name} · 系统音色</option>`).join("") +
      (customVoice ? `<option value="${h(customVoice.id)}"${selected(customVoice.id === role.voice)}>${h(customVoice.name)} · 自定义音色</option>` : "");
    const config = `<div class="panel-body">
      ${field("角色名称", text("role-name", role.name, 'maxlength="30" data-role="name"'), "role-name")}
      <div class="field">
        <div class="between"><span class="field-label">直播参考图</span>${btn(role.uploading ? "正在读取图片…" : reference ? "更换图片" : "上传图片", "pick-image", { cls: "small", disabled: role.uploading })}</div>
        <input id="image-file" type="file" accept="image/jpeg,image/png" hidden>
        ${referenceRow}
        ${btn("从素材库选择", "pick-library-image", { cls: "small", disabled: role.uploading })}
        <small class="hint">用于生成直播画面 · 9:16 · JPG / PNG · 最大 10 MB</small>
      </div>
      <div class="field"><div class="between"><label class="field-label" for="persona">人设</label>${btn("展开编辑", "expand-persona", { cls: "small" })}</div>
        ${area("persona", role.persona, 'rows="6" maxlength="2000" data-role="persona" class="persona-input"')}</div>
      ${field("声音", `<div class="inline-field"><select id="voice" data-role="voice"><option value="">选择音色</option>${voiceOptions}</select>${btn("试听音色", "try-voice")}</div>
        <div class="buttons" style="margin-top:8px">${btn(role.uploading ? "正在读取文件…" : customVoice ? "更换音色样本" : "上传音色样本", "pick-voice", { cls: "small", disabled: role.uploading })}</div>
        <input id="voice-file" type="file" accept=".wav,.mp3,.m4a,audio/wav,audio/mpeg,audio/mp4" hidden>
        <small class="hint">16-bit WAV / MP3 / M4A · 小于 10 MB · 最长 60 秒，建议 10～20 秒</small>
        ${customVoice ? '<small class="hint">试听播放原始样本。台词试播使用浏览器发音。</small>' : ""}`, "voice")}
    </div>`;
    const preview = `<div class="stage-wrap"><div class="stage">${reference ? image(reference.id, role.name || "直播参考图") :
      '<span class="stage-placeholder">上传参考图后可试播</span>'}</div></div>
      <div class="panel-body">
        <div class="grid-fields">
          ${field("测试台词", area("trial-speech", role.trialSpeech, 'maxlength="200" data-role="trialSpeech"'), "trial-speech")}
          ${field("测试动作", area("trial-action", role.trialAction, 'maxlength="500" data-role="trialAction"'), "trial-action")}
        </div>
        <div class="between"><small>台词与动作至少填写一项</small>${btn("开始试播", "trial", { disabled: !reference || role.uploading })}</div>
        <p id="trial-result" class="hint" role="status"></p>
      </div>`;
    return heading(role.recordId ? "编辑直播角色" : "新建直播角色") +
      `<div class="two">${panel("角色配置", config)}${panel("试播预览", preview)}</div>`;
  }

  function programsList(data, session) {
    const cards = data.programs.map(program => {
      const role = getRole(data, program.roleId);
      const total = program.segments.reduce((value, segment) => value + (getDuration(segment, data.assets) ?? 0), 0);
      const active = session?.program.id === program.id && session.phase !== "ended";
      return `<article class="tile panel">${image(roleReferenceId(role), role?.name || "节目")}
        <div class="between"><h2>${h(program.name)}</h2>${pill(active ? "场次进行中" : "可开播", active ? "good" : "")}</div>
        <small>${h(role?.name || "角色未配置")} · ${program.segments.length} 段 · 预计 ${clock(total)}</small>
        <div class="buttons">
          <a class="button" href="#program/${encodeURIComponent(program.id)}">节目编排</a>
          <a class="button primary" href="#director/${encodeURIComponent(program.id)}">${active ? "回到本场" : "准备开播"}</a>
        </div>
      </article>`;
    }).join("");
    return heading("节目管理", "创建节目，配置剧本、预制片段与互动策略。") +
      `<div class="tile-list">${cards || '<p class="empty">还没有节目</p>'}</div>`;
  }

  function libraryView(data, scope, kind) {
    const role = getRole(data, scope);
    const assets = data.assets.filter(asset => (asset.kind === "image" || asset.kind === "video") &&
      (kind === "all" || kind === asset.kind) &&
      (role ? asset.roleIds?.includes(role.id) : scope !== "public" || !asset.roleIds?.length));
    const options = data.roles.map(item => `<option value="${h(item.id)}"${selected(item.id === scope)}>${h(item.name)}</option>`).join("");
    const list = assets.map(asset => `<article class="asset-row library-asset">
      ${asset.kind === "image" ? image(asset.id, asset.name) : '<span class="file-badge">MP4</span>'}
      <div class="asset-text"><strong>${h(asset.name)}</strong>
        <small class="hint">${asset.kind === "image" ? "图片" : `视频 · ${clock(asset.duration)}`} · ${h(asset.roleIds?.length
          ? asset.roleIds.map(id => getRole(data, id)?.name).filter(Boolean).join("、") : "公共")}</small>
        ${asset.kind === "video" ? `<p class="hint">${h(asset.description || "待补充视频描述")}</p>` : ""}
      </div>
      <div class="buttons">${btn("预览", "library-preview", { id: asset.id, cls: "small" })}
        ${btn("编辑", "library-edit", { id: asset.id, cls: "small" })}
        ${btn("移除", "library-remove", { id: asset.id, cls: "small ghost" })}</div></article>`).join("");
    return heading("素材库", "管理公共和角色专用的图片、预制视频。") +
      `<section class="panel panel-body">
        <div class="grid-fields">
          ${field("适用范围", `<select id="library-role"><option value="all"${selected(scope === "all")}>全部素材</option>
            <option value="public"${selected(scope === "public")}>公共素材</option>${options}</select>`, "library-role")}
          ${field("素材类型", `<select id="library-kind"><option value="all"${selected(kind === "all")}>全部类型</option>
            <option value="image"${selected(kind === "image")}>图片</option><option value="video"${selected(kind === "video")}>视频</option></select>`, "library-kind")}
        </div>
        <div class="between spaced"><div class="buttons">
          ${btn("上传图片", "library-upload", { id: "image" })}
          ${btn("上传视频", "library-upload", { id: "video", cls: "primary" })}
        </div><small class="hint">9:16 · JPG / PNG 最大 10 MB · MP4 最大 80 MB</small></div>
        <div class="stack">${list || '<p class="empty">此筛选下暂无素材</p>'}</div>
      </section>`;
  }

  function timeline(program, index, assets) {
    let elapsed = 0;
    let known = true;
    const rows = program.segments.map((segment, i) => {
      const seconds = getDuration(segment, assets);
      const start = known && seconds !== undefined ? clock(elapsed) : "待确认";
      known &&= seconds !== undefined;
      elapsed += seconds ?? 0;
      return `<button type="button" draggable="true" class="segment-row${i === index ? " selected" : ""}"
        data-action="select-segment" data-id="${i}" aria-pressed="${i === index}">
        <span class="code-time segment-short">${start}</span>
        <span><strong>${h(segment.name || "未命名段落")}</strong>
          <small>${segment.type === "live" ? `${segment.scriptMode === "topic" ? "主题发挥" : `${segment.cues.length} 条定稿`}${segment.menuEnabled ? " · 已挂节目单" : ""}` : (segment.assetId ? "素材已就绪" : "待选择素材")}</small></span>
        ${pill(segmentLabels[segment.type], segment.type === "live" ? "purple" : "pending")}
        <span class="code-time segment-short">${seconds === undefined ? "—" : clock(seconds)}</span>
      </button>`;
    }).join("");
    const track = program.segments.map(segment => `<i class="${segment.type}" style="flex:${getDuration(segment, assets) ?? 0}"></i>`).join("");
    return `${rows ? `<div class="segment-list">${rows}</div>` : '<p class="empty">暂无段落，点击「添加段落」开始编排。</p>'}
      ${rows ? `<div class="panel-body"><div class="between"><small>预计时间轴</small><small class="code-time">${known ? clock(elapsed) : "未完成"}</small></div><div class="plan-track" aria-hidden="true">${track}</div></div>` : ""}`;
  }

  function cueRows(cues) {
    return cues.map((cue, index) => `<div class="cue-row">
      <div class="grid-fields">
        ${field("台词", area(`speech-${index}`, cue.speech, `maxlength="200" data-cue="${index}" data-part="speech" placeholder="角色实际说出的话"`), `speech-${index}`)}
        ${field("动作描述", area(`action-${index}`, cue.action, `maxlength="500" data-cue="${index}" data-part="action" placeholder="描述角色怎么动"`), `action-${index}`)}
      </div>
      <div class="buttons">
        ${btn("↑ 上移", "cue-up", { id: index, cls: "small", disabled: !index })}
        ${btn("↓ 下移", "cue-down", { id: index, cls: "small", disabled: index === cues.length - 1 })}
        ${btn("移除", "cue-remove", { id: index, cls: "small ghost" })}
      </div>
    </div>`).join("");
  }

  function segmentEditor(segment, index, count, assets, menus) {
    if (!segment) return '<div class="panel-body"><p class="muted">添加并选择一个段落。</p></div>';
    const name = field("段落名称", text("segment-name", segment.name, 'maxlength="40" data-segment="name"'), "segment-name");
    const clip = assets.find(asset => asset.id === segment.assetId);
    const media = `<div class="field"><span class="field-label">预制视频</span>
      <div class="asset-row"><div class="asset-text">${h(clip ? `${clip.name} · ${clock(clip.duration)}` : "尚未选择视频")}</div>${btn("预览", "preview-clip", { disabled: !clip })}</div>
      <div class="buttons" style="margin-top:8px">${btn("从素材库选择", "choose-clip")}</div>
      <small class="hint">只显示当前角色的预制视频。</small>
    </div>`;
    const live = `<div class="grid-fields narrow">${name}
        ${field("计划时长", text("duration", segment.duration, 'placeholder="MM:SS" data-segment="duration" class="code-time"'), "duration")}
      </div><p class="hint spaced">到达计划时长后，等本段台词与动作演完再切换。</p>
      ${field("剧本方式", `<select id="segment-script" data-segment="scriptMode">
        <option value="fixed">定稿演绎</option><option value="topic"${selected(segment.scriptMode === "topic")}>主题发挥</option>
      </select>`, "segment-script")}
      ${segment.scriptMode === "topic"
        ? field("主题描述", area("segment-topic", segment.topic, 'rows="5" maxlength="500" data-segment="topic" placeholder="告诉主播本段聊什么、可以往哪些方向发挥"'), "segment-topic")
        : `<div class="field"><span class="field-label">台词与动作</span>${cueRows(segment.cues)}${btn("＋ 添加台词与动作", "cue-add", { cls: "small" })}</div>`}
      <div class="field">
        <span class="field-label">全局互动设置</span>
        <label><input type="checkbox" data-segment="globalInteraction"${segment.globalInteraction ? " checked" : ""}> 使用全局互动</label>
      </div>
      <div class="field">
        <label><input type="checkbox" data-segment="menuEnabled"${segment.menuEnabled ? " checked" : ""}> 启用本段礼物节目单</label>
        ${segment.menuEnabled ? field("礼物节目单", `<div class="inline-field"><select id="segment-menu" data-segment="menuId">
          <option value="">选择节目单</option>${menus.map(menu => `<option value="${h(menu.id)}"${selected(menu.id === segment.menuId)}>${h(menu.name)}</option>`).join("")}
          </select>${btn("配置节目单", "program-tab", { id: "interaction" })}</div>`, "segment-menu") : ""}
        <small class="hint">${segment.globalInteraction ? (segment.menuEnabled ? "全局互动和节目单同时生效，节目单优先。" : "仅使用全局互动。") :
          (segment.menuEnabled ? "仅响应节目单中的互动。" : "完全不互动，按设定演绎。")}</small>
      </div>`;
    return `<div class="panel-body">${segment.type === "live" ? live : name + media}
      <div class="buttons">
        ${btn("上移", "segment-up", { disabled: index === 0 })}
        ${btn("下移", "segment-down", { disabled: index === count - 1 })}
        ${btn("删除段落", "remove-segment", { cls: "ghost" })}
      </div>
    </div>`;
  }

  function programEditor(program, index, data, tab, menuId) {
    const roleOptions = data.roles.map(role =>
      `<option value="${h(role.id)}"${selected(role.id === program.roleId)}>${h(role.name)}</option>`).join("");
    const segment = program.segments[index];
    const clips = roleVideos(data, program.roleId);
    return heading("节目编排", "编排实时演绎、转场和节目视频的播出顺序。") +
      `<section class="panel panel-body grid-fields spaced">
        ${field("节目名称", text("program-name", program.name, 'maxlength="40" data-program="name"'), "program-name")}
        ${field("直播角色", `<select id="program-role" data-program="roleId"><option value="">选择角色</option>${roleOptions}</select>`, "program-role")}
      </section>
      <div class="buttons spaced" aria-label="节目设置">
        ${btn("段落编排", "program-tab", { id:"timeline", cls: tab === "timeline" ? "primary" : "" })}
        ${btn("互动触发与节目单", "program-tab", { id:"interaction", cls: tab === "interaction" ? "primary" : "" })}
      </div>
      ${tab === "interaction" ? interactionEditor(program, menuId, clips) : `<div class="flow">
        ${panel("节目时间轴", `<p class="hint timeline-hint">拖动段落可调整播出顺序。</p><div id="timeline">${timeline(program, index, clips)}</div>`, btn("＋ 添加段落", "add-segment", { cls: "small" }))}
        ${panel("编辑段落", segmentEditor(segment, index, program.segments.length, clips, program.menus), segment ? pill(segmentLabels[segment.type]) : "")}
      </div>`}`;
  }

  function refreshTimeline(element, program, index, assets) {
    element.innerHTML = timeline(program, index, assets);
  }

  function ruleSummary(rule, readOnly) {
    if (rule.mode === "model") {
      const instruction = rule.instruction || (readOnly ? "按角色人设和当前段落生成回应" : "");
      return `<p class="rule-summary">${readOnly ? "<strong>回应提示</strong> · " : ""}${h(instruction)}</p>`;
    }
    if (rule.mode !== "fixed") return "";
    const parts = [["台词", rule.speech], ["动作", rule.action]].filter(([, value]) => value);
    if (readOnly) return parts.map(([label, value]) => `<p class="rule-summary"><strong>${label}</strong> · ${h(value)}</p>`).join("");
    return `<p class="rule-summary">${h(parts.map(([, value]) => value).join(" · "))}</p>`;
  }

  function ruleList(rules, assets, readOnly = false) {
    return rules.map((rule, index) => `<article class="rule-row">
      <div class="between"><strong>${eventTypes[rule.type]}${rule.match ? ` · ${h(rule.match)}` : ""}</strong>${pill(rule.enabled ? "已启用" : "已停用", rule.enabled ? "good" : "")}</div>
      ${rule.title ? `<small class="hint">${h(rule.title)}</small>` : ""}
      <p class="hint">${triggerUsesCount(rule.type) ? `礼物累计 ${h(rule.threshold)} 个 · ` : ""}间隔 ${h(rule.cooldown)} 秒 · ${rule.mode === "model" ? "模型自主回应" :
        rule.assetId ? (rule.mode === "fixed" && (rule.speech || rule.action) ? "指定台词／动作 + 预制视频" : "播放预制视频") : "指定台词／动作"}</p>
      ${rule.type === "gift" && rule.minGiftDiamonds != null ? `<small class="hint">单个礼物 ≥ ${h(rule.minGiftDiamonds)} 钻石</small>` : ""}
      ${rule.type === "entry" && rule.entryLevelAbove != null ? `<small class="hint">观众等级高于 ${h(rule.entryLevelAbove)} 级</small>` : ""}
      ${ruleSummary(rule, readOnly)}
      ${rule.assetId ? `<p class="hint">预制视频 · ${h(assets.find(asset => asset.id === rule.assetId)?.name ?? "待选择")}</p>` : ""}
      ${readOnly ? "" : `<div class="buttons">${btn("编辑", "edit-rule", { id: rule.id, cls: "small" })}${btn("上移", "rule-up", { id: rule.id, cls: "small", disabled: index === 0 })}${btn("移除", "remove-rule", { id: rule.id, cls: "small ghost" })}</div>`}
    </article>`).join("") || '<p class="hint spaced">还没有触发规则。</p>';
  }

  function interactionPolicyDetails(policy, assets) {
    return `<div class="policy-details">
      <p class="hint">全局规则按列表顺序匹配。段落节目单按节目编排执行。</p>
      <p class="hint"><strong>跳过的评论关键词</strong> · ${h(policy.skip?.trim() || "未设置")}</p>
      ${ruleList(policy.rules, assets, true)}
    </div>`;
  }

  function interactionEditor(program, menuId, assets) {
    const menu = program.menus.find(item => item.id === menuId);
    const global = `<div class="panel-body">
      <p class="hint spaced">按列表顺序匹配。评论可按关键词筛选，礼物可设数量与单个价值，进场可设观众等级。</p>
      <div class="grid-fields">
        ${field("互动策略名称", text("global-name", program.interaction.name, 'maxlength="40" data-interaction="name" placeholder="选填，默认使用节目名称"'), "global-name")}
        ${field("跳过的评论关键词", text("global-skip", program.interaction.skip, 'maxlength="200" data-interaction="skip" placeholder="例如：广告、刷屏"'), "global-skip")}
      </div>
      ${ruleList(program.interaction.rules, assets)}
    </div>`;
    const menus = `<div class="panel-body">
      <p class="hint spaced">匹配的互动优先触发节目单。需要在直播画面展示节目单时，请在直播伴侣制作和调整。</p>
      ${field("选择节目单", `<select id="menu-selector">${program.menus.length ? program.menus.map(item =>
        `<option value="${h(item.id)}"${selected(item.id === menuId)}>${h(item.name || "未命名节目单")}</option>`).join("") : '<option value="">暂无节目单</option>'}</select>`, "menu-selector")}
      ${menu ? `${field("节目单名称", text("menu-name", menu.name, 'maxlength="40" data-menu="name"'), "menu-name")}
        <div class="buttons">${btn("添加节目项", "add-menu-rule", { cls: "small primary" })}${btn("删除节目单", "remove-menu", { cls: "small ghost" })}</div>
        ${ruleList(menu.rules, assets)}` : ""}
    </div>`;
    return `<div class="flow interaction-flow">${panel("全局互动触发", global, `<div class="buttons">${btn("复用规则", "reuse-interaction", { cls: "small" })}${btn("添加触发", "add-rule", { cls: "small" })}</div>`)}
      ${panel("礼物节目单", menus, btn("新建节目单", "add-menu", { cls: "small" }))}</div>`;
  }

  function ruleEditor(rule, scope, assets) {
    const menu = scope === "menu";
    const types = menu ? ["gift", "like", "comment"] : Object.keys(eventTypes);
    const modes = { model: "模型自主回应", fixed: "指定台词／动作" };
    return `<div class="stack">
      <div class="grid-fields">
        ${field("互动事件", `<select id="rule-type">${types.map(type => `<option value="${type}"${selected(type === rule.type)}>${eventTypes[type]}</option>`).join("")}</select>`, "rule-type")}
        ${menu ? "" : field("回应方式", `<select id="rule-mode">${Object.entries(modes).map(([value, label]) => `<option value="${value}"${selected(value === rule.mode)}>${label}</option>`).join("")}</select>`, "rule-mode")}
      </div>
      ${scope === "menu" ? field("节目项名称", text("rule-title", rule.title, 'maxlength="14" placeholder="如比心、挥手、短片"'), "rule-title") : ""}
      <div id="rule-match-field">${field('<span id="rule-match-label">礼物名称或关键词</span>', text("rule-match", rule.match, 'maxlength="60"'), "rule-match")}</div>
      <div class="grid-fields">
        <div id="rule-threshold-field">${field("礼物数量门槛（个）", text("rule-threshold", rule.threshold ?? 1, 'type="number" min="1" max="100000" step="1"'), "rule-threshold")}<small class="hint">符合本规则的礼物累计达到此数量时触发，触发后重新计数。</small></div>
        ${field("触发间隔（秒）", text("rule-cooldown", rule.cooldown, 'type="number" min="0" max="3600" step="1"'), "rule-cooldown")}
      </div>
      ${menu ? "" : `<div id="rule-diamonds-field">
        ${field("单个礼物价值门槛（钻石）", text("rule-diamonds", rule.minGiftDiamonds, 'type="number" min="0" step="1" placeholder="选填"'), "rule-diamonds")}
        <small class="hint">留空不限价值。填写后，单个礼物达到该价值才计入数量门槛。</small>
      </div>
      <div id="rule-level-field">
        ${field("进场等级门槛", text("rule-level", rule.entryLevelAbove, 'type="number" min="0" step="1" placeholder="选填"'), "rule-level")}
        <small class="hint">留空不限等级。填写后，观众等级高于该值才触发。</small>
      </div>`}
      <div id="rule-model-fields">${field("回应提示", area("rule-instruction", rule.instruction, 'rows="3" maxlength="500"'), "rule-instruction")}</div>
      <div class="grid-fields" id="rule-fixed-fields">${field("回应台词", area("rule-speech", rule.mode === "clip" ? "" : rule.speech, 'maxlength="200"'), "rule-speech")}
        ${field("回应动作", area("rule-action", rule.mode === "clip" ? "" : rule.action, 'maxlength="500"'), "rule-action")}</div>
      ${menu ? field("预制视频（可选）", `<select id="rule-asset"><option value="">不绑定视频</option>${assets.map(asset =>
        `<option value="${h(asset.id)}"${selected(asset.id === rule.assetId)}>${h(asset.name)} · ${clock(asset.duration)}</option>`).join("")}</select>
        <small class="hint">${assets.length ? "同时设置台词或动作时，演完再播放视频。" : "先在当前角色的素材库上传视频。"}</small>`, "rule-asset") : ""}
      <label><input type="checkbox" id="rule-enabled"${rule.enabled ? " checked" : ""}> 启用规则</label>
    </div>`;
  }

  function directorView(program) {
    return heading(program.name) + `<ol class="live-steps" id="live-steps" aria-label="开播步骤"></ol>
      <div id="session-summary" class="buttons spaced"></div><div id="director-setup"></div>
      <div class="director" id="director-monitor" hidden>
        ${panel("节目预览", '<div class="stage-wrap"><div class="stage" id="director-stage"></div></div><div class="panel-body" id="preview-caption"></div>', '<span id="source-badge"></span>')}
        <div class="director-side">
          ${panel('<span id="control-title">播出进度</span>', '<div class="panel-body"><div id="progress"></div><div id="director-controls" class="buttons"></div></div>', '<span id="advance-badge"></span>')}
          <div id="live-timeline" hidden>
            ${panel("节目时间轴", '<div id="run-segments"></div>', '<span id="jump-control"></span>')}
          </div>
          <div id="live-direction" hidden>
            ${panel("导播指令", `<form id="live-direction-form" class="panel-body stack">
              <p class="hint" id="live-direction-hint" aria-live="polite"></p>
              ${field("给主播的调整指令", area("live-direction-text", "", 'rows="2" required maxlength="500" aria-describedby="live-direction-hint" placeholder="例如：把话题拉回周末计划。"'), "live-direction-text")}
              <div class="buttons"><button class="primary small" type="submit">应用指令</button>
                ${btn("清除当前指令", "clear-live-direction", { cls: "small", disabled: true })}</div>
              <p id="live-direction-status" class="hint direction-status" role="status"></p>
            </form>`)}
          </div>
        </div>
        <div id="interaction-monitor" hidden>
          ${panel("实时互动", `<div class="buttons filters">
            ${btn("全部", "filter", { id: "all", cls: "small" })}${Object.entries(eventTypes).map(([type, label]) => btn(label, "filter", { id: type, cls: "small" })).join("")}
          </div><div class="message-list" id="events" tabindex="0" aria-label="直播间互动消息"></div>`, '<div class="buttons" id="response-control"></div>')}
        </div>
      </div>`;
  }

  Object.assign(globalThis.PersonaFlowMvp, { btn, pill, heading, rolesList, roleEditor, programsList, programEditor, libraryView, ruleEditor, interactionPolicyDetails, refreshTimeline, directorView });
})();
