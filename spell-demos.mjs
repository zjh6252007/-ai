import {Stock,release} from './stock.mjs';
import {rng,startingHealth} from './rules.mjs';
import {recruit} from './engine.mjs';
import {spell} from './spell-cards.mjs';

// A paired recruitment fixture, not a change to the eight-seat solo combat format.
export function pairedSpellsDemo(seed=42){
  const s=new Stock(undefined,true),r=rng(seed);
  const seat=()=>({hero:'smith',hp:startingHealth('smith'),tier:5,cost:10,shop:[],hand:[],board:[],discover:[]});
  const p=seat(),q=seat();p.partner=q;q.partner=p;
  p.hand=[spell.passShop,spell.passBoard,spell.bundle].map(c=>({...c}));
  p.shop=[s.draw(c=>c.tier===2,r)];p.board=[s.draw(c=>c.tier===3,r)];
  const script=['cast:0:shop:0','cast:0:board:0','cast:0','discover:0','end'];
  const log=recruit(p,{act:()=>({action:script.shift()}),order:v=>v.board.map((_,i)=>i)},5,r,r,true,s,()=>s.verify([p,q]));
  const out={played:log.decisions.filter(d=>d.action.startsWith('cast:')).map(d=>d.card),me:p.hand.map(c=>c.name),partner:q.hand.map(c=>c.name)};
  release(p,s);release(q,s);s.verify([]);return out;
}
