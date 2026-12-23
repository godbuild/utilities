declare module 'mammoth' {
  export interface MammothMessage {
    type: string
    message: string
  }

  export interface MammothResult {
    value: string
    messages: MammothMessage[]
  }

  export function convertToHtml(
    input: { buffer: Buffer } | { path: string },
    options?: Record<string, unknown>,
  ): Promise<MammothResult>

  const mammoth: {
    convertToHtml: typeof convertToHtml
  }

  export default mammoth
}
