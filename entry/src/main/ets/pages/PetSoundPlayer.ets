import { audio } from '@kit.AudioKit'
import { media } from '@kit.MediaKit'
import { resourceManager } from '@kit.LocalizationKit'
import { hilog } from '@kit.PerformanceAnalysisKit'

const SOUND_NAMES: string[] = ['cat', 'animal-dog', 'animal-rabbit', 'animal-lion', 'animal-tiger',
  'animal-panda', 'animal-otter', 'animal-red-panda', 'animal-raccoon', 'button', 'turn', 'medal']

export class PetSoundPlayer {
  private pool?: media.SoundPool
  private preparing: boolean = false
  private lifecycle: number = 0
  private playback: number = 0
  private readonly sounds = new Map<string, number>()
  private readonly loaded = new Set<number>()
  private readonly streams = new Set<number>()

  async prepare(resources: resourceManager.ResourceManager): Promise<void> {
    if (this.pool || this.preparing) {
      return
    }
    this.preparing = true
    const lifecycle = this.lifecycle
    try {
      const pool = await media.createSoundPool(3, {
        usage: audio.StreamUsage.STREAM_USAGE_MUSIC,
        rendererFlags: 1
      })
      if (lifecycle !== this.lifecycle) {
        await pool.release()
        return
      }
      this.pool = pool
      pool.on('loadComplete', (id: number): void => {
        if (this.pool === pool) {
          this.loaded.add(id)
        }
      })
      pool.on('playFinishedWithStreamId', (id: number): void => {
        if (this.pool === pool) {
          this.streams.delete(id)
        }
      })
      pool.on('error', (error): void => {
        if (this.pool === pool) {
          hilog.warn(0xCA71, 'CatRoomAudio', '音效播放错误 %{public}d', error.code)
        }
      })
      for (const name of SOUND_NAMES) {
        if (this.pool !== pool) {
          break
        }
        await this.load(resources, pool, name)
      }
    } catch (error) {
      hilog.warn(0xCA71, 'CatRoomAudio', '无法初始化音效 %{public}s', String(error))
    } finally {
      if (lifecycle === this.lifecycle) {
        this.preparing = false
      }
    }
  }

  private async load(resources: resourceManager.ResourceManager, pool: media.SoundPool, name: string): Promise<void> {
    const path = `cat/sounds/${name}.wav`
    try {
      const file = await resources.getRawFd(path)
      try {
        if (this.pool === pool) {
          const id = await pool.load(file.fd, file.offset, file.length)
          if (this.pool === pool && id > 0) {
            this.sounds.set(name, id)
          }
        }
      } finally {
        await resources.closeRawFd(path)
      }
    } catch (error) {
      hilog.warn(0xCA71, 'CatRoomAudio', '音效加载失败 %{public}s %{public}s', name, String(error))
    }
  }

  async play(name: string): Promise<void> {
    const pool = this.pool
    const id = this.sounds.get(name)
    if (!pool || id === undefined || !this.loaded.has(id)) {
      return
    }
    const playback = this.playback
    try {
      const stream = await pool.play(id, { priority: name === 'medal' ? 1 : 0 })
      if (this.pool === pool && stream > 0) {
        if (playback === this.playback) {
          this.streams.add(stream)
        } else {
          await pool.stop(stream)
        }
      }
    } catch (error) {
      hilog.warn(0xCA71, 'CatRoomAudio', '音效播放失败 %{public}s %{public}s', name, String(error))
    }
  }

  stop(): void {
    this.playback++
    const pool = this.pool
    if (pool) {
      this.streams.forEach((stream: number): void => {
        pool.stop(stream).catch((): void => {})
      })
    }
    this.streams.clear()
  }

  release(): void {
    this.lifecycle++
    this.preparing = false
    const pool = this.pool
    this.pool = undefined
    this.sounds.clear()
    this.loaded.clear()
    this.streams.clear()
    pool?.release().catch((): void => {})
  }
}
