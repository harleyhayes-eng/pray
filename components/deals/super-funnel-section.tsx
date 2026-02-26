'use client'

import { useState, useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'
import { Checkbox } from '@/components/ui/checkbox'
import { ExternalLink, Clock, AlertTriangle } from 'lucide-react'
import { formatCurrency } from './deal-card'
import type { Deal } from './deal-card'

interface ChecklistItem {
  id: string
  dealId: string
  itemKey: string
  label: string
  sortOrder: number
  isCompleted: boolean
  completedAt: string | null
  notes: string | null
}

interface SuperFunnelSectionProps {
  deals: Deal[]
  onToggleChecklistItem: (dealId: string, itemId: string, isCompleted: boolean, notes?: string) => void
  onUpdateChecklistNotes: (dealId: string, itemId: string, notes: string) => void
  onAddPilot: () => void
}

// What kind of extra field each checklist item gets
const ITEM_FIELD_CONFIG: Record<string, { type: 'text' | 'email' | 'date'; placeholder: string }> = {
  leader_name_chosen: { type: 'text', placeholder: 'Leader name...' },
  onboarding_call_set: { type: 'date', placeholder: '' },
  leader_form_sent: { type: 'email', placeholder: 'Email sent to...' },
  leader_form_filled: { type: 'date', placeholder: '' },
  billing_set_up: { type: 'date', placeholder: '' },
  sf_campaign_launched: { type: 'date', placeholder: '' },
}

function getMilestones(pilotStartDate: string | Date | null) {
  if (!pilotStartDate) return null
  const start = new Date(pilotStartDate)
  const now = new Date()
  const daysSinceStart = Math.floor((now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24))

  return [
    { label: '30d', targetDay: 30, daysUntil: 30 - daysSinceStart },
    { label: '60d', targetDay: 60, daysUntil: 60 - daysSinceStart },
    { label: '90d', targetDay: 90, daysUntil: 90 - daysSinceStart },
  ]
}

function MilestonePills({ pilotStartDate }: { pilotStartDate: string | Date | null }) {
  const milestones = getMilestones(pilotStartDate)
  if (!milestones) return null

  return (
    <div className="flex gap-1.5">
      {milestones.map(m => {
        const isOverdue = m.daysUntil < 0
        const isApproaching = m.daysUntil >= 0 && m.daysUntil <= 7

        return (
          <span
            key={m.label}
            className={cn(
              'inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium',
              isOverdue && 'bg-red-100 text-red-700',
              isApproaching && !isOverdue && 'bg-amber-100 text-amber-700',
              !isOverdue && !isApproaching && 'bg-gray-100 text-gray-500',
            )}
          >
            {isOverdue && <AlertTriangle className="h-2.5 w-2.5" />}
            {isApproaching && !isOverdue && <Clock className="h-2.5 w-2.5" />}
            {m.label}: {isOverdue ? `${Math.abs(m.daysUntil)}d over` : `${m.daysUntil}d`}
          </span>
        )
      })}
    </div>
  )
}

function ChecklistField({
  item,
  dealId,
  onToggle,
  onUpdateNotes,
  onOptimisticUpdate,
}: {
  item: ChecklistItem
  dealId: string
  onToggle: (dealId: string, itemId: string, isCompleted: boolean, notes?: string) => void
  onUpdateNotes: (dealId: string, itemId: string, notes: string) => void
  onOptimisticUpdate: (itemId: string, updates: Partial<ChecklistItem>) => void
}) {
  const fieldConfig = ITEM_FIELD_CONFIG[item.itemKey]
  const debounceRef = useRef<NodeJS.Timeout>()

  const handleNotesChange = (value: string) => {
    onOptimisticUpdate(item.id, { notes: value })
    // Debounce the API call
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      onUpdateNotes(dealId, item.id, value)
    }, 500)
  }

  const handleCheck = (checked: boolean) => {
    onOptimisticUpdate(item.id, {
      isCompleted: checked,
      completedAt: checked ? new Date().toISOString() : null,
    })
    onToggle(dealId, item.id, checked, item.notes || undefined)
  }

  // Format date for display when showing saved value
  const displayNotes = () => {
    if (!item.notes) return null
    if (fieldConfig?.type === 'date') {
      return new Date(item.notes).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    }
    return item.notes
  }

  return (
    <div className={cn(
      'px-1.5 py-1 rounded transition-colors',
      item.isCompleted ? 'opacity-70' : 'hover:bg-gray-50'
    )}>
      <div className="flex items-center gap-2">
        <Checkbox
          checked={item.isCompleted}
          className="h-3.5 w-3.5 shrink-0"
          onCheckedChange={(checked) => handleCheck(checked === true)}
        />
        <span className={cn(
          'text-xs shrink-0',
          item.isCompleted && 'line-through text-muted-foreground'
        )}>
          {item.label}
        </span>
        {/* Inline field - only shows when checked */}
        {fieldConfig && item.isCompleted && (
          <div className="flex-1 min-w-0">
            {fieldConfig.type === 'date' ? (
              <input
                type="date"
                value={item.notes || ''}
                onChange={(e) => handleNotesChange(e.target.value)}
                className="w-full max-w-[140px] h-5 px-1 text-[11px] bg-transparent border-b border-gray-200 focus:border-deal-primary focus:outline-none text-gray-700"
              />
            ) : (
              <input
                type={fieldConfig.type}
                value={item.notes || ''}
                onChange={(e) => handleNotesChange(e.target.value)}
                placeholder={fieldConfig.placeholder}
                className="w-full h-5 px-1 text-[11px] bg-transparent border-b border-gray-200 focus:border-deal-primary focus:outline-none text-gray-700 placeholder:text-gray-300"
              />
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export function SuperFunnelSection({ deals, onToggleChecklistItem, onUpdateChecklistNotes, onAddPilot }: SuperFunnelSectionProps) {
  const [checklists, setChecklists] = useState<Record<string, ChecklistItem[]>>({})

  useEffect(() => {
    async function fetchChecklists() {
      for (const deal of deals) {
        try {
          const res = await fetch(`/api/deals/${deal.id}/checklist`)
          const data = await res.json()
          setChecklists(prev => ({ ...prev, [deal.id]: data.items || [] }))
        } catch (error) {
          console.error(`Error fetching checklist for deal ${deal.id}:`, error)
        }
      }
    }
    if (deals.length > 0) fetchChecklists()
  }, [deals])

  const optimisticUpdate = (dealId: string, itemId: string, updates: Partial<ChecklistItem>) => {
    setChecklists(prev => ({
      ...prev,
      [dealId]: (prev[dealId] || []).map(i =>
        i.id === itemId ? { ...i, ...updates } : i
      ),
    }))
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl font-bold text-foreground">Super Funnel Triage</h2>
          <p className="text-sm text-muted-foreground">
            {deals.length} active pilot{deals.length !== 1 ? 's' : ''} in onboarding
          </p>
        </div>
        <button
          onClick={onAddPilot}
          className="px-4 py-2 text-sm font-medium bg-orange-500 hover:bg-orange-600 text-white rounded-lg transition-colors"
        >
          + Add Pilot
        </button>
      </div>

      {deals.length === 0 ? (
        <div className="border-2 border-dashed rounded-lg p-12 text-center">
          <p className="text-muted-foreground">
            No active Super Funnel pilots. Click &ldquo;+ Add Pilot&rdquo; to get started.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {deals.map(deal => {
            const items = checklists[deal.id] || []
            const completedCount = items.filter(i => i.isCompleted).length
            const allDone = items.length > 0 && completedCount === items.length

            return (
              <div key={deal.id} className={cn(
                'bg-white border rounded-lg p-3 shadow-sm hover:shadow-md transition-shadow',
                allDone && 'border-green-200 bg-green-50/30',
              )}>
                {/* Header row */}
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-sm truncate">{deal.dealName}</h3>
                      {deal.hubspotUrl && (
                        <a
                          href={deal.hubspotUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-muted-foreground hover:text-deal-primary shrink-0"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      {deal.companyName && <span className="truncate">{deal.companyName}</span>}
                      {deal.companyName && deal.contactName && <span>·</span>}
                      {deal.contactName && <span className="truncate">{deal.contactName}</span>}
                      <span className="text-deal-primary font-medium shrink-0">{formatCurrency(deal.dealValue)}</span>
                    </div>
                  </div>
                  <span className={cn(
                    'text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0',
                    allDone ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600',
                  )}>
                    {completedCount}/{items.length}
                  </span>
                </div>

                {/* Progress bar */}
                <div className="w-full bg-gray-100 rounded-full h-1 mt-2">
                  <div
                    className={cn(
                      'h-1 rounded-full transition-all',
                      allDone ? 'bg-green-500' : 'bg-deal-primary'
                    )}
                    style={{ width: items.length > 0 ? `${(completedCount / items.length) * 100}%` : '0%' }}
                  />
                </div>

                {/* Checklist with inline fields */}
                <div className="mt-2 space-y-0.5">
                  {items.map(item => (
                    <ChecklistField
                      key={item.id}
                      item={item}
                      dealId={deal.id}
                      onToggle={onToggleChecklistItem}
                      onUpdateNotes={onUpdateChecklistNotes}
                      onOptimisticUpdate={(itemId, updates) => optimisticUpdate(deal.id, itemId, updates)}
                    />
                  ))}
                </div>

                {/* Milestone pills */}
                {deal.pilotStartDate && (
                  <div className="mt-2 pt-2 border-t">
                    <MilestonePills pilotStartDate={deal.pilotStartDate} />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
