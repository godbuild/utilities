export type ToolId = 'qr' | 'password' | 'pdf' | 'cutout' | 'gif'

export type StrengthLevel = 'weak' | 'medium' | 'strong'

export interface UploadedFileInfo {
  id: string
  name: string
  size: number
  mime: string
}

export interface ResultFileInfo {
  id: string
  name: string
  size: number
  mime: string
  url: string
  downloadUrl: string
}

export interface FaviconResponse {
  domain: string
  title: string
  icon: string
  source: string
}
