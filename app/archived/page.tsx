'use client'

import { useState, useEffect, useMemo } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Archive,
  RotateCcw,
  Loader2,
  Building2,
  Users,
} from 'lucide-react'

interface ArchivedAccount {
  id: string
  name: string
  company: string | null
  email: string | null
  phone: string | null
  category: string
  updatedAt: string
}

interface ArchivedCompany {
  company: string
  accounts: ArchivedAccount[]
}

export default function ArchivedPage() {
  const [archivedAccounts, setArchivedAccounts] = useState<ArchivedAccount[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [restoringCompany, setRestoringCompany] = useState<string | null>(null)

  // Group accounts by company
  const archivedCompanies = useMemo(() => {
    const companyMap = new Map<string, ArchivedAccount[]>()

    for (const account of archivedAccounts) {
      const companyName = account.company || account.name || 'Unknown'
      if (!companyMap.has(companyName)) {
        companyMap.set(companyName, [])
      }
      companyMap.get(companyName)!.push(account)
    }

    return Array.from(companyMap.entries()).map(([company, accounts]) => ({
      company,
      accounts,
    }))
  }, [archivedAccounts])

  useEffect(() => {
    fetchArchivedAccounts()
  }, [])

  const fetchArchivedAccounts = async () => {
    setIsLoading(true)
    try {
      const res = await fetch('/api/archived')
      const data = await res.json()
      setArchivedAccounts(data.accounts || [])
    } catch (error) {
      console.error('Error fetching archived accounts:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleRestoreCompany = async (companyData: ArchivedCompany) => {
    setRestoringCompany(companyData.company)
    try {
      // Restore all accounts for this company
      await Promise.all(
        companyData.accounts.map(account =>
          fetch('/api/archived', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accountId: account.id, action: 'restore' }),
          })
        )
      )

      // Remove all accounts for this company from state
      const accountIds = new Set(companyData.accounts.map(a => a.id))
      setArchivedAccounts(prev => prev.filter(a => !accountIds.has(a.id)))
    } catch (error) {
      console.error('Error restoring company:', error)
    } finally {
      setRestoringCompany(null)
    }
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b">
        <div className="flex items-center justify-between px-6 py-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <Archive className="h-6 w-6 text-muted-foreground" />
              Archived Organizations
            </h1>
            <p className="text-sm text-muted-foreground">
              Organizations you&apos;ve chosen to forget - restore them anytime
            </p>
          </div>
        </div>
      </header>

      <main className="p-6 max-w-4xl mx-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : archivedCompanies.length === 0 ? (
          <div className="text-center py-12 bg-muted/30 rounded-lg">
            <Archive className="h-12 w-12 mx-auto text-muted-foreground/50 mb-3" />
            <p className="text-muted-foreground">No archived organizations</p>
            <p className="text-sm text-muted-foreground/70">
              When you &quot;forget&quot; an organization, it will appear here
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {archivedCompanies.map((companyData) => (
              <Card key={companyData.company} className="p-4">
                <div className="flex items-center gap-4">
                  <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-muted">
                    <Building2 className="h-5 w-5 text-muted-foreground" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-semibold">{companyData.company}</span>
                    </div>
                    <div className="flex items-center gap-1 text-sm text-muted-foreground">
                      <Users className="h-3 w-3" />
                      {companyData.accounts.length} contact{companyData.accounts.length !== 1 ? 's' : ''}
                    </div>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleRestoreCompany(companyData)}
                    disabled={restoringCompany === companyData.company}
                  >
                    {restoringCompany === companyData.company ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <>
                        <RotateCcw className="h-4 w-4 mr-1" />
                        Restore
                      </>
                    )}
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  )
}
