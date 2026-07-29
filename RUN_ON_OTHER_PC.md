# 在另一台电脑运行

## 1. 解压位置

把压缩包解压为：

```text
D:\codexdownloads\personal-notebook
```

不要把项目、生成图或临时素材放到 C 盘。

## 2. 安装与启动

需要 Node.js 20 或更高版本。在 PowerShell 中运行：

```powershell
cd D:\codexdownloads\personal-notebook
npm install
$env:PORT='4178'
npm start
```

然后打开：

```text
http://127.0.0.1:4178/
```

## 3. 交给 Codex 继续重构

在 Codex 中打开 `D:\codexdownloads\personal-notebook`，将
`CODEX_VISUAL_GOAL.md` 的完整内容作为 Goal 运行。

该 Goal 允许 Codex 使用图片生成、浏览器和本地文件工具，但所有工作文件必须保存在
`D:\codexdownloads`。参考项目路径为 `D:\desk top\haimianbaobao`；如果另一台电脑没有
这个参考项目，先把它复制到相同路径，或者在 Goal 中删除该路径并仅参考本项目内的说明。

## 4. 验证

```powershell
npm test
node scripts\validate-workbench.mjs
node --check public\app.js
node --check server.js
```

当前包不包含 `node_modules`，它会由 `npm install` 根据 `package-lock.json` 重建。

