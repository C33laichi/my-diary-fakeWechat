# 我的日记

[![Docker 镜像](https://github.com/C33laichi/my-diary-fakeWechat/actions/workflows/docker.yml/badge.svg)](https://github.com/C33laichi/my-diary-fakeWechat/actions/workflows/docker.yml)

一个仿微信朋友圈效果的本地私人日记应用。数据只存在你自己的设备上，不上传任何服务器。

也可以打包成 Android / iOS (release目前只有安卓安装包)安装包使用（见 [`mobile/`](mobile/)）。

---

## 界面预览

<table>
<tr>
<td align="center"><img src="docs/screenshots/timeline.jpg" width="190" alt="时间线"><br><sub>时间线 · 朋友圈式信息流</sub></td>
<td align="center"><img src="docs/screenshots/location-timeline.jpg" width="190" alt="日记位置"><br><sub>日记位置 · 📍 地点随行显示</sub></td>
<td align="center"><img src="docs/screenshots/nine-grid.jpg" width="190" alt="九宫格"><br><sub>九宫格配图</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/fold-more.jpg" width="190" alt="折叠"><br><sub>正文超 6 行折叠，点「更多」展开</sub></td>
<td align="center"><img src="docs/screenshots/photo-viewer.jpg" width="190" alt="大图查看器"><br><sub>大图查看器 · 双指缩放</sub></td>
<td align="center"><img src="docs/screenshots/gallery.jpg" width="190" alt="相册"><br><sub>相册 · 按月汇总</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/cover-custom.jpg" width="190" alt="启动封面"><br><sub>启动封面 · 可自定义背景图</sub></td>
<td align="center"><img src="docs/screenshots/dark-mode.jpg" width="190" alt="深色模式"><br><sub>深色模式</sub></td>
<td align="center"><img src="docs/screenshots/settings-dark.png" width="190" alt="我的"><br><sub>我的 · 密码可选 / 备份 / 深色模式</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/stats-heatmap.png" width="190" alt="写作热力图"><br><sub>统计 · 年度写作热力图</sub></td>
<td align="center"><img src="docs/screenshots/stats-rhythm.png" width="190" alt="写作时段"><br><sub>统计 · 一天与一周的写作时段</sub></td>
<td align="center"><img src="docs/screenshots/stats-bills.png" width="190" alt="统计·记账"><br><sub>统计 · 记账段</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/bills-edit.jpg" width="190" alt="记一笔"><br><sub>记一笔 · 数字键盘，不弹系统键盘</sub></td>
<td align="center"><img src="docs/screenshots/bills-date.jpg" width="190" alt="记在哪天"><br><sub>记在哪天 · 年月日滚轮</sub></td>
<td align="center"><img src="docs/screenshots/bills-list.jpg" width="190" alt="记账"><br><sub>账单 · 本月合计与按天明细</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/pin-bar.jpg" width="190" alt="置顶"><br><sub>置顶 · 筛选条上方一条横框</sub></td>
<td align="center"><img src="docs/screenshots/pin-list.jpg" width="190" alt="置顶名录"><br><sub>点开就是那几篇 · 带日期</sub></td>
<td align="center"><img src="docs/screenshots/pin-menu.jpg" width="190" alt="取消置顶"><br><sub>同一份菜单 · 编辑 / 取消置顶</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/mood-composer.jpg" width="190" alt="心情"><br><sub>写的时候顺手点一个表情</sub></td>
<td align="center"><img src="docs/screenshots/mood-timeline.jpg" width="190" alt="时间线心情"><br><sub>时间线上昵称后面带一枚</sub></td>
<td align="center"><img src="docs/screenshots/stats-mood.png" width="190" alt="心情统计"><br><sub>统计 · 30 天色带与五档分布</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/draft-bar.jpg" width="190" alt="草稿"><br><sub>写一半退出，草稿替你留着</sub></td>
<td align="center"><img src="docs/screenshots/backup-remind.jpg" width="190" alt="备份提醒"><br><sub>久没备份，时间线顶上提一句</sub></td>
<td align="center"><img src="docs/screenshots/theme-switch.jpg" width="190" alt="换主题"><br><sub>换主题 · 从指尖铺开</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/calendar.jpg" width="190" alt="按月历筛"><br><sub>按日期筛 · 点开一张月历</sub></td>
<td align="center"><img src="docs/screenshots/calendar-picked.jpg" width="190" alt="筛到某天"><br><sub>点某天 · 就只剩那一天</sub></td>
</tr>
</table>

<p align="center">
<img src="docs/screenshots/landscape.png" width="460" alt="手机横屏"><br>
<sub>手机横屏适配</sub>
</p>

<p align="center">
<img src="docs/screenshots/desktop-1280.png" width="460" alt="桌面版"><br>
<sub>桌面版 · 左侧导航 + 磁贴 + 最近记录</sub>
</p>

## 为什么是单文件

- **不用装任何东西**：下载 `index.html`，双击，浏览器里就能写。
- **没有供应链**：页面里 **0 处外部链接**（无 CDN、无字体、无统计脚本）。
  断网可用，也不会因为某个 CDN 挂掉而变白屏。
- **数据在你自己手里**：文字与图片都存在浏览器本地（IndexedDB，不可用时自动降级到
  localStorage 再到内存）。没有账号、没有云端、没有遥测。
- **好归档**：一个文件就是整个应用，拷到 U 盘、发给自己、几年后再打开都还能用。

## 功能

<!-- 用 HTML 表格而不是 markdown 表格：markdown 的自动列宽会把「功能」列压到
     一字宽（说明列太长，CJK 每个字都是断行点），功能名被竖成一列。 -->

<table>
  <thead><tr><th align="left">功能</th><th align="left">说明</th></tr></thead>
  <tbody>
  <tr><td nowrap style="white-space:nowrap">时间线</td><td>朋友圈式信息流；正文超过 6 行折叠，点「更多」展开（行数按<b>真实视觉行数</b>计算）。每换一天铺一条日期行，右边顺手标出这一天花了多少</td></tr>
  <tr><td nowrap style="white-space:nowrap">年月日筛选</td><td>时间线与相册顶部可<b>逐级下钻：年 → 月 → 日</b>，只列出有记录的日期；没有分支的层级自动省略（只有一年就不摆年份行、某年只有一个月就直接给日期），两个页面各记一份筛选</td></tr>
  <tr><td nowrap style="white-space:nowrap">置顶</td><td>时间筛选条上方多一条「📌 置顶 · N 篇」的横框，<b>收起就一行</b>，点开才摊成几行条目，一眼看出置顶了几篇。点条目看全文，点「⋯」编辑或取消置顶。置顶只记 id，所以改日记时条目跟着变、位置和日期都不动；筛选到某月时整条自动隐藏，那篇回到它本来的日期位置</td></tr>
  <tr><td nowrap style="white-space:nowrap">发日记</td><td>最多 9 张配图，图片自动压缩（最长边 1600px、JPEG 质量 0.82）后入库</td></tr>
  <tr><td nowrap style="white-space:nowrap">心情</td><td>写日记时从五档里点一个表情：很好 / 不错 / 一般 / 低落 / 糟糕，<b>再点一下取消</b>，不选也能正常发表。时间线上昵称后面挂一枚，统计页多出一段：近 30 天的色带 + 五档分布。纯本地记录，不联网</td></tr>
  <tr><td nowrap style="white-space:nowrap">日记位置</td><td>写日记时可定位当前位置：原生 Geolocation 插件取经纬度，再在线反查地名；支持<b>高德 / 腾讯 / 百度</b>三家可选（在「我的」里填自己的 Key），也可手动填写。定位或反查失败不阻断发表，地点随 JSON / 纯文本 / Markdown 备份一起导出，导入时原样恢复</td></tr>
  <tr><td nowrap style="white-space:nowrap">启动封面</td><td>可给启动封面单独设一张背景图（不与首页封面联动）；遮罩渐变层、标题文字层可分别单独关闭</td></tr>
  <tr><td nowrap style="white-space:nowrap">拍照</td><td>App 内可直接调用相机，照片<b>同时写入手机系统相册</b></td></tr>
  <tr><td nowrap style="white-space:nowrap">语音日记</td><td>可在日记里录一段语音（最多 3 段、每段 5 分钟），时间线上直接点播、拖进度。<b>录音只存本机</b>；导出备份时可选是否打包语音（默认不打包，避免备份文件暴涨）</td></tr>
  <tr><td nowrap style="white-space:nowrap">看大图</td><td>双指捏合 / 滚轮 / 双击缩放；不仅能放大（至 6x），还能<b>缩小到 0.25x</b> 看长图全景，倍数实时显示；放大后可拖动平移，多图可左右滑动翻页</td></tr>
  <tr><td nowrap style="white-space:nowrap">相册</td><td>全部图片按月份汇总</td></tr>
  <tr><td nowrap style="white-space:nowrap">搜索</td><td>按文字内容搜索日记</td></tr>
  <tr><td nowrap style="white-space:nowrap">统计</td><td>分「概况 / 节奏 / 内容 / 记账」四段：<b>年度写作热力图</b>（可按年份回看，颜色深浅 = 当天字数）、<b>近 12 个月月度字数</b>柱状图、<b>近 6 个月每篇字数走势</b>、<b>写作时段</b>（一天 24 小时 / 一周七天）、<b>句式习惯</b>（每 100 字逗号密度 → 短句流 / 行文平实 / 长句流）；最后一段是记账：本月支出 / 笔数 / 日均，加上<b>本月每天的支出柱状图</b>、花得最多的一天、最大一笔、一共记了几天。明细互相能推导的存量项已合并，全部只在本机计算，样本不足时如实显示，不硬下结论</td></tr>
  <tr><td nowrap style="white-space:nowrap">记账</td><td>首页「记一笔」，选分类、敲金额就完事，<b>系统键盘不会弹出来</b>；10 个手绘线性分类（吃、行、买、日用、娱乐、医疗、学习、住、人情、其他），备注可填可不填。想补记前几天的账，点日期改成那一天就行，<b>未来的日子选不了</b>。账单页一眼看完本月花了多少、几笔、日均多少、钱都花在哪类，下面按天列出每一笔；统计页也多出一段，把本月的日子画成柱状图，点一根就知道那天花了多少</td></tr>
  <tr><td nowrap style="white-space:nowrap">密码锁</td><td>可选的 6 位 PIN；离开后自动上锁</td></tr>
  <tr><td nowrap style="white-space:nowrap">草稿</td><td>写的时候一直在存：停手约 1 秒就落盘，正文、位置、心情、已选的图和语音都在。写到一半退出会问「先存成草稿？」，下次进发布页自动接上；发出去之后草稿自动清掉。改旧日记不留草稿，免得把没想好的改动当正文存回去</td></tr>
  <tr><td nowrap style="white-space:nowrap">备份提醒</td><td>超过 7 天没导出过备份，时间线上方提一句「N 天没备份了，手机丢了找不回」，点「去备份」直接跳到导出并高亮。<b>点了 × 就歇三天</b>，导出成功后自动消失，一篇日记都没有时不催</td></tr>
  <tr><td nowrap style="white-space:nowrap">深色模式</td><td>跟随设置切换，App 内状态栏也会跟着变；换的时候<b>从你手指点的位置铺开一个圆</b>把新主题带出来，不硬切（老 WebView 退成整屏颜色渐变，系统开了「减弱动态效果」就直接切）</td></tr>
  <tr><td nowrap style="white-space:nowrap">备份</td><td>导出 / 导入 JSON（含图片与账目，可原样恢复）、<b>加密 JSON</b>（<code>.dbak</code>，PBKDF2-SHA256 派生 + AES-GCM，需另设口令）、纯文本、Markdown；手机上导出走<b>系统分享面板</b>，可直接存网盘 / 发给自己。以前导出的备份照样能导回来，不会因为现在多了账目而失败</td></tr>
  <tr><td nowrap style="white-space:nowrap">响应式</td><td>手机底部标签栏 → 平板居中单列 → 桌面左侧导航栏；<b>手机横屏单独适配</b></td></tr>
  </tbody>
</table>

## 使用

**网页版（单文件）** —— 下载 [`index.html`](index.html)，双击用浏览器打开即可。

不需要联网、不需要装任何东西，数据也只存在本机。可以离线使用，也可以丢到任何静态托管
（对象存储、自家服务器）上自己部署。

> **小技巧**：Chrome / Edge 打开后可以「安装为应用」（地址栏右侧的安装图标），
> 得到一个独立窗口的桌面 App，和原生应用几乎一样。手机上用浏览器打开后
> 「添加到主屏幕」也有类似效果。

想装成手机 App 的话，可以自己打包 —— 见下面的「打包成手机安装包」。

## 打包成手机安装包

需要 Node.js >= 22。详细步骤（含 Android SDK 一次性准备、iOS 出包路线、
常见报错对照）见 **[`mobile/README.md`](mobile/README.md)**。

```bash
cd mobile
npm install          # 首次必须执行（依赖里有原生插件）
npm run apk:debug    # 生成调试包
npm run apk:release  # 生成正式包（首次会自动生成签名证书）
```

产物在 `mobile/android/app/build/outputs/apk/`。

不想敲命令的话，**直接双击** `mobile/build-apk-menu.bat` —— 它会先强制同步三处
`index.html` 副本并逐字节校验，再让你选 Debug 还是 Release，最后把产物路径和大小报出来。
（`mobile/build-apk.bat` 是更早的简化版，只出 Debug 包。）

> ⚠️ **签名证书请自己备份**：`npm run apk:release` 首次会生成
> `mobile/android/diary-release.keystore` 与 `keystore.properties`（含明文密码）。
> 这两个文件已被 `.gitignore` 排除，**永远不要提交**；同时请务必备份到别处 ——
> 以后给同一个包名发更新必须用同一份证书，丢了就再也覆盖安装不上。

## Docker 部署

想让它跑在一台服务器上、手机连同一个 Wi-Fi 就能写，两条命令：

```bash
docker build -t my-diary .
docker run -d --name diary -p 8080:80 my-diary
```

然后浏览器打开 `http://<这台机器的 IP>:8080`。

不想克隆仓库的话，也可以直接拉现成的镜像：

```bash
docker run -d --name diary -p 8080:80 ghcr.io/c33laichi/my-diary-fakewechat:latest
```

> ⚠️ **容器只是个发页面的，不存日记。**
> 日记仍然写在**访问它的那个浏览器**里（IndexedDB）。
> 换台手机打开，看到的是一份全新的空日记 —— 数据不会同步，容器里也翻不出来。
> 要搬家请用应用内的「导出备份 → 导入备份」。

### 镜像是怎么来的

根目录的 [`Dockerfile`](Dockerfile) 只干一件事：把 `index.html` 丢进 `nginx:alpine` 的站点目录。
推送到 `main` 后，[`.github/workflows/docker.yml`](.github/workflows/docker.yml) 自动构建并推到 `ghcr.io`，
构建完还会真的起一个容器、`curl` 把页面拉下来确认是本项目文件，才算过。

（镜像名只允许小写，所以 workflow 里先用 `${GITHUB_REPOSITORY,,}` 把仓库名转成小写再拼地址。）

## 数据与隐私

- 所有数据保存在浏览器 / App 的本地存储中，**没有云端同步**。
- 日记文字与图片都不会离开设备；「统计」也只在本机计算。
- 换设备前请先在应用内**导出备份**（JSON 含图片），再到新设备**导入备份**。
- 忘记 PIN 无法找回（本地哈希存储），只能清空数据重来 —— 所以请定期导出备份。
- 备份文件默认是**明文**的（正文与图片都在里面）。存在自己设备上没问题，
  但要传到网盘 / 发给自己，请选「JSON 备份（加密）」并另设一条口令 ——
  加密后文件被谁拿到都只是乱码。**口令不会被保存，忘了这份备份就再也解不开。**
- **语音默认不进备份**：导出时可在确认框勾选「同时打包语音」，勾了才会把录音一起写进文件。
  勾选后备份会明显变大；另外 Chrome/Android 录出 `webm`、iOS 录出 `mp4`，
  **跨系统导入的语音有可能放不出来**，重要录音建议在原系统上留一份。

## 项目结构

```
index.html              # 网页版全部源码（唯一源文件，样式 + 结构 + 逻辑都在里面）
Dockerfile              # 网页版容器：nginx:alpine 托管 index.html
.github/workflows/      # CI：推 main 自动构建镜像并推到 ghcr.io
mobile/                 # Capacitor 移动端外壳（Android / iOS）
  sync.mjs              # 把 ../index.html 同步进 www/
  setup-android.mjs     # 一键配置 Android 环境并出包
  tools/preflight.mjs   # 打包前置静态体检
  android/  ios/        # 原生工程
_verify/                # 自动化验证脚本与界面截图
docs/screenshots/       # README 效果图（由 _verify/docs_shots.mjs 生成，别手工替换）
```

**注意**：`index.html` 是唯一源文件。`mobile/www/index.html` 与原生工程里的
`assets/public/index.html` 都是自动生成的副本，**不要手动改**（改了会被 `sync.mjs` 覆盖）。

## 自动化验证

项目里的功能都有对应的浏览器回归脚本，共 **718 项断言**，不需要真机：

```bash
cd _verify
node e2e_diary.mjs           # 464 项：网页版全量回归（含语音录制/备份链路，需先另开终端 node serve.cjs）
node verify_close_pin.mjs    #  89 项：密码锁的关闭 / 修改流程
node native_shell.mjs        #  43 项：注入假原生桥，验证返回键 / 原生导出 / 状态栏 / 相册多选
node verify_zoom_rotate.mjs  #  45 项：照片缩放（含缩小到 0.25x）/ 横屏适配 / 拍照回退
node file_boot.mjs           #  25 项：file:// 双击 + 存储降级
node verify_camera.mjs       #  20 项：拍照入草稿（注入假原生桥，跑真机才走的分支）
node verify_swipe.mjs        #  18 项：多图查看器的连续翻页（真实触摸事件）
node verify_fold.mjs         #  14 项：「更多 / 收起」的折叠判定
node docs_shots.mjs          # 非断言：重新生成 README 里的效果图（docs/screenshots）
```

`docs_shots.mjs` 会写入 40 多篇示例日记（跨半年、带渐变占位照片），再按各个屏幕状态
逐张截图 —— README 顶部那排效果图就是它出的，改了界面重跑一遍即可，不用再手工截。

这些脚本积累了几个**真实踩过的坑**，都写在了注释里（`overflow:hidden` 会让被平移的
轮播子树失去命中测试、`addImages` 曾不返回 Promise、折叠判定曾把逻辑行当视觉行……）。
改代码前建议先读一遍，改完跑一遍。

打完包想确认「装进 APK 的到底是不是这份 `index.html`」，用 `_verify/apk_peek.mjs`
把关：它不解压，直接读 zip 中央目录、把包内 `assets/public/index.html` 抽出来与仓库根
的源文件**逐字节比对**（沙箱里 `unzip` 会报 EBUSY，所以这里手写了解析）。

```bash
node _verify/apk_peek.mjs my-diary-v2.11-release.apk
# MATCH  ✅ APK 内的 index.html 与源文件逐字节一致
```

## 更新记录

### v2.16.0 · 按日期筛换成一张月历

- 时间线 / 相册顶上的日期筛选不再是一直往右划的一排标签，收成一行：日历图标 + 现在筛的是哪一段 + 一个下箭头
- 点开就是整月日历：有写过日记的日子打一个绿点，其余日子灰着点不动（点进去也只有一片空）；今天带一圈细线
- 点某一天，弹层自己收起，列表只剩那一天，顶上一行写成绿色的「2026年12月11日」，右边多一枚 ✕，点它就回到全部
- 左右两个箭头只在**有记录的月份**之间前后跳，不会滑进连续几个空月份；到头就置灰
- 跨度不止一年时，点中间的「2026年12月」展开年份，写清每一年有几篇，点了直接跳过去
- 底部两枚一键出口：「全部」和「只看这个月」；已经是这个状态的那枚会置灰，不会点了没反应
- 「只看这个月」指的是日历当前翻到的那一个月（可能是去年 11 月），不是"今天所在的月"
- 出过一篇新日记、或者把筛选指向的那一篇删了，筛选会自动让开，不会停在一个空日期上
- 相册是同一套入口，但只给**有图片的日期**打点，和时间线的筛选各存一份，互不串台
- 一行入口高 51px，比过去最多三行的标签省下小半屏

### v2.15.0 · 草稿、备份提醒、换主题

- 写日记写到一半退出，内容替你留着：正文、位置、心情、已选的图和语音都在，下次进来说一句「接着上次没写完的继续」就回来了
- 草稿是自动的，不用点保存：停手约 1 秒就存好，顶部一条细横条写着「草稿已自动保存 10:33」，旁边「清空」能把这份草稿连图一起删掉
- 返回时不再问「要丢弃吗」，改成「先存成草稿？」——默认就是把字留住，想丢才点丢掉
- 改旧日记不会留草稿，存的反而是新写的那篇；草稿发出去以后自动消失，不会长期占地方
- 很久没备份，时间线顶上会提一句：「10 天没备份了，手机丢了找不回」，右边一个「去备份」，点了直接跳到「导出备份」并闪一下
- 这条只是提醒，不挡手：点 × 就三天内不再念；导出成功后就不出现；一篇日记都没有时也不会催
- 「我的」里多一行「上次备份：3 天前」，不用猜自己上次什么时候备的
- 换深色 / 浅色时不再是硬切：从你手指点的那个开关位置铺开一个圆，把新主题带出来，约 0.3 秒收工
- 老一些的 WebView 没有这个能力，就退成整屏颜色渐变，同样是过渡而不是闪一下
- 系统开着「减弱动态效果」时直接切；扩散那 0.3 秒里连点第二下也不会被吃掉，会接着再切回来

### v2.14.0 · 检查更新

- 「设置与关于」里多了一行「最新版本」：当前版本、有没有新版，一眼看完
- 打开这个面板时自动查一次；有新版就直接写在那一行，底下换成「去下载 / 发布页」
- 「去下载」是把安装包交给系统浏览器下载，装的时候覆盖安装，日记、账本都不会动
- 每次打开 App 也会静默查一次，真有新版才在底部「我的」上挂一个小红点
- 红点是提醒不是装饰：点开面板看过就消；等发了更高的版本才会再亮
- 没网、被墙、请求太快被限流时不会弹窗打扰，就在那一行写清楚，点「检查更新」可重试
- 查到的结果会记 6 小时，同一天反复打开不会一直去请求

### v2.13.1 · 修三处「看着不对劲」

- 日期筛选点回「全年」，置顶那条横框会重新出现，不再凭空消失
- 日记全部删掉后，顶部不会挂着一条空的「置顶 · N 篇」
- 搜索结果、首页「查看全部」跳到被筛选挡住的日记时，会自己放开筛选并定位高亮，跳不动的情况没了；跳到的是一篇已置顶的日记，就展开顶上的置顶条并高亮那一行
- 点置顶横框展开／收起**不再卡一下**，整页重绘也快了一截（60 篇时最明显的两处从一百多毫秒降到几乎没有）

### v2.13 · 置顶

- 时间筛选条上方多了一条「📌 置顶 · N 篇」的横框，**收起时只占一行**，不挤时间流
- 点一下摊开成那几行条目，带日期，一眼看得出置顶了几篇；再点收起
- 点条目看全文，点「⋯」（或长按）出菜单，里面能编辑、能取消置顶
- 置顶**只记 id**，所以改一篇置顶的日记，条目当场跟着换字，位置和日期都不动，也不会变成新的一条
- 最多置顶 3 篇，满了会提示；日记删掉后那条置顶会自动消失
- 筛到某个月 / 某一天时整条隐藏，那篇回到它本来的日期位置上
- 置顶记在本机设置里，**不进备份**，换机导入后需要重新置顶一次

### v2.12 · 心情

- 写日记时能顺手点一个表情：很好 / 不错 / 一般 / 低落 / 糟糕，再点一下取消，不选也能正常发表
- 五个表情**眼睛和嘴都不一样**，缩到 16px 还认得出来
- 时间线上昵称后面挂一枚，按档位着色
- 统计页多出一段：近 30 天的色带（一格一天，点一下报当天心情）+ 五档各几篇、占多少
- 心情跟着备份一起走，导出再导入不会丢

### v2.11 · 记账

- 首页多了「记一笔」，选个分类、敲几下金额就记完，**系统键盘不会弹出来**
- 分类是 10 个手绘线性图标：吃、行、买、日用、娱乐、医疗、学习、住、人情、其他
- 想补记前几天的账，点日期滚到那一天就行，**未来的日子选不了**
- 账单页一眼看完：本月花了多少、几笔、日均多少、钱都花在哪几类，下面按天列出每一笔
- 时间线每换一天会顺手标出这天花了多少
- 统计页多出一段记账：本月每天的花销画成柱状图，点一根就知道那天花了多少；再往下一行是花得最多的一天、最大一笔、一共记了几天
- 账本和日记分开放，**清空日记不会把账本一起清掉**
- 以前导出的备份照样能导回来，不会因为现在多了账目而失败

## 许可

[MIT](LICENSE) —— 随便用、改、再分发，保留版权声明即可。
