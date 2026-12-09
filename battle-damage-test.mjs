import assert from 'node:assert/strict';
import {test} from 'node:test';
import {combatDamageCap,startingHealth,HEROES} from './rules.mjs';
import {CARDS,rng} from './rules.mjs';
import {Stock} from './stock.mjs';
import {runGame,recruit} from './engine.mjs';
import {planner,baseline} from './agents.mjs';
import {drawTribes} from './lobby-sampling.mjs';

test('damage cap breakpoints, including exactly five and exactly four real players',()=>{
  for(const n of [5,6,7,8]){
    assert.deepEqual([1,2,3,4,7,8,60].map(t=>combatDamageCap(t,n)),[5,5,5,10,10,15,15]);
  }
  for(const n of [0,1,2,3,4])for(const t of [1,3,4,7,8,60])assert.equal(combatDamageCap(t,n),null);
  assert.equal(HEROES.length,9);assert.equal(startingHealth(),60);
});

test('retired powers cannot affect a buy phase: normal income and printed stats on play',()=>{
  const ai={act:(v,a)=>({action:a.includes('play:0')?'play:0':'end'}),order:v=>v.board.map((_,i)=>i)};
  for(const id of ['warden','smith','blade','broker']){
    const c=CARDS[0],s=new Stock(),p={seat:0,hero:id,power:id,hp:startingHealth(),tier:1,cost:5,hand:[{...c,stockCopies:0}],board:[],shop:[],discover:[]};
    const r=recruit(p,ai,3,rng(1),rng(2),true,s);
    assert.deepEqual([r.start.gold,r.start.hp,r.start.hero,r.start.power],[5,60,null,null]);
    assert.deepEqual([p.board[0].atk,p.board[0].hp],[c.atk,c.hp]);
  }
});
test('replay and HP settlement use the same round-wide cap, not the number left after earlier fights',()=>{
  const g=runGame(0,[planner,...Array(7).fill(baseline)],{activeTribes:drawTribes(0)});
  assert.equal(g.draft,undefined);assert.equal(g.seats.length,8);
  for(const {start} of g.history[0].recruit){const h=HEROES.find(x=>x.id===start.hero);assert.equal(start.hp,60);assert.equal(start.armor,h.armor);assert.equal(start.power,h.id);}
  let clipped=false,unlimited=false,crossed=false,ghost=false;
  for(const h of g.history){
    const live=h.recruit.filter(r=>r.end.hp>0).length;
    const cap=live<=4?null:h.turn<=3?5:h.turn<=7?10:15;
    for(const b of h.battles){
      assert.equal(b.damageCap,cap);assert.equal(b.damage,Math.min(b.rawDamage,cap??Infinity));
      if(b.winner===-1){assert.equal(b.damage,0);continue;}
      const loser=b.winner===1?b.left:b.right;
      if(!(b.ghost&&loser===b.right)){
        const seat=h.recruit.find(r=>r.seat===loser).end;
        assert.equal(h.hp[loser],Math.max(0,seat.hp-Math.max(0,b.damage-seat.armor)));
      }
      clipped||=b.damage<b.rawDamage;unlimited||=cap===null&&b.damage>15;ghost||=b.ghost;
    }
    crossed||=live>4&&h.hp.filter(hp=>hp>0).length<=4;
  }
  assert(clipped&&unlimited&&crossed&&ghost);
});
