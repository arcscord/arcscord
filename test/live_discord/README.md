# Live Discord checks

Checks the V2 packages against the real Discord API, with three test bots.
They never run with `pnpm test` nor in CI.

1. Fill the variables of `.env.example` in the `.env` file at the root of the repository.
2. Run `pnpm test:live`. It takes a few minutes, since Discord only accepts one
   connection every five seconds per bot.
3. Run `pnpm test:live:interactive` to also check interactions. Each bot posts a
   button, and someone has to click it within 60 seconds. Two bots then create
   an `/avatar` command in the test server, and someone has to use it within
   5 minutes. They then publish a subcommand with suggestions, a user menu and a
   message menu, to use within 5 minutes too. These commands are deleted
   afterwards; the others are left untouched.

The bots post silent messages in the test channel, then delete them. Each run
uses fewer than 25 of the 1,000 daily connections of a bot.
