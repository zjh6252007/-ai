import test from 'node:test';
import assert from 'node:assert/strict';
import {curveBuyer,CURVE} from './curve-buyer.mjs';
import {runGame} from './engine.mjs';
import {drawTribes} from './lobby-sampling.mjs';
import {SPELLS} from './spell-cards.mjs';

const card=(name,tier,atk,hp,other={})=>({name,tier,atk,hp,...other});
const v={turn:1,tier:1,gold:3,discover:[],board:[],hand:[],shop:[]};
const pick=(state,...legal)=>curveBuyer.act({...v,...state},['end',...legal]).action;
test('升本曲线不早升、不上六本，钱不够不制造非法动作',()=>{
  for(const [i,turn] of CURVE.entries()){
    assert.equal(pick({turn,tier:i+1},'level'),'level');
    assert.equal(pick({turn:turn-1,tier:i+1},'level'),'end');
    assert.equal(pick({turn,tier:i+1}),'end');
  }
  assert.equal(pick({turn:15,tier:5},'level'),'end');
});
test('只买可负担的随从：对子成三连优先，否则先星级再比攻血和',()=>{
  const low=card('A',1,20,20),top=card('B',3,1,1),large=card('C',3,2,4);
  const shop=[low,top,large,card('spell',6,0,0,{kind:'spell'})],buy=shop.map((_,i)=>'buy:'+i);
  assert.equal(pick({shop},...buy),'buy:2');
  assert.equal(pick({shop},'buy:0','buy:1','buy:3'),'buy:1');
  assert.equal(pick({shop,hand:[low],board:[low]},...buy),'buy:0');
  assert.equal(pick({shop,hand:[low],board:[{...low,golden:true}]},...buy),'buy:2');
  assert.equal(pick({shop,hand:[low],board:[low],gold:2},'freeze-end','roll'),'freeze-end');
});
test('发现同样优先三连；满场换怪时尽量保护对子',()=>{
  const a=card('A',1,1,1),b=card('B',3,8,8),c=card('C',4,2,2);
  assert.equal(pick({discover:[a,b],board:[a,a]},'discover:0','discover:1'),'discover:0');
  assert.equal(pick({hand:[c],board:[a,a,b,b,b,b,{...b,name:'替补'}]},'sell:0','sell:6'),'sell:6');
});
test('整局：没有六本和额外升本，也没有购买法术',()=>{
  const seed=3777140000,g=runGame(seed,Array(8).fill(curveBuyer),{activeTribes:drawTribes(seed),auditStock:true});
  const spells=new Set(SPELLS.map(c=>c.name));
  for(let i=0;i<8;i++){
    const logs=g.history.flatMap(h=>h.recruit.filter(r=>r.seat===i));
    assert.deepEqual(logs.flatMap(r=>r.decisions.filter(d=>d.action==='level').map(()=>r.start.turn)),CURVE.map(t=>t===2&&g.seats[i].hero==='afkay'?3:t).filter(t=>t<=logs.at(-1).start.turn));
    for(const r of logs)for(const d of r.decisions.filter(d=>d.action.startsWith('buy:')))assert(!spells.has(d.card),d.card);
  }
});
