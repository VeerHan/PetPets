# PetPets · 摸摸小动物

**简体中文** · [English](README.en.md)

PetPets（摸摸小动物）是一款单机鸿蒙游戏，支持手机和平板横屏游玩。你可以抚摸动物，看毛发随手指移动，把卷起的尾巴轻轻捋直，或者掷骰子遇见下一只动物。装扮、场景和勋章进度保存在本机。

## 先在鸿蒙应用市场体验

《摸摸小动物》已上架鸿蒙应用市场。[下载体验](https://appgallery.huawei.com/app/detail?id=me.llm.catroom)

[![「摸摸小动物」在鸿蒙应用市场的详情页](docs/screenshots/appgallery.jpg)](https://appgallery.huawei.com/app/detail?id=me.llm.catroom)

## 玩法演示

[![抚摸大熊猫和老虎，掷骰子切换动物和场景](docs/media/gameplay.gif)](docs/media/gameplay.mp4)

[观看 18 秒完整录屏（MP4）](docs/media/gameplay.mp4)

## 怎么玩

- **抚摸和观察。** 用单指在动物身上滑动，观察腹背毛发的形变，以及尾巴被捋直、松手后回弯的过程。不同姿势还可能出现伸懒腰、动耳朵、伸爪或翻肚皮。
- **调整取景。** 双指捏合缩放，双指同向移动可平移。使用键盘时，先聚焦互动区域，再按住 **空格** 抚摸，按住 **T** 与尾巴互动。
- **遇见动物和换景。** 点骰子随机遇见九类动物，共有 28 种外观与姿势。打开「场景」，横滑卡片可从八个场景中选择。手动换景会保留当前动物。
- **换装和调节音效。** 在「装扮」中选择五种肤色和四种袖口，预览张手效果。碰到尾巴时，手会变成握尾姿势。点右上角扬声器可切换动物与界面音效。
- **收集勋章。** 抚摸、陪伴、探索不同场景和连续到访都能解锁勋章。勋章墙展示已获得勋章，点单枚勋章可看条件和进度。同一天对一只动物完成三次有效抚摸，记作一个陪伴日。

## 模拟器截图

| 互动首页 | 随机遇见 |
| --- | --- |
| ![PetPets 互动首页](docs/screenshots/home.webp) | ![掷骰子后遇见另一只动物](docs/screenshots/encounter.webp) |
| **手部装扮** | **场景选择** |
| ![手部预览、肤色和袖口选项](docs/screenshots/outfit.webp) | ![可横向滑动的场景卡片](docs/screenshots/habitats.webp) |
| **勋章墙** | **勋章详情** |
| ![已获得和待解锁的勋章](docs/screenshots/medals.webp) | ![勋章的解锁条件与进度](docs/screenshots/medal-detail.webp) |
| **勋章解锁** | **关于** |
| ![抚摸后解锁勋章的提示](docs/screenshots/award.webp) | ![关于面板显示已安装应用的版本](docs/screenshots/about.webp) |

[双指缩放](docs/screenshots/zoom.webp) · [静音状态](docs/screenshots/muted.webp) · [折叠屏展开布局](docs/screenshots/unfolded.webp)

## 构建和运行

1. 用已安装 HarmonyOS SDK 26 工具链的 DevEco Studio 打开工程根目录。工程最低兼容 HarmonyOS 6.1（API 23），目标 SDK 为 26。
2. 同步工程，选择现有手机或平板模拟器，用 `default` product 运行 `entry` 模块。使用 API 26 模拟器可复现截图所用的环境。

已配置 DevEco CLI 和 SDK 时，也可以在工程根目录构建无签名 HAP。

```sh
devecocli build --modules entry
```

默认产物位于 `entry/build/default/outputs/default/entry-default-unsigned.hap`。

仅预览 Web 层时，可从工程根目录启动本地服务，再打开 [localhost:8000](http://localhost:8000)。浏览器预览使用浏览器存储和音频。模拟器及真机运行 ArkWeb 桥接和原生音频实现。

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory entry/src/main/resources/rawfile/cat
```

### 需要自行配置的项目

| 用途 | 本地配置 |
| --- | --- |
| 构建或在模拟器运行 | 安装 DevEco Studio、HarmonyOS SDK 26，以及手机或平板模拟器镜像。模拟器可安装无签名调试 HAP。 |
| 真机调试 | 在真机开启开发者模式和 HDC 调试。在 DevEco Studio 进入 **File → Project Structure → Project → Signing Configs**，用自己的华为账号自动生成调试签名，或手动配置自己的密钥库、证书和包含该设备的调试 Profile。 |
| 发布派生版本 | 在 [AppScope/app.json5](AppScope/app.json5) 设置自己的唯一包名。上架华为应用市场时，用自己的 AppGallery Connect 账号注册该包名，并配置发布证书与发布 Profile。 |
| 重新生成图片或音效 | 图片工具需要 Python 3、Pillow 和 NumPy。音效工具需要 Node.js。常规构建直接使用随包资源。 |

密钥库、密码、证书、Profile 和本机签名路径应只保存在本地。游戏使用随包资源在本机运行，无需配置支付、服务端、API 密钥或运行账号。[华为签名配置指南](https://developer.huawei.com/consumer/en/doc/harmonyos-guides/ide-signing-auto/)

## 架构和源码入口

| 模块 | 源码入口 | 值得参考的实现 |
| --- | --- | --- |
| 鸿蒙原生宿主 | [EntryAbility.ets](entry/src/main/ets/entryability/EntryAbility.ets)、[Index.ets](entry/src/main/ets/pages/Index.ets) | Ability 配置全屏窗口和前后台状态。ArkWeb 加载随包资源，桥接进度、返回键和音效。 |
| 触摸与场景 | [scene.js](entry/src/main/resources/rawfile/cat/scene.js)、[animals.js](entry/src/main/resources/rawfile/cat/animals.js) | Pointer Events 区分抚摸和双指操作。用轮廓和部位数据定位触点，新画面准备完成后再淡出旧场景。 |
| 毛发、尾巴和手 | [cat-renderer.js](entry/src/main/resources/rawfile/cat/cat-renderer.js)、[tail-renderer.js](entry/src/main/resources/rawfile/cat/tail-renderer.js)、[hand-renderer.js](entry/src/main/resources/rawfile/cat/hand-renderer.js) | 身体网格支持 WebGL 和 Canvas 2D 回退。尾巴沿中心线弯曲，手部贴图围绕关节形变，各自由独立画布绘制。 |
| 游戏进度与勋章 | [pet-game.js](entry/src/main/resources/rawfile/cat/pet-game.js)、[pet-medals.js](entry/src/main/resources/rawfile/cat/pet-medals.js) | 读取并校验存档，再用独立规则计算解锁进度。鸿蒙端由 ArkTS 保存快照，浏览器预览用 `localStorage`。 |
| 音效与动效 | [pet-audio.js](entry/src/main/resources/rawfile/cat/pet-audio.js)、[PetSoundPlayer.ets](entry/src/main/ets/pages/PetSoundPlayer.ets)、[pet-effects.js](entry/src/main/resources/rawfile/cat/pet-effects.js) | 原生 SoundPool 播放本地 WAV，应用退到后台时停止播放。独立画布负责解锁时的彩带。 |
| 素材处理 | [design/](design/) | Python 脚本拆分身体和尾巴贴图、生成命中轮廓与毛发数据，并批量生成手部装扮。Node.js 脚本合成 WAV 音效。 |

游戏界面由 HTML、CSS 和 JavaScript 实现。场景把触点交给身体、尾巴和手部渲染器，有效抚摸还会更新进度、计算勋章，并通过宿主桥接保存快照。

## 重新生成素材

工程已带可直接运行的资源。修改支持的原图后，可用 Python 3、Pillow 和 NumPy 重新生成受影响的资源，音效生成脚本使用 Node.js。以下命令均在工程根目录运行。

```sh
python3 design/build_animal_tails.py
python3 design/build_fur.py --animals
python3 design/build_hand_outfits.py
node design/build_pet_audio.cjs
```

更新猫以外的动物时，先拆分尾巴，再生成毛发。省略 `--animals` 会重新生成全部外观的毛发和像素数据。

## 参与贡献

报告问题时，请附设备或模拟器型号、系统版本、窗口状态和复现步骤。调整界面时，可附截图或短录屏。修改手势、渲染时，请在紧凑横屏和展开窗口分别验证操作。

## 许可证

本项目采用 [MIT 许可证](LICENSE)，涵盖源码、文档、游戏美术、音效、游戏截图和玩法录屏。

## 请我喝咖啡

| 支付宝 | 微信支付 |
| :---: | :---: |
| <img src="./docs/support/alipay.png" alt="支付宝收款码" width="280"> | <img src="./docs/support/wechat.png" alt="微信支付收款码" width="280"> |
