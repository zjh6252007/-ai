import test from 'node:test';
import assert from 'node:assert/strict';
import {chromas,dragonCards,DRAGONS,isDragon} from './dragon-cards.mjs';
import {Stock,sevens,tavernSpells} from './stock.mjs';
import {CARDS,RULESET} from './rules.mjs';
import {observe,recruit,legal,fight,runGame} from './engine.mjs';
import {tavernContext} from './recruit-effects.mjs';
import {deathrattle,hasRattle} from './triggers.mjs';
import {endUnit} from './end-turn.mjs';
import {spell} from './spell-cards.mjs';
import {price} from './undead.mjs';
import {actor,weightHash} from './learned-policy.mjs';
import {loadModel} from './selfplay.mjs';
const z=()=>0,stats=c=>[c.atk,c.hp];let stock;
test.beforeEach(()=>{stock=new Stock(['龙']);});
function unit(tag,golden=false){const c=dragonCards.find(c=>c.tag===tag)??CARDS.find(c=>c.tag===tag);assert(c,tag);
  return {...c,golden,atk:c.atk*(golden?2:1),hp:c.hp*(golden?2:1),stockCopies:0};}
const seat=(...board)=>({hero:'warden',tier:6,hp:30,gold:10,board,shop:[],hand:[],discover:[],activeTribes:stock.active});
const wall=()=>seat({name:'dummy',atk:80,hp:999,tier:1});
const act=(p,s,turn=1,r=z)=>{assert(legal(observe(p,turn)).includes(s),s);return tavernContext(p,r,stock,[],turn).execute(s);};
const play=(p,tag,suffix='')=>{p.hand.unshift(unit(tag));act(p,'play:0'+suffix);};
const end=(p,turn=1)=>recruit(p,{act:v=>({action:v.discover.length?'discover:0':'end'}),order:v=>v.board.map((_,i)=>i)},turn,z,z,false,stock);
const hit=(p,q=wall())=>fight(p,q,z,true,{stock,persist:[true,false]});
test('dragon prints: 22 cards, five generated colors, dual tribes, seven-star special source only',()=>{
  assert.deepEqual(Array.from({length:7},(_,i)=>DRAGONS.filter(c=>c.tier===i+1).length),[2,3,3,4,6,3,1]);
  assert.equal(chromas.length,5);assert.equal(new Set(dragonCards.flatMap(c=>[c.id,c.goldId])).size,54);
  assert.equal(stock.cards.filter(isDragon).length,22);assert(!new Stock([]).cards.some(isDragon));
  for(const [tribe,tag] of [['恶魔','felDragon'],['纳迦','firescale'],['海盗','hooktail']])assert.deepEqual(new Stock([tribe]).cards.filter(isDragon).map(x=>x.tag),[tag]);
  for(const c of [...chromas,unit('obsidian')])assert(!stock.left.has(c.name));
  assert(sevens(['龙']).some(c=>c.tag==='obsidian'));assert(!sevens([]).some(c=>c.tag==='obsidian'));
  assert(tavernSpells(7,['龙']).every(c=>c.tier<=6));assert(!tavernSpells(6,['恶魔']).includes(spell.dragonstorm));
});
test('Kalecgos triggers per real battlecry incl non-dragons / Brann, not mere plays; Reverb actually casts Roar',()=>{
  const p=seat(unit('kalecgos'),unit('brann'));play(p,'synth');
  assert.deepEqual(stats(p.board[0]),[10,18]);assert.deepEqual(stats(p.board[2]),[7,8]);
  play(p,'emeraldrake');assert.equal(p.board[0].atk,10);
  play(p,'alleycat');assert.equal(p.board[0].atk,14);
  const q=seat(unit('tarecgosa'),unit('brann'));q.hand=[unit('reverb',true)];
  assert(!legal(observe(q,1)).includes('play:0:board:1'));act(q,'play:0:board:0');assert.equal(q.tavernCasts,4);
  end(q);assert.deepEqual(stats(q.board[0]),[16,16]);
});
test('gold future fighter discounts the next TWO battlecry purchases; UI, legal actions and actual payment agree',()=>{
  const p=seat(unit('futureFighter',true));end(p);p.board=[];
  p.shop=['synth','emeraldrake','synth','synth'].map(t=>unit(t));p.cryDiscounts[0]++; // another normal fighter's discount
  assert.deepEqual(observe(p,2).shop.map(price),[1,3,1,1]);p.gold=1;
  assert(legal(observe(p,2)).includes('buy:0'));assert(!legal(observe(p,2)).includes('buy:1'));
  const buys=['buy:1','buy:0','buy:2','buy:3','end'];p.capBonus=10;
  const rec=recruit(p,{act:()=>({action:buys.shift()}),order:()=>[]},2,z,z,true,stock);
  assert.deepEqual(rec.decisions.filter(x=>x.action.startsWith('buy')).map(x=>x.goldBefore-x.goldAfter),[3,1,2,3]);assert.equal(p.cryDiscounts.length,0);
});
test('engineer uses 1 gold and targets one end effect only, including attached Roar and non-dragon EOT, never ticks chest',()=>{
  const p=seat(unit('engineer',true),unit('netherDrake'),unit('emeraldrake'));
  Object.assign(p.board[1],{endAtk:3,endHp:3});p.hand=[{kind:'chest',id:'BG36_520t',left:5}];
  act(p,'activate:0:board:1');assert.equal(p.gold,9);assert.equal(p.board[1].improvements,2);
  assert.deepEqual(stats(p.board[1]),[16,24]);assert.deepEqual(stats(p.board[2]),[6,9]);assert.equal(p.hand[0].left,5);
  assert(!legal(observe(p,1)).some(a=>a.startsWith('activate:0')));assert(legal(observe(p,2)).includes('activate:0:board:2'));
  const q=seat(unit('engineer'),unit('waveSurfer'),unit('engineer'));assert(!legal(observe(q,1)).includes('activate:0:board:2'));
  q.activeTribes=['龙','元素'];tavernContext(q,z,new Stock(q.activeTribes),[],1).execute('activate:0:board:1');assert.equal(q.hand.length,1);
});
test('Scalelord charges 2, doubles the cast when golden; only playing a dragon refreshes it',()=>{
  const p=seat(unit('scalelord',true),unit('emeraldrake'));act(p,'activate:0');
  assert.equal(p.gold,8);assert.equal(p.tavernCasts,2);assert.equal(p.board[1].endAtk,4);
  play(p,'brann');assert(!legal(observe(p,1)).includes('activate:0'));
  play(p,'firescale');act(p,'activate:0');assert.equal(p.gold,6);assert.equal(p.tavernCasts,4);assert.equal(p.board[2].endHp,undefined);
  p.gold=1;play(p,'synth');assert(!legal(observe(p,1)).includes('activate:0'));
});
test('card generation: golden rewards, five different Chroma battlecries, hand cap and stock',()=>{
  const p=seat(unit('twilightDrake',true),unit('ignition',true),unit('felDragon'));end(p);
  assert.equal(p.hand.length,6);assert.equal(p.hand.filter(c=>c.tag==='blueChroma').length,2);assert(p.hand.filter(c=>c.kind==='spell').every(c=>c.tier<=6));
  assert.deepEqual([p.spellAtk,p.spellHp],[1,1]);stock.verify([p]);
  const q=seat(unit('emeraldrake'));for(const t of ['redChroma','blackChroma','greenChroma','bronzeChroma','blueChroma'])play(q,t);
  assert.deepEqual(stats(q.board[0]),[4,7]);assert.deepEqual([q.spellAtk,q.spellHp],[1,1]);assert.equal(q.hand[0].cost,2);stock.verify([q]);
  const a=seat();a.hand=[unit('drakeCaregiver',true)];act(a,'play:0',1,()=>.99);
  assert.equal(a.hand.filter(x=>x.tag==='redChroma').length,2);a.discover.forEach(c=>stock.put(c));a.discover=[];
  const ctx=tavernContext(a,()=>.99,stock,[],1).ctx;for(const tag of ['drakeCaregiver','firescale','timeMount']){
    const c=unit(tag,true);assert(hasRattle(c));deathrattle(ctx,c,()=>{});}
  assert.deepEqual(a.hand.filter(c=>c.tag==='redChroma').map(c=>[!!c.golden,c.stockCopies]),[[true,0],[false,0]]);assert.equal(a.hand.filter(c=>c.tag==='ring').length,2);
  assert.equal(a.hand.filter(c=>c.tag==='roar').length,2);endUnit(ctx,stock,unit('ignition',true));assert.equal(a.hand.length,10);stock.verify([a]);
});
test('Poet / Tarecgosa retain enchantments, not damage: Golden multipliers do not compound or leak to a probe or ghost',()=>{
  const p=seat(unit('tarecgosa',true),unit('poet',true),unit('emeraldrake'),unit('synth'),unit('amberGuardian'));
  const initial=structuredClone(p);fight(p,wall(),z,true);assert.deepEqual(p,initial);
  fight(wall(),p,z,true,{persist:[true,false],stock});assert.deepEqual(p,initial);
  hit(p);assert.deepEqual(stats(p.board[0]),[14,14]);assert.equal(p.board[0].divine,true);
  assert.deepEqual(stats(p.board[2]),[2,5]);assert.deepEqual(stats(p.board[3]),[3,4]);assert.deepEqual(stats(p.board[1]),[4,6]);
  const q=seat(unit('tarecgosa'),unit('synth'));hit(q);assert.deepEqual(stats(q.board[0]),[5,5]);
});
test('Survival Drake crossing the threshold mid-combat gains permanent shield, no mid-fight regrant after losing it',()=>{
  const p=seat(unit('survivalDrake'),unit('synth',true),unit('synth'));const r=hit(p);
  assert.equal(p.board[0].atk,3);assert(p.board[0].missionDone&&p.board[0].divine);
  assert.equal(r.events.filter(e=>e.type==='dragon-mission').length,1);assert.equal(hit(p).events.filter(e=>e.type==='dragon-mission').length,0);
  const q=seat(unit('survivalDrake'));q.hand=[{...spell.arrow}];act(q,'cast:0:board:0');assert(q.board[0].divine);
});
test('Runic Arcanist casts real rings before later Evoker; retained stats and permanent cast improvements are separate',()=>{
  const p=seat(unit('tarecgosa'),unit('runicArcanist'),unit('evoker'));p.spellAtk=1;p.spellHp=2;
  const r=hit(p);assert.equal(r.events.filter(e=>e.type==='combat-cast').length,2);assert.equal(p.board[2].improvements,2);
  assert.deepEqual(stats(p.board[0]),[14,16]);assert.deepEqual(stats(p.board[1]),[2,4]);assert.equal(p.tavernCasts,2);
  p.hand=[{...spell.coin}];act(p,'cast:0');assert.equal(p.board[2].improvements,3);
  const q=seat(unit('runicArcanist',true));hit(q);assert.equal(q.tavernCasts,4);
});
test('Azure Whelp and Time Mount grant on attack; deathrattle is separate, generated Roar is not a cast',()=>{
  const p=seat(unit('azureWhelp',true),unit('timeMount'));hit(p);
  assert.equal(p.spellHp,2);assert.equal(p.hand.filter(c=>c.tag==='roar').length,1); // mount dies defending before attacking
  const q=seat(unit('timeMount'));hit(q);assert.equal(q.hand.length,2);assert.equal(q.tavernCasts,undefined);
});
test('Obsidian rally resolves damage before the exchange; golden hits both neighbours and does not hit unrelated enemies',()=>{
  for(const golden of [false,true]){
    const p=seat(unit('obsidian',golden));p.board.push(...['x','y'].map(name=>({name,atk:0,hp:8,tier:1})));
    const q=seat(...['a','b','c'].map((name,i)=>({name,atk:50,hp:100,tier:1,taunt:i===1})));
    const r=hit(p,q);const hits=r.events.filter(e=>e.type==='obsidian-rally'&&e.hit===0);
    assert.deepEqual(hits.map(e=>e.target),golden?['b','a','c']:['b','a']);assert.equal(r.hits[0].targetHp,100-2*p.board[0].atk);
  }
});
test('2304-game checkpoint plays eight dragon seats with full stock audit; no training or weight edits',()=>{
  const m=loadModel(new URL('./model-v9-top4-2304.json',import.meta.url)),before=weightHash(m);
  const g=runGame(3300000301,Array.from({length:8},()=>actor(m)),{activeTribes:['龙'],auditStock:true,record:false});
  assert.equal(new Set(g.rank).size,8);assert.equal(g.ruleset,RULESET);assert.equal(m.games,2304);assert.equal(weightHash(m),before);
});

