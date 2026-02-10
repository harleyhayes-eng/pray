'use client'

import { useState } from 'react'
import { CheckCircle2, ChevronDown, ChevronRight } from 'lucide-react'
import { OrganizationCard } from '@/components/organization-card'
import type { AccountCategory, AccountStatus } from '@/lib/db/schema'

interface Organization {
  company: string
  contacts: {
    id: string
    accountId: string
    accountName: string
    title: string
    description?: string
    daysSinceContact?: number
    dueDate?: string
    email?: string
    phone?: string
    hubspotId?: string
    dealValue?: number
    dealStage?: string
    hasDeal?: boolean
    touchesCount?: number
    isNewOwnership?: boolean
    emojiTags?: string[]
  }[]
  totalDealValue: number
  hasDeal?: boolean
  hasNewOwnership?: boolean
  emojiTags?: string[]
  totalTouchesCount?: number
  oldestDaysSinceContact: number
  newestDaysSinceContact: number
  hubspotCompanyId?: string | null
  nextFollowUpDate?: string
}

interface CompletedSectionProps {
  organizations: Organization[]
  totalContacts: number
  hubspotPortalId?: string | null
  onMove?: (id: string, category: AccountCategory) => void
  onUpdateStatus?: (id: string, status: AccountStatus) => void
  onUpdateEmojiTags?: (accountId: string, emojiTags: string[]) => void
  onReopen?: (id: string) => void
}

export function CompletedSection({
  organizations = [],
  totalContacts = 0,
  hubspotPortalId,
  onMove,
  onUpdateStatus,
  onUpdateEmojiTags,
  onReopen,
}: CompletedSectionProps) {
  const [isExpanded, setIsExpanded] = useState(false)

  if (organizations.length === 0) {
    return null // Don't show section if no completed tasks
  }

  return (
    <div className="space-y-4">
      {/* Section header - clickable to expand/collapse */}
      <div
        className="flex items-center gap-3 mb-6 cursor-pointer"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-muted">
          <CheckCircle2 className="h-5 w-5 text-muted-foreground" />
        </div>
        <div className="flex-1">
          <h2 className="text-xl font-bold text-muted-foreground flex items-center gap-2">
            COMPLETED
            <span className="text-sm font-normal text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
              {totalContacts} contacts in {organizations.length} orgs
            </span>
          </h2>
          <p className="text-sm text-muted-foreground">
            Recently completed - waiting to resurface
          </p>
        </div>
        <div className="text-muted-foreground">
          {isExpanded ? (
            <ChevronDown className="h-5 w-5" />
          ) : (
            <ChevronRight className="h-5 w-5" />
          )}
        </div>
      </div>

      {/* Organizations list - only show when expanded */}
      {isExpanded && (
        <div className="space-y-3 opacity-60">
          {organizations.map((org) => (
            <OrganizationCard
              key={org.company}
              company={org.company}
              contacts={org.contacts}
              totalDealValue={org.totalDealValue}
              hasDeal={org.hasDeal}
              hasNewOwnership={org.hasNewOwnership}
              emojiTags={org.emojiTags}
              totalTouchesCount={org.totalTouchesCount}
              oldestDaysSinceContact={org.oldestDaysSinceContact}
              newestDaysSinceContact={org.newestDaysSinceContact}
              category="fresh" // Use fresh styling for completed
              hubspotPortalId={hubspotPortalId || undefined}
              hubspotCompanyId={org.hubspotCompanyId}
              onMove={onMove}
              onUpdateStatus={onUpdateStatus}
              onUpdateEmojiTags={onUpdateEmojiTags}
            />
          ))}
        </div>
      )}
    </div>
  )
}
