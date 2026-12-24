# Chouksey Kitchen

A private meal planner for one family: breakfast and dinner for everyone, lunch for the parents, an evening snack for the kids.

- **Kitchen**: photograph the fridge or type a list. Photo results are always checked by a person before saving.
- **Meals**: 1 to 7 days at a time, with recipes on demand and one-tap swaps.
- **Shopping**: what the plan needs that you don't have, or don't have enough of.
- **Requests**: anyone can ask for a dish. Only the cook can say yes or no. Both sides get an email.
- **Nutrition**: ten nutrients per person, what's low, and how to fix it.

## How it works

| Part | Choice |
|---|---|
| App | Next.js on Vercel |
| Database | Supabase Postgres, in a private `kitchen` schema the public Data API can't see, through a restricted `kitchen_app` role |
| Sign-in | 6-digit email codes (Nodemailer + Gmail). No passwords; only people the cook adds can enter |
| Planning | Groq `gpt-oss-120b`, falling back to Gemini when Groq fails or runs out |
| Photos | Gemini only. Shrunk on the phone, never stored |

The AI picks dishes; code enforces the rules. Allergens, and any meat or egg that isn't in the kitchen, are removed from the list of foods the AI is able to choose, and every answer is checked again before it is saved. Nutrition is arithmetic over USDA data (`scripts/build-foods.py`), not AI guesses. A few Indian foods missing from USDA use approximate values, marked `"approx": true` in `src/lib/foods.data.json`.

## Setup

1. Run the files in `supabase/migrations`, in order, on the Supabase project.
2. Give the app role a login: `alter role kitchen_app login password '<long random password>';`
3. Set the variables in `.env.example` in Vercel, then redeploy. The sign-in page lists anything still missing.
4. `COOK_EMAIL` can list the whole family, cook first, separated by commas. Sign in with any of those addresses, have the cook check everyone on the Family page, add food, make a plan.

`GMAIL_APP_PASSWORD` is a Google [app password](https://myaccount.google.com/apppasswords), which needs 2-Step Verification on the account.

## Development

```bash
npm install
npm test
npm run dev
```
