# Everfall MMO RPG

Everfall 是一款可在浏览器中直接游玩的 3D 多人动作角色扮演游戏。本版本包含权威服务器、完整玩家界面、三种职业、十个区域、战斗与成长、物品和商店、社交系统、角色外观、排行榜、世界状态持久化以及本地管理后台。

![image1](image1.png)

## 最快开始游戏

运行要求：

- Windows 10/11、macOS 或 Linux
- Node.js 20 或更高版本
- 支持 WebGL 的现代浏览器

Windows 启动步骤：

1. 解压 ZIP 到本地目录，建议使用简短英文路径。
2. 双击 `START_EVERFALL.cmd`。
3. 浏览器会自动打开 `http://127.0.0.1:8080`。
4. 游戏期间保持服务器窗口开启。
5. 在服务器窗口按 `Ctrl+C`，游戏会保存数据并安全退出。

精简运行包已经包含编译后的服务端、浏览器前端、模型、贴图、音频和 WebSocket 运行库，不需要执行 `npm install` 或重新构建。

## 游戏内容

- 三种职业：先锋、寻路者、秘法师
- 十个拥有独立背景、灯光与场景配置的区域
- 普通攻击、职业技能、投射物、受击、死亡和复活
- 怪物仇恨、追击、攻击、掉落和重生
- 金币、药水、解毒剂、口粮与遗物水晶
- 背包、装备、品质、属性、购买、出售和商人系统
- 等级、经验、生命、法力、移动速度与攻击成长
- 圣坛、传送门、区域结界和回合进度
- 世界聊天、好友申请、好友面板和好友私信
- 实时排名、历史排名与世界状态同步
- 独立角色外观面板、模型预览与职业专属颜色遮罩
- 玩家之间及玩家与世界对象之间的碰撞
- 自动保存、账号会话恢复和断线处理
- 本地管理员页面、公告、禁言、封禁、审计和数据重置

![image2](image2.png)

## 操作快捷键

| 按键 | 功能 |
| --- | --- |
| `W A S D` / 方向键 | 移动角色 |
| `Shift` | 冲刺 |
| 鼠标左键 / `Space` | 朝鼠标方向普通攻击 |
| `Q` | 使用职业技能 |
| `E` | 与圣坛、商人或传送点互动；靠近玩家时申请好友 |
| `1` | 使用治疗药水 |
| `2` | 使用解毒剂 |
| `3` | 使用远行口粮 |
| `I` | 打开或关闭背包 |
| `P` | 打开或关闭角色属性 |
| `O` | 打开或关闭角色外观 |
| `C` | 打开或关闭私信窗口 |
| `F` | 打开或关闭好友面板 |
| `L` | 打开或关闭区域图鉴 |
| `Enter` | 打开世界聊天；再次按下发送消息 |
| `H` | 打开快捷键帮助 |
| `Esc` | 关闭当前面板 |

![image3](image3.png)

## 角色外观

按 `O` 打开角色外观面板，可以实时预览并选择模型颜色。颜色只有按下“确认颜色”后才会同步给服务器和其他玩家；“恢复默认颜色”可以清除自定义配色。

职业变色范围：

- 先锋：头盔、胸甲、护肩、臂甲、手甲和腿甲的灰色盔甲色族
- 寻路者：蓝色披风与围巾
- 秘法师：保持现有主要服装配色规则

皮肤、头发、武器、皮带和其他职业特色颜色不会被整体覆盖。

![image5](image5.png)

## 多人游戏与数据保存

默认服务器只监听 `127.0.0.1`。在同一台电脑打开多个浏览器标签页，并使用不同账号登录，即可测试本地多人、共享怪物、掉落、聊天和社交功能。

运行数据保存在启动目录的 `data/` 中，主要包括：

- 会员账号与登录会话
- 角色等级、物品、装备和位置
- 世界守护与区域进度
- 回合与排行榜状态
- 管理员操作和审计记录
- `playable-server.log` 运行日志

请不要在服务器运行时手动修改这些 JSON 文件。需要备份时，应先使用 `Ctrl+C` 安全关闭服务器，再复制整个 `data/` 目录。

## 管理员页面

管理员页面默认关闭。启动前设置管理员令牌后，可访问：

```text
http://127.0.0.1:8080/admin
```

PowerShell 示例：

```powershell
$env:PLAYABLE_ADMIN_TOKEN = "replace-with-a-long-random-secret"
node scripts/playable-launcher.mjs
```

管理员接口只允许本机模式使用。不要把管理员令牌写入仓库、截图、聊天记录或公开脚本。

![image4](image4.png)

## 局域网运行与安全

默认本机监听可以避免账号密码和会话令牌在局域网中明文传输。如果确实需要局域网联机，可在受信任网络中设置：

```powershell
$env:PLAYABLE_HOST = "0.0.0.0"
node scripts/playable-launcher.mjs
```

不要把游戏端口直接暴露到互联网或不可信 Wi-Fi。公开部署必须使用 HTTPS/WSS 反向代理、TLS、访问控制和安全的管理员密钥管理。

## 从源码运行

源码开发环境需要 Node.js 20+：

```bash
npm ci
npm run build
npm run play:launch
```

Windows 完整源码安装包也可以使用：

```text
01_INSTALL.cmd
02_INSTALL_CHINA_MIRROR.cmd
03_PLAY_EVERFALL.cmd
```

`02_INSTALL_CHINA_MIRROR.cmd` 只是在安装依赖时使用 npmmirror 镜像；最终精简运行包已经内置运行依赖，不需要执行该安装脚本。

## 测试与发布门

常用验证命令：

```bash
npm test
npm run test:playable
npm run gate:playable
```

- `npm test`：运行全部单元测试
- `npm run test:playable`：重新构建并运行双客户端联机冒烟测试
- `npm run gate:playable`：依次执行完整单元测试和可玩版联机发布门
```
## 精简运行包内容

运行包只包含：

- `dist/bin/playable-server.js`
- 服务端必需的 `dist/playable/*.js`
- `public/playable/` 浏览器游戏与实际引用资源
- `public/admin/` 管理端成品
- `scripts/playable-launcher.mjs` 及启动策略
- `node_modules/ws/` WebSocket 运行库
- Windows/macOS/Linux 启动文件
- 包版本、文件哈希清单与必要第三方许可证

运行包不包含：

- TypeScript 源码和测试代码
- Vitest、TypeScript、esbuild 等开发工具
- Source Map、中间构建文件和缓存
- 策划、指导、设计和开发过程文档
- 日志、账号、角色存档和临时验证数据
- QUIC 集群、WAN 测试和生产认证组件

## 项目结构

```text
src/playable/                 权威游戏服务器、账号、物品和世界模拟
src/playable-client/          Three.js 浏览器客户端源码
src/bin/playable-server.ts    可玩服务器入口
public/playable/              浏览器游戏成品与运行资源
public/admin/                 本地管理员界面
scripts/playable-launcher.mjs 游戏启动器和自动恢复
scripts/playable-smoke.mjs    可玩版联机冒烟测试
tests/                        单元与回归测试
data/                         本地运行数据（不会进入运行包）
release-distribution/         最终精简运行包
```

## 技术栈与资源许可

- Node.js 20+
- TypeScript
- Three.js
- WebSocket (`ws`)
- HTML、CSS 和浏览器 WebGL

角色与动画使用 KayKit CC0 资源，怪物和场景物件使用 Quaternius CC0 资源。第三方运行资源的许可证文件保留在对应资源目录中。

## 项目边界

Everfall MMO RPG 是完整可运行的多人游戏垂直切片，但不宣称已经具备商业 MMO 的全球部署规模、数百小时内容或公网安全运维能力。仓库中的 QUIC、跨区域和发布认证代码属于后续生产基础设施；本地可玩版默认使用 HTTP/WebSocket，适合单机、本机多标签页或受控开发环境。
