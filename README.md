# Follow Up Fairy

A personal CRM assistant that helps you stay on top of your sales relationships. Automatically syncs contacts from HubSpot, tracks your communication history, and reminds you when it's time to follow up.

## Features

- **Smart Contact Categorization**: Contacts are automatically categorized as Fresh, Fire (urgent), Forgotten, Found, Lost, or Flip based on activity
- **HubSpot Integration**: Sync contacts and companies from your HubSpot portal
- **Gmail Integration**: Track email conversations with contacts
- **Task Management**: Get AI-suggested follow-up actions
- **Activity Timeline**: See your complete communication history with each contact

## Self-Hosting Setup

Each user runs their own instance with their own credentials. This keeps your data private and gives you full control.

### Prerequisites

- Node.js 18+
- npm or yarn
- A Google Cloud account (for OAuth sign-in)

### Quick Start

1. **Clone the repository**
   ```bash
   git clone https://github.com/harleyhayes-eng/pray.git follow-up-fairy
   cd follow-up-fairy
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up environment variables**
   ```bash
   cp .env.example .env.local
   ```

4. **Configure Google OAuth** (required for sign-in)

   a. Go to [Google Cloud Console](https://console.cloud.google.com/)

   b. Create a new project or select an existing one

   c. Go to **APIs & Services** > **OAuth consent screen**
      - Choose "External" user type
      - Fill in app name: "Follow Up Fairy"
      - Add your email as a test user

   d. Go to **APIs & Services** > **Credentials**
      - Click **Create Credentials** > **OAuth 2.0 Client ID**
      - Application type: **Web application**
      - Name: "Follow Up Fairy"
      - Authorized redirect URIs: `http://localhost:3000/api/auth/callback/google`
      - Click Create

   e. Copy the **Client ID** and **Client Secret** to your `.env.local`:
      ```
      GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
      GOOGLE_CLIENT_SECRET=your-client-secret
      ```

5. **Generate NextAuth secret**
   ```bash
   openssl rand -base64 32
   ```
   Add the output to your `.env.local`:
   ```
   NEXTAUTH_SECRET=your-generated-secret
   NEXTAUTH_URL=http://localhost:3000
   ```

6. **Start the app**
   ```bash
   npm run dev
   ```

7. **Open your browser**

   Go to [http://localhost:3000](http://localhost:3000) and sign in with Google.

### Optional: HubSpot Integration

To sync contacts from HubSpot:

1. Go to [HubSpot Developers](https://developers.hubspot.com/)
2. Create a new app
3. Under **Auth**, add these scopes:
   - `crm.objects.contacts.read`
   - `crm.objects.companies.read`
4. Add redirect URI: `http://localhost:3000/api/hubspot/callback`
5. Copy credentials to `.env.local`:
   ```
   HUBSPOT_CLIENT_ID=your-hubspot-client-id
   HUBSPOT_CLIENT_SECRET=your-hubspot-client-secret
   ```
6. Restart the app and go to Settings to connect HubSpot

### Optional: AI Features

For AI-powered sentiment analysis and content suggestions:

1. Get an API key from [OpenAI](https://platform.openai.com/api-keys)
2. Add to `.env.local`:
   ```
   OPENAI_API_KEY=sk-your-openai-key
   ```

## Data Storage

By default, all data is stored locally in a SQLite database at `data/follow-up-fairy.db`. Your data never leaves your machine.

## Running in Production

For always-on access, you can run the app on a server:

```bash
npm run build
npm start
```

Consider using PM2 for process management:
```bash
npm install -g pm2
pm2 start npm --name "follow-up-fairy" -- start
```

## Tech Stack

- **Framework**: Next.js 14 (App Router)
- **Database**: SQLite with Drizzle ORM
- **Auth**: NextAuth.js
- **UI**: Tailwind CSS + shadcn/ui
- **AI**: OpenAI (optional)

## License

MIT
