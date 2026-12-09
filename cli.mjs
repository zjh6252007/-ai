import {readFileSync,writeFileSync} from 'node:fs';
import {actor,weightHash} from './learned-policy.mjs';
import {turn24} from './scheduled-level.mjs';
import {IDS,makeProfile,defaultRules} from './rule-profiles.mjs';
import {eligible} from './lobby-sampling.mjs';
import {rng,shuffled} from './rules.mjs';
import {CURVE_ID,curveBuyer} from './curve-buyer.mjs';
import {loadModel} from './selfplay.mjs';
import {defaultModelURL} from './default-model.mjs';
import {isNoHeroRuleset,startingHealth} from './rules.mjs';
import {HEROES,byHero} from './hero-roster.mjs';
import {runGame,fight} from './engine.mjs';
import {planner,baseline,greedy} from './agents.mjs';
import {label} from './stock.mjs';
import {UNDEAD,RITUAL,TOMBS,PACK} from './undead.mjs';
import {QLIST,QUILBOARS,GOLEM} from './quilboar.mjs';
import {DLIST,isDemon,STAFF,MADNESS,FODDER} from './demon-cards.mjs';
import {dragonCards,isDragon} from './dragon-cards.mjs';
import {beastCards,isBeast} from './beast-cards.mjs';
import {mechCards,isMech} from './mech-cards.mjs';
import {elementalCards,isElemental} from './elemental-cards.mjs';
import {NLIST,NEUTRALS,TRIBES} from './neutral.mjs';
import {Stock,tavernSpells} from './stock.mjs';
import {SPELLS} from './spell-cards.mjs';
import {pairedSpellsDemo} from './spell-demos.mjs';
const showSpell=c=>console.log(c.id+' | '+c.tier+'星 '+c.name+' | '+c.cost+(c.tag==='dig'?'生命':'金')+' | '+c.text+(c.requiresTribe?' | 本局需开'+c.requiresTribe:'')+(c.duos?' | 双打':'')+(c.tier===7?' | 仅特殊来源':''));
import {LIST,BOUNTIES,TOUCH,CHEST} from './pirate-cards.mjs';
import {timerDemo,chestDemo,bountyLoopDemo,sargerasDemo} from './demos.mjs';

const args=process.argv.slice(2), cmd=args.shift()??'game';
function opt(key,def){const i=args.indexOf('--'+key);if(i<0)return def;
  if(!args[i+1] || args[i+1].startsWith('--'))throw Error('Missing --'+key+' value');return args[i+1];}
function num(key,def,min,max){let n=Number(opt(key,def));if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('Invalid --'+key);return n;}
// Display only: archived replays retain their historical draft.
const legacyHero=id=>({warden:'守门人',smith:'铸甲师',blade:'铸刃师',broker:'经纪人'}[id]??id);
const verb={power:'英雄技能',freeze:'冻结',move:'换位',activate:'发动',level:'升本',roll:'刷新',buy:'购买',cast:'施放',play:'打出',sell:'出售',end:'结束',discover:'发现选择','freeze-end':'冻结并结束'};
function seaEvent(e){
  if(['coiler-summon','rat-summon','turtle-summon','cub-summon','monkey-summon','tabby-summon'].includes(e.type))return e.source+' 召唤 '+(e.name??e.card);
  if(['dragon-gain','beast-spell','gryphon-gain','loti-seven','chameleon-copy'].includes(e.type))return e.source+' → '+e.card;
  if(e.type==='magnetize')return e.source+(e.mirrored?' 复制吸附到 ':' 磁力吸附到 ')+e.target;
  if(e.type==='prototype-summon'||e.type==='astral-summon'||e.type==='microbot-summon')return e.source+' 召唤 '+(e.name??e.card)+(e.atk!==undefined?' '+e.atk+'/'+e.hp:'');
  if(e.type==='magnetic-reward'||e.type==='mech-spell')return e.source+'：'+(e.fit?'获得':'手满，失去')+e.card;
  if(e.type==='obsidian-rally')return e.source+' 的进击对 '+e.target+' 造成 '+e.amount+' 点伤害';
  if(e.type==='combat-cast')return e.source+' 施放闪亮的戒指（+'+e.atk+'/+'+e.hp+'）';
  if(e.type==='dragon-mission')return e.source+' 达成使命，永久获得圣盾';
  if(e.type==='shield-lost')return e.source+' 失去圣盾';
  if(e.type==='hero-power')return e.source+' 使用'+e.skill+(e.target?' → '+e.target:'');
  if(e.type==='hero-buff')return e.source+' → '+e.target+' +'+e.atk+'/+'+e.hp;
  if(e.type==='sulfuras-unlocked')return '购买满 12 张牌，已解锁萨弗拉斯';
  if(e.type==='wingmen')return '左膀右臂：'+e.source+' 立即攻击';
  if(e.type==='hero-offer')return e.source+'：'+e.options.join(' / ');
  if(e.type==='hero-damage')return e.source+'：英雄受到 '+e.amount+' 点伤害'+(e.rewound?'（已回溯）':'');
  if(e.type==='fodder')return e.source+' 吞食恶魔饲料：+'+e.atk+'/+'+e.hp;
  if(e.type==='consume')return e.source+' 吞食 '+e.target+(e.factor===2?'（双倍属性）':'');
  if(e.type==='golden-demon'||e.type==='demon-spell-gain')return e.source+'：'+(e.fit?'获得':'手满，失去')+(e.type==='golden-demon'?'金色·':'')+e.card;
  if(e.type==='chest-gain')return e.fit?'获得上锁宝箱（5 回合）':'手牌已满，未获得宝箱';
  if(e.type==='chest-tick')return '上锁宝箱：剩 '+e.left+' 回合';
  if(e.type==='chest-open')return '宝箱开启：酒馆 '+e.openingTier+' 星 → 金色·'+e.card+'（'+e.tier+' 星）';
  if(e.type==='bounty-resolve')return e.card+' 结算 '+e.copy+'/'+e.total;
  if(e.type==='gem-power')return e.source+'：本局每颗鲜血宝石现在提供 +'+e.power[0]+'/+'+e.power[1];
  if(e.type==='gem-gain')return e.source+'：'+(e.fit?'获得':'手满，失去')+e.card;
  if(e.type==='blood-gem')return e.source+' → '+e.target+'：+'+e.atk+'/+'+e.hp+(e.permanent?'（保留）':'（仅本次战斗）');
  if(e.type==='discard')return e.source+'：弃掉'+e.target;
  if(e.type==='gold-cap')return '额外铸币上限：+'+e.bonus;
  if(e.type==='spend-trigger')return e.source+'：累计花费达到 '+e.threshold+' 金';
  if(e.type==='timeout-discover')return '超时自动结算发现：'+e.card;
}
function show(g,seat,focus){
  const d=(g.seats??g.draft)[seat];
  console.log('种子 '+g.seed+' | '+g.ruleset+' | 观察 '+(seat+1)+' 号位（'+d.policy+'）');
  if(g.learning)console.log('自博弈模型：'+g.learning.schema+'，本架构 '+g.learning.games+' 局训练，权重 '+g.learning.sha256.slice(0,12));
  if(g.activeTribes)console.log('本局种族：'+(g.activeTribes.join('、')||'仅中立'));
  if(d.hero&&d.initialArmor!==undefined)console.log('选英雄：'+d.offer.map(id=>byHero.get(id)?.name??id).join(' / ')+' → '+byHero.get(d.hero).name+'｜'+(d.initialHealth??30)+' 生命，'+d.initialArmor+' 护甲');
  else if(d.hero)console.log('历史选英雄：'+d.offer.map(legacyHero).join(' / ')+' → '+legacyHero(d.hero));
  else console.log(d.initialHealth===undefined?'无英雄对局：全员 45 生命，无英雄技能。':`无英雄对局：全员 ${d.initialHealth} 生命，${d.initialArmor} 初始护甲，无英雄技能。`);
  if(focus>g.turns)throw Error('本局共 '+g.turns+' 回合');
  for(const h of g.history){
    if(focus && h.turn!==focus)continue;
    const rec=h.recruit.find(x=>x.seat===seat);
    if(!rec){if(focus)console.log('该席位已淘汰');continue;}
    const b=h.battles.find(b=>b.left===seat || (!b.ghost && b.right===seat));
    const side=b?Number(b.left!==seat):0;
    const outcome=b?'对 '+((side?b.left:b.right)+1)+' 号'+(b.ghost?'的残影':'')+'：'+(b.winner===-1?'平局':b.winner===side?'胜，造成 '+b.damage+' 伤害':'负，受到 '+b.damage+' 伤害'):rec.end.hp<=0?'招募阶段淘汰':'无需战斗';
    const capped=b?.rawDamage>b?.damage?'（原始 '+b.rawDamage+'，封顶 '+b.damageCap+'）':'';
    console.log('回合 '+String(h.turn).padStart(2)+' | '+rec.start.gold+' 金 | 酒馆 '+rec.end.tier+' | '+outcome+capped+' | 生命 '+rec.start.hp+' → '+h.hp[seat]+(h.armor?' | 护甲 '+rec.start.armor+' → '+h.armor[seat]:''));
    if(focus){
      console.log('  商店：'+rec.start.shop.map(x=>x.name).join('、'));
      for(const d of rec.decisions){
        const [op,from,to]=d.action.split(':');
        console.log('  '+(d.atMs!==undefined?(d.atMs/1000).toFixed(1)+'s ':'')+verb[op]+(op==='move'?' '+(+from+1)+' → '+(+to+1):'')+(d.card?' '+d.card:'')+'（'+d.goldBefore+'→'+d.goldAfter+' 金）：'+d.reason);
        for(const e of d.events??[]){
          if(seaEvent(e))console.log('    '+seaEvent(e));
          if(e.type==='neutral-offer')console.log('    发现候选：'+e.options.join(' / '));
          if(e.type==='steal'||e.type==='robber-copy'||e.type==='neutral-gain')console.log('    '+e.source+' → '+(e.target??e.card));
          if(e.type==='recruit-death')console.log('    招募阶段死亡：'+e.source+'，来源：'+({tombs:'惊扰墓穴',maw:'噬渊施法者',skulker:'墓地潜伏者',robber:'变装盗墓贼'}[e.reason]??e.reason));
          if(e.type==='undead-offer')console.log('    '+({tombs:'惊扰墓穴',maw:'噬渊施法者'}[e.kind])+'发现：'+e.options.join(' / '));
          if(['shade','corpse','weaver','mission'].includes(e.type))console.log('    '+e.source+'：亡灵额外攻击 +'+e.amount+'（本局累计 +'+e.total+'）');
          if(e.type==='skulker-gold')console.log('    消灭目标后获得 '+e.amount+' 金');
          if(e.type==='winter-spell')console.log('    '+e.source+'：'+(e.fit?'获得':'手牌满，失去')+e.card);
          if(e.type==='undead-aura')console.log('    本局你的亡灵攻击加成：+'+e.total);
          if(e.type==='ritual-gain')console.log('    邪恶仪式进入手牌 ×'+e.count+(e.burned?'；手满溢出 '+e.burned:''));
          if(e.type==='ritual-cast')console.log('    目标：'+e.target+'（'+(e.zone==='shop'?'酒馆':'场上')+'）；附加亡语层数 '+e.stacks+'；此刻不召唤');
          if(e.type==='reward-burned')console.log('    手牌已满，三连奖励溢出');
          if(e.type==='triple')console.log('    三连 → 金色·'+e.name+' '+e.atk+'/'+e.hp+'，回到手中');
          if(e.type==='offer')console.log('    '+e.tier+' 星发现：'+(e.options.join(' / ')||'库存已空，本次无候选'));
        }
      }
      if(rec.clock)console.log('  招募'+(rec.clock.reason==='timeout'?'到时':'结束')+'：'+rec.clock.endedAtMs/1000+' / 100 秒，'+rec.clock.actions+' 次操作，剩 '+rec.end.gold+' 金');
      for(const e of rec.automatic??[])if(seaEvent(e))console.log('    '+seaEvent(e));
      for(const e of b?.events??[])if(e.team===side&&seaEvent(e))console.log('    战斗：'+seaEvent(e));
      console.log('  从左到右：'+rec.end.board.map(x=>label(x)+' '+x.atk+'/'+x.hp).join('，'));
      for(const e of b?.events??[])if(e.team===side && ['reborn','bonehead-summon','ritual-summon','scarlet-buff'].includes(e.type)){
        const info={'reborn':'复生','bonehead-summon':'自身亡语召唤','ritual-summon':'仪式亡语召唤','scarlet-buff':'亡语强化'};
        console.log('    第 '+e.hit+' 次交锋：'+e.source+' → '+info[e.type]+' '+(e.type==='scarlet-buff'?e.target+' +'+e.attack+'/+'+e.health:e.name+' '+e.atk+'/'+e.hp));
      }
    }
  }
  console.log('最终排名（席位）：'+g.rank.map(s=>(s+1)+'号').join(' > '));
  console.log('共 '+g.turns+' 回合 | '+(g.end==='last-standing'?'仅一人存活':'达到回合上限，按血量判定')+' | 观察席位第 '+(g.rank.indexOf(seat)+1)+' 名');
}
try{
  const seed=num('seed',42,0,4294967295);
  const arg=opt('tribes',null),activeTribes=arg===null?undefined:arg==='无'?[]:arg.split(/[,，、]/).map(t=>t.trim());
  if(cmd==='heroes'){for(const h of HEROES)console.log(h.name+'｜'+startingHealth()+' 生命｜'+h.armor+' 护甲｜'+h.power+'（'+(h.cost==null?'被动':h.cost+' 金')+'）：'+h.text);}
  else if(cmd==='spells'){const s=new Stock(activeTribes??TRIBES);
    const list=tavernSpells(num('tier',6,1,6),s.active,args.includes('--paired'));list.forEach(showSpell);
    console.log('符合条件的常规法术：'+list.length+' 张。');
    if(args.includes('--special'))SPELLS.filter(c=>c.tier===7).forEach(showSpell);
  }else if(cmd==='pool'){const s=new Stock(activeTribes??TRIBES,args.includes('--paired'));console.log('本局种族：'+(s.active.join('、')||'仅中立'));
    for(const c of NEUTRALS.filter(c=>c.requiresTribe))console.log(c.name+'（'+c.requiresTribe+'）：'+(s.left.has(c.name)?'入池':'排除'));
    console.log('常规野猪人：'+s.cards.filter(c=>c.tribe==='野猪人').length+' 种；囚牢恶霸（7星）：仅特殊来源。');
    console.log('常规恶魔：'+s.cards.filter(isDemon).length+' 种；萨格拉斯的勇士（7星）：仅特殊来源。');
    console.log('常规龙：'+s.cards.filter(isDragon).length+' 种（含双种族）；黑曜石掠夺者（7星）：仅特殊来源。');
    console.log('常规野兽：'+s.cards.filter(isBeast).length+' 种；坚韧的科多兽（7星）：仅特殊来源。');
    console.log('常规机械：'+s.cards.filter(isMech).length+' 种（含双种族）；极性B-Box拳手（7星）：仅特殊来源。');
    console.log('常规元素：'+s.cards.filter(isElemental).length+' 种（含双种族）；石器时代顽石（7星）：仅特殊来源。');
    console.log('可用普通随从：'+s.cards.length+' 种。');
  }else if(cmd==='paired-spells-demo'){
    const d=pairedSpellsDemo(seed);console.log('双人招募演示：'+d.played.join(' → ')+'。');
    console.log('自己的手牌：'+d.me.join('、')+'；队友收到：'+d.partner.join('、')+'。');
  }else if(cmd==='demon-demo'){
    const d=sargerasDemo();console.log('特殊场景：萨格拉斯的勇士（7星，不进常规酒馆）。');
    console.log('酒馆中的'+d.name+'：'+d.before.join('/')+' → 战吼后 '+d.afterCry.join('/')+' → 战斗亡语后 '+d.afterDeath.join('/')+'。');
  }else if(cmd==='golem-demo'){
    const boss={...QUILBOARS.find(c=>c.tag==='prison')};
    const b=fight({tier:6,board:[boss]},{tier:6,board:[{name:'测试对手',tier:1,atk:9,hp:26}]},()=>0,true);
    const g=b.events.find(e=>e.type==='prison-golem');console.log('特殊场景：普通七星囚牢恶霸召唤 '+g.atk+'/'+g.hp+' 的'+GOLEM.name+'。');
    for(const x of b.hits)console.log(x.attacker+' → '+x.target+'；目标剩余生命 '+x.targetHp);
  }else if(cmd==='timer-demo'){
    const q=timerDemo();console.log('压力场景：'+q.start.gold+' 金，一直刷新；间隔 '+q.clock.minGapMs/1000+' 秒。');
    console.log('首个操作 '+q.decisions[0].atMs/1000+' 秒，末个操作 '+q.decisions.at(-1).atMs/1000+' 秒，共 '+q.clock.actions+' 次。');
    console.log('第 '+q.clock.endedAtMs/1000+' 秒强制结束，剩 '+q.end.gold+' 金；宝箱剩 '+q.end.hand[0].left+' 回合。');
    const loop=bountyLoopDemo();
    console.log('组合场景（固定商店抽样）：骄傲的私掠者 + 财富悬赏令，起始 '+loop.start.gold+' 金；'+loop.clock.actions+' 次操作，到时剩 '+loop.end.gold+' 金。');
  }else if(cmd==='chest-demo'){
    const drakkari=args.includes('--golden-drakkari')?2:args.includes('--drakkari')?1:0;
    for(const [i,q] of chestDemo({drakkari}).entries()){
      const e=[...q.decisions.flatMap(d=>d.events),...q.automatic].map(seaEvent).filter(Boolean);
      console.log('第 '+(i+1)+' 回合｜酒馆 '+q.end.tier+' 星｜'+e.join('；'));
    }
  }else if(cmd==='special-demo'){
    const get=tag=>({...UNDEAD.find(c=>c.tag===tag)}),left=get('corpse');
    left.atk=11;left.hp=7;left.rituals=1;
    const g=fight({tier:6,board:[left,get('salvager')]},{tier:6,board:[{name:'测试对手',tag:'',atk:90,hp:400,tier:6}]},()=>0,true);
    console.log('特殊场景，不改动正常酒馆：缝合回收者（7星 16/4）');
    for(const e of g.events.filter(e=>e.team===0)){
      if(e.type==='salvager-destroy')console.log('开战消灭左邻：'+e.target);
      if(e.type==='salvaged-copy')console.log('亡语召回复制：'+e.name+' '+e.atk+'/'+e.hp+'，保留仪式层数 '+e.rituals+'（攻击含本局亡灵加成）');
    }
  }else if(cmd==='cards'){
    SPELLS.forEach(showSpell);
    for(const c of dragonCards)console.log(c.id+' | '+c.name+' | '+c.tier+'星 '+(c.tribes??[c.tribe]).join('/')+' '+c.atk+'/'+c.hp+' | '+c.text+' 金色：'+c.goldText+(c.kind==='token'?' | 衍生随从':c.tier===7?' | 仅特殊来源':''));
    for(const c of beastCards)console.log(c.id+' | '+c.name+' | '+c.tier+'星 野兽 '+c.atk+'/'+c.hp+' | '+c.text+' 金色：'+c.goldText+(c.kind==='token'?' | 衍生随从':c.tier===7?' | 仅特殊来源':''));
    for(const c of mechCards)console.log(c.id+' | '+c.name+' | '+c.tier+'星 '+(c.tribes??[c.tribe]).join('/')+' '+c.atk+'/'+c.hp+' | '+c.text+' 金色：'+c.goldText+(c.duos?' | 双打':'')+(c.tier===7||c.kind==='token'?' | 仅特殊来源':''));
    for(const c of elementalCards)console.log(c.id+' | '+c.name+' | '+c.tier+'星 元素 '+c.atk+'/'+c.hp+' | '+c.text+(c.duos?' | 双打':'')+(c.tier===7||c.stockCopies===0?' | 仅特殊来源':''));
    for(const c of DLIST)console.log(c.id+' | '+c.name+' | '+c.tier+'星 '+c.tribes.join('/')+' '+c.atk+'/'+c.hp+' | '+c.text+' 金色：'+c.goldAtk+'/'+c.goldHp+' '+c.goldText+(c.tier===7?' | 仅特殊来源':''));
    console.log(FODDER.name+' | 衍生随从 2/2 | 在酒馆中喂给随机友方恶魔，并补位。');
    for(const u of UNDEAD)console.log(u.id+' | '+u.name+' | '+u.tier+'星 | '+u.atk+'/'+u.hp+'，金色 '+2*u.atk+'/'+2*u.hp+(u.tier===7?' | 仅特殊来源，不进常规酒馆':'')+(PACK.find(x=>x.id===u.id)?' | '+PACK.find(x=>x.id===u.id).text:''));
    for(const c of QLIST)console.log(c.id+' | '+c.name+' | '+c.tier+'星 野猪人 '+c.atk+'/'+c.hp+' | '+c.text+' 金色：'+c.goldAtk+'/'+c.goldHp+' '+c.goldText+(c.tier===7?' | 仅特殊来源':''));
    for(const c of NLIST)console.log(c.id+' | '+c.name+' | '+c.tier+'星 中立 '+c.atk+'/'+c.hp+' | '+c.text+' 金色：'+c.goldText+(c.requiresTribe?' | 仅'+c.requiresTribe+'对局':'')+(c.tier===7?' | 仅特殊来源':''));
    for(const c of LIST)console.log(c.id+' | '+c.name+' | '+c.tier+'星 '+c.tribes.join('/')+' | '+c.atk+'/'+c.hp+' | '+c.text+' 金色：'+c.goldAtk+'/'+c.goldHp+' '+c.goldText+(c.tier===7?' | 仅特殊来源':''));
    console.log(CHEST.name+' | 衍生 | 回合末倒数5次，按开启时酒馆等级或以下获得一张金色随从。');
  }else if(cmd==='game'||cmd==='replay'){
    let seat=num('seat',1,1,8)-1, focus=num('round',0,0,60);
    let g;
    if(cmd==='game'){
      const mode=opt('policy','learned'),fixed=IDS.includes(mode)||mode==='four-mix'||mode==='pirate';
      if(!['learned','planner',CURVE_ID,...IDS,'four-mix','pirate'].includes(mode))throw Error('策略选项：learned、planner、'+[CURVE_ID,...IDS,'four-mix','pirate'].join('、'));
      const rulesFile=opt('tribe-rules',null);
      if(rulesFile&&!['balanced','four-mix'].includes(mode))throw Error('--tribe-rules 仅用于综合 AI');
      const tribeRules=rulesFile?JSON.parse(readFileSync(rulesFile,'utf8')):defaultRules;
      if(mode!=='learned'&&args.includes('--model'))throw Error('--model 仅用于 learned 策略');
      const model=mode==='learned'?loadModel(opt('model',defaultModelURL())):null;
      const plan=opt('level-plan','model');if(!['model','2,4'].includes(plan))throw Error('--level-plan: model 或 2,4');
      const ruleSeat=args.includes('--rule-seat')?num('rule-seat',1,1,8)-1:-1;
      if(fixed&&ruleSeat>=0)throw Error('--rule-seat 与固定 AI 模式不叠加');
      if((fixed||mode===CURVE_ID||ruleSeat>=0)&&plan!=='model')throw Error('固定开局策略不能叠加');
      const seats=Array.from({length:8},(_,i)=>{if(fixed)return makeProfile(mode==='four-mix'?IDS[i%IDS.length]:mode,tribeRules);
        if(mode===CURVE_ID||i===ruleSeat)return curveBuyer;
        const policy=model?actor(model):planner;return plan==='2,4'?turn24(policy):policy;});
      const lobby=activeTribes??(mode==='pirate'?['海盗',...shuffled(eligible.filter(t=>t!=='海盗'),rng((seed^0x716fec31)>>>0)).slice(0,4)]:undefined);
      if(mode==='pirate'&&!lobby.includes('海盗'))throw Error('海盗 AI 只参加开放海盗的对局');
      g=runGame(seed,seats,{auditStock:args.includes('--audit-stock'),activeTribes:lobby,heroes:!fixed&&!isNoHeroRuleset(model?.ruleset)&&!args.includes('--no-heroes')});
      if(model)g.learning={games:model.games,schema:model.schema,sha256:weightHash(model)};
    }else g=JSON.parse(readFileSync(opt('in','example-replay.json'),'utf8'));
    if(args.includes('--quilboars')){
      const moments=g.history.flatMap(h=>h.recruit.map(r=>({h,r})));
      const x=moments.find(({r})=>r.decisions.some(d=>d.events.some(e=>e.type==='gem-power')))??moments.find(({r})=>r.decisions.some(d=>d.events.some(e=>e.type==='blood-gem'||e.type==='gem-gain')));
      if(x){seat=x.r.seat;focus=x.h.turn;console.log('野猪人复盘｜鲜血宝石的强度与去向');}else console.log('本局没有相关招募片段。');
    }
    if(args.includes('--neutrals')){
      const names=new Set(NEUTRALS.filter(c=>c.requiresTribe).map(c=>c.name));
      const moments=g.history.flatMap(h=>h.recruit.map(r=>({h,r}))),x=moments.find(({r})=>r.decisions.some(d=>d.action.startsWith('play:')&&names.has(d.card?.replace('金色·',''))))
        ??moments.find(({r})=>r.decisions.some(d=>d.events.some(e=>e.type==='steal'||e.type==='neutral-offer')));
      if(x){seat=x.r.seat;focus=x.h.turn;console.log('中立复盘｜本局真实招募');}else console.log('本局没有打出条件中立牌或触发相关发现、偷取。');
    }
    if(args.includes('--pirates')){
      const moments=g.history.flatMap(h=>h.recruit.map(r=>({h,r})));
      const moment=moments.find(({r})=>r.automatic?.some(e=>e.type==='chest-open')||r.decisions.some(d=>d.events?.some(e=>e.type==='chest-open')))
        ??moments.find(({r})=>r.decisions.some(d=>d.events?.some(e=>e.type==='bounty-resolve')));
      if(moment){seat=moment.r.seat;focus=moment.h.turn;console.log('海盗复盘｜优先展示真实开箱回合');}
      else console.log('这局没有招募开箱或悬赏令片段。');
    }
    if(args.includes('--undead')){
      const moments=g.history.flatMap(h=>h.recruit.map(r=>({h,r})).filter(({r})=>r.decisions.some(d=>d.events?.some(e=>e.type==='ritual-cast'))));
      const moment=moments.find(({h,r})=>r.decisions.some(d=>d.events?.some(e=>e.type==='ritual-gain'))&&h.battles.some(b=>b.events?.some(e=>e.type==='ritual-summon' && (e.team===0?b.left===r.seat:!b.ghost&&b.right===r.seat))))??moments[0];
      if(moment){seat=moment.r.seat;focus=moment.h.turn;console.log('亡灵复盘｜招募、施法与战斗触发');}
      else console.log('这局没有施放邪恶仪式的回合。');
    }
    if(args.includes('--spotlight')){
      const candidates=g.history.flatMap(h=>h.recruit.filter(r=>r.decisions.some(d=>d.events?.some(e=>e.type==='triple')) && r.decisions.some(d=>d.action.startsWith('discover:'))).map(r=>({turn:h.turn,r})));
      const moment=candidates.find(x=>x.r.decisions.some(d=>d.reason.includes('先升本，再打出')))??candidates[0];
      if(moment){seat=moment.r.seat;focus=moment.turn;console.log('三连复盘｜本局真实决策');}
      else console.log('该局没有同回合完成三连与发现的片段。');
    }
    show(g,seat,focus);
    if(cmd==='game' && opt('out',null)){writeFileSync(opt('out'),JSON.stringify(g),'utf8');console.log('已保存回放：'+opt('out'));}
  }else if(cmd==='bench'){
    const n=num('games',100,1,10000);
    let sum=0,wins=0,top=0,limits=0;
    for(let i=0;i<n;i++){
      const seat=i%8, policies=Array(8).fill(baseline);policies[seat]=planner;
      const g=runGame((seed+i)>>>0,policies,{record:false,activeTribes}), place=g.rank.indexOf(seat)+1;
      sum+=place;wins+=place===1;top+=place<=4;limits+=g.end==='turn-limit';
    }
    console.log('1 个估值策略 vs 7 个随机购买基线 | 种子起点 '+seed+' | '+n+' 局轮换席位');
    console.log('平均名次 '+(sum/n).toFixed(2)+' | 前四 '+top+'/'+n+' | 第一 '+wins+'/'+n+' | 达到回合上限 '+limits+'/'+n);
  }else if(cmd==='compare'){
    const n=num('games',100,1,10000);
    let vs=0,control=0,w=0,t=0,l=0,limits=0;
    for(let i=0;i<n;i++){
      const s=(seed+i)>>>0,seat=i%8,ps=Array(8).fill(greedy);
      const before=runGame(s,ps,{record:false,activeTribes});ps[seat]=planner;
      const after=runGame(s,ps,{record:false,activeTribes});
      const a=after.rank.indexOf(seat)+1,b=before.rank.indexOf(seat)+1;
      vs+=a;control+=b;w+=a<b;t+=a===b;l+=a>b;limits+=after.end==='turn-limit';
    }
    console.log(n+' 对同种子同席位对局 | 另七席均为仅战力估值 | 起始种子 '+seed);
    console.log('平均名次：三连策略 '+(vs/n).toFixed(2)+'，对照 '+(control/n).toFixed(2)+'（越小越好）');
    console.log('与对照比：更高 '+w+'，相同 '+t+'，更低 '+l+' | 三连策略组上限判定 '+limits);
  }else throw Error('命令：game、replay、cards、timer-demo、chest-demo、special-demo、bench 或 compare（详见 README）');
}catch(e){console.error(e.message);process.exitCode=1;}
