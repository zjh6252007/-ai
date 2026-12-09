import test from 'node:test';
import assert from 'node:assert/strict';
import {NEUTRALS,NLIST,GEM,FORT,TRIBES,lobby,KEYS,menagerie} from './neutral.mjs';
import {CARDS,rng} from './rules.mjs';
import {Stock,fillShop,clearShop,release} from './stock.mjs';
import {fight,legal,recruit,runGame} from './engine.mjs';
import {chestDemo} from './demos.mjs';
import {planner} from './agents.mjs';
import {tavernContext} from './recruit-effects.mjs';
import {CHEST} from './pirate-cards.mjs';
import {advanceChest,gild} from './piracy.mjs';
const R=()=>0, noop=()=>{}, ai=act=>({act:v=>({action:act(v)}),order:v=>v.board.map((_,i)=>i)});
const card=(tag,g=false)=>{const c={...([...NEUTRALS,...CARDS].find(x=>x.tag===tag)),stockCopies:0};assert.ok(c.name,tag);if(g)gild(c);return c;};
const p0=(board=[])=>({seat:0,hero:'warden',hp:30,gold:10,undeadAtk:0,tier:5,cost:10,board,shop:[],hand:[],discover:[]});
const step=(p,a,s=new Stock(),turn=1)=>{assert.ok(legal({...p,turn}).includes(a),a);const es=[];tavernContext(p,R,s,es,turn).execute(a);return es;};
const enemy=(atk=50,hp=999)=>p0([{name:'靶',atk,hp,tier:1}]);
test('26 neutral identities, printed normal/gold stats, correctly scoped metadata and no invented tribal tag',()=>{
 assert.deepEqual(Array.from({length:7},(_,i)=>NEUTRALS.filter(c=>c.tier===i+1).length),[1,4,4,6,8,2,1]);
 assert.ok(NEUTRALS.every(c=>c.tribes.length===0&&!c.tribe));assert.equal(new Set(NLIST.flatMap(x=>[x.id,x.goldId])).size,52);
 for(const x of NLIST){const g=card(x.tag,true);assert.deepEqual([g.atk,g.hp],[x.goldAtk,x.goldHp]);}
 assert.deepEqual(NEUTRALS.filter(c=>c.requiresTribe).map(c=>[c.name,c.requiresTribe]),[['变装盗墓贼','亡灵'],['坎格尔的学徒','机械'],['护猪牧人','野猪人']]);assert.equal(CARDS.length,209);
});
test('all eight tribe switches: shop, refresh, discovery, random draw and chest share lobby rules independently of player board',()=>{
 const gates=['机械','野猪人','亡灵'];for(let mask=0;mask<8;mask++){
  const active=gates.filter((_,i)=>mask&(1<<i)),s=new Stock(active),p=p0();p.tier=6;p.activeTribes=active;
  for(const c of NEUTRALS.filter(c=>c.requiresTribe)){const want=active.includes(c.requiresTribe);
   assert.equal(s.left.has(c.name),want);const d=s.draw(x=>x.name===c.name,R);assert.equal(!!d,want);s.put(d);
   const ds=s.discover(6,R,x=>x.name===c.name);assert.equal(ds.length,Number(want));ds.forEach(x=>s.put(x));
  }
  assert.ok(!s.left.has(card('ra').name));
  const names=new Set();for(let i=0;i<s.cards.length;i++){
    p.hand=[{...CHEST,left:1}];advanceChest(p,1,()=>(i+.5)/s.cards.length,p.board,noop);
    names.add(p.hand[0].name);assert.ok(p.hand[0].golden&&lobby(p.hand[0],active));
  }assert.deepEqual(names,new Set(s.cards.map(c=>c.name)));p.hand=[];
  for(let i=0;i<10;i++){clearShop(p,s);fillShop(p,s,rng(i));assert.ok(p.shop.every(c=>c.kind==='spell'||lobby(c,active)));}release(p,s);s.verify([]);
 }assert.throws(()=>new Stock(['不存在']));
});
test('lobby is selected once per game, seeded by default; explicit empty lobby contains only ungated neutrals',()=>{
 const g=runGame(17,Array(8).fill(planner),{activeTribes:[],auditStock:true});assert.deepEqual(g.activeTribes,[]);
 for(const h of g.history)for(const rec of h.recruit){assert.deepEqual(rec.start.activeTribes,[]);assert.ok(rec.start.shop.every(c=>c.kind==='spell'||!c.requiresTribe&&c.tribes?.length===0));}
 const out=runGame(17,Array(8).fill(planner),{record:false});assert.equal(out.activeTribes.length,5);assert.deepEqual(out,runGame(17,Array(8).fill(planner),{record:false}));
});
test('three deterministic full lobbies actually play each conditional neutral only when its required tribe is enabled',()=>{
 for(const [seed,tag,activeTribes] of [[0,'robber',['亡灵']],[2,'kangor',['机械']],[5,'herder',['野猪人']]]){const c=card(tag),g=runGame(seed,Array(8).fill(planner),{auditStock:true,activeTribes});assert.ok(g.activeTribes.includes(c.requiresTribe));
 assert.ok(g.history.some(h=>h.recruit.some(r=>r.decisions.some(d=>d.action.startsWith('play:')&&d.card?.replace('金色·','')===c.name))));}
});
test('patron fills the seventh spot once; traveler gets a ticket for surviving (not merely winning)',()=>{
 const p=p0([card('patron'),...Array.from({length:5},(_,i)=>({...CARDS[i],stockCopies:0}))]);p.hand=[card('traveler')];step(p,'play:0');
 assert.ok(p.board[0].missionDone);assert.deepEqual([p.board[0].atk,p.board[0].hp],[4,4]);assert.deepEqual([p.board.at(-1).atk,p.board.at(-1).hp],[4,3]);
 p.board=[card('traveler',true)];p.tier=2;fight(p,p0([]),R,true,{persist:[true,false]});assert.deepEqual(p.hand.map(c=>[c.tag,c.tier]),[['ticket',3],['ticket',3]]);
 fight(p,p0([]),R,true,{persist:[true,false]});assert.equal(p.hand.length,2);p.tier=5;step(p,'cast:0');assert.ok(p.discover.length&&p.discover.every(c=>c.tier===3));
 const dead=p0([card('traveler')]);fight(dead,enemy(),R,true,{persist:[true,false]});assert.equal(dead.hand.length,0);
});
test('scout upgrades only while on board, can discover above tavern; turtle sells for 5/10 after loss, otherwise one',()=>{
 const p=p0();p.tier=2;p.hand=[card('scout',true)];const s=new Stock();step(p,'play:0',s);
 while(p.discover.length)step(p,'discover:0',s);for(let t=2;t<=6;t++)recruit(p,ai(()=> 'end'),t,R,R,false,s);
 const q=recruit(p,ai(v=>v.discover.length?'discover:0':v.board.length?'sell:0':'end'),7,R,R,true,s);
 assert.equal(q.decisions.filter(d=>d.action.startsWith('discover')).length,2);assert.ok(q.decisions.flatMap(d=>d.events).some(e=>e.kind==='tier:6'));
 for(const g of [false,true])for(const last of ['loss','win','draw']){const v=p0([card('turtle',g)]);v.lastBattle=last;
 const rec=recruit(v,ai(o=>o.board.length?'sell:0':'end'),2,R,R,true,new Stock());assert.equal(rec.end.gold-rec.start.gold,last==='loss'?(g?10:5):1);}
});
test('thief steals the strongest MINIONS, not a buy; fifth paid purchase (spell counts) triggers exact tier four once',()=>{
 const s=new Stock(),p=p0([card('thief',true),card('artisan')]);p.shop=[s.draw(c=>c.tag==='crew',R),{...FORT},s.draw(c=>c.tag==='rogers',R),s.draw(c=>c.tag==='privateer',R)];
 step(p,'activate:0',s);assert.equal(p.gold,8);assert.deepEqual(p.hand.map(c=>c.tag),['privateer','rogers']);assert.ok(!p.board[1].progress);
 assert.ok(!legal({...p,turn:1}).includes('activate:0'));p.board[1].progress=4;p.hand=[]; // return the two reserved fixtures
 for(const tag of ['privateer','rogers'])s.put({...CARDS.find(c=>c.tag===tag)});
 const q=recruit(p,ai(v=>v.discover.length?'discover:0':v.shop[1]?'buy:1':'end'),2,R,R,true,s,()=>s.verify([p]));
 assert.ok(q.decisions.some(d=>d.events.some(e=>e.kind==='tier:4')));assert.ok(p.board[1].missionDone);assert.ok(p.hand.some(c=>c.tier===4));release(p,s);s.verify([]);
});
test('Brann, groundskeeper, choose-one botanist, targeted spells and Balinda: board doubles, tavern does not; gem grants boars shield',()=>{
 const p=p0([card('brann'),card('balinda')]);p.hand=[card('grounds')];step(p,'play:0');assert.equal(p.hand.length,4);assert.ok(p.hand.every(c=>c.tag==='fort'));
 p.hand.unshift(card('botanist'));step(p,'play:0:mode:attack');assert.equal(p.spellAtk,2);
 const a=p.board[0];step(p,'cast:0:board:0');assert.deepEqual([a.atk,a.hp,a.taunt],[6,10,true]);
 p.shop=[card('brann')];step(p,'cast:0:shop:0');assert.deepEqual([p.shop[0].atk,p.shop[0].hp],[4,7]);
 p.hand.unshift(card('herder'));step(p,'play:0');assert.equal(p.hand.filter(c=>c.tag==='gem').length,2);
 const hog={name:'测试野猪人',tribe:'野猪人',atk:1,hp:1,tier:1};p.board.push(hog);
 step(p,'cast:'+p.hand.findIndex(c=>c.tag==='gem')+':board:5');assert.deepEqual([hog.atk,hog.hp,hog.divine],[3,3,true]);
});
test('robber destroys exactly once, copies base not enchantments, Titus repeats the victim deathrattle, reef and performer have different discover pools',()=>{
 const p=p0([card('titus'),{...card('bonehead'),atk:99,hp:45,rituals:1}]),s=new Stock(['亡灵','机械']);p.hand=[card('robber')];
 const es=step(p,'play:0:board:1',s);assert.equal(es.filter(e=>e.type==='robber-copy').length,1);const copied=p.hand[0];assert.deepEqual([copied.atk,copied.hp,copied.rituals,copied.stockCopies],[1,1,undefined,0]);
 assert.ok(es.filter(e=>e.type==='bonehead-summon').length>=2);
 const q=p0([card('bonehead')]);q.hand=[card('reef'),card('performer')];step(q,'play:0',s);assert.ok(q.discover.length&&q.discover.every(c=>c.tribe==='机械'));
 step(q,'discover:0',s);step(q,'play:0',s);assert.ok(q.discover.length===3&&q.discover.every(c=>c.kind==='spell'&&c.tier<=q.tier));step(q,'discover:0',s);s.verify([q]);
});
test('guard grants two/four unique temporary keywords, expires next turn; Drakkari repeats musician and ticks the chest twice',()=>{
 for(const gold of [false,true]){const p=p0([card('guard',gold),card('thief')]);step(p,'activate:0:board:1');assert.equal(new Set(p.board[1].tempKeys).size,gold?4:2);
 assert.ok(p.board[1].tempKeys.every(k=>KEYS.includes(k)));recruit(p,ai(()=> 'end'),2,R,R,false,new Stock());assert.equal(p.board[1].tempKeys,undefined);}
 const p=p0([card('musician'),card('drakkari'),card('crew'),card('parrot'),card('hooktail')]);assert.equal(menagerie(p.board,R).length,3);
 p.hand=[{...CHEST}];let q=recruit(p,ai(()=> 'end'),2,R,R,true,new Stock());
 assert.deepEqual(q.automatic.filter(e=>e.type==='music').map(e=>[e.amount,e.targets.length]),[[3,3],[4,3]]);assert.equal(q.end.hand[0].left,3);
});
test('chest: one/two/three ticks per end, open once even when extra triggers remain, generated by real Blaster battlecry',()=>{
 for(const [drakkari,expected] of [[0,[[4],[3],[2],[1],[0]]],[1,[[4,3],[2,1],[0]]],[2,[[4,3,2],[1,0]]]]){
  const a=chestDemo({drakkari});assert.deepEqual(a.map(q=>q.automatic.filter(e=>e.type==='chest-tick').map(e=>e.left)),expected);
  assert.equal(a.flatMap(q=>q.automatic).filter(e=>e.type==='chest-open').length,1);
  assert.ok(a.at(-1).end.hand.length===1&&a.at(-1).end.hand[0].golden&&a.at(-1).end.hand[0].tier<=a.at(-1).end.tier);
 }
 for(const [board,expected] of [[[card('drakkari'),card('drakkari')],3],[[card('drakkari'),card('drakkari',true)],2]]){
  const p=p0(board);p.hand=[{...CHEST}];const q=recruit(p,{...ai(()=>'end'),act:()=>({action:'end',delayMs:100000})},1,R,R,true,new Stock());
  assert.equal(q.clock.reason,'timeout');assert.equal(q.end.hand[0].left,expected);
 }
});
test('venom consumes only on damage, straight shot strips before striking and windfury strikes consecutively, comeback gains attack',()=>{
 assert.equal(fight(p0([card('spore')]),enemy(),R,true).winner,-1);
 const shield=enemy();shield.board[0].divine=true;assert.equal(fight(p0([card('spore')]),shield,R,true).winner,1);
 const foe=p0([{...card('spore'),divine:true,reborn:true,taunt:true,atk:1,hp:30}]);const b=fight(p0([card('shot')]),foe,R,true);
 assert.deepEqual(b.hits.slice(0,2).map(h=>h.side),[0,0]);assert.equal(b.hits[0].targetHp,27);assert.ok(!b.events.some(e=>e.type==='reborn'));
 const z=fight(p0([card('comeback',true)]),enemy(7,99),R,true);assert.equal(z.events.find(e=>e.type==='steal-attack').amount,14);
});
test('bomb hurts all others on both sides, Leeroy destroys its killer, Kangor summons first two friendly dead mechs without buffs',()=>{
 const p=p0([card('bomb'),{...CARDS[0],atk:18,hp:1},{...CARDS[3],hp:1,shield:false},card('kangor')]);const e=fight(p,enemy(99,999),R,true).events;
 assert.deepEqual(e.filter(x=>x.type==='kangor-summon').map(x=>[x.name,x.atk,x.hp]),[CARDS[0],CARDS[3]].map(c=>[c.name,c.atk,c.hp]));
 const b=fight(p0([card('leeroy')]),enemy(),R,true);assert.equal(b.winner,-1);assert.equal(b.events.filter(x=>x.type==='leeroy-kill').length,1);
 const z=fight(p0([card('bomb',true)]),p0([card('leeroy')]),R,true);assert.ok(z.events.some(e=>e.type==='leeroy-kill'&&e.target===card('bomb').name));
});
test('Mantid counts distinct represented types, buffs only in combat; tier 7 Ra battlecry/rally/death each give a tier-six card from the live lobby',()=>{
 const p=p0([card('mantid'),card('crew'),card('crew'),card('bonehead')]);const es=fight(p,enemy(),R,true).events;
 const start=es.find(e=>e.type==='mantid-start');assert.equal(start.amount,10);assert.equal(start.keys.length,2);assert.equal(p.board[0].atk,5);
 const q=p0(),s=new Stock(['亡灵']);q.activeTribes=s.active;q.hand=[card('ra')];step(q,'play:0',s);
 const b=fight(q,enemy(),R,true,{persist:[true,false],stock:s});assert.equal(q.hand.length,1);assert.ok(q.hand[0].golden&&q.hand[0].stockCopies===3&&q.hand[0].tier===6&&lobby(q.hand[0],s.active));
 assert.equal(b.events.filter(x=>x.type==='ra-six').length,2);s.verify([q]);
});
