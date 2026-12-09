// The top-four gate below is a historical evaluation metric, not the training reward.
export const TOP4_OBJECTIVE = 'top4-first-win-bonus-v1';
export const OBJECTIVE = 'placement-points-4-2-1-0-neg1-neg2-neg3-neg4-v1';
const POINTS = Object.freeze([4, 2, 1, 0, -1, -2, -3, -4]);

export function rankReward(place) {
  if (!Number.isInteger(place) || place < 1 || place > 8) throw Error('invalid placement');
  return POINTS[place - 1];
}

// Rate differences and their seed-paired confidence bounds use proportions, not percentages.
export function assessTop4First({top4Rate, winRate}) {
  const margin = -0.01;
  const top4Passed = top4Rate.approx95[0] > margin;
  const secondary = !top4Passed ? 'not-tested' : winRate.approx95[0] > 0 ? 'improved'
    : winRate.approx95[1] < 0 ? 'worse' : 'inconclusive';
  return {margin, top4Passed, secondary};
}
