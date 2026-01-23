import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import { Suspense } from 'react'
import './globals.css'
import { Sidebar } from '@/components/sidebar'
import { Providers } from '@/components/providers'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'The Follow Up Fairy',
  description: 'Intelligent follow-up management for sales professionals',
}

function SidebarFallback() {
  return (
    <aside className="w-64 bg-gradient-to-b from-fairy-700 via-fairy-800 to-fairy-900 text-white flex flex-col">
      <div className="p-6 border-b border-fairy-600">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 bg-fairy-600 rounded animate-pulse" />
          <div>
            <div className="h-5 w-24 bg-fairy-600 rounded animate-pulse" />
            <div className="h-4 w-12 bg-fairy-600 rounded animate-pulse mt-1" />
          </div>
        </div>
      </div>
      <div className="flex-1 p-4">
        {[...Array(7)].map((_, i) => (
          <div key={i} className="h-12 bg-fairy-600/30 rounded-lg mb-2 animate-pulse" />
        ))}
      </div>
    </aside>
  )
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <Providers>
          <div className="flex h-screen overflow-hidden">
            <Suspense fallback={<SidebarFallback />}>
              <Sidebar />
            </Suspense>
            <main className="flex-1 overflow-auto">
              {children}
            </main>
          </div>
        </Providers>
      </body>
    </html>
  )
}
