'use client'

import { useState } from 'react'
import { cn, formatRelativeTime, getSourceIcon, truncate } from '@/lib/utils'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from '@/components/ui/dropdown-menu'
import {
  MoreVertical,
  Mail,
  Phone,
  ExternalLink,
  Flame,
  Sprout,
  Ghost,
  XCircle,
  Copy,
  ArrowRight,
  Clock,
} from 'lucide-react'
import { FollowUpModal } from '@/components/follow-up-modal'
import { SnoozeModal } from '@/components/snooze-modal'
import type { AccountCategory, ActivitySource } from '@/lib/db/schema'

export interface TaskCardProps {
  id: string
  accountId: string
  accountName: string
  company?: string
  category: AccountCategory
  title: string
  description?: string
  lastMessagePreview?: string
  source?: ActivitySource
  urgencyReason?: string
  daysSinceContact?: number
  dueDate?: Date
  // For Fresh follow-ups
  suggestedContentUrl?: string
  suggestedContentTitle?: string
  suggestedContentType?: string
  suggestedOutreach?: string
  // Callbacks
  onComplete?: (id: string, followUpDate: Date) => void
  onMove?: (id: string, category: AccountCategory) => void
  onForget?: (accountId: string) => void
  onSnooze?: (id: string, snoozeUntil: Date) => void
}

export function TaskCard({
  id,
  accountId,
  accountName,
  company,
  category,
  title,
  description,
  lastMessagePreview,
  source,
  urgencyReason,
  daysSinceContact,
  dueDate,
  suggestedContentUrl,
  suggestedContentTitle,
  suggestedContentType,
  suggestedOutreach,
  onComplete,
  onMove,
  onForget,
  onSnooze,
}: TaskCardProps) {
  const [isCompleted, setIsCompleted] = useState(false)
  const [showFollowUpModal, setShowFollowUpModal] = useState(false)
  const [showSnoozeModal, setShowSnoozeModal] = useState(false)

  const handleCompleteClick = () => {
    setShowFollowUpModal(true)
  }

  const handleConfirmFollowUp = (followUpDate: Date) => {
    setIsCompleted(true)
    setTimeout(() => {
      onComplete?.(id, followUpDate)
    }, 300)
  }

  const handleConfirmSnooze = (snoozeUntil: Date) => {
    onSnooze?.(id, snoozeUntil)
  }

  const categoryConfig = {
    fire: {
      cardClass: 'card-fire bg-gradient-fire',
      badge: 'fire' as const,
      icon: <Flame className="h-4 w-4" />,
    },
    fresh: {
      cardClass: 'card-fresh bg-gradient-fresh',
      badge: 'fresh' as const,
      icon: <Sprout className="h-4 w-4" />,
    },
    forgotten: {
      cardClass: 'card-forgotten bg-gradient-forgotten',
      badge: 'forgotten' as const,
      icon: <Ghost className="h-4 w-4" />,
    },
    found: {
      cardClass: 'card-found',
      badge: 'found' as const,
      icon: null,
    },
    lost: {
      cardClass: 'card-lost',
      badge: 'lost' as const,
      icon: null,
    },
    flip: {
      cardClass: 'card-flip',
      badge: 'flip' as const,
      icon: null,
    },
  }

  const config = categoryConfig[category]

  return (
    <Card
      className={cn(
        'p-4 transition-all duration-300',
        config.cardClass,
        isCompleted && 'opacity-50 scale-95',
        category === 'fire' && 'pulse-urgent'
      )}
    >
      <div className="flex items-start gap-4">
        {/* Checkbox */}
        <Checkbox
          checked={isCompleted}
          onCheckedChange={handleCompleteClick}
          className="mt-1"
        />

        {/* Main content */}
        <div className="flex-1 min-w-0">
          {/* Header row */}
          <div className="flex items-center gap-2 mb-1">
            <h3 className="font-semibold text-foreground truncate">
              {accountName}
            </h3>
            {company && (
              <span className="text-sm text-muted-foreground truncate">
                @ {company}
              </span>
            )}
            {source && (
              <span className="text-sm" title={source}>
                {getSourceIcon(source)}
              </span>
            )}
          </div>

          {/* Title */}
          <p className="text-sm font-medium text-foreground mb-1">{title}</p>

          {/* Description or preview */}
          {(description || lastMessagePreview) && (
            <p className="text-sm text-muted-foreground mb-2">
              {truncate(description || lastMessagePreview || '', 120)}
            </p>
          )}

          {/* Urgency reason for Fire */}
          {urgencyReason && category === 'fire' && (
            <p className="text-xs text-fire-primary font-medium mb-2">
              {urgencyReason}
            </p>
          )}

          {/* Content suggestion for Fresh */}
          {suggestedContentUrl && category === 'fresh' && (
            <div className="bg-fresh-light rounded-lg p-3 mb-2">
              <p className="text-xs text-fresh-secondary font-medium mb-1">
                Suggested content to share:
              </p>
              <a
                href={suggestedContentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-fresh-primary hover:underline flex items-center gap-1"
              >
                {suggestedContentTitle || 'View content'}
                <ExternalLink className="h-3 w-3" />
              </a>
              {suggestedContentType && (
                <Badge variant="fresh" className="mt-2 text-xs">
                  {suggestedContentType}
                </Badge>
              )}
            </div>
          )}

          {/* Suggested outreach template */}
          {suggestedOutreach && (
            <div className="bg-muted rounded-lg p-3 mb-2">
              <p className="text-xs text-muted-foreground mb-1">
                Suggested outreach:
              </p>
              <p className="text-sm italic">&ldquo;{truncate(suggestedOutreach, 150)}&rdquo;</p>
              <Button
                variant="ghost"
                size="sm"
                className="mt-2 h-7 text-xs"
                onClick={() => navigator.clipboard.writeText(suggestedOutreach)}
              >
                <Copy className="h-3 w-3 mr-1" />
                Copy
              </Button>
            </div>
          )}

          {/* Meta row */}
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            {daysSinceContact !== undefined && (
              <span>
                {daysSinceContact === 0
                  ? 'Today'
                  : daysSinceContact === 1
                  ? 'Yesterday'
                  : `${daysSinceContact} days ago`}
              </span>
            )}
            {dueDate && (
              <span className={cn(new Date(dueDate) < new Date() && 'text-fire-primary')}>
                Due: {formatRelativeTime(dueDate)}
              </span>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8"
            onClick={handleCompleteClick}
          >
            Complete
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8">
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem>
                <Mail className="h-4 w-4 mr-2" />
                Send Email
              </DropdownMenuItem>
              <DropdownMenuItem>
                <Phone className="h-4 w-4 mr-2" />
                Call
              </DropdownMenuItem>
              <DropdownMenuItem>
                <ExternalLink className="h-4 w-4 mr-2" />
                View in CRM
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem onClick={() => setShowSnoozeModal(true)}>
                <Clock className="h-4 w-4 mr-2 text-amber-500" />
                Snooze...
              </DropdownMenuItem>

              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <ArrowRight className="h-4 w-4 mr-2" />
                  Move to...
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {category !== 'fire' && (
                    <DropdownMenuItem onClick={() => onMove?.(id, 'fire')}>
                      <Flame className="h-4 w-4 mr-2 text-fire-primary" />
                      Fire
                    </DropdownMenuItem>
                  )}
                  {category !== 'fresh' && (
                    <DropdownMenuItem onClick={() => onMove?.(id, 'fresh')}>
                      <Sprout className="h-4 w-4 mr-2 text-fresh-primary" />
                      Fresh
                    </DropdownMenuItem>
                  )}
                  {category !== 'forgotten' && (
                    <DropdownMenuItem onClick={() => onMove?.(id, 'forgotten')}>
                      <Ghost className="h-4 w-4 mr-2 text-forgotten-primary" />
                      Forgotten
                    </DropdownMenuItem>
                  )}
                </DropdownMenuSubContent>
              </DropdownMenuSub>

              <DropdownMenuSeparator />

              <DropdownMenuItem
                className="text-destructive"
                onClick={() => onForget?.(accountId)}
              >
                <XCircle className="h-4 w-4 mr-2" />
                Forget About It
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Follow Up Modal */}
      <FollowUpModal
        open={showFollowUpModal}
        onOpenChange={setShowFollowUpModal}
        accountName={accountName}
        onConfirm={handleConfirmFollowUp}
      />

      {/* Snooze Modal */}
      <SnoozeModal
        open={showSnoozeModal}
        onOpenChange={setShowSnoozeModal}
        accountName={accountName}
        onConfirm={handleConfirmSnooze}
      />
    </Card>
  )
}
