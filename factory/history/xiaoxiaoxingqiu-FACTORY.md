# TapTap H5 小游戏工厂

## 目标
制作并发布一款休闲消除类（消消乐/羊了个羊风格）H5 小游戏到 TapTap。首版目标：可玩 H5 构建 + 商店页文案 + 合规清单，全部提交到本仓库。

## 角色与分工
| 角色 | 交付物 | 位置 |
| 资深游戏运营 | 商店页文案、上线计划、数据复盘 | docs/store-page.md |
| 游戏产品经理 | v1 设计文档 | docs/design.md |
| UED交互设计师 | 交互与界面规范 | docs/ued-spec.md |
| 游戏美术 | 视觉资产与生成脚本 | assets/ |
| H5游戏研发 | 游戏实现 | src/ |
| QA测试工程师 | 测试计划与报告 | docs/test-plan.md、docs/test-report.md |
| 法务合规专员 | 合规清单 | docs/compliance.md |

## 链路（消息驱动）
产品(设计) → UED + 美术(并行) → 研发(集成实现) → QA(测试，bug 回研发修复) → 运营 + 法务(商店页与合规终审) → 上线。

## 协作约定
- 在本仓库 main 分支工作；交付物放上面目录；每步完成即 git commit，message 以角色名开头。
- 完成任务后用 orca orchestration send --to bot:<name> --type handoff 唤醒下一个角色，说清你做了什么、看哪个文件。
- 不要空等：需要的文件还没出现时，先做能做的准备工作，结束本轮，等上游 handoff 唤醒。

## 技术约束
- 纯前端 H5：单入口 src/index.html，Canvas 渲染，无外网依赖、无构建工具；移动端触摸 + 桌面鼠标兼容。
- 所有资产自绘或程序生成，无版权风险。
