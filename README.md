# 太空军校生 · 实时 3D 弹球

项目目录中运行 `npm run dev`，浏览器打开 `http://127.0.0.1:5173/`。需要 Node.js 18+，Three.js、规则引擎、贴图和音效都已放在项目内。日常运行不需要联网、安装 npm 包或重建素材。可通过 `PORT` 环境变量修改端口。

| 入口 | 渲染与规则 |
| --- | --- |
| `/` | 默认 Three.js 机台，使用内置 WASM 的碰撞、计分、任务和军衔系统。需要 WebGL。 |
| `/cadet-2d.html` | 经典 2D 显示，支持高清重绘层和用户本地数据导入。可点首页右上角的「经典 2D」进入。 |
| `/neon.html` | 独立的 NEON CIRCUIT，使用自己的简化物理引擎，操作和奖励不同。 |

## 下载与运行

在 [GitHub Releases](../../releases) 下载 `neon-pinball-3d-v1.0.0.zip`。先解压，再用 Node.js 18+ 在解压后的游戏目录运行：

```sh
npm start
```

打开 `http://127.0.0.1:5173/` 即可游玩，不需要执行 `npm install`。需要源码、完整制作素材或开发脚本时，克隆本仓库或下载 Release 的 `Source code` 压缩包。宣传成片（MP4）和封面、字幕等投稿素材（ZIP）在 Releases 中单独下载。

## 默认 3D 操作

- `Z` / `/` 控制左、右挡板。按住空格蓄力，松开发射。手机可同时按住两个挡板，松开一侧不影响另一侧。
- `F2` 或「新局」重开；`F3` 暂停/继续；`M` 或扬声器按钮切换静音，偏好保存在当前浏览器。
- `C` 或相机按钮依次切换竞技、沉浸、展示视角。在展示视角左右拖动机台可旋转观察。
- 默认竞技视角压低丝印反光、装饰灯和碰撞光晕，给钢球加细暗边；球的实际尺寸、高度和遮挡规则不变。沉浸和展示视角保留完整材质与灯效。
- 任务中心显示当前任务和动作提示。先打左边的金色靶选择任务，再把球送上左侧紫色坡道接受任务。缺燃料时优先通过绿色补给通道。竞技视角只标出当前目标：尚未落下的选任务靶、接受任务的坡道、补给入口，或任务期间由引擎闪烁的路线箭头。
- 右侧橙色通道通往台面下方，行进时由路灯指示；左侧高架下方也能行球，此时桥面会淡出。

## 3D 数据与渲染

- `src/classic.js` 仅在内嵌的 `classic.html?engine` 模式下把引擎画面上传当作帧边界。`src/flight-bridge.js` 在该边界只读采样引擎状态，不从球台截图猜坐标、不改引擎物理。输入仍由游戏处理。
- `src/flight-space.js` 统一引擎与 Three.js 坐标；`src/scene/flight-playfield.js`、`flight-lights.js`、`rog-hardware.js` 负责台面、活动机关、指示灯和机壳。`src/rog-table.js` 负责摄像机、输入和渲染。展示视角可以拖动旋转，机柜点阵屏与游戏计分同步。
- `flight-finishes.js` 将原创丝印、磨损与接触暗部对齐到台面，在钢球上采样附近台面色彩；`flight-lights.js` 用固定的两盏灯作短促的局部命中反馈。系统启用减少动态效果时保留机关动作，关闭额外闪光。
- `src/flight-events.js`、`flight-hud.js`、`flight-text.js` 和 `flight-sound.js` 用同一帧状态生成反馈。未识别的文字按原文显示。音频混合内置 CC0 样本与原创合成声，不改变经典 2D 和霓虹版音频。
- 适配器依赖 `vendor/cadet/REVISION` 记录的 wasm32 构建。升级时必须复核导出的内存布局、帧尺寸和模块校验值，再跑回归。运行时组件归属或关键参数不匹配会提示改用 2D，不会退回到猜测的姿态。

### 默认重制音效

- 挡板抬起时先是线圈动作、再是限位碰撞，回到原位时有更轻的回位声。两种声音都按挡板姿态触发，不代表击中钢球。碰撞柱有短促的橡胶撞击和弹簧回响。前 9 个落靶先响金属片，再响卡扣；其余 13 个固定靶只有敲击声。进洞和高架回落用下滑的空腔声，上坡则是上扬的滑音。
- `src/flight-voices.js` 在初始化时用短脉冲激发台板、限位块、金属片和弹簧的共振，预生成单声道音色。挡板、碰撞柱和两类靶各有三种细微变化。`src/flight-sound.js` 用命中前一帧的球速估计撞击轻重，调节碰撞柱、靶和弹射条的亮度与音量，不据此推断命中。
- 选中任务是一声短音，接受任务是两声确认，完成任务以和弦收尾。晋升只加尾奏。同帧先响机械声，任务提示随后接入；连撞收短旧尾音，但保留落靶卡扣。回位声不会截断击球声。`M` 控制整个混音。
- 内置 Open Cadet 的 WAV 是 CC0 替代音效，不是 XP 原声。仅 3D 重制模式在加载时把与新机械声重复的 7 个采样槽（104、105、12、49、5、17、131）换成等长静音，保留通道和奖励等引擎声音。磁盘文件、独立 2D 及用户载入的音频不变。

### 可选：本地 XP 音效

在 3D 首页点右上角「音效」→「选择 XP 音效文件」，从自备的 Windows XP 弹球目录一次选中 `SOUND*.WAV`。需选齐 41 个文件（含 `SOUND49D.WAV`），保留 11,025 Hz、8 位单声道 PCM 原格式。无需导入 `PINBALL.DAT`。XP 目录没有的 6 个 WAV 槽不拿替代音补齐。导入检查文件名和格式，不验证素材来源。

背景乐可任选一种，和 41 个音效一起选入：

- `PINBALL.MID`：由引擎内置的 GM SoundFont 演奏原曲。合成结果不保证和 XP 上听到的一样。
- `PINBALL.WAV`：自备的 **从曲首到下一轮曲首的纯配乐录音**，不是 XP 游戏目录自带的文件。可在 XP 上只开音乐、关游戏音效，录下系统输出，从曲首剪到下一轮曲首，导出为 16 位 PCM WAV（单声道或立体声、11,025–96,000 Hz、最长 3 分钟且不超过 32 MiB）。不要把含弹球声的整段游玩录音当配乐。两者都选时优先用录音，不叠播 MIDI；未选则没有背景乐。

导入会重开一局，保留 3D 台面、计分规则、视角和静音偏好。机械 WAV 保留原始字节，仍由规则引擎的声音编号触发，不加合成层、滚动底噪或自动压低。配乐录音按原声道、原响度循环，在浏览器输出时允许设备重采样。用球台实际的开局事件启动录音；按 `F3` 暂停或离开游戏页/应用时停曲，继续游戏或回到未暂停的球台时从曲首重播。`M` 是网页的总静音，不重置配乐进度。文件只在当前页面内存里，不上传、不缓存；点「本地」→「恢复重制音效」或刷新可恢复默认。

**本地 XP 模式按 WaveMix 默认格式混合机械声。** [默认格式及 `cmixit` 参考实现](https://github.com/k4zmu2a/SpaceCadetPinball/blob/WindowsClassic/SpaceCadetPinball/WaveMix.cpp)先在 11,025 Hz、8 位单声道下把同一时刻的样本相加，再统一把结果限制在 8 位范围，最后才转换到浏览器输出采样率；不是先重采样各路、每叠一声就削波。[原声道规则](https://github.com/k4zmu2a/SpaceCadetPinball/blob/WindowsClassic/SpaceCadetPinball/Sound.cpp#L150-L208)和[球台调用](https://github.com/k4zmu2a/SpaceCadetPinball/blob/WindowsClassic/SpaceCadetPinball/loader.cpp#L325-L331)仍是八路全忙时替换最早起播的一路。仅对 `vendor/cadet/REVISION` 对应、通过 SHA-256 校验的 WASM 在内存中接入音效事件；先接好 WaveMix 音频，再启动规则引擎，避免第一声开局音暂时用 SDL 播放。没有 AudioWorklet 或模块加载失败时，使用同一套 WaveMix 混音器预渲染短缓冲；单个音频事件不会各自交给 SDL，八声道替换、配置和末级滤波也保持一致。若无法建立任一 WaveMix 后端，再从开局起回退 SDL 八声道。默认重制音效及经典 2D 不变。

**机械声混完后才转换输出采样率。** [微软文档](https://learn.microsoft.com/windows-hardware/drivers/audio/directsound-hardware-acceleration-and-src-sliders)说明 `waveOut` 不受 DirectSound 质量滑块影响，使用最高质量的采样率转换。本地 XP 的 AudioWorklet 参考[公开的 XP 输出测量参数](https://github.com/wine-mirror/wine/blob/wine-10.0/dlls/dsound/make_fir)，用加高斯窗的 sinc 滤波器近似这一阶段，减轻原来线性插值造成的高频衰减和镜像杂音。滤波器以目标时刻为中心，跨音频块保留相位；采样率相同时直接输出。AudioWorklet 与预渲染缓冲共用这一级滤波；它不处理背景乐，也不改变配置指定的逐路整数插值。

若要匹配某台 XP 机器的机械声混音格式，可在选择 41 个 WAV 时一并选入这台机器的 `WAVEMIX.INF`。没有对应设备条目时用默认格式；存在 `[WinNT:设备名]` 的格式覆盖时，可在导入窗口选择该机对应的节。浏览器不探测旧机器的声卡或注册表。22,050 和 44,100 Hz 的配置按 WaveMix 的 8 位整数插值逐路转换，再相加并统一削波；双声道会把原来的单声道机械声复制到左右，不额外声像定位。无法使用 AudioWorklet 时，预渲染缓冲仍使用该设备配置及同一混音流程；仅 WaveMix 两种后端都不可用时，SDL 应急路径才不套用该格式。

本地混音也模拟 WaveMix 提交给声卡的音频块：默认 `Remix=1` 从播放位置重混还没播出的块；若选中的 XP 配置为 `Remix=2`，已排队的声音保留，新音效从队尾开始。`WaveBlocks` 设置排队块数，`[default]` 的 `WaveBlockLen` 设置块长（字节）；实际延迟随配置和当时排队情况变化。声道不随波形结束立即空闲，而在模拟播放完成通知后按原音效身份回收。两种 WaveMix 路径都模拟窗口激活：切出游戏时停止提交音频，切回后从保存的位置重建音频块；切出期间新触发的音效不会在回来后补播。`F3` 暂停不关闭机械声设备。

若 XP 配置明确指定 `GoodWavePos=0`，本地混音会按 WaveMix 用毫秒时钟估算播放位置，并向下对齐到 8 字节（单声道 8 帧、双声道 4 帧）。重混、播放结束判断和切出时保存的位置都用这个估算；没指定时使用浏览器混音器的虚拟设备游标，不猜测 XP 声卡的能力。

这不是完整的 WinMM 播放设备仿真。实际声卡缓冲、XP 定时器抖动、定期清理和消息分发延迟仍未对齐；末级滤波是基于测量的近似，不代表某台 XP 机器的逐样本录音。最后仍需用关闭配乐的 XP 实机或虚拟机录音 A/B，尤其检查快速连撞的起音、尾音和提示音叠加。

#### 验证是否和 XP 听起来一样

1. 在原版 XP 关闭音乐、保留游戏音效。3D 版导入同一套 `SOUND*.WAV` 和对应的 `WAVEMIX.INF`，这轮不选 `PINBALL.MID` / `PINBALL.WAV`。两边用同一录音路径、相同系统音量和电平，录成相同采样率、相同声道数的 16 位 PCM WAV；不要做归一化、自动增益或降噪。
2. 分开对录挡板抬起／回位、碰撞柱连撞、进洞叠加任务提示。每组前后留短暂静音。运行 `python scripts/compare-xp-captures.py xp.wav browser.wav`，检查起声、尾音与峰值／均方根响度，同时回听撞击音色、先后和抢占。脚本以首个音起声对齐；只有两段都记录了同样的输入标记，才能用 `--xp-trigger-ms` 和 `--browser-trigger-ms` 比输入到声音的延迟。若两边分出的音组不同，先剪到相同动作，不自动配对。
3. 再录纯配乐和配乐叠加碰撞的片段，对比乐器、循环接缝和相对响度。测试用音和机械声测量都不能替代这一步，也不能证明 XP 实机听感已一致。

### 可选：重建台面和原创美术

默认入口只读取已生成的数据与贴图。若修改内置 `public/cadet-restored.dat`，请按下列顺序重建。使用 Python 3.11；美术脚本需要 NumPy、Pillow 和 Windows 字体 Consolas Bold 与 Arial Narrow Bold Italic。

```powershell
python scripts/build-flight-table.py
python scripts/build-orbit-art.py
```

第一步生成 `public/flight-table.json`（碰撞轮廓、分层坡面、灯组与投影标定）。第二步按相同坐标生成 `public/flight-deck.webp`、`public/flight-relief.webp`（接触暗部、漆面磨损、网点纹理）和 `public/orbital-sky.webp`。原有 `scripts/build-rog-deck.py` 属于旧版贴图流程，不用于首页。

### 验证

```powershell
npm test                         # 独立物理、WASM 版本、几何、姿态、提示、事件
# 下列命令需要先在另一终端运行 npm run dev，并安装 Python Playwright 和 Chromium
npm run test:3d                   # 真实渲染、发球、挡板、镜头、音频、触控、布局及 2D 入口
npm run test:art                  # 坡面与钢球高度、碰撞反馈、减少动态效果、点阵计分和近景截图
npm run test:focus                # 竞技视角球体、桥面可见性、任务指引与切回其他视角
npm run test:sound                # 另需 NumPy；用离线音频上下文验证混音并导出试听
npm run test:xp                   # 本地 WAV/MIDI、XP 配置的 PCM 波形、满载混音 A/B、录音、静音与恢复
npm run test:live                 # 默认 60 秒，使用普通发球和挡板输入抽查引擎
npm run test:live -- 240 --round  # 不打挡板，要求实际走完三球、结束、新局
npm run test:live -- 480 --route  # 要求实际经过坡面和高架并接受任务，路线有随机性
python scripts/check-cadet-motion.py  # 独立 2D 动态姿态检查
```

`test:sound` 在 44.1 和 48 kHz 下检查起音、挡板回位、轻重与音色变化、两类靶的卡扣差异、连撞、进洞与坡道的滑音方向、任务优先级、背景音恢复及峰值。导出的 `artifacts/flight-sound-preview.wav` 前半段依次为挡板、碰撞柱、落靶、进洞、任务完成；4.4 秒后是模拟连撞。这是合成层试听，不是实战录音或主观听辨测试。

`test:xp` 默认使用生成的测试音和配乐，不需要原版资源。它在浏览器总输出上检查 AudioWorklet 和预渲染后端的 4,410 Hz 电平及 6,615 Hz 镜像、初始化后的首声、连撞、队列、设备配置及切换恢复；`npm test` 还验证脉冲峰值到达时刻、同采样率直通与跨块连续性，并用模拟音频时钟覆盖无 AudioWorklet 的预渲染回退：首声、同帧碰撞、缓冲替换连续性、后续命中、自启动恢复和设备停用。另设 `$env:FLIGHT_XP_WAVS` 指向自备文件目录，包含 41 个 WAV 并可加 `PINBALL.MID`，可验证原始字节进入引擎及背景乐、机械声实际输出。测试不会导出或复制素材到项目。

自定义端口时，为测试另设 `$env:FLIGHT_URL='http://127.0.0.1:5187'`。浏览器截图保存在 `artifacts/`。`test:3d` 还把独立构造的状态帧传给渲染器，检查桥上下层、地下通道、晋升和结算等显示，不向 WASM 写入测试状态。`test:focus` 也仅在渲染层切换测试状态，并输出竞技视角的桌面和手机截图。`test:live` 不启动 Three.js，以免软件渲染拖慢采样；`planes` 是实际斜坡采样数，为零时没有测量到坡面误差。长测可能需要增加时长，未经过的路线不能视为验证通过。

## 经典 2D 与资源许可

经典默认键位同样是 `Z`、`/`、空格和 `F2`。如持有自己的数据，点「载入原版文件」并选择 `PINBALL.DAT`、`FONT.DAT` 和 `SOUND*.WAV`。所选文件只进页面内存，不上传；刷新顶层页面后恢复默认数据。自带 DAT 不套用默认高清图层，也不会替换 3D 机台的标定数据。

默认 2D 使用 Open Cadet 重绘数据 `public/cadet-restored.dat` 和 2400×1664 高清层。可在显示菜单切换。钢球、挡板和碰撞柱跟随引擎精灵姿态，运动与计分由引擎处理。重建顺序为 `python scripts/redraw-cadet.py`、`python scripts/build-cadet-hd.py`，需 Windows 和 Pillow。

引擎来自 [alula/SpaceCadetPinball](https://github.com/alula/SpaceCadetPinball) 的 gh-pages 构建，许可证见 `vendor/cadet/LICENSE`。项目替换了生成的 JS 中的数据包加载步骤，未修改 WASM。数据与采样来自 [Open Cadet](https://github.com/andrewnakas/open-cadet)，声明和许可见 `vendor/cadet/assets/NOTICE.md` 和 `CC0-LICENSE.txt`。Three.js 许可见 `vendor/three/LICENSE`。

## NEON CIRCUIT · 独立霓虹版

参考用户提供的 ROG 电竞弹球壁纸制作的可游玩三维弹球。球台、挡板、碰撞柱、RGB 风扇与霓虹轨道由 Three.js 实时渲染；弹球使用独立二维物理模拟驱动三维画面。

- `A` / `←` 控制左挡板，`D` / `→` 控制右挡板。空格蓄力，松开发射。手机可使用底部触控按钮。`C` 切换视角，`M` 开关声音。
- 每局三颗球，碰撞柱、弹射器和轨道可得分；达到 2000 分后提高倍率。最高分保存在当前浏览器。
- 六个目标开关每个奖励 200 分，同侧集齐三个额外奖励 1000 分；命中双侧高架坡道奖励 750 分，支持连续进坡计数。
- `src/main.js` 负责渲染、音效、交互，`src/physics.js` 负责碰撞、计分和回合。`src/scene/playfield-details.js` 与 `cabinet-details.js` 提供坡道、悬空导线、机关、机身、风扇和机器人等细节。`public/playfield-photo.png` 和 `public/arcade-backdrop.jpg` 为参考图提取的台面细节和环境光背景。页面及样式为 `neon.html` 和 `src/style.css`。

## B 站宣传片与发布素材

成片及投稿素材在 GitHub Releases 单独提供；本地导出到 `promo/release/`：38.5 秒、1920×1080、30 fps 的 H.264/AAC MP4；1146×717 PNG 封面；16:9 JPG 预览图；SRT 字幕；标题、简介及标签文案；以及媒体技术规格。视频中的 3D 球台镜头由项目渲染器逐帧播放已验证的真实 WASM 对局状态，配合项目原生合成音效与原创合成配乐，不是对 UI 截图做动画。

工作目录 `promo/work/` 保留对局轨迹、音色库和混音母带，供复核和再次导出。Windows 上可用 `python promo/record.py --encode` 完整重渲染；本机需安装 Python Playwright、Chromium、FFmpeg/FFprobe，并具备可用的 Chromium WebCodecs H.264 编码器与 GPU。`--frames 60 --start-frame 435` 可只预览指定章节片段。发布前请在 B 站上传 SRT 并按个人账号补充分区等投稿字段；项目为独立、非官方作品。
