# Requirements — platform original + self-proposed gameplay commitment

## 1. Platform original requirement (verbatim, ClawHunt order #16640)

> Source: platform order page text, collected 2026-12-29. Winning
> bid $98 against $113 platform escrow (stated outside the verbatim
> block below).
> The platform requirement is intentionally generic; it does NOT prescribe
> the specific Neon Relay gameplay below.

```
标题：[客户代发] B2 PlayCanvas·派对小游戏·专家·#07628（平台托管 $113）

【说明】本单由平台方代客户发布，是该数据采集需求的一个具体子项：一单交一件/一题。客户按下方标准逐件验收；预算在中标后由平台托管结算。
【需求】完整游戏开发题（引擎：PlayCanvas）：从原始需求出发做出可玩、可验收的游戏版本。
【本单玩法】派对小游戏；难度：专家。
【每题须含】原始需求、起始工程或素材、可复现运行环境、参考成品。
【验收材料】优先同时给：1. 可执行测试程序（预设操作校验行为）；2. Agent 试玩方案（操作说明/目标/评分 rubric）。
【加分】设计改版记录、AI 开发轨迹、试玩反馈。
【权利与合规】素材、代码、成品来源可追溯，授权覆盖 AI 模型训练与评测并允许改写加工；不得含真实生产数据、有效凭证、个人隐私或无权对外交付的第三方内容；开源或购买素材须附来源与许可证。
【竞标请提供】1. 相关作品或过往项目；2. 拟交付选题一句话；3. 预计交付时间；4. 素材与代码来源说明。

验收标准原文：1. 一道完整的「派对小游戏·PlayCanvas」题：原始需求、起始工程/素材、运行环境、参考成品齐全。2. 参考工程能在所述环境运行，游戏可玩、任务可验收。3. 至少一种验收材料（可执行测试或 Agent 试玩含 rubric），两种更佳。4. 每项验收对应原始需求，有明确达标条件。5. 附工程与素材来源及授权说明。
```

## 2. Self-proposed gameplay commitment (bid proposal, NOT platform original)

《Neon Relay 光轨接力》2–4 人同屏，与 #16636 机制完全不同（不是换皮）。

- 3D 多层旋转圆盘竞技场实时接力，角色沿环轨自动绕行。
- 单键（P1 `A` / P2 `L` / P3 `V` / P4 `N`，`e.code` 物理键位；或 4 区多点触屏）：
  持球者按住蓄力、松开定向传球；接应者/截球者在球飞行中按键接应/完美截球；
  过载（蓄力 ≥90）传球飞偏，任意其他存活玩家可过载救援。
- 3D 射线接应判定：解析 ray-sphere 扫掠求交为权威判定（不用 Ammo），
  游戏内可视化射线，`__GAME_STATE__` 暴露判定详情，Node 单测组覆盖边界。
- 障碍脉冲、环轨变速、连击计分、缩圈淘汰（50%/75% 时刻淘汰最低分，
  存活 >2 时每阶段淘汰 1 人，环半径 10→8→6）。
- 规则机器人补位为附加工程机制（additional mechanism, not part of
  the contracted 2–4 human same-screen input；用于单人体验与自动化
  验收辅助，与 `DESIGN-CHANGELOG.md` 口径一致）：同 `{pressed}`
  输入接口，默认补满 4 人（`humans` 参数控制真人席位，其余机器人）；
  `?bots=0` 为纯真人同屏模式。
- 固定种子（mulberry32）、60 Hz 固定 tick、整数角度判定层、
  只读 `window.__GAME_STATE__()` 冻结快照、防串键同按宽限 50 ms、
  暂停/结算/重开状态机，结算后输入锁定。
- 离线口径：本地静态服务器打开后零外联为承诺口径；无构建纯 JS 设计
  兼容 `file://`，实测通过后才在 README 声明；不做单文件内联。
- 交付：原始需求（本文件）、starter 场景骨架、reference 完整可玩、
  离线 PlayCanvas v2 环境（`vendor/playcanvas.min.js` v2.25.0）、双验收
  （Playwright 16 断言对应 R1–R5、三态日志、agent rubric 每项 0/1/2
  总分 10、20 局稳定性）、设计改版记录/AI 开发轨迹/试玩反馈。
- 复现：`npm ci && npx playwright install --with-deps chromium && npm run verify`
  （`?seed=42&duration=10` 由测试脚本内部注入，无需手动传参）；
  门禁 16/16 PASS、console.error=0、
  pageerror=0、exit 0。
- 共同承诺：独立原创、第三方仅宽松开源（MIT/Apache-2.0）附
  `LICENSES.md` 名称/版本/上游/SPDX、授权覆盖 AI 训练评测改写再分发、
  2 轮范围内缺陷修订、不含付费素材/范围外新功能/长期运维、
  公开 GitHub 仓库交付正文写仓库地址与 commit。

URL 参数：`seed`（整数，uint32 回绕；缺省/非法为新序列）、
`duration`（秒，钳制 3–600，默认 60）、`players`（2–4，默认 4）、
`humans`（0–players，默认 1，其余机器人补位）、
`bots`（`bots=0` 纯真人同屏：全部席位真人输入、机器人关闭，
等价于 `humans=players` 且 sim 配置 `botsFill=false`，见
`SIM-API.md`；缺省或其它值时机器人按 `humans` 补位）。

## 3. Requirement map R1–R5 (self-defined, frozen 2026-12-30)

| ID | Requirement | Acceptance | Pass threshold |
|----|-------------|------------|----------------|
| R1 | 蓄力传球与射线接应判定（接应/完美截球/过载救援） | Playwright 01–04 + Node 单测判定组 | 传球目标/功率正确；接应、完美、截球、救援各至少一次成功且判定详情暴露；窗口外按键不误判 |
| R2 | 固定种子确定性与同按宽限防串键 | Playwright 05–08 | 同种子同输入快照一致、异种子分叉；50 ms 内同按一起结算、超宽限先到胜；长按 repeat 只触发一次；四键/四区互不串扰 |
| R3 | 机制层：障碍脉冲、环轨变速、连击、缩圈淘汰 | Playwright 09–11 | 脉冲命中清连击；变速事件发生且速度在表内；50%/75% 缩圈淘汰正确、环半径单调不增 |
| R4 | 2–4 人同屏（机器人补位为附加机制）+ 暂停/结算/重开 | Playwright 12–14 | 机器人默认补满 4 人且能完成接应闭环；暂停冻结 tick；结算排名正确、输入锁定、重开清分 |
| R5 | 离线、零外联、HUD=状态、引擎版本 | Playwright 15–16 | PlayCanvas v2.x canvas 正常渲染、外部请求 0、console/pageerror 0、HUD 与 `__GAME_STATE__` 一致 |

## 4. Playwright 16 assertions (split, one mechanism each)

| # | Assertion | Maps |
|---|-----------|------|
| 01 | 蓄力松开传球：目标为下一存活玩家、功率与蓄力时长对应 | R1 |
| 02 | 接应窗口内按键接应成功，判定详情（dt/closestApproach/kind）暴露 | R1 |
| 03 | 完美窗口截球成功且得分高于普通接应 | R1 |
| 04 | 过载传球可被救援；无人救援超时掉球、连击清零 | R1 |
| 05 | 同种子同输入两次运行快照一致 | R2 |
| 06 | 异种子脉冲/变速序列分叉 | R2 |
| 07 | 同按 ≤50 ms 一起结算（并列规则），>50 ms 先到者胜 | R2 |
| 08 | 四键同按全登记、四区触屏各归其主、长按不重复触发 | R2 |
| 09 | 障碍脉冲命中持球者清连击 | R3 |
| 10 | 环轨变速事件发生，速度取自预定表 | R3 |
| 11 | 缩圈两阶段淘汰最低分，环半径 10→8→6 | R3 |
| 12 | 机器人补满 4 人并完成至少一次接应闭环 | R4 |
| 13 | 暂停冻结 tick/状态，恢复不跳步 | R4 |
| 14 | 结算排名正确、结算后输入锁定、重开清分 | R4 |
| 15 | 离线零外联：外部请求 0、console.error 0、pageerror 0 | R5 |
| 16 | HUD 分数/计时与 `__GAME_STATE__` 一致，引擎 v2.x | R5 |

状态（2026-12-30 浏览器实测与终版封板）：Node 单测 24/24（含同 XZ
异层 Miss、脉冲遮挡、过载传球真实偏离环轨轨迹、50ms 宽限期同玩家连按去重、
缩圈边界清理/半径同步、同 tick 发射防座位偏置及结算状态清零）；2,000 局（1,063,380 tick）
不变量模糊压测 0 违例；vendor 已入包并由
`.gitattributes` 保护跨平台哈希；干净 `npm ci` 后 Playwright 真跑
**16/16 PASS**（Chromium/SwiftShader，含非黑屏像素校验、console.error=0、
pageerror=0、外联=0），`tools/verify.mjs` exit 0；独立浏览器 Agent 试玩
10/10（不借用测试钩子，实键触发 catch/perfect/intercept/rescue 与
暂停/锁定/重开），证据在 `logs/`。

## 5. Agent trial rubric

`agent_eval/trial-plan.md` 为唯一 rubric：R1–R5 每行 0/1/2 分，
2 = 达到上表阈值，1 = 部分观察（不通过），0 = 失败。
通过 = 10/10 每行 2 分。试玩记录写入 `logs/agent-trial.md`。
