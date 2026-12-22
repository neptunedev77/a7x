# a7x

A record is spinning at the wrong speed. Drag it back by ear. Five songs, one score out of 5000.
An unofficial Avenged Sevenfold fan game by [bleedcode](https://bleedcode.space).

## Run it

```
npm install
npm run dev
npm test
```

Without a database, finished games are saved to `.data/scores.jsonl`.

## Database (Supabase)

1. Create a project at supabase.com.
2. In the SQL Editor, run `supabase/schema.sql`.
3. In Project Settings → API Keys, copy the project URL and the **secret** key.
4. Set `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in Vercel (or in a local `.env`, see `.env.example`).

Scores then show up in the Table Editor, under `scores`. The secret key is only used on the server.

## Songs

The list is `scripts/songs.csv`. After changing it, run `npm run resolve-songs` to get previews and covers from Apple.

---

Not affiliated with Avenged Sevenfold or Warner Records. Song previews provided courtesy of Apple.
