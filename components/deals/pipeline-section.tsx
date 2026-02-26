'use client'

import { cn } from '@/lib/utils'
import { formatCurrency, PIPELINE_STAGES, STAGE_LABELS, ALL_STAGES, PARTNERSHIP_CONFIG, parsePartnershipTypes } from './deal-card'
import type { Deal } from './deal-card'
import type { DealStage, PartnershipType } from '@/lib/db/schema'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import { ChevronDown, ExternalLink, MoreHorizontal, ArrowRight } from 'lucide-react'

interface PipelineSectionProps {
  deals: Deal[]
  onStageChange: (dealId: string, newStage: DealStage) => void
  onPartnershipChange: (dealId: string, types: PartnershipType[]) => void
  onAddDeal: () => void
}

const COLUMN_COLORS: Record<DealStage, string> = {
  discovery_call_completed: 'bg-blue-500',
  demonstration_complete: 'bg-indigo-500',
  solution_scoping_completed: 'bg-violet-500',
  proposal_sent: 'bg-purple-500',
  negotiation_objections: 'bg-fuchsia-500',
  quote_sent: 'bg-pink-500',
  closed_won: 'bg-green-500',
  closed_lost: 'bg-red-500',
}

function BoardCard({
  deal,
  onStageChange,
  onPartnershipChange,
}: {
  deal: Deal
  onStageChange: (dealId: string, newStage: DealStage) => void
  onPartnershipChange: (dealId: string, types: PartnershipType[]) => void
}) {
  const partnershipTypes = parsePartnershipTypes(deal.partnershipTypes)

  const togglePartnership = (type: PartnershipType) => {
    const current = parsePartnershipTypes(deal.partnershipTypes)
    const next = current.includes(type)
      ? current.filter(t => t !== type)
      : [...current, type]
    onPartnershipChange(deal.id, next)
  }

  const closeDate = deal.closeDate
    ? new Date(deal.closeDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : null

  return (
    <div className="bg-white rounded border border-gray-200 shadow-sm hover:shadow-md transition-shadow group">
      <div className="p-3">
        {/* Deal name + link */}
        <div className="flex items-start justify-between gap-1">
          <div className="min-w-0 flex-1">
            {deal.hubspotUrl ? (
              <a
                href={deal.hubspotUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-medium text-[#0091ae] hover:underline truncate block"
              >
                {deal.dealName}
              </a>
            ) : (
              <span className="text-sm font-medium text-gray-900 truncate block">{deal.dealName}</span>
            )}
          </div>
          {/* Actions menu */}
          <DropdownMenu>
            <DropdownMenuTrigger className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 -mt-0.5 -mr-1 hover:bg-gray-100 rounded">
              <MoreHorizontal className="h-3.5 w-3.5 text-gray-400" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuLabel className="text-xs">Move to</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {ALL_STAGES.map(stage => (
                <DropdownMenuItem
                  key={stage}
                  onClick={() => onStageChange(deal.id, stage)}
                  className={cn(
                    'text-xs cursor-pointer',
                    deal.effectiveStage === stage && 'font-semibold bg-blue-50'
                  )}
                >
                  <ArrowRight className="h-3 w-3 mr-2 text-gray-400" />
                  {STAGE_LABELS[stage]}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs">Partnership Type</DropdownMenuLabel>
              {(Object.keys(PARTNERSHIP_CONFIG) as PartnershipType[]).map(type => {
                const config = PARTNERSHIP_CONFIG[type]
                const Icon = config.icon
                const isSelected = partnershipTypes.includes(type)
                return (
                  <DropdownMenuItem
                    key={type}
                    onClick={() => togglePartnership(type)}
                    className="text-xs cursor-pointer flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <Icon className={cn('h-3.5 w-3.5', config.color)} />
                      {config.label}
                    </span>
                    {isSelected && <span className="text-green-600 font-bold text-[10px]">&#10003;</span>}
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Company / Contact */}
        {(deal.companyName || deal.contactName) && (
          <p className="text-xs text-gray-500 mt-0.5 truncate">
            {deal.companyName}{deal.companyName && deal.contactName ? ' · ' : ''}{deal.contactName}
          </p>
        )}

        {/* Partnership badges */}
        {partnershipTypes.length > 0 && (
          <div className="flex gap-1 mt-1.5 flex-wrap">
            {partnershipTypes.map(t => {
              const config = PARTNERSHIP_CONFIG[t]
              if (!config) return null
              const Icon = config.icon
              return (
                <span key={t} className={cn('inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[10px] font-medium', config.bg, config.color)}>
                  <Icon className="h-2.5 w-2.5" />
                  {config.label}
                </span>
              )
            })}
          </div>
        )}

        {/* Amount + Close date row */}
        <div className="flex items-center justify-between mt-2">
          <span className="text-sm font-semibold text-gray-900">
            {formatCurrency(deal.dealValue)}
          </span>
          {closeDate && (
            <span className="text-[11px] text-gray-400">
              {closeDate}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

export function PipelineSection({ deals, onStageChange, onPartnershipChange, onAddDeal }: PipelineSectionProps) {
  const columns = PIPELINE_STAGES.map(stage => {
    const stageDeals = deals.filter(d => d.effectiveStage === stage)
    const totalValue = stageDeals.reduce((sum, d) => sum + (d.dealValue || 0), 0)
    return { stage, label: STAGE_LABELS[stage], deals: stageDeals, totalValue }
  })

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-xl font-bold text-foreground">Pipeline Tracker</h2>
          <p className="text-sm text-muted-foreground">
            {deals.length} active deal{deals.length !== 1 ? 's' : ''} · {formatCurrency(deals.reduce((s, d) => s + (d.dealValue || 0), 0))} total
          </p>
        </div>
        <button
          onClick={onAddDeal}
          className="px-4 py-2 text-sm font-medium bg-deal-primary hover:bg-deal-secondary text-white rounded-lg transition-colors"
        >
          + Add Deal
        </button>
      </div>

      <div className="bg-gray-50 rounded-lg p-3 -mx-2 overflow-x-auto">
        <div className="grid grid-cols-6 gap-3 min-w-[1200px]">
          {columns.map(col => (
            <div key={col.stage} className="min-h-[300px] flex flex-col">
              {/* Column header */}
              <div className="mb-2">
                <div className={cn('h-1 rounded-full mb-2', COLUMN_COLORS[col.stage])} />
                <div className="px-1">
                  <h3 className="text-[13px] font-semibold text-gray-800">{col.label}</h3>
                  <p className="text-[11px] text-gray-500">
                    {col.deals.length} deal{col.deals.length !== 1 ? 's' : ''} · {formatCurrency(col.totalValue)}
                  </p>
                </div>
              </div>

              {/* Cards */}
              <div className="space-y-2 flex-1">
                {col.deals.length === 0 ? (
                  <div className="border border-dashed border-gray-300 rounded-lg p-4 text-center">
                    <p className="text-xs text-gray-400">No deals</p>
                  </div>
                ) : (
                  col.deals.map(deal => (
                    <BoardCard
                      key={deal.id}
                      deal={deal}
                      onStageChange={onStageChange}
                      onPartnershipChange={onPartnershipChange}
                    />
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
