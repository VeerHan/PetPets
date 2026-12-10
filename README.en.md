# PetPets

[简体中文](README.md) · **English**

PetPets (摸摸小动物) is a single-player game for HarmonyOS phones and tablets, played in landscape. Stroke an animal to move its fur, gently straighten a curled tail, or roll the dice to meet another animal. Your outfit, habitat and medal progress are saved on the device.

## Try it on AppGallery

**PetPets** is available on Huawei AppGallery for HarmonyOS. [Download and try it](https://appgallery.huawei.com/app/detail?id=me.llm.catroom)

[![The AppGallery listing for PetPets](docs/screenshots/appgallery.jpg)](https://appgallery.huawei.com/app/detail?id=me.llm.catroom)

## Gameplay demo

[![Petting a panda and a tiger, with a dice roll between encounters](docs/media/gameplay.gif)](docs/media/gameplay.mp4)

[Watch the full 18-second recording (MP4)](docs/media/gameplay.mp4)

## How to play

- **Pet and explore.** Drag one finger across an animal. The back and belly respond to strokes, and a tail can uncurl and spring back. Depending on the pose, the animal can also stretch, move its ears or paws, or roll over.
- **Reframe the scene.** Pinch to zoom and move two fingers together to pan. With a keyboard, focus the play area and hold **Space** to stroke or **T** to interact with the tail.
- **Meet animals and change habitats.** Roll the dice to meet one of nine kinds of animal, with 28 coats and poses in all. Tap the habitat button and swipe the cards to choose among eight settings. Picking a card keeps the current animal.
- **Customize the hand and sound.** Pick from five skin tones and four sleeve colors, and preview the open hand. The hand changes pose when it touches a tail. Tap the speaker to mute or unmute animal and interface sounds.
- **Collect medals.** Earn medals by petting, accompanying animals, exploring habitats and returning on consecutive days. The medal wall shows what you have earned and what each locked medal requires. An animal gets a day of companionship after three valid strokes on the same day.

## Screenshots

| Play area | Random encounter |
| --- | --- |
| ![PetPets main scene](docs/screenshots/home.webp) | ![Another animal after rolling the dice](docs/screenshots/encounter.webp) |
| **Hand customization** | **Habitat picker** |
| ![Hand preview with skin and sleeve options](docs/screenshots/outfit.webp) | ![Scrollable habitat cards](docs/screenshots/habitats.webp) |
| **Medal wall** | **Medal details** |
| ![Earned and locked medals](docs/screenshots/medals.webp) | ![A medal's unlock condition and progress](docs/screenshots/medal-detail.webp) |
| **Medal unlocked** | **About** |
| ![Medal award panel after petting](docs/screenshots/award.webp) | ![About panel with the installed app version](docs/screenshots/about.webp) |

[Pinch to zoom](docs/screenshots/zoom.webp) · [Sound muted](docs/screenshots/muted.webp) · [Expanded foldable layout](docs/screenshots/unfolded.webp)

## Build and run

1. Open the project root in DevEco Studio with the HarmonyOS SDK 26 toolchain. The project sets a minimum of HarmonyOS 6.1 (API 23) and targets SDK 26.
2. Sync the project, choose an existing phone or tablet emulator, and run the `entry` module with the `default` product. Use an API 26 emulator to reproduce the setup used for the screenshots.

With DevEco CLI configured for the installed SDK, you can build the unsigned HAP from the project root.

```sh
devecocli build --modules entry
```

The default output is `entry/build/default/outputs/default/entry-default-unsigned.hap`.

For a quick browser preview of the web layer, run the following from the project root and open [localhost:8000](http://localhost:8000). The browser preview uses browser storage and audio. An emulator or device runs the ArkWeb bridge and native audio implementation.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory entry/src/main/resources/rawfile/cat
```

### What you configure locally

| Task | Local setup |
| --- | --- |
| Build or run on the emulator | Install DevEco Studio, HarmonyOS SDK 26 and a phone or tablet emulator image. The emulator can install the unsigned debug HAP. |
| Run on a physical device | Enable developer mode and HDC debugging on your device. In DevEco Studio, open **File → Project Structure → Project → Signing Configs** and generate a debug signature with your own Huawei ID, or configure your own keystore, certificate and provisioning profile for the device. |
| Publish your own build | Choose a unique bundle name in [AppScope/app.json5](AppScope/app.json5). For AppGallery distribution, register that bundle name with your own AppGallery Connect account and configure your release certificate and provisioning profile. |
| Regenerate artwork or sound | Install Python 3 with Pillow and NumPy for the image tools, or install Node.js for the sound generator. The standard app build uses the bundled assets. |

Keep keystores, passwords, certificates, profiles and machine-specific signing paths local. The game runs locally with its bundled assets and has no payment, backend, API key or runtime account setup. [Huawei signing guide](https://developer.huawei.com/consumer/en/doc/harmonyos-guides/ide-signing-auto/)

## Architecture and code to explore

| Layer | Where to start | What to look for |
| --- | --- | --- |
| HarmonyOS host | [EntryAbility.ets](entry/src/main/ets/entryability/EntryAbility.ets) and [Index.ets](entry/src/main/ets/pages/Index.ets) | The ability sets up the fullscreen window and forwards the app lifecycle. The ArkWeb host loads packaged resources and bridges progress, back navigation and sound. |
| Input and scenes | [scene.js](entry/src/main/resources/rawfile/cat/scene.js), [animals.js](entry/src/main/resources/rawfile/cat/animals.js) | Pointer tracking distinguishes stroking from a two-finger gesture. Hit masks and pose data route touches to the right part of an animal. Incoming scenes preload before the outgoing scene fades. |
| Fur, tail and hand | [cat-renderer.js](entry/src/main/resources/rawfile/cat/cat-renderer.js), [tail-renderer.js](entry/src/main/resources/rawfile/cat/tail-renderer.js), [hand-renderer.js](entry/src/main/resources/rawfile/cat/hand-renderer.js) | The body mesh supports WebGL and a Canvas 2D fallback. Separate surfaces animate the tail along its centerline and deform the hand texture around its joints. |
| Game state and medals | [pet-game.js](entry/src/main/resources/rawfile/cat/pet-game.js), [pet-medals.js](entry/src/main/resources/rawfile/cat/pet-medals.js) | Rule definitions calculate medal progress from a validated snapshot. ArkTS persists progress on the device, while the browser preview uses `localStorage`. |
| Sound and effects | [pet-audio.js](entry/src/main/resources/rawfile/cat/pet-audio.js), [PetSoundPlayer.ets](entry/src/main/ets/pages/PetSoundPlayer.ets), [pet-effects.js](entry/src/main/resources/rawfile/cat/pet-effects.js) | The app plays bundled WAV clips through SoundPool and pauses playback in the background. A separate canvas renders medal confetti. |
| Asset pipeline | [design/](design/) | Python tools split body and tail textures, bake hit masks and fur data, and generate hand outfits. A Node.js script synthesizes the WAV clips. |

The game screen is built with HTML, CSS and JavaScript. Touch input flows from the scene into the body, tail and hand renderers. Valid strokes also update game progress, trigger medal checks and save the snapshot through the host bridge.

## Regenerate assets

The project includes ready-to-use runtime assets. To regenerate them after editing a supported source image, use Python 3 with Pillow and NumPy. Use Node.js for the audio generator. From the project root, run only the generators for resources you changed.

```sh
python3 design/build_animal_tails.py
python3 design/build_fur.py --animals
python3 design/build_hand_outfits.py
node design/build_pet_audio.cjs
```

For non-cat animal art, run the tail generator before the fur generator. Omit `--animals` to regenerate fur and pixel data for every coat.

## Contributing

When reporting an issue, include the device or emulator model, system version, window state and reproduction steps. For visual changes, include a screenshot or short recording. For input or rendering changes, check the same gesture in a compact landscape window and an expanded one.

## License

[MIT](LICENSE) applies to the source code, documentation, game artwork, sound effects, gameplay screenshots and gameplay recording.

## Buy me a coffee

| Alipay | WeChat Pay |
| :---: | :---: |
| <img src="./docs/support/alipay.png" alt="Alipay QR code" width="280"> | <img src="./docs/support/wechat.png" alt="WeChat Pay QR code" width="280"> |
