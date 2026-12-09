import test from 'node:test';
import assert from 'node:assert/strict';
import {CARDS,RULESET} from './rules.mjs';
import {mech,MECHS,isMech,summonedMech,power} from './mech-cards.mjs';
import {Stock,release,merge,sevens} from './stock.mjs';
import {tavernContext} from './recruit-effects.mjs';
import {observe,legal,recruit,runGame,fight} from './engine.mjs';
import {kw} from './neutral.mjs';
import {spell,BATTLECRIES} from './spell-cards.mjs';
import {hasRattle} from './triggers.mjs';
import {mechEnd} from './mechs.mjs';
import {actor,weightHash} from './learned-policy.mjs';
import {loadModel} from './selfplay.mjs';

const zero=()=>0,card=summonedMech,stats=c=>[c.atk,c.hp];
const unit=(atk=1,hp=1,attrs={})=>({name:'测试随从',tier:1,atk,hp,stockCopies:0,...attrs});
const seat=(...board)=>({tier:6,gold:10,hero:'warden',hp:30,cost:null,activeTribes:['机械'],board,shop:[],hand:[],discover:[]});
const stock=()=>new Stock(['机械']);
const draw=(s,tag)=>s.draw(c=>c.tag===tag,zero);
function play(p,s,action,r=zero){
  assert(legal(observe(p,1)).includes(action),action);
  const events=[];tavernContext(p,r,s,events,1).execute(action);s.verify([p]);return events;
}
test('23 distinct Mech prints: tribe gates, duos, special seven, token and golden versions',()=>{
  assert.deepEqual(Array.from({length:7},(_,i)=>MECHS.filter(c=>c.tier===i+1).length),[2,3,5,6,4,2,1]);
  assert.equal(new Set(MECHS.flatMap(c=>[c.id,c.goldId])).size,46);
  assert.equal(MECHS.filter(c=>c.magnetic).length,6);
  for(const c of MECHS)assert.deepEqual(stats(card(c.tag,true)),[2*c.atk,2*c.hp]);
  const s=stock(),d=new Stock(['机械'],true),u=new Stock(['亡灵']);
  assert.equal(s.cards.filter(isMech).length,27);assert.equal(d.cards.filter(isMech).length,28);
  assert(!s.left.has(mech.reinforcement.name)&&d.left.has(mech.reinforcement.name));
  assert.deepEqual(u.cards.filter(isMech).map(x=>x.tag),['prosthetic']);assert(!new Stock([]).cards.some(isMech));
  assert(!CARDS.includes(mech.beatboxer)&&!s.left.has(mech.microbot.name));
  assert(sevens(s.active).includes(mech.beatboxer));assert(!sevens([]).includes(mech.beatboxer));
  assert(BATTLECRIES.has('scrapmech')&&BATTLECRIES.has('rescueBot'));
});
test('full board permits magnetic but not normal play; Prosthetic Hand also fits Undead',()=>{
  const s=stock(),p=seat(card('deflect'),unit(2,2,{tribe:'亡灵'}),...Array.from({length:5},(_,i)=>unit(1,1,{name:'靶'+i})));
  p.hand=[draw(s,'annoyModule'),draw(s,'prosthetic')];
  const actions=legal(observe(p,1)).filter(x=>x.startsWith('play:'));
  assert.deepEqual(actions,['play:0:magnet:0','play:1:magnet:0','play:1:magnet:1']);
  play(p,s,actions[0]);play(p,s,'play:0:magnet:1');
  assert.equal(p.board.length,7);assert(kw(p.board[0],'taunt')&&kw(p.board[0],'shield'));assert(p.board[1].reborn);
  assert.deepEqual(stats(p.board[0]),[5,6]);release(p,s);s.verify([]);
});
test('component powers on a host stack, golden versions keep their text through a triple; sale returns exact stock',()=>{
  const s=stock(),p=seat(draw(s,'cord'));p.hand=[draw(s,'assembler'),draw(s,'accordion'),card('lullabot',true)];
  play(p,s,'play:0:magnet:0');play(p,s,'play:0:magnet:0');play(p,s,'play:0:magnet:0');
  while(p.discover.length)play(p,s,'discover:0');
  p.hand.push(draw(s,'cord'),draw(s,'cord'));assert(merge(p,mech.cord.name));s.verify([p]);
  const host=p.hand.find(c=>c.tag==='cord'&&c.golden);assert.equal(power(host,'assembler'),1);assert.equal(power(host,'lullabot'),2);
  p.hand.splice(p.hand.indexOf(host),1);p.board.push(host);
  const rec=recruit(p,{act:()=>({action:'end'}),order:()=>[0]},2,zero,zero,true,s);
  assert.equal(rec.start.gold,5);assert.equal(rec.end.board[0].hp,rec.start.board[0].hp+2);
  const b=fight(p,seat(unit(100,100)),zero,true);assert(b.events.some(e=>e.type==='microbot-summon'&&e.atk===2));
  assert(b.events.some(e=>e.type==='astral-summon'&&e.atk===3));release(p,s);s.verify([]);
});
test('scrap discovery reserves real mechs, attaches non-magnetic deathrattles directly, including with a full hand',()=>{
  const s=stock(),p=seat(card('deflect'));p.hand=[card('scrapmech',true),...Array.from({length:9},()=>({...spell.coin}))];
  play(p,s,'play:0:board:0');assert(p.discover.every(isMech));p.hand.push({...spell.coin});
  for(let k=0;k<2;k++){assert.equal(p.choiceKind,'scrapMagnet');play(p,s,'discover:0');assert.equal(p.hand.length,10);}
  assert.equal(p.board[0].modules.length,2);assert(p.discover.length===0);release(p,s);s.verify([]);
  const t=stock(),q=seat(card('annoyModule'));
  // Select Cord Puller from the final three available physical mechs.
  const reserved=[];for(let u;(u=t.draw(c=>!['cord','rescueBot','deflect'].includes(c.tag),zero));)reserved.push(u);
  q.hand=[card('scrapmech')];tavernContext(q,zero,t,[],1).execute('play:0:board:0');
  const j=q.discover.findIndex(c=>c.tag==='cord');assert(j>=0);tavernContext(q,zero,t,[],1).execute('discover:'+j);
  assert(hasRattle(q.board[0]));assert.equal(q.board[0].magStock[mech.cord.name],1);
  reserved.forEach(c=>t.put(c));release(q,t);t.verify([]);
});
test('beatboxers copy the actual attachment without a loop or duplicated physical copies; decoder and lancer',()=>{
  const s=stock(),p=seat(card('decoder'),card('hammerHero'),card('lancer'),card('beatboxer',true),card('beatboxer'));
  p.hand=[draw(s,'assembler')];const events=play(p,s,'play:0:magnet:0');
  assert.equal(events.filter(e=>e.type==='magnetize').length,4);
  assert.equal(power(p.board[0],'assembler'),1);assert.equal(power(p.board[3],'assembler'),2);assert.equal(power(p.board[4],'assembler'),1);
  assert.equal(p.board[1].improvements,4);
  assert.equal(p.board[0].atk,3+2+3+4*5);assert.equal(p.board[3].magStock,undefined);
  release(p,s);s.verify([]);
});
test('Astral counts only real summons, tracks copies everywhere without permanent double-count, prototype transfers keywords',()=>{
  const s=stock(),p=seat();p.hand=[card('astral'),card('astral')];p.shop=[card('astral')];
  play(p,s,'play:0');assert.deepEqual(stats(observe(p,1).board[0]),[3,4]);assert.deepEqual(stats(observe(p,1).shop[0]),[6,6]);
  play(p,s,'play:0');assert.deepEqual(observe(p,1).board.map(stats),[[6,6],[6,6]]);
  p.board.push({...card('prototype',true),wind:true,taunt:true});const foe=seat(unit(80,900));
  const probe=fight(p,foe,zero,true);assert.equal(p.astralSummons,2);
  assert.equal(probe.events.filter(e=>e.type==='prototype-summon').length,1);
  assert(probe.events.some(e=>e.type==='keyword-gain'&&e.source===mech.astral.name&&e.keys.includes('taunt')&&e.keys.includes('wind')));
  assert(probe.events.some(e=>e.type==='prototype-summon'&&e.atk===18&&e.hp===16)); // golden + two prior summons
  fight(p,foe,zero,true,{persist:[true,false],stock:s});assert.equal(p.astralSummons,3);
  assert.deepEqual(stats(observe(p,1).board[0]),[9,8]);assert.deepEqual(stats(p.board[0]),[3,4]);
  const full=seat(...Array.from({length:6},()=>unit(1,1)),card('prototype'));
  const b=fight(full,foe,zero,true);assert(b.events.some(e=>e.type==='prototype-summon'&&e.hit>0));
});
test('divine shields break, can be regained via combat summons, and reward only real seats',()=>{
  const s=stock(),p=seat(card('cord'),card('deflect'),card('launcher'),card('lightGen'),card('hammerHero'));
  p.board[2].progress=4;const raw=p.board.map(stats);
  const foe=seat(unit(99,999));const a=fight(p,foe,zero,true);
  assert(a.events.some(e=>e.type==='deflect')&&a.events.some(e=>e.type==='shield-lost'));
  assert.equal(p.hand.length,0);assert.equal(p.spellAtk,undefined);
  fight(p,foe,zero,true,{persist:[true,false],stock:s});
  assert(p.spellAtk>0&&p.board[2].missionDone);assert.equal(p.hand.length,2);assert(p.hand.every(c=>c.magnetic));
  assert.deepEqual(p.board.map(stats),raw);s.verify([p]);release(p,s);s.verify([]);
});
test('defense grants another minion a shield when attacked; reinforcement selects a teammate, not oneself',()=>{
  const def=card('defense'),a=unit(2,90);const e=fight(seat(def,a),seat(unit(99,999),unit(99,999),unit(99,999)),zero,true).events;
  assert(e.some(x=>x.type==='keyword-gain'&&x.source===a.name&&x.keys.includes('shield')));assert(!kw(a,'shield'));
  const p=seat(card('reinforcement',true)),mate=seat(unit(),unit(),unit());p.partner=mate;mate.partner=p;
  mechEnd(tavernContext(p,zero,stock(),[],1).ctx);assert.equal(mate.board.filter(c=>kw(c,'shield')).length,2);assert(!kw(p.board[0],'shield'));
});
test('Sentry aura works while attached, Light Generator is permanent, Sanctifier casts Sanctuary, rescue gives repair',()=>{
  const p=seat(card('sanctifier'),card('cord')),s=stock();p.hand=[card('enchantedSentry'),{...spell.banana},card('rescueBot')];
  play(p,s,'play:0:magnet:0');play(p,s,'cast:0:board:0');
  assert.deepEqual(stats(p.board[0]),[10,16]);assert.deepEqual(stats(p.board[1]),[6,2]);
  play(p,s,'play:0');assert.equal(p.hand[0].tag,'repair');
  const foe=seat(unit(99,999));p.board.push(card('sparky'),card('scraper',true));
  fight(p,foe,zero,true,{persist:[true,false],stock:s});assert(p.hand.some(c=>c.tag==='sanctuary'));
  assert.equal(p.hand.filter(c=>c.tag==='repair').length,2);assert.equal(p.hand.filter(c=>c.magnetic).length,2);
  release(p,s);s.verify([]);
});
test('v9 checkpoint can finish an audited eight-seat mech game without changing the weights',()=>{
  const m=loadModel(new URL('./model-v9-top4-2304.json',import.meta.url)),before=weightHash(m);
  const g=runGame(3300000137,Array.from({length:8},()=>actor(m)),{activeTribes:['机械'],auditStock:true,record:false});
  assert.equal(g.ruleset,RULESET);assert.equal(new Set(g.rank).size,8);assert.equal(m.games,2304);assert.equal(weightHash(m),before);
});
