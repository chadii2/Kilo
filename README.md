# Kilo

A mobile-first workout tracker you install on your phone's home screen. Log every set in kilograms, see what to beat before each workout, and watch your strength and volume over time. It works with no connection in the gym and syncs when you are back online.

## What it does

- **Program**: Push, Pull and Legs to start with, each exercise with start and finish photos and how-to steps. Edit sets, reps, rest and supersets, reorder, and add exercises from a library of 870.
- **Logging**: last session's numbers beside every set, a target for each set, steppers or typing for kg and reps, a rest timer that starts itself, a loaded-bar picture for barbell lifts, and records flagged as you set them.
- **Progress**: estimated 1-rep max per lift, weekly volume, sets per muscle group, a five-week calendar, body weight, and every past workout.
- **Accounts**: email and password. Your data is private to your account.
- **Offline**: everything is saved on the phone first, then synced.

## Run it on your computer

Needs Node.js 22.13 or newer.

```bash
npm install
npm start
```

Open http://localhost:3000, tap **Create an account**, and you are in. With no `DATABASE_URL` set, data goes to a local file in `.data/`.

```bash
npm test                 # 12 checks: accounts, sync, database settings, workout logic
```

## Accounts

There is no Google sign-in. People sign in with an email and a password. Three ways to create accounts:

1. **In the app.** Tap *Create an account* on the sign-in screen. This is on by default.
2. **Generated for someone.** From a terminal:
   ```bash
   npm run add-user -- friend@example.com "Their Name"
   ```
   It prints a strong generated password once. Give it to them; they can change it in Profile. To run it against your hosted database, set `DATABASE_URL` to the Neon connection string first:
   ```bash
   DATABASE_URL="postgresql://...neon.tech/neondb?sslmode=require&channel_binding=require" npm run add-user -- friend@example.com "Their Name"
   ```
3. **Created at start-up.** Set `SEED_USERS` to `email:password,email2:password2`. Each account is created the next time the server starts, if it does not exist yet.

To control who can sign up:

| Setting | Effect |
| --- | --- |
| `ALLOW_SIGNUP=true` (default) | Anyone with the link can create an account |
| `SIGNUP_CODE=some-code` | Creating an account also needs this invite code |
| `ALLOW_SIGNUP=false` | The create-account screen is closed; use options 2 or 3 |

Once your own accounts exist, set `ALLOW_SIGNUP=false` so strangers cannot sign up.

Forgot a password? There is no email reset. Run `npm run reset-password -- you@example.com` to generate a new one.

## Deploy for free: Render for the app, Neon for the database

Render runs the app. Neon holds the data, because a free Render database is deleted after about six weeks and a free Neon database has no time limit.

### 1. Create the database on Neon

1. Sign up at [neon.com](https://neon.com) (free plan, no card needed) and create a project named `kilo`. Pick the region closest to you.
2. Click **Connect**, switch **Connection pooling** on, and copy the connection string. It looks like this:
   ```
   postgresql://USER:PASSWORD@ep-xxxx-pooler.REGION.aws.neon.tech/neondb?sslmode=require&channel_binding=require
   ```
   Treat it like a password. It never goes in the repository.

You do not create any tables. Kilo creates them the first time it starts.

### 2. Put the app on Render

1. Push this folder to a GitHub repository.
2. Optional: in `render.yaml`, uncomment `region:` and set the region closest to you (the same area as the Neon project). It cannot be changed after the first deploy.
3. In Render choose **New > Blueprint** and pick the repository. Render asks for `DATABASE_URL`: paste the Neon connection string, then click **Apply**.
4. When the deploy finishes, open the service URL on your phone and create your account.
5. Add it to your home screen: on iPhone tap Share, then *Add to Home Screen*; on Android open the browser menu, then *Install app*.
6. In the service's **Environment** tab, set `ALLOW_SIGNUP` to `false` (or add a `SIGNUP_CODE`).

Every push to the repository redeploys the app.

**Already deployed with a Render database?** In the app, download a backup first (*Profile > Download a full backup*). In Render open the service, go to **Environment**, replace the value of `DATABASE_URL` with the Neon connection string and save. After the redeploy, create your account again and use *Restore from a backup*. Then delete the old Render database.

### What "free" means here

- **Neon free plan**: no expiry. The database goes to sleep after 5 minutes without use and wakes on the next request, which adds about a second. There is a monthly allowance of compute time and a storage limit; Kilo uses a small fraction of both (a year of training is a few megabytes). If the monthly compute allowance ever ran out, the database would pause until the next month; nothing is deleted. Free plans change, so check Neon's pricing page now and then.
- **Render free web service**: sleeps after 15 minutes without traffic, so the first open after a break can take up to a minute. Once installed, the app itself opens instantly from the phone and syncs when the server is awake. A paid instance removes the wait.
- **Back up regardless.** *Profile > Download a full backup* saves your program, settings, every workout and weigh-in in one file. *Restore from a backup* loads it into any account on any server. Do it every month or so.

### Other databases

Any Postgres works: set `DATABASE_URL` to its connection string. If the URL has no `?sslmode=` and the database is reached over the internet, also set `DATABASE_SSL=true`.

## Settings

| Variable | Needed | What it is |
| --- | --- | --- |
| `SESSION_SECRET` | In production | Long random string that signs the sign-in cookie. Render generates it. Changing it signs everyone out. |
| `DATABASE_URL` | In production | Postgres connection string (your Neon string). Unset means a local SQLite file. |
| `DATABASE_SSL` | Sometimes | `true` for hosted Postgres reached over the internet when the URL has no `?sslmode=`. |
| `ALLOW_SIGNUP` | No | `false` closes account creation. Default `true`. |
| `SIGNUP_CODE` | No | Invite code required to create an account. |
| `SEED_USERS` | No | `email:password` pairs, comma separated, created at start-up. |
| `PORT` | No | Port to listen on. Default 3000. Render sets it. |

## How it is put together

```
server/      Express app: accounts (auth.js), sync API (sync.js), database (db.js)
public/      The app itself. Plain JavaScript modules, no build step.
  js/        store.js (offline storage + sync), model.js (history, records),
             session.js (the workout engine), screens/ (one file per screen)
  sw.js      Service worker: caches the app so it opens offline
  img/ex/    Photos for the starting program
  data/      The exercise library
scripts/     add-user.js: generate an account or reset a password
test/        Automated checks
```

The server stores each user's records (program, settings, workouts, weigh-ins) and answers "what changed since my last sync". The phone keeps a full copy, so the app works offline; when two devices edit the same record, the newest edit wins.

If you add or rename files under `public/`, add them to `SHELL_FILES` in `public/sw.js` and bump `VERSION` there so installed phones pick them up.

## Credits

- Exercise photos and library: [free-exercise-db](https://github.com/yuhonas/free-exercise-db), public domain (Unlicense).
- Fonts: Archivo and Big Shoulders Display, SIL Open Font License 1.1 (`public/fonts/`).
- Interface library: Preact (MIT) and htm (Apache-2.0), bundled in `public/vendor/`.
