import test from 'node:test';
import assert from 'node:assert/strict';
import {CARDS,rng} from './rules.mjs';
import {ELEMENTALS,el,isElemental} from './elemental-cards.mjs';
import {Stock,acquire,sevens,release,fillShop,clearShop} from './stock.mjs';
import {spell,BATTLECRIES} from './spell-cards.mjs';
import {hasRattle} from './triggers.mjs';
import {elementEnd} from './elementals.mjs';
import {tavernContext} from './recruit-effects.mjs';
import {legal,observe,recruit,fight,runGame} from './engine.mjs';
import {gild} from './piracy.mjs';
import {loadModel} from './selfplay.mjs';
import {actor} from './learned-policy.mjs';

const zero=()=>0, stock=()=>new Stock(['元素']);
const card=(tag,gold=false)=>{const c={...el[tag],stockCopies:0};if(gold)gild(c);return c;};
const seat=(...board)=>({hero:'warden',hp:30,gold:10,tier:6,cost:null,board,hand:[],shop:[],discover:[],activeTribes:['元素']});
const other=(atk,hp,fields={})=>({name:'对手',tier:1,atk,hp,stockCopies:0,...fields});
const stats=c=>[c.atk,c.hp];
function ctx(p,s){return tavernContext(p,zero,s,[],1);}
function act(p,s,action){assert(legal(observe(p,1)).includes(action),action);ctx(p,s).execute(action);s.verify([p]);}
function play(p,s,tag){p.hand.unshift(card(tag));act(p,s,'play:0');}
function cast(p,s,tag,suffix=''){p.hand.unshift({...spell[tag]});act(p,s,'cast:0'+suffix);}
function script(p,s,actions,turn=8){
  return recruit(p,{act:()=>({action:actions.shift()??'end'}),order:v=>v.board.map((_,i)=>i)},turn,zero,zero,true,s,()=>s.verify([p]));
}

test('23 prints, golden identities, tribe and mode filters across shop, discovery and special sources',()=>{
  assert.deepEqual([1,2,3,4,5,6,7].map(t=>ELEMENTALS.filter(c=>c.tier===t).length),[2,3,4,5,5,3,1]);
  assert.equal(new Set(ELEMENTALS.flatMap(c=>[c.id,c.goldId])).size,46);
  const s=stock(),duo=new Stock(['元素'],true),none=new Stock([]),demon=new Stock(['恶魔']);
  assert.equal(s.cards.filter(isElemental).length,22);assert.equal(duo.cards.filter(isElemental).length,23);
  assert.deepEqual(demon.cards.filter(isElemental).map(c=>c.tag),['feldrake']);assert(!none.cards.some(isElemental));
  assert(!s.left.has(el.freshwater.name)&&duo.left.has(el.freshwater.name));
  for(const c of [el.stoneAge,el.surprise,el.droplet])assert(!duo.left.has(c.name));
  assert(sevens(s.active).some(c=>c.tag==='stoneAge'));assert(!sevens([]).some(c=>c.tag==='stoneAge'));
  assert.deepEqual(s.discover(7,zero),[]);assert.equal(CARDS.filter(c=>c.id===el.fireBaller.id).length,1);
  assert(el.cyclone.divine&&el.cyclone.wind&&el.gentleDjinn.taunt);
  for(const tag of ['wavelet','freshwater','fireDancer','gentleDjinn','landUpheaver'])assert(hasRattle(el[tag]));
  for(const tag of ['dune','tavernTempest','blazingDjinn','fireDancer'])assert(BATTLECRIES.has(tag));
});
test('shop auras affect current and future elementals, not other tribes or twice on a frozen offer',()=>{
  const s=stock(),p=seat(card('livingAzerite'));p.shop=[s.draw(c=>c.tag==='cyclone',zero),other(1,1)];
  play(p,s,'dune');cast(p,s,'coin');assert.equal(p.elementShopBuff,4);assert.deepEqual(p.shop.map(stats),[[6,5],[1,1]]);
  const held=p.shop[0];fillShop(p,s,zero,{refresh:false});assert.deepEqual(stats(held),[6,5]);
  clearShop(p,s);fillShop(p,s,zero,{tribes:['元素']});for(const c of p.shop){const b=CARDS.find(b=>b.name===c.name);assert.deepEqual(stats(c),[b.atk+4,b.hp+4]);}
  release(p,s);s.verify([]);
});
test('natural and spell-created ballers share scaling; golden seller gives two generated 3/3 tokens',()=>{
  const s=stock(),p=seat(other(1,1),card('seller',true));script(p,s,['sell:1','end']);
  assert.deepEqual(p.hand.map(c=>[c.tag,...stats(c)]),[['droplet',3,3],['droplet',3,3]]);
  cast(p,s,'temperature');const fire=s.draw(c=>c.tag==='fireBaller',zero);p.board.push(fire);
  script(p,s,['sell:1','play:3','sell:1','end']);assert.deepEqual(stats(p.board[0]),[2,3]);assert.equal(p.ballerPower,2);
  release(p,s);s.verify([]);
});
test('element generation respects tier and inventory; random prayers, channel and end-of-turn repeats work',()=>{
  const s=stock(),p=seat();p.tier=1;play(p,s,'tavernTempest');
  const djinn=card('gentleDjinn',true);p.board.push(djinn);ctx(p,s).destroy(djinn,'test');
  assert.equal(p.hand.length,3);assert(p.hand.every(c=>isElemental(c)&&c.tier===1));
  release(p,s);s.verify([]);
  const q=seat(card('waveSurfer'),card('thunderKnight'));play(q,s,'fireDancer');
  ctx(q,s).destroy(q.board.at(-1),'test');script(q,s,['sell:1','end']);
  assert.deepEqual(q.hand.map(c=>c.tag),['earth','earth','channel','earth']);
  cast(q,s,'channel');assert.deepEqual(q.hand.slice(-4).map(c=>c.tag),['earth','fire','air','water']);
});
test('wind refresh enchantments persist through combat, do not proc on a refill, and free rolls reach the teammate',()=>{
  const s=stock(),p=seat(card('wavelet'));play(p,s,'blazingDjinn');
  assert.deepEqual(p.windBuffs,[[10,10]]);
  fight(p,seat(other(100,999)),zero,true,{stock:s,persist:[true,false]});
  assert.deepEqual(p.windBuffs,[[10,10],[4,4]]);
  fillShop(p,s,zero);const c=p.shop[0],base=CARDS.find(b=>b.name===c.name);assert.deepEqual(stats(c),[base.atk+14,base.hp+14]);
  fillShop(p,s,zero,{refresh:false});assert.deepEqual(stats(c),[base.atk+14,base.hp+14]);
  const q=seat(card('freshwater',true));q.partner=seat();ctx(q,new Stock(['元素'],true)).destroy(q.board[0],'test');
  assert.equal(q.freeRolls,4);assert.equal(q.partner.freeRolls,4);
});
test('actual keyword gains only; drifter, duelist, mission, distinct-keyword end buffs and wildcard triple',()=>{
  const s=stock(),p=seat(card('drifter'),card('desertDuelist'),card('cookfire'),card('tideWatcher'),other(1,1));
  p.board[2].progress=7;cast(p,s,'earth',':board:0');assert.deepEqual(stats(p.board[0]),[18,18]);
  assert.deepEqual(stats(p.board[4]),[7,7]);assert.equal(p.board[2].missionDone,true);assert.equal(p.hand[0].tag,'surprise');
  cast(p,s,'earth',':board:0');assert.deepEqual(stats(p.board[0]),[21,21]);assert.equal(p.hand.length,1);
  const a=p.board[0].atk;elementEnd(ctx(p,s).ctx);assert.equal(p.board[0].atk-a,6);
  const make=()=>s.draw(c=>c.tag==='dune',zero);acquire(p,make());acquire(p,make());
  const gold=p.hand.find(c=>c.golden);assert.equal(gold.tag,'dune');assert(gold.divine);assert.equal(gold.stockCopies,2);
  release(p,s);s.verify([]);
});
test('wildfire splashes only excess attack damage, not retaliation or shield hits; golden hits both neighbors',()=>{
  const battle=(gold,shield=false)=>fight(seat(card('wildfire',gold),other(0,2),other(0,2)),
    seat(other(0,30),other(0,2,{taunt:true,divine:shield}),other(0,30)),zero,true);
  const first=battle(false).events.filter(e=>e.type==='wildfire'&&e.hit===0);assert.deepEqual(first.map(e=>e.amount),[4]);
  assert.deepEqual(battle(true).events.filter(e=>e.type==='wildfire'&&e.hit===0).map(e=>e.amount),[10,10]);
  assert(!battle(false,true).events.some(e=>e.type==='wildfire'&&e.hit===0));
});
test('a keyword on a non-elemental can finish Cookfire while paying; wildcard triple resolves immediately',()=>{
  const s=new Stock(['元素','野猪人']),p=seat(card('cookfire'),s.draw(c=>c.tag==='brute',zero),card('drifter'));
  p.board[0].progress=7;
  p.hand=[s.draw(c=>c.tag==='dune',zero),s.draw(c=>c.tag==='dune',zero)];
  ctx(p,s).spendGold(5);assert.equal(p.board[0].missionDone,true);
  assert.equal(p.hand.length,1);assert(p.hand[0].golden&&p.hand[0].divine);assert.equal(p.hand[0].stockCopies,2);
  assert.deepEqual(stats(p.board[2]),[6,5]);release(p,s);s.verify([]);
});
test('7 gold autocasts East Wind through normal spell triggers; leftover progress carries, free refreshes do not pay',()=>{
  const s=stock(),p=seat(card('airRevenant',true),card('livingAzerite'));p.freeRolls=1;
  script(p,s,['roll','end']);assert(!p.windBuffs?.length);
  ctx(p,s).spendGold(6);assert(!p.windBuffs?.length);
  ctx(p,s).spendGold(2);assert.deepEqual(p.windBuffs,[[6,6],[6,6]]);assert.equal(p.elementShopBuff,6);assert.equal(p.board[0].spentProgress,1);
});
test('count played Elementals, not summons; storm copies (does not consume) the highest-health offer; deathrattle uses game history',()=>{
  const s=stock(),p=seat(card('unboundStorm'));const high=other(8,30);p.shop=[other(50,2),high];
  for(const tag of ['cyclone','dune','fireBaller'])play(p,s,tag);
  assert.equal(p.elementsPlayed,3);assert.deepEqual(stats(p.board[0]),[11,39]);assert.equal(p.shop[1],high);
  const land=card('landUpheaver');p.board.push(land);ctx(p,s).destroy(land,'test');assert.deepEqual(stats(p.board[0]),[16,44]);
});
test('tier-seven activation applies only to next purchased minion that turn: +20/+20 then double (golden: triple)',()=>{
  const s=stock();
  for(const [gold,factor] of [[false,2],[true,3]]){
    const p=seat(card('stoneAge',gold)),c=s.draw(x=>x.tag==='dune',zero);p.shop=[{...spell.coin},c];
    const rec=script(p,s,['activate:0','buy:0','buy:1','end']);
    assert(!p.stonePowers);assert.deepEqual(stats(p.hand[1]),[23*factor,23*factor]);
    assert(!legal({...rec.end,turn:8}).includes('activate:0'));release(p,s);s.verify([]);
  }
  const p=seat(card('stoneAge'));script(p,s,['activate:0','end']);p.shop=[s.draw(c=>c.tag==='dune',zero)];script(p,s,['buy:0','end'],9);
  assert.deepEqual(stats(p.hand[0]),[3,3]);release(p,s);s.verify([]);
});
test('a legacy learned policy plays the elemental lobby deterministically with stock audits enabled',()=>{
  const m=loadModel(new URL('./trained-model.json',import.meta.url)),play=()=>runGame(37,Array.from({length:8},()=>actor(m)),{record:false,auditStock:true,activeTribes:['元素']});
  const g=play();assert.equal(new Set(g.rank).size,8);assert.deepEqual(g,play());
});
