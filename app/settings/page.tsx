'use client'

import { useState, useEffect } from 'react'
import { signIn, signOut, useSession } from 'next-auth/react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Settings,
  Link2,
  Check,
  X,
  RefreshCw,
  Bell,
  Moon,
  Sun,
  Loader2,
} from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'

interface SyncStatusData {
  source: string
  lastSyncAt: Date | null
  lastSyncStatus: string | null
  isConnected: boolean
}

interface HubSpotStatus {
  connected: boolean
  portalId: string | null
  isExpired?: boolean
}

export default function SettingsPage() {
  const { data: session, status } = useSession()
  const [darkMode, setDarkMode] = useState(false)
  const [freshThreshold, setFreshThreshold] = useState(14)
  const [forgottenThreshold, setForgottenThreshold] = useState(30)
  const [fireUrgencyHours, setFireUrgencyHours] = useState(24)
  const [emailDigest, setEmailDigest] = useState(true)
  const [browserNotifications, setBrowserNotifications] = useState(false)
  const [syncStatuses, setSyncStatuses] = useState<SyncStatusData[]>([])
  const [isSyncing, setIsSyncing] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [gmailConnected, setGmailConnected] = useState(false)
  const [hubspotStatus, setHubspotStatus] = useState<HubSpotStatus>({ connected: false, portalId: null })

  // Check if Gmail is connected via sync status or session
  const emailSyncStatus = syncStatuses.find(s => s.source === 'email')
  const isGmailConnected = gmailConnected || emailSyncStatus?.isConnected || false

  // Fetch sync statuses and connection statuses on mount
  useEffect(() => {
    fetchSyncStatuses()
    checkGmailConnection()
    checkHubspotConnection()
  }, [])

  const fetchSyncStatuses = async () => {
    try {
      const response = await fetch('/api/sync')
      if (response.ok) {
        const data = await response.json()
        setSyncStatuses(data.statuses || [])
      }
    } catch (error) {
      console.error('Failed to fetch sync statuses:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const checkGmailConnection = async () => {
    try {
      const response = await fetch('/api/gmail/status')
      if (response.ok) {
        const data = await response.json()
        setGmailConnected(data.connected)
      }
    } catch (error) {
      console.error('Failed to check Gmail connection:', error)
    }
  }

  const checkHubspotConnection = async () => {
    try {
      const response = await fetch('/api/hubspot/status')
      if (response.ok) {
        const data = await response.json()
        setHubspotStatus({
          connected: data.connected,
          portalId: data.portalId,
          isExpired: data.isExpired,
        })
      }
    } catch (error) {
      console.error('Failed to check HubSpot connection:', error)
    }
  }

  const handleConnectHubspot = () => {
    window.location.href = '/api/hubspot/connect'
  }

  const handleDisconnectHubspot = async () => {
    try {
      await fetch('/api/hubspot/disconnect', { method: 'POST' })
      setHubspotStatus({ connected: false, portalId: null })
      await fetchSyncStatuses()
    } catch (error) {
      console.error('Failed to disconnect HubSpot:', error)
    }
  }

  const getSyncStatus = (source: string): SyncStatusData | undefined => {
    return syncStatuses.find(s => s.source === source)
  }

  const handleConnectGmail = () => {
    // Use NextAuth to sign in with Google
    signIn('google', { callbackUrl: '/settings?connected=gmail' })
  }

  const handleDisconnectGmail = async () => {
    try {
      await fetch('/api/gmail/disconnect', { method: 'POST' })
      setGmailConnected(false)
      await fetchSyncStatuses()
    } catch (error) {
      console.error('Failed to disconnect:', error)
    }
  }

  const handleSync = async (source: string) => {
    setIsSyncing(source)
    try {
      // For email sync, first ensure tokens are stored in DB
      if (source === 'email') {
        await fetch('/api/gmail/connect', { method: 'POST' })
      }

      const response = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source }),
      })
      if (response.ok) {
        await fetchSyncStatuses()
        await checkGmailConnection()
      }
    } catch (error) {
      console.error('Sync failed:', error)
    } finally {
      setIsSyncing(null)
    }
  }

  const integrations = [
    {
      id: 'hubspot',
      name: 'HubSpot',
      description: hubspotStatus.connected && hubspotStatus.portalId
        ? `Connected to Portal ${hubspotStatus.portalId}`
        : 'Sync contacts, companies, deals, and activities',
      icon: '🟠',
      isConnected: hubspotStatus.connected,
      syncSource: 'hubspot',
    },
    {
      id: 'google',
      name: 'Gmail',
      description: 'Monitor email threads and responses',
      icon: '📧',
      isConnected: isGmailConnected,
      syncSource: 'email',
    },
    {
      id: 'linkedin',
      name: 'LinkedIn Sales Navigator',
      description: 'Track InMail and engagement',
      icon: '🔗',
      isConnected: false,
      syncSource: null,
    },
    {
      id: 'avoma',
      name: 'Avoma',
      description: 'Import meeting transcripts and action items',
      icon: '🎙️',
      isConnected: false,
      syncSource: null,
    },
    {
      id: 'slack',
      name: 'Slack',
      description: 'Monitor internal mentions and threads',
      icon: '💼',
      isConnected: false,
      syncSource: null,
    },
  ]

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b">
        <div className="flex items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <Settings className="h-6 w-6 text-fairy-600" />
            <div>
              <h1 className="text-2xl font-bold text-foreground">Settings</h1>
              <p className="text-sm text-muted-foreground">
                Configure integrations and preferences
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="p-6 max-w-4xl mx-auto space-y-8">
        {/* Integrations */}
        <section>
          <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
            <Link2 className="h-5 w-5" />
            Integrations
          </h2>
          <div className="grid gap-4">
            {integrations.map((integration) => {
              const syncStatus = integration.syncSource ? getSyncStatus(integration.syncSource) : null
              const lastSyncAt = syncStatus?.lastSyncAt ? new Date(syncStatus.lastSyncAt) : null

              return (
                <Card key={integration.id}>
                  <CardContent className="p-4">
                    <div className="flex items-center gap-4">
                      <span className="text-2xl">{integration.icon}</span>
                      <div className="flex-1">
                        <h3 className="font-semibold">{integration.name}</h3>
                        <p className="text-sm text-muted-foreground">
                          {integration.description}
                        </p>
                        {lastSyncAt && (
                          <p className="text-xs text-muted-foreground mt-1">
                            Last synced {formatDistanceToNow(lastSyncAt, { addSuffix: true })}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        {integration.id === 'hubspot' ? (
                          // HubSpot integration
                          isLoading ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : integration.isConnected ? (
                            <>
                              <Badge variant="default" className="bg-found-primary">
                                <Check className="h-3 w-3 mr-1" />
                                Connected
                              </Badge>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleSync('hubspot')}
                                disabled={isSyncing === 'hubspot'}
                              >
                                {isSyncing === 'hubspot' ? (
                                  <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                                ) : (
                                  <RefreshCw className="h-4 w-4 mr-1" />
                                )}
                                Sync
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-destructive"
                                onClick={handleDisconnectHubspot}
                              >
                                <X className="h-4 w-4 mr-1" />
                                Disconnect
                              </Button>
                            </>
                          ) : (
                            <Button onClick={handleConnectHubspot}>
                              Connect HubSpot
                            </Button>
                          )
                        ) : integration.id === 'google' ? (
                          // Gmail integration
                          isLoading ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : integration.isConnected ? (
                            <>
                              <Badge variant="default" className="bg-found-primary">
                                <Check className="h-3 w-3 mr-1" />
                                Connected
                              </Badge>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleSync('email')}
                                disabled={isSyncing === 'email'}
                              >
                                {isSyncing === 'email' ? (
                                  <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                                ) : (
                                  <RefreshCw className="h-4 w-4 mr-1" />
                                )}
                                Sync
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-destructive"
                                onClick={handleDisconnectGmail}
                              >
                                <X className="h-4 w-4 mr-1" />
                                Disconnect
                              </Button>
                            </>
                          ) : (
                            <Button onClick={handleConnectGmail}>
                              Connect Gmail
                            </Button>
                          )
                        ) : integration.isConnected ? (
                          <>
                            <Badge variant="default" className="bg-found-primary">
                              <Check className="h-3 w-3 mr-1" />
                              Connected
                            </Badge>
                            {integration.syncSource && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleSync(integration.syncSource!)}
                                disabled={isSyncing === integration.syncSource}
                              >
                                {isSyncing === integration.syncSource ? (
                                  <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                                ) : (
                                  <RefreshCw className="h-4 w-4 mr-1" />
                                )}
                                Sync
                              </Button>
                            )}
                            <Button variant="ghost" size="sm" className="text-destructive">
                              <X className="h-4 w-4 mr-1" />
                              Disconnect
                            </Button>
                          </>
                        ) : (
                          <Button disabled variant="outline">
                            Coming Soon
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </section>

        {/* Thresholds */}
        <section>
          <h2 className="text-xl font-semibold mb-4">Categorization Thresholds</h2>
          <Card>
            <CardContent className="p-6 space-y-6">
              <div>
                <label className="block text-sm font-medium mb-2">
                  Fresh Follow Up Threshold (days)
                </label>
                <p className="text-xs text-muted-foreground mb-2">
                  Accounts with no contact in this many days will appear in Fresh
                </p>
                <input
                  type="range"
                  min="7"
                  max="30"
                  value={freshThreshold}
                  onChange={(e) => setFreshThreshold(Number(e.target.value))}
                  className="w-full"
                />
                <div className="flex justify-between text-sm text-muted-foreground">
                  <span>7 days</span>
                  <span className="font-medium text-fresh-primary">{freshThreshold} days</span>
                  <span>30 days</span>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">
                  Forgotten Follow Up Threshold (days)
                </label>
                <p className="text-xs text-muted-foreground mb-2">
                  Accounts with no contact in this many days will appear in Forgotten
                </p>
                <input
                  type="range"
                  min="30"
                  max="90"
                  value={forgottenThreshold}
                  onChange={(e) => setForgottenThreshold(Number(e.target.value))}
                  className="w-full"
                />
                <div className="flex justify-between text-sm text-muted-foreground">
                  <span>30 days</span>
                  <span className="font-medium text-forgotten-primary">{forgottenThreshold} days</span>
                  <span>90 days</span>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">
                  Fire Urgency Threshold (hours)
                </label>
                <p className="text-xs text-muted-foreground mb-2">
                  Unreplied messages older than this will appear in Fire
                </p>
                <input
                  type="range"
                  min="12"
                  max="72"
                  value={fireUrgencyHours}
                  onChange={(e) => setFireUrgencyHours(Number(e.target.value))}
                  className="w-full"
                />
                <div className="flex justify-between text-sm text-muted-foreground">
                  <span>12 hours</span>
                  <span className="font-medium text-fire-primary">{fireUrgencyHours} hours</span>
                  <span>72 hours</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* Notifications */}
        <section>
          <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
            <Bell className="h-5 w-5" />
            Notifications
          </h2>
          <Card>
            <CardContent className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-medium">Daily Email Digest</h3>
                  <p className="text-sm text-muted-foreground">
                    Receive a morning summary of your follow-ups
                  </p>
                </div>
                <Button
                  variant={emailDigest ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setEmailDigest(!emailDigest)}
                >
                  {emailDigest ? 'Enabled' : 'Disabled'}
                </Button>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-medium">Browser Notifications</h3>
                  <p className="text-sm text-muted-foreground">
                    Get real-time alerts for urgent items
                  </p>
                </div>
                <Button
                  variant={browserNotifications ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setBrowserNotifications(!browserNotifications)}
                >
                  {browserNotifications ? 'Enabled' : 'Disabled'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* Appearance */}
        <section>
          <h2 className="text-xl font-semibold mb-4">Appearance</h2>
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  {darkMode ? (
                    <Moon className="h-5 w-5" />
                  ) : (
                    <Sun className="h-5 w-5" />
                  )}
                  <div>
                    <h3 className="font-medium">Dark Mode</h3>
                    <p className="text-sm text-muted-foreground">
                      Toggle dark theme for the interface
                    </p>
                  </div>
                </div>
                <Button
                  variant={darkMode ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setDarkMode(!darkMode)}
                >
                  {darkMode ? 'On' : 'Off'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* Industry Focus */}
        <section>
          <h2 className="text-xl font-semibold mb-4">Content Preferences</h2>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Industry Focus</CardTitle>
              <CardDescription>
                Select industries to prioritize for Fresh Follow Up content suggestions
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {[
                  'Mega Church',
                  'Media Ministry',
                  'Radio Ministry',
                  'TV Ministry',
                  'Church Tech',
                  'Worship',
                  'Christian Media',
                  'Pastoral Resources',
                ].map((industry) => (
                  <Badge
                    key={industry}
                    variant="outline"
                    className="cursor-pointer hover:bg-fairy-100"
                  >
                    {industry}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>
        </section>

        {/* Account */}
        <section>
          <h2 className="text-xl font-semibold mb-4">Account</h2>
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-medium">{session?.user?.email}</h3>
                  <p className="text-sm text-muted-foreground">
                    Signed in with Google
                  </p>
                </div>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => signOut({ callbackUrl: '/auth/signin' })}
                >
                  Sign Out
                </Button>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* Save button */}
        <div className="flex justify-end">
          <Button size="lg">
            Save Settings
          </Button>
        </div>
      </main>
    </div>
  )
}
