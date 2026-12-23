import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import ffmpegInstaller from '@ffmpeg-installer/ffmpeg'
import ffprobeInstaller from '@ffprobe-installer/ffprobe'
import { UserError } from './errors'

const execFileAsync = promisify(execFile)
const FFMPEG_PATH: string = ffmpegInstaller.path
const FFPROBE_PATH: string = ffprobeInstaller.path

export const GIF_MIN_SECONDS = 3
export const GIF_MAX_SECONDS = 20
export const GIF_FPS_OPTIONS = [10, 15, 20] as const
export const GIF_WIDTH_OPTIONS = [320, 480, 640] as const

export interface VideoInfo {
  duration: number
  width: number
  height: number
  hasAudio: boolean
}

interface ProbeStream {
  codec_type?: string
  width?: number
  height?: number
  duration?: string
}

interface ProbeOutput {
  format?: { duration?: string }
  streams?: ProbeStream[]
}

export async function probeVideo(filePath: string): Promise<VideoInfo> {
  let stdout: string
  try {
    const result = await execFileAsync(
      FFPROBE_PATH,
      ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { timeout: 15_000, maxBuffer: 4 * 1024 * 1024 },
    )
    stdout = result.stdout
  } catch (error) {
    console.error('[utilities] ffprobe failed:', (error as { stderr?: string }).stderr ?? error)
    throw new UserError('That video could not be read. Try an MP4, WebM or MOV file.', 422)
  }

  let parsed: ProbeOutput
  try {
    parsed = JSON.parse(stdout) as ProbeOutput
  } catch {
    throw new UserError('That video could not be read.', 422)
  }

  const videoStream = parsed.streams?.find((stream) => stream.codec_type === 'video')
  if (!videoStream) throw new UserError('No video track was found in that file.', 422)

  const duration = Number(parsed.format?.duration ?? videoStream.duration)
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new UserError('The video duration could not be determined.', 422)
  }

  return {
    duration,
    width: videoStream.width ?? 0,
    height: videoStream.height ?? 0,
    hasAudio: Boolean(parsed.streams?.some((stream) => stream.codec_type === 'audio')),
  }
}

export async function convertVideoToGif(
  inputPath: string,
  outputPath: string,
  options: { fps: number; width: number },
): Promise<void> {
  const { fps, width } = options
  const filter = [
    `fps=${fps}`,
    `scale=${width}:-2:flags=lanczos`,
    'split[s0][s1]',
    '[s0]palettegen=max_colors=256:stats_mode=diff[p]',
    '[s1][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle',
  ].join(',')

  try {
    await execFileAsync(
      FFMPEG_PATH,
      ['-y', '-hide_banner', '-loglevel', 'error', '-i', inputPath, '-an', '-vf', filter, '-loop', '0', outputPath],
      { timeout: 90_000, maxBuffer: 8 * 1024 * 1024 },
    )
  } catch (error) {
    console.error('[utilities] ffmpeg failed:', (error as { stderr?: string }).stderr ?? error)
    throw new UserError('The GIF encoder could not process this video. Try different settings or another file.', 422)
  }
}
