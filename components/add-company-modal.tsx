'use client'

import { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Building2, Link, Loader2, Flame, Sprout, Ghost } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { AccountCategory } from '@/lib/db/schema'

interface AddCompanyModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: () => void
}

export function AddCompanyModal({
  open,
  onOpenChange,
  onSuccess,
}: AddCompanyModalProps) {
  const [companyName, setCompanyName] = useState('')
  const [hubspotUrl, setHubspotUrl] = useState('')
  const [category, setCategory] = useState<AccountCategory>('fresh')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Extract company ID from HubSpot URL
  const extractHubspotCompanyId = (url: string): string | null => {
    // Pattern: https://app.hubspot.com/contacts/PORTAL_ID/record/0-2/COMPANY_ID
    const match = url.match(/\/record\/0-2\/(\d+)/)
    return match ? match[1] : null
  }

  const handleSubmit = async () => {
    if (!companyName.trim()) {
      setError('Company name is required')
      return
    }

    setIsLoading(true)
    setError(null)

    try {
      const hubspotCompanyId = hubspotUrl ? extractHubspotCompanyId(hubspotUrl) : null

      const response = await fetch('/api/companies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyName: companyName.trim(),
          hubspotUrl: hubspotUrl.trim() || null,
          hubspotCompanyId,
          category,
        }),
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || 'Failed to add company')
      }

      // Reset form and close
      setCompanyName('')
      setHubspotUrl('')
      setCategory('fresh')
      onOpenChange(false)
      onSuccess?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add company')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" />
            Add Company
          </DialogTitle>
          <DialogDescription>
            Add a company to track for follow-up outreach, even without a specific contact.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="companyName">Company Name *</Label>
            <Input
              id="companyName"
              placeholder="e.g., Acme Corporation"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              autoFocus
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="hubspotUrl">HubSpot Company URL (optional)</Label>
            <div className="relative">
              <Link className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="hubspotUrl"
                placeholder="https://app.hubspot.com/contacts/.../record/0-2/..."
                value={hubspotUrl}
                onChange={(e) => setHubspotUrl(e.target.value)}
                className="pl-10"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Paste the HubSpot company page URL to link it
            </p>
          </div>

          <div className="space-y-2">
            <Label>Priority</Label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setCategory('fire')}
                className={cn(
                  'flex flex-col items-center gap-1 p-3 rounded-lg border-2 transition-all',
                  category === 'fire'
                    ? 'border-fire-primary bg-fire-primary/10 text-fire-primary'
                    : 'border-border hover:border-fire-primary/50'
                )}
              >
                <Flame className="h-5 w-5" />
                <span className="text-xs font-medium">Fire</span>
              </button>
              <button
                type="button"
                onClick={() => setCategory('fresh')}
                className={cn(
                  'flex flex-col items-center gap-1 p-3 rounded-lg border-2 transition-all',
                  category === 'fresh'
                    ? 'border-fresh-primary bg-fresh-primary/10 text-fresh-primary'
                    : 'border-border hover:border-fresh-primary/50'
                )}
              >
                <Sprout className="h-5 w-5" />
                <span className="text-xs font-medium">Fresh</span>
              </button>
              <button
                type="button"
                onClick={() => setCategory('forgotten')}
                className={cn(
                  'flex flex-col items-center gap-1 p-3 rounded-lg border-2 transition-all',
                  category === 'forgotten'
                    ? 'border-forgotten-primary bg-forgotten-primary/10 text-forgotten-primary'
                    : 'border-border hover:border-forgotten-primary/50'
                )}
              >
                <Ghost className="h-5 w-5" />
                <span className="text-xs font-medium">Forgotten</span>
              </button>
            </div>
          </div>

          {error && (
            <p className="text-sm text-destructive">{error}</p>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isLoading}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isLoading}>
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Adding...
              </>
            ) : (
              'Add Company'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
