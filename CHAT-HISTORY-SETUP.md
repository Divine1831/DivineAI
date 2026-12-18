# DIVINE AI — Chat History

Chat history is already implemented in this project.

## Included features
- Automatically creates a conversation when the user sends the first message.
- Saves user and assistant messages in PostgreSQL.
- Lists recent conversations in the workspace sidebar.
- Searches conversation titles and message content.
- Reopens a conversation and loads its messages.
- Renames, pins, archives, unarchives, and deletes conversations.
- Checks ownership on the server so users can only access their own conversations.

## Main implementation files
- `src/db/schema.ts` — `conversations` and `messages` database tables.
- `supabase/migrations/0001_init.sql` — PostgreSQL migration for the database tables and policies.
- `src/lib/data/index.ts` — create/list/load conversation and message data operations.
- `src/app/api/conversations/` — conversation API endpoints.
- `src/app/app/c/[id]/page.tsx` — page for reopening a saved conversation.
- `src/components/workspace/sidebar.tsx` — recent history, search, rename, pin, archive, and delete UI.
- `src/components/chat/chat-view.tsx` — creates conversations and loads saved messages.

## Setup
1. Deploy the project to Vercel with its existing environment variables.
2. Ensure the database migration `supabase/migrations/0001_init.sql` has been run against the same PostgreSQL database used by `DATABASE_URL`.
3. Sign in and send a chat message. The conversation should appear under **Recent** in the sidebar.
4. Click a recent conversation to reopen it.

If the initial migration has already been run successfully for this project, do not run a different or duplicate schema migration just for chat history.
