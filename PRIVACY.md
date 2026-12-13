# PickDen 隐私政策

生效版本：0.6.0 · 更新：2026-12-13

PickDen（猫窝）是 Pickcat 社区的浏览器增强扩展。原则：**配置与密钥只存在本机，不收集使用数据，不做用户画像、跨站追踪或广告。**

## 数据存在哪里

- 所有设置、通知记录、AI 密钥、搜索记录都保存在浏览器本机的 `chrome.storage.local`，不上传。
- 扩展只作用于 `pickcat.dao3.fun` 与 `cdsq.dao3.fun` 两个站点（联盟客户端另在 `pua.dao5.fun` 响应握手，见下）。

## 会向外发送的数据（完整清单）

| 去向 | 发送内容 | 触发条件 | 用途 |
|---|---|---|---|
| 用户自配的 AI 接口（如 DeepSeek 等，地址由用户填写） | 用户主动交给 AI 的帖子/回复文本 | AI 功能开启且用户逐次确认；内容预警为 Beta、默认关闭、开启前单独签字 | AI 总结/回复 |
| `api.github.com` / `raw.githubusercontent.com` / jsDelivr 镜像 | 无个人数据，仅请求公开版本信息 | 手动「检查更新」或开启自动更新后的定时检查 | 版本比对 |
| `github.com/Yu-pickcat/PickDen/releases/download/…` | 无个人数据，下载公开安装包 | 自动更新开启且发现新版 | 下载 zip 与 SHA256 校验文件到本机 |
| `pickcat.dao3.fun`（联盟心跳） | pluginId、版本号、随机 installToken（与扩展 ID 绑定，不含任何个人信息） | 每日至多一次 | 联盟安装量统计与兼容提示 |
| `pua.dao5.fun`（联盟商城） | 握手应答：pluginId、版本号、installToken、一次性 nonce | 仅当用户打开商城页且商城发起握手 | 显示安装状态 |

联盟客户端不读取页面内容、URL、Cookie、按键；检测结果只用于安装状态与兼容提示。

## 本地更新助手

自动更新默认关闭。开启后需用户自行运行随包的 `updater/install.cmd` 注册本机计划任务；助手只校验并解压官方签名校验（SHA256）通过的包，覆盖前自动备份。全过程不联网上传任何数据。

## 权限说明

- `storage`：本机保存设置与密钥
- `notifications`：新消息与更新提醒（可关）
- `alarms`：定时检查通知与更新
- `scripting`：在两个站点注入增强界面
- `downloads`：自动更新下载安装包（默认关闭）

## 联系

问题反馈：https://github.com/Yu-pickcat/PickDen/issues