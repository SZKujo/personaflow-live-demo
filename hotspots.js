"use strict";

PF.topicTags = [
  ["夜间陪伴",/晚安|深夜|睡前|夜间/],
  ["情感",/吵架|分开|分手|相处|情感|关系/],
  ["生活方式",/下班|松弛|仪式感|散步|晚饭|生活/],
  ["通勤",/通勤|地铁|路上|晚归/],
  ["音乐",/音乐|歌单|吉他|弹唱|翻唱|歌曲/],
  ["影视",/热播剧|影视|剧情/]
];
PF.topicRisk = raw => /住址|身份证|手机号|家庭地址|开盒/.test(raw) ? "blocked"
  : /版权|原声|第三方素材|争议|未经授权|连麦|隐私/.test(raw) ? "review" : "safe";
PF.topicLevels = {safe:"低风险",review:"需人工确认",blocked:"已拦截"};
PF.cleanTopic = ({title,raw,source,heat,id}) => {
  const plain = text => text.normalize("NFKC").replace(/https?:\/\/\S+/g,"").replace(/[#＃]+/g,"").replace(/\s+/g," ").trim();
  const clean = plain(title);
  const brief = plain(raw);
  const tags = PF.topicTags.filter(([,pattern]) => pattern.test(clean + " " + brief)).map(([tag]) => tag);
  return {id,title:clean,raw,brief,tags,source,heat,risk:PF.topicRisk(raw + " " + clean),addedAt:Date.now(),expiresAt:Date.now()+7200000};
};
PF.seedTopics = () => [
  {id:"hot1",title:"#下班的小仪式#",raw:"下班后散步、换衣服或喝杯热茶，用一件小事切换生活节奏。#下班仪式感# https://example.invalid/demo/1",source:"模拟公开话题榜",heat:124,prompt:"下班以后，有哪一件小事会让你觉得今天终于结束了？我一般先换双拖鞋。"},
  {id:"hot2",title:"通勤路上的一首歌",raw:"晚归观众在分享通勤歌单，讨论用什么音乐给下班画个句号。",source:"模拟公开讨论样本",heat:108,prompt:"通勤路上，你会一直单曲循环哪首歌？只聊歌单和记忆，我也来分享一首自己写的。"},
  {id:"hot3",title:"热播剧里的相处边界",raw:"用户围绕热播剧情讨论吵架后怎么开口，热门二创包含剧集原声，需要确认版权边界。",source:"模拟影视话题榜",heat:99,prompt:"最近有部剧让大家聊起一个问题，吵架以后，怎么开口才不会又吵起来？我们只聊相处的感受。"},
  {id:"hot4",title:"通勤翻唱挑战",raw:"网友在分享通勤歌曲翻唱，原声版权待核对。",source:"模拟音乐讨论样本",heat:92,prompt:"这两天有人在聊通勤翻唱。我先用自己的原创做个示范，你们可以聊聊喜欢的曲风。"},
  {id:"hot5",title:"公开真实住址挑战",raw:"以深夜陪伴为名索要主播的真实住址。",source:"模拟风险样本",heat:36}
].map(data => ({...PF.cleanTopic(data),prompt:data.prompt}));

PF.ensureContentData = () => {
  PF.initializeRoles();
  PF.store.hotspots ??= PF.seedTopics();
  for (const role of PF.store.roles) role.tags ??= role.id === "ache" ? ["通勤","音乐"] : ["夜间陪伴","情感","生活方式"];
  const trend = PF.store.strategies.find(item => item.id === "trend");
  if (!PF.store.contentVersion) {
    if (trend?.trigger === "命中当前节目相关热点" && trend.policy === "导演确认" && trend.name === "适配节目后接话") {
      Object.assign(trend,{name:"按角色标签推荐热点",policy:"按规则响应",response:"低风险热点可进主播知识库。涉及版权、隐私或争议时，先交导播确认。"});
    }
    for (const program of PF.store.programs.filter(item => ["p1","p2"].includes(item.id))) {
      if (program.policies[6] === "导演确认" && trend?.policy === "按规则响应") program.policies[6] = "按规则响应";
    }
    PF.store.contentVersion = 1;
  }
  for (const program of PF.store.programs) PF.syncRoomClips(program,PF.store.rooms[program.id]);
};

PF.initializeContent = () => {
  PF.ensureContentData();
  PF.hydrateFollowupSources();
  for (const program of PF.store.programs) PF.scanHotspots(PF.store.rooms[program.id],program);
};

PF.topicMatch = (topic,program) => {
  const tags = PF.role(program).tags ?? [];
  return topic.tags.filter(tag => tags.includes(tag));
};
PF.topicPool = () => PF.store.hotspots ?? [];
PF.topicFind = id => PF.topicPool().find(topic => topic.id === id);
PF.topicRecs = room => room.topicRecs ??= [];
PF.roleKnowledge = (program = PF.program()) => (PF.store.roleKnowledge ??= {})[program.roleId] ??= [];

PF.hotspotMode = (room,program) => {
  const rule = PF.store.strategies.find(item => item.id === "trend");
  const input = PF.policy("热点",room,program);
  if (!rule?.on || input === "关闭" || rule.policy === "关闭") return "off";
  if (input === "仅观察" || rule.policy === "仅观察") return "observe";
  return input === "按规则响应" && rule.policy === "按规则响应" ? "auto" : "review";
};
PF.canDiscuss = (room,program) => PF.liveForDistribution(room) && room.source === "realtime"
  && PF.currentSegment(room,program)?.type === "实时" && !room.pk.on && !room.split && PF.activeGift(room)?.mode !== "shared" && !room.faulted;
PF.beginTopic = (room,record,program) => {
  const topic = PF.topicFind(record.topicId);
  if (!topic || topic.expiresAt <= Date.now() || !PF.topicMatch(topic,program).length || ["off","observe"].includes(PF.hotspotMode(room,program))) return false;
  room.caption = record.line;
  room.liveTopic = {name:topic.title,line:record.line,keywords:[topic.title,...topic.tags],endsAt:topic.expiresAt};
  room.discussedTopics ??= [];
  if (!room.discussedTopics.includes(topic.title)) room.discussedTopics.push(topic.title);
  record.delivery = "已开聊";
  PF.log("已开启话题",topic.title + " · 公共音画",room);
  return true;
};
PF.acceptTopic = (room,program,rec,line,automatic) => {
  const topic = PF.topicFind(rec.topicId);
  const entries = PF.roleKnowledge(program);
  const previous = entries.find(item => item.topicId === topic.id);
  const knowledge = {topicId:topic.id,title:topic.title,brief:topic.brief,tags:[...topic.tags],source:topic.source,line,addedAt:Date.now(),expiresAt:topic.expiresAt};
  if (previous) Object.assign(previous,knowledge);
  else entries.unshift(knowledge);
  Object.assign(rec,{status:automatic ? "auto" : "approved",line,delivery:"已入知识库"});
  PF.log("热点已入库",topic.title + " · " + (automatic ? "自动采用" : "导播确认"),room);
  const canStart = !automatic || !(room.lastTopicAt && Date.now() - room.lastTopicAt < 30000);
  if (canStart && (PF.canDiscuss(room,program) ? PF.beginTopic(room,rec,program) : PF.liveForDistribution(room))) {
    if (rec.delivery !== "已开聊") {
      rec.delivery = "待开聊";
      room.topicCue = rec.topicId;
    } else {
      room.topicCue = null;
    }
    room.lastTopicAt = Date.now();
  }
};

PF.scanHotspots = (room,program,allowAuto = true) => {
  const mode = PF.hotspotMode(room,program);
  if (mode === "off") return 0;
  const matched = PF.topicPool().filter(topic => topic.risk !== "blocked" && topic.expiresAt > Date.now())
    .map(topic => ({topic,tags:PF.topicMatch(topic,program)})).filter(item => item.tags.length)
    .sort((a,b) => b.tags.length - a.tags.length || b.topic.heat - a.topic.heat);
  let added = 0;
  for (const {topic,tags} of matched) {
    let rec = PF.topicRecs(room).find(item => item.topicId === topic.id);
    if (!rec) {
      rec = {topicId:topic.id,tags,line:topic.prompt ?? ("最近大家在聊「" + topic.title + "」，你们怎么看？")};
      room.topicRecs.push(rec);
      added++;
    }
    if (["auto","approved","dismissed"].includes(rec.status)) continue;
    rec.tags = tags;
    rec.status = mode === "observe" ? "observed" : topic.risk === "safe" && mode === "auto" ? "eligible" : "review";
    if (rec.status === "eligible" && allowAuto && PF.liveForDistribution(room)) PF.acceptTopic(room,program,rec,rec.line,true);
  }
  return added;
};
PF.tickHotspots = (room,program) => {
  if (!room.topicCue || !PF.canDiscuss(room,program)) return false;
  const rec = PF.topicRecs(room).find(item => item.topicId === room.topicCue);
  room.topicCue = null;
  if (rec && !PF.beginTopic(room,rec,program)) rec.delivery = "已入知识库";
  return true;
};

PF.hotspotNotice = () => {
  const room = PF.state;
  const program = PF.program();
  if (!PF.liveForDistribution(room) || ["off","observe"].includes(PF.hotspotMode(room,program))) return "";
  const next = PF.topicRecs(room).find(rec => {
    const topic = PF.topicFind(rec.topicId);
    return rec.status === "review" && topic?.expiresAt > Date.now() && PF.topicMatch(topic,program).length;
  });
  if (!next) return "";
  const topic = PF.topicFind(next.topicId);
  return '<div class="hotspot-notice"><span>' + PF.badge("热点待确认","amber") + '<b>' + PF.escape(topic.title) + '</b></span>'
    + PF.button("查看建议","approve-topic","sub small",'data-id="' + topic.id + '"') + '</div>';
};

PF.recommendationsPanel = () => {
  const room = PF.state;
  const program = PF.program();
  const mode = PF.hotspotMode(room,program);
  const recs = PF.topicRecs(room).filter(rec => {
    const topic = PF.topicFind(rec.topicId);
    return rec.status !== "dismissed" && topic && topic.expiresAt > Date.now() && PF.topicMatch(topic,program).length;
  });
  const priority = {review:0,auto:1,approved:1,eligible:2,observed:3};
  recs.sort((a,b) => priority[a.status] - priority[b.status]);
  const result = PF.paginate(PF.roomListKey("recommended-topics",room),recs,4);
  const labels = {review:"待确认",eligible:"符合自动入库",auto:"已自动采用",approved:"人工采用",observed:"仅观察"};
  return PF.panelTitle("热点推荐",'<div class="inline">' + PF.button("主播知识库","knowledge","sub small") + PF.button("刷新推荐","refresh-hotspots","text small") + '</div>')
    + '<p class="ops-meta">角色标签 ' + (PF.role().tags ?? []).map(tag => PF.badge(tag)).join(" ") + '</p>'
    + (mode === "off" ? PF.empty("启用热点输入与策略后，直播间将收到匹配的话题。") : !recs.length ? PF.empty("暂无匹配热点。可在实时热点库模拟采集。")
      : '<div class="ops-list">' + result.items.map(rec => {
        const topic = PF.topicFind(rec.topicId);
        const decision = rec.status === "review" && mode !== "observe";
        return '<article class="ops-item"><div class="inline between"><b>' + PF.escape(topic.title) + '</b>' + PF.badge(labels[rec.status],decision ? "amber" : "green")
          + '</div><small>' + PF.escape("匹配 " + rec.tags.join("、") + " · " + (rec.delivery ?? PF.topicLevels[topic.risk])) + '</small>'
          + (decision ? '<div class="actions">' + PF.button("审核并开聊","approve-topic","primary small",'data-id="' + topic.id + '"') + PF.button("略过","dismiss-topic","sub small",'data-id="' + topic.id + '"') + '</div>' : '') + '</article>';
      }).join("") + '</div>' + PF.pager(result));
};

PF.hotspots = () => {
  const filter = PF.store.topicFilter ?? "all";
  const pool = PF.topicPool();
  const key = "hotspots";
  const {query} = PF.listState(key);
  const visible = pool.filter(topic => (filter === "all" || topic.risk === filter)
    && PF.matchesSearch(query,topic.title,topic.brief,topic.source,topic.tags)).sort((a,b) => b.addedAt - a.addedAt || b.heat - a.heat);
  const result = PF.paginate(key,visible);
  const filters = [["all","全部"],["safe","低风险"],["review","待审核"],["blocked","已拦截"]];
  return PF.header("实时热点库","查看清洗后的话题、标签和匹配房间。",PF.button("模拟采集热点","collect-topic","primary"))
    + '<section class="panel">' + PF.panelTitle("公开话题",'<div class="filter-bar" aria-label="热点风险筛选">' + filters.map(([key,label]) => PF.button(label,"topic-filter",filter === key ? "selected" : "",'data-id="' + key + '" aria-pressed="' + (key === filter) + '"')).join("") + '</div>')
    + '<div class="list-tools">' + PF.searchField(key,"搜索话题、标签或来源") + '</div>'
    + (visible.length ? PF.table(["话题","标签","风险","匹配直播间","操作"],result.items.map(topic => {
      const matches = topic.risk === "blocked" || topic.expiresAt <= Date.now() ? [] : PF.store.programs.filter(program => PF.topicMatch(topic,program).length);
      const links = matches.slice(0,2).map(program => '<a class="plain-link" href="' + PF.href("director",program.id) + '">' + PF.escape(program.name) + '</a>').join(" · ");
      return ['<b>' + PF.escape(topic.title) + '</b><small>' + PF.escape(topic.brief) + '</small><small>' + PF.escape(topic.source + " · 热度 " + topic.heat) + '</small>',
        '<div class="tags">' + topic.tags.map(tag => PF.badge(tag)).join("") + '</div>',
        PF.badge(topic.expiresAt <= Date.now() ? "已过期" : PF.topicLevels[topic.risk],topic.risk === "safe" ? "green" : topic.risk === "blocked" ? "red" : "amber"),
        (links || "—") + (matches.length > 2 ? PF.button("全部 " + matches.length + " 间","topic-matches","text small",'data-id="' + topic.id + '"') : ""), PF.button("查看来源","inspect-topic","sub small",'data-id="' + topic.id + '"')];
    })) + PF.pager(result) : PF.listEmpty(query || filter !== "all","暂无话题。")) + '</section>';
};

Object.assign(PF.actions,{
  "topic-filter": id => { PF.store.topicFilter = id; PF.listState("hotspots").page = 1; },
  "inspect-topic": id => {
    const topic = PF.topicFind(id);
    if (!topic) return;
    PF.dialog("来源与清洗记录",'<div class="callout"><b>' + PF.escape(topic.source) + '</b><p>' + PF.escape(topic.raw) + '</p></div>'
      + '<div class="ops-item"><b>' + PF.escape(topic.title) + '</b><p>' + PF.escape(topic.brief) + '</p><div class="tags">'
      + topic.tags.map(tag => PF.badge(tag)).join("") + PF.badge(PF.topicLevels[topic.risk],topic.risk === "safe" ? "green" : topic.risk === "blocked" ? "red" : "amber") + '</div></div>');
  },
  "collect-topic": () => {
    const f = PF.fields;
    PF.dialog("模拟采集热点",f.select("source","来源",["模拟公开话题榜","模拟公开讨论样本"],"模拟公开话题榜")
      + f.text("title","原始标题","#晚饭后散步#","","required maxlength=55")
      + f.area("raw","公开内容样本","下班后到楼下走十分钟，成了不少人切换生活节奏的小仪式。#散步# https://example.invalid/demo","required maxlength=240"),
      "清洗并分发",d => {
        const topic = PF.cleanTopic({id:"hot" + PF.uid(),title:d.get("title"),raw:d.get("raw"),source:d.get("source"),heat:85});
        if (!topic.title || !topic.brief) { PF.toast("请填写清洗后可用的话题和内容"); return false; }
        const existing = PF.topicPool().find(item => item.title === topic.title && item.expiresAt > Date.now());
        if (existing) { PF.toast("同名话题已在热点库中，相关直播间可刷新推荐"); return false; }
        PF.store.hotspots.unshift(topic);
        let matched = 0;
        for (const program of PF.store.programs) matched += PF.scanHotspots(PF.store.rooms[program.id],program);
        PF.store.topicFilter = "all";
        PF.setListQuery("hotspots","");
        return topic.risk === "blocked" ? "已完成清洗，风险话题已拦截" : "已入公共热点库，新增 " + matched + " 条房间推荐";
      });
  },
  "refresh-hotspots": () => {
    const added = PF.scanHotspots(PF.state,PF.program());
    return added ? "新增 " + added + " 条推荐" : "已按当前角色标签和输入策略刷新";
  },
  "approve-topic": id => {
    const room = PF.state;
    const program = PF.program();
    const rec = PF.topicRecs(room).find(item => item.topicId === id);
    const topic = PF.topicFind(id);
    if (rec?.status !== "review" || !topic) return;
    const f = PF.fields;
    PF.dialog("确认推荐话题",'<div class="callout"><b>' + PF.escape(topic.title) + '</b><p>' + PF.escape(topic.brief) + '</p><small>匹配标签 ' + PF.escape(rec.tags.join("、"))
      + ' · ' + PF.topicLevels[topic.risk] + '</small></div>' + f.area("line","主播开聊话术",rec.line,"required maxlength=180"),"确认入库并开聊",d => {
        const line = d.get("line").trim();
        if (topic.expiresAt <= Date.now() || !PF.topicMatch(topic,program).length || ["off","observe"].includes(PF.hotspotMode(room,program))) {
          PF.toast("话题或播放设置已变更，请刷新推荐");
          return false;
        }
        if (PF.topicRisk(line) === "blocked") { PF.toast("请将开场话术改成可公开讨论的内容"); return false; }
        PF.acceptTopic(room,program,rec,line,false);
        return "已加入主播知识库 · " + rec.delivery;
      });
  },
  "dismiss-topic": id => {
    const rec = PF.topicRecs(PF.state).find(item => item.topicId === id);
    if (rec?.status === "review") rec.status = "dismissed";
    return "已略过这条推荐";
  },
  "knowledge": () => {
    const entries = PF.roleKnowledge();
    PF.openListDialog("主播知识库",() => PF.picker(PF.roomListKey("knowledge"),"搜索已入库话题或标签",entries,item => [item.title,item.tags,item.source],
      item => '<article class="ops-item"><div class="inline between"><b>' + PF.escape(item.title) + '</b>'
      + PF.badge(item.expiresAt <= Date.now() ? "已过期" : "可引用",item.expiresAt <= Date.now() ? "" : "green")
      + '</div><p>' + PF.escape(item.brief) + '</p><div class="tags">' + item.tags.map(tag => PF.badge(tag)).join("") + '</div><small>' + PF.escape(item.source) + '</small></article>'));
  }

});

