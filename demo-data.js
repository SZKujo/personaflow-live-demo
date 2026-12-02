"use strict";

const demoMainTopics = {p1:"下班后，怎么慢慢把工作和生活分开？",p2:"通勤路上，哪首歌能给今天画个句号？"};

PF.demoSignals = id => {
  const room = showcaseRooms.find(item => item.id === id && item.topic);
  return {"直播指标": room
    ? {name:"把当前选择交给观众", evidence:"最近的留言集中在本场正在演示的步骤。", candidate:room.current, status:"待确认"}
    : id === "p2"
    ? {name:"把点歌提前", evidence:"最近 3 分钟，点歌评论增加，当前还在闲聊环节。", candidate:"看好多人在点歌，那我先弹一小段，我们边听边聊。", status:"待确认"}
    : {name:"给聊天一个容易回答的开头", evidence:"近 3 分钟新来的观众增加，评论多在聊工作和睡眠。", candidate:"给今天打个分吧，十分满分。不好说的朋友，留个表情就行。", status:"待确认"}};
};

PF.demoEvents = {
  p1: [
    {id:"e1",type:"评论",who:"柚子汽水",body:"我能开麦讲讲分手的事吗？可能会提到他真名和单位。",time:"02:18",channel:"芒果站内",status:"review",
      response:{name:"先确认连麦的隐私边界",reason:"涉及连麦和第三方个人信息，适合先把边界说清楚。",line:"可以聊聊你的感受。人名和单位先别提，我们匿名用文字聊，好吗？"}},
    {id:"e2",type:"评论",who:"海盐拿铁",body:"加班到现在，刚爬上床。",time:"02:14",channel:"B站",status:"auto",
      response:{name:"下班闲聊",line:"辛苦啦。今天已经忙够了，躺着歇会儿就好。"}},
    {id:"e3",type:"评论",who:"柚子汽水",body:"上次你说练好要跳一小段，今天能看吗？",time:"02:10",channel:"芒果站内",status:"auto",
      response:{name:"记得上一次的约定",line:"记得呀，我今天练顺了。聊完给你们跳一小段。",memoryId:"m1"}},
    {id:"e4",type:"礼物",who:"未眠电台",body:"送出晚安灯 × 1",time:"02:03",channel:"B站",status:"auto",
      response:{name:"感谢礼物",line:"谢谢未眠电台的晚安灯，你也早点休息呀。"}}
  ],
  p2: [
    {id:"a1",type:"评论",who:"晚班公交",body:"能不能放我刚发给你的新歌原版？我不知道有没有授权。",time:"01:43",channel:"抖音",status:"review",
      response:{name:"确认歌曲授权与替代曲目",reason:"观众请求播放外部音频，当前曲库查不到授权。",line:"这首歌我先确认一下能不能播。要不我先弹一段自己的歌？"}},
    {id:"a2",type:"评论",who:"快到家了",body:"地铁还有三站，陪我到家呗。",time:"01:38",channel:"B站",status:"auto",
      response:{name:"通勤闲聊",line:"好呀，三站很快。下车记得拿好东西，我们边走边聊。"}},
    {id:"a3",type:"评论",who:"七楼的风",body:"上次你唱的《给晚归的人》，今天还能听一段吗？",time:"01:32",channel:"抖音",status:"auto",
      response:{name:"接上上次点歌",line:"记得你上回也点了这首。等会儿唱副歌，给还在路上的朋友。",memoryId:"am1"}},
    {id:"a4",type:"点赞",who:"B站观众",body:"新增 18 个赞",time:"01:28",channel:"B站",status:"observed"}
  ]
};

const addShowcaseRooms = data => {
  for (const item of showcaseRooms.filter(room => room.topic)) {
    if (!data.roles.some(role => role.id === item.roleId)) {
      data.roles.push({id:item.roleId,name:item.host,voice:item.voice,description:item.description,
        model:"实时半身模型",image:item.image,tags:[...item.tags]});
    }
    if (data.programs.some(program => program.id === item.id)) continue;
    const now = Date.now();
    const event = {id:`${item.id}-welcome`,type:"评论",who:item.viewer,body:item.comment,
      time:"00:52",channel:item.channel,status:"observed"};
    const segments = [
      {id:"s1",name:"开场",length:40,type:"剧本",script:item.opening},
      {id:"s2",name:item.genre,length:180,type:"实时",script:item.current},
      {id:"s3",name:"结束语",length:45,type:"剧本",script:item.closing}
    ];
    data.programs.push({id:item.id,name:item.title,roleId:item.roleId,note:item.genre,
      mainTopic:item.topic,distribution:"shared",channels:[item.channel],segments,
      policies:[...PF.defaultPolicies],overrides:{}});
    data.rooms[item.id] = {...PF.newRoom(item.id),live:"live",startAt:now - 52000,elapsed:52,
      segment:"s2",segmentAt:now - 12000,caption:item.current,clip:null,
      selectedEvent:event.id,events:[event],lastAction:`正在进行「${item.genre}」`};
  }
  return data;
};

PF.seed = () => {
  const programs = [
    {id:"p1", name:"深夜聊聊", roleId:"jiaxin", note:"夜间陪伴 · 公共话题", distribution:"shared", channels:["芒果站内","B站"], segments:structuredClone(PF.baseSegments), policies:[...PF.defaultPolicies], overrides:{}},
    {id:"p2", name:"下班声场", roleId:"ache", note:"下班闲聊 · 点歌弹唱", distribution:"smart", channels:["B站","抖音"], segments:[
      {...PF.baseSegments[0],name:"下班打卡",script:"晚上好，还在路上的朋友先打个招呼。"},
      {...PF.baseSegments[1],name:"通勤闲聊",script:"还剩三站？不急，我陪你聊到下车。"},
      {...PF.baseSegments[2], name:PF.clips[1].name, length:30,clip:"clip2", script:"这段副歌送给还没到家的朋友。"},
      {...PF.baseSegments[3],name:"最后一首歌",script:"到家记得报个平安，今天就唱到这儿。"}
    ],policies:[...PF.defaultPolicies],overrides:{}}
  ];
  const rooms = Object.fromEntries(programs.map((p,i) => {
    p.mainTopic = demoMainTopics[p.id];
    const elapsed = i ? 103 : 138;
    const events = structuredClone(PF.demoEvents[p.id]);
    const selectedEvent = events[0].id;
    const seen = events.find(e => e.status === "auto");
    if (p.distribution === "shared") {
      for (const event of events) {
        event.status = "observed";
        event.distribution = {kind:"observed",summary:"公共流模式 · 已记录房间互动，公共画面继续播出"};
      }
    }
    const room = Object.assign(PF.newRoom(p.id),{
      live:"live", startAt:Date.now()-elapsed*1000, elapsed, segment:"s2", segmentAt:Date.now()-(elapsed-70)*1000,
      selectedEvent, caption:i ? "晚上好，还在路上的朋友，欢迎进来听会儿歌。" : "今天过得怎么样？我们先聊一个所有人都能接上的话题。",
      events, replayId:"r1", highlightId:"h1", viewerId:"v1",
      lastAction:"正在进行「" + p.segments[1].name + "」",
      pk:{...PF.newRoom(p.id).pk,opponent:i ? "嘉欣" : "阿澈"},
      logs:[
        {date:events[0].time,title:i ? "转交导播确认" : "互动已记录",detail:i ? events[0].response.name : "按公共流模式共播"},
        {date:seen.time,title:i ? "互动已记录" : "公共流继续播出",detail:i ? seen.who + " · 日常留言" : "各播出平台同步观看"},
        {date:"01:10",title:"进入「" + p.segments[1].name + "」",detail:"实时段落"},
        {date:"00:00",title:"开始模拟直播",detail:p.channels.join("、")}
      ]
    });
    return [p.id,room];
  }));
  rooms.p1.memory = [
    {id:"m1",kind:"待兑现事项",title:"说好练熟后跳一小段",person:"柚子汽水",channel:"芒果站内",body:"上场约好，嘉欣练熟后给大家跳一小段。",from:"上一场 · 24:08",status:"可引用",clip:"clip1",line:"记得呀，我今天练顺了。聊完给你们跳一小段。"},
    {id:"m2",kind:"节目事实",title:"周五固定聊一周的小事",person:"节目",body:"周五开场问大家本周最想留住的一件小事。",from:"上一场 · 07:26",status:"可引用"}
  ];
  rooms.p2.memory = [
    {id:"am1",kind:"待兑现事项",title:"给晚归路上的观众唱副歌",person:"七楼的风",channel:"抖音",body:"答应下次会弹唱原创曲《给晚归的人》。",from:"上一场 · 18:22",status:"可引用",clip:"clip2",line:"记得你上回也点了这首。等会儿唱副歌，给还在路上的朋友。"}
  ];
  rooms.p1.viewers = [
    {id:"v1",name:"柚子汽水",initial:"柚",label:"付费观众",consent:true,question:"昨晚说失眠那段还能看吗？",draft:"昨晚的回放还在整理，公开后我会把站内链接发给你。",replies:[],mode:"待审核"},
    {id:"v2",name:"海盐拿铁",initial:"盐",label:"付费观众",consent:true,question:"周五还会聊下班的事吗？",draft:"会呀，周五继续聊一周的小事。",replies:[],mode:"待审核"},
    {id:"v3",name:"未眠电台",initial:"眠",label:"普通观众",consent:false,question:"关注了，下次还来。",draft:"",replies:[],mode:"未授权"}
  ];
  rooms.p2.viewers = [
    {id:"v1",name:"七楼的风",initial:"风",label:"付费观众",channel:"抖音",consent:true,question:"你那首原创歌，剪出来会发吗？",draft:"如果整理出可以公开的版本，我会在节目页更新。",replies:[],mode:"待审核"},
    {id:"v2",name:"快到家了",initial:"家",label:"普通观众",channel:"B站",consent:false,question:"到家啦，明晚见。",draft:"",replies:[],mode:"未授权"}
  ];
  rooms.p1.replays = [{id:"r1",name:"深夜聊聊 · 上一场",duration:"26:41",moments:[
    {id:"h1",name:"睡不着时的五分钟",start:"24:03",end:"24:28",reason:"评论密集 · 日常闲聊",format:"竖屏 9:16",subtitle:true},
    {id:"h2",name:"周五小事",start:"11:08",end:"11:40",reason:"互动峰值 · 听众分享",format:"横屏 16:9",subtitle:true}
  ]}];
  rooms.p2.replays = [{id:"r1",name:"下班声场 · 上一场",duration:"22:41",moments:[
    {id:"h1",name:"《给晚归的人》副歌",start:"18:19",end:"18:46",reason:"才艺表演 · 点赞峰值",format:"竖屏 9:16",subtitle:true}
  ]}];
  return addShowcaseRooms({
    roomId:"p1", programs, rooms,
    roles:[
      {id:"jiaxin",name:"嘉欣",voice:"柔和女声",description:"放松、愿意倾听，像朋友一样聊日常。",model:"实时半身模型",image:"assets/jiaxin.jpg"},
      {id:"ache",name:"阿澈",voice:"自然男声",description:"温和直接，喜欢听大家聊下班路上发生的小事。",model:"实时半身模型",image:"assets/ache.jpg"}
    ],
    channels:[
      {id:"mango",name:"芒果站内",short:"芒",read:true,output:true,write:true,status:"正常",path:"站内直播服务",latency:"720 ms"},
      {id:"bili",name:"B站",short:"B",read:true,output:true,write:false,status:"正常",path:"互动接入 · 独立推流",latency:"1.2 s"},
      {id:"douyin",name:"抖音",short:"抖",read:true,output:true,write:false,status:"正常",path:"互动工具 / 推流配置",latency:"1.4 s"},
      {id:"wechat",name:"视频号",short:"视",read:false,output:false,write:false,status:"未配置",path:"RTMP 推流配置",latency:"—"}
    ],
    strategies:[
      {id:"speech",group:"话术",name:"日常聊天与跨场续聊",trigger:"日常评论或命中可引用记忆",response:"用角色口吻接话；遇到不确定内容交导播。",on:true,policy:"按规则响应"},
      {id:"gift",group:"话术",name:"礼物感谢",trigger:"收到观众礼物",response:"按频率上限自动感谢。",on:true,policy:"按规则响应"},
      {id:"pacing",group:"场控",name:"低活跃时提前互动",trigger:"直播指标命中低活跃规则",response:"建议提前下一个互动段落。",on:true,policy:"导演确认"},
      {id:"trend",group:"热点",name:"适配节目后接话",trigger:"命中当前节目相关热点",response:"改写成角色口吻，导播确认后执行。",on:true,policy:"导演确认"},
      {id:"fallback",group:"场控",name:"画面异常时使用备播",trigger:"生成链路异常",response:"进入备播，恢复后由导播回切。",on:true,policy:"按规则响应"}
    ]
  });
};

PF.upgrade = legacy => {
  const upgraded = PF.seed();
  const previousDemo = legacy.programs.find(program => program.id === "p1");
  const priorDefaultPolicies = ["导演确认","按规则响应","仅观察","关闭","关闭","仅观察","导演确认","导演确认"];
  if (previousDemo) {
    const demo = upgraded.programs[0];
    demo.channels = previousDemo.channels ?? demo.channels;
    if (previousDemo.name !== "嘉欣在干啥 · 今日片场") demo.name = previousDemo.name;
    if (previousDemo.note !== "节目宣发演示") demo.note = previousDemo.note;
    demo.policies = demo.policies.map((policy,index) => {
      const old = previousDemo.policies?.[index];
      return old && old !== priorDefaultPolicies[index] ? old : policy;
    });
    demo.overrides = previousDemo.overrides ?? {};
    demo.segments.push(...previousDemo.segments.filter(part => !PF.baseSegments.some(base => base.id === part.id)));
  }
  for (const previous of legacy.programs.filter(program => program.id !== "p1")) {
    const program = {...previous, roleId:"jiaxin"};
    delete program.role;
    upgraded.programs.push(program);
    const room = PF.newRoom(program.id);
    if (legacy.programId === program.id) {
      for (const key of ["live","source","clip","clipAt","startAt","elapsed","segment","segmentAt","muted","captions","caption","lastAction","pageFilter","memory","viewers","replays","logs","pk","auto","faulted","camera","viewerId","replayId","highlightId","replyAuto"]) {
        if (legacy[key] !== undefined) room[key] = legacy[key];
      }
      room.events = (legacy.events ?? []).map(event => ({...event,status:"observed"}));
    }
    upgraded.rooms[program.id] = room;
  }
  if (legacy.programId === "p1") {
    const room = upgraded.rooms.p1;
    room.memory.push(...(legacy.memory ?? []).filter(entry => !["m1","m2","m3"].includes(entry.id)));
    room.replays.push(...(legacy.replays ?? []).filter(replay => replay.id !== "r1"));
  }
  for (const channel of upgraded.channels) {
    const previous = legacy.channels?.find(entry => entry.id === channel.id);
    if (previous && (channel.id !== "douyin" || previous.status !== "未配置" || previous.read || previous.output || previous.write)) Object.assign(channel,previous);
  }
  for (const policy of upgraded.strategies) {
    const previous = legacy.strategies?.find(entry => entry.id === policy.id);
    if (previous) policy.on = previous.on;
  }
  upgraded.strategies.push(...(legacy.strategies ?? []).filter(previous => !upgraded.strategies.some(entry => entry.id === previous.id)));
  if (upgraded.rooms[legacy.programId]) upgraded.roomId = legacy.programId;
  return upgraded;
};

PF.restoreDistribution = data => {
  const dance = PF.clip("clip1");
  for (const program of data.programs) {
    program.mainTopic ??= demoMainTopics[program.id] ?? "";
    const room = data.rooms[program.id];
    const defaultDance = program.id === "p1" && program.segments.find(part => part.id === "s3" && part.type === "预制" && part.clip === dance.id);
    if (defaultDance?.length === 20) defaultDance.length = Math.ceil(dance.length);
    for (const job of room?.giftJobs ?? []) {
      if (job.item?.id !== dance.id || job.item.video === dance.video || ["returning","done","cancelled","failed"].includes(job.phase)) continue;
      const {video,image,endImage,length} = dance;
      Object.assign(job.item,{video,image,endImage,length});
      if (job.phase === "playing") job.nextAt = job.onAirAt + length * 1000;
    }
    if (program.distribution) continue;
    program.distribution = program.id === "p2" ? "smart" : "shared";
    if (room.events.some(event => event.response?.line === room.caption)) {
      room.caption = program.segments.find(part => part.id === room.segment)?.script ?? "欢迎进来坐会儿。";
    }
    if (room.pk.on && program.distribution === "shared" && program.channels.length > 1) room.pk.on = false;
    const memory = room.memory.find(entry => entry.id === (program.id === "p1" ? "m1" : "am1"));
    if (memory) memory.channel ??= program.id === "p1" ? "芒果站内" : "抖音";
  }
  return addShowcaseRooms(data);
};

PF.store = PF.read();
