import assert from 'node:assert/strict';
import test from 'node:test';
import {QLIST,QUILBOARS,GEM_BASE,GEM_REBORN,GOLEM,gemPower,gemsOn} from './quilboar.mjs';
import {CARDS,rng} from './rules.mjs';
import {Stock,clearShop,fillShop} from './stock.mjs';
import {gild} from './piracy.mjs';
import {legal,recruit,runGame,fight} from './engine.mjs';
import {tavernContext} from './recruit-effects.mjs';
import {planner} from './agents.mjs';
import {FORT,GEM} from './neutral.mjs';
const r=()=>0;
const card=(tag,gold=false)=>{const x=[...QUILBOARS,...CARDS].find(x=>x.tag===tag);assert.ok(x,tag);const c={...x,stockCopies:0};if(gold)gild(c);return c;};
const seat=(board=[])=>({seat:0,hero:'warden',tier:4,cost:9,hp:30,gold:10,hand:[],board,shop:[],discover:[]});
const stock=()=>new Stock(['野猪人']);
const action=(p,a,s=stock(),turn=1)=>{assert.ok(legal({...p,turn}).includes(a),a);const e=[];tavernContext(p,r,s,e,turn).execute(a);return e;};
const endAI={act:()=>({action:'end'}),order:v=>v.board.map((_,i)=>i)};
const enemy=(a=99,h=999)=>seat([{name:'测试随从',tier:1,atk:a,hp:h}]);
const duel=(p,q=enemy())=>fight(p,q,r,true,{persist:[true,false]});
test('19 printed base/gold pairs, correct tiers, no fabricated tier 2; only 18 released to a boar lobby and zero without boars',()=>{
 assert.deepEqual(Array.from({length:7},(_,i)=>QLIST.filter(c=>c.tier===i+1).length),[2,0,4,4,5,3,1]);
 assert.equal(new Set(QLIST.flatMap(c=>[c.id,c.goldId])).size,38);
 for(const c of QLIST){const g=card(c.tag,true);assert.deepEqual([g.atk,g.hp],[c.goldAtk,c.goldHp]);}
 for(const enabled of [false,true]){const s=new Stock(enabled?['野猪人']:['亡灵']);const n=s.cards.filter(c=>c.tribe==='野猪人').length;
 assert.equal(n,enabled?18:0);assert.equal(s.left.has('护猪牧人'),enabled);assert.ok(!s.left.has('囚牢恶霸'));
 for(let tier=1;tier<=7;tier++){const ds=s.discover(tier,r,c=>c.tribe==='野猪人'&&c.tier===tier);
 assert.equal(ds.length,enabled&&![2,7].includes(tier)?Math.min(3,QLIST.filter(c=>c.tier===tier).length):0);ds.forEach(c=>s.put(c));}s.verify([]);}
});
test('Geomancer and Foodie normal, golden: generation respects hand limit, choose-one is not doubled by Brann; old gems use upgraded current power',()=>{
 for(const gold of [false,true]){const m=gold?2:1,p=seat([card('brann')]);p.hand=[card('geomancer',gold)];
 action(p,'play:0');assert.equal(p.hand.length,4*m);assert.ok(p.hand.every(c=>c.id===GEM_BASE.id));
 const q=seat([card('brann')]),qs=stock();q.hand=[card('foodie',gold),{...GEM_BASE}];action(q,'play:0:mode:power',qs);assert.deepEqual(gemPower(q),[1+m,1+m]);
 while(q.discover.length)action(q,'discover:0',qs);const u=q.board[1],a=u.atk,h=u.hp;action(q,'cast:0:board:1');assert.deepEqual([u.atk-a,u.hp-h],[1+m,1+m]);assert.ok(!u.divine&&!u.reborn);
 const s=seat();s.hand=[card('foodie',gold),...Array(8).fill({...GEM_BASE})];action(s,'play:0:mode:gems');assert.equal(s.hand.length,10);assert.deepEqual(gemPower(s),[1,1]);}
});
test('Mangled Bandit: chosen discard returns its real copy to stock; once per turn, 0 gold; no free gains with empty hand',()=>{
 for(const gold of [false,true]){const p=seat([card('banditboar',gold)]),s=stock();p.gold=0;
 assert.ok(!legal({...p,turn:1}).some(a=>a.startsWith('activate:')));p.hand=[{...GEM_BASE},s.draw(c=>c.tag==='camper',r)];
 action(p,'activate:0:hand:1',s);assert.equal(p.gold,0);assert.equal(p.hand.length,1+(gold?6:3));s.verify([p]);
 assert.ok(!legal({...p,turn:1}).some(a=>a.startsWith('activate:')));assert.ok(legal({...p,turn:2}).includes('activate:0:hand:0'));}
});
test('Witch mission completes at 8 spell resolutions on that body: eighth uses old stats; player-specific and only once',()=>{
 for(const gold of [false,true]){const m=gold?2:1,p=seat([card('witch',gold)]);p.hand=Array.from({length:9},()=>({...GEM_BASE}));
 for(let i=1;i<=9;i++){const u=p.board[0],a=u.atk,h=u.hp;action(p,'cast:0:board:0');assert.deepEqual([u.atk-a,u.hp-h],i<=8?[1,1]:[1+2*m,1+3*m]);}
 assert.equal(p.board[0].progress,8);assert.ok(p.board[0].missionDone);assert.deepEqual(gemPower(seat()),[1,1]);}
 const q=seat([card('balinda'),card('witch')]);q.hand=[{...FORT}];action(q,'cast:0:board:1');assert.equal(q.board[1].progress,2);
});
test('Piper and Champion improve future gems globally across battle/recruit; Brann and Titus apply on the correct trigger',()=>{
 const p=seat([card('brann')]);p.hand=[card('champion')];action(p,'play:0');assert.deepEqual(gemPower(p),[3,3]);
 const q=seat([card('piper',true),card('champion'),card('titus')]);duel(q);assert.deepEqual(gemPower(q),[7,3]);assert.deepEqual(gemPower(p),[3,3]);
});
test('Roogug: normal/golden transfer ordinary gems, no name-to-name infinite chain, never trigger from a shop Roogug',()=>{
 for(const gold of [false,true]){const p=seat([card('roogug',gold),card('roogug'),card('witch')]);const g=gold?2:1;p.hand=[{...GEM_REBORN}];action(p,'cast:0:board:0');
 assert.equal(p.board[2].progress,g);assert.equal(p.board[2].hp,3+g);assert.ok(!p.board[2].reborn&&p.board[0].reborn);
 assert.equal(p.board[1].hp,6);p.shop=[card('roogug')];p.hand=[{...GEM_BASE}];action(p,'cast:0:shop:0');assert.equal(p.board[2].progress,g);}
});
test('Reborn and Shield Gems are independent, keywords awarded only to boars; Drakkari repeats farming; Earthpriest fires on actual new keyword only',()=>{
 const p=seat([card('rebornfarmer'),card('drakkari'),card('earthpriest'),card('witch')]);recruit(p,endAI,1,r,r,true,stock());
 assert.deepEqual(p.hand.map(c=>c.gemKey),['reborn','reborn']);action(p,'cast:0:board:3');assert.ok(p.board[3].reborn);assert.equal(p.board[3].progress,3);
 action(p,'cast:0:board:3');assert.equal(p.board[3].progress,4);
 p.hand=[{...GEM},{...GEM_REBORN}];action(p,'cast:0:board:3');assert.equal(p.board[3].progress,7);assert.ok(p.board[3].divine);
 action(p,'cast:0:board:1');assert.ok(!p.board[1].reborn);assert.equal(p.board[3].progress,7);
});
test('Brute counts actual spend, crosses threshold, unique temp keywords expire on next turn; guard notifies same Earthpriest',()=>{
 const p=seat([card('brute',true),card('earthpriest'),card('guard')]);const s=stock();
 const rolls={...endAI,act:v=>({action:v.turnSpent<5?'roll':'end'})};
 recruit(p,rolls,5,r,r,true,s);assert.equal(p.board[0].tempKeys.length,2);assert.equal(p.board[1].atk,9);
 recruit(p,endAI,6,r,r,true,s);assert.equal(p.board[0].tempKeys,undefined);action(p,'activate:2:board:0',s,6);assert.equal(p.board[1].atk,13);
});
test('Adventurer counts distinct keywords once, only targets another friendly boar, no shop targets; Shaman counts its own and repeats with Drakkari',()=>{
 const p=seat([card('bonker'),card('shaman'),card('roogug'),card('witch')]);p.hand=[card('adventurer')];p.shop=[card('witch')];
 const legalPlay=legal({...p,turn:1}).filter(a=>a.startsWith('play:'));assert.equal(legalPlay.length,4);action(p,'play:0:board:3');assert.equal(p.board[3].progress,4);
 const q=seat([card('shaman',true),card('drakkari'),card('camper')]);q.board[0].tempKeys=['taunt'];
 // Recruit expires stale keywords at its beginning, so Shaman's printed Windfury gives two waves per end trigger.
 const rec=recruit(q,endAI,2,r,r,true,stock());assert.equal(q.board[2].hp,3+2*2*2);assert.equal(rec.automatic.filter(e=>e.type==='blood-gem').length,24);
});
test('Rally: camper/bonker use transient gems (bonker excludes itself); Vine retains permanent gains; Warlord responds to non-boar Rally as well',()=>{
 for(const gold of [false,true]){const m=gold?2:1,p=seat([card('camper',gold)]);let b=duel(p);
 assert.equal(b.events.filter(e=>e.type==='blood-gem').length,m);assert.equal(p.board[0].hp,3*m);
 const q=seat([card('vine',gold)]);duel(q);assert.deepEqual([q.board[0].atk,q.board[0].hp],[8*m,8*m]);}
 const p=seat([card('bonker'),card('witch')]);const e=duel(p).events.filter(e=>e.type==='blood-gem'&&e.source==='狂棍野猪人');assert.ok(e.length>0&&e.every(e=>e.target==='顽强的棘刺女巫'));assert.equal(p.board[1].progress,1);
 const q=seat([card('bandit'),card('warlord')]);const b=duel(q);assert.equal(b.events.filter(e=>e.type==='blood-gem'&&e.source==='血吻督军').length,6);
 const no=seat([card('geomancer'),card('warlord')]);assert.equal(duel(no).events.filter(e=>e.type==='blood-gem').length,0);
});
test('Gemsmith persists global strength, piggies deathrattle buffs only surviving boars, not other tribes',()=>{
 const p=seat([card('gemsmith',true),card('piggies'),card('witch'),card('brann')]);const q=enemy();const e=duel(p,q).events;
 assert.deepEqual(gemPower(p),[3,3]);const applied=e.filter(e=>e.type==='blood-gem'&&e.source==='三只小野猪');
 assert.equal(applied.length,3);assert.ok(applied.every(e=>e.target==='顽强的棘刺女巫'&&e.atk===3&&e.hp===3&&!e.permanent));
});
test('Seven-star Golem copies current stats only, golden doubles them, strikes same target before parent; full board and dead target handled',()=>{
 for(const gold of [false,true]){const p=seat([card('prison',gold)]);Object.assign(p.board[0],{atk:16,hp:20});const b=duel(p,enemy(20,500));
 const g=b.events.find(e=>e.type==='prison-golem');assert.deepEqual([g.atk,g.hp],gold?[32,40]:[16,20]);assert.deepEqual(b.hits.slice(0,2).map(x=>x.attacker),[GOLEM.name,'囚牢恶霸']);assert.equal(b.hits[0].targetId,b.hits[1].targetId);}
 const full=seat([card('prison'),...Array.from({length:6},()=>card('camper'))]);const x=duel(full,enemy(0,1));assert.ok(x.events.some(e=>e.reason==='prison-golem'));assert.ok(!x.events.some(e=>e.type==='prison-golem'));
 const clean=duel(seat([card('prison')]),enemy(8,1));assert.equal(clean.hits.length,1);assert.equal(clean.hits[0].attacker,GOLEM.name);
});
test('full audited games buy/discover and play all 18 standard boars; no tier seven in any shop or discovered choice',()=>{
 const played=new Set();for(const seed of [0,1,2,23]){const g=runGame(seed,Array(8).fill(planner),{auditStock:true,activeTribes:['野猪人']});for(const h of g.history)for(const rec of h.recruit){for(const c of rec.start.shop)assert.ok(c.tier<=6);for(const d of rec.decisions){
 if(d.action.startsWith('play:'))played.add(d.card.replace('金色·',''));assert.ok(!d.shopAfter?.includes('囚牢恶霸')&&!d.events.some(e=>e.options?.includes('囚牢恶霸')));}}}
 for(const c of QUILBOARS.filter(c=>c.tier<7))assert.ok(played.has(c.name),c.name);
});
