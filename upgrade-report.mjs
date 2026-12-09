import fs from 'node:fs';
const [src,out]=process.argv.slice(2);
if(!src||!out)throw Error('Usage: node upgrade-report.mjs audit.json report.html');
const {groups,files}=JSON.parse(fs.readFileSync(src));
const pct=(n,total)=>total?(100*n/total).toFixed(2)+'%':'—';
const td=xs=>'<tr>'+xs.map(x=>'<td>'+x+'</td>').join('')+'</tr>',th=xs=>'<tr>'+xs.map(x=>'<th>'+x+'</th>').join('')+'</tr>';
const summary=[],timeline=[],pref=[];
for(const [mode,g] of Object.entries(groups))for(const k of ['old','new']){
  const r=g[k],tag=[mode==='curve4'?'四个规则陪练':mode==='curve1'?'一个规则陪练':'无规则陪练',files[k].games+' 局版'],rate=x=>pct(x,r.n);
  summary.push(td([...tag,r.n,rate(r.ever),rate(r.reached[1]),rate(r.reached[2]),rate(r.reached[3]),rate(r.reached[4]),r.medianFirstTurn??'—',pct(r.firstNonfree,r.ever)]));
  timeline.push(td([...tag,...[2,5,7,9,12,15,20,30].map(t=>rate(Object.entries(r.firstTurnHistogram).filter(([turn])=>+turn<=t).reduce((s,[,n])=>s+n,0))),rate(r.never)]));
  for(const [probe,title] of [['turn2','第 2 回合首次可升二本'],['firstFree','首次免费可升二本']]){
    const p=r.probes[probe];pref.push(td([...tag,title,p.seen,pct(p.chosen,p.seen),pct(p.top,p.seen),p.seen?pct(p.avgPurePolicyProb,1):'—']));
  }
}
const table=(headers,rows)=>'<div><table><thead>'+th(headers)+'</thead><tbody>'+rows.join('')+'</tbody></table></div>';
const h='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>酒馆升本行为对照</title><style>body{font:16px/1.65 system-ui,sans-serif;color:#172c39;max-width:1200px;margin:2em auto;padding:0 1em}div{overflow-x:auto}table{border-collapse:collapse;white-space:nowrap;font-variant-numeric:tabular-nums}td,th{border-bottom:1px solid #cad9d6;padding:.4em .7em;text-align:right}th{background:#e5f1ef}h2{margin-top:1.5em}</style><h1>模型真的在升酒馆吗？</h1><p>按上一轮评估的种子、座位和五族组合重打，两组完整名次均已逐局核对。只统计实验席，不计规则 AI 的动作，模型没有强制升本。下表“升到”均指曾主动执行相应的酒馆升级，不是随从星级。</p><h2>最终升到几本</h2>'+
table(['配置','模型','实验席局数','≥2 本','≥3 本','≥4 本','≥5 本','6 本','首次回合中位数¹','首次付费占比¹'],summary)+'<small>¹ 分母仅限至少升过一次的对局。</small><h2>多早开始升级</h2>'+
table(['配置','模型',...[2,5,7,9,12,15,20,30].map(t=>'第 '+t+' 回合末前'),'全局未升'],timeline)+'<small>累计至少升至二本的比例，分母为该组全部实验席对局，已被淘汰的局不从分母中剔除。</small><h2>升本是首选，还是偶尔抽到？</h2>'+
table(['配置','模型','决策时点','有机会的局数','当场选升本','升本为最高概率选项','去除均匀探索的平均升本概率'],pref)+'<p>每局的每种时点只取第一次合法选择。已提前升本、或未活到免费时点的对局，不计入该时点。模型按概率采样；有升本动作不等于学会了判断收益。</p></html>';
fs.writeFileSync(out,h,{flag:'wx'});
