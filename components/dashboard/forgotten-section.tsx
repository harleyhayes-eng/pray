'use client'

import { Ghost, Sprout } from 'lucide-react'
import { OrganizationCard } from '@/components/organization-card'
import { CustomTaskCard } from '@/components/custom-task-card'
import { Button } from '@/components/ui/button'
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

interface ForgottenSectionProps {
  organizations: Organization[]
  totalContacts: number
  customTasks?: CustomTask[]
  hubspotPortalId?: string | null
  onComplete?: (id: string, followUpDate: Date) => void
  onMove?: (id: string, category: AccountCategory) => void
  onMoveAll?: (ids: string[], category: AccountCategory, fromCategory: AccountCategory, orgName: string) => void
  onForget?: (accountId: string) => void
  onForgetAllOrg?: (accountIds: string[], orgName: string) => void
  onCompleteAll?: (ids: string[], orgName: string, followUpDate: Date) => void
  onReviveAll?: () => void
  onForgetAllSection?: () => void
  onUpdateStatus?: (id: string, status: AccountStatus) => void
  onUpdateEmojiTags?: (accountId: string, emojiTags: string[]) => void
  onCompleteCustomTask?: (taskId: string) => void
  onDeleteCustomTask?: (taskId: string) => void
}

export function ForgottenSection({
  organizations = [],
  totalContacts = 0,
  customTasks = [],
  hubspotPortalId,
  onComplete,
  onMove,
  onMoveAll,
  onForget,
  onForgetAllOrg,
  onCompleteAll,
  onReviveAll,
  onForgetAllSection,
  onUpdateStatus,
  onUpdateEmojiTags,
  onCompleteCustomTask,
  onDeleteCustomTask,
}: ForgottenSectionProps) {
  return (
    <div className="space-y-4">
      {/* Section header */}
      <div className="flex items-center gap-3 mb-6">
        <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-forgotten-primary/20">
          <Ghost className="h-5 w-5 text-forgotten-primary" />
        </div>
        <div>
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            FORGOTTEN FOLLOW UPS
            <span className="text-sm font-normal text-forgotten-primary bg-forgotten-primary/20 px-2 py-0.5 rounded-full">
              {totalContacts} contacts in {organizations.length} orgs
            </span>
          </h2>
          <p className="text-sm text-muted-foreground">
            Accounts that appear abandoned after initial outreach
          </p>
        </div>
      </div>

      {/* Bulk actions */}
      {organizations.length > 0 && (
        <div className="flex items-center gap-2 p-3 bg-muted/50 rounded-lg">
          <span className="text-sm text-muted-foreground">Bulk actions:</span>
          <Button variant="ghost" size="sm" className="h-7" onClick={onReviveAll}>
            <Sprout className="h-3 w-3 mr-1 text-fresh-primary" />
            Revive All
          </Button>
          <Button variant="ghost" size="sm" className="h-7 text-destructive" onClick={onForgetAllSection}>
            Forget All
          </Button>
        </div>
      )}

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
          <Ghost className="h-12 w-12 mx-auto text-muted-foreground/50 mb-3" />
          <p className="text-muted-foreground">No forgotten accounts</p>
          <p className="text-sm text-muted-foreground/70">
            All accounts have been followed up on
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
              category="forgotten"
              hubspotPortalId={hubspotPortalId || undefined}
              hubspotCompanyId={org.hubspotCompanyId}
              onComplete={onComplete}
              onMove={onMove}
              onMoveAll={onMoveAll}
              onForget={onForget}
              onForgetAll={onForgetAllOrg}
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
