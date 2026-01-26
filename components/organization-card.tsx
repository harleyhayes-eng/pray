'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'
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
  ChevronDown,
  ChevronRight,
  Building2,
  Users,
  DollarSign,
  ArrowRight,
} from 'lucide-react'
import type { AccountCategory, AccountStatus } from '@/lib/db/schema'
import { ContactActivityModal } from '@/components/contact-activity-modal'
import { FollowUpModal } from '@/components/follow-up-modal'

interface Contact {
  id: string
  accountId: string
  accountName: string
  title: string
  description?: string
  daysSinceContact?: number
  email?: string
  phone?: string
  hubspotId?: string
  hubspotUrl?: string
  dealValue?: number
  dealStage?: string
  hasDeal?: boolean
  touchesCount?: number
  accountStatus?: AccountStatus
}

const statusConfig: Record<AccountStatus, { label: string; color: string }> = {
  prospect: { label: 'Prospect', color: 'bg-blue-100 text-blue-700' },
  client: { label: 'Client', color: 'bg-green-100 text-green-700' },
  churned: { label: 'Churned', color: 'bg-orange-100 text-orange-700' },
  disqualified: { label: 'Disqualified', color: 'bg-gray-100 text-gray-700' },
}

export interface OrganizationCardProps {
  company: string
  contacts: Contact[]
  totalDealValue: number
  hasDeal?: boolean
  totalTouchesCount?: number
  oldestDaysSinceContact: number
  newestDaysSinceContact: number
  category: AccountCategory
  hubspotPortalId?: string
  onComplete?: (id: string, followUpDate: Date) => void
  onMove?: (id: string, category: AccountCategory) => void
  onMoveAll?: (ids: string[], category: AccountCategory, fromCategory: AccountCategory, orgName: string) => void
  onForget?: (accountId: string) => void
  onForgetAll?: (accountIds: string[], orgName: string) => void
  onCompleteAll?: (ids: string[], orgName: string, followUpDate: Date) => void
  onUpdateStatus?: (id: string, status: AccountStatus) => void
}

export function OrganizationCard({
  company,
  contacts,
  totalDealValue,
  hasDeal,
  totalTouchesCount,
  oldestDaysSinceContact,
  newestDaysSinceContact,
  category,
  hubspotPortalId,
  onComplete,
  onMove,
  onMoveAll,
  onForget,
  onForgetAll,
  onCompleteAll,
  onUpdateStatus,
}: OrganizationCardProps) {
  const [isExpanded, setIsExpanded] = useState(false)
  const [completedContacts, setCompletedContacts] = useState<Set<string>>(new Set())
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)

  // Follow-up modal state
  const [showFollowUpModal, setShowFollowUpModal] = useState(false)
  const [pendingCompleteId, setPendingCompleteId] = useState<string | null>(null)
  const [isCompleteAll, setIsCompleteAll] = useState(false)

  // Get org status from first contact (they should all be the same for an org)
  const [orgStatus, setOrgStatus] = useState<AccountStatus>(
    contacts[0]?.accountStatus || 'prospect'
  )

  const handleContactClick = (contact: Contact) => {
    setSelectedContact(contact)
    setIsModalOpen(true)
  }

  const handleUpdateOrgStatus = (newStatus: AccountStatus) => {
    setOrgStatus(newStatus)
    // Update all contacts in this org
    contacts.forEach(contact => {
      onUpdateStatus?.(contact.id, newStatus)
    })
  }

  const handleCompleteContactClick = (id: string) => {
    setPendingCompleteId(id)
    setIsCompleteAll(false)
    setShowFollowUpModal(true)
  }

  const handleCompleteAllClick = () => {
    setIsCompleteAll(true)
    setPendingCompleteId(null)
    setShowFollowUpModal(true)
  }

  const handleConfirmFollowUp = (followUpDate: Date) => {
    if (isCompleteAll) {
      const ids = contacts.map(c => c.id)
      setCompletedContacts(new Set(ids))
      setTimeout(() => {
        onCompleteAll?.(ids, company, followUpDate)
      }, 300)
    } else if (pendingCompleteId) {
      setCompletedContacts(prev => new Set([...prev, pendingCompleteId]))
      setTimeout(() => {
        onComplete?.(pendingCompleteId, followUpDate)
      }, 300)
    }
    setShowFollowUpModal(false)
    setPendingCompleteId(null)
    setIsCompleteAll(false)
  }

  const handleMoveAll = (toCategory: AccountCategory) => {
    const ids = contacts.map(c => c.id)
    onMoveAll?.(ids, toCategory, category, company)
  }

  const handleForgetAll = () => {
    const accountIds = contacts.map(c => c.accountId)
    onForgetAll?.(accountIds, company)
  }

  const categoryConfig = {
    fire: {
      cardClass: 'border-l-4 border-l-fire-primary bg-fire-primary/5 hover:bg-fire-primary/10',
      expandedClass: 'bg-fire-primary/5',
      badge: 'fire' as const,
      icon: <Flame className="h-4 w-4 text-fire-primary" />,
    },
    fresh: {
      cardClass: 'border-l-4 border-l-fresh-primary bg-fresh-primary/5 hover:bg-fresh-primary/10',
      expandedClass: 'bg-fresh-primary/5',
      badge: 'fresh' as const,
      icon: <Sprout className="h-4 w-4 text-fresh-primary" />,
    },
    forgotten: {
      cardClass: 'border-l-4 border-l-forgotten-primary bg-forgotten-primary/5 hover:bg-forgotten-primary/10',
      expandedClass: 'bg-forgotten-primary/5',
      badge: 'forgotten' as const,
      icon: <Ghost className="h-4 w-4 text-forgotten-primary" />,
    },
    found: {
      cardClass: 'border-l-4 border-l-found-primary bg-found-primary/5',
      expandedClass: 'bg-found-primary/5',
      badge: 'found' as const,
      icon: null,
    },
    lost: {
      cardClass: 'border-l-4 border-l-lost-primary bg-lost-primary/5',
      expandedClass: 'bg-lost-primary/5',
      badge: 'lost' as const,
      icon: null,
    },
    flip: {
      cardClass: 'border-l-4 border-l-flip-primary bg-flip-primary/5',
      expandedClass: 'bg-flip-primary/5',
      badge: 'flip' as const,
      icon: null,
    },
  }

  const config = categoryConfig[category]
  const allCompleted = contacts.every(c => completedContacts.has(c.id))

  return (
    <Card className={cn('transition-all duration-200', config.cardClass, allCompleted && 'opacity-50')}>
      {/* Organization Header - Always visible */}
      <div
        className="p-4 cursor-pointer"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex items-center gap-4">
          {/* Expand/Collapse indicator */}
          <div className="text-muted-foreground">
            {isExpanded ? (
              <ChevronDown className="h-5 w-5" />
            ) : (
              <ChevronRight className="h-5 w-5" />
            )}
          </div>

          {/* Organization icon */}
          <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-muted">
            <Building2 className="h-5 w-5 text-muted-foreground" />
          </div>

          {/* Organization info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-3">
              {hasDeal && (
                <Badge className="bg-amber-500 text-white hover:bg-amber-600 shrink-0">
                  <DollarSign className="h-3 w-3 mr-1" />
                  Existing Deal
                </Badge>
              )}
              <h3 className="font-semibold text-foreground truncate text-lg">
                {company}
              </h3>
              {/* Organization Status Badge with dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild onClick={e => e.stopPropagation()}>
                  <button className={cn('px-2 py-0.5 text-xs font-medium rounded-full cursor-pointer hover:opacity-80', statusConfig[orgStatus].color)}>
                    {statusConfig[orgStatus].label}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  {(Object.keys(statusConfig) as AccountStatus[]).map((s) => (
                    <DropdownMenuItem
                      key={s}
                      onClick={(e) => {
                        e.stopPropagation()
                        handleUpdateOrgStatus(s)
                      }}
                      className={orgStatus === s ? 'bg-muted' : ''}
                    >
                      <span className={cn('w-2 h-2 rounded-full mr-2', statusConfig[s].color.split(' ')[0])} />
                      {statusConfig[s].label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <Badge variant="outline" className="shrink-0">
                <Users className="h-3 w-3 mr-1" />
                {contacts.length} {contacts.length === 1 ? 'contact' : 'contacts'}
              </Badge>
            </div>

            <div className="flex items-center gap-4 mt-1 text-sm text-muted-foreground">
              {totalDealValue > 0 && (
                <span className="flex items-center gap-1">
                  <DollarSign className="h-3 w-3" />
                  {totalDealValue.toLocaleString()}
                </span>
              )}
              <span>
                {oldestDaysSinceContact === newestDaysSinceContact
                  ? `${oldestDaysSinceContact} days ago`
                  : `${newestDaysSinceContact}-${oldestDaysSinceContact} days ago`}
              </span>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
            {(totalTouchesCount || 0) > 0 && (
              <Badge variant="secondary" className="h-8 px-3">
                {totalTouchesCount} {totalTouchesCount === 1 ? 'touch' : 'touches'}
              </Badge>
            )}
            <Button
              variant="outline"
              size="sm"
              className="h-8"
              onClick={handleCompleteAllClick}
            >
              Complete All
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8">
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem>
                  <ExternalLink className="h-4 w-4 mr-2" />
                  View in CRM
                </DropdownMenuItem>

                <DropdownMenuSeparator />

                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <ArrowRight className="h-4 w-4 mr-2" />
                    Move all to...
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    {category !== 'fire' && (
                      <DropdownMenuItem onClick={() => handleMoveAll('fire')}>
                        <Flame className="h-4 w-4 mr-2 text-fire-primary" />
                        Fire
                      </DropdownMenuItem>
                    )}
                    {category !== 'fresh' && (
                      <DropdownMenuItem onClick={() => handleMoveAll('fresh')}>
                        <Sprout className="h-4 w-4 mr-2 text-fresh-primary" />
                        Fresh
                      </DropdownMenuItem>
                    )}
                    {category !== 'forgotten' && (
                      <DropdownMenuItem onClick={() => handleMoveAll('forgotten')}>
                        <Ghost className="h-4 w-4 mr-2 text-forgotten-primary" />
                        Forgotten
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>

                <DropdownMenuSeparator />

                <DropdownMenuItem
                  className="text-destructive"
                  onClick={handleForgetAll}
                >
                  <XCircle className="h-4 w-4 mr-2" />
                  Forget All
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* Expanded Contacts */}
      {isExpanded && (
        <div className={cn('border-t px-4 pb-4', config.expandedClass)}>
          <div className="space-y-2 pt-3">
            {contacts.map((contact) => (
              <ContactRow
                key={contact.id}
                contact={contact}
                category={category}
                isCompleted={completedContacts.has(contact.id)}
                onComplete={handleCompleteContactClick}
                onMove={onMove}
                onForget={onForget}
                onClick={() => handleContactClick(contact)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Contact Activity Modal */}
      <ContactActivityModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        contact={selectedContact ? {
          accountName: selectedContact.accountName,
          email: selectedContact.email,
          phone: selectedContact.phone,
          hubspotId: selectedContact.hubspotId,
          company: company,
          category: category,
          daysSinceContact: selectedContact.daysSinceContact,
          touchesCount: selectedContact.touchesCount || totalTouchesCount,
          hasDeal: selectedContact.hasDeal || hasDeal,
        } : null}
      />

      {/* Follow Up Modal */}
      <FollowUpModal
        open={showFollowUpModal}
        onOpenChange={(open) => {
          setShowFollowUpModal(open)
          if (!open) {
            setPendingCompleteId(null)
            setIsCompleteAll(false)
          }
        }}
        accountName={isCompleteAll ? `all ${contacts.length} contacts at ${company}` : (pendingCompleteId ? contacts.find(c => c.id === pendingCompleteId)?.accountName || company : company)}
        onConfirm={handleConfirmFollowUp}
      />
    </Card>
  )
}

interface ContactRowProps {
  contact: Contact
  category: AccountCategory
  isCompleted: boolean
  onComplete?: (id: string) => void
  onMove?: (id: string, category: AccountCategory) => void
  onForget?: (accountId: string) => void
  onClick?: () => void
}

function ContactRow({
  contact,
  category,
  isCompleted,
  onComplete,
  onMove,
  onForget,
  onClick,
}: ContactRowProps) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 p-3 rounded-lg bg-background/50 transition-all cursor-pointer hover:bg-background/80',
        isCompleted && 'opacity-50'
      )}
      onClick={onClick}
    >
      <div onClick={e => e.stopPropagation()}>
        <Checkbox
          checked={isCompleted}
          onCheckedChange={() => onComplete?.(contact.id)}
        />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-medium text-foreground truncate">
            {contact.accountName}
          </span>
          {contact.dealValue && contact.dealValue > 0 && (
            <Badge variant="outline" className="text-xs">
              ${contact.dealValue.toLocaleString()}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5">
          <span>{contact.title}</span>
          {contact.daysSinceContact !== undefined && (
            <span>{contact.daysSinceContact} days</span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
        {contact.email && (
          <Button variant="ghost" size="icon" className="h-7 w-7" asChild>
            <a href={`mailto:${contact.email}`}>
              <Mail className="h-3.5 w-3.5" />
            </a>
          </Button>
        )}
        {contact.phone && (
          <Button variant="ghost" size="icon" className="h-7 w-7" asChild>
            <a href={`tel:${contact.phone}`}>
              <Phone className="h-3.5 w-3.5" />
            </a>
          </Button>
        )}
        {contact.hubspotUrl && (
          <Button variant="ghost" size="icon" className="h-7 w-7" asChild>
            <a
              href={contact.hubspotUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="View in HubSpot"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </Button>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-7 w-7">
              <MoreVertical className="h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <ArrowRight className="h-4 w-4 mr-2" />
                Move to...
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {category !== 'fire' && (
                  <DropdownMenuItem onClick={() => onMove?.(contact.id, 'fire')}>
                    <Flame className="h-4 w-4 mr-2 text-fire-primary" />
                    Fire
                  </DropdownMenuItem>
                )}
                {category !== 'fresh' && (
                  <DropdownMenuItem onClick={() => onMove?.(contact.id, 'fresh')}>
                    <Sprout className="h-4 w-4 mr-2 text-fresh-primary" />
                    Fresh
                  </DropdownMenuItem>
                )}
                {category !== 'forgotten' && (
                  <DropdownMenuItem onClick={() => onMove?.(contact.id, 'forgotten')}>
                    <Ghost className="h-4 w-4 mr-2 text-forgotten-primary" />
                    Forgotten
                  </DropdownMenuItem>
                )}
              </DropdownMenuSubContent>
            </DropdownMenuSub>

            <DropdownMenuSeparator />

            <DropdownMenuItem
              className="text-destructive"
              onClick={() => onForget?.(contact.accountId)}
            >
              <XCircle className="h-4 w-4 mr-2" />
              Forget About It
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}
