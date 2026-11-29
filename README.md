# PickDen 猫窝 0.2.0

Pickcat 社区的三合一增强套件：把三套常用扩展合成**一个扩展、一个安装包、一个设置入口**，装一个就够。

## 合并内容

- **PickScribe 4.3.0.3** — 底座。阅读、发帖、回复、AI 优化、站内通知、右侧小组件、起始页浮层、搜索页等保持原版。
- **PICKCAT Plus 2.99.0 Beta 1** — 官方 main 最新版，包含站点外观、创作入口、工坊与 Plus 新版界面。
- **pickcat 通知 2.8.6** — 消息中心、未读角标与通知助手。

> **版本声明**：三套都取当前最新版本。PICKCAT Plus 的正式 Release 仍是 2.6.0，本版按最新版策略直接并入官方 main 的 **2.99.0 Beta 1**，即使它是 Beta 也采用。设置页、包内 README、CHANGELOG、安装说明和 Release 说明均已标注。

## 安装

1. 下载 [`PickDen-v0.2.0.zip`](https://github.com/Yu-pickcat/PickDen/releases/download/v0.2.0/PickDen-v0.2.0.zip) 并解压。
2. 打开 `chrome://extensions`，开启右上角「开发者模式」。
3. 点「加载已解压的扩展程序」，选择解压后的文件夹。
4. 刷新 Pickcat 页面。

> 版本号从 0.4.x 回到 0.2.0，Chrome 不会把它当成升级。装过旧版的，请先移除旧扩展，再加载这个版本。

## 升级

覆盖原文件夹后，在扩展页点一次「重新加载」，再刷新 Pickcat。三套原有 storage key 不变，旧配置继续可用。

## 设置

扩展图标右键 →「选项」，或在扩展详情页点「扩展程序选项」。所有开关都在同一页：

- **站内通知**：PickScribe 原有的通知
- **通知助手**：合并进来的 pickcat 通知
- **PICKCAT Plus**：站点外观、背景、指针、创作入口与工坊
- **起始页浮层、搜索页、AI 功能、开放接口**

两套通知可以只开一个，也可以同时开。

## 边界

除统一设置页和扩展弹窗之外，首页、信息流、帖子页、编辑器、浮层、通知、小组件等页面文件与单独安装三套原版时一致。不包含木鱼、液态玻璃、50 列超密信息流等自制改造。

## 数据与许可

配置只保存在本机 `chrome.storage`，不上传。项目继承底座 MIT 许可，第三方组件与来源见仓库中的许可与说明文件。

## 反馈

- 问题与建议：[GitHub Issues](https://github.com/Yu-pickcat/PickDen/issues)
- 发行版与更新日志：[Releases](https://github.com/Yu-pickcat/PickDen/releases)
