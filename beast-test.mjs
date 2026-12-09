import test from 'node:test';
import assert from 'node:assert/strict';
import {beast,BEASTS,beastCards,generatedBeast as b,isBeast} from './beast-cards.mjs';
import {Stock,sevens,release} from './stock.mjs';
import {tavernContext} from './recruit-effects.mjs';
import {deathrattle,hasRattle} from './triggers.mjs';
import {BATTLECRIES,spell} from './spell-cards.mjs';
import {legal,observe,recruit,fight,runGame} from './engine.mjs';
import {CARDS,RULESET,rng} from './rules.mjs';
import {actor,weightHash} from './learned-policy.mjs';
import {loadModel} from './selfplay.mjs';
const zero=()=>0,stats=u=>[u.atk,u.hp];
const seat=(...board)=>({hero:'warden',hp:30,gold:10,tier:6,cost:null,board,hand:[],shop:[],discover:[],activeTribes:['野兽']});
const foe=(a=90,h=900)=>seat({name:'测试对手',tier:1,atk:a,hp:h,stockCopies:0});
const stock=()=>new Stock(['野兽']);
const tagged=(events,tag)=>events.filter(e=>e.team===0&&e.type===tag);
function act(p,s,action,turn=1,r=zero){
  assert(legal(observe(p,turn)).includes(action),action);
  const events=[];tavernContext(p,r,s,events,turn).execute(action);s.verify([p]);return events;
}
function cast(p,s,spellCard,suffix=''){p.hand.unshift({...spellCard});act(p,s,'cast:0'+suffix);}
function battle(p,other=foe(),s=stock()){return fight(p,other,zero,true,{persist:[true,false],stock:s});}
function nextTurn(p,s){recruit(p,{act:()=>({action:'end'}),order:v=>v.board.map((_,i)=>i)},2,zero,zero,false,s);}
test('all 22 prints and four tokens, tribe restrictions, seven-star exclusion and golden stats',()=>{
  assert.deepEqual(Array.from({length:7},(_,i)=>BEASTS.filter(u=>u.tier===i+1).length),[2,3,4,5,5,2,1]);
  assert.equal(new Set(beastCards.flatMap(c=>[c.id,c.goldId])).size,52);
  for(const c of beastCards)assert.deepEqual(stats(b(c.tag,true)),[c.atk*2,c.hp*2]);
  const s=stock();assert.equal(s.cards.filter(isBeast).length,28);
  assert.deepEqual(new Stock(['海盗']).cards.filter(isBeast).map(u=>u.tag),['parrot']);assert(!new Stock([]).cards.some(isBeast));
  assert(!CARDS.includes(beast.kodo));assert(sevens(['野兽']).includes(beast.kodo)&&!sevens([]).includes(beast.kodo));
  for(const c of beastCards.filter(u=>u.kind==='token'))assert(!s.left.has(c.name));
  for(const tag of ['alleycat','youngMukla','wolfCub'])assert(BATTLECRIES.has(tag));
  for(const tag of ['manasaber','sewerRat','flyingMonkey','ucha','ghastcoiler','sewerLord','greatWolf'])assert(hasRattle(beast[tag]));
});
test('recruit battlecries: actual tabby, hand limit, Brann repetition, existing banana and blessing spells',()=>{
  const s=stock(),p=seat({...CARDS.find(u=>u.tag==='brann'),stockCopies:0});
  p.hand=[b('alleycat')];act(p,s,'play:0');assert.deepEqual(p.board.map(x=>x.tag),['brann','alleycat','tabby','tabby']);
  assert(p.board.slice(2).every(u=>u.stockCopies===0));
  p.hand=[b('youngMukla'),...Array.from({length:8},()=>({...spell.coin}))];act(p,s,'play:0');
  assert.equal(p.hand.length,10);assert.equal(p.hand.filter(c=>c.id===spell.banana.id).length,2);
  const q=seat();q.hand=[b('wolfCub',true)];act(q,s,'play:0');assert.equal(q.hand.filter(c=>c.id===spell.goldrinn.id).length,2);
  release(q,s);s.verify([]);
});
test('Scarab selects either effect on board or shop Beasts only; independent of Brann and not a spell',()=>{
  const s=stock(),p=seat(b('wolfCub'),{...CARDS.find(u=>u.tag==='brann'),stockCopies:0});p.shop=[b('sewerLord')];p.hand=[b('scarab')];
  assert.deepEqual(legal(observe(p,1)).filter(x=>x.startsWith('play:')),['play:0:board:0:reborn','play:0:board:0:wind','play:0:shop:0:reborn','play:0:shop:0:wind']);
  act(p,s,'play:0:board:0:reborn');assert(p.board[0].reborn);assert.deepEqual(stats(p.board[0]),[5,6]);
  p.hand=[b('scarab',true)];act(p,s,'play:0:shop:0:wind');assert(p.shop[0].wind);assert.deepEqual(stats(p.shop[0]),[12,6]);
  assert.equal(p.tavernCasts,undefined);release(p,s);
  const solo=seat();solo.hand=[b('scarab')];act(solo,s,'play:0');assert(!solo.board[0].reborn);
});
test('Chameleon: pay once, golden double discovery, real reserved cards, borrowed non-golden rattles expire next turn',()=>{
  const s=stock(),p=seat(b('chameleon',true));p.gold=1;assert(!legal(observe(p,1)).includes('activate:0'));p.gold=2;
  // Keep only this particular deathrattle available so both golden choices are deterministic.
  const reserved=[];for(let c;(c=s.draw(u=>u.tag!=='sewerRat'&&hasRattle(u),zero));)reserved.push(c);
  const es=[];const exec=a=>tavernContext(p,zero,s,es,1).execute(a);
  exec('activate:0');assert.equal(p.gold,0);
  for(let i=0;i<2;i++){assert.deepEqual(p.discover.map(c=>c.tag),['sewerRat']);exec('discover:0');}
  assert.equal(p.hand.length,2);assert.equal(p.board[0].copiedRattles.length,2);
  assert(!legal(observe(p,1)).includes('activate:0'));reserved.forEach(c=>s.put(c));s.verify([p]);
  const e=fight(p,foe(),zero,true).events;
  assert.deepEqual(tagged(e,'turtle-summon').map(x=>[x.atk,x.hp]),[[2,3],[2,3]]);
  nextTurn(p,s);assert(!hasRattle(p.board[0]));assert(legal(observe(p,2)).includes('activate:0'));
  release(p,s);s.verify([]);
});
test('Macaw rallies before contact, skips itself, fires the leftmost rattle and stacks with Titus',()=>{
  const titus={...CARDS.find(c=>c.tag==='titus'),stockCopies:0};
  const p=seat({...b('macaw',true),rituals:1},b('flyingMonkey'),b('sewerRat'),titus);
  const {events}=battle(p);
  const first=tagged(events,'macaw-rally')[0];assert.deepEqual([first.hit,first.target,first.repeats],[0,beast.flyingMonkey.name,4]);
  const bananas=tagged(events,'beast-spell').filter(e=>e.hit===0);assert.equal(bananas.length,8);
  assert(!tagged(events,'turtle-summon').some(e=>e.hit===0));
});
test('nested rat deathrattles, Manasaber golden count, 0-Attack taunts defend without taking attack turns',()=>{
  const {events}=battle(seat(b('sewerLord',true)));
  assert.deepEqual(tagged(events,'rat-summon').map(x=>[x.atk,x.hp]),[[6,4],[6,4]]);
  assert.deepEqual(tagged(events,'turtle-summon').map(x=>[x.atk,x.hp]),[[4,6],[4,6]]);
  const {events:e,hits}=battle(seat(b('manasaber',true)));
  assert.deepEqual(tagged(e,'cub-summon').map(x=>[x.atk,x.hp]),Array(4).fill([0,1]));
  assert(!hits.some(h=>h.attacker===beast.cub.name));
  const tie=fight(seat(b('cub')),seat(b('cub')),zero,true);assert.equal(tie.winner,-1);assert.equal(tie.hits.length,0);
});
test('Ucha counts previous Tavern spell casts anywhere in the game; Blood Gems do not count',()=>{
  const s=stock(),p=seat(b('ucha',true));
  cast(p,s,spell.coin);cast(p,s,spell.banana,':board:0');cast(p,s,{tag:'gem',kind:'spell',tavern:false},':board:0');
  assert.equal(observe(p,1).tavernCasts,2);
  const monkey=tagged(battle(p).events,'monkey-summon')[0];assert.deepEqual([monkey.atk,monkey.hp],[12,12]);
});
test('Owl and Goldrinn stack permanently across zones; Hummingbird is combat-only and still buffs later summons',()=>{
  const p=seat(b('moonbeast')),s=stock();p.shop=[b('wolfCub')];p.hand=[b('sewerRat')];
  cast(p,s,spell.banana,':board:0');cast(p,s,spell.goldrinn);assert.equal(p.beastBonus,3);
  assert.deepEqual(stats(observe(p,1).shop[0]),[7,8]);assert.deepEqual(stats(observe(p,1).hand[0]),[6,5]);
  p.board=[b('greatWolf',true)];fight(p,foe(),zero,true);assert.equal(p.beastBonus,3);
  battle(p);assert.equal(p.beastBonus,13);assert.deepEqual(stats(observe(p,1).hand[0]),[16,15]);
  const q=seat(b('hummingbird'),b('sewerRat'),b('slamma',true));
  const e=battle(q).events;assert.equal(tagged(e,'hummingbird-aura').length,1);
  assert(tagged(e,'slamma').some(x=>x.amount===6&&x.target===beast.turtleToken.name)); // (2+1) x3, unchanged health
  assert.equal(q.beastBonus,undefined);assert.deepEqual(stats(q.board[0]),[1,4]);
});
test('Leviathan grows in recruit and combat; probe battles leave no permanent increments',()=>{
  const s=stock(),p=seat(b('leviathan'));p.hand=[b('alleycat')];act(p,s,'play:0');
  assert.deepEqual(p.board.map(c=>c.atk),[3,3,5]);assert.equal(p.board[0].improvements,2);
  p.board=[b('sewerRat'),p.board[0]];const q=fight(p,foe(),zero,true);
  assert.equal(tagged(q.events,'leviathan-buff')[0].amount,6);assert.equal(p.board[1].improvements,2);
  battle(p);assert.equal(p.board[1].improvements,3);
});
test('Kodo: wounded maximum health, three successful summons per fight, no spillover to recruit or other Kodos',()=>{
  const p=seat({...b('kodo'),atk:1},b('manasaber',true));
  const enemy=foe(5,1000);enemy.board.push({name:'重击',tier:1,atk:1,hp:1000},{name:'副手',tier:1,atk:1,hp:1000});
  // Make the cat attack second and die; the Kodo first receives damage but survives.
  const a=fight(p,enemy,zero,true);const buffs=tagged(a.events,'kodo-buff');
  assert.equal(buffs.length,3);assert(buffs.every(e=>e.atk===2&&e.hp===60&&e.target===beast.cub.name));assert.equal(p.board[0].kodoUses,undefined);
  const again=fight(p,enemy,zero,true);assert.deepEqual(tagged(again.events,'kodo-buff'),buffs);
});
test('Frog counts batches of four combat deaths; Loti counts inflicted/retaliation damage, not shielded hits',()=>{
  const s=stock(),p=seat(b('manasaber',true),{...b('ribbit',true),atk:0});battle(p,foe(),s);
  assert.deepEqual([p.spellAtk,p.spellHp],[2,4]);assert.equal(p.board[1].avenge,undefined);
  const q=seat(b('loti',true));q.board[0].progress=40;
  const blocked=foe(100,1000);blocked.board[0].divine=true;battle(q,blocked,s);
  assert.equal(q.board[0].progress,40);assert.equal(q.hand.length,0);
  const attackers=foe(100,1000);attackers.board.push({name:'第二个攻击者',tier:1,atk:100,hp:1000});
  battle(q,attackers,s);assert(q.board[0].missionDone);assert.equal(q.hand.length,2);
  assert(q.hand.every(c=>c.tier===7&&sevens(['野兽']).some(x=>x.id===c.id)));
  assert(q.hand.every(c=>c.stockCopies===0&&c.kind!=='spell'));battle(q,attackers,s);assert.equal(q.hand.length,2);s.verify([q]);
});
test('Gryphon and direwolf grant hand rewards; Coiler summons generated eligible rattles directly without touching stock',()=>{
  const s=stock(),p=seat(b('gryphon',true)),wolf=seat(b('direwolf'));p.tier=4;
  battle(p,foe(),s);battle(wolf,foe(),s);assert(wolf.hand.some(c=>c.id===spell.goldrinn.id));assert.equal(p.hand.filter(isBeast).length,2);
  assert(p.hand.filter(isBeast).every(c=>c.tier<=4));s.verify([p]);release(p,s);
  const c=seat(b('ghastcoiler',true)),ctx=tavernContext(c,rng(34),s,[],1).ctx,spawned=[];
  deathrattle(ctx,c.board[0],u=>spawned.push(u));
  assert.equal(spawned.length,4);assert(spawned.every(x=>x.stockCopies===0&&hasRattle(x)&&x.tag!=='ghastcoiler'&&s.left.has(x.name)));
  s.verify([]);
});
test('2304-game checkpoint runs eight seats with beasts and stock auditing, no weight update',()=>{
  const m=loadModel(new URL('./model-v9-top4-2304.json',import.meta.url)),before=weightHash(m);
  const g=runGame(3300000201,Array.from({length:8},()=>actor(m)),{activeTribes:['野兽'],auditStock:true,record:false});
  assert.equal(new Set(g.rank).size,8);assert.equal(g.ruleset,RULESET);assert.equal(m.games,2304);assert.equal(weightHash(m),before);
});
