# User Interview Guide (Stage 0)

**Goal:** confirm (or kill) the core assumptions before building Stage 1. **Target:** 20 interviews, 20–30 minutes each.

## Who to talk to

People who have **shipped or are about to ship** an app built mostly with AI tools (Claude Code, Cursor, Lovable, Bolt, Replit, v0). Mix: 10 indie hackers / solo founders, 5 freelancers / agencies, 5 early-stage startup developers without DevOps help.

Where to find them: indie-hacker and AI-builder communities, X/Twitter and Reddit build-in-public posts, Discord servers of AI builder tools, local startup groups.

## Rules

- Ask about **past behaviour**, not opinions about future products. "Tell me about the last time…" beats "Would you use…?"
- Don't pitch until the last 5 minutes.
- Write down exact quotes.

## Questions

**Context**

1. What did you build, with which tools, and where does it run today?
2. How many people use it? Does it make money?

**Launch and production pain**
3. Walk me through the last time you deployed it. What was hard or confusing?
4. Has it ever broken in production? What happened, how did you find out, how long to fix?
5. How do you know today whether it's up and healthy?
6. Have you worried about security (exposed keys, open database)? Ever had an incident?
7. Have you had a surprise bill (cloud, AI API)? What happened?

**Current solutions and spending**
8. What do you use or pay for today to deploy, monitor or secure it? Monthly cost?
9. Have you ever paid someone (freelancer, friend) to help with deployment or a production problem?

**Form factor**
10. Do you use the terminal comfortably? Which would you reach for first: a desktop app, a command in the terminal, or asking your AI coding tool?
11. Would you need it in your own AWS account, or is a host like Vercel/Railway fine? Why?

**Willingness to pay (last 5 minutes, after a short pitch)**
12. If a tool caught problems like the ones you described and fixed them as PRs, would you try it? What would make you trust it?
13. Would you pay $29/month to have it watch your app and explain/fix incidents? What would need to be true?

## After each interview

Log it in `interviews-log.md` (one row per interview).

## Decision rules after 20 interviews

| Signal                                                                 | Decision                                                   |
| ---------------------------------------------------------------------- | ---------------------------------------------------------- |
| ≥ 12/20 report a real production/security problem in the last 6 months | Proceed with Launch Check as planned                       |
| ≥ 10/20 prefer a visual app over the terminal                          | Move the desktop app earlier (start it during Stage 1)     |
| ≥ 8/20 say they'd consider paying for monitoring/incident help         | Keep On-Call as the paid product                           |
| < 6/20 care about owning their AWS account                             | Bring the PaaS adapter (Render/Railway) forward to Stage 3 |
