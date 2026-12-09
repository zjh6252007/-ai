import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HEROES,rng} from './rules.mjs';
import {byHero} from './hero-roster.mjs';
import {draftHeroes} from './hero-powers.mjs';
import {fight,runGame,recruit,legal,observe} from './engine.mjs';
import {Stock,fillShop,clearShop} from './stock.mjs';
import {spell} from './spell-cards.mjs';
import {minion} from './pirate-cards.mjs';
import {planner} from './agents.mjs';
import {actor,newModel} from './learned-policy.mjs';
import {price} from './undead.mjs';
import {loseHealth} from './spell-effects.mjs';
const R=()=>0,unit=(name='靶子',a=1,h=10)=>({name,atk:a,hp:h,tier:1,stockCopies:0});
const seat=(id,extra={})=>({hero:id,seat:0,hp:30,armor:byHero.get(id).armor,tier:1,cost:5,gold:0,board:[],shop:[],hand:[],discover:[],...extra});
function turn(p,stock,n,script=[],r=R){
 return recruit(p,{act:(v,a)=>{const action=script.shift()??'end';assert(a.includes(action),action+' not legal: '+a);return {action};},order:v=>v.board.map((_,i)=>i)},n,r,R,true,stock,()=>stock.verify([p]));
}
test('nine screenshot heroes, exact starting armor, eight unique picks, learner actually chooses',()=>{
 assert.deepEqual(Object.fromEntries(HEROES.map(h=>[h.id,h.armor])),{edwin:15,illidan:18,galakrond:18,gallywix:5,ragnaros:15,george:15,afkay:15,sindragosa:10,toki:15});
 const learner=actor(newModel(),true),seen=new Set();
 for(let seed=0;seed<10;seed++){const s=draftHeroes(Array(8).fill(learner),rng(seed),Array.from({length:8},(_,i)=>rng(seed+i)));
 assert.equal(new Set(s.map(x=>x.hero)).size,8);for(const x of s){seen.add(x.hero);assert(x.offer.includes(x.hero));assert.equal(new Set(x.offer).size,2);assert.equal(x.initialArmor,byHero.get(x.hero).armor);}}
 assert.equal(seen.size,9);assert.equal(learner.choices,80);
 const g=runGame(9,Array(8).fill(planner),{auditStock:true});assert.equal(g.rank.length,8);
 for(const x of g.history[0].recruit){assert.equal(x.start.hp,60);assert.equal(x.start.armor,byHero.get(x.start.hero).armor);}
 const p=seat('gallywix');loseHealth(p,3);assert.deepEqual([p.hp,p.armor],[30,2]);loseHealth(p,5);assert.deepEqual([p.hp,p.armor],[27,0]);
});
test('Edwin scales only from purchases including spells; targets, cost and once per round',()=>{
 const s=new Stock(),p=seat('edwin',{heroBuys:3,board:[unit()],shop:[{...spell.armor,shopPrice:1}]});
 const r=turn(p,s,2,['buy:0','power:0:board:0']);assert.equal(p.heroBuys,4);
 assert.deepEqual([p.board[0].atk,p.board[0].hp],[5,14]);assert.equal(r.end.gold,2);assert(!legal(r.end).some(a=>a.startsWith('power')));
 p.shop=[unit('酒馆')];turn(p,s,3,['power:0:shop:0']);assert.deepEqual([p.shop[0].atk,p.shop[0].hp],[5,14]);
});
test('Sulfuras: purchase twelve unlocks immediately, spells and minions count, still locked at eleven',()=>{
 const p=seat('ragnaros',{heroBuys:10,board:[unit('l'),unit('m'),unit('r')],shop:[{...spell.armor,shopPrice:0}]}),s=new Stock();
 turn(p,s,2,['buy:0']);assert.equal(p.heroBuys,11);assert.deepEqual(p.board.map(c=>c.atk),[1,1,1]);
 p.shop=[unit()];const t=turn(p,s,3,['buy:0']);assert.equal(p.heroBuys,12);assert.deepEqual(p.board.map(c=>[c.atk,c.hp]),[[9,18],[1,10],[9,18]]);
 assert.equal(t.decisions.flatMap(d=>d.events).filter(e=>e.type==='sulfuras-unlocked').length,1);
 turn(p,s,4);assert.deepEqual(p.board.map(c=>c.atk),[17,1,17]);
});
test('Gallywix: sales pay once next turn, not for destroying; George: shield is permanent, costs one',()=>{
 const s=new Stock(),p=seat('gallywix',{board:[unit('a'),unit('b')]});
 const t=turn(p,s,1,['sell:1','sell:0']);assert.equal(t.end.gold,5);assert.equal(turn(p,s,2).start.gold,6);assert.equal(turn(p,s,3).start.gold,5);
 const q=seat('george',{board:[unit()],shop:[unit()]});const v=turn(q,s,2,['power:0:shop:0']);assert.equal(v.end.gold,3);assert.equal(q.shop[0].divine,true);
 turn(q,s,3,['buy:0','play:0','power:0:board:0']);assert(q.board.every(c=>c.divine));
 assert(!legal(observe(q,4)).some(a=>a.startsWith('power')));q.gold=0;q.board=[unit()];assert(!legal(observe(q,4)).some(a=>a.startsWith('power')));
});
test('Galakrond: choose an exact higher-tier replacement in same shop slot, no hand slot needed, release all reservations',()=>{
 const s=new Stock(),p=seat('galakrond',{shop:[{...spell.armor},s.draw(c=>c.tier===2,R)],hand:Array.from({length:10},()=>({...spell.armor}))});
 const old=p.shop[1];const t=turn(p,s,1,['power:0:shop:1','discover:1']);
 const names=t.decisions[0].events.find(e=>e.type==='hero-offer').options;assert.equal(names.length,3);assert.equal(p.shop[1].name,names[1]);assert.equal(p.shop[1].tier,3);assert.equal(p.shop[0].tag,'armor');assert.equal(p.hand.length,10);assert.equal(s.left.get(old.name),15);s.verify([p]);
 p.shop.push(s.draw(c=>c.tier===6,R));p.gold=5;assert(!legal(observe(p,2)).includes('power:0:shop:2'));
});
test('A.F.Kay: zero actions first two recruits, ordered tier-3 and tier-4 discovers on turn three only',()=>{
 const s=new Stock(),p=seat('afkay');for(let n=1;n<=2;n++){const t=turn(p,s,n,['buy:0']);assert.equal(t.clock.reason,'skipped');assert.equal(t.clock.actions,0);}
 const t=turn(p,s,3,['discover:0','discover:0']);assert.equal(t.start.discover.length,3);assert(t.start.discover.every(c=>c.tier===3));assert.deepEqual(p.hand.map(c=>c.tier),[3,4]);assert.deepEqual(turn(p,s,4).start.discover,[]);
});
test('Sindragosa: one fewer minion, separate spell, discounted buys and automatic frozen refill; Toki: two higher cards even at tier cap',()=>{
 const s=new Stock(),p=seat('sindragosa');fillShop(p,s,R);assert.equal(p.shop.filter(minion).length,2);assert.equal(p.shop.length,3);assert.equal(price(observe(p,1).shop[0]),2);
 const held=p.shop[1];const t=turn(p,s,1,['buy:0']);assert.equal(t.end.gold,1);assert(p.frozen);fillShop(p,s,R,{refresh:false});assert(p.shop.includes(held));assert.equal(p.shop.filter(minion).length,2);s.verify([p]);clearShop(p,s);
 for(const tier of [1,4,6]){const stock=new Stock(),q=seat('toki',{tier});const t=turn(q,stock,2,['power']);const units=q.shop.filter(minion);assert.equal(t.end.gold,3);assert.equal(q.shop.filter(c=>!minion(c)).length,1);assert(units.filter(c=>c.tier===Math.min(6,tier+1)).length>=2);assert.equal(units.length,[0,3,4,4,5,5,6][tier]);assert(!legal(t.end).includes('power'));stock.verify([q]);}
});
test('Illidan: both flankers attack before a larger opponent and use normal taunt, rally and death mechanics; buffs do not persist on vanilla units',()=>{
 const left=seat('illidan',{board:[unit('L',1,10),unit('C'),unit('R',1,10)]}),right=seat('toki',{board:[{...unit('tank',0,50),taunt:true},unit('a'),unit('b'),unit('c')]}),g=fight(left,right,R,true,{persist:[true,true]});
 assert.deepEqual(g.hits.slice(0,2).map(h=>[h.attacker,h.target]),[['L','tank'],['R','tank']]);assert.deepEqual(g.hits.slice(0,2).map(h=>h.targetHp),[47,44]);assert.deepEqual(left.board.map(c=>[c.atk,c.hp]),[[1,10],[1,10],[1,10]]);
});
