import OpenAI from 'openai'

// Lazy-load OpenAI client to avoid build-time errors when env var is not set
let _openai: OpenAI | null = null
function getOpenAI(): OpenAI {
  if (!_openai) {
    _openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    })
  }
  return _openai
}

interface ContentSuggestion {
  type: 'article' | 'video' | 'news' | 'social'
  url: string
  title: string
  description?: string
  thumbnailUrl?: string
  relevanceScore: number
  matchedTags: string[]
  sourceName: string
  publishedAt?: string
}

interface AccountContext {
  accountName: string
  company: string
  accountType: string
  industryTags: string[]
}

// YouTube Data API search
async function searchYouTube(query: string, maxResults: number = 3): Promise<ContentSuggestion[]> {
  const apiKey = process.env.YOUTUBE_API_KEY
  if (!apiKey) return []

  try {
    const params = new URLSearchParams({
      part: 'snippet',
      q: query,
      type: 'video',
      maxResults: maxResults.toString(),
      order: 'relevance',
      publishedAfter: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(), // Last 30 days
      key: apiKey,
    })

    const response = await fetch(
      `https://www.googleapis.com/youtube/v3/search?${params}`
    )

    if (!response.ok) {
      console.error('YouTube API error:', response.status)
      return []
    }

    const data = await response.json()

    return (data.items || []).map((item: any) => ({
      type: 'video' as const,
      url: `https://www.youtube.com/watch?v=${item.id.videoId}`,
      title: item.snippet.title,
      description: item.snippet.description,
      thumbnailUrl: item.snippet.thumbnails?.medium?.url,
      relevanceScore: 0.8,
      matchedTags: [query],
      sourceName: 'YouTube',
      publishedAt: item.snippet.publishedAt,
    }))
  } catch (error) {
    console.error('YouTube search error:', error)
    return []
  }
}

// Google Custom Search for news/articles
async function searchNews(query: string, maxResults: number = 3): Promise<ContentSuggestion[]> {
  const apiKey = process.env.GOOGLE_SEARCH_API_KEY
  const searchEngineId = process.env.GOOGLE_SEARCH_ENGINE_ID

  if (!apiKey || !searchEngineId) {
    // Return mock data for development
    return getMockNewsResults(query)
  }

  try {
    const params = new URLSearchParams({
      key: apiKey,
      cx: searchEngineId,
      q: query,
      num: maxResults.toString(),
      dateRestrict: 'd30', // Last 30 days
      sort: 'date',
    })

    const response = await fetch(
      `https://www.googleapis.com/customsearch/v1?${params}`
    )

    if (!response.ok) {
      return getMockNewsResults(query)
    }

    const data = await response.json()

    return (data.items || []).map((item: any) => ({
      type: 'article' as const,
      url: item.link,
      title: item.title,
      description: item.snippet,
      thumbnailUrl: item.pagemap?.cse_thumbnail?.[0]?.src,
      relevanceScore: 0.7,
      matchedTags: [query],
      sourceName: new URL(item.link).hostname.replace('www.', ''),
      publishedAt: item.pagemap?.metatags?.[0]?.['article:published_time'],
    }))
  } catch (error) {
    console.error('News search error:', error)
    return getMockNewsResults(query)
  }
}

// Mock news results for development
function getMockNewsResults(query: string): ContentSuggestion[] {
  const mockArticles = [
    {
      type: 'article' as const,
      url: 'https://example.com/church-tech-trends',
      title: 'Top 10 Church Technology Trends for 2024',
      description: 'Discover the latest innovations transforming how churches connect with their congregations.',
      relevanceScore: 0.85,
      matchedTags: ['church tech', 'digital ministry'],
      sourceName: 'Church Technology Today',
      publishedAt: new Date().toISOString(),
    },
    {
      type: 'article' as const,
      url: 'https://example.com/streaming-ministry',
      title: 'How Mega Churches Are Revolutionizing Online Streaming',
      description: 'Learn from the largest churches about effective live streaming strategies.',
      relevanceScore: 0.8,
      matchedTags: ['mega church', 'streaming'],
      sourceName: 'Ministry Tech Magazine',
      publishedAt: new Date().toISOString(),
    },
    {
      type: 'article' as const,
      url: 'https://example.com/worship-production',
      title: 'Essential Guide to Worship Production Excellence',
      description: 'Best practices for audio, video, and lighting in worship services.',
      relevanceScore: 0.75,
      matchedTags: ['worship', 'production'],
      sourceName: 'Worship Leader',
      publishedAt: new Date().toISOString(),
    },
  ]

  // Filter by query keywords
  return mockArticles.filter(article =>
    article.title.toLowerCase().includes(query.toLowerCase()) ||
    article.matchedTags.some(tag => query.toLowerCase().includes(tag))
  )
}

// Generate search queries based on account context
function generateSearchQueries(context: AccountContext): string[] {
  const queries: string[] = []

  // Industry-specific queries
  const industryQueries: Record<string, string[]> = {
    'mega church': [
      'mega church technology trends',
      'large church streaming solutions',
      'multi-site church technology',
    ],
    'media ministry': [
      'christian media production',
      'ministry broadcast technology',
      'religious broadcasting trends',
    ],
    'radio ministry': [
      'christian radio broadcasting',
      'radio ministry technology',
      'podcast ministry strategies',
    ],
    'tv ministry': [
      'television ministry production',
      'christian TV broadcasting',
      'religious television technology',
    ],
    'church tech': [
      'church technology solutions',
      'church AV systems',
      'church management software',
    ],
    'worship': [
      'worship technology',
      'worship production tips',
      'worship leader resources',
    ],
  }

  // Add queries based on account type
  if (context.accountType && industryQueries[context.accountType.toLowerCase()]) {
    queries.push(...industryQueries[context.accountType.toLowerCase()])
  }

  // Add queries based on industry tags
  for (const tag of context.industryTags) {
    const normalizedTag = tag.toLowerCase()
    if (industryQueries[normalizedTag]) {
      queries.push(...industryQueries[normalizedTag])
    }
  }

  // Default queries if none match
  if (queries.length === 0) {
    queries.push(
      'church technology trends',
      'ministry resources',
      'christian leadership'
    )
  }

  // Deduplicate and limit
  return [...new Set(queries)].slice(0, 3)
}

// Generate personalized outreach message
async function generateOutreach(
  context: AccountContext,
  content: ContentSuggestion
): Promise<string> {
  if (!process.env.OPENAI_API_KEY) {
    // Return template-based message
    return `Hi ${context.accountName.split(' ')[0]}, I came across this ${content.type} and thought of ${context.company}: "${content.title}". Would love to hear your thoughts!`
  }

  try {
    const response = await getOpenAI().chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: `You are a helpful sales assistant writing personalized outreach messages. Write brief, natural-sounding messages that share relevant content with prospects. Keep messages under 3 sentences. Don't be overly salesy.`,
        },
        {
          role: 'user',
          content: `Write a brief outreach message to ${context.accountName} at ${context.company} (a ${context.accountType || 'church/ministry'}) sharing this content:

Title: ${content.title}
Type: ${content.type}
URL: ${content.url}

The message should feel personal and reference why this content might be valuable to them.`,
        },
      ],
      temperature: 0.7,
      max_tokens: 150,
    })

    return response.choices[0].message.content || ''
  } catch (error) {
    console.error('OpenAI outreach generation error:', error)
    return `Hi ${context.accountName.split(' ')[0]}, I came across this ${content.type} and thought of ${context.company}: "${content.title}". Would love to hear your thoughts!`
  }
}

// Main function to fetch content suggestions
export async function fetchContentSuggestions(
  context: AccountContext
): Promise<(ContentSuggestion & { suggestedOutreach?: string })[]> {
  const queries = generateSearchQueries(context)
  const suggestions: ContentSuggestion[] = []

  // Search YouTube and news in parallel
  const searchPromises = queries.flatMap((query) => [
    searchYouTube(query, 2),
    searchNews(query, 2),
  ])

  const results = await Promise.all(searchPromises)

  for (const result of results) {
    suggestions.push(...result)
  }

  // Deduplicate by URL
  const uniqueSuggestions = Array.from(
    new Map(suggestions.map((s) => [s.url, s])).values()
  )

  // Sort by relevance score
  uniqueSuggestions.sort((a, b) => b.relevanceScore - a.relevanceScore)

  // Take top 5 and generate outreach for each
  const topSuggestions = uniqueSuggestions.slice(0, 5)

  const suggestionsWithOutreach = await Promise.all(
    topSuggestions.map(async (suggestion) => {
      const outreach = await generateOutreach(context, suggestion)
      return { ...suggestion, suggestedOutreach: outreach }
    })
  )

  return suggestionsWithOutreach
}

// Get trending content for the industry (without account context)
export async function getTrendingContent(): Promise<ContentSuggestion[]> {
  const trendingQueries = [
    'church technology 2024',
    'christian ministry trends',
    'worship innovation',
  ]

  const suggestions: ContentSuggestion[] = []

  for (const query of trendingQueries) {
    const [videos, articles] = await Promise.all([
      searchYouTube(query, 2),
      searchNews(query, 2),
    ])
    suggestions.push(...videos, ...articles)
  }

  // Deduplicate and sort
  const unique = Array.from(
    new Map(suggestions.map((s) => [s.url, s])).values()
  )

  return unique.sort((a, b) => b.relevanceScore - a.relevanceScore).slice(0, 10)
}
