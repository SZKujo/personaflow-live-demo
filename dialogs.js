"use strict";

PF.dlg = document.getElementById("modal");
PF.fields = {
  text: (name, label, value = "", placeholder = "", extra = "") => '<label>' + label + '<input name="' + name + '" value="' + PF.escape(value) + '" placeholder="' + PF.escape(placeholder) + '" ' + extra + '></label>',
  area: (name, label, value = "", extra = "") => '<label>' + label + '<textarea name="' + name + '" rows="3" ' + extra + '>' + PF.escape(value) + '</textarea></label>',
  select: (name, label, options, value) => '<label>' + label + '<select name="' + name + '">' + PF.options(options, value) + '</select></label>',
  check: (name, label, checked) => '<label class="check"><input type="checkbox" name="' + name + '"' + (checked ? " checked" : "") + '><span>' + label + '</span></label>'
};
PF.dialog = (title, body, submitLabel = "", onSubmit) => {
  PF.dlg.innerHTML = '<div class="modal-head"><h2 id="modal-title">' + title + '</h2>' + PF.button("关闭","close","icon-button small") + '</div>'
    + '<form class="modal-form"><div class="modal-body">' + body + '<p class="form-notice" role="status" hidden></p></div>'
    + (submitLabel ? '<div class="modal-actions">' + PF.button("取消","close","sub") + '<button class="btn primary" type="submit">' + submitLabel + '</button></div>' : "")
    + '</form>';
  PF.dlg.querySelector("form").onsubmit = async event => {
    event.preventDefault();
    if (!onSubmit) return;
    const blank = [...event.currentTarget.querySelectorAll(":is(input,textarea)[required]:not(:disabled)")].find(input => !input.value.trim());
    if (blank) {
      blank.focus();
      PF.toast("请填写必填内容");
      return;
    }
    const form = event.currentTarget;
    let result = onSubmit(new FormData(form));
    if (result instanceof Promise) {
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      try { result = await result; }
      finally { submit.disabled = false; }
      if (!form.isConnected || !PF.dlg.open) return;
    }
    if (result === false) return;
    if (PF.dlg.open) PF.dlg.close();
    PF.render();
    if (typeof result === "string") PF.toast(result);
  };
  if (!PF.dlg.open) PF.dlg.showModal();
};

PF.programDialog = (p = null) => {
  const f = PF.fields;
  const live = p && PF.store.rooms[p.id].live === "live";
  PF.dialog(p ? "编辑节目配置" : "新建节目",
    f.text("name","节目名称",p?.name,"例如：周五晚安电台","required maxlength=48")
    + f.text("mainTopic","本场主线话题",p?.mainTopic,"例如：下班后，怎么从工作的情绪里走出来？","maxlength=120")
    + '<p class="muted">主线供主播在本场接话时参考。各段要聊的内容可在节目时间线里编排。</p>'
    + '<label>直播角色<select name="role"' + PF.no(!live) + '>' + PF.store.roles.map(role => '<option value="' + role.id + '"' + (p?.roleId === role.id ? " selected" : "") + '>' + PF.escape(role.name) + '</option>').join("") + '</select></label>'
    + (live ? '<p class="muted">当前直播使用已开播的角色。收播后可调整。修改播出平台与推流模式会作用于当前直播。</p>' : "")
    + f.text("note","项目备注",p?.note,"用于工作台识别")
    + '<fieldset class="distribution-options"><legend>推流模式</legend>'
    + Object.entries(PF.distributionLabels).map(([mode,label]) => '<label class="check"><input type="radio" name="distribution" value="' + mode + '"' + (PF.distributionMode(p ?? {}) === mode ? " checked" : "") + '><span><b>' + label + '</b><small>' + (mode === "shared" ? "各平台从头到尾共用一条节目流，适合宣发和才艺。" : "按需单独接话，其他平台播预制过门，到共同回归点再合流。") + '</small></span></label>').join("")
    + '</fieldset>'
    + '<fieldset><legend>播出平台</legend>' + PF.store.channels.map(c => f.check(c.id,PF.escape(c.name),p ? p.channels.includes(c.name) : c.id === "mango")).join("") + '</fieldset>'
    + '<p class="muted">开启互动读取的播出平台会出现在导播台的实时互动中。</p>'
    + (!p ? f.select("template","时间线模板",["直播互动模板","剧本演绎模板","空白节目"],"直播互动模板") : ""),
    "保存配置", d => {
      const target = p ?? {id: "p" + PF.uid(), policies: [...PF.defaultPolicies], overrides: {}};
      const channels = PF.store.channels.filter(c => d.has(c.id)).map(c => c.name);
      if (live && !PF.outputChannels({channels}).length) {
        PF.toast("直播中需保留至少一路已启用的推流平台。可先收播再移除全部平台。");
        return false;
      }
      target.name = d.get("name").trim();
      target.mainTopic = d.get("mainTopic").trim();
      const roleId = live ? target.roleId : d.get("role");
      if (target.roleId !== roleId || !target.clipIds) target.clipIds = PF.roomClips({roleId}).map(clip => clip.id);
      target.roleId = roleId;
      target.note = d.get("note").trim();
      target.distribution = d.get("distribution") === "smart" ? "smart" : "shared";
      target.channels = channels;
      if (!p) {
        const template = d.get("template");
        target.segments = template === "空白节目" ? [] : structuredClone(PF.baseSegments);
        if (template === "剧本演绎模板") {
          target.segments[1] = {...target.segments[1], name: "剧情演绎", type: "剧本", script: "晚归的人推开门，发现桌上留了一张纸条。"};
          target.policies.fill("关闭");
        }
        PF.store.programs.push(target);
        PF.store.rooms[target.id] = PF.newRoom(target.id);
        PF.setListQuery("programs","");
        PF.setListFilter("programs","all");
        PF.listState("programs").page = Math.ceil(PF.store.programs.length / 12);
      }
      PF.syncRoomClips(target,PF.store.rooms[target.id]);
      PF.syncSources(target);
      PF.reconcileDistribution(target);
      PF.scanHotspots(PF.store.rooms[target.id],target);
      return "已保存「" + target.name + "」";
    });
};

PF.segmentDialog = (segment = null) => {
  const f = PF.fields;
  const clips = PF.roomClips();
  PF.dialog(segment ? "编辑当前段落" : "添加段落",
    f.text("name","段落名称",segment?.name,"例如：节目组临时连线","required maxlength=40")
    + f.select("kind","段落类型",clips.length ? ["剧本","实时","预制"] : ["剧本","实时"],segment?.type ?? "实时")
    + '<label>时长（秒）<input type="number" name="length" min="1" max="3600" required value="' + (segment?.length ?? 30) + '"></label>'
    + f.area("line","台词 / 导播提示",segment?.script)
    + (clips.length ? f.select("clip","本房预制素材",clips.map(c => c.name),clips.find(c => c.id === segment?.clip)?.name) : ""),
    "保存段落", d => {
      const part = segment ?? {id: "s" + PF.uid()};
      Object.assign(part,{name: d.get("name").trim(), type: d.get("kind"), length: Number(d.get("length")), script: d.get("line").trim(), clip: clips.find(c => c.name === d.get("clip"))?.id ?? null});
      if (!segment) PF.program().segments.push(part);
      PF.log(segment ? "已更新「" + part.name + "」段落" : "已插入「" + part.name + "」段落", part.type + " · " + PF.time(part.length));
      return "段落已保存";
    });
};

PF.policiesDialog = () => {
  const f = PF.fields;
  const p = PF.program();
  const segment = PF.currentSegment();
  const existing = Boolean(segment && p.overrides[segment.id]);
  const scopes = segment ? ["节目默认","当前段落","当前段落恢复继承"] : ["节目默认"];
  PF.dialog("配置互动输入",
    f.select("scope","生效范围",scopes,existing ? "当前段落" : "节目默认")
    + '<div id="policy-fields"></div>',
    "保存输入设置", d => {
      if (d.get("scope") === "当前段落恢复继承") delete p.overrides[segment.id];
      else {
        const choices = PF.sources.map((name, i) => d.get("in-" + i));
        if (d.get("scope") === "当前段落") p.overrides[segment.id] = choices;
        else p.policies = choices;
      }
      PF.log("已更新感知输入", d.get("scope"));
      PF.scanHotspots(PF.state,p);
      return "互动输入已更新";
    });
  const form = PF.dlg.querySelector("form");
  const update = () => {
    const scope = form.elements.scope.value;
    form.querySelector("#policy-fields").innerHTML = scope.includes("恢复") ? '<p class="muted">保存后，「' + PF.escape(segment.name) + '」使用节目默认配置。</p>'
      : '<div class="fields-grid">' + PF.sources.map((name,i) => f.select("in-" + i,name,PF.policies,scope === "当前段落" ? PF.policy(name) : p.policies[i])).join("") + '</div>';
  };
  form.elements.scope.addEventListener("change",update);
  update();
};

PF.strategyDialog = (strategy = null,suggestion = null) => {
  const f = PF.fields;
  const draft = strategy ?? suggestion;
  PF.dialog(strategy ? "编辑策略" : "添加策略",
    f.text("name","策略名称",draft?.name,"","required maxlength=50") + f.select("group","策略类别",["话术","场控","热点"],draft?.group ?? "话术")
    + f.select("sourceType","策略来源",["运营录入","平台规则","优质直播间归纳","场控经验"],draft?.sourceType ?? PF.strategySource(strategy)[0])
    + f.text("evidence","归纳依据",draft?.evidence ?? PF.strategySource(strategy)[1],"例如：模拟样本的回放片段","maxlength=150")
    + f.text("trigger","触发条件",draft?.trigger,"","required") + f.area("response","执行动作",draft?.response,"required")
    + f.select("policy","执行方式",PF.policies,draft?.policy ?? "导演确认") + f.check("on","启用策略",draft?.on ?? true),
    "保存策略", d => {
      const target = strategy ?? {id: "x" + PF.uid()};
      Object.assign(target,{group:d.get("group"),name:d.get("name").trim(),sourceType:d.get("sourceType"),evidence:d.get("evidence").trim(),trigger:d.get("trigger").trim(),response:d.get("response").trim(),policy:d.get("policy"),on:d.has("on")});
      if (!strategy) PF.store.strategies.push(target);
      if (target.id === "trend") PF.initializeContent();
      return "策略已保存";
    });
};

PF.memoryDialog = (m = null,viewer = null) => {
  const f = PF.fields;
  const platforms = [...new Set([...PF.program().channels,...(m?.channel ? [m.channel] : [])])];
  const options = (name,label,values,selected) => '<label>' + label + '<select name="' + name + '">' + values.map(([value,text]) =>
    '<option value="' + value + '"' + (value === selected ? " selected" : "") + '>' + text + '</option>').join("") + '</select></label>';
  PF.dialog(viewer ? (m ? "编辑跟进事项" : "添加跟进事项") : m ? "编辑跨场记忆" : "添加跨场记忆",
    f.text("title","标题",m?.title,"","required maxlength=60") + (viewer
      ? options("kind","事项类型",[["观众互动","下次留意"],["待兑现事项","主播承诺"]],m?.kind ?? "观众互动")
      : f.select("kind","记忆类型",["节目事实","观众互动","待兑现事项"],m?.kind ?? "节目事实"))
    + (viewer ? '<p class="muted">' + PF.escape(viewer.name + " · " + PF.viewerPlatform(viewer)) + '</p>'
      : f.text("person","适用对象",m?.person ?? "节目","","required") + f.select("platform","来源平台",["未指定",...platforms],m?.channel ?? (platforms.length === 1 ? platforms[0] : "未指定")))
    + f.area("body","记忆内容",m?.body,"required")
    + (viewer ? options("status","处理状态",[["可引用","待跟进"],["待审阅","待确认"],["已兑现","已完成"],["已停用","已忽略"]],m?.status ?? "可引用")
      : f.select("status","引用状态",["可引用","待审阅","已兑现","已停用"],m?.status ?? "待审阅")),
    "保存记忆", d => {
      const entry = m ?? {id:"m" + PF.uid(),from:sessionStamp.format(Date.now()),createdAt:Date.now()};
      const platform = viewer ? PF.viewerPlatform(viewer) : d.get("platform");
      if (entry.body !== d.get("body").trim()) delete entry.line;
      Object.assign(entry,{kind:d.get("kind"),title:d.get("title").trim(),person:viewer?.name ?? d.get("person").trim(),body:d.get("body").trim(),status:d.get("status")});
      entry.channel = platform === "未指定" ? null : platform;
      if (viewer) {
        entry.viewerId = viewer.id;
        entry.followupKey = PF.followupKey(entry.kind,entry.clip,entry.title);
        entry.completedAt = entry.status === "已兑现" ? entry.completedAt ?? Date.now() : null;
      }
      if (!m) PF.state.memory.unshift(entry);
      return "记忆已保存";
    });
};

PF.clipDialog = (intent = "source") => {
  const clips = PF.roomClips();
  PF.dialog(intent === "insert" ? "插播本房预制片段" : "切换到本房预制片段",
    clips.length ? '<div class="library">' + clips.map(c => '<div class="library-row">' + PF.clipThumb(c) + '<div><b>' + PF.escape(c.name) + '</b><small>' + PF.escape(c.detail) + ' · ' + PF.time(Math.ceil(c.length)) + '</small></div>' + PF.button("切入","play-clip","primary small",'data-id="' + c.id + '"') + '</div>').join("") + '</div><p class="muted">系统自动衔接当前镜头与才艺首帧，播完后接回聊天。</p>' : PF.empty("当前直播间暂无预制片段。"));
};

PF.seconds = time => {
  const parts = time.split(":").map(Number);
  return parts[0] * 60 + parts[1];
};
PF.activeReplay = () => PF.state.replays.find(x => x.id === PF.state.replayId) ?? PF.state.replays[0];
PF.activeMoment = () => {
  const r = PF.activeReplay();
  return r.moments.find(x => x.id === PF.state.highlightId) ?? r.moments[0];
};
PF.activeViewer = () => PF.state.viewers.find(x => x.id === PF.state.viewerId);

PF.momentDialog = () => {
  const f = PF.fields;
  const m = PF.activeMoment();
  PF.dialog("编辑高光片段",f.text("name","片段名称",m.name,"","required")
    + '<div class="fields-grid">' + f.text("start","入点（分:秒）",m.start,"00:00",'required pattern="[0-9]{1,3}:[0-5][0-9]"') + f.text("end","出点（分:秒）",m.end,"00:00",'required pattern="[0-9]{1,3}:[0-5][0-9]"') + '</div>'
    + f.select("format","画幅",["竖屏 9:16","横屏 16:9","方形 1:1"],m.format) + f.check("subtitle","保留字幕",m.subtitle),
    "保存片段", d => {
      const start = PF.seconds(d.get("start"));
      const end = PF.seconds(d.get("end"));
      if (end <= start || end > PF.seconds(PF.activeReplay().duration)) {
        PF.toast("请让出点晚于入点，并落在回放时长内");
        return false;
      }
      Object.assign(m,{name:d.get("name").trim(),start:PF.time(start),end:PF.time(end),format:d.get("format"),subtitle:d.has("subtitle")});
      m.exported = false;
      m.exportStatus = null;
      return "编辑已保存";
    });
};
