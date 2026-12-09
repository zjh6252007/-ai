// Armor and powers for the requested nine-hero lobby. Costs are per use, not per target.
export const HEROES=Object.freeze([
 ['edwin','艾德温·范克里夫',15,'打磨利刃',1,'使一个随从获得 +2/+2；每累计购买 4 张牌，加成再提高 +2/+2。'],
 ['illidan','伊利丹·怒风',18,'左膀右臂',null,'战斗开始时，最左和最右随从获得 +2/+1 并立即攻击。'],
 ['galakrond','迦拉克隆',18,'迦拉克隆的贪婪',1,'选择酒馆中的随从，发现高一级的随从替换它。'],
 ['gallywix','贸易亲王加里维克斯',5,'理财之道',null,'每出售一个随从，下回合多获得 1 枚铸币。'],
 ['ragnaros','炎魔之王拉格纳罗斯',15,'萨弗拉斯',null,'购买 12 张牌后解锁：回合结束时，最左和最右随从获得 +8/+8。'],
 ['george','堕落的乔治',15,'圣光恩泽',1,'使一个随从获得圣盾。'],
 ['afkay','挂机的阿凯',15,'挂机成瘾',null,'跳过前两个招募回合，随后依次发现一个三星和一个四星随从。'],
 ['sindragosa','辛达苟萨',10,'冰冷静滞',null,'随从消耗 2 枚铸币；酒馆少提供一个随从，每回合结束自动冻结。'],
 ['toki','永恒者托奇',15,'时空酒馆',1,'刷新酒馆，其中包含两个比当前酒馆高一级的随从。']
].map(([id,name,armor,power,cost,text])=>Object.freeze({id,name,armor,power,cost,text})));
export const byHero=new Map(HEROES.map(h=>[h.id,h]));
export const powerOf=p=>p.heroes===false?null:byHero.get(p.power??p.hero)?.id??null;
