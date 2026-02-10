'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Search,
  Plus,
  Flame,
  Sprout,
  Ghost,
  ExternalLink,
  Loader2,
  Building2,
  Mail,
  Check,
} from 'lucide-react'
import type { AccountCategory } from '@/lib/db/schema'

interface HubSpotContact {
  hubspotId: string
  name: string
  email?: string
  company?: string
  phone?: string
  hubspotUrl: string
  ownershipAssignedAt?: string
}

interface AddHubSpotContactModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onContactAdded?: () => void
}

export function AddHubSpotContactModal({
  open,
  onOpenChange,
  onContactAdded,
}: AddHubSpotContactModalProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [contacts, setContacts] = useState<HubSpotContact[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [addingContactId, setAddingContactId] = useState<string | null>(null)
  const [addedContacts, setAddedContacts] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  // Debounced search
  const searchContacts = useCallback(async (query: string) => {
    if (query.length < 2) {
      setContacts([])
      setMessage(null)
      return
    }

    setIsSearching(true)
    setError(null)
    setMessage(null)

    try {
      const response = await fetch(`/api/hubspot/search?q=${encodeURIComponent(query)}`)
      const data = await response.json()

      if (data.error) {
        setError(data.error)
        setContacts([])
      } else {
        setContacts(data.contacts || [])
        if (data.message) {
          setMessage(data.message)
        }
      }
    } catch {
      setError('Failed to search HubSpot')
      setContacts([])
    } finally {
      setIsSearching(false)
    }
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      searchContacts(searchQuery)
    }, 300)

    return () => clearTimeout(timer)
  }, [searchQuery, searchContacts])

  // Reset when modal closes
  useEffect(() => {
    if (!open) {
      setSearchQuery('')
      setContacts([])
      setAddedContacts(new Set())
      setError(null)
      setMessage(null)
    }
  }, [open])

  const addContact = async (contact: HubSpotContact, category: AccountCategory) => {
    setAddingContactId(contact.hubspotId)
    setError(null)

    try {
      const response = await fetch('/api/hubspot/add-contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hubspotId: contact.hubspotId,
          category,
        }),
      })

      const data = await response.json()

      if (response.status === 409) {
        // Already exists
        setError(`${contact.name} is already in Follow Up Fairy`)
      } else if (data.error) {
        setError(data.error)
      } else {
        setAddedContacts(prev => new Set([...prev, contact.hubspotId]))
        onContactAdded?.()
      }
    } catch {
      setError('Failed to add contact')
    } finally {
      setAddingContactId(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px] max-h-[80vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="h-5 w-5" />
            Add Account from HubSpot
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 flex-1 overflow-hidden flex flex-col">
          {/* Search input */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by name, email, or paste a HubSpot URL..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
              autoFocus
            />
            {isSearching && (
              <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
            )}
          </div>

          {error && (
            <div className="text-sm text-destructive bg-destructive/10 p-3 rounded-lg">
              {error}
            </div>
          )}

          {message && (
            <div className="text-sm text-amber-700 bg-amber-50 p-3 rounded-lg">
              {message}
            </div>
          )}

          {/* Results */}
          <div className="flex-1 overflow-y-auto space-y-2 min-h-[200px]">
            {contacts.length === 0 && searchQuery.length >= 2 && !isSearching && (
              <div className="text-center py-8 text-muted-foreground">
                No contacts found for &quot;{searchQuery}&quot;
              </div>
            )}

            {contacts.length === 0 && searchQuery.length < 2 && (
              <div className="text-center py-8 text-muted-foreground">
                Type at least 2 characters to search HubSpot
              </div>
            )}

            {contacts.map((contact) => (
              <div
                key={contact.hubspotId}
                className="p-4 border rounded-lg hover:bg-muted/50 transition-colors"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium truncate">{contact.name}</span>
                      {addedContacts.has(contact.hubspotId) && (
                        <Badge variant="secondary" className="bg-green-100 text-green-700">
                          <Check className="h-3 w-3 mr-1" />
                          Added
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-3 mt-1 text-sm text-muted-foreground">
                      {contact.company && (
                        <span className="flex items-center gap-1">
                          <Building2 className="h-3 w-3" />
                          {contact.company}
                        </span>
                      )}
                      {contact.email && (
                        <span className="flex items-center gap-1">
                          <Mail className="h-3 w-3" />
                          {contact.email}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {contact.hubspotUrl && (
                      <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
                        <a href={contact.hubspotUrl} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      </Button>
                    )}

                    {addedContacts.has(contact.hubspotId) ? (
                      <Badge variant="secondary" className="h-8">Added</Badge>
                    ) : (
                      <div className="flex items-center gap-1">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 text-fire-primary border-fire-primary hover:bg-fire-primary/10"
                          onClick={() => addContact(contact, 'fire')}
                          disabled={addingContactId === contact.hubspotId}
                        >
                          {addingContactId === contact.hubspotId ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Flame className="h-3 w-3 mr-1" />
                          )}
                          Fire
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 text-fresh-primary border-fresh-primary hover:bg-fresh-primary/10"
                          onClick={() => addContact(contact, 'fresh')}
                          disabled={addingContactId === contact.hubspotId}
                        >
                          {addingContactId === contact.hubspotId ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Sprout className="h-3 w-3 mr-1" />
                          )}
                          Fresh
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 text-forgotten-primary border-forgotten-primary hover:bg-forgotten-primary/10"
                          onClick={() => addContact(contact, 'forgotten')}
                          disabled={addingContactId === contact.hubspotId}
                        >
                          {addingContactId === contact.hubspotId ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Ghost className="h-3 w-3 mr-1" />
                          )}
                          Forgot
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
