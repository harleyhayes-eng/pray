'use client'

import { useState } from 'react'
import { format, addDays, addHours } from 'date-fns'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Clock, Moon, Sun, Calendar } from 'lucide-react'

interface SnoozeModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  accountName: string
  onConfirm: (snoozeUntil: Date) => void
}

export function SnoozeModal({
  open,
  onOpenChange,
  accountName,
  onConfirm,
}: SnoozeModalProps) {
  const [selectedOption, setSelectedOption] = useState<string>('3days')
  const [customDate, setCustomDate] = useState<string>('')

  const quickOptions = [
    { id: 'tomorrow', label: 'Tomorrow', description: 'Back in 1 day', icon: Sun, getDays: () => 1 },
    { id: '3days', label: '3 Days', description: 'Mid-week check', icon: Clock, getDays: () => 3 },
    { id: '1week', label: '1 Week', description: 'Next week', icon: Calendar, getDays: () => 7 },
    { id: '2weeks', label: '2 Weeks', description: 'Bi-weekly', icon: Moon, getDays: () => 14 },
  ]

  const handleConfirm = () => {
    let snoozeUntil: Date

    if (selectedOption === 'custom' && customDate) {
      snoozeUntil = new Date(customDate)
    } else {
      const option = quickOptions.find(o => o.id === selectedOption)
      if (option) {
        snoozeUntil = addDays(new Date(), option.getDays())
      } else {
        return // No valid selection
      }
    }

    onConfirm(snoozeUntil)
    onOpenChange(false)
    // Reset state
    setSelectedOption('3days')
    setCustomDate('')
  }

  const getPreviewDate = () => {
    if (selectedOption === 'custom' && customDate) {
      return format(new Date(customDate), 'EEEE, MMMM d, yyyy')
    }
    const option = quickOptions.find(o => o.id === selectedOption)
    if (option) {
      return format(addDays(new Date(), option.getDays()), 'EEEE, MMMM d, yyyy')
    }
    return ''
  }

  // Get tomorrow's date for minimum custom date
  const tomorrow = format(addDays(new Date(), 1), 'yyyy-MM-dd')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-amber-500" />
            Snooze Task
          </DialogTitle>
          <DialogDescription>
            Delay {accountName} until a later date. The task will reappear when it&apos;s time.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Quick options */}
          <div className="grid grid-cols-2 gap-2">
            {quickOptions.map((option) => {
              const Icon = option.icon
              return (
                <button
                  key={option.id}
                  onClick={() => setSelectedOption(option.id)}
                  className={cn(
                    'flex items-center gap-3 p-3 rounded-lg border-2 transition-all text-left',
                    selectedOption === option.id
                      ? 'border-amber-500 bg-amber-50 text-amber-700'
                      : 'border-border hover:border-amber-300 hover:bg-muted'
                  )}
                >
                  <Icon className={cn(
                    'h-5 w-5',
                    selectedOption === option.id ? 'text-amber-500' : 'text-muted-foreground'
                  )} />
                  <div>
                    <span className="font-semibold block">{option.label}</span>
                    <span className="text-xs text-muted-foreground">
                      {option.description}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>

          {/* Custom date option */}
          <div
            onClick={() => setSelectedOption('custom')}
            className={cn(
              'p-4 rounded-lg border-2 cursor-pointer transition-all',
              selectedOption === 'custom'
                ? 'border-amber-500 bg-amber-50'
                : 'border-border hover:border-amber-300 hover:bg-muted'
            )}
          >
            <div className="flex items-center gap-3">
              <Calendar className={cn(
                'h-5 w-5',
                selectedOption === 'custom' ? 'text-amber-500' : 'text-muted-foreground'
              )} />
              <div className="flex-1">
                <p className="font-medium">Custom Date</p>
                <p className="text-xs text-muted-foreground">
                  Pick a specific date
                </p>
              </div>
              <input
                type="date"
                min={tomorrow}
                value={customDate}
                onChange={(e) => {
                  setCustomDate(e.target.value)
                  setSelectedOption('custom')
                }}
                onClick={(e) => e.stopPropagation()}
                className={cn(
                  'px-3 py-2 rounded-md border bg-background text-sm',
                  selectedOption === 'custom'
                    ? 'border-amber-500'
                    : 'border-input'
                )}
              />
            </div>
          </div>

          {/* Preview */}
          {(selectedOption !== 'custom' || customDate) && (
            <div className="text-center p-3 bg-amber-50 rounded-lg border border-amber-200">
              <p className="text-sm text-amber-700">Task will reappear on:</p>
              <p className="font-semibold text-amber-900">{getPreviewDate()}</p>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={selectedOption === 'custom' && !customDate}
            className="bg-amber-500 hover:bg-amber-600 text-white"
          >
            Snooze Task
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
