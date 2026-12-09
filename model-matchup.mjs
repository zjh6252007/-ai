// Frozen-checkpoint 4-vs-4 free-for-all. Run with:
// node model-matchup.mjs OLD.json NEW.json RESULTS.json [seedPairs=1024] [start=3200000000] [workers=4]
import assert from 'node:assert/strict';
import {existsSync, writeFileSync} from 'node:fs';
import {availableParallelism} from 'node:os';
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {loadModel, EVAL_START} from './selfplay.mjs';
import {actor} from './learned-policy.mjs';
import {runGame} from './engine.mjs';
import {RULESET, rng, shuffled} from './rules.mjs';
import {rankReward, TOP4_OBJECTIVE, assessTop4First} from './top4-objective.mjs';

const seats = [0, 1, 2, 3, 4, 5, 6, 7];
function playPairs({oldFile, newFile, start, count}) {
  const oldModel = loadModel(oldFile), newModel = loadModel(newFile);
  const pairs = [];
  for (let seed = start; seed < start + count; ++seed) {
    const initial = shuffled(seats, rng(seed ^ 0xb074fc03)).slice(0, 4);
    const games = [false, true].map(swap => {
      const newSeats = seats.filter(s => initial.includes(s) !== swap);
      const policies = seats.map(s => actor(newSeats.includes(s) ? newModel : oldModel));
      const g = runGame(seed, policies, {record: false});
      assert.deepEqual([...g.rank].sort((a,b) => a-b), seats);
      return {newSeats, rank: g.rank, activeTribes: g.activeTribes, end: g.end};
    });
    assert.deepEqual(games[0].activeTribes, games[1].activeTribes);
    pairs.push({seed, games});
  }
  return pairs;
}

function metrics(hist) {
  const entries = hist.reduce((a,b) => a+b, 0);
  return {entries, firstPlaces: hist[0], winRate: hist[0]/entries,
    meanPoints: hist.reduce((s,n,i)=>s+n*rankReward(i+1),0)/entries,
    top4Rate: hist.slice(0,4).reduce((a,b) => a+b,0)/entries,
    meanRank: hist.reduce((a,b,i) => a+b*(i+1),0)/entries};
}
function summarize(pairs) {
  const groups = ['original','continued'];
  const blank = () => Object.fromEntries(groups.map(k => [k, Array(8).fill(0)]));
  const totals = blank(), deltas = [];
  let turnLimitGames = 0;
  for (const {games} of pairs) {
    const local = blank();
    for (const {rank, newSeats, end} of games) {
      if (end === 'turn-limit') ++turnLimitGames;
      rank.forEach((seat,i) => {
        const k = newSeats.includes(seat) ? 'continued' : 'original';
        local[k][i]++; totals[k][i]++;
      });
    }
    const a = metrics(local.original), b = metrics(local.continued);
    deltas.push({meanPoints:b.meanPoints-a.meanPoints,winRate:b.winRate-a.winRate, top4Rate:b.top4Rate-a.top4Rate, meanRank:b.meanRank-a.meanRank});
  }
  const results = Object.fromEntries(groups.map(k => [k, {...metrics(totals[k]), rankCounts:totals[k]}]));
  const differences = {};
  for(const key of ['winRate','top4Rate','meanRank','meanPoints']) {
    const n = pairs.length, delta = results.continued[key]-results.original[key];
    // Unit of inference is a complete seed pair, not a seat or an individual game.
    const se = Math.sqrt(deltas.reduce((s,x) => s+(x[key]-delta)**2, 0)/(n*(n-1)));
    differences[key] = {delta, approx95:[delta-1.96*se,delta+1.96*se]};
  }
  return {results,differences,turnLimitGames};
}
function job(data) {
  return new Promise((resolve,reject) => {
    const worker = new Worker(new URL(import.meta.url), {workerData:data});
    let rows;
    worker.once('message', value => { rows=value; });
    worker.once('error',reject);
    worker.once('exit',code => code===0 && rows ? resolve(rows) : reject(Error('worker exited: '+code)));
  });
}
if (!isMainThread) {
  parentPort.postMessage(playPairs(workerData));
} else {
  const [oldFile,newFile,out,n='1024',s='3200000000',w='4'] = process.argv.slice(2);
  const count = Number(n), start = Number(s), requestedWorkers = Number(w);
  if(!out || existsSync(out)) throw Error('Choose a new results file; both model paths are required.');
  assert(Number.isSafeInteger(count) && count>=2 && Number.isSafeInteger(start) && start>=EVAL_START && start+count<=2**32);
  assert(Number.isSafeInteger(requestedWorkers) && requestedWorkers>0);
  const workers = Math.min(availableParallelism(),count,requestedWorkers);
  const describe = path => { const m=loadModel(path); return {path,schema:m.schema,parent:m.parent,trainingRuleset:m.ruleset,games:m.games,weightHash:m.weightHash,rewardObjective:m.rewardObjective??'linear-rank',rewardFromGame:m.rewardFromGame??1}; };
  const models = {original:describe(oldFile),continued:describe(newFile)};
  const parts = await Promise.all(Array.from({length:workers}, (_,i) => {
    const lo = Math.floor(i*count/workers), hi = Math.floor((i+1)*count/workers);
    return job({oldFile,newFile,start:start+lo,count:hi-lo});
  }));
  const pairs = parts.flat();
  assert.equal(pairs.length,count);
  const report = {ruleset:RULESET, models, startSeed:start, endSeed:start+count-1,
    seedPairs:count, games:2*count, design:'Eight-seat FFA, four seats per frozen checkpoint, swapped at fixed seed; default lobby tribe selection.',
    difference:'continued minus original; normal 95% intervals clustered by seed pair', ...summarize(pairs)};
  if(models.continued.rewardObjective===TOP4_OBJECTIVE) report.acceptance=assessTop4First(report.differences);
  writeFileSync(out,JSON.stringify({...report,pairs})+'\n',{flag:'wx'});
  console.log(JSON.stringify(report,null,2));
}
