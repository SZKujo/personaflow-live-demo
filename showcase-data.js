"use strict";

const showcaseRooms = [
  {
    id: "p1", roleId: "jiaxin", host: "嘉欣", title: "深夜聊聊",
    image: "assets/jiaxin.jpg", focus: 0.55, color: "#e9a1b5", genre: "情感陪伴",
    description: "说说今天没来得及说的话。嘉欣会听你慢慢讲，也聊聊一天里值得留住的小事。"
  },
  {
    id: "p2", roleId: "ache", host: "阿澈", title: "下班声场",
    image: "assets/ache.jpg", focus: 0.50, color: "#e9aa6d", genre: "点歌弹唱",
    description: "还在回家路上？阿澈在这儿弹吉他、接点歌，陪你走完下班后的最后几站。"
  },
  {
    id: "linxia-room", roleId: "linxia", host: "林夏", title: "夜宵开张",
    image: "assets/linxia.jpg", focus: 0.50, color: "#d7d782", genre: "厨房闲聊",
    description: "林夏打开冰箱翻出几样食材，跟弹幕一起决定，今晚这碗夜宵怎么做。",
    voice: "明快女声", channel: "芒果站内", topic: "三样冰箱食材，怎么凑出一碗热夜宵？",
    opening: "晚上好，我刚把水烧上。你们今天吃过晚饭了吗？",
    current: "面条、鸡蛋和青菜都有。今晚加番茄，还是多放点葱？",
    closing: "这碗做好了。还饿着的朋友，记得照顾好自己的胃。",
    viewer: "番茄多一点", comment: "加番茄吧，汤底酸酸的正好！",
    tags: ["夜宵", "烹饪", "生活方式"]
  },
  {
    id: "zhouyu-room", roleId: "zhouyu", host: "周予", title: "桌面造物",
    image: "assets/zhouyu.jpg", focus: 0.50, color: "#89d5e1", genre: "手作实验",
    description: "周予在桌前拆拆装装，把寻常零件变成小发明。今晚测试一盏手掌大的方灯。",
    voice: "清晰男声", channel: "B站", topic: "手掌大的方灯，用什么颜色更耐看？",
    opening: "欢迎来到工作台，今天来试一盏用剩余零件做的小灯。",
    current: "外壳刚扣上。你们想先看暖光，还是试试蓝绿色？",
    closing: "测试先到这里，下次我们给这盏灯做个能转的底座。",
    viewer: "半个螺丝钉", comment: "想看看暖光打在桌面上的样子。",
    tags: ["手作", "桌搭", "生活方式"]
  }
];
