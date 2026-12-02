"use strict";

PF.nav = [
  ["工作区", [["programs","节目管理","▤"]]],
  ["共享资源", [["assets","角色与素材","▧"],["strategies","话术与策略","✦"],["hotspots","实时热点库","◇"],["channels","渠道与授权","⌘"]]]
];
PF.roomNav = [["director","直播导播"],["analytics","数据复盘"],["replay","回放与剪辑"],["memory","跨场记忆"],["viewers","观众运营"]];
PF.navCurrent = key => key === PF.route ? ' class="active" aria-current="page"'
  : key === "programs" && PF.roomRoutes.includes(PF.route) ? ' class="active"' : "";
PF.renderNav = () => PF.nav.map(([label,items]) => '<div class="nav-group"><p>' + label + '</p>' + items.map(([key,name,glyph]) => '<a href="' + PF.href(key) + '"' + PF.navCurrent(key) + '><span class="nav-glyph" aria-hidden="true">' + glyph + '</span>' + name + '</a>').join("") + '</div>').join("")
  + '<div class="nav-group"><a href="index.html"><span class="nav-glyph" aria-hidden="true">↗</span>产品首页</a></div>';
PF.renderRoomNav = () => PF.roomNav.map(([key,name]) => '<a href="' + PF.href(key) + '"' + PF.navCurrent(key) + '>' + name + '</a>').join("");
PF.table = (headers, rows) => '<div class="table-wrap"><table><thead><tr>' + headers.map(h => '<th scope="col">' + h + '</th>').join("") + '</tr></thead><tbody>' + rows.map(row => '<tr>' + row.map(cell => '<td>' + cell + '</td>').join("") + '</tr>').join("") + '</tbody></table></div>';

PF.programs = () => {
  const programs = PF.store.programs;
  const liveCount = programs.filter(p => PF.store.rooms[p.id].live === "live").length;
  const {filter,query} = PF.listState("programs");
  const matches = programs.filter(program => (filter === "all" || PF.store.rooms[program.id].live === filter)
    && PF.matchesSearch(query,program.name,PF.role(program).name,program.channels));
  const result = PF.paginate("programs",matches,12);
  const filters = [["all","全部状态"],["live","直播中"],["rehearsal","彩排中"],["ready","待开播"],["ended","已收播"]];
  const controls = '<div class="list-tools">' + PF.searchField("programs","搜索节目、角色或平台")
    + PF.listFilter("programs","筛选节目状态",filters) + '</div>';
  return PF.header("节目管理", programs.length + " 个直播间 · " + liveCount + " 个正在直播", PF.button("+ 新建节目","new-program","primary"))
    + controls + (result.total ? '<div class="program-grid">' + result.items.map(program => {
      const role = PF.role(program);
      const room = PF.store.rooms[program.id];
      const pending = room.events.filter(event => event.status === "review" && PF.eventVisible(event,program)).length;
      return '<article class="panel program-card"><a class="program-cover" href="' + PF.href("director",program.id) + '" aria-label="' + PF.escape("进入" + program.name + "导播") + '"><img src="' + PF.escape(PF.roleImageURL(role.image)) + '" alt=""><span>' + PF.escape(role.name) + '</span></a><div class="program-card-body"><div class="inline between"><h2>' + PF.escape(program.name) + '</h2>' + PF.badge(PF.status(room),room.live === "live" ? "red" : "highlight") + '</div><p>' + PF.escape(program.note || "节目配置") + '</p><div class="tags">' + PF.badge(PF.distributionLabels[PF.distributionMode(program)],program.distribution === "smart" ? "highlight" : "") + program.channels.map(c => PF.badge(c)).join("") + (pending ? PF.badge(pending + " 条待确认","amber") : "") + '</div><div class="actions">' + PF.button("进入导播","open-program","primary",'data-id="' + program.id + '"') + PF.button("编辑配置","edit-program","sub",'data-id="' + program.id + '"') + (room.live === "live" ? "" : PF.button("彩排","rehearse","sub",'data-id="' + program.id + '"')) + '</div></div></article>';
    }).join("") + '</div>' + PF.pager(result) : '<section class="panel">' + PF.listEmpty(query || filter !== "all","暂无节目，可先新建节目。") + '</section>');
};

PF.clipThumb = clip => '<span class="asset-thumb ' + (clip.image ? "has-image" : "asset-2") + '">' + (clip.image ? '<img src="' + clip.image + '" alt="">' : "▶") + '</span>';

PF.assets = () => {
  const tab = PF.listState("asset-library").filter;
  const roles = tab !== "clips";
  const key = roles ? "asset-library" : "asset-media";
  const {filter,query} = PF.listState(key);
  const owner = clip => clip.roleId ? PF.libraryRole(clip.roleId)?.name ?? "已归档角色" : "公共";
  const items = roles ? PF.store.roles.filter(role => PF.matchesSearch(query,role.name,role.tags))
    : PF.clips.filter(clip => (filter === "all" || (clip.roleId ?? "public") === filter) && PF.matchesSearch(query,clip.name,clip.kind,clip.detail,owner(clip)));
  const result = PF.paginate(key,items,roles ? 8 : 14);
  const content = roles
    ? '<div class="program-grid role-results">' + result.items.map(role => {
      const picture = role.image ? '<img src="' + PF.escape(PF.roleImageURL(role.image)) + '" alt="' + PF.escape(role.name) + '角色设定图">' : '<div class="role-placeholder">待上传设定图</div>';
      return '<section class="panel asset-role">' + picture + '<h3>' + PF.escape(role.name) + '</h3><p class="role-persona-summary">' + PF.escape(role.persona) + '</p>'
        + '<div class="tags">' + PF.badge(PF.roleVoiceLabel(role)) + PF.badge(PF.avatarModels[role.avatarModel]) + PF.badge(PF.dialogueModels[role.dialogueModel])
        + (role.tags ?? []).map(tag => PF.badge(tag,"highlight")).join("") + '</div><div class="actions">' + PF.button("编辑角色","role","sub",'data-id="' + role.id + '"')
        + PF.button("试播角色","test-role","sub",'data-id="' + role.id + '"') + '</div></section>';
    }).join("") + '</div>'
    : '<section class="panel">' + PF.table(["素材","归属","时长","操作"],result.items.map(clip => [
      '<div class="inline">' + PF.clipThumb(clip) + '<b>' + PF.escape(clip.name) + '</b></div>',PF.escape(owner(clip)),
      PF.time(Math.ceil(clip.length)),PF.button("预览","asset-preview","sub small",'data-id="' + clip.id + '"')
    ])) + '</section>';
  const tabs = [["all","角色"],["clips","媒体素材"]].map(([id,label]) => PF.button(label,"asset-tab",tab === id ? "selected" : "",'data-id="' + id + '" aria-pressed="' + (tab === id) + '"')).join("");
  const owners = [["all","全部归属"],["public","公共"],...PF.store.roles.map(role => [role.id,role.name])];
  return PF.header("角色与素材","管理主播角色、才艺和备播素材。",roles ? PF.button("新增角色","new-role","primary") : "")
    + '<div class="list-tools"><div class="filter-bar" aria-label="资产分类">' + tabs + '</div>'
    + PF.searchField(key,roles ? "搜索角色或标签" : "搜索素材、类型或人物") + (roles ? "" : PF.listFilter(key,"按素材归属筛选",owners)) + '</div>'
    + (result.total ? content + PF.pager(result) : '<section class="panel">' + PF.listEmpty(query || (!roles && filter !== "all"),roles ? "暂无角色。" : "暂无素材。") + '</section>');
};

PF.strategySources = {
  speech:["优质直播间归纳","模拟回放：有后续进展的观众优先续接，普通问候用短句。"],
  gift:["平台规则","模拟规则：相同观众的连续礼物合并反馈，避免反复打断主题。"],
  pacing:["优质直播间归纳","模拟回放：在线连续走低时，主持人先抛出低门槛问题。"],
  trend:["平台规则","模拟规则：确认话题来源和允许播出的内容，涉及版权或隐私转人工。"],
  fallback:["场控经验","模拟演练：实时画面异常时保持输出，用已就绪备播过渡。"]
};
PF.strategySource = strategy => PF.strategySources[strategy?.id] ?? ["运营录入",""];
PF.strategySamples = {
  permission:{sourceType:"平台规则",evidence:"模拟渠道规则样本：账号操作权限按渠道授权，审核结果需关联该渠道的回执。",name:"渠道权限校验后回复",group:"话术",
    trigger:"系统准备代运营账号回复",response:"核对目标渠道写权限并绑定原会话。权限齐备且收到回执后记为已发送。",policy:"导演确认",on:false},
  pacing:{sourceType:"优质直播间归纳",evidence:"模拟回放 12:40–13:28：在线回落时主播把长问题改成二选一，重新收到多条评论。",name:"低活跃时先问二选一",group:"场控",
    trigger:"最近两次采样在线走低，且当前在聊天段",response:"建议主播先抛一个容易选择的问题，例如「今天想先聊工作，还是聊下班后怎么放松？」",policy:"导演确认",on:false}
};
PF.strategies = () => {
  const key = "strategies";
  const {query,filter} = PF.listState(key);
  const result = PF.paginate(key,PF.store.strategies.filter(item => (filter === "all" || item.on === (filter === "on"))
    && PF.matchesSearch(query,item.name,item.group,item.trigger,item.response,item.sourceType ?? PF.strategySource(item)[0])));
  return PF.header("话术与策略","把平台规则和优质直播间的经验整理成可执行策略。",PF.button("从样本归纳","derive-strategy","sub") + PF.button("+ 添加策略","new-strategy","primary"))
    + '<section class="panel">' + PF.panelTitle("策略库") + '<div class="list-tools">' + PF.searchField(key,"搜索策略、类别或来源")
    + PF.listFilter(key,"筛选启用状态",[["all","全部状态"],["on","已启用"],["off","已停用"]]) + '</div>'
    + (result.total ? PF.table(["策略","来源与归纳依据","触发条件","执行动作","执行方式","状态","操作"],result.items.map(s => [
      '<b>' + PF.escape(s.name) + '</b><small>' + PF.escape(s.group) + '</small>',
      PF.badge(s.sourceType ?? PF.strategySource(s)[0]) + '<small>' + PF.escape(s.evidence ?? PF.strategySource(s)[1]) + '</small>',
      PF.escape(s.trigger),PF.escape(s.response),PF.badge(s.policy,"highlight"),
      PF.button(s.on ? "已启用" : "已停用","toggle-strategy",s.on ? "toggle on" : "toggle",'data-id="' + s.id + '" role="switch" aria-label="' + PF.escape(s.name) + '" aria-checked="' + s.on + '"'),
      PF.button("编辑","edit-strategy","sub small",'data-id="' + s.id + '"')
    ])) + PF.pager(result) : PF.listEmpty(query || filter !== "all","暂无策略。")) + '</section>';
};

PF.channels = () => PF.header("渠道与授权", "按渠道分别配置互动读取、直播推流和账号回复。")
  + '<div class="tiles">' + PF.store.channels.map(c => '<section class="panel channel-card"><div class="inline between"><h2><span class="channel-icon">' + PF.escape(c.short) + '</span> ' + PF.escape(c.name) + '</h2>' + PF.badge(c.status,c.status === "正常" ? "green" : c.status === "异常" ? "red" : "") + '</div><p>' + PF.escape(c.path) + '</p><dl><div><dt>互动读取</dt><dd>' + PF.badge(c.read ? "已启用" : "未启用",c.read ? "green" : "") + '</dd></div><div><dt>直播推流</dt><dd>' + PF.badge(c.output ? "已启用" : "未启用",c.output ? "green" : "") + '</dd></div><div><dt>账号回复</dt><dd>' + PF.badge(c.write ? "已授权" : "未授权",c.write ? "green" : "") + '</dd></div></dl><div class="actions">' + PF.button("配置权限", "channel", "sub", 'data-id="' + c.id + '"') + PF.button("连通性测试","test-channel","sub",'data-id="' + c.id + '"') + '</div></section>').join("") + '</div>';

PF.replay = () => {
  const replay = PF.state.replays.find(x => x.id === PF.state.replayId) ?? PF.state.replays[0];
  if (!replay) return PF.header("回放与剪辑","") + '<section class="panel">' + PF.empty("收播后会在这里归档回放和高光候选。") + "</section>";
  const moment = replay.moments.find(x => x.id === PF.state.highlightId) ?? replay.moments[0];
  const history = replay.giftJobs?.length ? PF.button("礼物节目记录","gift-history","sub",'data-id="' + PF.escape(replay.id) + '"') : "";
  const header = PF.header("回放与剪辑","对照直播画面、互动峰值和导演标记，确认高光片段。",history + PF.sessionControl("replay","choose-replay",replay.id));
  if (!moment) return header + '<section class="panel">' + PF.empty("此场次暂无可剪辑片段。") + '</section>';
  const exporting = moment.exportStatus === "processing";
  const exportBadge = exporting ? PF.badge("导出中","highlight") : moment.exportStatus === "failed" ? PF.badge("导出失败","red") : moment.exported ? PF.badge("导出完成","green") : "";
  const exportAction = exporting ? PF.button("导出中","export-moment","primary","disabled")
    : moment.exported ? PF.button("查看导出结果","export-receipt","primary")
    : PF.button(moment.exportStatus === "failed" ? "重试导出" : "导出片段","export-moment","primary");
  return header
    + '<div class="detail-grid"><section class="panel">' + PF.panelTitle("回放预览", PF.badge(replay.duration))
    + '<div class="replay-stage"><img src="' + PF.escape(PF.roleImageURL(replay.image ?? PF.role().image)) + '" alt="回放占位画面"><span class="tape-time">' + PF.escape(moment.start) + ' — ' + PF.escape(moment.end) + '</span>' + PF.button("预览选段", "review-preview","on-dark") + '</div>'
    + '<div class="replay-timeline" aria-label="回放时间线">' + replay.moments.map(m => '<button data-action="select-moment" data-id="' + m.id + '" aria-pressed="' + (m.id === moment.id) + '" class="' + (m.id === moment.id ? "active" : "") + '"><small>' + PF.escape(m.start) + '</small>' + PF.escape(m.name) + '</button>').join("") + '</div></section>'
    + '<section class="panel">' + PF.panelTitle("高光候选") + '<div class="library">' + replay.moments.map(m => '<button class="moment ' + (m.id === moment.id ? "chosen" : "") + '" data-action="select-moment" data-id="' + m.id + '" aria-pressed="' + (m.id === moment.id) + '"><b>' + PF.escape(m.name) + '</b><small>' + PF.escape(m.start + " — " + m.end + " · " + m.reason) + '</small></button>').join("") + '</div><div class="clip-settings"><div class="inline between"><h3>' + PF.escape(moment.name) + '</h3>' + exportBadge + '</div><p>' + PF.escape(moment.format) + ' · ' + (moment.subtitle ? "含字幕" : "纯画面") + '</p><div class="actions">' + PF.button("编辑片段","edit-moment","sub",PF.no(!exporting)) + exportAction + '</div></div></section></div>';
};

PF.viewers = () => {
  const directory = PF.viewerDirectory("viewer-ops",PF.state,PF.state.viewers.filter(item => item.mode !== "无会话"));
  const viewer = directory.selected;
  const title = PF.header("观众运营","查看授权会话、待审回复和付费观众跟进。",PF.button("账号回复规则","reply-rule","sub"));
  if (!viewer) return title + '<div class="viewer-grid">' + directory.html + '</div>';
  const pending = viewer.sendState === "sending";
  const block = PF.replyBlock(viewer);
  return title + '<div class="viewer-grid">' + directory.html
    + '<section class="panel">' + PF.panelTitle(PF.escape(viewer.name),'<div class="inline">' + PF.badge(viewer.consent ? "会话已授权" : "会话未授权",viewer.consent ? "green" : "") + PF.button("模拟收到消息","incoming-reply","sub small") + '</div>')
    + PF.messageThread(PF.state,viewer)
    + '<div class="reply"><label for="draft">回复草稿</label><textarea id="draft" rows="3" placeholder="输入回复内容"' + PF.no(viewer.consent && !pending) + '>' + PF.escape(viewer.draft) + '</textarea>'
    + (block ? '<p class="ops-meta" role="status">' + PF.escape(block) + '</p>' : "")
    + (viewer.sendState === "failed" ? '<p class="send-error" role="status">' + PF.escape(viewer.sendError) + '</p>' : "")
    + '<div class="actions">' + PF.button("生成回复草稿","suggest-reply","sub",PF.no(viewer.consent && !pending && viewer.mode !== "人工接管"))
    + PF.button(viewer.mode === "人工接管" ? "交还 AI 草稿" : "人工接管","takeover","sub",PF.no(viewer.consent && !pending))
    + PF.button(pending ? "发送中" : viewer.sendState === "failed" ? "重新审批发送" : "审批并发送","send-reply","primary",PF.no(!block))
    + '</div></div></section></div>';
};
