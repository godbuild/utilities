import type { Metadata, Viewport } from 'next'
import { Archivo, IBM_Plex_Mono } from 'next/font/google'
import './globals.css'

const archivo = Archivo({
  subsets: ['latin'],
  variable: '--font-archivo',
  display: 'swap',
})

const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-plex-mono',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'UTILITIES — QR codes, passwords, PDF, cutout & GIF tools',
  description:
    'A small workbench of sharp tools: QR codes with site icons, password minting and grading, DOCX/TXT to PDF, object cutouts, and video to GIF. Uploads are held in temporary storage and expire automatically.',
  keywords: [
    'QR code generator',
    'favicon QR code',
    'password generator',
    'password strength checker',
    'DOCX to PDF',
    'TXT to PDF',
    'background remover',
    'photo cutout',
    'video to GIF',
  ],
  openGraph: {
    title: 'UTILITIES — small jobs, done properly',
    description:
      'Five sharp browser tools: QR codes with site icons, passwords, document-to-PDF, object cutouts, and video to GIF.',
    type: 'website',
  },
}

export const viewport: Viewport = {
  themeColor: '#ecedea',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${archivo.variable} ${plexMono.variable} bg-background`}>
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">{children}</body>
    </html>
  )
}
