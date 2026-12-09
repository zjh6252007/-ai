export const OBJECTIVE = 'top4-first-win-bonus-v1';

export function rankReward(place) {
  if (!Number.isInteger(place) || place < 1 || place > 8) throw Error('invalid placement');
  return place === 1 ? 1.1 : place <= 4 ? 1 : 0;
}

// Rate differences and their seed-paired confidence bounds use proportions, not percentages.
export function assessTop4First({top4Rate, winRate}) {
  const margin = -0.01;
  const top4Passed = top4Rate.approx95[0] > margin;
  const secondary = !top4Passed ? 'not-tested' : winRate.approx95[0] > 0 ? 'improved'
    : winRate.approx95[1] < 0 ? 'worse' : 'inconclusive';
  return {margin, top4Passed, secondary};
}
