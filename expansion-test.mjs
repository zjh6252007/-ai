import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CARDS,rng} from './rules.mjs';
import {legal,observe,fight,runGame} from './engine.mjs';
import {planner} from './agents.mjs';
import {UNDEAD,RITUAL,TOMBS,SKELETON,HAND,PACK} from './undead.mjs';
import {Stock,fillShop,clearShop,acquire,merge} from './stock.mjs';
import {tavernContext} from './recruit-effects.mjs';
const u=(tag,g=false)=>{const c=UNDEAD.find(x=>x.tag===tag);assert.ok(c,tag);return {...c,golden:g,atk:c.atk*(g?2:1),hp:c.hp*(g?2:1),stockCopies:0};};
const P=(board=[])=>({board,hand:[],shop:[],discover:[],tier:6,hero:'warden',gold:10,hp:30,undeadAtk:0});
const wall={name:'墙',tier:1,atk:10000,hp:50000};
const attack=(board,opts={})=>fight(P(board),P([{...wall}]),()=>0,true,opts);
function turn(p,stock=new Stock(),t=4){const events=[],h=tavernContext(p,()=>0,stock,events,t);
  return {...h,events,stock,act(a){assert.ok(legal(observe(p,t)).includes(a),'illegal: '+a);return h.execute(a);}};}
const gOrN=[false,true];
test('published manifest: 16 new minions, all normal/gold base stats, one 2-gold T4 spell and separate Hand token',()=>{
  assert.equal(UNDEAD.length,21);assert.equal(CARDS.filter(x=>x.tribe==='亡灵').length,20);
  assert.deepEqual(PACK.slice(0,16).map(x=>x.tier),[3,3,3,3,4,4,4,4,4,5,5,5,6,6,6,7]);
  for(const c of PACK.slice(0,16)){const g=u(c.tag,true);assert.deepEqual([g.atk,g.hp],[c.goldAtk,c.goldHp]);assert.ok(c.text&&c.goldText);}
  assert.deepEqual([TOMBS.tier,TOMBS.cost,HAND.atk,HAND.hp,HAND.reborn],[4,2,2,1,true]);
});
test('T7 is excluded by construction from stock, refresh, both discovery paths and random undead, not just rare',()=>{
  const stock=new Stock(),p=P(),r=rng(34);
  assert.ok(!stock.left.has(u('salvager').name));assert.equal(stock.draw(c=>c.tier===7,r),null);
  assert.deepEqual(stock.discover(7,r),[]);assert.deepEqual(stock.discover(99,r,c=>c.tag==='salvager'),[]);
  for(let i=0;i<100;i++){p.tier=1+i%6;fillShop(p,stock,r);assert.ok(p.shop.every(c=>c.tier<=p.tier));clearShop(p,stock);}
  stock.verify([p]);
});
test('handless grants one/two 2/1 hands; each is reborn once, no golden 4/2 hand substitution',()=>{
  for(const g of gOrN){const n=g?2:1,e=attack([u('handless',g)]).events;
    assert.equal(e.filter(x=>x.type==='hand-summon'&&x.atk===2&&x.hp===1).length,n);
    assert.equal(e.filter(x=>x.type==='reborn'&&x.name===HAND.name).length,n);}
});
test('mummifier gives one/two distinct friendly Undead reborn; combat grants disappear after battle',()=>{
  for(const g of gOrN){const b=[u('mummifier',g),u('gargoyle'),u('corpse'),{...wall}];
    const e=attack(b).events.filter(e=>e.type==='grant-reborn');assert.equal(e.length,g?2:1);
    assert.equal(new Set(e.map(x=>x.target)).size,e.length);assert.ok(!b[1].reborn);}
});
test('18-death mission tracks in play across phases, rewards once; golden mission is independent',()=>{
  for(const g of gOrN){const c=u('crawler',g);c.progress=16;const p=P([c,u('bonehead')]);p.hand=[u('crawler')];
    const h=turn(p);h.destroy(p.board[1],'fixture');assert.equal(c.progress,17);
    h.destroy(p.board[1],'fixture');assert.equal(c.progress,18);assert.ok(c.missionDone);assert.equal(p.undeadAtk,g?20:10);
    h.destroy(p.board[1],'fixture');assert.equal(p.undeadAtk,g?20:10);assert.equal(p.hand[0].progress,undefined);}
  const c=u('crawler');c.progress=17;const p=P([u('corpse'),c]);
  fight(p,P([{...wall}]),()=>0,false,{persist:[true,false]});assert.ok(c.missionDone);assert.equal(p.undeadAtk,12);
  const s=new Stock(),p2=P();for(let i=0;i<3;i++){let x=s.draw(c=>c.tag==='crawler',()=>0);if(!i)x.progress=12;acquire(p2,x);}
  assert.equal(p2.hand[0].progress,12);s.verify([p2]);
});
test('skulker uses once per turn at cost zero; corpse outside combat grants +4/+8, shade reacts only to deathrattles',()=>{
  for(const g of gOrN){const p=P([u('skulker',g),u('corpse',g),u('shade',g),u('gargoyle')]),h=turn(p);
    p.gold=0;h.act('activate:0:board:1');assert.equal(p.gold,g?4:2);assert.equal(p.undeadAtk,g?12:6);
    assert.ok(!legal(observe(p,4)).some(a=>a.startsWith('activate:')));
    turn(p,h.stock,5).act('activate:0:board:2');assert.equal(p.undeadAtk,g?12:6);
    const e=attack([u('corpse',g)]).events;assert.equal(e.find(x=>x.type==='corpse').amount,g?4:2);}
});
test('maw caster destroys the chosen friendly and discovers one/two Undead, no target produces no discovery',()=>{
  for(const g of gOrN){const p=P([u('corpse')]);p.tier=4;p.hand=[u('maw',g)];const h=turn(p);
    h.act('play:0:board:0');assert.equal(p.undeadAtk,4);
    for(let i=0;i<(g?2:1);i++){assert.equal(p.choiceKind,'maw');assert.ok(p.discover.every(c=>c.tribe==='亡灵'&&c.tier<=4));h.act('discover:0');}
    if(g){assert.equal(p.choiceKind,'triple');h.act('discover:0');}assert.equal(p.discover.length,0);h.stock.verify([p]);}
  const p=P();p.hand=[u('maw')];turn(p).act('play:0');assert.equal(p.discover.length,0);
});
test('scaretaker costs one per activation, twice when golden; cannot target self; ossifier caps at three spell triggers per turn',()=>{
  for(const g of gOrN){const p=P([u('scaretaker',g),u('ossifier',g),u('weaver',g)]),h=turn(p);p.gold=1;
    assert.ok(!legal(observe(p,4)).includes('activate:0:board:0'));h.act('activate:0:board:1');
    assert.equal(p.gold,0);assert.equal(p.board[1].rituals,g?2:1);assert.equal(p.undeadAtk,g?12:3);
    for(let k=0;k<4;k++){p.hand.unshift({...RITUAL});h.act('cast:0:board:1');}
    assert.equal(p.board[1].ossUses,3);assert.equal(h.events.filter(e=>e.type==='ossify'||e.reason==='ossify').length,g?6:3);
    const next=turn(p,h.stock,5);p.hand.unshift({...RITUAL});next.act('cast:0:board:1');assert.equal(p.board[1].ossUses,1);}
});
test('overflow: thundering, colossus, crasher distinguish success/overflow and temporary/permanent combat buffs',()=>{
  for(const g of gOrN){const k=g?2:1,th=u('thundering',g),col=u('colossus',g),cr=u('crasher',g);
    const p=P([u('bonehead'),th,col,cr,u('gargoyle'),u('gargoyle'),{...wall,atk:1,hp:20}]);
    const orig=th.atk,crOrig=cr.atk,wallAtk=p.board[6].atk;
    const e=fight(p,P([{...wall}]),()=>0,true,{persist:[true,false]}).events;
    assert.ok(e.some(x=>x.type==='thundering'&&!x.overflow));assert.ok(e.some(x=>x.type==='thundering'&&x.overflow));
    assert.equal(e.find(x=>x.type==='colossus').amount,10*k);assert.ok(th.atk>=orig+10*k);
    assert.equal(cr.atk,crOrig+2*k);assert.equal(p.board[6].atk,wallAtk+2*k);
  }
});
test('winter grants one/two Tomb Turning cards in hand even when obtained in combat',()=>{
  for(const g of gOrN){const p=P([u('winter',g)]);fight(p,P([{...wall}]),()=>0,false,{persist:[true,false]});
    assert.deepEqual(p.hand.map(x=>x.id),Array(g?2:1).fill(TOMBS.id));}
});
test('Tomb Turning: marks only the discovered instance; same-turn death fires AFTER battlecry; next-turn play is safe',()=>{
  for(const delay of [0,1]){const p=P(),s=new Stock();p.tier=1;p.hand=[{...TOMBS}];const h=turn(p,s,8);
    h.act('cast:0');assert.ok(p.discover.every(c=>c.tier===1&&c.tribe==='亡灵'));h.act('discover:'+p.discover.findIndex(x=>x.tag==='bonehead'));
    const tagged=p.hand[0];assert.equal(tagged.doomTurn,8);p.hand.unshift(u('bonehead'));h.act('play:0');assert.equal(p.board.length,1);
    const h2=turn(p,s,8+delay);h2.act('play:0');
    assert.equal(h2.events.filter(e=>e.type==='bonehead-summon').length,delay?0:2);s.verify([p]);}
  const p=P();p.hand=[{...u('deathswarmer'),doomTurn:5}];const h=turn(p,new Stock(),5);h.act('play:0');
  assert.equal(p.undeadAtk,1);assert.equal(p.board.length,0);
});
test('striker Avenge(4): only its gained hand cards are summoned, without consuming them; golden doubles awards',()=>{
  for(const g of gOrN){const p=P([u('bonehead'),u('handless'),u('striker',g)]);p.hand.push({...TOMBS});p.tier=1;
    const b=fight(p,P([{...wall}]),()=>0,true,{persist:[true,false],stock:new Stock()});const earned=b.events.filter(x=>x.type==='avenge-undead');
    assert.equal(earned.length,g?2:1);assert.equal(b.events.filter(x=>x.type==='striker-hand').length,earned.length);
    assert.equal(p.hand.length,1+earned.length);assert.ok(p.hand.slice(1).every(c=>c.tribe==='亡灵'&&c.tier===1));}
});
test('special-only Salvager: normal takes left, golden takes neighbours, preserves stats/enchantments; excludes its own kind',()=>{
  for(const g of gOrN){const a={...u('gargoyle'),atk:11,hp:9,rituals:2,reborn:true},b=u('deathswarmer');
    const e=attack([a,u('salvager',g),b]).events;
    assert.deepEqual(e.filter(x=>x.type==='salvager-destroy').map(x=>x.target),g?[a.name,b.name]:[a.name]);
    const copies=e.filter(x=>x.type==='salvaged-copy');assert.equal(copies.length,g?2:1);const x=copies[0];
    assert.deepEqual([x.name,x.atk,x.hp,x.rituals,x.reborn],[a.name,11,9,2,true]);}
  assert.ok(!attack([u('salvager'),u('salvager',true)]).events.some(e=>e.type==='salvager-destroy'));
});
test('two full audited undead lobbies actually play all 20 normal-pool Undead and never offer the special-only seventh tier',()=>{
  const played=new Set();
  for(let seed=0;seed<2;seed++){
    const g=runGame(seed,Array(8).fill(planner),{activeTribes:['亡灵'],auditStock:true});
    assert.equal(new Set(g.rank).size,8);
    for(const h of g.history)for(const rec of h.recruit){
      assert.ok(rec.start.shop.every(c=>c.tier<=6));
      for(const d of rec.decisions){
        if(d.action.startsWith('play:'))played.add(d.card.replace('金色·',''));
        assert.ok(!d.shopAfter?.includes('缝合回收者'));
        assert.ok(!d.events.some(e=>e.options?.includes('缝合回收者')));
      }
    }
  }
  assert.ok(UNDEAD.filter(c=>c.tier<=6).every(c=>played.has(c.name)));assert.ok(!played.has('缝合回收者'));
});
