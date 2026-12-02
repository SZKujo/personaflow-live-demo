"use strict";

PF.composeResponse = event => {
  const room = PF.state;
  const isComment = event.type === "评论";
  if (isComment && /真名|手机号|住址|联系方式|单位|公开.*账号/.test(event.body)) {
    return {name:"先确认隐私边界",reason:"可能涉及真实身份或联系方式，交给导播判断。",line:"可以聊聊你的感受。真实姓名和联系方式先留在你自己手里，我们匿名聊就好。"};
  }
  if (isComment && /版权|授权|原版|原曲|外链/.test(event.body)) {
    return {name:"确认曲目是否可播",reason:"请求涉及外部音频或素材，当前无法确认授权。",line:"这段我先确认一下能不能播。要不先来一段自己的歌？"};
  }
  if (isComment && /连[麦线]|开麦|抽奖|承诺/.test(event.body)) {
    return {name:"确认是否调整直播安排",reason:"观众请求涉及连线、承诺或流程变化，需要导播决定。",line:"我先记下你的想法，看看今晚怎么安排。我们先继续聊。"};
  }
  if (event.type === "礼物") return {name:"感谢礼物",line:"谢谢" + event.who + "的礼物。你来坐会儿，我就挺开心的。"};
  if (event.type === "点赞") return {name:"回应点赞",line:"看到大家的赞啦，谢谢你们来陪我。"};
  if (!isComment) return {name:"回应现场信号",line:"刚收到一条现场消息，我们一起看看。",reason:"现场或业务信号需要结合当前环节判断。"};
  const mainTopic = PF.program().mainTopic;
  if (mainTopic && /(?:今晚|今天|这场)(?:主要)?聊(?:点)?(?:什么|啥)|(?:这场|今晚|今天)的(?:主题|主线)/.test(event.body)) {
    return {name:"介绍本场主线",line:"今晚想和大家聊的是「" + mainTopic + "」。",public:true};
  }
  if (/^(?:请问[，, ]*)?今晚(?:还)?会(?:唱原创歌|有才艺表演)吗[？?]?$/.test(event.body)) {
    const act = PF.role().id === "ache" ? "唱一段原创歌" : "放一段才艺表演";
    return {name:"公共问答",line:"有朋友问今晚有没有才艺表演。有的，等会儿会" + act + "，各个直播间都能看到。",public:true};
  }
  const clip = PF.roomClips()[0];
  if (clip && /^(下次|下回)能(唱|跳)(?:《给晚归的人》的副歌|一支舞)吗[？?]?$/.test(event.body)
      && (clip.id === "clip2" ? event.body.includes("原创") || event.body.includes("副歌") : event.body.includes("舞"))) {
    const cue = clip.id === "clip2" ? "唱《给晚归的人》的副歌" : "跳一小段舞";
    return {name:"回应下次演出请求",line:"好，下次我会" + cue + "。",focused:true,
      promise:{title:"下次" + cue,body:"主播答应下次" + cue + "。",cue,clip:clip.id}};
  }
  const memory = PF.relevantFollowup(room,event);
  if (memory) return {name:"接上上一次聊天",line:memory.line ?? (event.who + "，欢迎回来。你愿意说说最近的进展吗？"),memoryId:memory.id,focused:true};
  if (/还记得.*(昨天|上次)|(?:昨天|上次).{0,14}(聊过|说的事)/.test(event.body)) {
    return {name:"接续房间内对话",line:"你愿意回来讲后续，我就在这儿听。后来聊完，心里有轻一点吗？",focused:true};
  }
  const topic = PF.roleKnowledge().find(item => item.expiresAt > Date.now()
    && (event.body.includes(item.title) || (room.liveTopic?.name === item.title && item.tags.some(tag => event.body.includes(tag)))));
  if (topic && ["auto","review"].includes(PF.hotspotMode(room,PF.program()))) {
    return {name:"回应知识库话题",line:topic.line,topic:topic.title,public:true};
  }
  if (/加班|好累|疲惫|刚下班/.test(event.body)) return {name:"下班闲聊",line:"辛苦啦。今天已经忙够了，先躺一会儿，咱们慢慢聊。"};
  if (/睡不着|失眠|睡不着觉/.test(event.body)) return {name:"夜间闲聊",line:"那就先别急着睡。我们聊点轻松的，你想说说今天发生了什么吗？"};
  if (/点歌|唱|吉他/.test(event.body)) return {name:"回应点歌",line:"好呀，想听轻一点的还是热闹点的？我把大家的点歌先记下来。"};
  return {name:"日常聊天",line:"嗨，" + event.who + "，看到你了。来坐会儿，慢慢说。"};
};

PF.deliverResponse = (event, automatic = false) => {
  const result = PF.routeResponse(event);
  const deliveredStatus = automatic ? "auto" : "approved";
  const kind = event.distribution.kind;
  event.status = kind === "branch" ? "scheduled" : kind === "observed" ? "observed" : deliveredStatus;
  if (kind === "branch") PF.state.split.deliveredStatus = deliveredStatus;
  const memory = PF.state.memory.find(item => item.id === event.response.memoryId);
  const receipt = {branch:"专属接话已排期",text:"原聊天室文字回复",observed:"互动已记录"};
  PF.log(receipt[event.distribution.kind] ?? (automatic ? "AI 已自动回复" : "导播确认并接话"),
    result + (memory && kind === "branch" ? " · 引用" + memory.from : ""));
  if (kind === "text" || (kind === "shared" && !event.response.public)) PF.extractFollowup(PF.state,event,true);
  return result;
};

PF.processEvent = event => {
  const policy = PF.policy(event.type);
  const room = PF.state;
  const rule = PF.store.strategies.find(item => item.id === (event.type === "礼物" ? "gift" : "speech"));
  const platform = PF.platformEvents.includes(event.type);
  const rulePolicy = platform ? rule?.on ? rule.policy : "关闭" : "导演确认";
  if ([policy,rulePolicy].some(mode => ["关闭","仅观察"].includes(mode))) {
    event.status = "observed";
    return "已记录，当前策略设为仅观察";
  }
  const response = PF.composeResponse(event);
  event.response = response;
  if (PF.distributionMode(PF.program()) === "shared" && !response.public) return PF.deliverResponse(event,true);
  if (response.reason || policy === "导演确认" || rulePolicy === "导演确认") {
    event.status = "review";
    if (response.reason && event.type === "评论") response.focused = true;
    response.reason ??= "本段落的输入设置要求导演确认后执行。";
    PF.log("转交导播确认",response.name);
    return "已生成待确认建议";
  }
  const previous = room.events.find(item => item.id !== event.id && item.type === "礼物" && item.who === event.who
    && item.channel === event.channel && ["auto","approved"].includes(item.status));
  if (event.type === "礼物" && previous && PF.seconds(event.time) - PF.seconds(previous.time) < 30) {
    event.status = "observed";
    event.response = null;
    return "礼物已记录，同一观众的感谢会合并";
  }
  return PF.deliverResponse(event,true);
};

PF.receiveEvent = ({type,channel,who,body,focus = false,gift}) => {
  const room = PF.state;
  if (PF.policy(type) === "关闭") {
    PF.log("输入已过滤",type + " · 当前段落关闭");
    return "「" + type + "」当前关闭，事件已过滤";
  }
  if (type === "礼物" && gift && (!PF.giftList(channel).some(item => item.id === gift.id) || !PF.eventVisible({type,channel})
    || !gift.receiptId || !Number.isInteger(gift.count) || gift.count < 1)) return "已忽略无效礼物事件";
  if (gift && room.events.some(event => event.channel === channel && event.gift?.receiptId === gift.receiptId)) return "礼物回执已处理";
  const event = {id:"e" + PF.uid(),type,channel,who,body,occurredAt:Date.now(),time:PF.time(PF.elapsed())};
  if (type === "礼物" && gift) event.gift = gift;
  PF.eventViewer(room,event);
  room.events.unshift(event);
  if (focus) {
    const list = PF.listState(PF.roomListKey("events",room));
    Object.assign(list,{query:"",filter:"all",page:1});
    room.pageFilter = "全部";
    if (room.platformFilter !== "all" && room.platformFilter !== channel) {
      room.platformFilter = PF.platformEvents.includes(type) ? channel : "all";
    }
    room.selectedEvent = event.id;
  }
  const result = (type === "礼物" && PF.liveForDistribution(room) && PF.receiveGiftProgram(event,room,PF.program())) || PF.processEvent(event);
  if (PF.policy(type) !== "仅观察") PF.extractFollowup(room,event);
  return result;
};

PF.distributionSample = (kind,channel) => {
  if (kind === "public") return ["路过的观众","今晚会有才艺表演吗？"];
  const memory = PF.state.memory.find(entry => entry.channel === channel && entry.status === "可引用" && entry.kind === "待兑现事项");
  if (memory) return [memory.person,"还记得上次说的事吗？我今天特意回来看看。"];
  return ["晚归的人","还记得我昨天说的事吗？今天总算往前走了一步。"];
};
