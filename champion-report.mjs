// Render a saved evaluation without loading a model or replaying any matches.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const html=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=x=>Number(x.toFixed(2)).toLocaleString('zh-CN');
const labels={total:'整队攻血之和',attack:'整队攻击',health:'整队生命',largestUnit:'每局最大单卡攻血之和'};
const keywords={wind:'风怒',taunt:'嘲讽',shield:'圣盾',venom:'烈毒',reborn:'复生',resilient:'坚韧',stealth:'潜行'};
export function render(d){
  const rows=d.champions,metrics=d.summary.metrics,byTotal=[...rows].sort((a,b)=>b.total-a.total||a.game-b.game);
  const link=r=>'<a href="#g'+r.game+'">第 '+r.game+' 局</a>';
  const band=(key,id)=>metrics[key].highGames.includes(id)?'偏大':metrics[key].lowGames.includes(id)?'偏小':'';
  const flags=r=>Object.keys(labels).map(k=>band(k,r.game)?labels[k]+band(k,r.game):'').filter(Boolean).join('；');
  const leaders=[['整队最大',byTotal[0]],['整队最小',byTotal.at(-1)],['单卡最大',[...rows].sort((a,b)=>b.largestUnit-a.largestUnit)[0]]];
  const card=c=>(c.golden?'★ 金色·':'')+html(c.name)+' <b>'+fmt(c.atk)+'/'+fmt(c.hp)+'</b>';
  const rowsHtml=rows.map(r=>{
    const f=flags(r),b=r.finalCombat,s=b?.opponentStats;
    return '<tr id="g'+r.game+'"><td>'+r.game+'<small>'+r.seed+'</small></td><td>'+r.activeTribes.map(html).join('、')+'</td><td>'+r.round+' / '+r.tavernTier+'</td><td>'+r.seat+'</td><td><b>'+fmt(r.attack)+' / '+fmt(r.health)+'</b><small>合计 '+fmt(r.total)+'</small></td><td>'+r.count+' 人<ol>'+r.board.map(c=>'<li>'+card(c)+(c.keywords.length?' <small>'+c.keywords.map(k=>html(keywords[k]??k)).join('、')+'</small>':'')+'</li>').join('')+'</ol></td><td>'+html(f||'—')+'<details><summary>对局记录</summary><p>逐轮整队身材：'+r.progression.map(x=>fmt(x.total)).join(' → ')+'</p><p>末轮战斗：'+(b?({win:'胜',loss:'负',draw:'平'}[b.outcome])+(b.ghost?'（亡者）':'')+(s?'；对手 '+fmt(s.attack)+'/'+fmt(s.health):''):'未交手')+'</p></details></td></tr>';
  }).join('\n');
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>新卡池 · 冠军阵容体检</title><style>body{font:16px/1.6 system-ui,sans-serif;color:#192b36;max-width:1260px;margin:auto;padding:24px}h1,h2{line-height:1.25}h2{margin-top:2em}th{text-align:left;background:#e7eff1}td,th{padding:.5em .7em;border-bottom:1px solid #d8e0e2;vertical-align:top}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}.scroll{overflow:auto}small{display:block;color:#4a626c}li small{display:inline}ol{padding-left:1.4em;margin:.2em 0}a,summary{color:#005c72}summary{cursor:pointer}tr:target{background:#fff1c4}header{border-bottom:3px solid #18778b}p{max-width:92ch}</style><header><small>冻结权重 · 八席自我对弈</small><h1>新卡池冠军阵容体检</h1><p>'+d.games+' 局｜'+d.modelGames+' 局版模型｜'+html(d.ruleset)+'<br>种子 '+d.seedStart+'–'+d.seedEnd+'；每局从非纳迦九族中无放回抽五族，实际抽到 '+d.summary.distinctLobbies+' 种组合。双种族牌仍可凭另一开启种族入场。</p></header>'+
    '<h2>身材分布</h2><p>'+html(d.boardTiming)+' 身材不衡量亡语、圣盾等机制强度。采用 1.5 倍四分位距的样本围栏，只有越界才标记，并非认定引擎有错。上下界、分位值显示至多两位小数。</p><div class="scroll"><table><tr><th>口径</th><th>最小</th><th>P5</th><th>中位数</th><th>P95</th><th>最大</th><th>围栏（下 / 上）</th><th>低 / 高（局）</th></tr>'+
    Object.entries(labels).map(([k,n])=>{const m=metrics[k];return '<tr><td>'+n+'</td>'+[m.min,m.p05,m.median,m.p95,m.max].map(v=>'<td>'+fmt(v)+'</td>').join('')+'<td>'+fmt(m.lowerFence)+' / '+fmt(m.upperFence)+'</td><td>'+m.lowGames.length+' / '+m.highGames.length+'</td></tr>';}).join('')+'</table></div>'+
    '<h2>先看这些局</h2><ul>'+leaders.map(([label,r])=>'<li>'+label+'：'+link(r)+'，第 '+r.round+' 回合，整队 '+fmt(r.attack)+'/'+fmt(r.health)+'；最大单卡 '+(r.board.length?card(r.board.reduce((a,c)=>a.atk+a.hp>=c.atk+c.hp?a:c)):'无')+'。</li>').join('')+
    '</ul><p>按整队身材越界：'+[...metrics.total.highGames,...metrics.total.lowGames].map(id=>link(rows.find(r=>r.game===id))).join('、')+'</p><h2>全部冠军阵容</h2><p>从左到右列出每个随从；身材为攻击/生命。可用 Ctrl+F 搜索卡名或种子。</p><div class="scroll"><table><tr><th>局号 / 种子</th><th>开放种族</th><th>回合 / 酒馆星级</th><th>座位</th><th>全队攻 / 血</th><th>最终站位</th><th>异常与复查</th></tr>'+rowsHtml+'</table></div></html>';
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [src,out]=process.argv.slice(2);if(!out)throw Error('Usage: node champion-report.mjs SOURCE.json REPORT.html');
  fs.writeFileSync(out,render(JSON.parse(fs.readFileSync(src,'utf8'))),{flag:'wx'});
}
