import test from 'node:test';
import assert from 'node:assert/strict';
import {makeProfile,IDS,BALANCED_CURVE} from './rule-profiles.mjs';
import {PIRATES,pirate} from './pirate-cards.mjs';
import {CARDS} from './rules.mjs';
import {spell} from './spell-cards.mjs';
import {tavernContext} from './recruit-effects.mjs';
import {Stock} from './stock.mjs';
import {legal,runGame} from './engine.mjs';

const seat=makeProfile('pirate'),c=tag=>({...PIRATES.find(u=>u.tag===tag)}),other=CARDS.find(u=>u.tribe==='亡灵');
const tribes=['海盗','亡灵','龙','野兽','机械'];
const state=x=>({activeTribes:tribes,turn:11,tier:6,cost:null,hp:60,gold:10,freeRolls:0,hand:[],board:[],shop:[],discover:[],...x});
const act=v=>seat.act(v,legal(v),()=>0).action;
test('separate fixed opponent; never adopts or buys Undead, including a mandatory foreign discover',()=>{
 assert.deepEqual(IDS,['standard','aggressive','rush','balanced']);assert.equal(makeProfile('balanced').lockedTribe,null);
 assert.equal(seat.forSeat().lockedTribe,'海盗');
 assert.throws(()=>act(state({activeTribes:['亡灵']})),/开放海盗/);
 assert.equal(act(state({turn:1,tier:1,gold:3,shop:[other,c('crew'),c('goldrunner')]})),'buy:1');
 assert.equal(act(state({shop:[other],hand:[other]})),'roll');
 assert.equal(act(state({discover:[other,c('privateer')]})),'discover:1');
 assert.equal(act(state({discover:[other]})),'discover:0');
});
test('balanced schedule, affordability and HP cutoff',()=>{
 for(const [i,turn] of BALANCED_CURVE.entries()){
  assert.equal(act(state({tier:i+1,turn,cost:5,gold:5})),'level');
  assert.notEqual(act(state({tier:i+1,turn:turn-1,cost:5,gold:5})),'level');
  assert.notEqual(act(state({tier:i+1,turn,cost:5,gold:4})),'level');
 }
 assert.notEqual(act(state({tier:5,cost:5,hp:15})),'level');assert.equal(act(state({tier:5,cost:5,hp:16})),'level');
});
test('board replacement fields missing engines, preserves existing ones, and values copies correctly',()=>{
 const board=['rogers','privateer','crew','crew','bandit','courier','cleave'].map(c);
 const v=state({board,hand:[c('captain'),spell.bounty4]});assert.equal(act(v),'sell:2');
 board.splice(2,1);assert.equal(act(v),'play:0');
 const full=state({board:[...board,c('captain')],gold:0,shop:[c('rogers')]});
 assert.notEqual(act(full),'sell:0');
 assert.equal(act(state({board:[c('crew')],shop:[other,c('wreck'),c('privateer')],hand:[spell.bounty4]})),'buy:2');
 assert.equal(act(state({board:[c('privateer')],shop:[c('privateer'),c('rogers')]})),'buy:1');
 assert.equal(act(state({gold:0,shop:[c('rogers')]})),'freeze-end');
});
test('real engine: buy and field Privateer before spending Wealth; doubled cast gives 4 gold and +6/+4 per pirate',()=>{
 const p=state({board:[c('captain'),c('crew')],hand:[c('privateer'),spell.bounty4],shop:[]});
 const stock=new Stock(tribes),events=[],ctx=tavernContext(p,()=>0,stock,events,p.turn);
 assert.equal(act(p),'play:0');ctx.execute(act(p));
 const before=p.board.map(u=>[u.atk,u.hp]);assert.equal(act(p),'cast:0');ctx.execute(act(p));
 assert.equal(p.gold,14);assert.equal(events.filter(e=>e.type==='bounty-resolve').length,2);
 assert.deepEqual(p.board.map((u,i)=>[u.atk-before[i][0],u.hp-before[i][1]]),[[6,4],[6,4],[6,4]]);
});
test('real spend threshold, earlier sources and hand-space guard',()=>{
 const v=state({gold:1,board:[{...c('rogers'),spentProgress:8},c('crew')]});
 assert.equal(act(v),'roll');const es=[];tavernContext(v,()=>0,new Stock(tribes),es,v.turn).spendGold(1);
 assert.equal(v.hand.length,1);assert.ok(v.hand[0].bounty);assert.equal(v.board[0].spentProgress,0);
 assert.equal(act(state({tier:4,turn:7,shop:[c('bandit'),c('crew')]})),'buy:0');
 assert.equal(act(state({tier:5,hp:15,shop:[c('wreck'),c('crew')]})),'buy:0');
 const tight=state({board:[c('privateer')],hand:[spell.bounty3,...Array(9).fill(other)]});
 assert.notEqual(act(tight),'cast:0');
 const space=state({board:[{...c('rogers'),spentProgress:8}],shop:[c('captain')],hand:[spell.bounty4,...Array(8).fill(other)]});
 assert.equal(act(space),'cast:0');
});
test('whole game with 7 original opponents: only pirate minions bought and fielded',()=>{
 const ids=['pirate','balanced','standard','aggressive','balanced','rush','standard','balanced'];
 const g=runGame(42,ids.map(id=>makeProfile(id)),{activeTribes:tribes,heroes:false,initialHealth:60,auditStock:true});
 const buys=[],wanted=new Set(CARDS.filter(pirate).map(x=>x.name)),minions=new Set(CARDS.map(x=>x.name));
 for(const h of g.history){const s=h.recruit.find(x=>x.seat===0);if(!s)continue;
  for(const d of s.decisions.filter(d=>d.action.startsWith('buy:'))){const n=d.card?.replace(/^金色·/,'');if(minions.has(n)){buys.push(n);assert.ok(wanted.has(n),n);}}
  assert.ok(s.end.board.every(pirate));assert.ok(s.decisions.length<=200);
 }
 assert.ok(buys.length>0);assert.equal(g.rank.length,8);assert.equal(g.seats[0].initialHealth,60);
});
