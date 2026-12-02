"use strict";

PF.director = () => {
  const s = PF.state;
  const p = PF.program();
  const segment = PF.currentSegment();
  const running = s.live === "live";
  const status = PF.status(s);
  const liveAction = running ? PF.button("收播","end-live","danger") : PF.button("开播检查","start-live","primary");
  return PF.header("直播导播台", PF.escape(p.name) + ' <span class="middle-dot">·</span> ' + PF.escape(segment?.name ?? "待编排"),
    PF.button("节目配置","edit-program","sub",'data-id="' + p.id + '"') + (s.live === "rehearsal" ? PF.button("结束彩排","end-rehearsal","sub") : "") + liveAction)
    + '<div class="director-grid"><section class="panel preview-panel">' + PF.panelTitle("直播画面", '<div class="inline">' + PF.previewPicker() + PF.badge(status, running ? "red" : "highlight") + '<span class="mono muted" id="live-clock">' + PF.time(PF.elapsed()) + '</span></div>')
    + PF.preview(status) + PF.distributionControls() + PF.sourceBar() + '</section>'
    + '<section class="panel interaction-panel">' + PF.interactions() + '</section>'
    + '<section class="panel timeline-panel">' + PF.timeline() + '</section>'
    + '<section class="panel routes-panel">' + PF.routeSummary() + '</section>'
    + '<section class="panel gift-panel">' + PF.giftPanel() + '</section>'
    + '<section class="panel hotspot-panel">' + PF.recommendationsPanel() + '</section>'
    + '<section class="panel analytics-mini">' + PF.analyticsPreview() + '</section>'
    + '<section class="panel inputs-panel">' + PF.inputs() + '</section>'
    + '<section class="panel logs-panel">' + PF.logs() + '</section></div>';
};

PF.previewPicker = () => {
  const selected = PF.state.previewChannel ?? "shared";
  return '<select id="preview-platform" aria-label="预览播出平台"><option value="shared">公共流预览</option>'
    + PF.outputChannels().map(channel => '<option value="' + PF.escape(channel.name) + '"' + (selected === channel.name ? " selected" : "") + '>' + PF.escape(channel.name) + '观众端</option>').join("")
    + '</select>';
};

PF.preview = status => {
  const s = PF.state;
  const channel = s.previewChannel ?? "shared";
  const view = PF.routeView(channel);
  const backup = '<div class="media-card backup"><span>PersonaFlow</span><strong>直播稍后回来</strong><small>备播画面 · 正在等待导播回切</small></div>';
  const camera = {"近景":"camera-close","全景":"camera-wide"}[s.camera] ?? "";
  const role = PF.role();
  let frame = '<img class="host-shot ' + (view.kind === "branch" ? "camera-close" : camera) + '" src="' + PF.escape(PF.roleImageURL(role.image)) + '" alt="' + PF.escape(role.name) + '的 AI 直播画面">';
  if (view.kind === "prerecorded") {
    const clip = PF.clip();
    const bridge = s.clipBridge;
    if (bridge && bridge.phase !== "playing") frame += PF.transitionFrame(bridge.phase,bridge.plan,clip,bridge.startedAt);
    else frame = '<div class="media-card prerecorded">' + PF.previewClip(clip,s.clipAt) + '<div class="clip-caption"><span>' + PF.escape(clip.kind)
      + (clip.video ? ' · 预制视频' : ' · 模拟播放') + '</span><strong>' + PF.escape(clip.name) + '</strong><small><b id="clip-clock">'
      + PF.time((Date.now() - s.clipAt) / 1000) + '</b> / ' + PF.time(Math.ceil(clip.length)) + '</small><div class="media-progress"><i id="clip-progress"></i></div></div></div>';
  }
  if (view.kind === "backup") frame = backup;
  if (view.job) {
    if (s.source === "backup") frame = backup;
    frame += PF.giftFrame(view.job,s.source === "backup");
  }
  if (view.kind === "cutaway") {
    frame = '<div class="media-card prerecorded">' + PF.previewClip(view.clip,view.startedAt,true) + '<div class="clip-caption"><span>预制过门</span><strong>' + PF.escape(view.clip.name) + '</strong><small>下一段继续公共节目</small></div></div>';
  }
  if (view.kind === "pk") {
    const opponentRole = PF.store.roles.find(item => item.name === s.pk.opponent);
    frame = '<div class="pk-stage"><div><img src="' + PF.escape(PF.roleImageURL(role.image)) + '" alt=""><span>' + PF.escape(role.name) + '</span></div><div class="opponent">' + (opponentRole ? '<img src="' + PF.escape(PF.roleImageURL(opponentRole.image)) + '" alt="">' : '<strong>' + PF.escape(s.pk.opponent.slice(0,1)) + '</strong>') + '<span>' + PF.escape(s.pk.opponent) + '</span></div><i>PK</i></div>';
  }
  const subtitle = s.captions && view.line ? '<p class="caption">' + PF.escape(view.line) + '</p>' : "";
  const audience = channel === "shared" ? "" : channel + " · ";
  return '<div class="preview" id="preview" data-feed="' + view.kind + '"' + (view.job ? ' data-gift-phase="' + view.job.phase + '"' : '') + '>' + frame
    + '<div class="media-tags"><span class="' + (status === "直播中" ? "on-air" : "") + '"><i></i>' + status + '</span><span>' + PF.escape(audience + view.label) + '</span></div>'
    + PF.giftBoard(channel,view) + subtitle + '<div class="media-tools">' + PF.button(s.muted ? "开启监听" : "监听静音","mute","on-dark",'aria-pressed="' + s.muted + '"') + PF.button("全屏","fullscreen","on-dark") + '</div></div>';
};

PF.distributionControls = () => {
  const s = PF.state;
  const smart = PF.distributionMode(PF.program()) === "smart";
  const outputs = PF.outputChannels().length;
  const split = s.split;
  const gift = PF.activeGift(s);
  const ready = PF.liveForDistribution(s) && PF.currentSegment()?.type === "实时";
  const busy = split || s.pk.on || gift;
  const last = s.distributionDecision;
  const pkSplit = s.pk.on && s.pk.distributed;
  const phase = split?.phase ?? (pkSplit ? "active" : last?.kind === "merged" ? "merged" : "shared");
  const badge = {preparing:"等待切点",active:"分流中",merged:"已合流"}[phase];
  const summary = split ? split.channel + (split.phase === "preparing" ? "将在句尾切入专属接话" : "播专属接话，其他平台播预制过门")
    : pkSplit ? "芒果站内独立 PK，其他平台播预制内容"
    : gift ? (gift.mode === "shared" ? "公共流礼物节目" : gift.channel + "播放礼物节目，其他平台继续原节目")
    : phase === "merged" ? last.summary
    : outputs ? outputs + " 个平台共用一条节目流" : "在节目配置中添加播出平台";
  const timer = split ? '<span class="split-timer">' + (split.phase === "preparing" ? "切出" : "合流") + ' <b id="split-clock">' + PF.time(Math.ceil(((split.phase === "preparing" ? split.cutAt : split.endAt) - Date.now()) / 1000)) + '</b></span>' : "";
  const buttons = split ? PF.button("回到公共流","merge-distribution","sub small")
    : PF.button("模拟公共问答","demo-distribution","sub small",'data-id="public"' + PF.no(ready && !busy && outputs))
      + (smart ? PF.button("演示分流","demo-distribution","primary small",'data-id="local"' + PF.no(ready && !busy && outputs > 1)) : "");
  return '<div class="distribution-strip ' + (busy ? "in-progress" : "") + '" data-state="' + phase + '"><div class="distribution-text">' + PF.badge(PF.distributionLabels[smart ? "smart" : "shared"],smart ? "highlight" : "") + (badge ? PF.badge(badge,phase === "merged" ? "green" : phase === "preparing" ? "amber" : "highlight") : "") + '<span>' + PF.escape(summary) + '</span>' + timer + '</div><div class="inline">' + buttons + '</div></div>';
};

PF.sourceBar = () => {
  const s = PF.state;
  const selected = PF.giftView(s.previewChannel ?? "shared",s)?.kind === "gift-clip" ? "prerecorded" : s.source;
  const names = {realtime: "实时画面", prerecorded: "预制片段", backup: "备用画面"};
  return '<div class="source-bar"><div class="segmented" aria-label="画面源">'
    + Object.entries(names).map(([key, label]) => PF.button(label,"source",key === selected ? "selected" : "",'data-id="' + key + '" aria-pressed="' + (key === selected) + '"')).join("")
    + '</div><div class="inline">'
    + PF.button(s.pk.on ? "PK 控制" : "站内 PK", "pk", "sub small", PF.no(s.pk.on || PF.pkAvailable()))
    + PF.button("导播指令", "prompt", "sub small")
    + '</div></div>'
    + (s.pk.on ? '<div class="pk-score"><span>' + PF.escape(PF.role().name) + ' <b>' + s.pk.own + '</b></span><span id="pk-clock">' + PF.time((s.pk.ends - Date.now()) / 1000) + '</span><span><b>' + s.pk.other + '</b> ' + PF.escape(s.pk.opponent) + '</span></div>' : '');
};

PF.eventStatus = ({review:"待确认",scheduled:"待切出",auto:"AI 已回复",approved:"导播已确认",dismissed:"已暂缓",observed:"已记录"});

PF.interactions = () => {
  const s = PF.state;
  const page = PF.interactionPage();
  const key = page.key;
  const active = PF.selectedInteraction();
  const platforms = PF.interactionChannels();
  const reviewCount = s.events.filter(event => event.status === "review" && PF.eventVisible(event)).length;
  const filter = PF.listState(key).filter;
  const queue = PF.button(filter === "review" ? "查看全部" : "待确认 " + reviewCount,"review-events","sub small");
  return PF.panelTitle("实时互动",'<div class="inline">' + queue + PF.button("+ 模拟事件","event","sub small",PF.no(PF.liveForDistribution(s))) + '</div>')
    + PF.hotspotNotice()
    + '<div class="interaction-filters"><div class="filter-bar" aria-label="筛选互动类型">' + ["全部","评论","礼物","点赞"].map(type => PF.button(type,"filter",s.pageFilter === type ? "selected" : "",'data-id="' + type + '" aria-pressed="' + (s.pageFilter === type) + '"')).join("") + '</div><select id="choose-platform" aria-label="筛选互动平台"><option value="all">全部平台</option>' + platforms.map(c => '<option value="' + PF.escape(c.name) + '"' + (s.platformFilter === c.name ? " selected" : "") + '>' + PF.escape(c.name) + '</option>').join("") + '</select></div>'
    + '<div class="list-tools interaction-search">' + PF.searchField(key,"搜索昵称或互动内容") + '</div>'
    + (platforms.length ? "" : '<p class="source-notice">当前没有可读取互动的播出平台。</p>')
    + '<div class="events">' + (page.total ? page.items.map(event => '<button class="event ' + (active?.id === event.id ? "chosen" : "") + '" data-action="select-event" data-id="' + event.id + '" aria-pressed="' + (active?.id === event.id) + '"><span class="avatar ' + (event.type === "礼物" ? "warm" : "") + '">' + PF.escape(event.who.at(0)) + '</span><span class="event-copy"><b>' + PF.escape(event.who) + '</b><small>' + PF.escape(event.channel === "节目现场" ? event.type : event.channel) + '</small><span>' + PF.escape(event.body) + '</span></span><span class="event-meta"><time>' + event.time + '</time>' + (event.status === "observed" ? "" : PF.badge(PF.eventStatus[event.status],event.status === "review" ? "amber" : event.status === "auto" ? "green" : "")) + '</span></button>').join("") : PF.listEmpty(PF.listState(key).query || filter === "review","暂无匹配的互动")) + '</div>'
    + PF.pager(page) + (active && !page.items.includes(active) ? '<p class="source-notice">仍在查看先前选中的互动。</p>' : "") + PF.followupNotice(active)
    + PF.interactionDetail(active);
};

PF.interactionDetail = event => {
  const response = event?.response;
  const review = event?.status === "review";
  const memory = response?.memoryId && PF.state.memory.find(entry => entry.id === response.memoryId);
  const title = event?.giftJobId ? "礼物节目" : {auto:"自动回复",scheduled:"分流安排",observed:"互动记录"}[event?.status] ?? "智能建议";
  return '<div class="suggestion"><div class="suggestion-top"><span>' + title + '</span>' + (event ? PF.badge(PF.eventStatus[event.status],event.status === "auto" ? "green" : event.status === "review" ? "amber" : "highlight") : "") + '</div>'
    + (event?.distribution ? '<p class="review-reason">' + PF.escape(event.distribution.summary) + '</p>' : "")
    + (response && !["observed","cancelled"].includes(event.distribution?.kind) ? '<b>' + PF.escape(response.name) + '</b>' + (review ? '<p class="review-reason">' + PF.escape(response.reason) + '</p>' : "") + '<p>' + PF.escape(response.line) + '</p>'
      + (memory ? PF.button("引用记忆 · " + memory.from + " ↗","open-event-memory","text small",'data-id="' + memory.id + '"') : response.topic ? '<span class="reference">已审核话题 · ' + PF.escape(response.topic) + '</span>' : "")
      : event?.distribution ? "" : '<p>' + (event ? "已记录这条互动。" : "公共问题可以共播，房间内互动按当前推流模式处理。") + '</p>')
    + (review && PF.liveForDistribution(PF.state) ? '<div class="suggestion-actions">' + PF.button("确认处理","adopt","primary small") + PF.button("调整","edit-advice","sub small") + PF.button("暂缓","dismiss","text small") + '</div>' : "")
    + '</div>';
};

PF.timeline = () => {
  const program = PF.program();
  const segments = program.segments;
  return PF.panelTitle("节目时间线", '<div class="inline">' + PF.button("标记高光", "mark-highlight", "sub small") + PF.button("插播片段", "choose-clip", "sub small") + PF.button("+ 添加段落", "add-segment", "sub small") + '</div>')
    + '<div class="program-topic"><span>本场主线</span>' + (program.mainTopic ? '<b>' + PF.escape(program.mainTopic) + '</b>'
      : PF.button("设置主线话题","edit-program","text small",'data-id="' + PF.escape(program.id) + '"')) + '</div>'
    + '<div class="timeline-scroll"><div class="segments">' + segments.map((x, index) => '<button class="segment type-' + ({实时:"live", 剧本:"script", 预制:"clip"}[x.type] ?? "script") + (x.id === PF.state.segment ? " current" : "") + '" data-action="segment" data-id="' + x.id + '"><span class="segment-time">' + PF.time(segments.slice(0, index).reduce((sum, part) => sum + part.length, 0)) + '</span><span class="segment-card"><small>' + PF.escape(x.type) + (x.id === PF.state.segment ? " · 当前段落" : "") + '</small><b>' + PF.escape(x.name) + '</b><small>' + PF.time(x.length) + '</small></span></button>').join("") + '</div></div>'
    + '<div class="segment-tools"><span class="muted truncate">' + PF.escape(PF.state.lastAction) + '</span><div class="inline">' + PF.button(PF.state.auto ? "自动推进" : "手动推进", "auto-segment", "text small", 'aria-pressed="' + Boolean(PF.state.auto) + '"') + PF.button("编辑当前段落", "edit-segment", "text small") + PF.button("进入下一段", "next-segment", "sub small", PF.no(segments.length)) + '</div></div>';
};

PF.routeSummary = () => {
  const s = PF.state;
  const routes = PF.programChannels();
  return PF.panelTitle("播出平台", PF.button("调整平台","edit-program","sub small",'data-id="' + PF.store.roomId + '"'))
    + '<div class="route-list">' + (routes.length ? routes.map(channel => {
      const view = PF.routeView(channel.name);
      const label = !channel.output ? "推流未启用" : s.live === "live" ? channel.status : "待推流";
      const colour = channel.output && s.live === "live" && channel.status === "正常" ? "green" : channel.status === "异常" ? "red" : "";
      const selected = s.previewChannel === channel.name;
      return '<button type="button" class="route-row route-monitor" data-action="preview-channel" data-id="' + PF.escape(channel.name) + '" aria-pressed="' + selected + '"'
        + PF.no(channel.output) + '><span class="channel-icon">' + PF.escape(channel.short) + '</span><span class="route-copy"><b>' + PF.escape(channel.name) + '</b><small>' + (channel.output ? PF.escape(view.label + " · " + channel.latency) : "等待开通推流") + '</small></span>'
        + PF.badge(label,colour) + '</button>';
    }).join("") : PF.empty("节目尚未选择渠道"))
    + '</div><div class="route-actions">' + PF.button(s.faulted ? "模拟画面恢复" : "模拟画面异常", "fault", "sub small") + '</div>';
};

PF.inputs = () => PF.panelTitle("感知与场控", PF.button("配置输入", "policies", "sub small"))
  + '<div class="input-list">' + PF.sources.map(name => '<div><b>' + name + '</b><small>' + PF.policy(name) + '</small></div>').join("") + '</div>'
  + '<div class="section-actions">' + PF.button("直播数据建议", "signal", "sub small", 'data-id="直播指标"') + '</div>';

PF.logs = () => PF.panelTitle("执行记录", PF.button("查看全部", "logs", "sub small"))
  + '<div class="log-list">' + PF.state.logs.slice(0, 4).map(x => '<div class="log-row"><time>' + x.date + '</time><span><b>' + PF.escape(x.title) + '</b><small>' + PF.escape(x.detail) + '</small></span></div>').join("") + '</div>';
