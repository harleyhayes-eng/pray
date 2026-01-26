'use client'

import { useState } from 'react'
import { format, addDays } from 'date-fns'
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
import { Calendar, Clock } from 'lucide-react'

interface FollowUpModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  accountName: string
  onConfirm: (followUpDate: Date) => void
}

export function FollowUpModal({
  open,
  onOpenChange,
  accountName,
  onConfirm,
}: FollowUpModalProps) {
  const [selectedOption, setSelectedOption] = useState<number | 'custom'>(7)
  const [customDate, setCustomDate] = useState<string>('')

  const quickOptions = [
    { days: 7, label: '7 Days', description: 'Weekly cadence' },
    { days: 14, label: '14 Days', description: 'Bi-weekly cadence' },
    { days: 30, label: '30 Days', description: 'Monthly cadence' },
  ]

  const handleConfirm = () => {
    let followUpDate: Date

    if (selectedOption === 'custom' && customDate) {
      followUpDate = new Date(customDate)
    } else if (typeof selectedOption === 'number') {
      followUpDate = addDays(new Date(), selectedOption)
    } else {
      return // No valid selection
    }

    onConfirm(followUpDate)
    onOpenChange(false)
    // Reset state
    setSelectedOption(7)
    setCustomDate('')
  }

  const getPreviewDate = () => {
    if (selectedOption === 'custom' && customDate) {
      return format(new Date(customDate), 'EEEE, MMMM d, yyyy')
    } else if (typeof selectedOption === 'number') {
      return format(addDays(new Date(), selectedOption), 'EEEE, MMMM d, yyyy')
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
            <Calendar className="h-5 w-5 text-fairy-600" />
            Schedule Follow Up
          </DialogTitle>
          <DialogDescription>
            When should {accountName} resurface for your next touch?
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Quick options */}
          <div className="grid grid-cols-3 gap-2">
            {quickOptions.map((option) => (
              <button
                key={option.days}
                onClick={() => setSelectedOption(option.days)}
                className={cn(
                  'flex flex-col items-center justify-center p-4 rounded-lg border-2 transition-all',
                  selectedOption === option.days
                    ? 'border-fairy-600 bg-fairy-50 text-fairy-700'
                    : 'border-border hover:border-fairy-300 hover:bg-muted'
                )}
              >
                <span className="text-2xl font-bold">{option.days}</span>
                <span className="text-xs text-muted-foreground">
                  {option.description}
                </span>
              </button>
            ))}
          </div>

          {/* Custom date option */}
          <div
            onClick={() => setSelectedOption('custom')}
            className={cn(
              'p-4 rounded-lg border-2 cursor-pointer transition-all',
              selectedOption === 'custom'
                ? 'border-fairy-600 bg-fairy-50'
                : 'border-border hover:border-fairy-300 hover:bg-muted'
            )}
          >
            <div className="flex items-center gap-3">
              <Clock className="h-5 w-5 text-muted-foreground" />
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
                    ? 'border-fairy-600'
                    : 'border-input'
                )}
              />
            </div>
          </div>

          {/* Preview */}
          {(selectedOption !== 'custom' || customDate) && (
            <div className="text-center p-3 bg-muted rounded-lg">
              <p className="text-sm text-muted-foreground">Next follow up:</p>
              <p className="font-semibold text-foreground">{getPreviewDate()}</p>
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
          >
            Complete & Schedule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
