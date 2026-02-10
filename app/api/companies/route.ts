import { NextRequest, NextResponse } from 'next/server'
import { db, accounts, tasks, generateId } from '@/lib/db'
import { requireAuth } from '@/lib/auth-helpers'
import type { AccountCategory } from '@/lib/db/schema'

// POST /api/companies - Create a company-only account (no contact)
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const body = await request.json()
    const { companyName, hubspotUrl, hubspotCompanyId, category } = body

    if (!companyName) {
      return NextResponse.json(
        { error: 'Company name is required' },
        { status: 400 }
      )
    }

    // Create account representing the company
    const accountId = generateId()
    const newAccount = {
      id: accountId,
      userId,
      name: companyName, // Use company name as the "contact" name
      company: companyName,
      email: null,
      phone: null,
      hubspotId: null, // No contact ID
      hubspotCompanyId: hubspotCompanyId || null,
      hubspotUrl: hubspotUrl || null,
      category: (category as AccountCategory) || 'fresh',
      accountStatus: 'prospect' as const,
      isIgnored: false,
      touchesCount: 0,
    }

    await db.insert(accounts).values(newAccount)

    // Create initial follow-up task
    const taskId = generateId()
    const newTask = {
      id: taskId,
      userId,
      accountId,
      activityId: null,
      category: (category as AccountCategory) || 'fresh',
      title: `Initial outreach to ${companyName}`,
      description: 'Company added for follow-up - no contacts yet',
      lastMessagePreview: null,
      source: null,
      urgencyReason: null,
      suggestedContentUrl: null,
      suggestedContentTitle: null,
      suggestedContentType: null,
      suggestedOutreach: null,
      dueDate: new Date(), // Due today
      daysSinceContact: null,
      status: 'pending' as const,
    }

    await db.insert(tasks).values(newTask)

    return NextResponse.json({
      account: newAccount,
      task: newTask,
    }, { status: 201 })
  } catch (error) {
    console.error('Error creating company:', error)
    return NextResponse.json(
      { error: 'Failed to create company' },
      { status: 500 }
    )
  }
}
