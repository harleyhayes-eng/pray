import OpenAI from 'openai'
import type { SentimentType } from '@/lib/db/schema'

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

interface SentimentResult {
  sentiment: SentimentType
  score: number // -1 to 1
  confidence: number // 0 to 1
  suggestedCategory: 'found' | 'lost' | 'flip'
  suggestedStrategy?: string
  keywords: string[]
}

const SENTIMENT_SYSTEM_PROMPT = `You are an expert at analyzing sales email and message responses to determine sentiment and suggest follow-up strategies.

Analyze the given message and provide:
1. Overall sentiment: positive, negative, or neutral
2. Sentiment score: -1 (very negative) to 1 (very positive)
3. Confidence level: 0 to 1
4. Suggested category:
   - "found": Positive responses (meetings booked, interest expressed, questions asked, referrals given)
   - "lost": Negative responses (explicit rejections, not interested, unsubscribe requests)
   - "flip": Opportunity to change sentiment (soft objections, timing/budget concerns, "not right now", requests for future follow-up)
5. For "flip" category, suggest a strategy to overcome the objection
6. Key sentiment indicators (words/phrases that influenced your analysis)

Respond in JSON format only.`

export async function analyzeSentiment(text: string): Promise<SentimentResult> {
  // Check if OpenAI is configured
  if (!process.env.OPENAI_API_KEY) {
    // Return basic analysis without AI
    return analyzeBasicSentiment(text)
  }

  try {
    const response = await getOpenAI().chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: SENTIMENT_SYSTEM_PROMPT },
        {
          role: 'user',
          content: `Analyze this sales response:\n\n"${text}"`,
        },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.3,
      max_tokens: 500,
    })

    const content = response.choices[0].message.content
    if (!content) {
      throw new Error('No response from OpenAI')
    }

    const result = JSON.parse(content)

    return {
      sentiment: result.sentiment || 'neutral',
      score: Math.max(-1, Math.min(1, result.score || 0)),
      confidence: Math.max(0, Math.min(1, result.confidence || 0.5)),
      suggestedCategory: result.suggested_category || result.suggestedCategory || 'flip',
      suggestedStrategy: result.suggested_strategy || result.suggestedStrategy,
      keywords: result.keywords || result.key_indicators || [],
    }
  } catch (error) {
    console.error('OpenAI sentiment analysis error:', error)
    // Fallback to basic analysis
    return analyzeBasicSentiment(text)
  }
}

// Basic sentiment analysis without AI (fallback)
function analyzeBasicSentiment(text: string): SentimentResult {
  const lowerText = text.toLowerCase()

  // Positive indicators
  const positiveWords = [
    'yes', 'great', 'interested', 'love', 'excited', 'perfect', 'sounds good',
    'let\'s', 'schedule', 'demo', 'meeting', 'call me', 'looking forward',
    'tell me more', 'send me', 'share', 'awesome', 'fantastic', 'definitely',
    'absolutely', 'thank you', 'thanks', 'appreciate',
  ]

  // Negative indicators
  const negativeWords = [
    'no', 'not interested', 'unsubscribe', 'remove', 'stop', 'don\'t contact',
    'not a fit', 'not for us', 'pass', 'decline', 'sorry but', 'unfortunately',
    'never', 'bad timing', 'not now', 'busy', 'no budget',
  ]

  // Flip indicators (soft objections)
  const flipWords = [
    'maybe', 'perhaps', 'later', 'next quarter', 'next year', 'budget',
    'timing', 'check back', 'follow up', 'not right now', 'consider',
    'think about', 'let me', 'need to discuss', 'get back to you',
    'interesting but', 'like it but',
  ]

  let positiveScore = 0
  let negativeScore = 0
  let flipScore = 0
  const foundKeywords: string[] = []

  for (const word of positiveWords) {
    if (lowerText.includes(word)) {
      positiveScore++
      foundKeywords.push(word)
    }
  }

  for (const word of negativeWords) {
    if (lowerText.includes(word)) {
      negativeScore++
      foundKeywords.push(word)
    }
  }

  for (const word of flipWords) {
    if (lowerText.includes(word)) {
      flipScore++
      foundKeywords.push(word)
    }
  }

  // Determine category
  let suggestedCategory: 'found' | 'lost' | 'flip' = 'flip'
  let sentiment: SentimentType = 'neutral'
  let score = 0

  if (positiveScore > negativeScore && positiveScore > flipScore) {
    suggestedCategory = 'found'
    sentiment = 'positive'
    score = Math.min(1, positiveScore * 0.2)
  } else if (negativeScore > positiveScore && negativeScore > flipScore) {
    suggestedCategory = 'lost'
    sentiment = 'negative'
    score = Math.max(-1, negativeScore * -0.2)
  } else if (flipScore > 0) {
    suggestedCategory = 'flip'
    sentiment = 'neutral'
    score = 0
  }

  // Generate strategy for flip
  let suggestedStrategy: string | undefined
  if (suggestedCategory === 'flip') {
    if (lowerText.includes('budget')) {
      suggestedStrategy = 'Address budget concerns by highlighting ROI or offering flexible payment terms.'
    } else if (lowerText.includes('timing') || lowerText.includes('later')) {
      suggestedStrategy = 'Acknowledge timing constraints and propose a specific future follow-up date.'
    } else if (lowerText.includes('discuss') || lowerText.includes('team')) {
      suggestedStrategy = 'Offer to provide materials they can share with their team or schedule a group demo.'
    } else {
      suggestedStrategy = 'Follow up with additional value proposition or relevant case study.'
    }
  }

  const confidence = (positiveScore + negativeScore + flipScore) > 0
    ? Math.min(0.8, (positiveScore + negativeScore + flipScore) * 0.15)
    : 0.3

  return {
    sentiment,
    score,
    confidence,
    suggestedCategory,
    suggestedStrategy,
    keywords: foundKeywords.slice(0, 5),
  }
}

// Batch analyze multiple messages
export async function analyzeSentimentBatch(
  messages: { id: string; text: string }[]
): Promise<Map<string, SentimentResult>> {
  const results = new Map<string, SentimentResult>()

  // Process in parallel with concurrency limit
  const batchSize = 5
  for (let i = 0; i < messages.length; i += batchSize) {
    const batch = messages.slice(i, i + batchSize)
    const promises = batch.map(async (msg) => {
      const result = await analyzeSentiment(msg.text)
      return { id: msg.id, result }
    })

    const batchResults = await Promise.all(promises)
    for (const { id, result } of batchResults) {
      results.set(id, result)
    }
  }

  return results
}
