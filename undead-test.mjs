import assert from 'node:assert/strict';
import {test} from 'node:test';
import {UNDEAD,SKELETON,RITUAL,battlecry,castRitual} from './undead.mjs';
import {fight,legal,observe,runGame} from './engine.mjs';
import {CARDS,rng} from './rules.mjs';
import {Stock,acquire,fillShop,clearShop,release,tavernSpells} from './stock.mjs';
import {planner} from './agents.mjs';
const by=id=>({...UNDEAD.find(c=>c.id===id)});
const rider=()=>by('BG25_001'),bone=()=>by('BG28_300'),spider=()=>by('BG25_011'),skull=()=>by('BG25_022'),garg=()=>by('BG37_041');
const player=(board=[])=>({tier:2,seat:0,hp:30,gold:0,cost:4,hand:[],shop:[],discover:[],board,undeadAtk:0});
const wall={name:'测试墙',tribe:'机械',tier:1,tag:'',atk:50,hp:500};
const gold=u=>({...u,golden:true,atk:u.atk*2,hp:u.hp*2});
function simulate(board,bonus=0,r=()=>0){
  const p=player(board);p.undeadAtk=bonus;
  const before=structuredClone(p);const result=fight(p,player([{...wall}]),r,true);assert.deepEqual(p,before);
  return result;
}
test('catalog: first five Undead unchanged; expanded normal pool excludes spells and tokens',()=>{
  assert.equal(CARDS.length,209);
  assert.deepEqual(CARDS.filter(c=>c.tribe==='亡灵').slice(0,5).map(c=>[c.name,c.tier,c.atk,c.hp]),
    [['复活的骑兵',1,2,1],['无害的骨颅',1,1,1],['死亡群居蛛魔',2,1,4],['血色骷髅',2,2,1],['巡逻石像鬼',2,3,3]]);
  assert.ok(!CARDS.some(x=>[RITUAL.id,SKELETON.id].includes(x.id)));
});
test('Rider: taunt directs attacks, reborn once at 1 health with printed attack plus aura, no enchantments',()=>{
  const p=player([garg(),{...gold(rider()),atk:19,hp:12,rituals:1}]);p.undeadAtk=2;
  const foe=player([{...wall},{...wall},{...wall}]);const result=fight(p,foe,()=>0,true);
  assert.equal(result.hits[0].target,'复活的骑兵');
  const rev=result.events.filter(e=>e.type==='reborn');assert.equal(rev.length,1);
  assert.deepEqual([rev[0].atk,rev[0].hp],[6,1]);
  assert.equal(result.events.filter(e=>e.type==='ritual-summon').length,2);
});
test('Bonehead: normal summons two; golden summons FOUR regular skeletons, all benefit from aura',()=>{
  for(const [u,count] of [[bone(),2],[gold(bone()),4]]){
    const e=simulate([u],3).events.filter(e=>e.type==='bonehead-summon');
    assert.equal(e.length,count);assert.ok(e.every(x=>x.name==='骷髅' && x.atk===4 && x.hp===1));
  }
});
test('Deathswarmer: battlecries stack across sale; private aura applies to all zones, summons and only own side',()=>{
  const p=player([spider(),{...wall}]);p.shop=[rider()];p.hand=[bone()];p.discover=[skull()];
  battlecry(p,spider(),[]);battlecry(p,gold(spider()),[]);p.board.shift();
  const v=observe(p,4);assert.equal(v.undeadAtk,3);assert.equal(v.shop[0].atk,5);
  assert.equal(v.hand[0].atk,4);assert.equal(v.discover[0].atk,5);assert.equal(v.board[0].atk,50);
  const two=fight({...player([bone()]),undeadAtk:3},player([bone()]),rng(3),true);
  for(const team of [0,1])assert.ok(two.events.some(e=>e.type==='bonehead-summon'&&e.team===team&&e.atk===(team===0?4:1)));
});
test('Scarlet Skull: normal and golden buff a living friendly Undead, dead self excluded; no permanent buff',()=>{
  for(const [u,n] of [[skull(),1],[gold(skull()),2]]){
    const e=simulate([u,garg(),{...wall}]).events.filter(e=>e.type==='scarlet-buff');
    assert.ok(e.length>=1);assert.ok(e.every(v=>v.target==='巡逻石像鬼' && v.attack===n && v.health===2*n));
    assert.equal(simulate([u]).events.filter(e=>e.type==='scarlet-buff').length,0);
  }
});
test('Gargoyle: one/two spells to hand, hand cap respected, generation is not casting or summoning',()=>{
  for(const [u,n] of [[garg(),1],[gold(garg()),2]]){
    const p=player([u]);p.gold=0;const events=[];battlecry(p,u,events);
    assert.equal(p.hand.length,n);assert.ok(p.hand.every(x=>x.id===RITUAL.id));
    assert.deepEqual(p.board,[u]);assert.equal(events[0].count,n);assert.equal(p.gold,0);
  }
  const p=player();p.hand=Array.from({length:9},rider);
  const events=[];battlecry(p,gold(garg()),events);assert.equal(p.hand.length,10);assert.equal(events[0].burned,1);
});
test('Ritual: free cast, exact Undead targets, independent shop slot costs 1 at tier 3, no minion stock cost',()=>{
  const s=new Stock(),p=player();p.gold=1;fillShop(p,s,rng(0));assert.ok(!p.shop.some(x=>x.id===RITUAL.id));
  clearShop(p,s);p.tier=3;const spells=tavernSpells(3,s.active);fillShop(p,s,()=>(spells.indexOf(RITUAL)+.5)/spells.length);const ix=p.shop.findIndex(x=>x.id===RITUAL.id);
  assert.deepEqual(legal(p).filter(x=>x.startsWith('buy:')),['buy:'+ix]);release(p,s);s.verify([]);
  p.shop=[rider()];p.board=[{...wall},skull()];p.hand=[{...RITUAL}];p.gold=0;
  assert.deepEqual(legal(p).filter(x=>x.startsWith('cast:')),['cast:0:board:1','cast:0:shop:0']);
  assert.throws(()=>castRitual(p,0,'board',0));castRitual(p,0,'shop',0);
  assert.equal(p.shop[0].rituals,1);assert.equal(p.gold,0);assert.equal(p.hand.length,0);
});
test('Ritual: native deathrattle then added deathrattles, no more than seven bodies; may crowd out reborn',()=>{
  const a=simulate([{...bone(),rituals:2}]).events.map(e=>e.type);
  assert.deepEqual(a,['bonehead-summon','bonehead-summon','ritual-summon','ritual-summon','ritual-summon','ritual-summon']);
  const result=simulate([{...rider(),rituals:2},...Array.from({length:6},garg)]).events;
  assert.equal(result.filter(e=>e.type==='ritual-summon').length,1);
  assert.ok(result.some(e=>e.type==='no-space'&&e.reason==='reborn'));
});
test('Triple keeps granted deathrattles without doubling them; stock accounting remains normal',()=>{
  const s=new Stock(),p=player();
  for(let i=0;i<3;i++){const c=s.draw(x=>x.id===bone().id,rng(i));if(i<2)c.rituals=1;acquire(p,c);}
  assert.equal(p.hand[0].rituals,2);assert.ok(p.hand[0].golden);s.verify([p]);release(p,s);s.verify([]);
});
test('eight-seat undead lobby, seed 0: all five are actually bought or discovered and played',()=>{
  const g=runGame(0,Array(8).fill(planner),{activeTribes:['亡灵'],auditStock:true});
  const played=new Set(g.history.flatMap(h=>h.recruit.flatMap(p=>p.decisions.filter(d=>d.action.startsWith('play:')).map(d=>d.card.replace('金色·','')))));
  assert.ok(UNDEAD.slice(0,5).every(c=>played.has(c.name)));assert.equal(g.rank.length,8);
});
test('eight-seat seed 0: generated ritual is cast before combat summons; shop price is paid only on purchase',()=>{
  const g=runGame(0,Array(8).fill(planner),{activeTribes:['亡灵'],auditStock:true});
  const bought=g.history.flatMap(h=>h.recruit.flatMap(p=>p.decisions)).filter(d=>d.action.startsWith('buy:')&&d.card===RITUAL.name);
  assert.ok(bought.length);assert.ok(bought.every(d=>d.goldBefore-d.goldAfter===1));
  const h=g.history[3],dec=h.recruit.find(p=>p.seat===1).decisions;const generated=dec.findIndex(d=>d.events.some(e=>e.type==='ritual-gain'));
  assert.ok(generated>=0 && dec[generated+1].action.startsWith('cast:'));assert.equal(dec[generated+1].goldBefore,dec[generated+1].goldAfter);
  const battle=h.battles.find(b=>b.left===1||b.right===1),side=Number(battle.left!==1);
  assert.equal(battle.events.filter(e=>e.team===side && e.type==='ritual-summon').length,2);
});
