'use client'

import { useState, useEffect, useCallback } from 'react'
import { PipelineSection } from './pipeline-section'
import { ClosedDealsSection } from './closed-deals-section'
import { SuperFunnelSection } from './super-funnel-section'
import { AddDealModal } from './add-deal-modal'
import { AddPilotModal } from './add-pilot-modal'
import type { Deal } from './deal-card'
import type { DealStage, PartnershipType } from '@/lib/db/schema'
import { RefreshCw } from 'lucide-react'

interface DealDashboardProps {
  section: string | null
}

export function DealDashboard({ section }: DealDashboardProps) {
  const [pipelineDeals, setPipelineDeals] = useState<Deal[]>([])
  const [closedDeals, setClosedDeals] = useState<Deal[]>([])
  const [superFunnelDeals, setSuperFunnelDeals] = useState<Deal[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isAddDealOpen, setIsAddDealOpen] = useState(false)
  const [isAddPilotOpen, setIsAddPilotOpen] = useState(false)

  const fetchDeals = useCallback(async () => {
    setIsLoading(true)
    try {
      const [pipelineRes, closedRes, sfRes] = await Promise.all([
        fetch('/api/deals?section=pipeline'),
        fetch('/api/deals?section=closed'),
        fetch('/api/deals?section=superfunnel'),
      ])
      const [pipelineData, closedData, sfData] = await Promise.all([
        pipelineRes.json(),
        closedRes.json(),
        sfRes.json(),
      ])
      setPipelineDeals(pipelineData.deals || [])
      setClosedDeals(closedData.deals || [])
      setSuperFunnelDeals(sfData.deals || [])
    } catch (error) {
      console.error('Error fetching deals:', error)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchDeals()
  }, [fetchDeals])

  const handleStageChange = async (dealId: string, newStage: DealStage) => {
    try {
      await fetch('/api/deals', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: dealId, stage: newStage }),
      })
      // Refresh to reflect changes across sections
      fetchDeals()
    } catch (error) {
      console.error('Error changing stage:', error)
    }
  }

  const handleStartSuperFunnel = async (dealId: string) => {
    try {
      await fetch('/api/deals', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: dealId, startSuperFunnel: true }),
      })
      fetchDeals()
    } catch (error) {
      console.error('Error starting super funnel:', error)
    }
  }

  const handlePartnershipChange = async (dealId: string, types: PartnershipType[]) => {
    // Optimistic update across all deal lists
    const updater = (prev: Deal[]) =>
      prev.map(d => d.id === dealId ? { ...d, partnershipTypes: JSON.stringify(types) } : d)
    setPipelineDeals(updater)
    setClosedDeals(updater)
    setSuperFunnelDeals(updater)

    try {
      await fetch('/api/deals', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: dealId, partnershipTypes: types }),
      })
    } catch (error) {
      console.error('Error updating partnership types:', error)
      fetchDeals() // revert on error
    }
  }

  const handleToggleChecklistItem = async (dealId: string, itemId: string, isCompleted: boolean, notes?: string) => {
    try {
      const res = await fetch(`/api/deals/${dealId}/checklist`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId, isCompleted, notes }),
      })
      if (res.ok) {
        const data = await res.json()
        if (data.deal) {
          setSuperFunnelDeals(prev =>
            prev.map(d => d.id === dealId ? { ...d, pilotStartDate: data.deal.pilotStartDate } : d)
          )
        }
      }
    } catch (error) {
      console.error('Error toggling checklist item:', error)
    }
  }

  const handleUpdateChecklistNotes = async (dealId: string, itemId: string, notes: string) => {
    try {
      await fetch(`/api/deals/${dealId}/checklist`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId, notes }),
      })
    } catch (error) {
      console.error('Error updating checklist notes:', error)
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="text-center">
          <RefreshCw className="h-8 w-8 animate-spin mx-auto text-deal-primary" />
          <p className="mt-2 text-muted-foreground">Loading deals...</p>
        </div>
      </div>
    )
  }

  const renderSection = () => {
    switch (section) {
      case 'closed':
        return (
          <ClosedDealsSection
            deals={closedDeals}
            onStageChange={handleStageChange}
            onPartnershipChange={handlePartnershipChange}
            onStartSuperFunnel={handleStartSuperFunnel}
          />
        )
      case 'superfunnel':
        return (
          <SuperFunnelSection
            deals={superFunnelDeals}
            onToggleChecklistItem={handleToggleChecklistItem}
            onUpdateChecklistNotes={handleUpdateChecklistNotes}
            onAddPilot={() => setIsAddPilotOpen(true)}
          />
        )
      case 'pipeline':
      default:
        return (
          <PipelineSection
            deals={pipelineDeals}
            onStageChange={handleStageChange}
            onPartnershipChange={handlePartnershipChange}
            onAddDeal={() => setIsAddDealOpen(true)}
          />
        )
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b">
        <div className="flex items-center justify-between px-6 py-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground">
              {section === 'closed' ? 'Closed Deals' : section === 'superfunnel' ? 'Super Funnel Triage' : 'Pipeline Tracker'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {pipelineDeals.length} in pipeline · {closedDeals.length} closed · {superFunnelDeals.length} in onboarding
            </p>
          </div>
        </div>
      </header>

      <main className="p-6 max-w-7xl mx-auto">
        {renderSection()}
      </main>

      <AddDealModal
        open={isAddDealOpen}
        onOpenChange={setIsAddDealOpen}
        onDealCreated={fetchDeals}
      />

      <AddPilotModal
        open={isAddPilotOpen}
        onOpenChange={setIsAddPilotOpen}
        onPilotCreated={fetchDeals}
      />
    </div>
  )
}
