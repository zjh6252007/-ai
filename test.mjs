import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fight,runGame,legal} from './engine.mjs';
import {planner,baseline} from './agents.mjs';
import {rng,CARDS} from './rules.mjs';
import {Stock,COPIES,acquire,resolveChoice,clearShop,fillShop,release} from './stock.mjs';
const seats=Array(8).fill(planner);
const unit=(atk,hp,tag='')=>({atk,hp,tag,tier:1});

test('same seed replays identically; recording does not influence outcomes',()=>{
  const a=runGame(42,seats),b=runGame(42,seats);
  assert.deepEqual(a,b);assert.notDeepEqual(a,runGame(43,seats));
  const {history,...summary}=a;assert.deepEqual(summary,runGame(42,seats,{record:false}));
});
test('combat: simultaneous damage, shield, taunt, no permanent combat damage',()=>{
  const a={tier:1,board:[unit(3,1)]},b={tier:1,board:[unit(3,1)]};
  assert.equal(fight(a,b,rng(1)).winner,-1);
  a.board[0].tag='shield';assert.equal(fight(a,b,rng(1)).winner,0);
  a.board=[unit(5,5),unit(1,1),unit(1,1)];
  b.board=[unit(8,8),unit(1,2,'taunt')];
  const before=JSON.stringify([a,b]),result=fight(a,b,rng(2),true);
  assert.equal(result.hits[0].to,1);assert.equal(JSON.stringify([a,b]),before);
});
test('action mask handles money, full board, full hand and empty slots',()=>{
  const v={shop:[null,unit(2,2)],board:Array(7).fill(unit(1,1)),hand:Array(10).fill(unit(1,1)),tier:6,cost:null,gold:0};
  let a=legal(v);for(const op of ['level','buy:0','buy:1','roll','play:0'])assert.ok(!a.includes(op));
  v.gold=3;v.hand.pop();a=legal(v);assert.ok(a.includes('buy:1')&&!a.includes('buy:0'));
});
test('100 seeded eight-seat games conserve every card type through every action and elimination',()=>{
  for(let s=0;s<100;s++){
    const g=runGame(s,s%2?seats:[planner,...Array(7).fill(baseline)],{record:false,auditStock:true});
    assert.ok(g.turns>0 && g.turns<=60); if(g.end==='turn-limit')assert.equal(g.turns,60);
    assert.deepEqual(g.rank.slice().sort(),[0,1,2,3,4,5,6,7]);
  }
});
test('persistent draws reach the documented health tiebreak, not a false battle win',()=>{
  const stall={...planner,act:()=>({action:'end'})};
  const g=runGame(80,Array(8).fill(stall),{auditStock:true});
  assert.equal(g.end,'turn-limit');const hp=g.history.at(-1).hp;
  assert.ok(hp.filter(n=>n>0).length>1);assert.equal(hp[g.rank[0]],Math.max(...hp));
});
test('agent sees only its seat, and all replayed gold changes and eliminations reconcile',()=>{
  const wrapper={...planner,act(v,a,r){
    assert.deepEqual(Object.keys(v).sort(),['turn','seat','hero','hp','tier','gold','cost','hand','board','shop','discover','undeadAtk','activeTribes','lastBattle','gemAtk','gemHp','spellAtk','spellHp','clock','turnSpent','capBonus','goldPlayed','damageTaken','shopBuffs','fodderQueue','freeRolls','armor','power','paired','beastBonus','tavernCasts','elementsPlayed','elementShopBuff','stonePowers'].sort());
    const result=planner.act(v,a,r); v.hp=999;v.board.length=0;return result;
  }};
  const g=runGame(12,Array(8).fill(wrapper));
  assert.deepEqual(g,runGame(12,seats));
  for(const round of g.history){
    for(const rec of round.recruit){
      let gold=rec.start.gold;
      for(const d of rec.decisions){assert.equal(d.goldBefore,gold);gold=d.goldAfter;assert.ok(gold>=0);}
      assert.equal(gold,rec.end.gold);
      const battle=round.battles.find(x=>x.left===rec.seat||(!x.ghost&&x.right===rec.seat));
      const selfDamage=[...rec.decisions.flatMap(d=>d.events),...rec.automatic].filter(e=>e.type==='hero-damage'&&!e.rewound).reduce((n,e)=>n+e.amount-(e.absorbed??0),0);
      const healing=rec.decisions.filter(d=>d.action.startsWith('discover:')&&d.card==='守门人').length*6;
      assert.equal(rec.end.hp,rec.start.hp-selfDamage+healing);
      if(!battle)assert.ok(rec.end.hp<=0||round.hp.filter(x=>x>0).length<=1);
      const loss=battle&&battle.winner===1-Number(battle.left!==rec.seat)?battle.damage:0;
      assert.equal(round.hp[rec.seat],Math.max(0,rec.end.hp-Math.max(0,loss-rec.end.armor)));
    }
  }
  assert.equal(g.history.at(-1).hp.filter(n=>n>0).length,1);
});

const empty=()=>({tier:1,shop:[],board:[],hand:[],discover:[]});
function take(stock,base){const u=stock.draw(c=>c.name===base.name,()=>0);assert.ok(u);return u;}
test('shops reserve finite stock; frozen cards stay reserved; reroll and elimination return each copy',()=>{
  const pool=new Stock(),a=empty(),b=empty(),base=CARDS[0];
  fillShop(a,pool,()=>0);assert.equal(a.shop.length,4);assert.equal(a.shop.filter(c=>c.kind==='spell').length,1);const frozen=a.shop[0];
  for(let i=3;i<COPIES[1];i++)b.board.push(take(pool,base));
  assert.equal(pool.draw(c=>c.name===base.name,()=>0),null);
  fillShop(a,pool,()=>0);assert.equal(a.shop[0],frozen);pool.verify([a,b]);
  clearShop(a,pool);assert.equal(pool.left.get(base.name),3);
  release(b,pool);assert.equal(pool.left.get(base.name),COPIES[1]);pool.verify([a,b]);
});
test('triple joins hand and board, inherits buffs, excludes existing gold, golden sale returns three',()=>{
  const s=new Stock(),p=empty(),base=CARDS[0];
  acquire(p,take(s,base));acquire(p,take(s,base));acquire(p,take(s,base));
  const previous=p.hand.pop();p.board.push(previous);
  const x=take(s,base);x.hp+=4;p.board.push(x);
  const y=take(s,base);y.atk+=2;p.hand.push(y);
  const event=acquire(p,take(s,base));s.verify([p]);
  assert.deepEqual(p.board,[previous]);assert.equal(p.hand.length,1);assert.ok(p.hand[0].golden);
  assert.equal(event.hp,base.hp*2+4);assert.equal(event.atk,base.atk*2+2);
  s.put(p.hand.pop());assert.equal(s.left.get(base.name),COPIES[1]-3);release(p,s);s.verify([p]);
});
test('discovery reserves distinct exact-tier picks; unselected return, selected may chain a triple',()=>{
  const s=new Stock(),p=empty(),base=CARDS[6];p.board=[take(s,base),take(s,base)];
  p.discover=s.discover(3,()=>0);assert.equal(p.discover.length,3);
  assert.equal(new Set(p.discover.map(u=>u.name)).size,3);assert.ok(p.discover.every(u=>u.tier===3));
  const i=p.discover.findIndex(u=>u.name===base.name);
  assert.deepEqual(legal(p),['discover:0','discover:1','discover:2']);s.verify([p]);
  const {triple}=resolveChoice(p,i,s);assert.equal(triple.name,base.name);assert.equal(p.hand[0].golden,true);
  for(const c of CARDS.filter(c=>c.tier===3 && c.name!==base.name))assert.equal(s.left.get(c.name),COPIES[3]);
  assert.deepEqual(p.discover,[]);s.verify([p]);release(p,s);s.verify([]);
});
test('depleted discover returns fewer distinct candidates or none, never an invented copy',()=>{
  const s=new Stock(),p=empty(),tier=CARDS.filter(c=>c.tier===6);
  for(const c of tier.slice(0,-1))for(let i=0;i<COPIES[6];i++)p.hand.push(take(s,c));
  p.discover=s.discover(6,rng(7));assert.deepEqual(p.discover.map(x=>x.name),[tier.at(-1).name]);
  for(let i=1;i<COPIES[6];i++)p.board.push(take(s,tier.at(-1)));
  assert.deepEqual(s.discover(6,rng(8)),[]);s.verify([p]);release(p,s);s.verify([]);
});
test('seeded replay: a gold play offers the tier above the current tavern; discovery costs zero',()=>{
  const g=runGame(42,seats,{auditStock:true});
  let total=0;
  for(const h of g.history)for(const rec of h.recruit){
    let tier=rec.start.tier;
    rec.decisions.forEach((d,i)=>{
      if(d.action==='level')tier++;
      const offer=d.events.find(e=>e.type==='offer');
      if(!offer?.options.length)return;
      assert.equal(offer.tier,Math.min(tier+1,6));
      const next=rec.decisions[i+1];assert.ok(next.action.startsWith('discover:'));
      assert.ok(offer.options.includes(next.card));assert.equal(next.goldBefore,next.goldAfter);total++;
    });
  }
  assert.ok(total>0);
});
test('visible third is frozen when unaffordable; otherwise a pair can justify a budgeted search',()=>{
  const c=CARDS[0],v={hero:'smith',tier:2,turn:5,hp:28,gold:2,cost:4,hand:[],board:[c,c],shop:[c],discover:[]};
  assert.equal(planner.act(v,legal(v)).action,'freeze-end');
  v.board=[c,c,...CARDS.slice(9,14)];v.shop=[];v.gold=7;v.cost=6;
  assert.equal(planner.act(v,legal(v)).action,'roll');
});
