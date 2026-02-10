'use client'

import { useState, useEffect } from 'react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Mail,
  Phone,
  Calendar,
  StickyNote,
  CheckSquare,
  ExternalLink,
  RefreshCw,
  ArrowDownLeft,
  ArrowUpRight,
  Linkedin,
  Instagram,
  MessageSquare,
  Sparkles,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  Plus,
  Loader2,
  Lightbulb,
  ListChecks,
} from 'lucide-react'
import type { AccountCategory } from '@/lib/db/schema'

interface Activity {
  id: string
  type: 'email' | 'call' | 'meeting' | 'note' | 'task' | 'linkedin'
  timestamp: string
  subject?: string
  body?: string
  direction?: string
  duration?: string
  status?: string
}

interface LeadInfo {
  name: string
  label?: string
  stage?: string
  pipeline?: string
  company?: string
  createdAt?: string
  lastModified?: string
}

interface SuggestedAction {
  actionType: 'email' | 'call' | 'linkedin' | 'instagram' | 'text'
  reasoning: string
  subject?: string
  copy: string
  callToAction: string
}

interface Transcript {
  id: string
  title: string
  transcript: string
  summary?: string
  sentiment?: 'positive' | 'negative' | 'neutral'
  keyPoints: string[]
  actionItems: string[]
  suggestedNextSteps: string[]
  meetingDate?: Date | string
  duration?: number
  isAnalyzed: boolean
}

interface ContactActivityModalProps {
  isOpen: boolean
  onClose: () => void
  contact: {
    id?: string  // internal account ID for transcripts
    accountName: string
    email?: string
    phone?: string
    hubspotId?: string
    hubspotUrl?: string
    company?: string
    category?: AccountCategory
    daysSinceContact?: number
    touchesCount?: number
    hasDeal?: boolean
  } | null
}

export function ContactActivityModal({
  isOpen,
  onClose,
  contact,
}: ContactActivityModalProps) {
  const [activities, setActivities] = useState<Activity[]>([])
  const [leadInfo, setLeadInfo] = useState<LeadInfo | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [suggestedAction, setSuggestedAction] = useState<SuggestedAction | null>(null)
  const [isLoadingSuggestion, setIsLoadingSuggestion] = useState(false)
  const [copiedField, setCopiedField] = useState<'subject' | 'copy' | null>(null)
  const [isSuggestionExpanded, setIsSuggestionExpanded] = useState(true)

  // Transcript state
  const [transcripts, setTranscripts] = useState<Transcript[]>([])
  const [isLoadingTranscripts, setIsLoadingTranscripts] = useState(false)
  const [transcriptError, setTranscriptError] = useState<string | null>(null)
  const [showAddTranscript, setShowAddTranscript] = useState(false)
  const [newTranscriptTitle, setNewTranscriptTitle] = useState('')
  const [newTranscriptText, setNewTranscriptText] = useState('')
  const [isSubmittingTranscript, setIsSubmittingTranscript] = useState(false)
  const [expandedTranscriptId, setExpandedTranscriptId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState('activity')

  // Fetch suggested action
  useEffect(() => {
    const loadSuggestedAction = async () => {
      if (!contact) return

      setIsLoadingSuggestion(true)
      setSuggestedAction(null)

      try {
        const params = new URLSearchParams({
          category: contact.category || 'fresh',
          daysSinceContact: String(contact.daysSinceContact || 0),
          touchesCount: String(contact.touchesCount || 0),
          hasDeal: String(contact.hasDeal || false),
          contactName: contact.accountName,
          company: contact.company || 'your organization',
          hasEmail: String(!!contact.email),
          hasPhone: String(!!contact.phone),
        })

        const res = await fetch(`/api/contacts/${contact.hubspotId || 'unknown'}/suggested-action?${params}`)
        const data = await res.json()

        if (data.suggestedAction) {
          setSuggestedAction(data.suggestedAction)
        }
      } catch {
        // Silently fail - suggested action is optional
      } finally {
        setIsLoadingSuggestion(false)
      }
    }

    if (isOpen && contact) {
      loadSuggestedAction()
    }
  }, [isOpen, contact])

  useEffect(() => {
    const loadActivities = async () => {
      if (!contact?.hubspotId) return

      setIsLoading(true)
      setError(null)
      setLeadInfo(null)

      try {
        const res = await fetch(`/api/contacts/${contact.hubspotId}/activities`)
        const data = await res.json()

        if (data.error) {
          setError(data.error)
        } else {
          setActivities(data.activities || [])
          setLeadInfo(data.leadInfo || null)
        }
      } catch (e) {
        setError('Failed to load activities')
      } finally {
        setIsLoading(false)
      }
    }

    if (isOpen && contact?.hubspotId) {
      loadActivities()
    }
  }, [isOpen, contact?.hubspotId])

  // Fetch transcripts
  useEffect(() => {
    const loadTranscripts = async () => {
      if (!contact?.id) return

      setIsLoadingTranscripts(true)
      setTranscriptError(null)

      try {
        const res = await fetch(`/api/transcripts?accountId=${contact.id}`)
        const data = await res.json()

        if (data.error) {
          setTranscriptError(data.error)
        } else {
          setTranscripts(data.transcripts || [])
        }
      } catch {
        setTranscriptError('Failed to load transcripts')
      } finally {
        setIsLoadingTranscripts(false)
      }
    }

    if (isOpen && contact?.id) {
      loadTranscripts()
    }
  }, [isOpen, contact?.id])

  // Reset state when modal closes
  useEffect(() => {
    if (!isOpen) {
      setShowAddTranscript(false)
      setNewTranscriptTitle('')
      setNewTranscriptText('')
      setExpandedTranscriptId(null)
      setActiveTab('activity')
    }
  }, [isOpen])

  const handleSubmitTranscript = async () => {
    if (!contact?.id || !newTranscriptTitle.trim() || !newTranscriptText.trim()) return

    setIsSubmittingTranscript(true)

    try {
      const res = await fetch('/api/transcripts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: contact.id,
          title: newTranscriptTitle.trim(),
          transcript: newTranscriptText.trim(),
          analyze: true,
        }),
      })

      const data = await res.json()

      if (data.error) {
        setTranscriptError(data.error)
      } else {
        setTranscripts(prev => [data.transcript, ...prev])
        setShowAddTranscript(false)
        setNewTranscriptTitle('')
        setNewTranscriptText('')
        setExpandedTranscriptId(data.transcript.id)
      }
    } catch {
      setTranscriptError('Failed to save transcript')
    } finally {
      setIsSubmittingTranscript(false)
    }
  }

  const getSentimentColor = (sentiment?: string) => {
    switch (sentiment) {
      case 'positive': return 'bg-green-100 text-green-700'
      case 'negative': return 'bg-red-100 text-red-700'
      default: return 'bg-gray-100 text-gray-700'
    }
  }

  const copyToClipboard = async (text: string, field: 'subject' | 'copy') => {
    await navigator.clipboard.writeText(text)
    setCopiedField(field)
    setTimeout(() => setCopiedField(null), 2000)
  }

  const fetchActivities = async () => {
    if (!contact?.hubspotId) return

    setIsLoading(true)
    setError(null)
    setLeadInfo(null)

    try {
      const res = await fetch(`/api/contacts/${contact.hubspotId}/activities`)
      const data = await res.json()

      if (data.error) {
        setError(data.error)
      } else {
        setActivities(data.activities || [])
        setLeadInfo(data.leadInfo || null)
      }
    } catch (e) {
      setError('Failed to load activities')
    } finally {
      setIsLoading(false)
    }
  }

  const formatDate = (timestamp: string) => {
    const date = new Date(timestamp)
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
  }

  const getActivityIcon = (type: Activity['type']) => {
    switch (type) {
      case 'email':
        return <Mail className="h-4 w-4" />
      case 'call':
        return <Phone className="h-4 w-4" />
      case 'meeting':
        return <Calendar className="h-4 w-4" />
      case 'note':
        return <StickyNote className="h-4 w-4" />
      case 'task':
        return <CheckSquare className="h-4 w-4" />
      case 'linkedin':
        return <Linkedin className="h-4 w-4" />
    }
  }

  const getActivityColor = (type: Activity['type']) => {
    switch (type) {
      case 'email':
        return 'bg-blue-100 text-blue-700'
      case 'call':
        return 'bg-green-100 text-green-700'
      case 'meeting':
        return 'bg-purple-100 text-purple-700'
      case 'note':
        return 'bg-yellow-100 text-yellow-700'
      case 'task':
        return 'bg-orange-100 text-orange-700'
      case 'linkedin':
        return 'bg-sky-100 text-sky-700'
    }
  }

  const getSuggestedActionIcon = (type: SuggestedAction['actionType']) => {
    switch (type) {
      case 'email':
        return <Mail className="h-5 w-5" />
      case 'call':
        return <Phone className="h-5 w-5" />
      case 'linkedin':
        return <Linkedin className="h-5 w-5" />
      case 'instagram':
        return <Instagram className="h-5 w-5" />
      case 'text':
        return <MessageSquare className="h-5 w-5" />
    }
  }

  const getSuggestedActionColor = (type: SuggestedAction['actionType']) => {
    switch (type) {
      case 'email':
        return 'bg-blue-500'
      case 'call':
        return 'bg-green-500'
      case 'linkedin':
        return 'bg-sky-600'
      case 'instagram':
        return 'bg-gradient-to-br from-purple-500 via-pink-500 to-orange-400'
      case 'text':
        return 'bg-emerald-500'
    }
  }

  const getSuggestedActionLabel = (type: SuggestedAction['actionType']) => {
    switch (type) {
      case 'email':
        return 'Send Email'
      case 'call':
        return 'Make a Call'
      case 'linkedin':
        return 'LinkedIn Message'
      case 'instagram':
        return 'Instagram DM'
      case 'text':
        return 'Send Text'
    }
  }

  const stripHtml = (html: string) => {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    return doc.body.textContent || ''
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            <span>{contact?.accountName}</span>
            {contact?.company && (
              <span className="text-sm font-normal text-muted-foreground">
                @ {contact.company}
              </span>
            )}
          </DialogTitle>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            {contact?.email && (
              <a href={`mailto:${contact.email}`} className="hover:underline flex items-center gap-1">
                <Mail className="h-3 w-3" />
                {contact.email}
              </a>
            )}
            {contact?.phone && (
              <a href={`tel:${contact.phone}`} className="hover:underline flex items-center gap-1">
                <Phone className="h-3 w-3" />
                {contact.phone}
              </a>
            )}
            {contact?.hubspotUrl && (
              <a
                href={contact.hubspotUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:underline flex items-center gap-1"
              >
                <ExternalLink className="h-3 w-3" />
                View in HubSpot
              </a>
            )}
          </div>
        </DialogHeader>

        {/* Tabs for Activity and Transcripts */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col min-h-0">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="activity" className="flex items-center gap-2">
              <Mail className="h-4 w-4" />
              Activity
            </TabsTrigger>
            <TabsTrigger value="transcripts" className="flex items-center gap-2">
              <FileText className="h-4 w-4" />
              Transcripts
              {transcripts.length > 0 && (
                <Badge variant="secondary" className="ml-1 h-5 px-1.5">
                  {transcripts.length}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          {/* Activity Tab */}
          <TabsContent value="activity" className="flex-1 overflow-y-auto min-h-0 mt-4">
        {/* Suggested Next Action */}
        {(isLoadingSuggestion || suggestedAction) && (
          <div className="mt-4 border rounded-lg overflow-hidden">
            <button
              onClick={() => setIsSuggestionExpanded(!isSuggestionExpanded)}
              className="w-full flex items-center gap-3 p-4 bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/30 dark:to-orange-950/30 border-b border-amber-200 dark:border-amber-800 hover:bg-amber-100/50 dark:hover:bg-amber-900/30 transition-colors"
            >
              <div className="flex items-center justify-center w-8 h-8 rounded-full bg-amber-500 text-white">
                <Sparkles className="h-4 w-4" />
              </div>
              <div className="flex-1 text-left">
                <h4 className="font-semibold text-amber-800 dark:text-amber-200">
                  Suggested Next Action
                </h4>
                {suggestedAction && (
                  <p className="text-sm text-amber-700 dark:text-amber-300">
                    {getSuggestedActionLabel(suggestedAction.actionType)}
                  </p>
                )}
              </div>
              {isSuggestionExpanded ? (
                <ChevronUp className="h-5 w-5 text-amber-600" />
              ) : (
                <ChevronDown className="h-5 w-5 text-amber-600" />
              )}
            </button>

            {isSuggestionExpanded && (
              <div className="p-4 bg-white dark:bg-background">
                {isLoadingSuggestion ? (
                  <div className="flex items-center justify-center py-6">
                    <RefreshCw className="h-5 w-5 animate-spin text-amber-500" />
                    <span className="ml-2 text-sm text-muted-foreground">Generating suggestion...</span>
                  </div>
                ) : suggestedAction ? (
                  <div className="space-y-4">
                    {/* Action type and reasoning */}
                    <div className="flex items-start gap-3">
                      <div className={cn('flex items-center justify-center w-10 h-10 rounded-lg text-white', getSuggestedActionColor(suggestedAction.actionType))}>
                        {getSuggestedActionIcon(suggestedAction.actionType)}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <Badge className={cn('text-white', getSuggestedActionColor(suggestedAction.actionType))}>
                            {getSuggestedActionLabel(suggestedAction.actionType)}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {suggestedAction.reasoning}
                        </p>
                      </div>
                    </div>

                    {/* Subject line (for email) */}
                    {suggestedAction.subject && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Subject Line</span>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-xs"
                            onClick={() => copyToClipboard(suggestedAction.subject!, 'subject')}
                          >
                            {copiedField === 'subject' ? (
                              <><Check className="h-3 w-3 mr-1" /> Copied</>
                            ) : (
                              <><Copy className="h-3 w-3 mr-1" /> Copy</>
                            )}
                          </Button>
                        </div>
                        <div className="p-3 bg-muted rounded-lg font-medium text-sm">
                          {suggestedAction.subject}
                        </div>
                      </div>
                    )}

                    {/* Message copy */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                          {suggestedAction.actionType === 'call' ? 'Call Script' : 'Message'}
                        </span>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-xs"
                          onClick={() => copyToClipboard(suggestedAction.copy, 'copy')}
                        >
                          {copiedField === 'copy' ? (
                            <><Check className="h-3 w-3 mr-1" /> Copied</>
                          ) : (
                            <><Copy className="h-3 w-3 mr-1" /> Copy</>
                          )}
                        </Button>
                      </div>
                      <div className="p-3 bg-muted rounded-lg text-sm whitespace-pre-wrap max-h-48 overflow-y-auto">
                        {suggestedAction.copy}
                      </div>
                    </div>

                    {/* Quick action buttons */}
                    <div className="flex gap-2 pt-2">
                      {suggestedAction.actionType === 'email' && contact?.email && (
                        <Button asChild className="flex-1">
                          <a href={`mailto:${contact.email}?subject=${encodeURIComponent(suggestedAction.subject || '')}`}>
                            <Mail className="h-4 w-4 mr-2" />
                            Compose Email
                          </a>
                        </Button>
                      )}
                      {suggestedAction.actionType === 'call' && contact?.phone && (
                        <Button asChild className="flex-1">
                          <a href={`tel:${contact.phone}`}>
                            <Phone className="h-4 w-4 mr-2" />
                            Call Now
                          </a>
                        </Button>
                      )}
                      {suggestedAction.actionType === 'text' && contact?.phone && (
                        <Button asChild className="flex-1">
                          <a href={`sms:${contact.phone}`}>
                            <MessageSquare className="h-4 w-4 mr-2" />
                            Send Text
                          </a>
                        </Button>
                      )}
                      {suggestedAction.actionType === 'linkedin' && (
                        <Button asChild variant="outline" className="flex-1">
                          <a href="https://linkedin.com/messaging" target="_blank" rel="noopener noreferrer">
                            <Linkedin className="h-4 w-4 mr-2" />
                            Open LinkedIn
                          </a>
                        </Button>
                      )}
                      {suggestedAction.actionType === 'instagram' && (
                        <Button asChild variant="outline" className="flex-1">
                          <a href="https://instagram.com/direct/inbox" target="_blank" rel="noopener noreferrer">
                            <Instagram className="h-4 w-4 mr-2" />
                            Open Instagram
                          </a>
                        </Button>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        )}

        {leadInfo && (
          <div className="mt-4 p-4 bg-purple-50 dark:bg-purple-950/30 rounded-lg border border-purple-200 dark:border-purple-800">
            <h4 className="font-medium text-sm text-purple-700 dark:text-purple-300 mb-2">Lead Information</h4>
            <div className="grid grid-cols-2 gap-3 text-sm">
              {leadInfo.stage && (
                <div>
                  <span className="text-muted-foreground">Stage:</span>{' '}
                  <Badge variant="outline" className="ml-1">{leadInfo.stage}</Badge>
                </div>
              )}
              {leadInfo.label && (
                <div>
                  <span className="text-muted-foreground">Label:</span>{' '}
                  <span className="font-medium">{leadInfo.label}</span>
                </div>
              )}
              {leadInfo.pipeline && (
                <div>
                  <span className="text-muted-foreground">Pipeline:</span>{' '}
                  <span className="font-medium">{leadInfo.pipeline}</span>
                </div>
              )}
              {leadInfo.company && (
                <div>
                  <span className="text-muted-foreground">Company:</span>{' '}
                  <span className="font-medium">{leadInfo.company}</span>
                </div>
              )}
              {leadInfo.createdAt && (
                <div>
                  <span className="text-muted-foreground">Created:</span>{' '}
                  <span className="font-medium">{formatDate(leadInfo.createdAt)}</span>
                </div>
              )}
              {leadInfo.lastModified && (
                <div>
                  <span className="text-muted-foreground">Last Modified:</span>{' '}
                  <span className="font-medium">{formatDate(leadInfo.lastModified)}</span>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="mt-4">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold">Recent Activity</h3>
            <Button variant="ghost" size="sm" onClick={fetchActivities} disabled={isLoading}>
              <RefreshCw className={cn('h-4 w-4 mr-1', isLoading && 'animate-spin')} />
              Refresh
            </Button>
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : error ? (
            <div className="text-center py-8 text-muted-foreground">
              <p>{error}</p>
              <Button variant="outline" size="sm" className="mt-2" onClick={fetchActivities}>
                Try again
              </Button>
            </div>
          ) : activities.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <StickyNote className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p>{leadInfo ? 'No engagement activities recorded yet' : 'No recent activities found'}</p>
              {leadInfo && (
                <p className="text-xs mt-1">This lead has no linked contact with recorded activities</p>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {activities.map((activity) => (
                <div
                  key={activity.id}
                  className="border rounded-lg p-4 hover:bg-muted/50 transition-colors"
                >
                  <div className="flex items-start gap-3">
                    <div className={cn('p-2 rounded-lg', getActivityColor(activity.type))}>
                      {getActivityIcon(activity.type)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <Badge variant="outline" className="capitalize">
                          {activity.type}
                        </Badge>
                        {activity.direction && (
                          <span className="flex items-center text-xs text-muted-foreground">
                            {activity.direction === 'INCOMING' || activity.direction === 'INBOUND' ? (
                              <>
                                <ArrowDownLeft className="h-3 w-3 mr-0.5" />
                                Inbound
                              </>
                            ) : (
                              <>
                                <ArrowUpRight className="h-3 w-3 mr-0.5" />
                                Outbound
                              </>
                            )}
                          </span>
                        )}
                        {activity.status && (
                          <Badge variant="secondary" className="text-xs">
                            {activity.status}
                          </Badge>
                        )}
                        <span className="text-xs text-muted-foreground ml-auto">
                          {formatDate(activity.timestamp)}
                        </span>
                      </div>

                      {activity.subject && (
                        <p className="font-medium text-sm mb-1">{activity.subject}</p>
                      )}

                      {activity.body && (
                        <p className="text-sm text-muted-foreground line-clamp-4 whitespace-pre-wrap">
                          {stripHtml(activity.body)}
                        </p>
                      )}

                      {activity.duration && (
                        <p className="text-xs text-muted-foreground mt-1">
                          Duration: {Math.round(parseInt(activity.duration) / 1000 / 60)} minutes
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
          </TabsContent>

          {/* Transcripts Tab */}
          <TabsContent value="transcripts" className="flex-1 overflow-y-auto min-h-0 mt-4">
            <div className="space-y-4">
              {/* Add Transcript Button/Form */}
              {!showAddTranscript ? (
                <Button
                  onClick={() => setShowAddTranscript(true)}
                  className="w-full"
                  variant="outline"
                  disabled={!contact?.id}
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add Call/Meeting Transcript
                </Button>
              ) : (
                <div className="border rounded-lg p-4 space-y-4 bg-muted/30">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold">New Transcript</h4>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setShowAddTranscript(false)
                        setNewTranscriptTitle('')
                        setNewTranscriptText('')
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="transcript-title">Title</Label>
                    <Input
                      id="transcript-title"
                      placeholder="e.g., Discovery Call with John"
                      value={newTranscriptTitle}
                      onChange={(e) => setNewTranscriptTitle(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="transcript-text">Transcript / Notes</Label>
                    <Textarea
                      id="transcript-text"
                      placeholder="Paste your call transcript or meeting notes here..."
                      className="min-h-[200px]"
                      value={newTranscriptText}
                      onChange={(e) => setNewTranscriptText(e.target.value)}
                    />
                  </div>
                  <Button
                    onClick={handleSubmitTranscript}
                    disabled={isSubmittingTranscript || !newTranscriptTitle.trim() || !newTranscriptText.trim()}
                    className="w-full"
                  >
                    {isSubmittingTranscript ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Analyzing with AI...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4 mr-2" />
                        Save & Analyze
                      </>
                    )}
                  </Button>
                </div>
              )}

              {/* Transcripts List */}
              {isLoadingTranscripts ? (
                <div className="flex items-center justify-center py-8">
                  <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : transcriptError ? (
                <div className="text-center py-8 text-muted-foreground">
                  <p>{transcriptError}</p>
                </div>
              ) : transcripts.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <FileText className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p>No transcripts yet</p>
                  <p className="text-xs mt-1">Add a call or meeting transcript to get AI-powered insights</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {transcripts.map((transcript) => (
                    <div
                      key={transcript.id}
                      className="border rounded-lg overflow-hidden"
                    >
                      {/* Transcript Header */}
                      <button
                        onClick={() => setExpandedTranscriptId(
                          expandedTranscriptId === transcript.id ? null : transcript.id
                        )}
                        className="w-full flex items-center gap-3 p-4 hover:bg-muted/50 transition-colors text-left"
                      >
                        <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-indigo-100 text-indigo-700">
                          <FileText className="h-5 w-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium truncate">{transcript.title}</span>
                            {transcript.sentiment && (
                              <Badge className={cn('text-xs', getSentimentColor(transcript.sentiment))}>
                                {transcript.sentiment}
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {transcript.meetingDate
                              ? formatDate(transcript.meetingDate.toString())
                              : 'No date'}
                          </p>
                        </div>
                        {expandedTranscriptId === transcript.id ? (
                          <ChevronUp className="h-5 w-5 text-muted-foreground" />
                        ) : (
                          <ChevronDown className="h-5 w-5 text-muted-foreground" />
                        )}
                      </button>

                      {/* Expanded Content */}
                      {expandedTranscriptId === transcript.id && (
                        <div className="border-t p-4 space-y-4 bg-muted/20">
                          {/* Summary */}
                          {transcript.summary && (
                            <div>
                              <h5 className="text-xs font-semibold uppercase text-muted-foreground mb-2">
                                Summary
                              </h5>
                              <p className="text-sm">{transcript.summary}</p>
                            </div>
                          )}

                          {/* Key Points */}
                          {transcript.keyPoints && transcript.keyPoints.length > 0 && (
                            <div>
                              <h5 className="text-xs font-semibold uppercase text-muted-foreground mb-2 flex items-center gap-1">
                                <ListChecks className="h-3 w-3" />
                                Key Points
                              </h5>
                              <ul className="text-sm space-y-1">
                                {transcript.keyPoints.map((point, i) => (
                                  <li key={i} className="flex items-start gap-2">
                                    <span className="text-indigo-500 mt-1">•</span>
                                    <span>{point}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Action Items */}
                          {transcript.actionItems && transcript.actionItems.length > 0 && (
                            <div>
                              <h5 className="text-xs font-semibold uppercase text-muted-foreground mb-2 flex items-center gap-1">
                                <CheckSquare className="h-3 w-3" />
                                Action Items
                              </h5>
                              <ul className="text-sm space-y-1">
                                {transcript.actionItems.map((item, i) => (
                                  <li key={i} className="flex items-start gap-2">
                                    <span className="text-amber-500 mt-1">•</span>
                                    <span>{item}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Suggested Next Steps */}
                          {transcript.suggestedNextSteps && transcript.suggestedNextSteps.length > 0 && (
                            <div className="bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/30 dark:to-orange-950/30 rounded-lg p-4 border border-amber-200 dark:border-amber-800">
                              <h5 className="text-xs font-semibold uppercase text-amber-700 dark:text-amber-300 mb-2 flex items-center gap-1">
                                <Lightbulb className="h-3 w-3" />
                                AI Suggested Next Steps
                              </h5>
                              <ul className="text-sm space-y-2">
                                {transcript.suggestedNextSteps.map((step, i) => (
                                  <li key={i} className="flex items-start gap-2">
                                    <span className="bg-amber-500 text-white text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center flex-shrink-0 mt-0.5">
                                      {i + 1}
                                    </span>
                                    <span>{step}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Original Transcript (collapsed by default) */}
                          <details className="group">
                            <summary className="text-xs font-semibold uppercase text-muted-foreground cursor-pointer hover:text-foreground">
                              View Original Transcript
                            </summary>
                            <div className="mt-2 p-3 bg-muted rounded-lg text-sm whitespace-pre-wrap max-h-48 overflow-y-auto">
                              {transcript.transcript}
                            </div>
                          </details>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
