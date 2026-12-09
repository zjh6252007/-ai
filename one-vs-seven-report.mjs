// Build a standalone, offline scorecard and compact champion-board viewer.
import fs from 'node:fs';
import path from 'node:path';
const [src,out]=process.argv.slice(2);
if(!out)throw Error('Usage: node one-vs-seven-report.mjs MATCHUP.json REPORT.html');
const d=JSON.parse(fs.readFileSync(src)),s=d.summary;
const rule=d.models.new.policy==='curve-buyer',focal=rule?'规则 AI':'新版',ref=rule?d.models.old.games+' 局版':'旧版';
const sparCount=d.mode==='curve4'?4:d.mode==='curve1'?1:0,mixed=sparCount>0,controlLabel=mixed?'有陪练同座对照':'全模型同座对照';
const label=rule?'固定升本买怪 AI':d.models.new.games+' 局版';
const games=d.blocks.flatMap(b=>b.games);
const timing=rule?'<p>规则 AI 的实际升本次数 / 存活到该回合的局数：'+d.models.new.curve.map(t=>'第 '+t+' 回合 '+games.filter(g=>g.levelTurns.includes(t)).length+'/'+games.filter(g=>g.aliveThrough>=t).length).join('；')+'。通过购买触发三连 '+games.reduce((a,g)=>a+g.buyTriples,0)+' 次。</p>':'';
const champs=fs.readFileSync(path.resolve(path.dirname(src),d.rosters),'utf8').trim().split('\n').map(JSON.parse);
const pct=n=>(100*n).toFixed(2)+'%',point=n=>(n>0?'+':'')+(n*100).toFixed(2),num=n=>(n>0?'+':'')+n.toFixed(3);
const verdict=!s.acceptance.top4Passed?'尚未证实前四率守住 1 个百分点的容许退幅。':s.acceptance.secondary==='improved'?'前四率守住，夺冠率也有明确提升。':s.acceptance.secondary==='worse'?'前四率守住，但夺冠率下降。':'前四率守住，夺冠率的变化尚未分出高低。';
const compact=d.blocks.flatMap(block=>block.games.map(g=>{
  const c=champs[g.id-1];if(c.game!==g.id||c.seed!==block.seed||c.seat!==g.rankByFinish[0]||c.newSeat!==g.newSeat)throw Error('Result and champion mismatch: '+g.id);
  return [c.seed,c.activeTribes.join('、'),g.newSeat,g.rankByFinish.indexOf(g.newSeat)+1,(block.controlRankByFinish??block.allOldRankByFinish).indexOf(g.newSeat)+1,c.round,c.tavernTier,c.seat,c.attack,c.health,
    c.board.map(u=>[(u.golden?'★ 金色·':'')+u.name,u.atk,u.hp]),block.ruleSeats??(block.ruleSeat?[block.ruleSeat]:[])];
}));
const data=JSON.stringify(compact).replaceAll('<','\\u003c');
const upgradeTable=!games[0]?.upgrades?'':'<h2>实际升本行为</h2><p>只计算实验席，同种子同座位；统计整局发生过相应动作的对局比例，不计陪练。</p><table><tr><th>版本</th><th>至少升一次</th><th>到达三本</th><th>到达四本</th><th>第 2 回合升二本</th></tr>'+
  ['control','candidate'].map((k,i)=>{const levels=games.map(g=>g.upgrades[k]);return '<tr><th>'+[d.models.old.games,d.models.new.games][i]+' 局版</th>'+[1,2,3,'turn2'].map(n=>'<td>'+pct(levels.filter(v=>n==='turn2'?v[0]===2:v.length>=n).length/levels.length)+'</td>').join('')+'</tr>';}).join('')+'</table>';
const row=(title,key,isPct=true)=>{const f=isPct?pct:x=>x.toFixed(3),diff=s.differences[key],g=isPct?point:num;
  return '<tr><th>'+title+'</th><td>'+f(s.candidate[key])+'</td><td>'+f((s.threeOldOpponents??s.sixOldOpponents??s.sevenOldOpponents)[key])+'</td><td>'+f((s.matchedControl??s.allOldMatchedSeat)[key])+'</td><td>'+g(diff.delta)+(isPct?' 个百分点':' 名')+'</td><td>'+diff.approx95.map(g).join(' 至 ')+'</td></tr>';};
const h='<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>一新对七旧 · 换座评估</title><style>body{font:16px/1.65 system-ui,sans-serif;color:#172c39;max-width:1050px;margin:32px auto;padding:0 16px}h1,h2{line-height:1.25}h2{margin-top:1.7em}header{border-bottom:3px solid #128281}small{color:#49646a}.scroll{overflow-x:auto}th,td{padding:7px 12px;border-bottom:1px solid #d1dfe1;white-space:nowrap;text-align:right}th:first-child,td:first-child{text-align:left}thead{background:#e5f1ef}table{border-collapse:collapse;font-variant-numeric:tabular-nums}button,input{font:inherit;margin:3px;padding:2px 6px}a{color:#005d70}li{padding:1px}aside{padding:12px;background:#f1f6f6}p{max-width:90ch}</style>'+
  '<header><small>冻结策略 · 八席换座评估</small><h1>'+label+(mixed?' vs '+sparCount+' 个规则 AI + '+(7-sparCount)+' 个 ':' vs 7 个 ')+d.models.old.games+' 局版</h1><p>'+d.seedBlocks+' 组新种子，每组五个非纳迦种族不变，实验席轮换所有非陪练座位；共 '+d.mixedGames+' 场混合桌，另加 '+d.controlGames+' 场同配置对照，仅在实验席换回旧模型。</p></header>'+timing+
  '<h2>效果</h2><div class="scroll"><table><thead><tr><th>指标</th><th>'+focal+'</th><th>同桌模型（每席）</th><th>'+controlLabel+'</th><th>实验席减对照</th><th>差值的 95% 区间</th></tr></thead><tbody>'+
  row('前四率','top4Rate')+row('夺冠率','winRate')+row('平均名次 ↓','meanRank',false)+'</tbody></table></div><p><b>'+verdict+'</b> 同一组的换座对局不算独立样本；差值与近似区间按种子组计算。前四率差值区间下限须高于 −1 个百分点，才正式判断夺冠率。</p>'+
  '<p>'+focal+'各名次次数（第一到第八）：'+s.candidate.rankCounts.join(' / ')+'。</p>'+upgradeTable+'<h2>逐局复查</h2><p>可切换全部 '+d.mixedGames+' 场混合桌。身材取自冠军末轮招募结束后的可见面板，按从左到右的站位显示，★ 表示金色。</p>'+
  '<label>局号 <input id="idx" type="number" value="1" min="1" max="'+compact.length+'"></label> <button id="prev">上一局</button> <button id="next">下一局</button> <button id="win">下一个'+focal+'冠军</button><aside><b id="match"></b><div id="tribes"></div><div id="score"></div><ol id="board"></ol></aside><script type="application/json" id="data">'+data+'</script>'+
  `<script>
const rows=JSON.parse(document.getElementById('data').textContent),el=id=>document.getElementById(id);
function show(i){i=Math.max(1,Math.min(rows.length,Math.round(Number(i))||1));el('idx').value=i;
const [seed,ts,seat,rank,ref,round,tier,champ,a,h,board,ruleSeats]=rows[i-1];
el('match').textContent='第 '+i+' 局｜种子 '+seed+'｜${focal}坐 '+seat+' 号位，第 '+rank+' 名；${controlLabel}第 '+ref+' 名';
el('tribes').textContent='本局种族：'+ts+(ruleSeats.length?'｜固定规则 AI：'+ruleSeats.join('、')+' 号位':'');
el('score').textContent='冠军：'+(seat===champ?'${focal}':ruleSeats.includes(champ)?'固定规则 AI':'${ref}')+'（'+champ+' 号位），第 '+round+' 回合，'+tier+' 星酒馆。全队 '+a+' 攻 / '+h+' 血。';
el('board').replaceChildren(...board.map(([n,a,h])=>{const li=document.createElement('li');li.textContent=n+'　'+a+'/'+h;return li;}));
history.replaceState(null,'','#'+i);}
el('idx').onchange=e=>show(e.target.value);el('prev').onclick=()=>show(+el('idx').value-1);el('next').onclick=()=>show(+el('idx').value+1);
el('win').onclick=()=>{const start=+el('idx').value;for(let k=0;k<rows.length;k++){const j=(start+k)%rows.length;if(rows[j][3]===1){show(j+1);break}}};
show(location.hash.slice(1));
</script></html>`;
fs.writeFileSync(out,h,{flag:'wx'});

