'use client'

import { DealCard, formatCurrency } from './deal-card'
import type { Deal } from './deal-card'
import type { DealStage, PartnershipType } from '@/lib/db/schema'

interface ClosedDealsSectionProps {
  deals: Deal[]
  onStageChange: (dealId: string, newStage: DealStage) => void
  onPartnershipChange: (dealId: string, types: PartnershipType[]) => void
  onStartSuperFunnel: (dealId: string) => void
}

export function ClosedDealsSection({ deals, onStageChange, onPartnershipChange, onStartSuperFunnel }: ClosedDealsSectionProps) {
  const totalValue = deals.reduce((sum, d) => sum + (d.dealValue || 0), 0)

  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-bold text-foreground">Closed Deals</h2>
        <p className="text-sm text-muted-foreground">
          {deals.length} won deal{deals.length !== 1 ? 's' : ''} totaling {formatCurrency(totalValue)}
        </p>
      </div>

      {deals.length === 0 ? (
        <div className="border-2 border-dashed rounded-lg p-12 text-center">
          <p className="text-muted-foreground">No closed deals yet. Keep pushing!</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {deals.map(deal => (
            <DealCard
              key={deal.id}
              deal={deal}
              onStageChange={onStageChange}
              onPartnershipChange={onPartnershipChange}
              onStartSuperFunnel={onStartSuperFunnel}
              variant="closed"
            />
          ))}
        </div>
      )}
    </div>
  )
}
