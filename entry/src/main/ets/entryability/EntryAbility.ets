import { UIAbility } from '@kit.AbilityKit'
import { window } from '@kit.ArkUI'
import { hilog } from '@kit.PerformanceAnalysisKit'

export default class EntryAbility extends UIAbility {
  private stage?: window.WindowStage

  async onWindowStageCreate(stage: window.WindowStage): Promise<void> {
    this.stage = stage
    try {
      const main = stage.getMainWindowSync()
      await main.setWindowLayoutFullScreen(true)
      await main.setWindowSystemBarEnable([])
      await main.setSpecificSystemBarEnabled('navigationIndicator', false, false)
    } catch (error) {
      hilog.warn(0xCA71, 'CatRoom', '窗口全屏设置失败 %{public}s', String(error))
    }
    if (this.stage === stage) {
      stage.loadContent('pages/Index', (error): void => {
        if (error.code) {
          hilog.error(0xCA71, 'CatRoom', '场景加载失败 %{public}d', error.code)
        }
      })
    }
  }

  onWindowStageDestroy(): void {
    this.stage = undefined
  }

  onForeground(): void {
    AppStorage.setOrCreate<boolean>('catRoomForeground', true)
  }

  onBackground(): void {
    AppStorage.setOrCreate<boolean>('catRoomForeground', false)
  }
}
