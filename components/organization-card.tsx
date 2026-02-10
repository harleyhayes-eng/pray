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
  Pencil,
  Check,
  X,
  Clock,
  Instagram,
} from 'lucide-react'
import { Input } from '@/components/ui/input'
import type { AccountCategory, AccountStatus } from '@/lib/db/schema'
import { ContactActivityModal } from '@/components/contact-activity-modal'
import { FollowUpModal } from '@/components/follow-up-modal'
import { SnoozeModal } from '@/components/snooze-modal'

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
  hasNewOwnership?: boolean
  emojiTags?: string[]
  totalTouchesCount?: number
  oldestDaysSinceContact: number
  newestDaysSinceContact: number
  category: AccountCategory
  hubspotPortalId?: string
  hubspotCompanyId?: string | null
  onComplete?: (id: string, followUpDate: Date) => void
  onMove?: (id: string, category: AccountCategory) => void
  onMoveAll?: (ids: string[], category: AccountCategory, fromCategory: AccountCategory, orgName: string) => void
  onForget?: (accountId: string) => void
  onForgetAll?: (accountIds: string[], orgName: string) => void
  onCompleteAll?: (ids: string[], orgName: string, followUpDate: Date) => void
  onUpdateStatus?: (id: string, status: AccountStatus) => void
  onUpdateEmojiTags?: (accountId: string, emojiTags: string[]) => void
  onUpdateCompany?: (accountId: string, newCompany: string) => void
  onSnooze?: (id: string, snoozeUntil: Date) => void
}

export function OrganizationCard({
  company,
  contacts,
  totalDealValue,
  hasDeal,
  hasNewOwnership,
  emojiTags: initialEmojiTags = [],
  totalTouchesCount,
  oldestDaysSinceContact,
  newestDaysSinceContact,
  category,
  hubspotPortalId,
  hubspotCompanyId,
  onComplete,
  onMove,
  onMoveAll,
  onForget,
  onForgetAll,
  onCompleteAll,
  onUpdateStatus,
  onUpdateEmojiTags,
  onUpdateCompany,
  onSnooze,
}: OrganizationCardProps) {
  const [isExpanded, setIsExpanded] = useState(false)
  const [completedContacts, setCompletedContacts] = useState<Set<string>>(new Set())
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)

  // Company name editing state
  const [isEditingCompany, setIsEditingCompany] = useState(false)
  const [editedCompany, setEditedCompany] = useState(company)
  const [displayCompany, setDisplayCompany] = useState(company)

  // Follow-up modal state
  const [showFollowUpModal, setShowFollowUpModal] = useState(false)
  const [pendingCompleteId, setPendingCompleteId] = useState<string | null>(null)
  const [isCompleteAll, setIsCompleteAll] = useState(false)

  // Snooze modal state
  const [showSnoozeModal, setShowSnoozeModal] = useState(false)
  const [pendingSnoozeId, setPendingSnoozeId] = useState<string | null>(null)

  // Get org status from first contact (they should all be the same for an org)
  const [orgStatus, setOrgStatus] = useState<AccountStatus>(
    contacts[0]?.accountStatus || 'prospect'
  )

  // Emoji tags state
  const [emojiTags, setEmojiTags] = useState<string[]>(initialEmojiTags)
  const availableEmojis = [
    { emoji: '📅', label: "Demo'd" },
    { emoji: '📺', label: 'TV' },
    { emoji: '🎙️', label: 'Radio' },
    { emoji: '🤝', label: 'Pushpay' },
    { emoji: 'instagram', label: 'IG Responded', isIcon: true },
  ]

  // Render tag (emoji or icon)
  const renderTag = (tag: string, size: 'sm' | 'lg' = 'lg') => {
    if (tag === 'instagram') {
      return <Instagram className={size === 'lg' ? 'h-5 w-5 text-pink-500' : 'h-4 w-4 text-pink-500'} />
    }
    return <span className={size === 'lg' ? 'text-lg' : 'text-base'}>{tag}</span>
  }

  const toggleEmoji = async (emoji: string) => {
    const newTags = emojiTags.includes(emoji)
      ? emojiTags.filter(t => t !== emoji)
      : [...emojiTags, emoji]

    setEmojiTags(newTags)

    // Update via API using first contact's accountId
    const accountId = contacts[0]?.accountId
    if (accountId) {
      try {
        await fetch(`/api/accounts/${accountId}/emoji-tags`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ emojiTags: newTags }),
        })
        onUpdateEmojiTags?.(accountId, newTags)
      } catch (error) {
        console.error('Failed to update emoji tags:', error)
        // Revert on error
        setEmojiTags(emojiTags)
      }
    }
  }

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

  const handleSnoozeClick = (id: string) => {
    setPendingSnoozeId(id)
    setShowSnoozeModal(true)
  }

  const handleConfirmSnooze = (snoozeUntil: Date) => {
    if (pendingSnoozeId) {
      onSnooze?.(pendingSnoozeId, snoozeUntil)
    }
    setShowSnoozeModal(false)
    setPendingSnoozeId(null)
  }

  const handleSaveCompanyName = async () => {
    if (editedCompany.trim() === '' || editedCompany === displayCompany) {
      setIsEditingCompany(false)
      setEditedCompany(displayCompany)
      return
    }

    // Update all contacts in this org
    for (const contact of contacts) {
      try {
        await fetch(`/api/accounts/${contact.accountId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ company: editedCompany.trim() }),
        })
      } catch (error) {
        console.error('Failed to update company name:', error)
      }
    }

    setDisplayCompany(editedCompany.trim())
    setIsEditingCompany(false)
    onUpdateCompany?.(contacts[0]?.accountId, editedCompany.trim())
  }

  const handleCancelEditCompany = () => {
    setIsEditingCompany(false)
    setEditedCompany(displayCompany)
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
              {/* Emoji tags display and dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild onClick={e => e.stopPropagation()}>
                  <button className="flex items-center gap-1 px-2 py-1 rounded hover:bg-muted/50 transition-colors min-w-[60px]">
                    {emojiTags.length > 0 ? (
                      <span className="flex items-center gap-1">
                        {emojiTags.map((tag, i) => (
                          <span key={i}>{renderTag(tag)}</span>
                        ))}
                      </span>
                    ) : (
                      <span className="text-muted-foreground text-sm">+ Tag</span>
                    )}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-48">
                  {availableEmojis.map(({ emoji, label }) => (
                    <DropdownMenuItem
                      key={emoji}
                      onClick={(e) => {
                        e.stopPropagation()
                        toggleEmoji(emoji)
                      }}
                      className="flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        {renderTag(emoji, 'sm')}
                        {label}
                      </span>
                      {emojiTags.includes(emoji) && (
                        <span className="text-green-600">✓</span>
                      )}
                    </DropdownMenuItem>
                  ))}
                  {emojiTags.length > 0 && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={(e) => {
                          e.stopPropagation()
                          setEmojiTags([])
                          const accountId = contacts[0]?.accountId
                          if (accountId) {
                            fetch(`/api/accounts/${accountId}/emoji-tags`, {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ emojiTags: [] }),
                            })
                            onUpdateEmojiTags?.(accountId, [])
                          }
                        }}
                        className="text-destructive"
                      >
                        Clear all
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
              {hasNewOwnership && (
                <Badge className="bg-emerald-500 text-white hover:bg-emerald-600 shrink-0 animate-pulse">
                  NEW
                </Badge>
              )}
              {hasDeal && (
                <Badge className="bg-amber-500 text-white hover:bg-amber-600 shrink-0">
                  <DollarSign className="h-3 w-3 mr-1" />
                  Existing Deal
                </Badge>
              )}
              {isEditingCompany ? (
                <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                  <Input
                    value={editedCompany}
                    onChange={(e) => setEditedCompany(e.target.value)}
                    className="h-7 text-lg font-semibold w-64"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveCompanyName()
                      if (e.key === 'Escape') handleCancelEditCompany()
                    }}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-green-600 hover:text-green-700"
                    onClick={handleSaveCompanyName}
                  >
                    <Check className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-red-600 hover:text-red-700"
                    onClick={handleCancelEditCompany}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-1 group">
                  <h3 className="font-semibold text-foreground truncate text-lg">
                    {displayCompany}
                  </h3>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={(e) => {
                      e.stopPropagation()
                      setIsEditingCompany(true)
                    }}
                  >
                    <Pencil className="h-3 w-3 text-muted-foreground" />
                  </Button>
                </div>
              )}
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
                {/* Company-level HubSpot link (preferred) or fallback to first contact */}
                {(hubspotCompanyId && hubspotPortalId) ? (
                  <>
                    <DropdownMenuItem asChild>
                      <a
                        href={`https://app.hubspot.com/contacts/${hubspotPortalId}/record/0-2/${hubspotCompanyId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ExternalLink className="h-4 w-4 mr-2" />
                        View Company in HubSpot
                      </a>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                ) : contacts[0]?.hubspotUrl && (
                  <>
                    <DropdownMenuItem asChild>
                      <a
                        href={contacts[0].hubspotUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ExternalLink className="h-4 w-4 mr-2" />
                        View in HubSpot
                      </a>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                )}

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
                onSnooze={handleSnoozeClick}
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
          id: selectedContact.accountId,  // Internal account ID for transcripts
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

      {/* Snooze Modal */}
      <SnoozeModal
        open={showSnoozeModal}
        onOpenChange={(open) => {
          setShowSnoozeModal(open)
          if (!open) {
            setPendingSnoozeId(null)
          }
        }}
        accountName={pendingSnoozeId ? contacts.find(c => c.id === pendingSnoozeId)?.accountName || company : company}
        onConfirm={handleConfirmSnooze}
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
  onSnooze?: (id: string) => void
  onClick?: () => void
}

function ContactRow({
  contact,
  category,
  isCompleted,
  onComplete,
  onMove,
  onForget,
  onSnooze,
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

            <DropdownMenuItem onClick={() => onSnooze?.(contact.id)}>
              <Clock className="h-4 w-4 mr-2 text-amber-500" />
              Snooze...
            </DropdownMenuItem>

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
