# 酒馆 AI：八人自博弈

在离线模拟器里，同一策略的八个席位从选英雄打到淘汰或夺冠。**默认对局使用已经自博弈 1024 局的模型**，不调用旧版手写规划器。看回放或跑普通对局不会改变权重；只有训练命令会写模型。使用 Node.js 22 或更新版本，无需额外依赖。

## 先看一局，再自己训练

在项目目录执行：

~~~powershell
# 看随包回放；也可以双击 watch.cmd
node cli.mjs replay --in example-replay.json --seat 2 --round 6

# 用已训练模型打完整局，保存每一步决策
node cli.mjs game --seed 42 --audit-stock --out my-replay.json

# 从发布模型继续训练 256 局，另存自己的模型，保留原件
node selfplay.mjs train --resume trained-model.json --games 256 --out my-model.json

# 之后继续训练自己的模型；或用它直接打对局
node selfplay.mjs train --resume my-model.json --games 256
node cli.mjs game --seed 42 --model my-model.json

# 用新的评估种子对比训练前后，写出逐局名次
node selfplay.mjs eval --model my-model.json --games 64 --seed 3000000064 --out my-evaluation.json
~~~

要从零复现发布模型，使用新文件名：`node selfplay.mjs train --seed 1000 --games 1024 --out from-zero.json`。默认每 64 局以及训练结束时保存；断点包含权重、优化器和下一局的种子位置。想使用旧版手写 AI：`node cli.mjs game --policy planner --seed 42`。

## AI 究竟学什么？

- 初始所有权重为零。策略根据当时可见的场面、手牌、酒馆和剩余时间，为**当前合法动作**分配概率。包括选英雄、买卖打出、升级刷新、选目标和站位。游戏规则和输入特征由人编写，动作的权重由训练学得。
- 每局八席共享同一份不变的权重，分别记录自己的决策。结算后只按最终名次给分：`(4.5 - 名次) / 3.5`。第一名 +1，第八名 −1；不为花钱、买牌或赢下某一轮额外加分。使用 REINFORCE 策略梯度，汇总八个席位的更新后，用 Adam 更新一次。采样保留 6% 的均匀探索。
- 自博弈八席的平均名次永远是 4.5，并不是强度指标。评估选出一个席位对阵七个固定对手，在训练以外的相同种子和席位上对比零权重与训练后模型；测试席位每局轮换。

## 发布模型的实际成绩

训练种子 1000–2023（1024 局，共 1,236,427 次多选一决策）；评估种子 3000000000–3000000063，每种对手、每个版本各打 64 局。名次越低越好。

| 七个固定对手 | 未训练平均名次 → 训练后 | 训练后前四 | 训练后第一 |
|---|---:|---:|---:|
| 零权重初始策略 | 4.92 → 1.00 | 64/64 | 64/64 |
| v7 手写规划器 | 7.98 → 5.44 | 26/64 | 0/64 |

在这组评估里，模型学到了有效的决策，但对阵七个手写规划器仍处于劣势。逐局结果在 `selfplay-evaluation.json`，检查点在 `trained-model.json`。卡池或规则改变后应当重新评估；这不是线上天梯结果。

## 模拟器范围与回归

沿用 v7 的实验规则：全开时常规随从目录有 103 种，其中包含 18 张早期实验牌，不是完整的线上卡池。通常不会出现的七星牌不进常规酒馆。学徒、护猪牧人、盗墓贼分别需要对局开启机械、野猪人、亡灵。招募每轮 100 秒模拟时间，每步至少间隔 0.5 秒。上锁宝箱初始倒数 5；无达卡莱、普通达卡莱、金色达卡莱分别在回合结束倒数 1、2、3 次，开启时只发一张当前酒馆等级或以下的金色随从。

~~~powershell
node cli.mjs cards
node cli.mjs pool --tribes "野猪人,亡灵"
node cli.mjs chest-demo --drakkari
node --test test.mjs undead-test.mjs expansion-test.mjs pirate-test.mjs neutral-test.mjs quilboar-test.mjs selfplay-test.mjs
~~~
