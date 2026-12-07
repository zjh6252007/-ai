export const ROUND_MS=100_000, GAP_MS=500;
// A local clock per seat, per recruitment. The deadline is exclusive.
export class RecruitClock{
  last=null; count=0;
  get next(){return this.last===null?0:this.last+GAP_MS;}
  view(){return {deadlineMs:ROUND_MS,minGapMs:GAP_MS,nextAtMs:this.next,remainingMs:Math.max(0,ROUND_MS-this.next),actions:this.count};}
  slot(delay=0){
    if(!Number.isFinite(delay)||delay<0)throw Error('Invalid simulated decision delay');
    const at=Math.max(this.next,(this.last??0)+Math.ceil(delay));
    if(at>=ROUND_MS)return null;
    this.count++;return this.last=at;
  }
}
