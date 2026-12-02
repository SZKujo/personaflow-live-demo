"use strict";

PF.actions = {};
PF.start = mode => {
  const s = PF.state;
  const p = PF.program();
  if (!p.segments.length) return "先为节目添加一个段落";
  if (mode === "live" && !PF.readyToBroadcast(p)) return "请先完成播出平台的连通性检查";
  s.live = mode;
  s.roleSnapshot = structuredClone(PF.libraryRole(p.roleId) ?? PF.store.roles[0]);
  s.source = "realtime";
  s.clipAt = null;
  s.elapsed = 0;
  s.faulted = false;
  s.startAt = Date.now();
  s.logs = [];
  s.events = [];
  s.giftJobs = [];
  s.clipBridge = null;
  s.samples = [];
  s.analyticsSelection = "current";
  s.memorySession = "current";
  s.summaryDraft = null;
  s.discussedTopics = [];
  s.topicCue = null;
  s.lastTopicAt = null;
  s.liveTopic = null;
  s.split = null;
  s.distributionDecision = null;
  s.previewChannel = "shared";
  s.selectedEvent = "";
  s.pageFilter = "全部";
  s.pk.on = false;
  PF.setSegment(p.segments[0]);
  PF.log(mode === "live" ? "开始模拟直播" : "进入本地彩排",mode === "live" ? p.channels.filter(name => PF.store.channels.find(c => c.name === name)?.output).join("、") : "直播输出保持待推流");
  PF.scanHotspots(s,p);
  return mode === "live" ? "模拟直播已开始" : "已进入彩排";
};
PF.setSegment = (segment,s = PF.state) => {
  if (!segment) return;
  PF.stopGift(s,"导演切换节目段落");
  PF.closeSplit(s,"导演切换节目段落");
  s.segment = segment.id;
  s.segmentAt = Date.now();
  if (segment.type === "预制") PF.playClip(segment.clip ?? "clip1",false,s);
  else {
    s.source = "realtime";
    s.clipAt = null;
    s.clipBridge = null;
    s.caption = segment.script || "等待导演输入台词。";
  }
  PF.log("进入「" + segment.name + "」",segment.type + "段落",s);
};
PF.playClip = (id,insert = true,s = PF.state) => {
  if (!PF.roomClips(PF.program(s.programId)).some(clip => clip.id === id)) return "当前直播间未配置这段素材";
  PF.stopGift(s,"导演插播其他片段");
  PF.closeSplit(s,"本场切入预制片段");
  if (s.pk.on) PF.finishPK(s);
  const now = Date.now();
  const bridge = PF.liveForDistribution(s) && s.source === "realtime" && !s.faulted;
  s.clipBridge = bridge ? {phase:"entering",plan:PF.performanceBridge(s,PF.clip(id)),startedAt:now} : null;
  s.source = "prerecorded";
  s.clip = id;
  s.clipAt = now + (bridge ? 550 : 0);
  s.clipInserted = insert;
  PF.log("切入「" + PF.clip(id).name + "」","预制素材 · 播完回切",s);
  return "已切入「" + PF.clip(id).name + "」";
};
PF.returnLive = (reason = "导演回切",s = PF.state) => {
  PF.stopGift(s,reason);
  PF.closeSplit(s,"导演切回公共画面");
  if (s.source === "prerecorded" && reason === "片段播放结束") {
    PF.finishClipFollowups(s,s.clip);
  }
  s.source = "realtime";
  s.clipAt = null;
  s.clipBridge = null;
  PF.log("切回实时画面",reason,s);
};
PF.finishPK = (s = PF.state) => {
  const p = s.pk;
  if (!p.on) return;
  p.on = false;
  const program = PF.program(s.programId);
  PF.log("PK 已结束",PF.role(program).name + " " + p.own + " : " + p.other + " " + p.opponent,s);
  if (p.distributed) {
    s.caption = "这一轮结束啦，我们接着刚才的节目。";
    if (s.segmentAt) s.segmentAt += Math.max(0,Math.min(Date.now(),p.ends) - p.startedAt);
    s.distributionDecision = {kind:"merged",summary:"站内 PK 已结束，所有平台接回公共流"};
    PF.log("已合回公共流","站内 PK 结束，各平台回到共同节目节点",s);
  }
  return "已结束 PK，回到节目画面";
};
PF.advance = (room = PF.state,program = PF.program(room.programId)) => {
  const index = program.segments.findIndex(part => part.id === PF.currentSegment(room,program)?.id) + 1;
  if (index >= program.segments.length) return "已到最后一个段落";
  if (room.pk.on) PF.finishPK(room);
  PF.setSegment(program.segments[index],room);
};

Object.assign(PF.actions,{
  "start-live": () => PF.preflightDialog(),
  "end-rehearsal": () => {
    const room = PF.state;
    if (room.live !== "rehearsal") return "当前未在彩排";
    PF.endGiftSession(room,"彩排已结束");
    PF.closeSplit(room,"结束彩排");
    if (room.pk.on) PF.finishPK(room);
    Object.assign(room,{live:"ready",source:"realtime",clipAt:null,clipBridge:null,startAt:null,elapsed:0,topicCue:null,events:[],samples:[],logs:[],giftJobs:[],selectedEvent:"",caption:"等待开播。",lastAction:"彩排已结束"});
    return "彩排已结束";
  },
  "end-live": () => PF.dialog("结束本场直播", '<p>确认后结束当前直播间的输出，并归档数据、回放、互动和高光候选。</p>', "确认收播", () => {
    const s = PF.state;
    if (s.live !== "live") return "当前直播已经结束";
    const startedAt = s.startAt;
    const seconds = Math.max(1, Math.floor(PF.elapsed()));
    PF.endGiftSession(s,"本场已收播");
    PF.closeSplit(s,"本场已收播");
    if (s.pk.on) PF.finishPK();
    s.elapsed = seconds;
    s.startAt = null;
    s.live = "ended";
    s.source = "realtime";
    s.clipAt = null;
    s.clipBridge = null;
    s.topicCue = null;
    PF.log("直播已结束","已归档执行记录");
    const id = "r" + PF.uid();
    const moments = s.logs.filter(log => ["AI 已自动回复","导播确认并接话","已执行接话","已开启话题","已分流","切入","PK","导演标记"].some(x => log.title.startsWith(x))).slice(0,4).map((log,i) => {
      const time = Math.min(seconds,PF.seconds(log.date));
      return {id:id + "-" + i, name:log.title, start:PF.time(Math.max(0,time - 8)), end:PF.time(Math.min(seconds,Math.max(1,time + 10))), reason:"本场执行记录 · " + log.detail, format:"竖屏 9:16", subtitle:true};
    });
    if (!moments.length) moments.push({id:id + "-0",name:"开场回看",start:"00:00",end:PF.time(Math.min(seconds,20)),reason:"节目时间线 · 开场段落",format:"横屏 16:9",subtitle:true});
    const name = PF.program().name + " · 本场回放";
    const report = PF.snapshotReport(s);
    const summary = PF.sessionMemory(s,PF.program(),report);
    PF.captureViewerHistory(s,startedAt);
    s.replays.unshift({id,name,startedAt,endedAt:Date.now(),duration:PF.time(seconds),image:PF.role().image,moments,report,summary,giftJobs:structuredClone(s.giftJobs ?? [])});
    s.analyticsSelection = id;
    s.memorySession = id;
    s.replayId = id;
    s.highlightId = moments[0].id;
    return "已收播，本场回放已归档";
  }),
  "new-program": () => PF.programDialog(),
  "edit-program": id => PF.programDialog(PF.program(id)),
  "open-program": id => PF.go("director",id),
  "rehearse": id => {
    if (PF.store.rooms[id].live === "live") return "当前直播间正在播出";
    PF.go("director",id);
    return PF.start("rehearsal");
  },
  "filter": id => { PF.state.pageFilter = id; PF.listState(PF.roomListKey("events")).page = 1; },
  "select-event": id => { PF.state.selectedEvent = id; },
  "preview-channel": id => { PF.state.previewChannel = id; },
  "demo-distribution": kind => {
    const room = PF.state;
    const channels = PF.interactionChannels().filter(channel => channel.output);
    const source = channels.find(channel => room.memory.some(entry => entry.channel === channel.name && entry.status === "可引用")) ?? channels[0];
    if (!source) return "请选择至少一个开启互动读取和推流的播出平台";
    if (!PF.liveForDistribution(room) || PF.currentSegment()?.type !== "实时") return "请在直播或彩排中进入实时互动段落";
    if (kind === "local" && PF.outputChannels().length < 2) return "演示分流需要至少两个已启用的播出平台";
    if (room.split || room.pk.on || PF.activeGift(room)) return "当前互动窗口结束后可以继续演示";
    const [who,body] = PF.distributionSample(kind,source.name);
    return PF.receiveEvent({type:"评论",channel:source.name,who,body,focus:true});
  },
  "merge-distribution": () => PF.closeSplit(PF.state,"导演提前回切",PF.state.split?.phase === "active")
    ? "已回到公共流" : undefined,
  "event": () => {
    const f = PF.fields;
    const room = PF.state;
    if (!PF.liveForDistribution(room)) return "进入彩排或直播后可接收互动";
    const channels = PF.interactionChannels().map(channel => channel.name);
    const eligibleTypes = channels.length ? PF.sources.slice(0,6) : PF.sources.slice(3,6);
    const selectedChannel = channels.includes(room.platformFilter) ? room.platformFilter : channels[0];
    const performer = PF.role().id === "ache";
    const samples = performer
      ? {daily:["快到家了","今天地铁特别挤，不过总算要到家了。"],complex:["晚班公交","能放我刚发给你的新歌原版吗？不确定有没有授权。"]}
      : {daily:["周五不加班","终于下班了，今天真的好累。"],complex:["柚子汽水","我能开麦讲讲分手的事吗？可能会提到他真名和单位。"]};
    PF.dialog("模拟互动事件",
      f.select("type","事件类型",eligibleTypes,eligibleTypes[0])
        + f.select("channel","来源平台",channels.length ? channels : ["节目现场"],selectedChannel ?? "节目现场")
        + '<div class="inline">' + PF.button("日常聊天","event-sample","sub small",'data-id="daily"') + PF.button("公共问答","event-sample","sub small",'data-id="public"') + PF.button("跨场续聊","event-sample","sub small",'data-id="local"') + PF.button("待确认案例","event-sample","sub small",'data-id="complex"') + '</div>'
        + f.text("who","观众昵称",samples.daily[0],"","required maxlength=24")
        + f.area("body","事件内容",samples.daily[1],"required") + '<div id="event-gift-fields" class="fields-grid" hidden></div>',
      "注入模拟事件",d => {
        const type = d.get("type");
        const inRoom = PF.platformEvents.includes(type);
        const channel = inRoom ? d.get("channel") : "节目现场";
        if (inRoom && !PF.interactionChannels().some(source => source.name === channel)) {
          PF.toast("该平台的互动读取未启用");
          return false;
        }
        return type === "礼物" ? PF.injectGift(d) : PF.receiveEvent({type,channel,who:d.get("who").trim(),body:d.get("body").trim(),focus:true});
      });
    const form = PF.dlg.querySelector("form");
    const type = form.elements.type;
    const source = form.elements.channel;
    const updateSource = () => {
      source.disabled = !PF.platformEvents.includes(type.value);
      source.closest("label").hidden = source.disabled;
      const giftFields = form.querySelector("#event-gift-fields");
      const isGift = type.value === "礼物";
      form.elements.body.disabled = isGift;
      form.elements.body.closest("label").hidden = isGift;
      giftFields.hidden = !isGift;
      giftFields.innerHTML = isGift ? PF.giftFields(source.value) : "";
    };
    type.addEventListener("change",updateSource);
    source.addEventListener("change",updateSource);
    updateSource();
    form.querySelectorAll('[data-action="event-sample"]').forEach(button => button.addEventListener("click",() => {
      if (channels.length) type.value = "评论";
      updateSource();
      const [who,body] = samples[button.dataset.id] ?? PF.distributionSample(button.dataset.id,source.value);
      form.elements.who.value = who;
      form.elements.body.value = body;
    }));
  },
  "adopt": () => {
    const event = PF.selectedInteraction();
    if (!PF.liveForDistribution(PF.state)) return "当前场次已结束";
    if (event?.status !== "review") return;
    if (["关闭","仅观察"].includes(PF.policy(event.type))) return "当前段落的输入设置不允许接话";
    return PF.deliverResponse(event);
  },
  "edit-advice": () => {
    const event = PF.selectedInteraction();
    if (event?.status !== "review") return;
    PF.dialog("调整接话",PF.fields.area("line","主播接话内容",event.response.line,"required"),"保存话术",d => {
      event.response.line = d.get("line").trim();
      return "已更新待确认话术";
    });
  },
  "dismiss": () => {
    const event = PF.selectedInteraction();
    if (event?.status !== "review") return;
    event.status = "dismissed";
    PF.log("已暂缓接话",event.response.name);
    return "建议已暂缓";
  },
  "prompt": () => {
    const f = PF.fields;
    PF.dialog("导播指令",f.area("line","要说的台词",PF.state.caption)
      + f.select("delivery","表达方式",["自然","轻松","热情","压低音量"],"自然")
      + f.select("camera","镜头",["中景","近景","全景"],PF.state.camera ?? "中景")
      + f.check("captions","展示字幕",PF.state.captions),
      "执行指令",d => {
        PF.closeSplit(PF.state,"导演执行公共播出指令");
        PF.state.caption = d.get("line").trim();
        PF.state.captions = d.has("captions");
        PF.state.camera = d.get("camera");
        PF.log("导演指令已执行",d.get("delivery") + " · " + d.get("camera"));
        return "台词与镜头已更新";
      });
  },
  "source": id => {
    if (id === "prerecorded") return PF.clipDialog();
    if (PF.state.pk.on) PF.finishPK();
    if (id === "realtime") PF.returnLive();
    else {
      PF.stopGift(PF.state,"导播切换到备播");
      PF.closeSplit(PF.state,"导演切换到备播");
      PF.state.source = "backup";
      PF.state.clipAt = null;
      PF.state.clipBridge = null;
      PF.log("切入备用画面","导演手动切换");
    }
    return id === "realtime" ? "已切回实时画面" : "已切入备用画面";
  },
  "choose-clip": () => PF.clipDialog("insert"),
  "mark-highlight": () => PF.dialog("标记当前高光", PF.fields.text("note","标记说明","值得回看的镜头","","required"),"保存标记",d => {
    PF.log("导演标记 · " + d.get("note").trim(), PF.currentSegment()?.name ?? "现场标记");
    return "该时点会进入本场高光候选";
  }),
  "play-clip": id => {
    PF.dlg.close();
    return PF.playClip(id);
  },
  "mute": () => { PF.state.muted = !PF.state.muted; return PF.state.muted ? "已静音" : "已解除静音"; },
  "fullscreen": () => {
    const view = document.getElementById("preview");
    if (document.fullscreenElement) document.exitFullscreen();
    else if (view?.requestFullscreen) view.requestFullscreen().catch(() => PF.toast("浏览器当前无法进入全屏"));
    return false;
  },
  "segment": id => {
    if (PF.state.pk.on) PF.finishPK();
    PF.setSegment(PF.program().segments.find(x => x.id === id));
  },
  "add-segment": () => PF.segmentDialog(),
  "edit-segment": () => PF.currentSegment() ? PF.segmentDialog(PF.currentSegment()) : "先添加一个段落",
  "next-segment": () => PF.advance(),
  "auto-segment": () => {
    const s = PF.state;
    s.auto = !s.auto;
    s.segmentAt = Date.now();
    return s.auto ? "将按段落时长自动推进" : "已切换为导播手动推进";
  },
  "policies": () => PF.policiesDialog(),
  "logs": () => {
    const room = PF.state;
    PF.openListDialog("执行记录",() => PF.picker(PF.roomListKey("logs",room),"搜索执行记录",room.logs,log => [log.title,log.detail,log.date],
      log => '<div class="log-row"><time>' + PF.escape(log.date) + '</time><span><b>' + PF.escape(log.title) + '</b><small>' + PF.escape(log.detail) + '</small></span></div>'));
  }
});

Object.assign(PF.actions,{
  "signal": () => {
    const s = PF.state;
    const signal = s.signals["直播指标"];
    const f = PF.fields;
    const totals = PF.reportTotals(PF.snapshotReport());
    const rule = PF.store.strategies.find(item => item.id === "pacing");
    const policy = PF.policy("直播指标");
    const active = PF.liveForDistribution(s) && ["导演确认","按规则响应"].includes(policy) && rule?.on && !["关闭","仅观察"].includes(rule.policy);
    const info = PF.audienceInsight(totals,PF.liveForDistribution(s));
    PF.dialog("直播数据建议",
      '<div class="callout"><div class="inline between"><b>' + PF.escape(signal.name) + '</b>' + PF.badge(policy,"highlight") + '</div><p>' + PF.escape(info) + '</p><small>来源 · 本场模拟采样与互动数据</small></div>'
        + '<dl class="metric-grid"><div><dt>当前在线</dt><dd>' + totals.online + '</dd></div><div><dt>本场评论</dt><dd>' + totals.comments + '</dd></div><div><dt>已回复互动</dt><dd>' + totals.replies + '</dd></div></dl>'
        + f.area("candidate","改写内容",signal.candidate,"required")
        + f.select("decision","处理方式",["采纳","仅记录建议","不适用"],"采纳")
        + f.select("segment","内容调整",["保持当前段落",...PF.program().segments.map(item => item.name)],"保持当前段落")
        + '<p class="muted">状态 · ' + PF.escape(signal.status) + (active ? "" : " · 当前执行方式仅允许留存") + '</p>',
      "确认处理",d => {
        const decision = d.get("decision");
        if (decision === "采纳" && !active) {
          PF.toast("请先启用直播指标输入与对应策略");
          return false;
        }
        signal.candidate = d.get("candidate").trim();
        signal.status = decision === "采纳" ? "已采纳" : decision === "不适用" ? "已筛除" : "已留存";
        if (decision === "采纳") {
          PF.closeSplit(s,"导演采纳新的公共播出建议");
          const segment = PF.program().segments.find(item => item.name === d.get("segment"));
          if (segment) PF.setSegment(segment);
          s.caption = signal.candidate;
        }
        PF.log("直播指标 · " + signal.status,signal.name);
        return "直播指标 · " + signal.status;
      });
  },
  "fault": () => {
    const s = PF.state;
    PF.closeSplit(s,"模拟生成异常，结束当前窗口");
    if (s.pk.on) PF.finishPK();
    const config = PF.store.strategies.find(x => x.id === "fallback");
    s.faulted = !s.faulted;
    if (s.faulted) {
      const gift = PF.activeGift(s);
      const finishingGift = gift?.item.kind === "clip" && ["playing","returning"].includes(gift.phase);
      if (!finishingGift) PF.stopGift(s,"实时生成异常，取消本次礼物节目");
      PF.log("模拟生成异常", "分发链路继续运行");
      if (finishingGift || (config?.on && config.policy === "按规则响应")) {
        s.source = "backup";
        s.clipAt = null;
        s.clipBridge = null;
        if (finishingGift) return "礼物节目继续播放，结束后接入备播";
        PF.log("故障后已切入备播", "模拟生成链路中断 · 保持推流");
        return "已切入备用画面，模拟推流仍在运行";
      }
      return "已记录异常，可手动切换备用画面";
    }
    PF.log("模拟生成已恢复","导播可手动切回实时画面");
    return "已模拟恢复，请按需切回实时画面";
  },
  "pk": () => {
    const s = PF.state;
    const f = PF.fields;
    if (!s.pk.on) {
      if (!PF.pkAvailable()) return "站内 PK 需要芒果站内推流。多平台同时播出时请选择智能推流。";
      return PF.dialog("发起站内 PK",f.text("opponent","对手角色",s.pk.opponent,"","required maxlength=14")
        + f.select("duration","倒计时",["30 秒","60 秒","120 秒"],"60 秒")
        + '<p class="muted">同一观众每局可投一票，结束后比分记录到本场执行日志。</p>',
        "开始 PK",d => {
          if (!PF.pkAvailable()) { PF.toast("当前播出设置已变更，请重新检查站内推流"); return false; }
          PF.stopGift(s,"站内 PK 接管互动窗口");
          PF.closeSplit(s,"站内 PK 接管互动窗口");
          if (s.source !== "realtime") PF.returnLive("进入 PK");
          const startedAt = Date.now();
          const distributed = PF.outputChannels().length > 1;
          Object.assign(s.pk,{on:true,opponent:d.get("opponent").trim(),own:0,other:0,startedAt,ends:startedAt+parseInt(d.get("duration"),10)*1000,last:"",voters:[],distributed});
          if (distributed) {
            s.previewChannel = "芒果站内";
            s.distributionDecision = {kind:"branch",summary:"芒果站内独立 PK，其他平台在这一环节播预制内容"};
            PF.log("已分流","芒果站内独立 PK，其他平台继续播预制内容");
          }
          PF.log("PK 已开始",s.pk.opponent);
          return "已发起站内 PK";
        });
    }
    PF.dialog("PK 控制", '<div class="callout"><div class="inline between"><b>' + PF.escape(PF.role().name) + ' ' + s.pk.own + ' : ' + s.pk.other + ' ' + PF.escape(s.pk.opponent) + '</b><span id="pk-dialog-clock">' + PF.time((s.pk.ends-Date.now())/1000) + '</span></div><p>' + PF.escape(s.pk.last || "等待投票") + '</p></div>'
        + f.text("voter","观众昵称","柚子汽水","","required maxlength=24") + f.select("team","支持角色",[PF.role().name,s.pk.opponent],PF.role().name)
        + '<div class="section-actions">' + PF.button("结束 PK","finish-pk","danger small") + '</div>',
      "模拟投票",d => {
        if (!s.pk.on) return "本局已结束";
        const name = d.get("voter").trim();
        if (s.pk.voters.includes(name)) { PF.toast("同一观众本局已投票"); return false; }
        s.pk.voters.push(name);
        const team = d.get("team");
        s.pk[team === PF.role().name ? "own" : "other"]++;
        s.pk.last = name + " 支持了 " + team;
        PF.log("收到 PK 投票",s.pk.last);
        return "投票已计入比分";
      });
  },
  "finish-pk": () => {
    if (PF.dlg.open) PF.dlg.close();
    return PF.finishPK();
  },
  "role": id => PF.roleDialog(PF.libraryRole(id)),
  "new-role": () => PF.roleDialog(),
  "test-role": id => {
    const role = PF.libraryRole(id);
    const picture = role.image ? '<img src="' + PF.escape(PF.roleImageURL(role.image)) + '" alt="角色设定图">' : '';
    PF.dialog("角色试播",'<div class="replay-stage">' + picture + '<span>你好，我是' + PF.escape(role.name) + '。</span></div><p class="muted">'
      + PF.escape([PF.avatarModels[role.avatarModel],PF.dialogueModels[role.dialogueModel],PF.roleVoiceLabel(role)].join(" · ")) + '</p>');
  },
  "asset-preview": id => {
    const c = PF.clip(id);
    const media = c.video ? '<video controls playsinline preload="metadata" poster="' + PF.escape(c.image) + '" src="'
      + PF.escape(c.video) + '" aria-label="' + PF.escape(c.name) + '"></video>'
      : PF.clipStill(c,"才艺片段预览") || '<b>' + PF.escape(c.name) + '</b>';
    PF.dialog(PF.escape(c.name),'<div class="asset-preview-media ' + (c.video || c.image ? "has-image" : "asset-2") + '">' + media
      + '</div><p class="muted">' + PF.escape(c.detail) + ' · ' + PF.time(Math.ceil(c.length)) + '</p>');
    const video = PF.dlg.querySelector("video");
    if (video) PF.dlg.addEventListener("close",() => video.pause(),{once:true});
  },
  "new-strategy": () => PF.strategyDialog(),
  "edit-strategy": id => PF.strategyDialog(PF.store.strategies.find(x => x.id === id)),
  "toggle-strategy": id => {
    const rule = PF.store.strategies.find(x => x.id === id);
    rule.on = !rule.on;
    if (rule.id === "trend") PF.initializeContent();
    return rule.on ? "策略已启用" : "策略已停用";
  },
  "channel": id => {
    const c = PF.store.channels.find(x => x.id === id);
    const f = PF.fields;
    PF.dialog(PF.escape(c.name) + " · 渠道权限",'<p class="muted">' + PF.escape(c.path) + '</p>' + f.check("read","启用互动读取",c.read)
      + f.check("output","启用直播推流",c.output) + f.check("write","授权账号回复",c.write),
      "保存权限",d => {
        const output = d.has("output");
        const lastLive = !output && c.output && PF.store.programs.some(program => PF.store.rooms[program.id].live === "live"
          && PF.outputChannels(program).length === 1 && program.channels.includes(c.name));
        if (lastLive) { PF.toast("这一路是某场直播的唯一输出。请先调整该场播出平台或收播。"); return false; }
        if (c.output !== output) Object.assign(c,{status:output ? "待测试" : "未配置",latency:"—"});
        Object.assign(c,{read:d.has("read"),output,write:d.has("write")});
        for (const program of PF.store.programs) {
          PF.syncSources(program);
          PF.reconcileDistribution(program);
        }
        return "渠道权限已保存";
      });
  },
  "test-channel": id => {
    const c = PF.store.channels.find(x => x.id === id);
    if (!c.read && !c.output && !c.write) return "先开启至少一项渠道权限";
    c.status = "正常";
    c.testedAt = Date.now();
    c.latency = c.output ? (id === "mango" ? "720 ms" : "1.2 s") : "—";
    return c.name + " · 连通性测试通过";
  },
  "add-memory": () => PF.memoryDialog(),
  "edit-memory": id => {
    const room = PF.state;
    const entry = room.memory.find(item => item.id === id);
    const viewer = entry && room.viewers.find(item => PF.followupItems(room,item).includes(entry));
    if (entry) PF.memoryDialog(entry,viewer);
  },
  "select-moment": id => { PF.state.highlightId = id; },
  "edit-moment": () => PF.momentDialog(),
  "review-preview": () => {
    const replay = PF.activeReplay(),moment = PF.activeMoment();
    if (moment) PF.reviewClip(replay,moment);
  },
  "export-moment": () => {
    const room = PF.state,replay = PF.activeReplay(),moment = PF.activeMoment();
    if (!moment || moment.exportStatus === "processing") return;
    PF.dialog("导出片段",'<div class="callout"><b>' + PF.escape(moment.name) + '</b><p>'
      + PF.escape(moment.start + " — " + moment.end + " · " + moment.format + " · " + (moment.subtitle ? "含字幕" : "纯画面")) + '</p></div>'
      + (PF.store.sampleTools ? PF.fields.check("fail","模拟导出失败",false) : ""),"确认导出",d => PF.queueExport(room,replay,moment,d.has("fail")));
  },
  "export-receipt": () => {
    const moment = PF.activeMoment();
    if (!moment?.exported) return;
    PF.dialog("导出结果",'<div class="callout"><b>' + PF.escape(moment.name) + '</b><p>' + PF.escape(moment.format)
      + '</p><small>' + PF.escape(moment.exportAt ? sessionStamp.format(moment.exportAt) : "历史导出记录")
      + '</small></div><p class="muted">当前为示例回执。视频文件就绪后可在此下载。</p>');
  },
  "select-viewer": id => { PF.state.viewerId = id; },
  "reply-rule": () => PF.dialog("账号回复规则",
    '<div class="callout"><b>公开回放 FAQ</b><p>观众询问公开回放位置时，使用统一答复。仍需观众许可与渠道账号写权限，人工接管时由运营回复。</p></div>'
      + PF.fields.check("auto","允许规则自动回复",Boolean(PF.state.replyAuto)),
    "保存回复规则", d => {
      PF.state.replyAuto = d.has("auto");
      PF.log("账号回复规则已更新",PF.state.replyAuto ? "公开回放 FAQ · 按规则响应" : "公开回放 FAQ · 人工审批");
      return "回复规则已保存";
    }),
  "incoming-reply": () => {
    const v = PF.activeViewer();
    const f = PF.fields;
    const channel = PF.store.channels.find(item => item.name === (v.channel ?? "芒果站内"));
    PF.dialog("模拟收到" + channel.name + "消息",f.select("type","消息分类",["公开回放 FAQ","具体承诺或专属权益"],"公开回放 FAQ")
      + f.area("body","观众消息","公开回放在哪里看？","required"),
      "接收模拟消息", d => {
        if (!channel.read) { PF.toast("请先开启该平台的互动读取"); return false; }
        const casual = d.get("type") === "公开回放 FAQ";
        const reply = casual ? "你好，已公开的回放可以在节目主页查看。" : "收到，我会请节目运营确认后回复你。";
        PF.addIncoming(v,d.get("body").trim());
        if (!v.consent) return "消息已记录，等待观众授权";
        if (v.mode === "人工接管") return "消息已交给人工处理";
        if (v.sendState === "sending") return "新消息已入会话，现有回复仍在等待回执";
        if (PF.state.replyAuto && casual && channel.write) {
          v.draft = reply;
          return PF.queueReply(PF.state,v,reply,"规则自动回复");
        }
        v.draft = reply;
        v.mode = "待审核";
        return "已进入待审回复";
      });
  },
  "suggest-reply": () => {
    const v = PF.activeViewer();
    if (!v.consent || v.mode === "人工接管" || v.sendState === "sending") return "当前会话暂不可生成草稿";
    const memory = PF.followupItems(PF.state,v).find(item => item.status === "可引用");
    v.draft = v.name + "，谢谢你来看直播！" + (memory ? "记得上次我们聊过，回放整理好后可以在节目页看看。" : "公开回放发布后，就能在节目主页看到。");
    v.mode = "待审核";
    return "新的回复草稿已生成";
  },
  "takeover": () => {
    const v = PF.activeViewer();
    if (v.sendState === "sending") return "请先等待当前发送回执";
    v.mode = v.mode === "人工接管" ? "待审核" : "人工接管";
    return v.mode === "人工接管" ? "当前会话已由人工接管" : "已交还 AI 草稿";
  },
  "send-reply": () => {
    const room = PF.state;
    const viewer = PF.activeViewer();
    if (!viewer) return;
    const reason = PF.replyBlock(viewer);
    if (reason) return reason;
    const line = viewer.draft.trim();
    if (!line) return "请填写回复草稿";
    PF.dialog("审批回复",'<div class="callout"><b>' + PF.escape(viewer.name + " · " + PF.viewerPlatform(viewer)) + '</b><p>' + PF.escape(line) + '</p></div>'
      + (PF.store.sampleTools ? PF.fields.check("fail","模拟渠道发送失败",false) : ""),"确认发送",d => {
      const result = PF.replyBlock(viewer);
      if (result) { PF.toast(result); return false; }
      return PF.queueReply(room,viewer,line,viewer.mode === "人工接管" ? "人工接管" : "审核回复",d.has("fail"));
    });
  },
  "reset": () => PF.dialog("重置演示",'<p>恢复四个示例直播间。本地操作记录会被清空。</p>',"重置",() => {
    PF.store = PF.seed();
    PF.listStates.clear();
    PF.initializeContent();
    PF.go("programs");
    return "已恢复四个示例直播间";
  }),
  "help": () => PF.dialog("操作指引",'<ol class="guide"><li><b>配置和彩排</b><p>在节目管理新建节目并选择模板。进入直播间彩排，开播前确认各路渠道就绪。样例操作可通过顶部「样例工具」展开。</p></li><li><b>互动与切流</b><p>节目配置可选公共流或智能推流。进入「下班声场」点击「演示分流」，在直播画面上方切换观众端预览，观察自动合流。</p></li><li><b>玩法与播后</b><p>发起站内 PK 并模拟投票。收播后进入回放与剪辑，剪选高光，在观众运营里审批回复。</p></li><li><b>隔场续聊</b><p>收播后在「数据复盘」查看归档数据。在「跨场记忆」查看场次总结或维护重点观众画像。</p></li></ol>'),
  "close": () => { PF.dlg.close(); return false; }
});

PF.actions["derive-strategy"] = () => PF.dialog("从样本归纳策略",'<div class="ops-list">' + Object.entries(PF.strategySamples).map(([key,sample]) =>
  '<article class="ops-item"><b>' + sample.sourceType + '</b><p>' + PF.escape(sample.evidence) + '</p><div class="actions">'
  + PF.button("生成策略草稿","draft-strategy","sub small",'data-id="' + key + '"') + '</div></article>').join("") + '</div>');
PF.actions["draft-strategy"] = id => PF.strategyDialog(null,PF.strategySamples[id]);

Object.assign(PF.actions,{
  "sample-tools": () => {
    PF.store.sampleTools = !PF.store.sampleTools;
    return PF.store.sampleTools ? "样例工具已开启" : "样例工具已收起";
  },
  "asset-tab": id => {
    PF.setListFilter("asset-library",id);
  },
  "list-page": id => {
    const split = id.lastIndexOf(":");
    const key = id.slice(0,split);
    PF.listState(key).page = Number(id.slice(split+1));
    if (PF.route === "director" && key === PF.roomListKey("events")) {
      PF.state.selectedEvent = "";
      const scroll = document.querySelector(".events");
      if (scroll) scroll.scrollTop = 0;
    }
    if (PF.dlg.open) {
      PF.refreshListDialog?.();
      return false;
    }
  },
  "review-events": () => {
    const room = PF.state;
    const key = PF.roomListKey("events",room);
    const review = PF.listState(key).filter !== "review";
    PF.setListQuery(key,"");
    PF.setListFilter(key,review ? "review" : "all");
    room.pageFilter = "全部";
    room.platformFilter = "all";
    room.selectedEvent = "";
  },
  "switch-room": () => PF.openListDialog("切换直播间",() => PF.picker("room-switch","搜索直播间或平台",PF.store.programs,
    program => [program.name,PF.role(program).name,program.channels],program => {
      const status = PF.status(PF.store.rooms[program.id]);
      return '<div class="ops-item"><div class="inline between"><b>' + PF.escape(program.name) + '</b>' + PF.badge(status)
        + PF.button("进入","pick-room","sub small",'data-id="' + program.id + '"') + '</div></div>';
    })),
  "pick-room": id => {
    if (!PF.store.rooms[id]) return;
    PF.dlg.close();
    PF.go(PF.route,id);
  },
  "choose-history": kind => {
    const room = PF.state;
    const items = kind === "replay" ? room.replays : [{id:"current",current:true},...room.replays];
    const key = PF.roomListKey("sessions-" + kind,room);
    const label = item => item.current ? "当前场次" : PF.sessionLabel(item,room);
    PF.openListDialog("选择场次",() => PF.picker(key,"搜索日期或直播标题",items,item => [label(item),item.name],
      item => '<div class="ops-item"><div class="inline between"><b>' + PF.escape(label(item)) + '</b>'
        + PF.button("选择","pick-history","sub small",'data-id="' + kind + ":" + item.id + '"') + '</div></div>'));
  },
  "pick-history": value => {
    const [kind,id] = value.split(":");
    PF.pickHistory(kind,id);
    PF.dlg.close();
  },
  "topic-matches": id => {
    const topic = PF.topicFind(id);
    if (!topic || topic.risk === "blocked" || topic.expiresAt <= Date.now()) return "话题当前不可分发";
    const rooms = PF.store.programs.filter(program => PF.topicMatch(topic,program).length);
    PF.openListDialog("匹配直播间",() => PF.picker("topic-rooms-" + id,"搜索直播间或角色",rooms,
      program => [program.name,PF.role(program).name],program => '<div class="ops-item"><div class="inline between"><b>' + PF.escape(program.name)
      + '</b><a class="btn sub small" href="' + PF.href("director",program.id) + '">打开导播</a></div></div>'));
  }
});
