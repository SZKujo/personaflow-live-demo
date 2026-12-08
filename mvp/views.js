(() => {
  "use strict";

  const { clock, eventTypes, getDuration, getRole, html: h, segmentLabels, voices } = globalThis.PersonaFlowMvp;

  const btn = (label, action, { id = "", cls = "", disabled = false } = {}) => `<button type="button"
    data-action="${action}"${id ? ` data-id="${h(id)}"` : ""}${cls ? ` class="${cls}"` : ""}${disabled ? " disabled" : ""}>${label}</button>`;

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

  function roleHistory(record, version, assets) {
    return `<div class="buttons spaced" aria-label="角色版本">${record.versions.slice().reverse().map(item =>
      btn(`版本 ${item.number}${item.id === version.id ? " · 当前查看" : ""}`, "select-role-version", { id: item.id, disabled: item.id === version.id })).join("")}</div>
      <div class="history-preview"><div class="stage">${image(version.appearance, version.name)}</div>
      <div class="stack"><h3>${h(version.name)}</h3><span class="hint">音色 · ${h(voiceName(version.voice, assets))}</span>
      <div class="field"><span class="field-label">人设</span><p class="persona-preview">${h(version.persona)}</p></div></div></div>`;
  }

  function rolesList(data) {
    let cards = "";
    for (const role of data.roles) {
      const version = role.versions.at(-1);
      cards += `<article class="tile panel">${image(version.appearance, version.name)}
        <div class="between"><h2>${h(version.name)}</h2>${pill(`版本 ${version.number}`)}</div>
        <small>${h(voiceName(version.voice, data.assets))}</small>
        <div class="buttons"><a class="button" href="#role/${encodeURIComponent(role.id)}">编辑</a>
          ${btn(`版本记录（${role.versions.length}）`, "role-history", { id: role.id })}</div>
      </article>`;
    }
    return heading("直播角色") + `<div class="tile-list">${cards || `<p class="empty">还没有角色</p>`}</div>`;
  }

  function roleEditor(role, assets) {
    const reference = assets.find(item => item.id === role.referenceId);
    const referenceRow = reference ? `<div class="asset-row">${image(reference.id, reference.name)}
      <div class="asset-text"><strong>${h(reference.name)}</strong></div>
      ${btn("移除", "remove-image", { cls: "ghost", disabled: role.uploading })}
    </div>` : '<p class="empty">上传一张清晰的单人设定图，用于生成直播形象。</p>';
    const customVoice = assets.find(item => item.id === role.customVoiceId && item.kind === "audio");
    const voiceOptions = voices.map(voice => `<option value="${voice.id}"${selected(voice.id === role.voice)}>${voice.name} · 系统音色</option>`).join("") +
      (customVoice ? `<option value="${h(customVoice.id)}"${selected(customVoice.id === role.voice)}>${h(customVoice.name)} · 自定义音色</option>` : "");
    const state = role.appearance && !role.needsGeneration ? pill("示例形象已生成", "good") :
      pill(role.appearance ? "上一版形象 · 待重新生成" : "待生成", "pending");
    const config = `<div class="panel-body">
      ${field("角色名称", text("role-name", role.name, 'maxlength="30" data-role="name"'), "role-name")}
      <div class="field">
        <div class="between"><span class="field-label">角色设定图</span>${btn(role.uploading ? "正在读取图片…" : reference ? "更换图片" : "上传图片", "pick-image", { cls: "small", disabled: role.uploading })}</div>
        <input id="image-file" type="file" accept="image/jpeg,image/png" hidden>
        ${referenceRow}
        <div class="between"><small class="hint">严格 9:16 · JPG / PNG · 最大 10 MB</small>
          ${btn(role.appearance && !role.needsGeneration ? "重新生成" : "生成直播形象", "generate-appearance", { cls: "small", disabled: !reference || role.uploading })}
        </div>
      </div>
      <div class="field"><div class="between"><label class="field-label" for="persona">人设</label>${btn("展开编辑", "expand-persona", { cls: "small" })}</div>
        ${area("persona", role.persona, 'rows="6" maxlength="2000" data-role="persona" class="persona-input"')}</div>
      ${field("声音", `<div class="inline-field"><select id="voice" data-role="voice"><option value="">选择音色</option>${voiceOptions}</select>${btn("试听音色", "try-voice")}</div>
        <div class="buttons" style="margin-top:8px">${btn(role.uploading ? "正在读取文件…" : customVoice ? "更换音色样本" : "上传音色样本", "pick-voice", { cls: "small", disabled: role.uploading })}</div>
        <input id="voice-file" type="file" accept=".wav,.mp3,.m4a,audio/wav,audio/mpeg,audio/mp4" hidden>
        <small class="hint">16-bit WAV / MP3 / M4A · 小于 10 MB · 最长 60 秒，建议 10～20 秒</small>
        ${customVoice ? '<small class="hint">试听播放原始样本。台词试播使用浏览器发音。</small>' : ""}`, "voice")}
    </div>`;
    const preview = `<div class="stage-wrap"><div class="stage">${image(role.appearance, role.name || "角色")}
      ${role.appearance ? "" : '<span class="stage-placeholder">形象待生成</span>'}</div></div>
      <div class="panel-body">
        <div class="grid-fields">
          ${field("测试台词", area("trial-speech", role.trialSpeech, 'maxlength="200" data-role="trialSpeech"'), "trial-speech")}
          ${field("测试动作", area("trial-action", role.trialAction, 'maxlength="500" data-role="trialAction"'), "trial-action")}
        </div>
        <div class="between"><small>台词与动作至少填写一项</small>${btn("开始试播", "trial", { disabled: !role.appearance || role.needsGeneration || role.uploading })}</div>
        <p id="trial-result" class="hint" role="status"></p>
      </div>`;
    return heading(role.recordId ? "编辑直播角色" : "新建直播角色", "用设定图生成直播形象，再配置人设与声音。") +
      `<div class="two">${panel("角色配置", config)}${panel("直播形象与试播", preview, state)}</div>`;
  }

  function programsList(data, session) {
    const cards = data.programs.map(program => {
      const role = getRole(data, program.roleVersionId);
      const total = program.segments.reduce((value, segment) => value + (getDuration(segment, data.assets) ?? 0), 0);
      const active = session?.program.id === program.id && session.phase !== "ended";
      return `<article class="tile panel">${image(role?.appearance, role?.name || "节目")}
        <div class="between"><h2>${h(program.name)}</h2>${pill(active ? "场次进行中" : "可彩排", active ? "good" : "")}</div>
        <small>${h(role?.name || "角色未配置")} · ${program.segments.length} 段 · 预计 ${clock(total)}</small>
        <div class="buttons">
          <a class="button" href="#program/${encodeURIComponent(program.id)}">节目编排</a>
          <a class="button primary" href="#director/${encodeURIComponent(program.id)}">进入导播台</a>
        </div>
      </article>`;
    }).join("");
    return heading("节目管理", "创建节目，配置剧本、预制片段与互动策略。") +
      `<div class="tile-list">${cards || '<p class="empty">还没有节目</p>'}</div>`;
  }

  function timeline(program, index, assets) {
    let elapsed = 0;
    let known = true;
    const rows = program.segments.map((segment, i) => {
      const seconds = getDuration(segment, assets);
      const start = known && seconds !== undefined ? clock(elapsed) : "待确认";
      known &&= seconds !== undefined;
      elapsed += seconds ?? 0;
      return `<button type="button" class="segment-row${i === index ? " selected" : ""}"
        data-action="select-segment" data-id="${i}" aria-pressed="${i === index}">
        <span class="code-time segment-short">${start}</span>
        <span><strong>${h(segment.name || "未命名段落")}</strong>
          <small>${segment.type === "live" ? `${segment.cues.length} 条剧本${segment.menuId ? " · 已挂节目单" : ""}` : (segment.assetId ? "素材已就绪" : "待选择素材")}</small></span>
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
      ${field("条目类型", `<select id="cue-type-${index}" data-cue="${index}" data-part="type">
        <option value="fixed">定稿演绎</option><option value="topic"${selected(cue.type === "topic")}>主题发挥</option></select>`, `cue-type-${index}`)}
      ${cue.type === "topic" ?
        field("本段话题", area(`topic-${index}`, cue.topic, `maxlength="500" data-cue="${index}" data-part="topic" placeholder="描述要聊的话题、希望追问的方向"`), `topic-${index}`) : `<div class="grid-fields">
        ${field("台词", area(`speech-${index}`, cue.speech, `maxlength="200" data-cue="${index}" data-part="speech" placeholder="角色实际说出的话"`), `speech-${index}`)}
        ${field("动作描述", area(`action-${index}`, cue.action, `maxlength="500" data-cue="${index}" data-part="action" placeholder="描述角色怎么动"`), `action-${index}`)}
      </div>`}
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
      <div class="buttons spaced" style="margin-top:8px">${btn("选择已有视频", "choose-clip")}${btn("上传视频", "pick-video")}</div>
      <input id="video-file" type="file" accept="video/mp4" hidden><small>MP4 · 9:16 · 最大 80 MB</small>
    </div>`;
    const live = `<div class="grid-fields narrow">${name}
        ${field("计划时长", text("duration", segment.duration, 'placeholder="MM:SS" data-segment="duration" class="code-time"'), "duration")}
      </div><p class="hint spaced">到达计划时长后，等本段台词与动作演完再切换。</p>
      <div class="field"><span class="field-label">剧本条目</span>${cueRows(segment.cues)}${btn("＋ 添加条目", "cue-add", { cls: "small" })}</div>
      ${field("本段礼物节目单", `<div class="inline-field"><select id="segment-menu" data-segment="menuId">
        <option value="">仅使用全局互动</option>${menus.map(menu => `<option value="${h(menu.id)}"${selected(menu.id === segment.menuId)}>${h(menu.name)}</option>`).join("")}
        </select>${btn("配置节目单", "program-tab", { id: "interaction" })}</div>`, "segment-menu")}`;
    return `<div class="panel-body">${segment.type === "live" ? live : name + media}
      <div class="buttons">
        ${btn("上移", "segment-up", { disabled: index === 0 })}
        ${btn("下移", "segment-down", { disabled: index === count - 1 })}
        ${btn("删除段落", "remove-segment", { cls: "ghost" })}
      </div>
    </div>`;
  }

  function programEditor(program, index, data, tab, menuId) {
    const roleOptions = data.roles.flatMap(item => item.versions.slice().reverse()).map(role =>
      `<option value="${h(role.id)}"${selected(role.id === program.roleVersionId)}>${h(role.name)} · 版本 ${role.number}</option>`).join("");
    const segment = program.segments[index];
    return heading("节目编排", "编排实时演绎、转场和节目视频的播出顺序。") +
      `<section class="panel panel-body grid-fields spaced">
        ${field("节目名称", text("program-name", program.name, 'maxlength="40" data-program="name"'), "program-name")}
        ${field("直播角色", `<select id="program-role" data-program="roleVersionId"><option value="">选择角色</option>${roleOptions}</select>`, "program-role")}
      </section>
      <div class="buttons spaced" aria-label="节目设置">
        ${btn("段落编排", "program-tab", { id:"timeline", cls: tab === "timeline" ? "primary" : "" })}
        ${btn("互动触发与节目单", "program-tab", { id:"interaction", cls: tab === "interaction" ? "primary" : "" })}
      </div>
      ${tab === "interaction" ? interactionEditor(program, menuId, data.assets) : `<div class="flow">
        ${panel("节目时间轴", `<div id="timeline">${timeline(program, index, data.assets)}</div>`, btn("＋ 添加段落", "add-segment", { cls: "small" }))}
        ${panel("编辑段落", segmentEditor(segment, index, program.segments.length, data.assets, program.menus), segment ? pill(segmentLabels[segment.type]) : "")}
      </div>`}`;
  }

  function refreshTimeline(element, program, index, assets) {
    element.innerHTML = timeline(program, index, assets);
  }

  function ruleList(rules, assets) {
    return rules.map((rule, index) => `<article class="rule-row">
      <div class="between"><strong>${eventTypes[rule.type]}${rule.match ? ` · ${h(rule.match)}` : ""}</strong>${pill(rule.enabled ? "已启用" : "已停用", rule.enabled ? "good" : "")}</div>
      <p class="hint">门槛 ${h(rule.threshold)} · 间隔 ${h(rule.cooldown)} 秒 · ${{ model: "模型自主回应", fixed: "指定台词／动作", clip: "播放预制节目" }[rule.mode]}</p>
      <p class="rule-summary">${h(rule.mode === "model" ? rule.instruction : rule.mode === "fixed" ? [rule.speech, rule.action].filter(Boolean).join(" · ") :
        assets.find(asset => asset.id === rule.assetId)?.name)}</p>
      <div class="buttons">${btn("编辑", "edit-rule", { id: rule.id, cls: "small" })}${btn("上移", "rule-up", { id: rule.id, cls: "small", disabled: index === 0 })}${btn("移除", "remove-rule", { id: rule.id, cls: "small ghost" })}</div>
    </article>`).join("") || '<p class="hint spaced">还没有触发规则。</p>';
  }

  function interactionEditor(program, menuId, assets) {
    const menu = program.menus.find(item => item.id === menuId);
    const global = `<div class="panel-body">
      <p class="hint spaced">规则在节目所有实时演绎段落生效。按列表顺序匹配，数量按本场累计。</p>
      <div class="grid-fields">
        ${field("全局回应风格", area("global-style", program.interaction.style, 'rows="2" maxlength="500" data-interaction="style"'), "global-style")}
        ${field("跳过的评论关键词", text("global-skip", program.interaction.skip, 'maxlength="200" data-interaction="skip" placeholder="例如：广告、刷屏"'), "global-skip")}
      </div>
      ${ruleList(program.interaction.rules, assets)}
    </div>`;
    const menus = `<div class="panel-body">
      <p class="hint spaced">在实时演绎段落挂载节目单后，匹配到的礼物或点赞走节目单，达到门槛且间隔已过才触发。</p>
      ${field("选择节目单", `<select id="menu-selector">${program.menus.length ? program.menus.map(item =>
        `<option value="${h(item.id)}"${selected(item.id === menuId)}>${h(item.name || "未命名节目单")}</option>`).join("") : '<option value="">暂无节目单</option>'}</select>`, "menu-selector")}
      ${menu ? `${field("节目单名称", text("menu-name", menu.name, 'maxlength="40" data-menu="name"'), "menu-name")}
        <label class="hint spaced"><input type="checkbox" data-menu="onStage"${menu.onStage ? " checked" : ""}> 段落播出时在画面显示前四项</label>
        <div class="buttons">${btn("添加节目项", "add-menu-rule", { cls: "small primary" })}${btn("删除节目单", "remove-menu", { cls: "small ghost" })}</div>
        ${ruleList(menu.rules, assets)}` : ""}
    </div>`;
    return `<div class="flow interaction-flow">${panel("全局互动触发", global, `<div class="buttons">${btn("复用规则", "reuse-interaction", { cls: "small" })}${btn("添加触发", "add-rule", { cls: "small" })}</div>`)}
      ${panel("礼物节目单", menus, btn("新建节目单", "add-menu", { cls: "small" }))}</div>`;
  }

  function ruleEditor(rule, scope, assets) {
    const types = scope === "menu" ? ["gift", "like"] : Object.keys(eventTypes);
    const modes = scope === "menu" ? { fixed: "指定台词／动作", clip: "播放预制节目" } : { model: "模型自主回应", fixed: "指定台词／动作" };
    return `<div class="stack">
      <div class="grid-fields">
        ${field("互动事件", `<select id="rule-type">${types.map(type => `<option value="${type}"${selected(type === rule.type)}>${eventTypes[type]}</option>`).join("")}</select>`, "rule-type")}
        ${field("回应方式", `<select id="rule-mode">${Object.entries(modes).map(([value, label]) => `<option value="${value}"${selected(value === rule.mode)}>${label}</option>`).join("")}</select>`, "rule-mode")}
      </div>
      ${scope === "menu" ? field("节目项名称", text("rule-title", rule.title, 'maxlength="14" placeholder="如比心、挥手、短片"'), "rule-title") : ""}
      <div id="rule-match-field">${field('<span id="rule-match-label">礼物名称或关键词</span>', text("rule-match", rule.match, 'maxlength="60"'), "rule-match")}</div>
      <div class="grid-fields">
        ${field("触发门槛", text("rule-threshold", rule.threshold, 'type="number" min="1" max="100000" step="1"'), "rule-threshold")}
        ${field("触发间隔（秒）", text("rule-cooldown", rule.cooldown, 'type="number" min="0" max="3600" step="1"'), "rule-cooldown")}
      </div>
      <div id="rule-model-fields">${field("回应提示", area("rule-instruction", rule.instruction, 'rows="3" maxlength="500"'), "rule-instruction")}</div>
      <div class="grid-fields" id="rule-fixed-fields">${field("回应台词", area("rule-speech", rule.speech, 'maxlength="200"'), "rule-speech")}
        ${field("回应动作", area("rule-action", rule.action, 'maxlength="500"'), "rule-action")}</div>
      <div id="rule-clip-fields">${field("节目视频", `<select id="rule-asset"><option value="">选择已上传的视频</option>${assets.filter(asset => asset.kind === "video").map(asset =>
        `<option value="${h(asset.id)}"${selected(asset.id === rule.assetId)}>${h(asset.name)} · ${clock(asset.duration)}</option>`).join("")}</select>`, "rule-asset")}</div>
      <label><input type="checkbox" id="rule-enabled"${rule.enabled ? " checked" : ""}> 启用规则</label>
    </div>`;
  }

  function directorView(program) {
    return heading(program.name) + `<div id="session-summary" class="buttons spaced"></div>
      <div class="director">
        ${panel("节目预览", '<div class="stage-wrap"><div class="stage" id="director-stage"></div></div><div class="panel-body" id="preview-caption"></div>', '<span id="source-badge"></span>')}
        ${panel("播出进度", '<div class="panel-body"><div id="progress"></div><div id="director-controls" class="buttons spaced"></div><div id="run-segments"></div></div>', '<span id="advance-badge"></span>')}
        ${panel("实时互动", `<div class="buttons filters">
          ${btn("全部", "filter", { id: "all", cls: "small" })}${Object.entries(eventTypes).map(([type, label]) => btn(label, "filter", { id: type, cls: "small" })).join("")}
        </div><div class="info-line" id="interaction-status"></div><div class="message-list" id="events"></div>
        <form id="test-event" class="event-form" hidden>
          ${field("模拟互动", `<select id="test-type">${["comment", "gift", "like", "follow", "entry"].map(type => `<option value="${type}">${eventTypes[type]}</option>`).join("")}</select>`, "test-type")}
          ${field("测试评论", text("comment", "", 'maxlength="200" placeholder="例如：今天加班有点累"'), "comment")}
          <div id="test-gift-field" hidden>${field("礼物名称", text("test-gift-name", "小星星", 'maxlength="60"'), "test-gift-name")}</div>
          <div id="test-quantity-field" hidden>${field("数量", text("test-quantity", 1, 'type="number" min="1" max="100000"'), "test-quantity")}</div>
          <div class="buttons"><button type="submit" class="small">发送测试互动</button></div>
        </form>`, '<span id="response-control"></span>')}
      </div>`;
  }

  Object.assign(globalThis.PersonaFlowMvp, { btn, pill, heading, rolesList, roleEditor, roleHistory, programsList, programEditor, ruleEditor, refreshTimeline, directorView });
})();
