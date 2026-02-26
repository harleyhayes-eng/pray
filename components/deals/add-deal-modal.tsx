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
import type { DealStage } from '@/lib/db/schema'

interface AddDealModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDealCreated: () => void
}

const STAGE_OPTIONS: { value: DealStage; label: string }[] = [
  { value: 'discovery_call_completed', label: 'Discovery Call Completed' },
  { value: 'demonstration_complete', label: 'Demonstration Complete' },
  { value: 'solution_scoping_completed', label: 'Solution Scoping Completed' },
  { value: 'proposal_sent', label: 'Proposal Sent' },
  { value: 'negotiation_objections', label: 'Negotiation & Objections' },
  { value: 'quote_sent', label: 'Quote Sent for Signature' },
]

export function AddDealModal({ open, onOpenChange, onDealCreated }: AddDealModalProps) {
  const [dealName, setDealName] = useState('')
  const [contactName, setContactName] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [dealValue, setDealValue] = useState('')
  const [stage, setStage] = useState<DealStage>('discovery_call_completed')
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
          stage,
          notes: notes.trim() || null,
        }),
      })

      if (res.ok) {
        // Reset form
        setDealName('')
        setContactName('')
        setCompanyName('')
        setDealValue('')
        setStage('discovery_call_completed')
        setNotes('')
        onOpenChange(false)
        onDealCreated()
      }
    } catch (error) {
      console.error('Error creating deal:', error)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add New Deal</DialogTitle>
          <DialogDescription>
            Manually create a deal to track in your pipeline.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="dealName">Deal Name *</Label>
            <Input
              id="dealName"
              value={dealName}
              onChange={e => setDealName(e.target.value)}
              placeholder="e.g., Acme Corp - Super Funnel Pilot"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="contactName">Contact Name</Label>
              <Input
                id="contactName"
                value={contactName}
                onChange={e => setContactName(e.target.value)}
                placeholder="e.g., John Smith"
              />
            </div>
            <div>
              <Label htmlFor="companyName">Company</Label>
              <Input
                id="companyName"
                value={companyName}
                onChange={e => setCompanyName(e.target.value)}
                placeholder="e.g., Acme Corp"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="dealValue">Deal Value ($)</Label>
              <Input
                id="dealValue"
                type="number"
                value={dealValue}
                onChange={e => setDealValue(e.target.value)}
                placeholder="0"
              />
            </div>
            <div>
              <Label htmlFor="stage">Stage</Label>
              <select
                id="stage"
                value={stage}
                onChange={e => setStage(e.target.value as DealStage)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {STAGE_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <Label htmlFor="notes">Notes</Label>
            <textarea
              id="notes"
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
              className="bg-deal-primary hover:bg-deal-secondary"
            >
              {isSubmitting ? 'Creating...' : 'Create Deal'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
