# Follow Up Fairy

A personal CRM assistant that helps you stay on top of your sales relationships. Automatically syncs contacts from HubSpot, tracks your email conversations, and reminds you when it's time to follow up.

## Features

- **Smart Contact Categorization**: Contacts are automatically categorized as Fresh, Fire (urgent), Forgotten, Found, Lost, or Flip based on activity
- **HubSpot Integration**: Sync contacts and companies from your HubSpot portal
- **Gmail Integration**: Track email conversations with contacts
- **Task Management**: Get AI-suggested follow-up actions
- **Activity Timeline**: See your complete communication history with each contact

---

## Quick Start (5 minutes)

### Step 1: Clone & Install

```bash
git clone https://github.com/harleyhayes-eng/pray.git follow-up-fairy
cd follow-up-fairy
npm install
cp .env.example .env.local
```

### Step 2: Set Up Google Sign-In

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Click **Select a project** → **New Project** → name it "Follow Up Fairy" → **Create**
3. Go to **APIs & Services** → **OAuth consent screen**
   - User Type: **External** → **Create**
   - App name: `Follow Up Fairy`
   - User support email: your email
   - Developer contact: your email
   - Click **Save and Continue** through all steps
   - On "Test users" page, click **Add Users** → add your email
4. Go to **APIs & Services** → **Credentials**
   - Click **+ Create Credentials** → **OAuth client ID**
   - Application type: **Web application**
   - Name: `Follow Up Fairy`
   - Authorized redirect URIs: click **+ Add URI** and enter:
     ```
     http://localhost:3000/api/auth/callback/google
     ```
   - Click **Create**
5. Copy the **Client ID** and **Client Secret** shown

### Step 3: Configure Environment

Edit `.env.local` and fill in:

```bash
# Paste your Google credentials
GOOGLE_CLIENT_ID=paste-your-client-id-here
GOOGLE_CLIENT_SECRET=paste-your-client-secret-here

# Generate a secret (run this command and paste the output)
# openssl rand -base64 32
NEXTAUTH_SECRET=paste-generated-secret-here
NEXTAUTH_URL=http://localhost:3000
```

### Step 4: Start the App

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and sign in with Google.

---

## Connect HubSpot

Once signed in, connect your HubSpot to sync contacts:

### Create a HubSpot App

1. Go to [HubSpot Developers](https://developers.hubspot.com/) and log in
2. Click **Apps** → **Create app**
3. Name: `Follow Up Fairy`
4. Go to the **Auth** tab
5. Add these **Scopes**:
   - `crm.objects.contacts.read`
   - `crm.objects.companies.read`
   - `crm.objects.deals.read`
6. Under **Redirect URLs**, add:
   ```
   http://localhost:3000/api/hubspot/callback
   ```
7. Click **Save**
8. Copy the **Client ID** and **Client Secret** from the Auth tab

### Add to Environment

Add to your `.env.local`:

```bash
HUBSPOT_CLIENT_ID=your-hubspot-client-id
HUBSPOT_CLIENT_SECRET=your-hubspot-client-secret
```

Restart the app (`Ctrl+C` then `npm run dev`), go to **Settings**, and click **Connect HubSpot**.

---

## Connect Gmail (Email Tracking)

Gmail uses the same Google OAuth you set up for sign-in. To enable email tracking:

### Enable Gmail API

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Select your "Follow Up Fairy" project
3. Go to **APIs & Services** → **Library**
4. Search for "Gmail API" → click it → **Enable**

### Add Gmail Scopes

1. Go to **APIs & Services** → **OAuth consent screen**
2. Click **Edit App**
3. On the "Scopes" page, click **Add or Remove Scopes**
4. Add these scopes:
   - `https://www.googleapis.com/auth/gmail.readonly`
   - `https://www.googleapis.com/auth/gmail.metadata`
5. Click **Update** → **Save and Continue**

### Re-authenticate

1. Sign out of Follow Up Fairy
2. Sign back in - you'll be prompted to grant Gmail access
3. Go to **Settings** and your Gmail should now be connected

---

## Optional: AI Features

For AI-powered features (sentiment analysis, suggested actions):

1. Get an API key from [OpenAI](https://platform.openai.com/api-keys)
2. Add to `.env.local`:
   ```bash
   OPENAI_API_KEY=sk-your-openai-api-key
   ```
3. Restart the app

---

## Data Storage

All data is stored locally in `data/follow-up-fairy.db` (SQLite). Your data never leaves your machine.

---

## Troubleshooting

### "Access blocked" or OAuth errors
- Make sure your email is added as a test user in Google Cloud Console
- Verify the redirect URI matches exactly: `http://localhost:3000/api/auth/callback/google`

### HubSpot won't connect
- Check that scopes are added in your HubSpot app
- Verify redirect URI: `http://localhost:3000/api/hubspot/callback`

### Gmail not syncing
- Make sure Gmail API is enabled in Google Cloud Console
- Re-sign in to grant the new Gmail permissions

---

## Running on a Server

For always-on access:

```bash
npm run build
npm start
```

Or use PM2:
```bash
npm install -g pm2
pm2 start npm --name "follow-up-fairy" -- start
```

---

## Tech Stack

- Next.js 14 (App Router)
- SQLite + Drizzle ORM
- NextAuth.js
- Tailwind CSS + shadcn/ui
- OpenAI (optional)

## License

MIT
