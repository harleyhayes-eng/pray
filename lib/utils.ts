import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function generateId(): string {
  return crypto.randomUUID()
}

export function formatRelativeTime(date: Date | number | null | undefined): string {
  if (!date) return 'Never'

  const now = new Date()
  const then = date instanceof Date ? date : new Date(date)
  const diffMs = now.getTime() - then.getTime()
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
  const diffMinutes = Math.floor(diffMs / (1000 * 60))

  if (diffMinutes < 1) return 'Just now'
  if (diffMinutes < 60) return `${diffMinutes}m ago`
  if (diffHours < 24) return `${diffHours}h ago`
  if (diffDays === 1) return 'Yesterday'
  if (diffDays < 7) return `${diffDays} days ago`
  if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`
  if (diffDays < 365) return `${Math.floor(diffDays / 30)} months ago`
  return `${Math.floor(diffDays / 365)} years ago`
}

export function getDaysSince(date: Date | number | null | undefined): number {
  if (!date) return Infinity
  const now = new Date()
  const then = date instanceof Date ? date : new Date(date)
  const diffMs = now.getTime() - then.getTime()
  return Math.floor(diffMs / (1000 * 60 * 60 * 24))
}

export function getSourceIcon(source: string): string {
  const icons: Record<string, string> = {
    hubspot: '🟠',
    email: '📧',
    sms: '💬',
    avoma: '🎙️',
    slack: '💼',
    linkedin: '🔗',
  }
  return icons[source] || '📝'
}

export function getCategoryColor(category: string): string {
  const colors: Record<string, string> = {
    fire: 'fire',
    fresh: 'fresh',
    forgotten: 'forgotten',
    found: 'found',
    lost: 'lost',
    flip: 'flip',
  }
  return colors[category] || 'gray'
}

export function truncate(str: string, length: number): string {
  if (str.length <= length) return str
  return str.slice(0, length) + '...'
}
