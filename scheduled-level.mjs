// Evaluation/play preset: no weight changes and no special discounts.
export function turn24(base,onLevel=()=>{}) {
  return {name:base.name+'（2、4回合升本）',hero:base.hero,order:base.order,
    act(v,allowed,r){
      // Still sample the original action: a matched seed consumes the same RNG up to the override.
      const choice=base.act(v,allowed,r);
      const target=v.turn===2?2:v.turn===4?3:null;
      if(target===null||v.tier!==target-1||!allowed.includes('level'))return choice;
      onLevel({turn:v.turn,atMs:v.clock.nextAtMs,from:v.tier,to:target,gold:v.gold,cost:v.cost,natural:choice.action});
      return choice.action==='level'?choice:{...choice,action:'level',reason:'固定开局：第'+v.turn+'回合升至'+target+'星'};
    }};
}
