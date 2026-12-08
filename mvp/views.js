(() => {
  "use strict";

  const { clock, getDuration, getRole, giftModeLabels, html: h, segmentLabels, voices } = globalThis.PersonaFlowMvp;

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

  function rolesList(data) {
    let cards = "";
    for (const role of data.roles) {
      const version = role.versions.at(-1);
      cards += `<article class="tile panel">${image(version.appearance, version.name)}
        <div class="between"><h2>${h(version.name)}</h2>${pill(`版本 ${version.number}`)}</div>
        <small>${h(voices.find(voice => voice.id === version.voice)?.name ?? "")}</small>
        <div class="buttons"><a class="button" href="#role/${encodeURIComponent(role.id)}">编辑</a></div>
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
    const voiceOptions = voices.map(voice => `<option value="${voice.id}"${selected(voice.id === role.voice)}>${voice.name} · 系统音色</option>`).join("");
    const state = role.appearance && !role.needsGeneration ? pill("示例形象已生成", "good") :
      pill(role.appearance ? "上一版形象 · 待重新生成" : "待生成", "pending");
    const config = `<div class="panel-body">
      ${field("角色名称", text("role-name", role.name, 'maxlength="30" data-role="name"'), "role-name")}
      <div class="field">
        <div class="between"><span class="field-label">角色设定图</span>${btn(role.uploading ? "正在读取图片…" : reference ? "更换图片" : "上传图片", "pick-image", { cls: "small", disabled: role.uploading })}</div>
        <input id="image-file" type="file" accept="image/jpeg,image/png" hidden>
        ${referenceRow}
        <div class="between"><small class="hint">一张 JPG / PNG，最大 10 MB</small>
          ${btn(role.appearance && !role.needsGeneration ? "重新生成" : "生成直播形象", "generate-appearance", { cls: "small", disabled: !reference || role.uploading })}
        </div>
      </div>
      ${field("人设", area("persona", role.persona, 'maxlength="2000" data-role="persona"'), "persona")}
      ${field("声音", `<div class="inline-field"><select id="voice" data-role="voice"><option value="">选择音色</option>${voiceOptions}</select>${btn("试听音色", "try-voice")}</div>`, "voice")}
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
          <small>${segment.type === "live" ? (segment.policy.comments || segment.policy.gifts ? "自主互动已开" : "按剧本演绎") : (segment.assetId ? "素材已就绪" : "待选择素材")}</small></span>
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

  function segmentEditor(segment, index, count, assets) {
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
      <div class="field"><span class="field-label">本段自主互动</span>
        <div class="between"><div class="buttons">
          <label><input type="checkbox" data-policy="comments"${segment.policy.comments ? " checked" : ""}> 评论</label>
          <label><input type="checkbox" data-policy="gifts"${segment.policy.gifts ? " checked" : ""}> 礼物</label>
        </div>${btn("编辑策略", "edit-policy", { cls: "small" })}</div>
        <small class="hint">礼物反馈形式 · ${giftModeLabels[segment.policy.giftMode]}</small>
      </div>`;
    return `<div class="panel-body">${segment.type === "live" ? live : name + media}
      <div class="buttons">
        ${btn("上移", "segment-up", { disabled: index === 0 })}
        ${btn("下移", "segment-down", { disabled: index === count - 1 })}
        ${btn("删除段落", "remove-segment", { cls: "ghost" })}
      </div>
    </div>`;
  }

  function programEditor(program, index, data) {
    const roleOptions = data.roles.flatMap(item => item.versions.slice().reverse()).map(role =>
      `<option value="${h(role.id)}"${selected(role.id === program.roleVersionId)}>${h(role.name)} · 版本 ${role.number}</option>`).join("");
    const segment = program.segments[index];
    return heading("节目编排", "编排实时演绎、转场和节目视频的播出顺序。") +
      `<section class="panel panel-body grid-fields spaced">
        ${field("节目名称", text("program-name", program.name, 'maxlength="40" data-program="name"'), "program-name")}
        ${field("直播角色", `<select id="program-role" data-program="roleVersionId"><option value="">选择角色</option>${roleOptions}</select>`, "program-role")}
      </section>
      <div class="flow">
        ${panel("节目时间轴", `<div id="timeline">${timeline(program, index, data.assets)}</div>`, btn("＋ 添加段落", "add-segment", { cls: "small" }))}
        ${panel("编辑段落", segmentEditor(segment, index, program.segments.length, data.assets), segment ? pill(segmentLabels[segment.type]) : "")}
      </div>`;
  }

  function refreshTimeline(element, program, index, assets) {
    element.innerHTML = timeline(program, index, assets);
  }

  function directorView(program) {
    return heading(program.name) + `<div id="session-summary" class="buttons spaced"></div>
      <div class="director">
        ${panel("节目预览", '<div class="stage-wrap"><div class="stage" id="director-stage"></div></div><div class="panel-body" id="preview-caption"></div>', '<span id="source-badge"></span>')}
        ${panel("播出进度", '<div class="panel-body"><div id="progress"></div><div id="director-controls" class="buttons spaced"></div><div id="run-segments"></div></div>', '<span id="advance-badge"></span>')}
        ${panel("评论与礼物", `<div class="buttons filters">
          ${btn("全部", "filter", { id: "all", cls: "small" })}${btn("评论", "filter", { id: "comment", cls: "small" })}${btn("礼物", "filter", { id: "gift", cls: "small" })}
        </div><div class="info-line" id="interaction-status"></div><div class="message-list" id="events"></div>
        <form id="test-event" class="event-form" hidden><label class="field-label" for="comment">测试评论</label>
          <input id="comment" name="comment" maxlength="200" placeholder="例如：今天加班有点累">
          <div class="buttons"><button type="submit" class="small">发送测试评论</button>${btn("送出小心心", "test-gift", { cls: "small" })}</div>
        </form>`, '<span id="response-control"></span>')}
      </div>`;
  }

  Object.assign(globalThis.PersonaFlowMvp, { btn, pill, heading, rolesList, roleEditor, programsList, programEditor, refreshTimeline, directorView });
})();
