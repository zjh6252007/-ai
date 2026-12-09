import test from 'node:test';
import assert from 'node:assert/strict';
import {PIRATES,BOUNTIES,CHEST,TOUCH,isChest} from './pirate-cards.mjs';
import {CARDS,rng} from './rules.mjs';
import {Stock,fillShop,clearShop,release} from './stock.mjs';
import {legal,observe,recruit,runGame,fight} from './engine.mjs';
import {planner} from './agents.mjs';
import {RecruitClock} from './clock.mjs';
import {tavernContext} from './recruit-effects.mjs';
import {gild,startPirates,endPirates,boxOrAdvance,spend,entered,onPurchase} from './piracy.mjs';
import {price} from './undead.mjs';
import {timerDemo,chestDemo,bountyLoopDemo} from './demos.mjs';
const p0=()=>({tier:3,seat:0,hp:36,gold:10,cost:8,hand:[],board:[],shop:[],discover:[]});
const pirate=(tag,g=false)=>{const c={...PIRATES.find(x=>x.tag===tag),stockCopies:0};if(g)gild(c);return c;};
const r=()=>0,nop=()=>{},ord=v=>v.board.map((_,i)=>i);
const play=(p,a,s=new Stock(),turn=1)=>{assert.ok(legal({...p,turn}).includes(a),a);const e=[];tavernContext(p,r,s,e,turn).execute(a);return e;};
test('catalog: 23 pirates; 22 shop entries, two dual-type; 5 two-gold tier 3 bounties; Sanders and chests excluded everywhere',()=>{
  assert.deepEqual(Array.from({length:7},(_,i)=>PIRATES.filter(c=>c.tier===i+1).length),[2,3,6,5,3,3,1]);
  assert.equal(CARDS.filter(c=>c.tribe==='海盗').length,22);
  assert.deepEqual(PIRATES.filter(c=>c.tribes.length===2).map(c=>c.tag),['hooktail','parrot']);
  assert.ok(BOUNTIES.length===5&&BOUNTIES.every(x=>x.tier===3&&price(x)===2));
  assert.ok(!CARDS.some(c=>c.tier===7||isChest(c)||c.bounty));
  assert.equal(new Stock().discover(7,r).length,0);
});
test('inexhaustible budget: 200 rerolls, t=0 through 99500, 310 unspent; timeout ticks chest exactly once',()=>{
  const q=timerDemo();assert.equal(q.start.gold,510);assert.equal(q.end.gold,310);
  assert.deepEqual(q.clock,{limitMs:100000,minGapMs:500,actions:200,endedAtMs:100000,reason:'timeout'});
  assert.ok(q.decisions.every((x,i)=>x.action==='roll'&&x.atMs===500*i));
  assert.equal(q.end.hand[0].left,4);
});
test('exclusive deadline, slow actions, legal formation moves cannot leak past timeout, new round resets',()=>{
  const c=new RecruitClock();assert.equal(c.slot(24),24);assert.equal(c.slot(1),524);
  assert.equal(c.slot(1000),1524);assert.equal(c.slot(98476),null);assert.throws(()=>c.slot(NaN));
  const p=p0(),s=new Stock();p.board=['bandit','wreck','mutineer'].map(t=>pirate(t));
  const ai={act:()=>({action:'end',delayMs:99999}),order:()=>[2,1,0]};
  const q=recruit(p,ai,1,r,r,true,s);assert.deepEqual(q.decisions.map(d=>[d.action,d.atMs]),[['move:2:0',99999]]);
  assert.deepEqual(p.board.map(c=>c.tag),['mutineer','bandit','wreck']);assert.equal(q.clock.reason,'timeout');
  const q2=recruit(p,{act:()=>({action:'end'}),order:ord},2,r,r,true,s);
  assert.equal(q2.clock.endedAtMs,0);assert.equal(q2.end.gold,4);
});
test('real economy loop still terminates: normal Privateer doubles Wealthy Bounty, 67 purchases/casts + 66 refreshes at cap',()=>{
  const q=bountyLoopDemo(),ops=q.decisions.map(d=>d.action.split(':')[0]);
  assert.deepEqual(['buy','cast','roll'].map(op=>ops.filter(x=>x===op).length),[67,67,66]);
  assert.equal(q.start.gold,5);assert.equal(q.end.gold,73);assert.equal(q.clock.reason,'timeout');assert.equal(q.clock.actions,200);
  assert.ok(q.decisions.filter(d=>d.action==='cast:0').every(d=>d.events.filter(e=>e.type==='bounty-resolve').length===2&&d.goldAfter-d.goldBefore===4));
});
test('a mandatory discover at the deadline auto-settles stock, never consumes a late player action',()=>{
  const p=p0(),s=new Stock();p.discover=s.discover(4,r);p.choiceKind='triple';
  const q=recruit(p,{act:()=>({action:'discover:1',delayMs:100000}),order:ord},1,r,r,true,s,()=>s.verify([p]));
  assert.equal(q.decisions.length,0);assert.equal(q.end.hand.length,1);assert.equal(q.end.discover.length,0);
  assert.ok(q.automatic.some(x=>x.type==='timeout-discover'));release(p,s);s.verify([]);
});
test('all eight AI seats may time out and still enter combat each round, without affecting the next seat',()=>{
  const ai={...planner,hero:offer=>offer.find(h=>h.id!=='afkay').id,act:()=>({action:'end',delayMs:100000})};
  const g=runGame(77,Array(8).fill(ai),{auditStock:true});
  assert.equal(g.turns,60);assert.ok(g.history.every(h=>h.recruit.length===8&&h.battles.length===4&&h.recruit.every(x=>x.clock.reason==='timeout'&&!x.decisions.length)));
});
test('five owner turn ends: no early payout; fifth turn upgrade applies to golden reward; new chest is unplayable',()=>{
  const a=chestDemo();assert.deepEqual(a.map(rec=>rec.automatic.find(e=>e.type==='chest-tick').left),[4,3,2,1,0]);
  assert.equal(a[0].decisions[0].events.find(x=>x.type==='chest-gain').left,5);
  assert.ok(a.slice(0,4).every(x=>isChest(x.end.hand[0])&&!legal(x.end).includes('play:0')));
  assert.ok(a[4].decisions.some(x=>x.action==='level'));assert.equal(a[4].end.tier,3);
  const c=a[4].end.hand[0];assert.ok(c.golden&&c.tier===3&&c.stockCopies===0);assert.equal(a[4].end.hand.length,1);
});
test('opening at any normal tier, full hand replacement, single chest, normal/golden acceleration, no duplicate end tick',()=>{
  for(let tier=1;tier<=6;tier++)for(let seed=0;seed<50;seed++){
    const p=p0(),rr=rng(seed);p.tier=tier;p.hand=Array.from({length:9},()=>({...BOUNTIES[0]}));const es=[];
    const log=e=>es.push(e),step=(tag,g)=>boxOrAdvance(p,pirate(tag,g),rr,p.board,log);
    step('blaster',false);assert.equal(p.hand.length,10);assert.equal(p.hand.at(-1).left,5);
    step('mutineer',true);step('blaster',false);assert.equal(p.hand.at(-1).left,2);
    endPirates(p,rr,7,log);endPirates(p,rr,7,log);assert.equal(p.hand.at(-1).left,1);
    step('mutineer',false);const reward=p.hand.at(-1);assert.ok(reward.golden&&reward.tier<=tier&&reward.tier>=1);assert.equal(p.hand.length,10);
    assert.equal(es.filter(x=>x.type==='chest-open').length,1);
    step('blaster',false);assert.equal(p.hand.filter(isChest).length,0);assert.equal(es.at(-1).fit,false);
  }
});
test('combat-earned chest starts at five AFTER previous recruit end; gold Mutineer advances existing chest by two',()=>{
  const p=p0();p.board=[pirate('mutineer',true)];const foe={tier:2,board:[{name:'墙',tier:1,atk:20,hp:100}]};
  endPirates(p,r,4,nop);fight(p,foe,r,true,{persist:[true,false]});assert.equal(p.hand[0].left,5);
  endPirates(p,r,5,nop);assert.equal(p.hand[0].left,4);
  fight(p,foe,r,true,{persist:[true,false]});assert.equal(p.hand[0].left,2);
});
test('normal/golden bounties: without-replacement targets, correct stats, modal-tribe minion, money, nonstacking double/triple',()=>{
  for(const [priv,m] of [[null,1],[false,2],[true,3]]){
    const p=p0(),s=new Stock();p.board=['crew','cleave','bandit','blaster'].map(t=>pirate(t));if(priv!==null)p.board.push(pirate('privateer',priv),pirate('privateer'));
    for(let k=0;k<5;k++){
      const before=p.board.reduce((v,c)=>[v[0]+c.atk,v[1]+c.hp],[0,0]);const old=p.gold;
      p.hand.unshift({...BOUNTIES[k]});const es=play(p,'cast:0',s);assert.equal(es.filter(e=>e.type==='bounty-resolve').length,m);
      const after=p.board.reduce((v,c)=>[v[0]+c.atk,v[1]+c.hp],[0,0]);
      if(k<3)assert.deepEqual(after.map((z,i)=>z-before[i]),[[0,16*m],[16*m,0],[6*m,6*m]][k]);
      if(k===3)assert.ok(p.hand.length>0&&p.hand.every(c=>c.tribe==='海盗'));
      if(k===4)assert.equal(p.gold-old,2*m);
    }s.verify([p]);
  }
});
test('cheap crew, haggler, banker, recurring spend, freedom, ballad and cannon economy',()=>{
  const p=p0();p.board=[pirate('banker',true),pirate('haggler'),pirate('courier'),pirate('rogers'),pirate('freedom'),pirate('cannon')];
  p.shop=[pirate('crew'),{...BOUNTIES[4]},pirate('parrot')];assert.equal(price(p.shop[0]),2);startPirates(p,r);
  assert.equal(p.shop.filter(c=>c.discount).length,2);play(p,'activate:0');assert.equal(p.gold,9);
  assert.ok(!legal({...p,turn:1}).includes('activate:0'));assert.ok(p.shop.every(c=>price(c)>=0&&price(c)<=1));
  spend(p,8,r,nop);assert.equal(p.turnSpent,9);assert.equal(p.hand[0].bounty,true);assert.equal(p.board[2].atk,5);
  onPurchase(p,3);assert.equal(p.board[2].atk,5);onPurchase(p,0);assert.equal(p.board[2].atk,9);
  p.hand.unshift(pirate('ballad'));const hp=p.board[2].hp;play(p,'play:0:board:2');assert.equal(p.board[2].hp,hp+11);
  endPirates(p,r,1,nop);assert.equal(p.capBonus,1);startPirates(p,r);assert.equal(p.turnSpent,0);
  endPirates(p,r,2,nop);assert.equal(p.capBonus,1);spend(p,1,r,nop);assert.equal(p.board[2].atk,12);
});
test('golden conversion and spell hooks: Goldrunner, Peggy, Surfer, Hooktusk, Hooktail, Captain, Golden Touch, Sanders',()=>{
  const p=p0(),s=new Stock();p.board=[pirate('peggy'),pirate('surfer'),pirate('hooktusk')];
  p.hand=[pirate('goldrunner'),pirate('sanders')];play(p,'play:0');assert.ok(p.board.at(-1).golden&&p.board.at(-1).divine);
  assert.ok(!p.goldPlayed&&!p.discover.length);play(p,'play:0:board:1');assert.ok(p.board[1].golden);
  const a=p.board[0].atk;endPirates(p,r,2,nop);assert.equal(p.board[0].atk,a+4*3);
  p.hand=[pirate('crew',true)];play(p,'play:0',s);assert.equal(p.goldPlayed,1);
  const b=p.board[0].atk,ht=p.board[2].atk;play(p,'discover:0',s);assert.equal(p.board[0].atk,b+3);assert.equal(p.board[2].atk,ht);
  const q=p0();q.board=[pirate('hooktail'),pirate('captain'),pirate('peggy',true),{...CARDS[0],stockCopies:0}];
  q.shop=[pirate('crew')];q.hand=[{...TOUCH}];const old=q.board.map(c=>c.atk);
  play(q,'cast:0');assert.ok(q.shop[0].golden);assert.deepEqual(q.board.map((c,i)=>c.atk-old[i]),[4,4,4,1]);
  entered(q.board,r);assert.equal(q.board[0].atk,old[0]+8);
});
test('pursuer sale refreshes, includes two or four 1-gold bounties, extras survive a freeze then depart on refresh',()=>{
  for(const gold of [true,false]){
    const p=p0(),s=new Stock();p.board=[pirate('pursuer',gold)];fillShop(p,s,r);
    const q=recruit(p,{act:v=>({action:v.board.length?'sell:0':'freeze-end'}),order:ord},3,r,r,true,s);
    assert.equal(q.decisions[0].goldAfter-q.decisions[0].goldBefore,1);assert.ok(p.frozen);
    assert.deepEqual(q.decisions.slice(-2).map(d=>[d.action,d.atMs]),[['freeze',500],['end',1000]]);
    const xs=p.shop.filter(c=>c.extra);assert.equal(xs.length,gold?4:2);assert.ok(xs.every(c=>c.bounty&&price(c)===1));
    fillShop(p,s,r);assert.deepEqual(p.shop.filter(c=>c.extra),xs);clearShop(p,s);s.verify([p]);
  }
});
test('cleave hits both neighbours; Rally/Wreck generate bounties; Parrot tracks dealt damage across battles and ignores shields',()=>{
  const p=p0(),foe=p0();p.board=[pirate('cleave'),pirate('bandit'),pirate('wreck')];
  foe.board=[pirate('wreck'),pirate('crew'),pirate('wreck')];const b=fight(p,foe,r,true,{persist:[true,false]});
  assert.equal(b.events.filter(x=>x.type==='cleave').length,2);assert.ok(b.events.some(x=>x.type==='rally-bounty'));
  p.board=[pirate('wreck')];foe.board=[{...pirate('crew'),atk:99,hp:99}];
  const w=fight(p,foe,r,true,{persist:[true,false]});assert.ok(w.events.some(x=>x.team===0&&x.type==='wreck-bounty'));assert.ok(p.hand.every(c=>c.bounty));
  p.board=[{...pirate('parrot'),atk:35}];p.hand=[];foe.board=[{...pirate('crew'),atk:99,divine:true}];
  fight(p,foe,r,true,{persist:[true,false]});assert.ok(!p.hand.length&&!p.board[0].progress);
  delete foe.board[0].divine;for(let i=0;i<2;i++)fight(p,foe,r,true,{persist:[true,false]});
  assert.equal(p.hand.length,1);assert.equal(p.hand[0].id,TOUCH.id);assert.ok(p.board[0].missionDone);
});
