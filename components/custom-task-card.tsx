'use client'

import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Check, Calendar, Sparkles, Trash2 } from 'lucide-react'

interface CustomTask {
  id: string
  accountId: string
  priority: 'fire' | 'fresh' | 'forgotten'
  description: string
  dueDate: string
  status: string
  accountName: string
  accountCompany: string | null
}

interface CustomTaskCardProps {
  task: CustomTask
  onComplete: (taskId: string) => void
  onDelete?: (taskId: string) => void
}

export function CustomTaskCard({ task, onComplete, onDelete }: CustomTaskCardProps) {
  const dueDate = new Date(task.dueDate)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  dueDate.setHours(0, 0, 0, 0)

  const isOverdue = dueDate < today
  const isToday = dueDate.getTime() === today.getTime()
  const isTomorrow = dueDate.getTime() === today.getTime() + 86400000

  const formatDueDate = () => {
    if (isToday) return 'Today'
    if (isTomorrow) return 'Tomorrow'
    if (isOverdue) {
      const days = Math.floor((today.getTime() - dueDate.getTime()) / 86400000)
      return `${days} day${days > 1 ? 's' : ''} overdue`
    }
    return dueDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }

  return (
    <div className="border-2 border-purple-300 bg-purple-50 dark:bg-purple-950/30 rounded-lg p-4 mb-3">
      <div className="flex items-start gap-3">
        <div className="p-2 rounded-lg bg-purple-200 dark:bg-purple-800">
          <Sparkles className="h-4 w-4 text-purple-700 dark:text-purple-300" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <Badge variant="outline" className="bg-purple-100 text-purple-700 border-purple-300">
              Custom Task
            </Badge>
            <span className={`text-xs flex items-center gap-1 ${
              isOverdue ? 'text-red-600 font-medium' :
              isToday ? 'text-orange-600 font-medium' :
              'text-muted-foreground'
            }`}>
              <Calendar className="h-3 w-3" />
              {formatDueDate()}
            </span>
          </div>

          <p className="font-medium">{task.accountName}</p>
          {task.accountCompany && task.accountCompany !== task.accountName && (
            <p className="text-sm text-muted-foreground">@ {task.accountCompany}</p>
          )}
          <p className="text-sm mt-1">{task.description}</p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => onComplete(task.id)}
            className="bg-purple-600 hover:bg-purple-700"
          >
            <Check className="h-4 w-4 mr-1" />
            Complete
          </Button>
          {onDelete && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onDelete(task.id)}
              className="text-muted-foreground hover:text-red-600 hover:bg-red-50"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
