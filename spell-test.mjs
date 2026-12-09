import test from 'node:test';
import assert from 'node:assert/strict';
import {SPELLS,spell} from './spell-cards.mjs';
import {Stock,tavernSpells,fillShop,clearShop,release} from './stock.mjs';
import {TRIBES} from './neutral.mjs';
import {rng,CARDS} from './rules.mjs';
import {legal,observe,recruit,fight} from './engine.mjs';
import {tavernContext} from './recruit-effects.mjs';
import {displayed,startSpells,endSpells} from './spell-effects.mjs';

const zero=()=>0;
const copy=tag=>({...CARDS.find(c=>c.tag===tag),stockCopies:0});
const u=(tribe,atk=2,hp=3)=>({name:tribe+'靶',tribe,atk,hp,tier:1,stockCopies:0});
const seat=(board=[])=>({seat:0,hp:30,gold:8,tier:6,board,hand:[],shop:[],discover:[]});
const stats=c=>[c.atk,c.hp];
function exec(p,s,a,r=zero,turn=1){
  assert.ok(legal(observe(p,turn)).includes(a),a);const es=[];
  tavernContext(p,r,s,es,turn).execute(a);s.verify([p,...(p.partner?[p.partner]:[])]);return es;
}
function cast(p,s,tag,suffix='',r=zero){
  p.hand.unshift({...spell[tag]});return exec(p,s,'cast:0'+suffix,r);
}
test('catalog: screenshots plus existing Ritual, unique IDs, all 1024 lobby combinations independent of board and hand',()=>{
  assert.deepEqual([1,2,3,4,5,6,7].map(t=>SPELLS.filter(c=>c.tier===t).length),[8,8,19,18,18,5,4]);
  assert.equal(new Set(SPELLS.map(c=>c.id)).size,80);
  for(let mask=0;mask<1<<TRIBES.length;mask++){
    const active=TRIBES.filter((_,i)=>mask&(1<<i));
    for(const paired of [true,false]){
      const allowed=tavernSpells(99,active,paired);
      for(const c of SPELLS)assert.equal(allowed.includes(c),c.tier<=6&&(!c.duos||paired)&&(!c.requiresTribe||active.includes(c.requiresTribe)),c.name);
    }
  }
  assert.equal(spell.earth.requiresTribe,'元素');assert.equal(spell.tombs.requiresTribe,'亡灵');assert.equal(spell.dragonstorm.requiresTribe,'龙');
});
test('every catalog entry has a legal, executable cast, including seven-star and partner fixtures; inventory balances',()=>{
  for(const c of SPELLS){
    const s=new Stock(),p=seat([copy('hellhound'),copy('gargoyle'),u('纳迦'),u('元素')]);p.partner=seat();p.activeTribes=s.active;
    fillShop(p,s,zero);p.hand=[{...c}];const act=legal(observe(p,1)).find(a=>a.startsWith('cast:'));
    assert.ok(act,c.name);exec(p,s,act,rng(9));while(p.discover.length)exec(p,s,'discover:0');
    release(p,s);release(p.partner,s);s.verify([]);
  }
});
test('shops from tier one, frozen slots, spell-only refresh, discovery, sleepy and random casts all respect the same lobby',()=>{
  for(const active of [[],['亡灵'],['元素'],['龙']]){
    const s=new Stock(active),p=seat([copy('sleepy'),copy('performer'),u('恶魔')]);p.activeTribes=active;
    const r=rng(42);p.tier=1;fillShop(p,s,r);assert.equal(p.shop.filter(c=>c.kind==='spell').length,1);assert.equal(p.shop.at(-1).tier,1);
    p.tier=6;const allowed=new Set(tavernSpells(6,active).map(x=>x.id));
    for(let i=0;i<20;i++){cast(p,s,'topShelf','',r);assert.ok(p.shop.every(c=>allowed.has(c.id)));
      const frozen=p.shop[1];fillShop(p,s,r,{refresh:false});assert.ok(p.shop.includes(frozen));}
    p.hand=[copy('performer')];exec(p,s,'play:0',r);assert.ok(p.discover.every(c=>allowed.has(c.id)));exec(p,s,'discover:0',r);
    for(let i=0;i<8;i++){
      const es=cast(p,s,'growthSpell',':board:0',r),cs=es.filter(e=>e.type==='random-cast');
      assert.ok(cs.length>=2&&cs.length%2===0);assert.ok(cs.every(e=>allowed.has(SPELLS.find(c=>c.name===e.card).id)));
      while(p.discover.length)exec(p,s,'discover:0',r);
      for(const x of p.hand)s.put(x);p.hand=[];
      if(!p.board.length)p.board.push(u('元素'));
    }
    const sleepy=seat([copy('sleepy')]);sleepy.activeTribes=active;sleepy.tier=6;
    fight(seat([u('野兽',200,999)]),sleepy,zero,true,{persist:[false,true],stock:s});
    assert.ok(sleepy.hand.length&&sleepy.hand.every(c=>allowed.has(c.id)));
    release(p,s);s.verify([]);
  }
});
test('health price, armor, immediate gold and free rolls: no phantom gold expenditure or double payment',()=>{
  const s=new Stock(),p=seat();p.tier=2;p.armor=5;p.shop=[{...spell.dig}];p.hand=[{...spell.hasty}];
  const scripted=['buy:0','cast:0','roll','roll','cast:0','end'];
  const log=recruit(p,{act:()=>({action:scripted.shift()}),order:()=>[]},1,zero,zero,true,s);
  assert.equal(p.armor,2);assert.equal(p.hp,30);assert.equal(p.freeRolls,0);assert.equal(p.turnSpent,0);assert.equal(p.gold,4);
  for(const d of log.decisions.slice(0,4))assert.equal(d.goldBefore,d.goldAfter);
  clearShop(p,s);p.shop=[{...spell.dig}];p.hp=8;p.armor=0;p.gold=0;assert.ok(legal(observe(p,1)).includes('buy:0'));
  cast(p,s,'armor');assert.equal(p.armor,5);cast(p,s,'oil');assert.equal(p.capBonus,1);
});
test('cross-turn: wins, draws and losses, both choose-one options, locked discoveries and discard',()=>{
  for(const [last,bet,bread] of [['win',3,4],['draw',1,0],['loss',0,0]]){
    const s=new Stock(),p=seat([u('龙')]);cast(p,s,'investment');cast(p,s,'overconfidence');
    cast(p,s,'bread',':board:0');cast(p,s,'time',':mode:later');p.lastBattle=last;startSpells(p,2);
    assert.equal(p.gold,8+2+bet);assert.deepEqual(stats(p.board[0]),[2+2+bread+4,3+3+(bread?6:0)+4]);
    const old=stats(p.board[0]);startSpells(p,3);assert.deepEqual(stats(p.board[0]),old);assert.equal(p.gold,10+bet);
    cast(p,s,'time',':mode:now');assert.equal(p.board[0].atk,old[0]+2);
    cast(p,s,'chrono');exec(p,s,'discover:0');assert.ok(!legal(observe(p,1)).some(a=>a.startsWith('play:')));
    assert.ok(legal(observe(p,2)).some(a=>a.startsWith('play:')));
  }
  const p=seat([copy('banditboar')]),s=new Stock();p.hand=[{...spell.corruptCoin}];exec(p,s,'activate:0:hand:0');assert.equal(p.capBonus,2);
});
test('screenshot values, tribal checks, stat overwrite, temporary keywords, enchantments and permanent beast aura',()=>{
  const s=new Stock(),el=u('元素'),n=u('纳迦'),b=u('野兽'),p=seat([el,n,b]);
  cast(p,s,'nature',':board:0');assert.deepEqual(stats(el),[4,4]);
  cast(p,s,'water',':board:0');assert.ok(el.tempKeys.includes('shield'));cast(p,s,'earth',':board:1');assert.ok(!n.tempKeys);
  cast(p,s,'tides',':board:1');assert.deepEqual(stats(n),[9,10]);
  n.golden=true;cast(p,s,'queen');cast(p,s,'goldRush');assert.deepEqual(stats(n),[19,20]);
  cast(p,s,'goldrinn');cast(p,s,'portrait',':board:2');assert.deepEqual(stats(displayed(p,b)),[20,20]);
  p.hand=[u('野兽')];assert.deepEqual(stats(observe(p,1).hand[0]),[3,4]);
  p.shop=[u('野兽')];assert.equal(observe(p,1).shop[0].hp,4);
  cast(p,s,'roar',':board:1');endSpells(p);assert.deepEqual(stats(n),[22,23]);
  cast(p,s,'defender',':board:2');cast(p,s,'pants',':board:2');assert.equal(b.taunt,false);
});
test('migration, stat-preserving evolve, tribe-only shops, shop buffs, sale and theft are stock-safe',()=>{
  const s=new Stock(),p=seat([copy('hellhound'),u('机械')]);
  cast(p,s,'eonar',':board:0');cast(p,s,'eastwind');cast(p,s,'hamul',':board:0');
  assert.equal(p.shop.length,7);assert.ok(p.shop.every(c=>c.tribe==='恶魔'));
  const first=p.shop[0],base=CARDS.find(c=>c.id===first.id);assert.deepEqual(stats(first),[base.atk+9,base.hp+9]);
  cast(p,s,'lasso');assert.equal(p.hand[0],first);const original=p.board[0];original.atk=70;original.hp=91;
  cast(p,s,'evolve',':board:0');assert.equal(p.board[0].tier,3);assert.deepEqual(stats(p.board[0]),[70,91]);
  cast(p,s,'devour',':board:0');assert.equal(p.gold,9);assert.deepEqual(stats(p.board[0]),[72,94]);
  release(p,s);s.verify([]);
});
test('generated cards are playable: spellcraft expires, ballers scale on sale, gems move only their historical stats',()=>{
  const s=new Stock(),p=seat([u('野猪人',10,20),{...u('野猪人'),name:'目标'},{...u('野猪人'),name:'右邻'}]);
  cast(p,s,'sushi');assert.equal(p.hand.length,3);exec(p,s,'cast:0:board:0');assert.equal(p.board[0].atk,12);
  startSpells(p,2);assert.equal(p.hand.length,0);assert.deepEqual(stats(p.board[0]),[10,20]);
  cast(p,s,'channel');assert.deepEqual(p.hand.map(c=>c.tag),['earth','fire','air','water']);p.hand=[];
  cast(p,s,'forge');assert.ok(p.hand.length===3&&p.hand.every(c=>c.id===spell.arrow.id));p.hand=[];
  p.board[0].bloodAtk=5;p.board[0].bloodHp=8;p.gemAtk=1;cast(p,s,'confiscate',':board:1');
  assert.deepEqual(stats(p.board[0]),[5,12]);assert.deepEqual(stats(p.board[1]),[13,14]);
  cast(p,s,'temperature');assert.deepEqual(p.hand.map(c=>c.tag),['fireBaller','frostBaller']);
  const script=['play:0','sell:3','play:0','sell:3','end'];
  recruit(p,{act:()=>({action:script.shift()}),order:v=>v.board.map((_,i)=>i)},3,zero,zero,false,s);
  assert.deepEqual(stats(p.board[0]),[6,14]);
});
test('Balinda repeats targeted Spellcraft, but Spellcraft is not a Tavern spell and its buff expires',()=>{
  const p=seat([copy('balinda'),copy('inquisitor'),u('元素')]),s=new Stock();
  cast(p,s,'sushi');exec(p,s,'cast:0:board:2');assert.equal(p.damageTaken,1); // sushi only
  assert.equal(p.board[2].atk,6);startSpells(p,2);assert.equal(p.board[2].atk,2);
});
test('seven-star effects require injection; combat spells affect only the next battle, not permanent stats',()=>{
  const s=new Stock(),p=seat([u('龙',3,8),u('龙',1,3)]);cast(p,s,'gift',':board:0');assert.ok(p.board[0].divine);
  cast(p,s,'upperHand');cast(p,s,'nozdormu');cast(p,s,'share');
  const b=fight(p,seat([u('机械',4,40)]),zero,true,{persist:[true,false],stock:s});assert.equal(b.events.filter(e=>e.type==='combat-spell').length,3);
  assert.equal(p.combatSpells,undefined);assert.deepEqual(stats(p.board[0]),[3,8]);
  cast(p,s,'cutlery');assert.deepEqual(stats(p.board[0]),[9,14]);cast(p,s,'ascend');
  assert.ok(p.discover.length&&p.discover.every(c=>c.tier===7&&c.stockCopies===0));exec(p,s,'discover:0');
  assert.equal(p.hand[0].tier,7);
  p.hero='george';p.armor=15;cast(p,s,'identity');assert.ok(p.discover.length===3&&p.discover.every(c=>c.kind==='power'&&c.id!==p.hero));
  const pick=p.discover[0].id;exec(p,s,'discover:0');assert.equal(p.power,pick);assert.equal(p.hero,'george');assert.equal(p.armor,15);
});
test('three partner spells move the actual reserved cards, including unchosen discovery options',()=>{
  const s=new Stock(),p=seat(),q=seat();p.partner=q;p.shop=[s.draw(c=>c.tier===1,zero)];const first=p.shop[0];
  cast(p,s,'passShop',':shop:0');assert.equal(q.hand[0],first);assert.equal(p.shop[0],null);
  const next=s.draw(c=>c.tier===2,zero);p.board=[next];cast(p,s,'passBoard',':board:0');assert.equal(q.hand[1],next);
  cast(p,s,'bundle');const options=p.discover.slice();exec(p,s,'discover:1');assert.ok(p.hand.includes(options[1]));
  assert.ok([options[0],options[2]].every(c=>q.hand.includes(c)));s.verify([p,q]);
  delete p.partner;p.hand.push({...spell.passShop});assert.ok(!legal(observe(p,1)).some(a=>a==='cast:1:shop:0'));
});
