'use client'

import { useState, useEffect, useCallback, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { FireSection } from '@/components/dashboard/fire-section'
import { FreshSection } from '@/components/dashboard/fresh-section'
import { ForgottenSection } from '@/components/dashboard/forgotten-section'
import { CompletedSection } from '@/components/dashboard/completed-section'
import { LostFoundFlipSection } from '@/components/dashboard/lost-found-flip-section'
import { DealDashboard } from '@/components/deals/deal-dashboard'
import { Button } from '@/components/ui/button'
import { AddTaskModal } from '@/components/add-task-modal'
import { AddCompanyModal } from '@/components/add-company-modal'
import { RefreshCw, Search, Bell, User, Undo2, Plus, Building2, Tag, Instagram, X } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { AccountCategory, AccountStatus } from '@/lib/db/schema'

interface CustomTask {
  id: string
  accountId: string
  priority: 'fire' | 'fresh' | 'forgotten'
  description: string
  dueDate: string
  status: string
  accountName: string
  accountCompany: string | null
}

interface Contact {
  id: string
  accountId: string
  accountName: string
  title: string
  description?: string
  daysSinceContact?: number
  email?: string
  phone?: string
  hubspotId?: string
  dealValue?: number
  dealStage?: string
  accountStatus?: AccountStatus
}

interface Organization {
  company: string
  contacts: Contact[]
  totalDealValue: number
  oldestDaysSinceContact: number
  newestDaysSinceContact: number
  hubspotCompanyId?: string | null
  emojiTags?: string[]
}

interface Counts {
  fire: number
  fresh: number
  forgotten: number
  lff: number
  fireOrgs: number
  freshOrgs: number
  forgottenOrgs: number
}

interface UndoAction {
  type: 'complete' | 'move' | 'forget' | 'completeAll'
  ids: string[]
  previousCategory?: AccountCategory
  description: string
}

function Dashboard() {
  const searchParams = useSearchParams()
  const section = searchParams.get('section')
  const mode = searchParams.get('mode')
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [fireOrgs, setFireOrgs] = useState<Organization[]>([])
  const [freshOrgs, setFreshOrgs] = useState<Organization[]>([])
  const [forgottenOrgs, setForgottenOrgs] = useState<Organization[]>([])
  const [completedOrgs, setCompletedOrgs] = useState<Organization[]>([])
  const [counts, setCounts] = useState<Counts>({
    fire: 0, fresh: 0, forgotten: 0, lff: 0,
    fireOrgs: 0, freshOrgs: 0, forgottenOrgs: 0
  })
  const [undoStack, setUndoStack] = useState<UndoAction[]>([])
  const [showUndo, setShowUndo] = useState(false)
  const [isAddTaskModalOpen, setIsAddTaskModalOpen] = useState(false)
  const [isAddCompanyModalOpen, setIsAddCompanyModalOpen] = useState(false)
  const [customTasks, setCustomTasks] = useState<CustomTask[]>([])
  const [lffItems, setLffItems] = useState<any[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [hubspotPortalId, setHubspotPortalId] = useState<string | null>(null)
  const [selectedTags, setSelectedTags] = useState<Set<string>>(new Set())

  // Available emoji tags for filtering
  const availableEmojis = [
    { emoji: '📅', label: "Demo'd" },
    { emoji: '📺', label: 'TV' },
    { emoji: '🎙️', label: 'Radio' },
    { emoji: '🤝', label: 'Pushpay' },
    { emoji: 'instagram', label: 'IG Responded', isIcon: true },
  ]

  // Render tag (emoji or icon)
  const renderTag = (tag: string, size: 'sm' | 'lg' = 'sm') => {
    if (tag === 'instagram') {
      return <Instagram className={size === 'lg' ? 'h-5 w-5 text-pink-500' : 'h-4 w-4 text-pink-500'} />
    }
    return <span className={size === 'lg' ? 'text-lg' : 'text-base'}>{tag}</span>
  }

  const toggleTag = (tag: string) => {
    const newTags = new Set(selectedTags)
    if (newTags.has(tag)) {
      newTags.delete(tag)
    } else {
      newTags.add(tag)
    }
    setSelectedTags(newTags)
  }

  // Fetch custom tasks
  const fetchCustomTasks = useCallback(async () => {
    try {
      const res = await fetch('/api/custom-tasks')
      const data = await res.json()
      setCustomTasks(data.tasks || [])
    } catch (error) {
      console.error('Error fetching custom tasks:', error)
    }
  }, [])

  // Fetch tasks from API grouped by organization
  const fetchData = useCallback(async () => {
    setIsLoading(true)
    try {
      const [fireRes, freshRes, forgottenRes, lostRes, foundRes, flipRes, completedRes] = await Promise.all([
        fetch('/api/tasks?category=fire&status=pending&groupBy=organization'),
        fetch('/api/tasks?category=fresh&status=pending&groupBy=organization'),
        fetch('/api/tasks?category=forgotten&status=pending&groupBy=organization'),
        fetch('/api/tasks?category=lost&status=pending&groupBy=organization'),
        fetch('/api/tasks?category=found&status=pending&groupBy=organization'),
        fetch('/api/tasks?category=flip&status=pending&groupBy=organization'),
        fetch('/api/tasks?status=completed&groupBy=organization'),
      ])

      const [fireData, freshData, forgottenData, lostData, foundData, flipData, completedData] = await Promise.all([
        fireRes.json(),
        freshRes.json(),
        forgottenRes.json(),
        lostRes.json(),
        foundRes.json(),
        flipRes.json(),
        completedRes.json(),
      ])

      // Deduplicate organizations - each org should only appear in its highest priority category
      // Priority: fire > fresh > forgotten (for main sections)
      const fireOrgNames = new Set((fireData.organizations || []).map((o: Organization) => o.company))

      // Fire orgs stay as-is (highest priority)
      const deduplicatedFireOrgs = fireData.organizations || []

      // Fresh orgs: remove any that also appear in fire
      const deduplicatedFreshOrgs = (freshData.organizations || []).filter(
        (org: Organization) => !fireOrgNames.has(org.company)
      )

      // Build fresh org names from the DEDUPLICATED list
      const deduplicatedFreshOrgNames = new Set(deduplicatedFreshOrgs.map((o: Organization) => o.company))

      // Forgotten orgs: remove any that appear in fire or (deduplicated) fresh
      const deduplicatedForgottenOrgs = (forgottenData.organizations || []).filter(
        (org: Organization) => !fireOrgNames.has(org.company) && !deduplicatedFreshOrgNames.has(org.company)
      )

      setFireOrgs(deduplicatedFireOrgs)
      setFreshOrgs(deduplicatedFreshOrgs)
      setForgottenOrgs(deduplicatedForgottenOrgs)
      setCompletedOrgs(completedData.organizations || [])

      // Capture HubSpot portal ID (same for all responses)
      if (fireData.hubspotPortalId) {
        setHubspotPortalId(fireData.hubspotPortalId)
      }

      // Transform lost/found/flip data for the LFF component
      const transformToLFF = (orgs: Organization[], sentimentCategory: 'lost' | 'found' | 'flip') =>
        orgs.flatMap(org =>
          org.contacts.map(contact => ({
            id: contact.id,
            accountId: contact.accountId,
            accountName: contact.accountName,
            email: contact.email,
            company: org.company,
            sentimentCategory,
            responseText: contact.description || contact.title || 'No response text',
            responseDate: new Date(),
            suggestedStrategy: sentimentCategory === 'flip' ? contact.description : undefined,
            confidenceScore: sentimentCategory === 'flip' ? 0.85 : undefined,
          }))
        )

      const allLffItems = [
        ...transformToLFF(lostData.organizations || [], 'lost'),
        ...transformToLFF(foundData.organizations || [], 'found'),
        ...transformToLFF(flipData.organizations || [], 'flip'),
      ]
      setLffItems(allLffItems)

      const lffCount = (lostData.totalContacts || 0) + (foundData.totalContacts || 0) + (flipData.totalContacts || 0)

      // Calculate counts based on deduplicated orgs
      const fireContactCount = deduplicatedFireOrgs.reduce((sum: number, org: Organization) => sum + org.contacts.length, 0)
      const freshContactCount = deduplicatedFreshOrgs.reduce((sum: number, org: Organization) => sum + org.contacts.length, 0)
      const forgottenContactCount = deduplicatedForgottenOrgs.reduce((sum: number, org: Organization) => sum + org.contacts.length, 0)

      setCounts({
        fire: fireContactCount,
        fresh: freshContactCount,
        forgotten: forgottenContactCount,
        lff: lffCount,
        fireOrgs: deduplicatedFireOrgs.length,
        freshOrgs: deduplicatedFreshOrgs.length,
        forgottenOrgs: deduplicatedForgottenOrgs.length,
      })
    } catch (error) {
      console.error('Error fetching tasks:', error)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchData()
    fetchCustomTasks()
  }, [fetchData, fetchCustomTasks])

  // Auto-sync emails every 5 minutes
  useEffect(() => {
    const syncEmails = async () => {
      try {
        console.log('Auto-syncing emails...')
        await fetch('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ source: 'email' }),
        })
        // Refresh data after sync
        fetchData()
        fetchCustomTasks()
      } catch (error) {
        console.error('Auto-sync error:', error)
      }
    }

    // Sync on initial load
    syncEmails()

    // Then sync every 30 minutes
    const interval = setInterval(syncEmails, 30 * 60 * 1000)

    return () => clearInterval(interval)
  }, [fetchData, fetchCustomTasks])

  // Show undo toast when action is added
  useEffect(() => {
    if (undoStack.length > 0) {
      setShowUndo(true)
      const timer = setTimeout(() => {
        setShowUndo(false)
        setUndoStack([])
      }, 8000) // Auto-hide after 8 seconds
      return () => clearTimeout(timer)
    }
  }, [undoStack])

  const addUndoAction = (action: UndoAction) => {
    setUndoStack([action])
  }

  const handleUndo = async () => {
    if (undoStack.length === 0) return

    const lastAction = undoStack[0]

    try {
      // Undo the action
      for (const id of lastAction.ids) {
        if (lastAction.type === 'complete' || lastAction.type === 'completeAll') {
          // Reopen the task
          await fetch('/api/tasks', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, action: 'reopen' }),
          })
        } else if (lastAction.type === 'move' && lastAction.previousCategory) {
          // Move back to previous category
          await fetch('/api/tasks', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, action: 'move', category: lastAction.previousCategory }),
          })
        } else if (lastAction.type === 'forget') {
          // Un-forget the account
          await fetch('/api/tasks', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, action: 'unforget' }),
          })
        }
      }

      setShowUndo(false)
      setUndoStack([])
      fetchData() // Refresh data
    } catch (error) {
      console.error('Error undoing action:', error)
    }
  }

  const removeFromOrgs = (id: string) => {
    setFireOrgs(prev => prev.map(org => ({
      ...org,
      contacts: org.contacts.filter(c => c.id !== id)
    })).filter(org => org.contacts.length > 0))

    setFreshOrgs(prev => prev.map(org => ({
      ...org,
      contacts: org.contacts.filter(c => c.id !== id)
    })).filter(org => org.contacts.length > 0))

    setForgottenOrgs(prev => prev.map(org => ({
      ...org,
      contacts: org.contacts.filter(c => c.id !== id)
    })).filter(org => org.contacts.length > 0))
  }

  // Filter organizations by search query and tags
  const filterOrgs = (orgs: Organization[]) => {
    let filtered = orgs

    // Filter by selected tags first
    if (selectedTags.size > 0) {
      filtered = filtered.filter(org =>
        org.emojiTags && org.emojiTags.some(tag => selectedTags.has(tag))
      )
    }

    // Then filter by search query
    if (!searchQuery.trim()) return filtered
    const query = searchQuery.toLowerCase()
    return filtered
      .map(org => ({
        ...org,
        contacts: org.contacts.filter(c =>
          c.accountName.toLowerCase().includes(query) ||
          org.company.toLowerCase().includes(query) ||
          c.email?.toLowerCase().includes(query) ||
          c.title?.toLowerCase().includes(query)
        )
      }))
      .filter(org => org.contacts.length > 0)
  }

  const filteredFireOrgs = filterOrgs(fireOrgs)
  const filteredFreshOrgs = filterOrgs(freshOrgs)
  const filteredForgottenOrgs = filterOrgs(forgottenOrgs)
  const filteredCompletedOrgs = filterOrgs(completedOrgs)
  const filteredLffItems = searchQuery.trim()
    ? lffItems.filter(item =>
        item.accountName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.company?.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : lffItems

  const handleComplete = async (id: string, followUpDate?: Date) => {
    // Find the contact to get name for undo message
    const allContacts = [...fireOrgs, ...freshOrgs, ...forgottenOrgs].flatMap(o => o.contacts)
    const contact = allContacts.find(c => c.id === id)

    try {
      await fetch('/api/tasks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          action: 'complete',
          followUpDate: followUpDate?.toISOString(),
        }),
      })
      removeFromOrgs(id)
      addUndoAction({
        type: 'complete',
        ids: [id],
        description: `Completed task for ${contact?.accountName || 'contact'}`,
      })
    } catch (error) {
      console.error('Error completing task:', error)
    }
  }

  const handleDeleteLffItem = async (id: string) => {
    try {
      // Delete the task
      await fetch(`/api/tasks?id=${id}`, {
        method: 'DELETE',
      })
      // Remove from local state
      setLffItems(prev => prev.filter(item => item.id !== id))
    } catch (error) {
      console.error('Error deleting LFF item:', error)
    }
  }

  const handleRecategorizeLff = async (id: string, newCategory: 'found' | 'lost' | 'flip') => {
    try {
      await fetch('/api/tasks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          action: 'move',
          category: newCategory,
        }),
      })
      // Update local state
      setLffItems(prev => prev.map(item =>
        item.id === id ? { ...item, sentimentCategory: newCategory } : item
      ))
    } catch (error) {
      console.error('Error recategorizing LFF item:', error)
    }
  }

  const handleCompleteAll = async (ids: string[], orgName?: string, followUpDate?: Date) => {
    try {
      await Promise.all(ids.map(id =>
        fetch('/api/tasks', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id,
            action: 'complete',
            followUpDate: followUpDate?.toISOString(),
          }),
        })
      ))
      ids.forEach(id => removeFromOrgs(id))
      addUndoAction({
        type: 'completeAll',
        ids,
        description: `Completed ${ids.length} tasks${orgName ? ` for ${orgName}` : ''}`,
      })
    } catch (error) {
      console.error('Error completing tasks:', error)
    }
  }

  const handleMove = async (id: string, category: AccountCategory) => {
    // Find current category for undo
    let previousCategory: AccountCategory = 'fresh'
    if (fireOrgs.some(o => o.contacts.some(c => c.id === id))) previousCategory = 'fire'
    else if (forgottenOrgs.some(o => o.contacts.some(c => c.id === id))) previousCategory = 'forgotten'

    const allContacts = [...fireOrgs, ...freshOrgs, ...forgottenOrgs].flatMap(o => o.contacts)
    const contact = allContacts.find(c => c.id === id)

    try {
      await fetch('/api/tasks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'move', category }),
      })
      removeFromOrgs(id)
      addUndoAction({
        type: 'move',
        ids: [id],
        previousCategory,
        description: `Moved ${contact?.accountName || 'contact'} to ${category}`,
      })
    } catch (error) {
      console.error('Error moving task:', error)
    }
  }

  const handleForget = async (accountId: string) => {
    // Find all tasks for this account
    const allOrgs = [...fireOrgs, ...freshOrgs, ...forgottenOrgs]
    const tasksToForget = allOrgs.flatMap(o => o.contacts.filter(c => c.accountId === accountId))
    const contact = tasksToForget[0]

    try {
      for (const task of tasksToForget) {
        await fetch('/api/tasks', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: task.id, action: 'forget' }),
        })
        removeFromOrgs(task.id)
      }
      addUndoAction({
        type: 'forget',
        ids: tasksToForget.map(t => t.id),
        description: `Forgot ${contact?.accountName || 'contact'}`,
      })
    } catch (error) {
      console.error('Error forgetting account:', error)
    }
  }

  const handleMoveAll = async (ids: string[], toCategory: AccountCategory, fromCategory: AccountCategory, orgName: string) => {
    try {
      await Promise.all(ids.map(id =>
        fetch('/api/tasks', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, action: 'move', category: toCategory }),
        })
      ))
      ids.forEach(id => removeFromOrgs(id))
      addUndoAction({
        type: 'move',
        ids,
        previousCategory: fromCategory,
        description: `Moved ${orgName} (${ids.length} contacts) to ${toCategory}`,
      })
    } catch (error) {
      console.error('Error moving tasks:', error)
    }
  }

  const handleSnooze = async (id: string, snoozeUntil: Date) => {
    // Find the contact for notification
    const allContacts = [...fireOrgs, ...freshOrgs, ...forgottenOrgs].flatMap(o => o.contacts)
    const contact = allContacts.find(c => c.id === id)

    try {
      await fetch('/api/tasks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          action: 'snooze',
          snoozeUntil: snoozeUntil.toISOString(),
        }),
      })
      // Remove from view (task will reappear when snooze date arrives)
      removeFromOrgs(id)
    } catch (error) {
      console.error('Error snoozing task:', error)
    }
  }

  const handleForgetAll = async (accountIds: string[], orgName: string) => {
    // Find all task IDs for these accounts
    const allOrgs = [...fireOrgs, ...freshOrgs, ...forgottenOrgs]
    const allTaskIds: string[] = []

    for (const accountId of accountIds) {
      const tasks = allOrgs.flatMap(o => o.contacts.filter(c => c.accountId === accountId))
      for (const task of tasks) {
        allTaskIds.push(task.id)
        await fetch('/api/tasks', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: task.id, action: 'forget' }),
        })
        removeFromOrgs(task.id)
      }
    }

    addUndoAction({
      type: 'forget',
      ids: allTaskIds,
      description: `Forgot ${orgName} (${allTaskIds.length} contacts)`,
    })
  }

  const handleUpdateStatus = async (id: string, status: AccountStatus) => {
    try {
      await fetch('/api/tasks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'updateStatus', accountStatus: status }),
      })

      // Update local state to reflect the change
      const updateContactStatus = (orgs: Organization[]) =>
        orgs.map(org => ({
          ...org,
          contacts: org.contacts.map(c =>
            c.id === id ? { ...c, accountStatus: status } : c
          ),
        }))

      setFireOrgs(prev => updateContactStatus(prev))
      setFreshOrgs(prev => updateContactStatus(prev))
      setForgottenOrgs(prev => updateContactStatus(prev))
    } catch (error) {
      console.error('Error updating status:', error)
    }
  }

  const handleSync = async () => {
    setIsRefreshing(true)
    try {
      // Sync both HubSpot and Gmail
      await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'all' }),
      })
      // Refresh data without full page reload
      await fetchData()
      await fetchCustomTasks()
    } catch (error) {
      console.error('Error syncing:', error)
    } finally {
      setIsRefreshing(false)
    }
  }

  const handleCompleteCustomTask = async (taskId: string) => {
    try {
      await fetch(`/api/custom-tasks/${taskId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'completed' }),
      })
      setCustomTasks(prev => prev.filter(t => t.id !== taskId))
    } catch (error) {
      console.error('Error completing custom task:', error)
    }
  }

  const handleDeleteCustomTask = async (taskId: string) => {
    try {
      await fetch(`/api/custom-tasks/${taskId}`, {
        method: 'DELETE',
      })
      setCustomTasks(prev => prev.filter(t => t.id !== taskId))
    } catch (error) {
      console.error('Error deleting custom task:', error)
    }
  }

  // Handle emoji tag updates - update local state so filter works immediately
  const handleUpdateEmojiTags = (accountId: string, newTags: string[]) => {
    const updateOrgTags = (orgs: Organization[]) =>
      orgs.map(org => {
        // Check if any contact in this org has the matching accountId
        const hasAccount = org.contacts.some(c => c.accountId === accountId)
        if (hasAccount) {
          return { ...org, emojiTags: newTags }
        }
        return org
      })

    setFireOrgs(prev => updateOrgTags(prev))
    setFreshOrgs(prev => updateOrgTags(prev))
    setForgottenOrgs(prev => updateOrgTags(prev))
    setCompletedOrgs(prev => updateOrgTags(prev))
  }

  // Filter custom tasks by priority
  const fireCustomTasks = customTasks.filter(t => t.priority === 'fire')
  const freshCustomTasks = customTasks.filter(t => t.priority === 'fresh')
  const forgottenCustomTasks = customTasks.filter(t => t.priority === 'forgotten')

  // Render single section or all
  const renderContent = () => {
    if (isLoading) {
      return (
        <div className="flex items-center justify-center py-20">
          <div className="text-center">
            <RefreshCw className="h-8 w-8 animate-spin mx-auto text-fairy-500" />
            <p className="mt-2 text-muted-foreground">Loading your follow-ups...</p>
          </div>
        </div>
      )
    }

    switch (section) {
      case 'fire':
        return (
          <FireSection
            organizations={filteredFireOrgs}
            totalContacts={counts.fire}
            customTasks={fireCustomTasks}
            hubspotPortalId={hubspotPortalId}
            onComplete={handleComplete}
            onMove={handleMove}
            onMoveAll={handleMoveAll}
            onForget={handleForget}
            onForgetAll={handleForgetAll}
            onCompleteAll={handleCompleteAll}
            onUpdateStatus={handleUpdateStatus}
            onUpdateEmojiTags={handleUpdateEmojiTags}
            onCompleteCustomTask={handleCompleteCustomTask}
            onDeleteCustomTask={handleDeleteCustomTask}
          />
        )
      case 'fresh':
        return (
          <FreshSection
            organizations={filteredFreshOrgs}
            totalContacts={counts.fresh}
            customTasks={freshCustomTasks}
            hubspotPortalId={hubspotPortalId}
            onComplete={handleComplete}
            onMove={handleMove}
            onMoveAll={handleMoveAll}
            onForget={handleForget}
            onForgetAll={handleForgetAll}
            onCompleteAll={handleCompleteAll}
            onUpdateStatus={handleUpdateStatus}
            onUpdateEmojiTags={handleUpdateEmojiTags}
            onCompleteCustomTask={handleCompleteCustomTask}
            onDeleteCustomTask={handleDeleteCustomTask}
          />
        )
      case 'forgotten':
        return (
          <ForgottenSection
            organizations={filteredForgottenOrgs}
            totalContacts={counts.forgotten}
            customTasks={forgottenCustomTasks}
            hubspotPortalId={hubspotPortalId}
            onComplete={handleComplete}
            onMove={handleMove}
            onMoveAll={handleMoveAll}
            onForget={handleForget}
            onForgetAllOrg={handleForgetAll}
            onCompleteAll={handleCompleteAll}
            onUpdateStatus={handleUpdateStatus}
            onUpdateEmojiTags={handleUpdateEmojiTags}
            onCompleteCustomTask={handleCompleteCustomTask}
            onDeleteCustomTask={handleDeleteCustomTask}
          />
        )
      case 'lff':
        return (
          <LostFoundFlipSection
            items={filteredLffItems}
            onComplete={handleComplete}
            onDelete={handleDeleteLffItem}
            onRecategorize={handleRecategorizeLff}
          />
        )
      default:
        // Dashboard view - show all sections
        return (
          <div className="space-y-12">
            <FireSection
              organizations={filteredFireOrgs}
              totalContacts={counts.fire}
              customTasks={fireCustomTasks}
              hubspotPortalId={hubspotPortalId}
              onComplete={handleComplete}
              onMove={handleMove}
              onMoveAll={handleMoveAll}
              onForget={handleForget}
              onForgetAll={handleForgetAll}
              onCompleteAll={handleCompleteAll}
              onUpdateStatus={handleUpdateStatus}
              onUpdateEmojiTags={handleUpdateEmojiTags}
              onCompleteCustomTask={handleCompleteCustomTask}
            />
            <FreshSection
              organizations={filteredFreshOrgs}
              totalContacts={counts.fresh}
              customTasks={freshCustomTasks}
              hubspotPortalId={hubspotPortalId}
              onComplete={handleComplete}
              onMove={handleMove}
              onMoveAll={handleMoveAll}
              onForget={handleForget}
              onForgetAll={handleForgetAll}
              onCompleteAll={handleCompleteAll}
              onUpdateStatus={handleUpdateStatus}
              onUpdateEmojiTags={handleUpdateEmojiTags}
              onCompleteCustomTask={handleCompleteCustomTask}
            />
            <ForgottenSection
              organizations={filteredForgottenOrgs}
              totalContacts={counts.forgotten}
              customTasks={forgottenCustomTasks}
              hubspotPortalId={hubspotPortalId}
              onComplete={handleComplete}
              onMove={handleMove}
              onMoveAll={handleMoveAll}
              onForget={handleForget}
              onForgetAllOrg={handleForgetAll}
              onCompleteAll={handleCompleteAll}
              onUpdateStatus={handleUpdateStatus}
              onUpdateEmojiTags={handleUpdateEmojiTags}
              onCompleteCustomTask={handleCompleteCustomTask}
            />
            <CompletedSection
              organizations={filteredCompletedOrgs}
              totalContacts={filteredCompletedOrgs.reduce((sum, org) => sum + org.contacts.length, 0)}
              hubspotPortalId={hubspotPortalId}
              onMove={handleMove}
              onUpdateStatus={handleUpdateStatus}
              onUpdateEmojiTags={handleUpdateEmojiTags}
            />
          </div>
        )
    }
  }

  // Deal mode: render separate dashboard
  if (mode === 'deals') {
    return <DealDashboard section={section} />
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b">
        <div className="flex items-center justify-between px-6 py-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground">
              {section ? section.charAt(0).toUpperCase() + section.slice(1) : 'Dashboard'}
            </h1>
            <p className="text-sm text-muted-foreground flex items-center gap-2">
              {!section && (
                <>
                  {counts.fire} urgent · {counts.fresh} fresh · {counts.forgotten} forgotten
                </>
              )}
              {selectedTags.size > 0 && (
                <span className="flex items-center gap-1 ml-2 px-2 py-0.5 bg-purple-100 dark:bg-purple-900/30 rounded-full text-purple-700 dark:text-purple-300">
                  <Tag className="h-3 w-3" />
                  Filtered by: {Array.from(selectedTags).map((tag, i) => (
                    <span key={tag} className="inline-flex items-center">
                      {i > 0 && ', '}
                      {renderTag(tag)}
                    </span>
                  ))}
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {/* Search */}
            <div className="relative flex items-center">
              {isSearchOpen ? (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Search contacts, companies..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-64 px-3 py-2 text-sm border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-purple-500"
                    autoFocus
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      setIsSearchOpen(false)
                      setSearchQuery('')
                    }}
                  >
                    <span className="text-lg">&times;</span>
                  </Button>
                </div>
              ) : (
                <Button variant="outline" size="icon" onClick={() => setIsSearchOpen(true)}>
                  <Search className="h-4 w-4" />
                </Button>
              )}
            </div>

            {/* Tag Filter */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" className="relative">
                  <Tag className="h-4 w-4" />
                  {selectedTags.size > 0 && (
                    <span className="absolute -top-1 -right-1 h-4 w-4 bg-purple-600 text-white text-xs rounded-full flex items-center justify-center">
                      {selectedTags.size}
                    </span>
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <div className="px-2 py-1.5 text-sm font-semibold text-muted-foreground">
                  Filter by Tag
                </div>
                {availableEmojis.map(({ emoji, label }) => (
                  <DropdownMenuItem
                    key={emoji}
                    onClick={() => toggleTag(emoji)}
                    className="flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      {renderTag(emoji)}
                      {label}
                    </span>
                    {selectedTags.has(emoji) && (
                      <span className="text-green-600">✓</span>
                    )}
                  </DropdownMenuItem>
                ))}
                {selectedTags.size > 0 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => setSelectedTags(new Set())}
                      className="text-destructive cursor-pointer"
                    >
                      <X className="h-4 w-4 mr-2" />
                      Clear filters
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Notifications */}
            <Button variant="outline" size="icon" className="relative">
              <Bell className="h-4 w-4" />
              {counts.fire > 0 && (
                <span className="absolute -top-1 -right-1 h-4 w-4 bg-fire-primary text-white text-xs rounded-full flex items-center justify-center">
                  {counts.fire > 99 ? '99+' : counts.fire}
                </span>
              )}
            </Button>

            {/* Add Company */}
            <Button
              variant="outline"
              onClick={() => setIsAddCompanyModalOpen(true)}
            >
              <Building2 className="h-4 w-4 mr-2" />
              Add Company
            </Button>

            {/* Add Task */}
            <Button
              onClick={() => setIsAddTaskModalOpen(true)}
              className="bg-purple-600 hover:bg-purple-700"
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Task
            </Button>

            {/* Sync */}
            <Button
              variant="outline"
              onClick={handleSync}
              disabled={isRefreshing}
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? 'animate-spin' : ''}`} />
              {isRefreshing ? 'Syncing...' : 'Sync'}
            </Button>

            {/* User */}
            <Button variant="ghost" size="icon" className="rounded-full">
              <User className="h-5 w-5" />
            </Button>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="p-6 max-w-7xl mx-auto">
        {renderContent()}
      </main>

      {/* Undo Toast */}
      {showUndo && undoStack.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 animate-in slide-in-from-bottom-4 fade-in">
          <div className="flex items-center gap-3 bg-foreground text-background px-4 py-3 rounded-lg shadow-lg">
            <span className="text-sm">{undoStack[0].description}</span>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-background hover:text-background hover:bg-background/20"
              onClick={handleUndo}
            >
              <Undo2 className="h-4 w-4 mr-1" />
              Undo
            </Button>
            <button
              className="text-background/60 hover:text-background ml-2"
              onClick={() => setShowUndo(false)}
            >
              &times;
            </button>
          </div>
        </div>
      )}

      {/* Add Task Modal */}
      <AddTaskModal
        isOpen={isAddTaskModalOpen}
        onClose={() => setIsAddTaskModalOpen(false)}
        onTaskCreated={fetchCustomTasks}
      />

      {/* Add Company Modal */}
      <AddCompanyModal
        open={isAddCompanyModalOpen}
        onOpenChange={setIsAddCompanyModalOpen}
        onSuccess={() => {
          fetchData()
          fetchCustomTasks()
        }}
      />
    </div>
  )
}

// Wrap the dashboard with Suspense for useSearchParams
export default function DashboardPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <RefreshCw className="h-8 w-8 animate-spin mx-auto text-fairy-500" />
          <p className="mt-2 text-muted-foreground">Loading dashboard...</p>
        </div>
      </div>
    }>
      <Dashboard />
    </Suspense>
  )
}
