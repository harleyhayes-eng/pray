'use client'

import { useState, useEffect } from 'react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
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
} from 'lucide-react'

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

interface ContactActivityModalProps {
  isOpen: boolean
  onClose: () => void
  contact: {
    accountName: string
    email?: string
    phone?: string
    hubspotId?: string
    company?: string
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
            {contact?.hubspotId && (
              <a
                href={`https://app.hubspot.com/contacts/2592247/record/${contact.hubspotId?.startsWith('lead-') ? '0-136' : '0-1'}/${contact.hubspotId?.replace('lead-', '')}`}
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

        <div className="flex-1 overflow-auto mt-4">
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
      </DialogContent>
    </Dialog>
  )
}
