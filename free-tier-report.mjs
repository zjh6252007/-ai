import fs from 'node:fs';
import path from 'node:path';
const [src,out]=process.argv.slice(2);if(!out)throw Error('Usage: node free-tier-report.mjs RUN.json OUTPUT.html');
const d=JSON.parse(fs.readFileSync(src)),s=d.results;
const format=(x,rate)=>(rate?(x*100).toFixed(2)+'%':x.toFixed(3));
const delta=(x,rate)=>(x>0?'+':'')+(rate?x*100:x).toFixed(rate?2:3);
const basename=s=>encodeURIComponent(path.basename(s));
function table(z){
  if(!z)return '<p>本组无样本。</p>';
  const rows=[['前四率','top4Rate'],['夺冠率','winRate'],['平均名次 ↓','meanRank']].map(([text,key])=>{
    const m=z.metrics[key],rate=key!=='meanRank';
    return '<tr><th>'+text+'</th><td>'+format(m.control,rate)+'</td><td>'+format(m.forced,rate)+'</td><td>'+delta(m.delta,rate)+(rate?' 个百分点':' 名')+'</td><td>'+(m.approx95?m.approx95.map(x=>delta(x,rate)).join(' 至 '):'—')+'</td></tr>';}).join('');
  return '<div class="scroll"><table><tr><th>指标</th><th>自然决策</th><th>首次免费升本</th><th>配对差值</th><th>差值的近似 95% 区间</th></tr>'+rows+'</table></div>';
}
const esc=x=>String(x).replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const rosters=fs.readFileSync(path.join(path.dirname(src),d.boards),'utf8').trim().split('\n').map(JSON.parse);
const compact=d.pairs.map((p,i)=>{
  const champ=rosters[i];if(champ.seed!==p.seed)throw Error('seed mismatch');
  const pack=(arm)=>{const a=p[arm],c=champ[arm];return [a.rank,a.firstLevelTurn,a.finalTier,c.seat,c.attack,c.health,c.board.map(u=>(u.golden?'★':'')+u.name+' '+u.atk+'/'+u.hp).join('；')];};
  return [p.seed,p.seat,p.activeTribes.join('、'),p.opportunity?.turn??null,p.opportunity?.natural??null,p.changed,pack('control'),pack('forced')];});
const data=JSON.stringify(compact).replaceAll('<','\\u003c');
const ci=s.all.metrics.top4Rate.approx95;
const verdict=ci&&ci[0]>0?'在本批种子上，首个免费机会升二星提升了前四率。':ci&&ci[1]<0?'在本批种子上，首个免费机会升二星降低了前四率。':'本实验没有分辨出前四率变化的方向。';
const intro='测试席固定为 2816 局版，对手是 7 个 2560 局版；各组同种子、同座位、同开局，九族中开五族，不抽纳迦。两边都先采样模型动作，实验组只在第一次合法、免费的一星升级机会用“升二星”替换该动作。此后均由原模型决策。';
const h='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>首次免费升二星 · 配对实验</title><style>body{font:16px/1.65 system-ui,sans-serif;color:#20333c;max-width:980px;margin:32px auto;padding:0 16px}h1{border-bottom:3px solid #287b7f}h2{margin-top:1.7em}p{max-width:92ch}table{border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{border-bottom:1px solid #d4dfe1;text-align:right;padding:7px 12px;white-space:nowrap}th:first-child{text-align:left}tr:first-child{background:#edf4f3}.scroll{overflow-x:auto}button,input{font:inherit;margin:4px}aside{padding:12px;background:#f3f6f6}a{color:#005d70}</style></head><body><h1>首次免费升二星：配对实验</h1><p>'+intro+'</p><h2>全部 '+s.totalPairs+' 组 · '+s.games+' 场</h2>'+table(s.all)+'<p><b>'+verdict+'</b> 名次越低越好；差值为实验组减对照组。以每个不同种子的一对结果计算区间，不把两场当成独立样本。</p>'+
  '<h2>哪些决策真的变了？</h2><p>'+s.notReached+' 组未遇到免费机会；'+s.naturalAtFork+' 组原模型本就会在该时点升级；余下 '+(s.changed?.pairs??0)+' 组实际替换了动作。未改变动作的配对，双方名次和冠军阵容均经核对一致。</p>'+table(s.changed)+
  '<p>这里不测试付费抢升、免费升三或更高星，也没有修改奖励、模型权重或正式对局规则。</p><h2>逐对查看</h2><p>种子 '+d.startSeed+'–'+d.endSeed+'。面板为最后一轮招募结束后、开战前的冠军阵容，按站位显示，★ 为金色。</p><label>编号 <input id="i" type="number" min="1" max="'+compact.length+'" value="1"></label><button id="p">上一组</button><button id="n">下一组</button><aside><b id="base"></b><p id="event"></p><p id="a"></p><p id="b"></p></aside>'+
  '<p><a href="'+basename(src)+'">逐对数据 JSON</a> · <a href="'+basename(d.boards)+'">双方冠军阵容 JSONL</a></p><script type="application/json" id="data">'+data+'</script>'+
  `<script>const rows=JSON.parse(document.querySelector('#data').textContent),e=id=>document.getElementById(id);function show(x){
    const i=Math.max(1,Math.min(rows.length,Math.round(+x)||1));e('i').value=i;
    const [seed,seat,tribes,t,nat,changed,a,b]=rows[i-1];
    e('base').textContent='第 '+i+' 组 · 种子 '+seed+' · 测试席 '+seat+' · '+tribes;
    e('event').textContent=t===null?'本局未遇到首个免费机会。':'第 '+t+' 回合出现机会；原动作 '+nat+'；'+(changed?'实验组仅此一次替换。':'两边均自然升级。');
    function desc(tag,[r,up,tier,champ,atk,hp,board]){return tag+'：测试席第 '+r+' 名，第一次升本 '+(up===null?'未发生':'在第 '+up+' 回合')+'，最终酒馆 '+tier+' 星。冠军是 '+champ+' 号位，总计 '+atk+' 攻 / '+hp+' 血。阵容：'+board;}
    e('a').textContent=desc('自然决策',a);e('b').textContent=desc('首次免费升本',b);
    history.replaceState(null,'','#'+i);
  }e('i').onchange=ev=>show(ev.target.value);e('p').onclick=()=>show(+e('i').value-1);e('n').onclick=()=>show(+e('i').value+1);show(location.hash.slice(1));</script></body></html>`;
fs.writeFileSync(out,h,{flag:'wx'});
