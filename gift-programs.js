"use strict";

PF.giftCatalog = {
  mango:[{id:"mango-light",name:"晚安灯"},{id:"mango-flowers",name:"舞台花束"}],
  bili:[{id:"bili-light",name:"晚安灯"},{id:"bili-flowers",name:"舞台花束"},{id:"bili-applause",name:"掌声"}],
  douyin:[{id:"douyin-heart",name:"小心心"},{id:"douyin-flowers",name:"舞台花束"}],
  wechat:[{id:"wechat-stars",name:"星光"},{id:"wechat-flowers",name:"舞台花束"}]
};
const giftActions = [{id:"nod",name:"点头致意",length:2},{id:"wave",name:"挥手致意",length:3}];
const giftPhases = {review:"待确认",queued:"排队",preloading:"预载",entering:"切入",playing:"播放中",returning:"回切",done:"已播完",cancelled:"已取消",failed:"未播出"};
const giftOpen = job => !["done","cancelled","failed"].includes(job.phase);
const giftSources = program => PF.interactionChannels(program).filter(channel => channel.output);
const giftOutputs = (room,program) => PF.outputChannels(program).filter(channel => room.live === "rehearsal" || PF.channelReady(channel));
const giftTarget = (reference,program) => {
  const [kind,id] = reference.split(":");
  const item = (kind === "clip" ? PF.roomClips(program) : giftActions).find(item => item.id === id);
  return item && {...item,kind};
};
const giftPolicy = (room,program) => PF.policy("礼物",room,program);

PF.giftRules = program => {
  if (program.giftRules) return program.giftRules;
  const demoRole = {p1:"jiaxin",p2:"ache"}[program.id];
  if (!demoRole || program.roleId !== demoRole) return [];
  const rules = program.id === "p1" ? [
    ["mango-light","action:nod"],["mango-flowers","clip:clip1"],["bili-light","action:nod"],["bili-flowers","clip:clip1"]
  ] : [["bili-applause","action:wave"],["bili-flowers","clip:clip2"],["douyin-heart","action:wave"],["douyin-flowers","clip:clip2"]];
  return rules.map(([id,reference]) => ({id,reference,minimum:1,on:true,review:false}));
};
PF.activeGift = room => room.giftJobs?.find(job => ["preloading","entering","playing","returning"].includes(job.phase));
PF.giftView = (channel,room) => {
  const job = PF.activeGift(room);
  if (!job || job.phase === "preloading" || (channel === "shared" ? job.mode !== "shared" : !job.targets.includes(channel))) return null;
  const phase = giftPhases[job.phase];
  return {kind:job.item.kind === "clip" ? "gift-clip" : "gift-action",label:"礼物节目 · " + phase,job,
    line:job.phase === "entering" ? "谢谢送来的礼物，接下来给大家表演一段。" : job.phase === "returning" && room.source === "realtime" ? "回来啦，我们接着聊。" : ""};
};

const giftReceipt = (room,job,phase,reason = "",now = Date.now()) => {
  Object.assign(job,{phase,reason,phaseAt:now});
  const event = room.events.find(event => event.id === job.eventId);
  if (event) event.distribution = {kind:"gift",summary:job.item.name + " · " + giftPhases[phase] + (reason ? " · " + reason : "")};
  PF.log((phase === "playing" ? "切入礼物节目" : "礼物节目 · " + giftPhases[phase]) + " · " + job.item.name,
    job.channel + " · " + job.who + (reason ? " · " + reason : ""),room);
};

PF.receiveGiftProgram = (event,room,program) => {
  if (!event.gift) return;
  const rule = PF.giftRules(program).find(rule => rule.id === event.gift.id && rule.on && event.gift.count >= rule.minimum);
  const item = rule && giftTarget(rule.reference,program);
  if (!item || giftPolicy(room,program) === "仅观察") return;
  const mode = PF.distributionMode(program);
  const channel = event.channel;
  const outputs = giftOutputs(room,program);
  const job = {id:"gift-" + PF.uid(),eventId:event.id,who:event.who,channel,mode,item,receivedAt:event.occurredAt,bridgeTimeout:event.gift.bridgeTimeout,
    giftLabel:PF.giftList(channel).find(gift => gift.id === event.gift.id)?.name + " ×" + event.gift.count,
    targets:mode === "shared" ? outputs.map(channel => channel.name) : [channel]};
  (room.giftJobs ??= []).push(job);
  event.status = "observed";
  event.giftJobId = job.id;
  if (!outputs.some(output => output.name === channel)) giftReceipt(room,job,"failed","礼物来源平台当前未就绪");
  else {
    const review = giftPolicy(room,program) === "导演确认" || rule.review;
    giftReceipt(room,job,review ? "review" : "queued",review ? "导播确认后进入队列" : "等待可用播出点");
  }
  return "礼物节目 · " + giftPhases[job.phase];
};

PF.stopGift = (room,reason) => {
  const job = PF.activeGift(room);
  if (!job) return;
  if (room.segmentAt && job.pausedAt) room.segmentAt += Date.now() - job.pausedAt;
  giftReceipt(room,job,"cancelled",reason);
};
PF.endGiftSession = (room,reason) => {
  PF.stopGift(room,reason);
  (room.giftJobs ?? []).filter(giftOpen).forEach(job => giftReceipt(room,job,"cancelled",reason));
};

PF.tickGift = (room,program,now) => {
  if (!PF.liveForDistribution(room) || !room.giftJobs?.length) return false;
  const ready = giftOutputs(room,program).map(channel => channel.name);
  const active = PF.activeGift(room);
  if (active && (active.mode !== PF.distributionMode(program) || !active.targets.every(channel => ready.includes(channel))
    || (active.mode === "shared" && ready.length !== active.targets.length))) {
    PF.stopGift(room,"播出出口或推流模式已变更");
    return true;
  }
  if (active) {
    if (now < active.nextAt) return false;
    if (active.phase === "preloading") {
      active.nextAt = now + 750;
      if (active.item.kind === "clip") active.bridge = PF.performanceBridge(room,active.item,active.bridgeTimeout);
      giftReceipt(room,active,"entering",active.bridge ? active.bridge.path + " · " + (active.bridge.fallback ? "生成超时" : "首帧已校验") + "（模拟）" : "等待句尾执行动作（模拟）",now);
    } else if (active.phase === "entering") {
      active.onAirAt = now;
      active.nextAt = now + active.item.length * 1000;
      giftReceipt(room,active,"playing",active.targets.join("、"),now);
    } else if (active.phase === "playing") {
      active.nextAt = now + 450;
      giftReceipt(room,active,"returning",room.source === "backup" ? "等待回到备播" : active.bridge?.leave ?? "动作结束，接回实时对话",now);
    } else {
      if (room.segmentAt) room.segmentAt += now - active.pausedAt;
      if (active.item.kind === "clip") PF.finishClipFollowups(room,active.item.id,active.targets);
      giftReceipt(room,active,"done",room.source === "backup" ? "实时画面待恢复，已回到备播" : "已回到实时画面",now);
    }
    return true;
  }
  const pending = room.giftJobs.filter(giftOpen);
  const expired = pending.filter(job => now - job.receivedAt >= 120_000 || job.mode !== PF.distributionMode(program)
    || !ready.includes(job.channel) || !PF.interactionChannels(program).some(channel => channel.name === job.channel));
  expired.forEach(job => giftReceipt(room,job,"cancelled",now - job.receivedAt >= 120_000 ? "超过示例等候时限" : "来源平台或推流模式已变更",now));
  const job = pending.find(job => job.phase === "queued");
  const input = giftPolicy(room,program);
  if (!job || room.source !== "realtime" || room.faulted || room.pk.on || room.split
    || PF.currentSegment(room,program)?.type !== "实时" || !["导演确认","按规则响应"].includes(input)) return expired.length > 0;
  if (input === "导演确认" && !job.approved) {
    giftReceipt(room,job,"review","当前段落要求导播确认",now);
    return true;
  }
  if (!job.targets.every(channel => ready.includes(channel)) || (job.mode === "shared" && ready.length !== job.targets.length)) {
    giftReceipt(room,job,"failed","播出出口已变更，请检查平台设置",now);
    return true;
  }
  job.pausedAt = now;
  job.nextAt = now + 700;
  giftReceipt(room,job,"preloading",job.item.kind === "clip" ? "预载才艺首帧（模拟）" : "准备同镜头动作（模拟）",now);
  return true;
};

PF.giftList = channel => PF.giftCatalog[PF.store.channels.find(item => item.name === channel)?.id] ?? [];

PF.giftBoard = (channel,view) => {
  const room = PF.state;
  const program = PF.program();
  const outputs = giftOutputs(room,program);
  if (!PF.liveForDistribution(room) || program.giftBoard === false || ["backup","pk","cutaway"].includes(view.kind)
    || !["导演确认","按规则响应"].includes(giftPolicy(room,program))) return "";
  const source = giftSources(program).find(item => outputs.includes(item) && (channel === "shared" || item.name === channel));
  if (!source) return "";
  const rows = PF.giftList(source.name).flatMap(gift => {
    const rule = PF.giftRules(program).find(rule => rule.id === gift.id && rule.on);
    const item = rule && giftTarget(rule.reference,program);
    return item ? [{gift,item,rule}] : [];
  });
  if (!rows.length) return "";
  return '<aside class="gift-board" aria-label="' + PF.escape(source.name) + '礼物节目单"><strong>礼物节目单</strong><small>' + PF.escape(source.name)
    + (channel === "shared" ? " · 示意" : "") + '</small><ul>' + rows.map(({gift,item,rule}) => '<li><span>'
      + PF.escape(gift.name + (rule.minimum > 1 ? " ×" + rule.minimum : "")) + '</span><span aria-hidden="true">→</span><b>'
      + PF.escape(item.kind === "clip" ? PF.clip(item.id).kind : item.name) + '</b>'
      + (rule.review || giftPolicy(room,program) === "导演确认" ? '<small>需确认</small>' : '') + '</li>').join("") + '</ul></aside>';
};

PF.giftFrame = (job,backup) => {
  if (job.item.kind === "action") return job.phase === "playing" ? '<div class="gift-action-cue"><span aria-hidden="true">✦</span><span>'
    + PF.escape(job.item.name) + '<small>同镜头动作 · 模拟</small></span></div>' : "";
  if (job.phase !== "playing") return PF.transitionFrame(job.phase,job.bridge ?? PF.performanceBridge(PF.state,job.item),job.item,job.phaseAt,backup);
  const progress = Math.min(100,Math.max(0,(Date.now() - (job.onAirAt ?? Date.now())) / (job.item.length * 10)));
  return '<div class="gift-performance">' + PF.previewClip(job.item,job.onAirAt)
    + '<div class="gift-performance-title"><small>演出镜头 · ' + (job.item.video ? '预制视频' : '模拟播放') + '</small><strong>' + PF.escape(job.item.name) + '</strong></div>'
    + '<progress id="gift-progress" aria-label="礼物节目播放进度" max="100" value="' + progress + '"></progress></div>';
};

const giftJobRow = job => {
  const data = 'data-id="' + PF.escape(job.id) + '"';
  const confirm = job.phase === "review" ? PF.button("确认排队","gift-approve","primary small",data) : "";
  const label = ["entering","playing","returning"].includes(job.phase) ? "中止并回切" : "取消";
  const cancel = giftOpen(job) ? PF.button(label,"gift-cancel","sub small",data) : "";
  const tone = {done:"green", review:"amber", failed:"red"}[job.phase] ?? (giftOpen(job) ? "highlight" : "");
  return '<article class="gift-job" data-gift-phase="' + job.phase + '"><div><b>' + PF.escape(job.item.name) + '</b><small>'
    + PF.escape([job.channel,job.who,job.giftLabel,job.mode === "shared" ? "公共流" : job.channel + "专属",job.reason].filter(Boolean).join(" · "))
    + '</small></div><div class="inline">' + PF.badge(giftPhases[job.phase],tone) + confirm + cancel + '</div></article>';
};

PF.giftPanel = () => {
  const room = PF.state;
  const jobs = room.giftJobs ?? [];
  const open = jobs.filter(giftOpen);
  const active = PF.activeGift(room);
  const recent = [active,...open.filter(job => job !== active),...jobs.filter(job => !giftOpen(job)).reverse()].filter(Boolean).slice(0,3);
  const canSample = PF.liveForDistribution(room) && giftSources(PF.program()).some(channel => PF.giftList(channel.name).length);
  return PF.panelTitle("礼物节目",'<div class="inline">' + (canSample && !PF.store.sampleTools ? PF.button("开启样例工具","sample-tools","text small") : "") + PF.button("模拟送礼","gift-sample","sub small",PF.no(canSample))
    + PF.button("节目单设置","gift-rules","sub small") + '</div>')
    + (recent.length ? '<div class="gift-queue">' + recent.map(giftJobRow).join("") + '</div>' : PF.empty("礼物命中节目单后，在这里查看待确认、排队和播出状态。"))
    + (jobs.length ? '<div class="section-actions">' + PF.button("查看全部 · " + jobs.length,"gift-history","text small") + '</div>' : "");
};

const giftSelect = (name,label,items,selected) => '<label>' + label + '<select name="' + name + '" required>'
  + items.map(item => '<option value="' + PF.escape(item.id) + '"' + (item.id === selected ? " selected" : "") + '>'
    + PF.escape(item.name) + '</option>').join("") + '</select></label>';
const giftCountField = (label,value) => '<label>' + label + '<input name="giftCount" type="number" min="1" max="999" value="' + value + '" required></label>';
PF.giftFields = channel => giftSelect("giftId","平台礼物",PF.giftList(channel)) + giftCountField("礼物数量",1);

const giftRulesDialog = () => {
  const program = PF.program();
  const rules = PF.giftRules(program);
  const platforms = giftSources(program);
  const rows = platforms.flatMap(channel => PF.giftList(channel.name).map(gift => {
    const rule = rules.find(item => item.id === gift.id);
    const item = rule && giftTarget(rule.reference,program);
    const summary = item && rule.on ? item.name + (rule.minimum > 1 ? " · ×" + rule.minimum + " 起" : "") + (rule.review ? " · 导播确认" : " · 自动排队") : "未启用";
    return '<article class="gift-job"><div><b>' + PF.escape(gift.name) + '</b><small>' + PF.escape(channel.name + " · " + summary) + '</small></div>'
      + PF.button("编辑","gift-rule","sub small",'data-id="' + PF.escape(gift.id) + '" aria-label="编辑' + PF.escape(channel.name + gift.name) + '"') + '</article>';
  }));
  const mode = PF.distributionMode(program);
  PF.dialog("礼物节目单",'<div class="callout">' + PF.badge(PF.distributionLabels[mode],"highlight") + '<p>'
    + (mode === "shared" ? "已启用的礼物节目在全部播出平台播放，公共口播会泛化感谢。" : "礼物节目只播到收到礼物的平台，其他平台继续原有节目。")
    + '</p></div>' + (rows.length ? PF.fields.check("showBoard","在观众画面显示当前平台的礼物节目单",program.giftBoard !== false)
      + '<div class="gift-queue">' + rows.join("") + '</div>' : PF.empty("请先在节目配置中选择支持互动读取和推流的渠道。")),rows.length ? "保存展示设置" : "",data => {
    program.giftBoard = data.has("showBoard");
    return "已保存节目单展示设置";
  });
};

Object.assign(PF.actions,{
  "gift-rules":giftRulesDialog,
  "gift-rule": id => {
    const program = PF.program();
    const channel = giftSources(program).find(channel => PF.giftList(channel.name).some(gift => gift.id === id));
    if (!channel) return "该平台已离开当前节目";
    const gift = PF.giftList(channel.name).find(gift => gift.id === id);
    const rules = PF.giftRules(program);
    const previous = rules.find(rule => rule.id === id);
    const previousValid = previous && giftTarget(previous.reference,program);
    const choices = [
      ...giftActions.map(item => ({id:"action:" + item.id,name:"同镜头动作 · " + item.name})),
      ...PF.roomClips(program).map(item => ({id:"clip:" + item.id,name:"预制才艺 · " + item.name}))
    ];
    PF.dialog("配置礼物节目",'<p>' + PF.escape(channel.name + " · " + gift.name) + '</p>'
      + giftSelect("reference","触发内容",choices,previousValid ? previous.reference : undefined)
      + giftCountField("单次送礼最少数量",previous?.minimum ?? 1)
      + PF.fields.check("on","启用这项节目",previous?.on ?? true)
      + PF.fields.check("review","先由导播确认",previous?.review ?? false),"保存礼物规则",data => {
      program.giftRules = [...rules.filter(rule => rule.id !== id),{id,reference:data.get("reference"),minimum:Number(data.get("giftCount")),on:data.has("on"),review:data.has("review")}];
      return "已保存「" + gift.name + "」规则";
    });
  },
  "gift-sample": () => {
    const room = PF.state;
    if (!PF.liveForDistribution(room)) return "进入彩排或直播后可模拟送礼";
    const channels = giftSources(PF.program()).map(channel => channel.name);
    if (!channels.length) return "当前没有可接收礼物的播出平台";
    const source = channels.includes(room.previewChannel) ? room.previewChannel : channels[0];
    PF.dialog("模拟送礼",PF.fields.select("channel","来源平台",channels,source)
      + '<div id="simulated-gift-fields" class="fields-grid">' + PF.giftFields(source) + '</div>'
      + PF.fields.text("who","观众昵称","晚归的朋友","","required maxlength=24")
      + PF.fields.check("bridgeTimeout","模拟过渡生成超时（预制才艺使用演出过门）",false),"送出模拟礼物",data => PF.injectGift(data));
    PF.dlg.querySelector('[name="channel"]').addEventListener("change",event => {
      PF.dlg.querySelector("#simulated-gift-fields").innerHTML = PF.giftFields(event.target.value);
    });
  },
  "gift-history": id => {
    const room = PF.state;
    const replay = id && room.replays.find(item => item.id === id);
    const key = PF.roomListKey(replay ? "gift-history-" + replay.id : "gift-history",room);
    PF.openListDialog(replay ? "归档礼物节目记录" : "本场礼物节目记录",() => PF.picker(key,"搜索平台、观众或节目",
      [...((replay ? replay.giftJobs : room.giftJobs) ?? [])].reverse(),job => [job.channel,job.who,job.giftLabel,job.item.name,giftPhases[job.phase]],giftJobRow));
  },
  "gift-approve": id => {
    const room = PF.state;
    const job = room.giftJobs?.find(job => job.id === id && job.phase === "review");
    if (!job || !PF.liveForDistribution(room)) return "当前任务已变更";
    job.approved = true;
    giftReceipt(room,job,"queued","导播已确认，等待可用播出点");
    if (PF.dlg.open) PF.refreshListDialog();
    PF.save();
    return "已加入礼物节目队列";
  },
  "gift-cancel": id => {
    const room = PF.state;
    const job = room.giftJobs?.find(job => job.id === id && giftOpen(job));
    if (!job) return "当前任务已变更";
    if (PF.activeGift(room) === job) PF.stopGift(room,"导播中止并回切");
    else giftReceipt(room,job,"cancelled","导播取消");
    if (PF.dlg.open) PF.refreshListDialog();
    PF.save();
    return "已取消礼物节目";
  }
});

PF.injectGift = data => {
  const channel = data.get("channel");
  const gift = PF.giftList(channel).find(gift => gift.id === data.get("giftId"));
  const count = Number(data.get("giftCount"));
  if (!gift || !Number.isInteger(count) || count < 1 || !PF.interactionChannels().some(item => item.name === channel)) {
    PF.toast("请选择已启用互动读取的平台、礼物和数量");
    return false;
  }
  return PF.receiveEvent({type:"礼物",channel,who:data.get("who").trim(),body:"送出" + gift.name + " × " + count,focus:true,
    gift:{id:gift.id,count,receiptId:"sample-" + PF.uid(),bridgeTimeout:data.has("bridgeTimeout")}});
};
