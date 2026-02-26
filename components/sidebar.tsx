'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { cn } from '@/lib/utils'
import {
  Flame,
  Sprout,
  Ghost,
  RefreshCw,
  CheckCircle,
  Settings,
  Sparkles,
  LayoutDashboard,
  Archive,
  UserPlus,
  DollarSign,
  Kanban,
  Trophy,
  Rocket,
} from 'lucide-react'
import { AddHubSpotContactModal } from '@/components/add-hubspot-contact-modal'
import { ModeToggle } from '@/components/mode-toggle'

interface Counts {
  fire: number
  fresh: number
  forgotten: number
}

export function Sidebar() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const currentSection = searchParams.get('section')
  const currentMode = searchParams.get('mode')
  const isDeals = currentMode === 'deals'
  const [counts, setCounts] = useState<Counts>({ fire: 0, fresh: 0, forgotten: 0 })
  const [lastSync, setLastSync] = useState<string>('Never')
  const [isSyncing, setIsSyncing] = useState(false)
  const [showAddContact, setShowAddContact] = useState(false)

  useEffect(() => {
    async function fetchCounts() {
      try {
        const [fireRes, freshRes, forgottenRes] = await Promise.all([
          fetch('/api/tasks?category=fire&status=pending&groupBy=organization'),
          fetch('/api/tasks?category=fresh&status=pending&groupBy=organization'),
          fetch('/api/tasks?category=forgotten&status=pending&groupBy=organization'),
        ])

        const [fireData, freshData, forgottenData] = await Promise.all([
          fireRes.json(),
          freshRes.json(),
          forgottenRes.json(),
        ])

        setCounts({
          fire: fireData.totalOrganizations || 0,
          fresh: freshData.totalOrganizations || 0,
          forgotten: forgottenData.totalOrganizations || 0,
        })
      } catch (error) {
        console.error('Error fetching counts:', error)
      }
    }

    fetchCounts()
  }, [])

  const handleSync = async () => {
    setIsSyncing(true)
    try {
      await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'all' }),
      })
      setLastSync('Just now')
      window.location.reload()
    } catch (error) {
      console.error('Sync error:', error)
    } finally {
      setIsSyncing(false)
    }
  }

  const followUpNavItems = [
    {
      href: '/',
      label: 'Dashboard',
      icon: <LayoutDashboard className="h-5 w-5" />,
      section: null,
    },
    {
      href: '/?section=fire',
      label: 'Fire',
      icon: <Flame className="h-5 w-5" />,
      count: counts.fire,
      color: 'text-fire-primary',
      section: 'fire',
    },
    {
      href: '/?section=fresh',
      label: 'Fresh',
      icon: <Sprout className="h-5 w-5" />,
      count: counts.fresh,
      color: 'text-fresh-primary',
      section: 'fresh',
    },
    {
      href: '/?section=forgotten',
      label: 'Forgotten',
      icon: <Ghost className="h-5 w-5" />,
      count: counts.forgotten,
      color: 'text-forgotten-primary',
      section: 'forgotten',
    },
    {
      href: '/?section=lff',
      label: 'Lost & Found & Flip',
      icon: <RefreshCw className="h-5 w-5" />,
      count: 0,
      color: 'text-flip-primary',
      section: 'lff',
    },
    {
      href: '/activity',
      label: 'Completed',
      icon: <CheckCircle className="h-5 w-5" />,
      section: null,
    },
    {
      href: '/archived',
      label: 'Archived',
      icon: <Archive className="h-5 w-5" />,
      section: null,
    },
    {
      href: '/settings',
      label: 'Settings',
      icon: <Settings className="h-5 w-5" />,
      section: null,
    },
  ]

  const dealNavItems = [
    {
      href: '/?mode=deals&section=pipeline',
      label: 'Pipeline Tracker',
      icon: <Kanban className="h-5 w-5" />,
      color: 'text-deal-primary',
      section: 'pipeline',
    },
    {
      href: '/?mode=deals&section=closed',
      label: 'Closed Deals',
      icon: <Trophy className="h-5 w-5" />,
      color: 'text-green-400',
      section: 'closed',
    },
    {
      href: '/?mode=deals&section=superfunnel',
      label: 'Super Funnel Triage',
      icon: <Rocket className="h-5 w-5" />,
      color: 'text-orange-400',
      section: 'superfunnel',
    },
    {
      href: '/settings',
      label: 'Settings',
      icon: <Settings className="h-5 w-5" />,
      section: null,
    },
  ]

  const navItems = isDeals ? dealNavItems : followUpNavItems

  return (
    <aside className="w-64 bg-gradient-to-b from-fairy-700 via-fairy-800 to-fairy-900 text-white flex flex-col">
      {/* Logo */}
      <div className="p-6 border-b border-fairy-600">
        <Link href="/" className="flex items-center gap-3">
          <div className="relative">
            <Sparkles className="h-8 w-8 text-fairy-200 animate-float" />
            <span className="absolute -top-1 -right-1 text-xs">✨</span>
          </div>
          <div>
            <h1 className="font-bold text-lg leading-tight">The Follow Up</h1>
            <p className="text-fairy-200 text-sm">Fairy</p>
          </div>
        </Link>
      </div>

      {/* Mode Toggle */}
      <div className="px-4 pt-4 pb-2">
        <ModeToggle />
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-4 space-y-1">
        {navItems.map((item) => {
          const isActive = isDeals
            ? item.section
              ? currentSection === item.section
              : pathname === item.href && !currentSection
            : item.section
              ? currentSection === item.section
              : pathname === item.href && !currentSection

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex items-center gap-3 px-4 py-3 rounded-lg transition-all',
                'hover:bg-fairy-600/50',
                isActive && 'bg-fairy-600/70 shadow-lg',
                item.color
              )}
            >
              <span className={cn(!item.color && 'text-fairy-200')}>
                {item.icon}
              </span>
              <span className="flex-1">{item.label}</span>
              {'count' in item && typeof (item as any).count === 'number' && (item as any).count > 0 && (
                <span className={cn(
                  'px-2 py-0.5 text-xs font-medium rounded-full',
                  item.color === 'text-fire-primary' && 'bg-fire-primary/20 text-fire-primary',
                  item.color === 'text-fresh-primary' && 'bg-fresh-primary/20 text-fresh-primary',
                  item.color === 'text-forgotten-primary' && 'bg-forgotten-primary/20 text-forgotten-primary',
                  item.color === 'text-flip-primary' && 'bg-flip-primary/20 text-flip-primary',
                  !item.color && 'bg-fairy-600 text-fairy-200'
                )}>
                  {(item as any).count > 999 ? `${Math.floor((item as any).count / 1000)}k` : (item as any).count}
                </span>
              )}
            </Link>
          )
        })}
      </nav>

      {/* Add Account Button */}
      {!isDeals && (
        <div className="px-4 pb-2">
          <button
            onClick={() => setShowAddContact(true)}
            className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors"
          >
            <UserPlus className="h-4 w-4" />
            <span className="text-sm">Add Account</span>
          </button>
        </div>
      )}

      {/* Sync Status */}
      <div className="p-4 border-t border-fairy-600">
        <button
          onClick={handleSync}
          disabled={isSyncing}
          className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-fairy-600 hover:bg-fairy-500 rounded-lg transition-colors disabled:opacity-50"
        >
          <RefreshCw className={cn('h-4 w-4', isSyncing && 'animate-spin')} />
          <span className="text-sm">{isSyncing ? 'Syncing...' : 'Sync All Sources'}</span>
        </button>
        <p className="text-xs text-fairy-300 text-center mt-2">
          Last sync: {lastSync}
        </p>
      </div>

      {/* Add HubSpot Contact Modal */}
      <AddHubSpotContactModal
        open={showAddContact}
        onOpenChange={setShowAddContact}
        onContactAdded={() => {
          // Refresh the page to show new contact
          window.location.reload()
        }}
      />
    </aside>
  )
}
