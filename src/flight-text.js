// Text is driven by the current engine message, never by a second ruleset.
// Unknown strings are rendered in full as text, not cropped out of an image.
export const ranks = ['待命', '军校生', '少尉', '中尉', '上尉', '少校', '中校', '准将', '上将', '舰队司令'];
const names = [
  '等待发射',
  '选择任务',
  '靶场训练',
  '发射训练',
  '重返训练',
  '科学考察',
  '流浪彗星',
  '黑洞危机',
  '太空辐射',
  '猎虫行动',
  '异星威胁',
  '营救行动',
  '卫星回收',
  '侦察行动',
  '末日机器',
  '宇宙瘟疫',
  '秘密行动',
  '时间跃迁',
  '漩涡风暴',
];
const origins = {
  20: 10,
  21: 15,
  22: 16,
  23: 16,
  24: 17,
  25: 18,
  26: 18,
  27: 18,
  28: 18,
  29: 18,
  30: 18,
  31: 18,
};
const messages = {
  'Target Training Passed': '靶场训练通过',
  'Launch Training Passed': '发射训练通过',
  'Re-Entry Training Passed': '重返训练通过',
  'Science Mission Completed': '科学考察完成',
  'Comet Destroyed': '彗星已摧毁',
  'Radiation Eliminated': '辐射已消除',
  'Black Hole Eliminated': '黑洞已消除',
  'Xenomorphs Destroyed': '异形已清除',
  'Survivors Rescued': '幸存者已获救',
  'Aliens Repelled': '外星入侵已击退',
  'Satellite Repaired': '卫星已修复',
  'Survey Complete': '侦察完成',
  'Doomsday Machine Destroyed': '末日机器已摧毁',
  'Plague Eliminated': '瘟疫已消除',
  'Plans Recovered': '机密计划已找回',
  'Final Battle Won': '最终战胜利',
  'Time Warp Forward': '时间向前跃迁',
  'Time Warp Backward': '时间向后跃迁',
  'Maelstrom!': '漩涡风暴！',
  'Hyperspace Chute to Maelstrom': '通过超空间通道进入漩涡',
  'Fill Left Hazard Banks': '点亮左侧危险区全部靶灯',
  'Extra Ball': '获得额外球',
  'Replay Awarded': '获得重玩机会',
  'Ball Locked': '已锁球',
  'Jackpot Activated': '头奖已激活',
  'Bonus Activated': '奖励已启用',
  'Bonus up 1 Million': '奖励增加 100 万',
  'Ramp Bonus Awarded': '获得坡道奖励',
  'Ramp Bonus On': '坡道奖励已开启',
  'Hyperspace Bonus Available': '可领取超空间奖励',
  'Light Added': '指示灯已点亮',
  'Light Reset Off': '灯组已重置',
  'Weapons Upgraded': '攻击系统已升级',
  'Engine Upgraded': '引擎已升级',
  'F2 Starts New Game': '按 F2 开新局',
  'Careful...': '小心碰撞',
  'TILT!': '机台锁定',
  'HIGH SCORE': '最高分',
  'Level One Commation': '一级嘉奖',
  'Level Two Commation': '二级嘉奖',
  'Level Three Commation': '三级嘉奖',
  Multiball: '多球模式',
  'Game Paused F3 to Resume': '已暂停，按 F3 继续',
  'Continue Play': '继续游戏',
  'Hit Mission Targets To Select Mission': '击中左侧金色任务靶，选择任务',
  'Re-Fuel Ship': '穿过左侧燃料通道加油',
  'Waiting for Deployment': '准备发射',
  'Warning -- Low Fuel': '燃料不足，请补给',
  'Ship Re-Fueled': '燃料已补满',
  'Wormhole Opened': '虫洞已开启',
  'Enter Wormhole': '进入虫洞',
  'Enter Black Hole': '进入黑洞',
  'Hit Fuel Targets': '击中燃料靶',
  'Hit Yellow Wormhole': '进入黄色虫洞',
  'Hit Red Wormhole': '进入红色虫洞',
  'Hit Green Wormhole': '进入绿色虫洞',
  'Upgrade Flags': '升级旋转旗门',
  'Upgrade Launch Bumpers': '升级发射碰撞柱',
  'Upgrade Attack Bumpers': '升级攻击碰撞柱',
  'Hit Space Warp Rollover': '穿过空间跃迁开关',
  'Shoot Ball Up Fuel Chute': '将球送入左侧燃料通道',
  'Hit Hyperspace Chute or Launch Ramp': '命中超空间通道或发射坡道',
  'Hit Launch Ramp': '进入紫色发射坡道',
  'Hit Flags': '击中旋转旗门',
  'Hit Worm Hole': '进入虫洞',
  'Mission Aborted': '任务中止',
  'Fill Right Hazard Banks': '点亮右侧危险区全部靶灯',
  'Hyperspace Launch': '进入超空间通道',
  Wormhole: '虫洞穿越',
  'Replay Ball': '再打一球',
  'Re-Deploy': '重新部署',
  'Gravity Well': '引力井',
  'Bonus Hold': '保留奖励',
  'Flags Upgraded': '旋转旗门已升级',
  'Game Over': '本局结束',
};
const counts = {
  'Attack Bumpers Hits': '命中攻击碰撞柱',
  'Remote Attack Bumper Hits': '命中远端攻击碰撞柱',
  Launches: '发射',
  'Re-Entries': '重返航道',
  'Drop Targets': '击倒靶块',
  Targets: '命中目标',
  'Lane Passes': '穿过航道',
  'Lanes Passes': '穿过航道',
  'Out Lane Passes': '穿过外侧航道',
  'Rebound Hits': '命中弹射器',
  'Drop Target Hits': '击倒靶块',
  'Spot Target Hits': '命中固定靶',
};
const awards = {
  'Mission Accepted': '已接受任务',
  'Mission Completed': '任务完成',
  'Skill Shot': '技巧发射',
  'Crash Bonus': '落球奖励',
  'Gravity Normalized': '引力恢复正常',
  'Gravity Well': '引力井',
  'Black Hole': '黑洞',
  'Center Post': '中央挡柱',
  'Bonus Awarded': '获得奖励',
  'Extra Ball Available': '额外球已解锁',
  'Reflex Shot Award': '快速反击',
  'Hyperspace Bonus': '超空间奖励',
  'Jackpot Awarded': '获得头奖',
};
const rankNames = [
  '',
  'Cadet',
  'Ensign',
  'Lieutenant',
  'Captain',
  'Lt Commander',
  'Commander',
  'Commodore',
  'Admiral',
  'Fleet Admiral',
];
const missionNames = [
  '',
  '',
  'Target Practice',
  'Launch Training',
  'Re-Entry Training',
  'Science',
  'Stray Comet',
  'Black Hole',
  'Space Radiation',
  'Bug Hunt',
  'Alien Menace',
  'Rescue',
  'Satellite Retrieval',
  'Recon',
  'Doomsday Machine',
  'Cosmic Plague',
  'Secret',
  'Time Warp',
  'Maelstrom',
];
export function translate(s) {
  if (!s) return '';
  if (messages[s]) return messages[s];
  const progress = s.match(/^(.+?) Left: (\d+)$/);
  if (progress && counts[progress[1]]) return `${counts[progress[1]]}，还需 ${progress[2]} 次`;
  const award = s.match(/^(.+) (\d+)$/);
  if (award && awards[award[1]]) return `${awards[award[1]]} +${award[2]}`;
  const change = s.match(/^(Promotion|Demotion) to (.+)$/);
  if (change)
    return `${change[1] === 'Promotion' ? '晋升' : '降级'} · ${ranks[rankNames.indexOf(change[2])] || change[2]}`;
  const mission = s.match(/^(.+) Mission Selected$/);
  if (mission) return `已选择 · ${names[missionNames.indexOf(mission[1])] || mission[1]}`;
  return s
    .replace(/^Field Multiplier (\d+)x$/, '得分倍率 ×$1')
    .replace(/^Player (\d+) Shoot Again/, '玩家 $1 再打一球')
    .replace(/^Player (\d+)$/, '玩家 $1')
    .replace(/^Player (\d+)'s Score /, '玩家 $1 得分 ')
    .replace(/^High Score (\d+) /, '最高分第 $1 名 · ')
    .replace(/^Roll Flags: /, '旋转旗门 · ');
}
export function guidance(s) {
  const state = s.status;
  if (state === 'over') return ['本局结束', '按 F2 或点击「新局」再来一次'];
  if (s.tilt) return ['机台锁定', '本球操作已锁定，等待重新供球'];
  if (state === 'drain') return ['本球结算', translate(s.info) || '等待下一颗球'];
  if (state === 'intro' || state === 'loading') return ['准备就绪', '机台正在供球'];
  if (state === 'ready')
    return s.pull ? ['正在蓄力', '松开发射，瞄准技巧灯'] : ['等待发射', '按住蓄力，松开发射'];
  if (s.mode === 0) return ['技巧发射', '通过右侧亮灯航道'];
  const title = names[s.selected || origins[s.mode] || s.mode] || '任务指引';
  if (s.mode === 1 && s.fuel === 0 && s.mission === 'Re-Fuel Ship') return ['补充燃料', translate(s.mission)];
  if (s.selected && /^Launch Ramp To Accept/.test(s.mission)) return [title, '进入左侧紫色坡道，接受任务'];
  if (s.mission === 'Awaiting Deployment') return [title, '等待任务指令'];
  return [title, translate(s.mission) || '跟随球台指示灯'];
}
export function stateText(s) {
  if (s.tilt) return '机台锁定';
  if (s.status === 'ready')
    return s.pull ? `蓄力 ${Math.round(s.pull * 100)}% · 松开发射` : '按住空格蓄力，松开发射';
  if (s.status === 'live')
    return s.ball.height < -0.3
      ? '地下通道'
      : s.ball.field === 4
        ? '高架航道'
        : s.ball.height > 0.34
          ? '爬升中'
          : '飞行中';
  return {
    over: '本局结束',
    intro: '机台启动',
    drain: '落球结算',
    transfer: '通道传送',
    loading: '正在供球',
  }[s.status];
}
