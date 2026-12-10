import { webview } from '@kit.ArkWeb'
import { HdsNavigation } from '@kit.UIDesignKit'
import { bundleManager } from '@kit.AbilityKit'
import { PetSoundPlayer } from './PetSoundPlayer'

PersistentStorage.persistProp<number>('catRoomSize', 5)
PersistentStorage.persistProp<number>('catRoomThickness', 5)
PersistentStorage.persistProp<string>('petGameProgressV1', '')

class PetGameBridge {
  private readonly save: (snapshot: string) => void
  private readonly menu: (open: boolean) => void
  private readonly play: (name: string) => void
  private readonly stop: () => void

  constructor(save: (snapshot: string) => void, menu: (open: boolean) => void,
    play: (name: string) => void, stop: () => void) {
    this.save = save
    this.menu = menu
    this.play = play
    this.stop = stop
  }

  saveProgress(snapshot: string): void {
    if (typeof snapshot === 'string' && snapshot.length <= 16384 && snapshot.startsWith('{')) {
      this.save(snapshot)
    }
  }

  setMenuOpen(open: boolean): void {
    this.menu(open === true)
  }

  playSound(name: string): void {
    if (typeof name === 'string') {
      this.play(name)
    }
  }

  stopSound(): void {
    this.stop()
  }
}

@Entry
@Component
struct Index {
  private readonly navigation: NavPathStack = new NavPathStack()
  private readonly web: webview.WebviewController = new webview.WebviewController()
  private readonly soundPlayer = new PetSoundPlayer()
  private menuOpen: boolean = false
  private webReady: boolean = false
  private pageRevision: number = 0
  private readonly bridge: PetGameBridge = new PetGameBridge(
    (snapshot: string): void => {
      if (this.webReady) {
        this.progress = snapshot
      }
    },
    (open: boolean): void => {
      if (this.webReady) {
        this.menuOpen = open
      }
    },
    (name: string): void => {
      if (this.webReady && this.appForeground) {
        this.soundPlayer.play(name)
      }
    },
    (): void => {
      this.soundPlayer.stop()
    }
  )

  @StorageProp('catRoomForeground') @Watch('foregroundChanged') appForeground: boolean = true
  @StorageProp('catRoomSize') previousSize: number = 5
  @StorageProp('catRoomThickness') previousThickness: number = 5
  @StorageLink('petGameProgressV1') progress: string = ''
  @State private sceneFailed: boolean = false

  private prepare(): void {
    const revision = ++this.pageRevision
    this.webReady = true
    const resources = this.getUIContext().getHostContext()?.resourceManager
    if (resources) {
      this.soundPlayer.prepare(resources)
    }
    this.sceneFailed = false
    this.menuOpen = false
    let version: string = ''
    let build: number = 0
    try {
      const info = bundleManager.getBundleInfoForSelfSync(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT)
      version = info.versionName
      build = info.versionCode
    } catch (_) {
    }
    const args = JSON.stringify([this.appForeground, this.progress, this.previousSize, this.previousThickness,
      version, build])
    this.web.runJavaScript(`window.petGame.start(...${args})`).catch((): void => {
      if (revision === this.pageRevision) {
        this.renderFailed()
      }
    })
  }

  private renderFailed(): void {
    this.soundPlayer.stop()
    this.pageRevision++
    this.menuOpen = false
    this.webReady = false
    this.sceneFailed = true
  }

  private foregroundChanged(): void {
    if (!this.appForeground) {
      this.soundPlayer.stop()
    }
    if (this.webReady) {
      this.web.runJavaScript(`window.petGame.foreground(${this.appForeground})`).catch((): void => {})
    }
  }

  aboutToDisappear(): void {
    this.webReady = false
    this.pageRevision++
    this.soundPlayer.release()
  }

  onBackPress(): boolean {
    if (!this.webReady || !this.menuOpen) {
      return false
    }
    this.web.runJavaScript('window.petGame.closePanel()').catch((): void => {
      this.menuOpen = false
    })
    return true
  }

  build() {
    HdsNavigation(this.navigation) {
      Stack({ alignContent: Alignment.Center }) {
        Web({ src: $rawfile('cat/index.html'), controller: this.web })
          .width('100%').height('100%')
          .backgroundColor($r('app.color.room_scene'))
          .javaScriptAccess(true).imageAccess(true).domStorageAccess(false)
          .javaScriptProxy({ object: this.bridge, name: 'petGameBridge',
            methodList: ['saveProgress', 'setMenuOpen', 'playSound', 'stopSound'],
            controller: this.web })
          .blockNetwork(true)
          .darkMode(WebDarkMode.Off).forceDarkAccess(false)
          .onPageEnd((): void => { this.prepare() })
          .onRenderExited((): void => { this.renderFailed() })
        if (this.sceneFailed) {
          Column({ space: 12 }) {
            Text('动物场景暂时无法打开').fontColor('#244D3F')
            Button('重新加载').backgroundColor('#FFD08D').fontColor('#604124')
              .onClick((): void => {
                this.sceneFailed = false
                this.web.refresh()
              })
          }.padding(20).borderRadius(20).backgroundColor('#E5F6ED')
        }
      }.width('100%').height('100%')
    }.width('100%').height('100%')
      .mode(NavigationMode.Stack).hideTitleBar(true)
      .expandSafeArea([SafeAreaType.SYSTEM])
      .backgroundColor($r('app.color.room_scene'))
  }
}
