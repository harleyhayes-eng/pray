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

interface AddPilotModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onPilotCreated: () => void
}

export function AddPilotModal({ open, onOpenChange, onPilotCreated }: AddPilotModalProps) {
  const [dealName, setDealName] = useState('')
  const [contactName, setContactName] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [dealValue, setDealValue] = useState('')
  const [notes, setNotes] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!dealName.trim()) return

    setIsSubmitting(true)
    try {
      const res = await fetch('/api/deals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dealName: dealName.trim(),
          contactName: contactName.trim() || null,
          companyName: companyName.trim() || null,
          dealValue: dealValue || null,
          stage: 'closed_won',
          superFunnelStarted: true,
          notes: notes.trim() || null,
        }),
      })

      if (res.ok) {
        setDealName('')
        setContactName('')
        setCompanyName('')
        setDealValue('')
        setNotes('')
        onOpenChange(false)
        onPilotCreated()
      }
    } catch (error) {
      console.error('Error creating pilot:', error)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add Super Funnel Pilot</DialogTitle>
          <DialogDescription>
            Manually add a pilot to start the onboarding checklist.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="pilotDealName">Deal / Ministry Name *</Label>
            <Input
              id="pilotDealName"
              value={dealName}
              onChange={e => setDealName(e.target.value)}
              placeholder="e.g., Acme Ministry - SF Pilot"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="pilotContactName">Contact Name</Label>
              <Input
                id="pilotContactName"
                value={contactName}
                onChange={e => setContactName(e.target.value)}
                placeholder="e.g., John Smith"
              />
            </div>
            <div>
              <Label htmlFor="pilotCompanyName">Company</Label>
              <Input
                id="pilotCompanyName"
                value={companyName}
                onChange={e => setCompanyName(e.target.value)}
                placeholder="e.g., Acme Corp"
              />
            </div>
          </div>

          <div>
            <Label htmlFor="pilotDealValue">Deal Value ($)</Label>
            <Input
              id="pilotDealValue"
              type="number"
              value={dealValue}
              onChange={e => setDealValue(e.target.value)}
              placeholder="0"
            />
          </div>

          <div>
            <Label htmlFor="pilotNotes">Notes</Label>
            <textarea
              id="pilotNotes"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Any additional context..."
              className="flex min-h-[60px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              rows={2}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!dealName.trim() || isSubmitting}
              className="bg-orange-500 hover:bg-orange-600"
            >
              {isSubmitting ? 'Creating...' : 'Add Pilot'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
