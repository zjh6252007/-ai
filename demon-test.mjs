import test from 'node:test';
import assert from 'node:assert/strict';
import {DLIST,DEMONS,FODDER,STAFF,MADNESS,isDemon} from './demon-cards.mjs';
import {CARDS} from './rules.mjs';
import {fight,legal,observe,recruit,runGame} from './engine.mjs';
import {tavernContext} from './recruit-effects.mjs';
import {Stock,fillShop,clearShop,release,tavernSpells,merge} from './stock.mjs';
import {expireShopTurn} from './demons.mjs';
import {rebornOf,hasRattle} from './triggers.mjs';
import {gild} from './piracy.mjs';
import {FORT} from './neutral.mjs';
import {GEM_BASE} from './quilboar.mjs';
import {planner} from './agents.mjs';

const R=()=>0, stock=()=>new Stock(['恶魔']);
const card=(tag,gold=false)=>{const base=[...DEMONS,...CARDS].find(x=>x.tag===tag);assert.ok(base,tag);
  const c={...base,stockCopies:0};if(gold)gild(c);return c;};
const seat=(board=[])=>({seat:0,hero:'warden',hp:30,gold:10,tier:6,cost:null,activeTribes:['恶魔'],board,hand:[],shop:[],discover:[]});
function step(p,action,s=stock()){
  assert.ok(legal(observe(p,1)).includes(action),action);const events=[];
  tavernContext(p,R,s,events,1).execute(action);s.verify([p]);return events;
}
const roll=(p,s)=>{clearShop(p,s);fillShop(p,s,R);s.verify([p]);};
const ai=fn=>({act:(v,a)=>({action:fn(v,a)}),order:v=>v.board.map((_,i)=>i)});
const wall=(a=40,h=900)=>seat([{name:'靶',atk:a,hp:h,tier:1}]);
const hit=(p,foe=wall(),s=stock())=>fight(foe,p,R,true,{persist:[false,true],stock:s});

test('21 prints and golden forms match tier distribution; dual-type, tier seven and tokens are gated',()=>{
  assert.equal(new Set(DLIST.flatMap(c=>[c.id,c.goldId])).size,42);
  assert.deepEqual([1,2,3,4,5,6,7].map(t=>DEMONS.filter(c=>c.tier===t).length),[1,3,3,6,4,3,1]);
  for(const c of DLIST){assert.deepEqual([card(c.tag,true).atk,card(c.tag,true).hp],[c.goldAtk,c.goldHp]);assert.ok(c.text&&c.goldText);}
  const s=stock(),elem=new Stock(['元素']);assert.equal(s.cards.filter(isDemon).length,21);
  assert.deepEqual(elem.cards.filter(isDemon).map(x=>x.tag),['feldrake']);assert.equal(new Stock([]).cards.filter(isDemon).length,0);
  assert.ok(!s.left.has(FODDER.name)&&!s.left.has(card('sargeras').name));
  assert.equal(rebornOf(card('sargeras',true)).atk,24);assert.ok(hasRattle(card('sargeras')));
  assert.ok(tavernSpells(4,s.active).includes(MADNESS)&&!tavernSpells(4,elem.active).includes(MADNESS));
});
test('Wrath Weaver does not trigger on itself; golden triggers twice; rewinds count once per hit wherever the collector is',()=>{
  const p=seat();p.hand=[card('wrathweaver')];step(p,'play:0');assert.equal(p.hp,30);
  const w=p.board[0];gild(w);p.board.push(card('rewinder'),card('ashencorruptor'),card('tichondrius'));
  const t=p.board.at(-1),re=p.board[1];p.shop=[card('paincollector')];p.hand=[card('hellhound'),card('paincollector',true)];
  const e=step(p,'play:0');assert.equal(e.filter(x=>x.type==='hero-damage'&&x.rewound).length,2);
  assert.deepEqual([p.hp,p.damageTaken,w.atk,w.hp,re.hp,t.atk],[30,2,10,14,10,8]);
  const v=observe(p,1);assert.deepEqual([v.hand[0].atk,v.hand[0].hp],[16,14]);
  assert.deepEqual([v.shop[0].atk,v.shop[0].hp],[10,11]);expireShopTurn(p);
  assert.deepEqual([observe(p,2).shop[0].atk,observe(p,2).shop[0].hp],[8,7]);
  const q=seat([card('wrathweaver')]);q.hand=[card('hellhound')];step(q,'play:0');assert.equal(q.hp,29);
  // The global bonus is a view, not three enchantments that get added together in a triple.
  q.hand=Array.from({length:3},()=>card('paincollector'));merge(q,q.hand[0].name);
  assert.deepEqual([observe(q,1).hand[0].atk,observe(q,1).hand[0].hp],[14,10]);
  q.board=[q.hand.pop()];const b=hit(q,wall(1,500));assert.equal(b.hits[0].targetHp,9);
});
test('life-priced refreshes use separate charges, reset each turn and never trigger gold spending',()=>{
  for(const gold of [false,true]){
    const p=seat([card('malchezaar',gold),card('rewinder')]),s=stock(),n=gold?4:2;
    p.tier=1;const policy=ai((v,a)=>a.includes('roll')?'roll':'end');
    for(const turn of [1,2]){
      const q=recruit(p,policy,turn,R,R,true,s,()=>s.verify([p]));
      const rolls=q.decisions.filter(d=>d.action==='roll');assert.equal(rolls.length,n+q.start.gold);
      assert.equal(rolls.filter(d=>d.goldBefore===d.goldAfter).length,n);
      assert.equal(q.end.turnSpent,q.start.gold);assert.equal(p.hp,30);
    }
    assert.equal(p.board[1].hp,2+n*4);release(p,s);s.verify([]);
  }
});
test('Lab Assistant, bell deathrattle and Wrathguard sale schedule overlapping fodder, not normal stock',()=>{
  const s=stock(),p=seat([card('wrathguard'),card('titus')]);p.hand=[card('labassistant')];step(p,'play:0',s);
  assert.deepEqual(p.fodderQueue,[1,1,1]);p.board.push(card('bellimp'));
  hit(p,wall(999,999),s); // Titus may die first; isolate the repeated death below.
  const q=seat([card('titus'),card('bellimp',true)]);tavernContext(q,R,s,[],1).destroy(q.board[1],'test');
  assert.deepEqual(q.fodderQueue,[4,4,4]);
  q.board=[card('wrathguard'),card('hellhound')];recruit(q,ai(v=>v.board.length===2?'sell:1':'end'),2,R,R,false,s);
  assert.deepEqual(q.fodderQueue,[5,4,4]);const w=q.board[0],atk=w.atk;roll(q,s);assert.equal(w.atk,atk+10);
  assert.deepEqual(q.fodderQueue,[4,4]);fillShop(q,s,R,{refresh:false});assert.deepEqual(q.fodderQueue,[4,4]);
  release(q,s);s.verify([]);
  const z=seat();z.tier=1;z.fodderQueue=[1];roll(z,s);assert.ok(z.shop.some(c=>c.tag==='fodder'));
  z.hand=[card('hellhound')];step(z,'play:0',s);assert.deepEqual([z.board[0].atk,z.board[0].hp],[3,6]);
  assert.equal(z.shop.filter(c=>c.kind!=='spell').length,3);assert.ok(!z.shop.some(c=>c.tag==='fodder'));release(z,s);s.verify([]);
});
test('discover reserves actual demons, charges selected tier and golden resolves two choices before triple reward',()=>{
  const p=seat(),s=stock();p.hand=[card('percussionist',true)];step(p,'play:0',s);
  for(let i=0;i<2;i++){
    assert.equal(p.choiceKind,'demon');assert.ok(p.discover.length&&p.discover.every(c=>isDemon(c)&&c.tier<=p.tier));
    const k=p.discover.length-1,c=p.discover[k],hp=p.hp;step(p,'discover:'+k,s);assert.equal(p.hp,hp-c.tier);
  }
  assert.equal(p.choiceKind,'triple');step(p,'discover:0',s);release(p,s);s.verify([]);
});
test('Sargeras and trainer buff eligible current and future stock; golden and Brann/Titus multiply individual triggers',()=>{
  const p=seat([card('brann')]),s=stock();const lo=card('labassistant'),hi=card('sleepy');
  p.shop=[lo,hi,{...FORT}];p.hand=[card('puptrainer')];step(p,'play:0',s);
  assert.deepEqual([lo.atk,hi.atk],[9,6]);p.hand=[card('sargeras',true)];step(p,'play:0',s);
  assert.deepEqual([lo.atk,hi.atk],[57,54]);step(p,'discover:0',s);
  p.board.push(card('titus'));tavernContext(p,R,s,[],1).destroy(p.board.find(c=>c.tag==='sargeras'),'test');
  assert.deepEqual(p.shopBuffs,{low:[6,6],all:[96,96]});
  roll(p,s);for(const c of p.shop.filter(isDemon)){const b=DEMONS.find(x=>x.id===c.id);assert.equal(c.atk,b.atk+96+(c.tier<=3?6:0));}
  assert.equal(p.shop.at(-1).atk,undefined);release(p,s);s.verify([]);
  const q=seat([card('sargeras')]);hit(q,wall(999,999));assert.deepEqual(q.shopBuffs.all,[12,12]);
});
test('targeted spells, tavern spells and generated deathrattle spells use distinct triggers and legal targets',()=>{
  const p=seat([card('distractor'),card('inquisitor',true),card('rewinder'),card('terrorguard',true)]),s=stock();
  p.hand=[{...GEM_BASE},{...STAFF}];p.shop=[card('hellhound')];const d=p.board[0];
  step(p,'cast:0:board:0',s);assert.deepEqual(p.shopBuffs.all,[1,1]);assert.equal(p.damageTaken,undefined);assert.ok(p.shop[0]);
  step(p,'cast:0',s);assert.deepEqual(p.shopBuffs.all,[3,3]);assert.equal(p.hp,30);assert.equal(p.damageTaken,2);
  assert.equal(d.atk,5+1+2+2*(1+3));assert.equal(p.shop[0],null);
  const q=seat([card('shadowdancer'),card('illusionist',true)]);hit(q,wall(90,900));
  assert.deepEqual(q.hand.map(c=>c.tag).sort(),['madness','madness','staff']);
  q.board=[card('hellhound'),card('brann')];q.hand=[{...MADNESS}];
  q.shop=[s.draw(c=>c.tag==='shadowdancer',R),s.draw(c=>c.tag==='sleepy',R),{...FORT}];
  assert.deepEqual(legal(observe(q,1)).filter(a=>a.startsWith('cast:')),['cast:0:board:0']);step(q,'cast:0:board:0',s);
  assert.deepEqual([q.board[0].atk,q.board[0].hp,q.board[0].taunt],[11,12,true]);assert.ok(q.shop[2]);s.verify([]);
});
test('end-of-turn Fel enforcer eats the highest health, Tichondrius improves and frozen refills retain buffs once',()=>{
  const s=stock(),p=seat([card('feldrake',true),card('tichondrius'),card('drakkari')]);
  const f=p.board[0];p.shop=[card('hellhound'),card('rewinder'),{...STAFF}];recruit(p,ai(()=>'freeze-end'),1,R,R,false,s);
  assert.deepEqual([f.atk,f.hp],[8+2*(1+4),10+2*(4+2)]);assert.equal(p.board[1].improvements,2);
  p.hand=[{...STAFF}];p.board.push(card('inquisitor'));step(p,'cast:0',s);
  assert.equal(p.hp,29);assert.equal(p.board[1].atk,4+4+1);
  fillShop(p,s,R,{refresh:false});const one=p.shop[0],a=one.atk;fillShop(p,s,R,{refresh:false});
  assert.equal(p.shop[0],one);assert.equal(one.atk,a);release(p,s);s.verify([]);
});
test('Resilient halves incoming attacks only; mission persists across combat and sleepy triggers even on lethal hits',()=>{
  const z=hit(seat([card('hellhound')]),wall(3,999));assert.equal(z.hits[0].targetHp,2);
  const p=seat([card('impemperor',true)]),s=stock();
  for(let i=0;i<4;i++){hit(p,wall(100,999),s);assert.equal(p.board[0].progress,i+1);}
  const ghost=structuredClone(p);fight(wall(100,999),ghost,R,true,{persist:[true,false],stock:s});assert.equal(ghost.board[0].progress,4);
  hit(p,wall(100,999),s);assert.ok(p.board[0].missionDone);assert.equal(p.hand.length,2);
  assert.ok(p.hand.every(c=>isDemon(c)&&c.golden&&c.stockCopies===0&&c.tier<=p.tier));hit(p,wall(100,999),s);assert.equal(p.hand.length,2);
  const q=seat([card('sleepy',true)]);hit(q,wall(100,999),s);assert.equal(q.hand.length,2);assert.ok(q.hand.every(c=>c.kind==='spell'&&c.tavern!==false));
  q.hand=Array.from({length:10},()=>({...FORT}));hit(q,wall(),s);assert.equal(q.hand.length,10);s.verify([p,q]);
});
test('an audited demons-only game runs to completion, deals damage, offers demons and keeps tier seven special',()=>{
  const g=runGame(3,Array(8).fill(planner),{activeTribes:['恶魔'],auditStock:true});
  assert.equal(new Set(g.rank).size,8);assert.equal(g.end,'last-standing');
  const rows=g.history.flatMap(h=>h.recruit);assert.ok(rows.some(x=>x.end.damageTaken>0));
  assert.ok(rows.some(x=>x.end.board.some(isDemon)));assert.ok(rows.every(x=>x.start.shop.every(c=>c.tier<=6)));
});
