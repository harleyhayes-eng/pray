'use client'

import { cn } from '@/lib/utils'
import type { DealStage, PartnershipType } from '@/lib/db/schema'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import { ChevronDown, ExternalLink, Radio, Tv, Rocket } from 'lucide-react'

export interface Deal {
  id: string
  dealName: string
  contactName: string | null
  companyName: string | null
  dealValue: number | null
  stage: DealStage
  stageOverride: DealStage | null
  effectiveStage: DealStage
  stageEnteredAt: string | Date
  hubspotUrl: string | null
  hubspotDealId: string | null
  closeDate: string | Date | null
  isWon: boolean
  superFunnelStarted: boolean
  pilotStartDate: string | Date | null
  partnershipTypes: string | null // JSON string
  notes: string | null
}

const STAGE_LABELS: Record<DealStage, string> = {
  discovery_call_completed: 'Discovery Call Completed',
  demonstration_complete: 'Demonstration Complete',
  solution_scoping_completed: 'Solution Scoping Completed',
  proposal_sent: 'Proposal Sent',
  negotiation_objections: 'Negotiation & Objections',
  quote_sent: 'Quote Sent for Signature',
  closed_won: 'Closed Won',
  closed_lost: 'Closed Lost',
}

const PARTNERSHIP_CONFIG: Record<PartnershipType, { label: string; icon: typeof Radio; color: string; bg: string }> = {
  radio: { label: 'Radio', icon: Radio, color: 'text-purple-700', bg: 'bg-purple-100' },
  tv: { label: 'TV', icon: Tv, color: 'text-blue-700', bg: 'bg-blue-100' },
  superfunnel: { label: 'SuperFunnel', icon: Rocket, color: 'text-orange-700', bg: 'bg-orange-100' },
}

const PIPELINE_STAGES: DealStage[] = ['discovery_call_completed', 'demonstration_complete', 'solution_scoping_completed', 'proposal_sent', 'negotiation_objections', 'quote_sent']
const ALL_STAGES: DealStage[] = [...PIPELINE_STAGES, 'closed_won', 'closed_lost']

function getDaysInStage(stageEnteredAt: string | Date): number {
  const entered = new Date(stageEnteredAt)
  return Math.floor((Date.now() - entered.getTime()) / (1000 * 60 * 60 * 24))
}

function formatCurrency(value: number | null): string {
  if (value === null || value === undefined) return '--'
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value)
}

function parsePartnershipTypes(raw: string | null): PartnershipType[] {
  if (!raw) return []
  try { return JSON.parse(raw) } catch { return [] }
}

function PartnershipBadges({ types }: { types: PartnershipType[] }) {
  if (types.length === 0) return null
  return (
    <div className="flex gap-1 mt-2 flex-wrap">
      {types.map(t => {
        const config = PARTNERSHIP_CONFIG[t]
        if (!config) return null
        const Icon = config.icon
        return (
          <span key={t} className={cn('inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium', config.bg, config.color)}>
            <Icon className="h-2.5 w-2.5" />
            {config.label}
          </span>
        )
      })}
    </div>
  )
}

interface DealCardProps {
  deal: Deal
  onStageChange: (dealId: string, newStage: DealStage) => void
  onPartnershipChange: (dealId: string, types: PartnershipType[]) => void
  onStartSuperFunnel?: (dealId: string) => void
  variant?: 'pipeline' | 'closed' | 'superfunnel'
}

export function DealCard({ deal, onStageChange, onPartnershipChange, onStartSuperFunnel, variant = 'pipeline' }: DealCardProps) {
  const daysInStage = getDaysInStage(deal.stageEnteredAt)
  const partnershipTypes = parsePartnershipTypes(deal.partnershipTypes)

  const togglePartnership = (type: PartnershipType) => {
    const current = parsePartnershipTypes(deal.partnershipTypes)
    const next = current.includes(type)
      ? current.filter(t => t !== type)
      : [...current, type]
    onPartnershipChange(deal.id, next)
  }

  return (
    <div className="bg-white border rounded-lg p-4 shadow-sm hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h4 className="font-semibold text-sm truncate">{deal.dealName}</h4>
          {deal.companyName && (
            <p className="text-xs text-muted-foreground truncate">{deal.companyName}</p>
          )}
          {deal.contactName && (
            <p className="text-xs text-muted-foreground truncate">{deal.contactName}</p>
          )}
        </div>
        {deal.hubspotUrl && (
          <a
            href={deal.hubspotUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted-foreground hover:text-deal-primary shrink-0"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>

      <PartnershipBadges types={partnershipTypes} />

      <div className="mt-3 flex items-center justify-between">
        <span className="text-sm font-medium text-deal-primary">
          {formatCurrency(deal.dealValue)}
        </span>
        <span className={cn(
          'text-xs',
          daysInStage > 14 ? 'text-amber-600' : 'text-muted-foreground'
        )}>
          {daysInStage}d in stage
        </span>
      </div>

      {variant === 'pipeline' && (
        <div className="mt-3 flex gap-2">
          {/* Stage dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger className="flex-1 flex items-center justify-between px-3 py-1.5 text-xs bg-gray-50 hover:bg-gray-100 rounded border transition-colors">
              <span>{STAGE_LABELS[deal.effectiveStage]}</span>
              <ChevronDown className="h-3 w-3 ml-1" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
              {ALL_STAGES.map(stage => (
                <DropdownMenuItem
                  key={stage}
                  onClick={() => onStageChange(deal.id, stage)}
                  className={cn(
                    'text-xs cursor-pointer',
                    deal.effectiveStage === stage && 'font-semibold bg-deal-light'
                  )}
                >
                  {STAGE_LABELS[stage]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Partnership type dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-1 px-2 py-1.5 text-xs bg-gray-50 hover:bg-gray-100 rounded border transition-colors">
              {partnershipTypes.length > 0 ? (
                <span className="flex gap-0.5">
                  {partnershipTypes.map(t => {
                    const Icon = PARTNERSHIP_CONFIG[t]?.icon
                    return Icon ? <Icon key={t} className="h-3 w-3" /> : null
                  })}
                </span>
              ) : (
                <span className="text-muted-foreground">Type</span>
              )}
              <ChevronDown className="h-3 w-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuLabel className="text-xs">Partnership Type</DropdownMenuLabel>
              <DropdownMenuSeparator />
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
                    {isSelected && <span className="text-green-600 font-bold">✓</span>}
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}

      {variant === 'closed' && onStartSuperFunnel && !deal.superFunnelStarted && (
        <button
          onClick={() => onStartSuperFunnel(deal.id)}
          className="mt-3 w-full px-3 py-1.5 text-xs font-medium bg-orange-500 hover:bg-orange-600 text-white rounded transition-colors"
        >
          Start Super Funnel
        </button>
      )}

      {variant === 'closed' && deal.superFunnelStarted && (
        <div className="mt-3 px-3 py-1.5 text-xs text-center bg-green-50 text-green-700 rounded border border-green-200">
          Super Funnel Active
        </div>
      )}

      {deal.notes && (
        <p className="mt-2 text-xs text-muted-foreground line-clamp-2">{deal.notes}</p>
      )}
    </div>
  )
}

export { STAGE_LABELS, PIPELINE_STAGES, ALL_STAGES, PARTNERSHIP_CONFIG, formatCurrency, getDaysInStage, parsePartnershipTypes }
