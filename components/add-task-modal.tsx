'use client'

import { useState, useEffect, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import {
  Flame,
  Sparkles,
  Clock,
  Search,
  X,
  Calendar,
  Loader2,
  Link,
  ExternalLink,
} from 'lucide-react'

interface Account {
  id: string
  name: string
  company: string | null
  email: string | null
}

interface AddTaskModalProps {
  isOpen: boolean
  onClose: () => void
  onTaskCreated: () => void
}

const priorities = [
  { value: 'fire', label: 'Fire', icon: Flame, color: 'bg-red-100 text-red-700 border-red-300' },
  { value: 'fresh', label: 'Fresh', icon: Sparkles, color: 'bg-green-100 text-green-700 border-green-300' },
  { value: 'forgotten', label: 'Forgotten', icon: Clock, color: 'bg-amber-100 text-amber-700 border-amber-300' },
]

export function AddTaskModal({ isOpen, onClose, onTaskCreated }: AddTaskModalProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<Account[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null)
  const [priority, setPriority] = useState<'fire' | 'fresh' | 'forgotten'>('fresh')
  const [description, setDescription] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hubspotUrl, setHubspotUrl] = useState('')
  const [isLoadingHubspot, setIsLoadingHubspot] = useState(false)
  const [hubspotError, setHubspotError] = useState<string | null>(null)

  // Reset form when modal closes
  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('')
      setSearchResults([])
      setSelectedAccount(null)
      setPriority('fresh')
      setDescription('')
      setDueDate('')
      setError(null)
      setHubspotUrl('')
      setHubspotError(null)
    }
  }, [isOpen])

  // Handle HubSpot URL paste/change
  const handleHubspotUrlChange = async (url: string) => {
    setHubspotUrl(url)
    setHubspotError(null)

    // Only process if it looks like a HubSpot URL
    if (!url.includes('hubspot.com')) {
      return
    }

    setIsLoadingHubspot(true)
    try {
      const res = await fetch('/api/accounts/from-hubspot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hubspotUrl: url }),
      })

      const data = await res.json()

      if (!res.ok) {
        setHubspotError(data.error || 'Failed to process HubSpot URL')
        return
      }

      if (data.account) {
        setSelectedAccount(data.account)
        setSearchQuery('')
        setSearchResults([])
      }
    } catch (e) {
      setHubspotError('Failed to process HubSpot URL')
    } finally {
      setIsLoadingHubspot(false)
    }
  }

  // Debounced search
  useEffect(() => {
    if (!searchQuery || searchQuery.length < 2 || selectedAccount) {
      setSearchResults([])
      return
    }

    const timer = setTimeout(async () => {
      setIsSearching(true)
      try {
        const res = await fetch(`/api/accounts/search?q=${encodeURIComponent(searchQuery)}`)
        const data = await res.json()
        setSearchResults(data.accounts || [])
      } catch (e) {
        console.error('Search error:', e)
      } finally {
        setIsSearching(false)
      }
    }, 300)

    return () => clearTimeout(timer)
  }, [searchQuery, selectedAccount])

  const handleSelectAccount = (account: Account) => {
    setSelectedAccount(account)
    setSearchQuery('')
    setSearchResults([])
  }

  const handleClearAccount = () => {
    setSelectedAccount(null)
    setSearchQuery('')
    setHubspotUrl('')
    setHubspotError(null)
  }

  const handleSubmit = async () => {
    if (!selectedAccount) {
      setError('Please select an organization')
      return
    }
    if (!description.trim()) {
      setError('Please enter a description')
      return
    }
    if (!dueDate) {
      setError('Please select a due date')
      return
    }

    setIsSubmitting(true)
    setError(null)

    try {
      const res = await fetch('/api/custom-tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: selectedAccount.id,
          priority,
          description: description.trim(),
          dueDate: new Date(dueDate).toISOString(),
        }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Failed to create task')
      }

      onTaskCreated()
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create task')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-purple-600" />
            Add Follow-Up Task
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* HubSpot URL */}
          <div className="space-y-2">
            <Label htmlFor="hubspot-url">
              <span className="flex items-center gap-2">
                <ExternalLink className="h-4 w-4 text-orange-500" />
                HubSpot URL
              </span>
            </Label>
            <div className="relative">
              <Link className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="hubspot-url"
                placeholder="Paste HubSpot contact or lead URL..."
                value={hubspotUrl}
                onChange={(e) => handleHubspotUrlChange(e.target.value)}
                className="pl-9"
                disabled={!!selectedAccount}
              />
              {isLoadingHubspot && (
                <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-orange-500" />
              )}
            </div>
            {hubspotError && (
              <p className="text-xs text-red-500">{hubspotError}</p>
            )}
            <p className="text-xs text-muted-foreground">
              Paste a HubSpot URL to auto-link or create an account
            </p>
          </div>

          <div className="relative flex items-center">
            <div className="flex-grow border-t border-muted"></div>
            <span className="flex-shrink mx-4 text-xs text-muted-foreground">or search</span>
            <div className="flex-grow border-t border-muted"></div>
          </div>

          {/* Organization Search */}
          <div className="space-y-2">
            <Label htmlFor="org-search">Organization</Label>
            {selectedAccount ? (
              <div className="flex items-center gap-2 p-3 bg-purple-50 border border-purple-200 rounded-lg">
                <div className="flex-1">
                  <p className="font-medium">{selectedAccount.name}</p>
                  {selectedAccount.company && (
                    <p className="text-sm text-muted-foreground">{selectedAccount.company}</p>
                  )}
                </div>
                <Button variant="ghost" size="sm" onClick={handleClearAccount}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  id="org-search"
                  placeholder="Search for an organization..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
                {isSearching && (
                  <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
                )}
                {searchResults.length > 0 && (
                  <div className="absolute z-10 w-full mt-1 bg-background border rounded-lg shadow-lg max-h-48 overflow-auto">
                    {searchResults.map((account) => (
                      <button
                        key={account.id}
                        className="w-full px-4 py-2 text-left hover:bg-muted transition-colors"
                        onClick={() => handleSelectAccount(account)}
                      >
                        <p className="font-medium">{account.name}</p>
                        {account.company && (
                          <p className="text-sm text-muted-foreground">{account.company}</p>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Priority Selection */}
          <div className="space-y-2">
            <Label>Priority</Label>
            <div className="flex gap-2">
              {priorities.map((p) => {
                const Icon = p.icon
                return (
                  <button
                    key={p.value}
                    onClick={() => setPriority(p.value as typeof priority)}
                    className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg border-2 transition-all ${
                      priority === p.value
                        ? p.color + ' border-current'
                        : 'bg-background border-border hover:border-muted-foreground'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="text-sm font-medium">{p.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Description */}
          <div className="space-y-2">
            <Label htmlFor="description">Task Description</Label>
            <Textarea
              id="description"
              placeholder="e.g., Send follow-up deck with pricing..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
            />
          </div>

          {/* Due Date */}
          <div className="space-y-2">
            <Label htmlFor="due-date">Due Date</Label>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="pl-9"
                min={new Date().toISOString().split('T')[0]}
              />
            </div>
          </div>

          {error && (
            <p className="text-sm text-red-600">{error}</p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Creating...
              </>
            ) : (
              'Create Task'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
