'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { cn } from '@/lib/utils'
import { Users, DollarSign } from 'lucide-react'

export function ModeToggle() {
  const searchParams = useSearchParams()
  const mode = searchParams.get('mode')
  const isDeals = mode === 'deals'

  return (
    <div className="flex bg-fairy-900/50 rounded-lg p-1 gap-1">
      <Link
        href="/"
        className={cn(
          'flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-all',
          !isDeals
            ? 'bg-fairy-600 text-white shadow-sm'
            : 'text-fairy-300 hover:text-white'
        )}
      >
        <Users className="h-3.5 w-3.5" />
        Follow Ups
      </Link>
      <Link
        href="/?mode=deals&section=pipeline"
        className={cn(
          'flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-all',
          isDeals
            ? 'bg-deal-primary text-white shadow-sm'
            : 'text-fairy-300 hover:text-white'
        )}
      >
        <DollarSign className="h-3.5 w-3.5" />
        Deals
      </Link>
    </div>
  )
}
