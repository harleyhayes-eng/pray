'use client'

import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  CheckCircle,
  Calendar,
  Filter,
  Download,
  Flame,
  Sprout,
  Ghost,
  RefreshCw,
  Loader2,
  Trash2,
  MoreHorizontal,
  ExternalLink,
  Tag,
  Instagram,
} from 'lucide-react'
import { formatRelativeTime, getSourceIcon } from '@/lib/utils'
import type { AccountCategory } from '@/lib/db/schema'

interface CompletedTask {
  id: string
  accountId: string
  accountName: string
  company?: string
  title: string
  category: AccountCategory
  source?: string
  completedAt: Date | string | null
  type: 'regular' | 'custom'
  hubspotId?: string
  hubspotCompanyId?: string
  emojiTags?: string[]
}

const categoryIcons = {
  fire: <Flame className="h-4 w-4 text-fire-primary" />,
  fresh: <Sprout className="h-4 w-4 text-fresh-primary" />,
  forgotten: <Ghost className="h-4 w-4 text-forgotten-primary" />,
  found: <CheckCircle className="h-4 w-4 text-found-primary" />,
  lost: <CheckCircle className="h-4 w-4 text-lost-primary" />,
  flip: <RefreshCw className="h-4 w-4 text-flip-primary" />,
}

const availableEmojis = [
  { emoji: '📅', label: "Demo'd" },
  { emoji: '📺', label: 'TV' },
  { emoji: '🎙️', label: 'Radio' },
  { emoji: '🤝', label: 'Pushpay' },
  { emoji: 'instagram', label: 'IG Responded', isIcon: true },
]

// Render tag (emoji or icon)
const renderTag = (tag: string, size: 'sm' | 'lg' = 'lg') => {
  if (tag === 'instagram') {
    return <Instagram className={size === 'lg' ? 'h-5 w-5 text-pink-500' : 'h-4 w-4 text-pink-500'} />
  }
  return <span className={size === 'lg' ? 'text-lg' : 'text-base'}>{tag}</span>
}

export default function ActivityPage() {
  const [completedTasks, setCompletedTasks] = useState<CompletedTask[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [filter, setFilter] = useState<AccountCategory | 'all'>('all')
  const [dateRange, setDateRange] = useState<'today' | 'week' | 'month' | 'all'>('all')
  const [hubspotPortalId, setHubspotPortalId] = useState<string | null>(null)

  // Fetch completed tasks
  useEffect(() => {
    const fetchCompletedTasks = async () => {
      setIsLoading(true)
      try {
        const res = await fetch('/api/completed-tasks')
        const data = await res.json()
        setCompletedTasks(data.tasks || [])
        if (data.hubspotPortalId) {
          setHubspotPortalId(data.hubspotPortalId)
        }
      } catch (error) {
        console.error('Error fetching completed tasks:', error)
      } finally {
        setIsLoading(false)
      }
    }

    fetchCompletedTasks()
  }, [])

  const filteredTasks = completedTasks.filter((task) => {
    if (filter !== 'all' && task.category !== filter) return false

    if (dateRange !== 'all' && task.completedAt) {
      const now = new Date()
      const taskDate = new Date(task.completedAt)
      const diffDays = Math.floor((now.getTime() - taskDate.getTime()) / (1000 * 60 * 60 * 24))

      if (dateRange === 'today' && diffDays > 0) return false
      if (dateRange === 'week' && diffDays > 7) return false
      if (dateRange === 'month' && diffDays > 30) return false
    }

    return true
  })

  const handleDelete = async (taskId: string, taskType: 'regular' | 'custom') => {
    try {
      if (taskType === 'custom') {
        await fetch(`/api/custom-tasks/${taskId}`, { method: 'DELETE' })
      } else {
        await fetch(`/api/tasks?id=${taskId}`, { method: 'DELETE' })
      }
      setCompletedTasks(prev => prev.filter(t => t.id !== taskId))
    } catch (error) {
      console.error('Error deleting task:', error)
    }
  }

  const toggleEmoji = async (task: CompletedTask, emoji: string) => {
    const currentTags = task.emojiTags || []
    const newTags = currentTags.includes(emoji)
      ? currentTags.filter(t => t !== emoji)
      : [...currentTags, emoji]

    // Update local state
    setCompletedTasks(prev => prev.map(t =>
      t.id === task.id ? { ...t, emojiTags: newTags } : t
    ))

    // Update via API
    if (task.accountId) {
      try {
        await fetch(`/api/accounts/${task.accountId}/emoji-tags`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ emojiTags: newTags }),
        })
      } catch (error) {
        console.error('Error updating emoji tags:', error)
        // Revert on error
        setCompletedTasks(prev => prev.map(t =>
          t.id === task.id ? { ...t, emojiTags: currentTags } : t
        ))
      }
    }
  }

  const getHubspotUrl = (task: CompletedTask) => {
    if (!hubspotPortalId) return null
    if (task.hubspotId) {
      return `https://app.hubspot.com/contacts/${hubspotPortalId}/contact/${task.hubspotId}`
    }
    if (task.hubspotCompanyId) {
      return `https://app.hubspot.com/contacts/${hubspotPortalId}/record/0-2/${task.hubspotCompanyId}`
    }
    return null
  }

  // Stats
  const todayCount = completedTasks.filter((t) => {
    if (!t.completedAt) return false
    const diffDays = Math.floor((Date.now() - new Date(t.completedAt).getTime()) / (1000 * 60 * 60 * 24))
    return diffDays === 0
  }).length

  const weekCount = completedTasks.filter((t) => {
    if (!t.completedAt) return false
    const diffDays = Math.floor((Date.now() - new Date(t.completedAt).getTime()) / (1000 * 60 * 60 * 24))
    return diffDays <= 7
  }).length

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b">
        <div className="flex items-center justify-between px-6 py-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Completed Tasks</h1>
            <p className="text-sm text-muted-foreground">
              Track your follow-up activity
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Button variant="outline">
              <Download className="h-4 w-4 mr-2" />
              Export CSV
            </Button>
          </div>
        </div>
      </header>

      <main className="p-6 max-w-7xl mx-auto">
        {/* Stats cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Today
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">{todayCount}</div>
              <p className="text-xs text-muted-foreground">tasks completed</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                This Week
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">{weekCount}</div>
              <p className="text-xs text-muted-foreground">tasks completed</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                All Time
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">{completedTasks.length}</div>
              <p className="text-xs text-muted-foreground">tasks completed</p>
            </CardContent>
          </Card>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-4 mb-6">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm text-muted-foreground">Filter:</span>
          </div>

          <div className="flex items-center gap-2">
            {(['all', 'fire', 'fresh', 'forgotten'] as const).map((cat) => (
              <Button
                key={cat}
                variant={filter === cat ? 'default' : 'outline'}
                size="sm"
                onClick={() => setFilter(cat)}
              >
                {cat === 'all' ? 'All' : (
                  <>
                    {categoryIcons[cat]}
                    <span className="ml-1 capitalize">{cat}</span>
                  </>
                )}
              </Button>
            ))}
          </div>

          <div className="border-l pl-4 flex items-center gap-2">
            <Calendar className="h-4 w-4 text-muted-foreground" />
            {(['today', 'week', 'month', 'all'] as const).map((range) => (
              <Button
                key={range}
                variant={dateRange === range ? 'default' : 'ghost'}
                size="sm"
                onClick={() => setDateRange(range)}
              >
                {range === 'all' ? 'All Time' : range.charAt(0).toUpperCase() + range.slice(1)}
              </Button>
            ))}
          </div>
        </div>

        {/* Tasks list */}
        <div className="space-y-3">
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="text-center py-12 bg-muted/30 rounded-lg">
              <CheckCircle className="h-12 w-12 mx-auto text-muted-foreground/50 mb-3" />
              <p className="text-muted-foreground">
                {completedTasks.length === 0
                  ? 'No completed tasks yet - complete some follow-ups to see them here!'
                  : 'No completed tasks match your filters'
                }
              </p>
            </div>
          ) : (
            filteredTasks.map((task) => (
              <Card key={task.id} className="p-4">
                <div className="flex items-center gap-4">
                  <CheckCircle className="h-5 w-5 text-found-primary" />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-semibold">{task.accountName}</span>
                      {task.company && (
                        <span className="text-sm text-muted-foreground">
                          @ {task.company}
                        </span>
                      )}
                      {/* Emoji tags */}
                      {task.emojiTags && task.emojiTags.length > 0 && (
                        <span className="flex items-center gap-1">
                          {task.emojiTags.map((tag, i) => (
                            <span key={i}>{renderTag(tag)}</span>
                          ))}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">{task.title}</p>
                  </div>

                  <div className="flex items-center gap-3">
                    {task.source && (
                      <span title={task.source}>{getSourceIcon(task.source)}</span>
                    )}
                    <Badge variant={task.category as 'fire' | 'fresh' | 'forgotten'}>
                      {categoryIcons[task.category]}
                      <span className="ml-1 capitalize">{task.category}</span>
                    </Badge>
                    {task.completedAt && (
                      <span className="text-sm text-muted-foreground">
                        {formatRelativeTime(new Date(task.completedAt))}
                      </span>
                    )}

                    {/* Actions dropdown */}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="sm">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48">
                        {/* HubSpot link */}
                        {getHubspotUrl(task) && (
                          <>
                            <DropdownMenuItem
                              onClick={() => window.open(getHubspotUrl(task)!, '_blank')}
                            >
                              <ExternalLink className="h-4 w-4 mr-2" />
                              View in HubSpot
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                          </>
                        )}

                        {/* Tags */}
                        <div className="px-2 py-1.5 text-sm font-semibold text-muted-foreground flex items-center gap-1">
                          <Tag className="h-3 w-3" />
                          Tags
                        </div>
                        {availableEmojis.map(({ emoji, label }) => (
                          <DropdownMenuItem
                            key={emoji}
                            onClick={(e) => {
                              e.preventDefault()
                              toggleEmoji(task, emoji)
                            }}
                            className="flex items-center justify-between"
                          >
                            <span className="flex items-center gap-2">
                              {renderTag(emoji, 'sm')}
                              {label}
                            </span>
                            {task.emojiTags?.includes(emoji) && (
                              <span className="text-green-600">✓</span>
                            )}
                          </DropdownMenuItem>
                        ))}

                        <DropdownMenuSeparator />

                        {/* Delete */}
                        <DropdownMenuItem
                          onClick={() => handleDelete(task.id, task.type)}
                          className="text-red-600 focus:text-red-600"
                        >
                          <Trash2 className="h-4 w-4 mr-2" />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </Card>
            ))
          )}
        </div>
      </main>
    </div>
  )
}
