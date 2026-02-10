import OpenAI from 'openai'
import type { SentimentType } from '@/lib/db/schema'

// Lazy-load OpenAI client
let _openai: OpenAI | null = null
function getOpenAI(): OpenAI {
  if (!_openai) {
    _openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    })
  }
  return _openai
}

export interface TranscriptAnalysisResult {
  summary: string
  sentiment: SentimentType
  keyPoints: string[]
  actionItems: string[]
  suggestedNextSteps: string[]
}

const TRANSCRIPT_ANALYSIS_PROMPT = `You are an expert sales coach analyzing call/meeting transcripts for a ministry partnership sales rep.

Analyze the given transcript and provide:

1. **Summary** (2-3 sentences): A concise summary of what was discussed, focusing on the relationship and any progress made.

2. **Sentiment**: Overall sentiment of the conversation - "positive", "negative", or "neutral"
   - Positive: Good rapport, interest expressed, questions asked, next steps agreed
   - Negative: Rejections, frustrations, objections without resolution
   - Neutral: Information gathering, no clear direction

3. **Key Points** (3-5 bullets): The most important discussion points, decisions, or revelations from the call.

4. **Action Items** (any explicit commitments): Things that were promised or agreed to by either party.
   - Format: "Who: What they committed to do"

5. **Suggested Next Steps** (2-3 actionable suggestions): Based on the conversation, what should the sales rep do next to move the relationship forward?
   - Be specific and practical
   - Consider the ministry context (these are churches, media ministries, etc.)
   - Focus on building genuine relationship, not just closing deals

Respond in JSON format with these exact keys:
{
  "summary": "string",
  "sentiment": "positive" | "negative" | "neutral",
  "keyPoints": ["string", ...],
  "actionItems": ["string", ...],
  "suggestedNextSteps": ["string", ...]
}`

export async function analyzeTranscript(transcript: string): Promise<TranscriptAnalysisResult> {
  // Check if OpenAI is configured
  if (!process.env.OPENAI_API_KEY) {
    return analyzeBasicTranscript(transcript)
  }

  try {
    const response = await getOpenAI().chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: TRANSCRIPT_ANALYSIS_PROMPT },
        {
          role: 'user',
          content: `Analyze this call/meeting transcript:\n\n${transcript}`,
        },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.3,
      max_tokens: 1500,
    })

    const content = response.choices[0].message.content
    if (!content) {
      throw new Error('No response from OpenAI')
    }

    const result = JSON.parse(content)

    return {
      summary: result.summary || 'No summary available',
      sentiment: result.sentiment || 'neutral',
      keyPoints: result.keyPoints || result.key_points || [],
      actionItems: result.actionItems || result.action_items || [],
      suggestedNextSteps: result.suggestedNextSteps || result.suggested_next_steps || [],
    }
  } catch (error) {
    console.error('OpenAI transcript analysis error:', error)
    return analyzeBasicTranscript(transcript)
  }
}

// Basic transcript analysis without AI (fallback)
function analyzeBasicTranscript(transcript: string): TranscriptAnalysisResult {
  const lowerText = transcript.toLowerCase()
  const sentences = transcript.split(/[.!?]+/).filter(s => s.trim().length > 10)

  // Basic sentiment detection
  const positiveWords = ['great', 'excited', 'interested', 'love', 'perfect', 'yes', 'absolutely', 'definitely', 'awesome']
  const negativeWords = ['no', 'not interested', 'pass', 'unfortunately', 'busy', 'later', 'not right now']

  let positiveCount = 0
  let negativeCount = 0

  for (const word of positiveWords) {
    if (lowerText.includes(word)) positiveCount++
  }
  for (const word of negativeWords) {
    if (lowerText.includes(word)) negativeCount++
  }

  let sentiment: SentimentType = 'neutral'
  if (positiveCount > negativeCount + 2) sentiment = 'positive'
  else if (negativeCount > positiveCount + 2) sentiment = 'negative'

  // Extract potential action items (sentences with action verbs)
  const actionWords = ['will', 'going to', 'send', 'follow up', 'schedule', 'call', 'email', 'share', 'get back']
  const actionItems: string[] = []

  for (const sentence of sentences) {
    const lower = sentence.toLowerCase()
    for (const word of actionWords) {
      if (lower.includes(word) && actionItems.length < 5) {
        actionItems.push(sentence.trim())
        break
      }
    }
  }

  // Get key points (first few substantial sentences)
  const keyPoints = sentences.slice(0, 4).map(s => s.trim())

  // Generate summary
  const wordCount = transcript.split(/\s+/).length
  const summary = wordCount > 100
    ? `This ${wordCount}-word transcript covers a conversation with the contact. Manual review recommended for detailed analysis.`
    : 'Brief conversation recorded. Review the transcript for details.'

  // Suggested next steps based on sentiment
  let suggestedNextSteps: string[]
  if (sentiment === 'positive') {
    suggestedNextSteps = [
      'Send a thank you email recapping the conversation',
      'Schedule the next meeting if not already done',
      'Prepare any materials or demos promised',
    ]
  } else if (sentiment === 'negative') {
    suggestedNextSteps = [
      'Send a gracious follow-up acknowledging their position',
      'Set a reminder to reconnect in 3-6 months',
      'Ask for feedback on how you could better serve their needs',
    ]
  } else {
    suggestedNextSteps = [
      'Follow up with additional information that addresses their questions',
      'Schedule a follow-up call to continue the conversation',
      'Send relevant case studies or testimonials',
    ]
  }

  return {
    summary,
    sentiment,
    keyPoints,
    actionItems,
    suggestedNextSteps,
  }
}
