'use client'

import { Sprout } from 'lucide-react'
import { OrganizationCard } from '@/components/organization-card'
import { CustomTaskCard } from '@/components/custom-task-card'
import type { AccountCategory, AccountStatus } from '@/lib/db/schema'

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

interface Organization {
  company: string
  contacts: {
    id: string
    accountId: string
    accountName: string
    title: string
    description?: string
    daysSinceContact?: number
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
}

interface FreshSectionProps {
  organizations: Organization[]
  totalContacts: number
  customTasks?: CustomTask[]
  hubspotPortalId?: string | null
  onComplete?: (id: string, followUpDate: Date) => void
  onMove?: (id: string, category: AccountCategory) => void
  onMoveAll?: (ids: string[], category: AccountCategory, fromCategory: AccountCategory, orgName: string) => void
  onForget?: (accountId: string) => void
  onForgetAll?: (accountIds: string[], orgName: string) => void
  onCompleteAll?: (ids: string[], orgName: string, followUpDate: Date) => void
  onUpdateStatus?: (id: string, status: AccountStatus) => void
  onUpdateEmojiTags?: (accountId: string, emojiTags: string[]) => void
  onCompleteCustomTask?: (taskId: string) => void
  onDeleteCustomTask?: (taskId: string) => void
}

export function FreshSection({
  organizations = [],
  totalContacts = 0,
  customTasks = [],
  hubspotPortalId,
  onComplete,
  onMove,
  onMoveAll,
  onForget,
  onForgetAll,
  onCompleteAll,
  onUpdateStatus,
  onUpdateEmojiTags,
  onCompleteCustomTask,
  onDeleteCustomTask,
}: FreshSectionProps) {
  return (
    <div className="space-y-4">
      {/* Section header */}
      <div className="flex items-center gap-3 mb-6">
        <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-fresh-primary/20">
          <Sprout className="h-5 w-5 text-fresh-primary" />
        </div>
        <div>
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            FRESH FOLLOW UPS
            <span className="text-sm font-normal text-fresh-primary bg-fresh-primary/20 px-2 py-0.5 rounded-full">
              {totalContacts} contacts in {organizations.length} orgs
            </span>
          </h2>
          <p className="text-sm text-muted-foreground">
            Accounts that need a fresh touch with valuable content
          </p>
        </div>
      </div>

      {/* Custom tasks (always at top) */}
      {customTasks.length > 0 && onCompleteCustomTask && (
        <div className="mb-4">
          {customTasks.map((task) => (
            <CustomTaskCard
              key={task.id}
              task={task}
              onComplete={onCompleteCustomTask}
              onDelete={onDeleteCustomTask}
            />
          ))}
        </div>
      )}

      {/* Organizations list */}
      {organizations.length === 0 && customTasks.length === 0 ? (
        <div className="text-center py-12 bg-muted/30 rounded-lg">
          <Sprout className="h-12 w-12 mx-auto text-muted-foreground/50 mb-3" />
          <p className="text-muted-foreground">No accounts need freshening up</p>
          <p className="text-sm text-muted-foreground/70">
            All accounts have been recently contacted
          </p>
        </div>
      ) : organizations.length > 0 && (
        <div className="space-y-3">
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
              category="fresh"
              hubspotPortalId={hubspotPortalId || undefined}
              hubspotCompanyId={org.hubspotCompanyId}
              onComplete={onComplete}
              onMove={onMove}
              onMoveAll={onMoveAll}
              onForget={onForget}
              onForgetAll={onForgetAll}
              onCompleteAll={onCompleteAll}
              onUpdateStatus={onUpdateStatus}
              onUpdateEmojiTags={onUpdateEmojiTags}
            />
          ))}
        </div>
      )}
    </div>
  )
}
