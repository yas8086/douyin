# Tasks

- [x] Task 1: 实现确定性关卡生成脚本并生成第 11–100 关数据
  - [x] SubTask 1.1: 新建 `scripts/generate-levels.mjs`，使用固定种子（mulberry32 或等价 PRNG）的确定性随机数
  - [x] SubTask 1.2: 实现锁链式构造：从空网格出发逐根放置木条，新木条挡住上一根木条的抽出路径，且自身抽出路径畅通；由此保证开局恰好 1 根可抽出且整关是依赖链
  - [x] SubTask 1.3: 按难度曲线确定每关目标（网格边长、木条数），生成候选后用求解器校验合法、有解、`initialPullable === 1`，不满足则重试；输出紧凑编码的 `src/core/levels.generated.ts`（第 11–100 关，解码后为 `LevelDef[]`）
  - [x] SubTask 1.4: 修改 `src/core/levels.ts`，保留现有第 1–10 关，汇总导出 `LEVELS = [...手工关卡, ...生成关卡]`
  - [x] SubTask 1.5: `package.json` 增加 `"gen:levels": "tsc && node scripts/generate-levels.mjs"`，运行生成并确认产出 100 关

- [x] Task 2: 关卡选择面板分页
  - [x] SubTask 2.1: `src/render/renderer.ts`：`Layout` 增加上一页、下一页按钮与页码位置；`levelButtonRect` 改为按“页内槽位 0–14”定位；`drawLevelsPanel` 只绘制当前页 15 关，并绘制翻页按钮、页码和星星总数（分母 300）
  - [x] SubTask 2.2: `src/app.ts`：增加关卡列表页码状态，打开面板时定位到 `unlocked` 所在页；处理上一页/下一页点击；关卡按钮映射为 `页内槽位 → 关卡序号`，锁定关卡不可进入

- [x] Task 3: 更新单元测试
  - [x] SubTask 3.1: `tests/levels.test.mjs`：改为断言 100 关、序号连续、全部合法且有解
  - [x] SubTask 3.2: 断言第 1 关全部可抽出、第 2–100 关开局恰有 1 根可抽出
  - [x] SubTask 3.3: 断言木条数、轮数、网格边长随序号单调不减；第 100 关木条数 ≥ 28、轮数 ≥ 20、边长 = 10
  - [x] SubTask 3.4: 运行 `npm test`，全部通过

- [x] Task 4: 构建与回归验证
  - [x] SubTask 4.1: 运行 `npm run build` 与 `npm test`，确认无编译错误
  - [x] SubTask 4.2: 启动本地服务，在浏览器中打开关卡列表：确认 7 页、翻页按钮与页码正确、锁定关卡不可进入、可返回台面游玩

# Task Dependencies
- Task 3 依赖 Task 1 与 Task 2
- Task 4 依赖 Task 1、Task 2、Task 3
- Task 1 与 Task 2 涉及不同文件，可并行实施
