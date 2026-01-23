'use client'

import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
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
} from 'lucide-react'
import { formatRelativeTime, getSourceIcon } from '@/lib/utils'
import type { AccountCategory } from '@/lib/db/schema'

interface CompletedTask {
  id: string
  accountName: string
  company?: string
  title: string
  category: AccountCategory
  source?: string
  completedAt: Date | string | null
  type: 'regular' | 'custom'
}

const categoryIcons = {
  fire: <Flame className="h-4 w-4 text-fire-primary" />,
  fresh: <Sprout className="h-4 w-4 text-fresh-primary" />,
  forgotten: <Ghost className="h-4 w-4 text-forgotten-primary" />,
  found: <CheckCircle className="h-4 w-4 text-found-primary" />,
  lost: <CheckCircle className="h-4 w-4 text-lost-primary" />,
  flip: <RefreshCw className="h-4 w-4 text-flip-primary" />,
}

export default function ActivityPage() {
  const [completedTasks, setCompletedTasks] = useState<CompletedTask[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [filter, setFilter] = useState<AccountCategory | 'all'>('all')
  const [dateRange, setDateRange] = useState<'today' | 'week' | 'month' | 'all'>('all')

  // Fetch completed tasks
  useEffect(() => {
    const fetchCompletedTasks = async () => {
      setIsLoading(true)
      try {
        const res = await fetch('/api/completed-tasks')
        const data = await res.json()
        setCompletedTasks(data.tasks || [])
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
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDelete(task.id, task.type)}
                      className="text-muted-foreground hover:text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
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
