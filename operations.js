"use strict";

PF.channelReady = channel => channel?.output && channel.status === "正常";
PF.readyToBroadcast = program => program.segments.length > 0 && program.channels.length > 0
  && PF.programChannels(program).length === program.channels.length && PF.programChannels(program).every(PF.channelReady);
PF.preflightDialog = () => {
  const room = PF.state;
  const program = PF.program();
  if (room.live === "live") return "本场正在直播";
  const platformRows = PF.programChannels(program);
  const list = platformRows.length ? '<div class="ops-list">' + platformRows.map(channel => '<div class="ops-item"><div class="inline between"><b>'
    + PF.escape(channel.name) + '</b>' + PF.badge(PF.channelReady(channel) ? "可播出" : !channel.output ? "未启用推流" : "连通性待确认",PF.channelReady(channel) ? "green" : "red") + '</div></div>').join("") + '</div>'
    : PF.empty("请在节目配置中选择播出平台。");
  PF.dialog("开播检查",'<p>' + PF.escape(program.name + " · " + PF.role(program).name + " · " + PF.distributionLabels[PF.distributionMode(program)])
    + '</p>' + PF.badge(program.segments.length ? program.segments.length + " 个节目段落" : "缺少节目段落",program.segments.length ? "green" : "red") + list
    + (!PF.readyToBroadcast(program) ? '<div class="actions">' + PF.button("编辑节目配置","edit-program","sub small",'data-id="' + program.id + '"') + '<a class="btn sub small" href="#channels">检查渠道</a></div>' : ""),
  "确认开播",() => {
    if (!PF.readyToBroadcast(program) || room.live === "live") { PF.toast("开播条件已变更，请重新检查"); return false; }
    return PF.start("live");
  });
  PF.dlg.querySelector('[type="submit"]').disabled = !PF.readyToBroadcast(program);
};

PF.replyChannel = viewer => PF.store.channels.find(item => item.name === PF.viewerPlatform(viewer));
PF.replyBlock = viewer => !viewer.consent ? "该会话缺少观众授权。"
  : !PF.replyChannel(viewer)?.write ? "该渠道缺少账号回复权限。"
  : viewer.sendState === "sending" ? "正在等待渠道回执。" : "";
PF.addIncoming = (viewer,body) => {
  viewer.messages ??= viewer.question ? [{body:viewer.question,occurredAt:null}] : [];
  viewer.messages.push({body,occurredAt:Date.now()});
  viewer.question = body;
};
PF.queueReply = (room,viewer,body,mode,simulateFailure = false) => {
  if (PF.replyBlock(viewer)) return PF.replyBlock(viewer);
  const queue = room.replyQueue ??= [];
  const job = {id:"send" + PF.uid(),viewerId:viewer.id,channel:PF.viewerPlatform(viewer),body,mode,
    requestedAt:Date.now(),readyAt:Date.now()+850,simulateFailure};
  viewer.sendState = "sending";
  viewer.sendError = "";
  viewer.requestId = job.id;
  queue.push(job);
  PF.log("等待渠道发送回执",viewer.name + " · " + job.channel,room);
  return "已提交，等待渠道回执";
};
PF.tickReplies = (room,now) => {
  if (!room.replyQueue?.length) return false;
  let changed = false;
  room.replyQueue = room.replyQueue.filter(job => {
    if (job.readyAt > now) return true;
    const viewer = room.viewers.find(item => item.id === job.viewerId);
    if (!viewer || viewer.requestId !== job.id) return false;
    changed = true;
    const permitted = viewer.consent && PF.viewerPlatform(viewer) === job.channel && PF.replyChannel(viewer)?.write;
    if (!permitted || job.simulateFailure) {
      viewer.sendState = "failed";
      viewer.sendError = permitted ? "渠道返回发送失败。草稿已保留，可重新审批发送。" : "发送权限有变更。草稿已保留，可检查授权后重试。";
      PF.log("渠道发送失败",viewer.name + " · " + job.channel,room);
      return false;
    }
    viewer.replies.push({id:job.id,occurredAt:now,body:job.body,mode:job.mode + " · 已发送"});
    if (viewer.draft.trim() === job.body) viewer.draft = "";
    viewer.sendState = "sent";
    viewer.mode = job.mode === "人工接管" ? "人工接管" : "已回复";
    PF.log("收到发送回执",viewer.name + " · " + job.channel,room);
    return false;
  });
  return changed;
};
PF.messageThread = (room,viewer) => {
  const inbound = (viewer.messages ?? (viewer.question ? [{body:viewer.question}] : [])).map(message => ({...message,sent:false}));
  const messages = [...inbound,...viewer.replies.map(reply => ({...reply,sent:true}))]
    .sort((a,b) => (b.occurredAt ?? 0) - (a.occurredAt ?? 0));
  const page = PF.paginate(PF.roomListKey("messages-" + viewer.id,room),messages,12);
  return page.total ? '<div class="message-history">' + [...page.items].reverse().map(message => '<div class="message' + (message.sent ? " sent" : "")
    + '"><small>' + PF.escape((message.sent ? message.mode ?? "已发送" : "观众 · " + PF.viewerPlatform(viewer))
      + (message.occurredAt ? " · " + sessionStamp.format(message.occurredAt) : message.time ? " · " + message.time : ""))
    + '</small><p>' + PF.escape(message.body) + '</p></div>').join("") + '</div>' + PF.pager(page) : PF.empty("此会话暂无消息。");
};

PF.reviewClip = (replay,moment) => {
  const start = PF.seconds(moment.start),end = PF.seconds(moment.end);
  PF.dialog("选段预览",'<div class="replay-stage"><img src="' + PF.escape(PF.roleImageURL(replay.image ?? PF.role().image)) + '" alt="高光预览画面"><span class="tape-time" data-review-clock></span></div>'
    + '<label>选段时间轴<input type="range" min="' + start + '" max="' + end + '" step="1" value="' + start + '" data-review-seek></label>'
    + '<div class="inline"><button type="button" class="btn sub small" data-review-play>播放预览</button><small>' + PF.escape(moment.start + " — " + moment.end + " · " + moment.format) + '</small></div>');
  const slider = PF.dlg.querySelector("[data-review-seek]");
  const button = PF.dlg.querySelector("[data-review-play]");
  const clock = PF.dlg.querySelector("[data-review-clock]");
  let timer;
  const draw = () => { clock.textContent = PF.time(Number(slider.value)) + " / " + moment.end; };
  const pause = () => {
    clearInterval(timer);
    timer = null;
    button.textContent = "播放预览";
  };
  slider.addEventListener("input",draw);
  button.addEventListener("click",() => {
    if (timer) { pause(); return; }
    if (Number(slider.value) >= end) slider.value = start;
    draw();
    button.textContent = "暂停";
    timer = setInterval(() => {
      if (!PF.dlg.open || !slider.isConnected) { pause(); return; }
      slider.value = Number(slider.value) + 1;
      draw();
      if (Number(slider.value) >= end) pause();
    },1000);
  });
  draw();
};
PF.queueExport = (room,replay,moment,fail) => {
  if (moment.exportStatus === "processing") return "片段正在导出";
  const job = {id:"export"+PF.uid(),replayId:replay.id,momentId:moment.id,readyAt:Date.now()+1000,fail};
  (room.exportQueue ??= []).push(job);
  Object.assign(moment,{exportId:job.id,exportStatus:"processing",exported:false});
  return "已提交导出任务";
};
PF.tickExports = (room,now) => {
  if (!room.exportQueue?.length) return false;
  let changed = false;
  room.exportQueue = room.exportQueue.filter(job => {
    if (job.readyAt > now) return true;
    const moment = room.replays.find(replay => replay.id === job.replayId)?.moments.find(item => item.id === job.momentId);
    if (!moment || moment.exportId !== job.id) return false;
    Object.assign(moment,{exportStatus:job.fail ? "failed" : "ready",exported:!job.fail,exportAt:now});
    PF.log(job.fail ? "高光导出失败" : "高光导出已完成",moment.name,room);
    changed = true;
    return false;
  });
  return changed;
};
