'use client'

import { RefreshCw, CheckCircle, XCircle, RotateCcw, Trash2 } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { cn, truncate } from '@/lib/utils'

type SentimentCategory = 'found' | 'lost' | 'flip'

interface LFFItem {
  id: string
  accountId: string
  accountName: string
  email?: string
  company?: string
  sentimentCategory: SentimentCategory
  responseText: string
  responseDate: Date
  suggestedStrategy?: string
  confidenceScore?: number
}

interface LostFoundFlipSectionProps {
  items: LFFItem[]
  onComplete?: (id: string) => void
  onRecategorize?: (id: string, category: SentimentCategory) => void
  onDelete?: (id: string) => void
}

export function LostFoundFlipSection({
  items,
  onComplete,
  onRecategorize,
  onDelete,
}: LostFoundFlipSectionProps) {
  const foundItems = items.filter((i) => i.sentimentCategory === 'found')
  const lostItems = items.filter((i) => i.sentimentCategory === 'lost')
  const flipItems = items.filter((i) => i.sentimentCategory === 'flip')

  const categoryConfig = {
    found: {
      icon: <CheckCircle className="h-5 w-5" />,
      title: 'FOUND',
      subtitle: 'Positive responses',
      bgClass: 'bg-found-light',
      textClass: 'text-found-primary',
      badge: 'found' as const,
    },
    lost: {
      icon: <XCircle className="h-5 w-5" />,
      title: 'LOST',
      subtitle: 'Negative responses',
      bgClass: 'bg-lost-light',
      textClass: 'text-lost-primary',
      badge: 'lost' as const,
    },
    flip: {
      icon: <RotateCcw className="h-5 w-5" />,
      title: 'FLIP',
      subtitle: 'Opportunity to change sentiment',
      bgClass: 'bg-flip-light',
      textClass: 'text-flip-primary',
      badge: 'flip' as const,
    },
  }

  const renderItem = (item: LFFItem) => {
    const config = categoryConfig[item.sentimentCategory]

    return (
      <Card
        key={item.id}
        className={cn(
          'p-4',
          item.sentimentCategory === 'found' && 'card-found',
          item.sentimentCategory === 'lost' && 'card-lost',
          item.sentimentCategory === 'flip' && 'card-flip'
        )}
      >
        <div className="flex items-start gap-4">
          <Checkbox
            onCheckedChange={() => onComplete?.(item.id)}
            className="mt-1"
          />

          <div className="flex-1 min-w-0">
            <div className="flex flex-col gap-1 mb-2">
              <div className="flex items-center gap-2">
                <h4 className="font-semibold">{item.accountName}</h4>
                {item.company && (
                  <span className="text-sm text-muted-foreground">
                    @ {item.company}
                  </span>
                )}
                {item.confidenceScore && (
                  <Badge variant="outline" className="text-xs">
                    {Math.round(item.confidenceScore * 100)}% confidence
                  </Badge>
                )}
              </div>
              {item.email && (
                <span className="text-xs text-muted-foreground">{item.email}</span>
              )}
            </div>

            {/* Response preview */}
            <div className={cn('rounded-lg p-3 mb-3', config.bgClass)}>
              <p className="text-sm italic">
                &ldquo;{truncate(item.responseText, 200)}&rdquo;
              </p>
            </div>

            {/* Recategorize buttons */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Move to:</span>
              {item.sentimentCategory !== 'found' && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 text-xs"
                  onClick={() => onRecategorize?.(item.id, 'found')}
                >
                  <CheckCircle className="h-3 w-3 mr-1 text-found-primary" />
                  Found
                </Button>
              )}
              {item.sentimentCategory !== 'lost' && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 text-xs"
                  onClick={() => onRecategorize?.(item.id, 'lost')}
                >
                  <XCircle className="h-3 w-3 mr-1 text-lost-primary" />
                  Lost
                </Button>
              )}
              {item.sentimentCategory !== 'flip' && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 text-xs"
                  onClick={() => onRecategorize?.(item.id, 'flip')}
                >
                  <RotateCcw className="h-3 w-3 mr-1 text-flip-primary" />
                  Flip
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                className="h-6 text-xs text-destructive hover:text-destructive"
                onClick={() => onDelete?.(item.id)}
              >
                <Trash2 className="h-3 w-3 mr-1" />
                Delete
              </Button>
            </div>
          </div>
        </div>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      {/* Section header */}
      <div className="flex items-center gap-3 mb-6">
        <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-flip-primary/20">
          <RefreshCw className="h-5 w-5 text-flip-primary" />
        </div>
        <div>
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            LOST & FOUND & FLIP
            <span className="text-sm font-normal text-flip-primary bg-flip-primary/20 px-2 py-0.5 rounded-full">
              {items.length}
            </span>
          </h2>
          <p className="text-sm text-muted-foreground">
            Response sentiment categorization and opportunity detection
          </p>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="text-center py-12 bg-muted/30 rounded-lg">
          <RefreshCw className="h-12 w-12 mx-auto text-muted-foreground/50 mb-3" />
          <p className="text-muted-foreground">No responses to categorize</p>
          <p className="text-sm text-muted-foreground/70">
            New responses will appear here for sentiment analysis
          </p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* FOUND column */}
          <div className="space-y-3">
            <div className={cn('flex items-center gap-2 p-3 rounded-lg', categoryConfig.found.bgClass)}>
              <span className={categoryConfig.found.textClass}>
                {categoryConfig.found.icon}
              </span>
              <div>
                <h3 className={cn('font-semibold', categoryConfig.found.textClass)}>
                  {categoryConfig.found.title}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {categoryConfig.found.subtitle}
                </p>
              </div>
              <Badge variant="found" className="ml-auto">
                {foundItems.length}
              </Badge>
            </div>
            <div className="space-y-3">
              {foundItems.map(renderItem)}
            </div>
          </div>

          {/* LOST column */}
          <div className="space-y-3">
            <div className={cn('flex items-center gap-2 p-3 rounded-lg', categoryConfig.lost.bgClass)}>
              <span className={categoryConfig.lost.textClass}>
                {categoryConfig.lost.icon}
              </span>
              <div>
                <h3 className={cn('font-semibold', categoryConfig.lost.textClass)}>
                  {categoryConfig.lost.title}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {categoryConfig.lost.subtitle}
                </p>
              </div>
              <Badge variant="lost" className="ml-auto">
                {lostItems.length}
              </Badge>
            </div>
            <div className="space-y-3">
              {lostItems.map(renderItem)}
            </div>
          </div>

          {/* FLIP column */}
          <div className="space-y-3">
            <div className={cn('flex items-center gap-2 p-3 rounded-lg', categoryConfig.flip.bgClass)}>
              <span className={categoryConfig.flip.textClass}>
                {categoryConfig.flip.icon}
              </span>
              <div>
                <h3 className={cn('font-semibold', categoryConfig.flip.textClass)}>
                  {categoryConfig.flip.title}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {categoryConfig.flip.subtitle}
                </p>
              </div>
              <Badge variant="flip" className="ml-auto">
                {flipItems.length}
              </Badge>
            </div>
            <div className="space-y-3">
              {flipItems.map(renderItem)}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
