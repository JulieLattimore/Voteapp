# VoteApp 使用说明

本项目是一个使用 FHEVM 的加密投票 DApp，包含 Hardhat 合约与 Next.js 前端。本文档将完整说明在本地与测试网（Sepolia）两种模式下运行 VoteApp 的流程，并明确指出哪一步完成了“支持 FHEVM 的本地节点”配置。

## 1. 环境准备
- Node.js 18+，npm 9+
- 浏览器钱包（推荐 MetaMask）
- Windows 下建议在两个终端窗口分别运行「本地链/部署」和「前端」

安装依赖（根目录会安装合约端依赖，前端依赖由 Workspace 自动管理）：

```bash
npm install
```

## 2. 启动本地支持 FHEVM 的 Hardhat 节点（关键步骤）

在一个终端中执行（会启动带有 FHEVM 能力的本地节点）：

```bash
npx hardhat node
```

## 3. 部署合约到本地
另开一个终端，保持本地节点运行不关闭，在项目根目录执行：

```bash
npm run compile
npm run deploy
```

执行完成后会在 `deployments/localhost/FHEVoteApp.json` 生成部署信息。

## 4. 生成前端 ABI 与地址映射
前端依赖由部署产物生成的 ABI 和地址。根目录脚本：

```bash
npm run genabi
```

会读取 `deployments/localhost/FHEVoteApp.json` 并生成：
- `frontend/src/abi/FHEVoteAppABI.ts`
- `frontend/src/abi/FHEVoteAppAddresses.ts`

若未先部署，会报错提示先执行 `npm run deploy`。

前端也提供了等价脚本：

```bash
cd frontend
npm run genabi
```

## 5. 启动前端
保持本地节点与部署终端不关闭，开启前端开发服务：

```bash
cd frontend
npm run dev
```

默认在 `http://localhost:3001` 运行。打开页面后：
- 连接钱包（建议将钱包切换到 `localhost 31337`）。
- 页面顶部会显示当前链 ID 与合约地址。
- 可创建投票、在投票期内进行加密投票；截止后申请结果解密授权并查看解密结果。

## 6. 重要原理与关键文件定位
- 合约继承 `@fhevm/solidity/config/ZamaConfig.sol` 中的 `SepoliaConfig`：`contracts/FHEVoteApp.sol`
- 本地模式（31337）下，前端会优先探测本地节点的 FHEVM Mock 能力：
  - 检测逻辑：`frontend/src/fhevm/internal/fhevm.ts` 中的 `tryFetchFHEVMHardhatNodeRelayerMetadata`
  - Mock 实例创建：`frontend/src/fhevm/internal/mock/fhevmMock.ts`
- 若没有本地 Mock 元数据（或非 31337），前端会回退到使用 Relayer SDK（面向 Sepolia）：
  - SDK 加载：`frontend/src/fhevm/internal/RelayerSDKLoader.ts`
  - 公钥缓存：`frontend/src/fhevm/internal/PublicKeyStorage.ts`
- 前端业务 Hook：
  - 合约交互与 FHE 读写：`frontend/src/hooks/useFHEVoteApp.tsx`
  - 页面集成：`frontend/src/app/page.tsx`
- ABI/地址生成：
  - 根目录生成脚本：`scripts/generate-abi.ts`
  - 前端生成脚本：`frontend/scripts/genabi.mjs`

## 7. 使用 Sepolia（Relayer SDK）模式
当连接钱包网络为 Sepolia（chainId 11155111）时：
- 合约应已部署到 Sepolia，并在 `deployments/sepolia/FHEVoteApp.json` 有对应记录；
- 重新执行 ABI 地址生成脚本，确保 `frontend/src/abi/FHEVoteAppAddresses.ts` 中的 `11155111` 地址正确；
- 前端会跳过本地 Mock，加载 Relayer SDK，并使用 `ZamaConfig.sol` 中的 Sepolia 配置。

步骤概览：
1) 切换钱包网络到 Sepolia；
2) 在根目录部署到 Sepolia（需要配置 `INFURA_API_KEY` 与资金账户 `MNEMONIC`）：
```bash
npx hardhat deploy --network sepolia --tags FHEVoteApp
npm run genabi
```
3) 启动前端：
```bash
cd frontend
npm run dev
```

## 8. 常见问题
- 生成 ABI 报错“找不到 localhost 部署文件”：先运行本地链并执行 `npm run deploy`。
- 前端显示“未检测到钱包”：安装并开启 MetaMask。
- 解密结果为空：需在投票截止后，先点击“申请结果解密授权”，再“查看结果”。
- Windows 下不自动拉起本地节点：`frontend/scripts/genabi.mjs` 已特意不在 Windows 自启节点，请手动 `npx hardhat node`。
