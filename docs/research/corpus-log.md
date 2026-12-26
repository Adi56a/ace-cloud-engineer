# Repo Corpus Log

**Goal:** 30+ real AI-built repositories (public, or shared with the owner's written consent), each manually reviewed for production problems. This list ranks the rules in `docs/standard/README.md` and seeds `evals/corpus`.

**Rules:** never copy private code into this repository without consent. Record only rule IDs and short descriptions here, never secrets. If you find a live secret in a public repo, notify the owner privately and don't publish it.

## Method (2026-12-27)

63 public repositories were found through GitHub code search for the marks AI tools leave behind (`lovable-tagger`, "built with bolt.new", v0 links, `.cursorrules`, `CLAUDE.md`). 51 contain an app ACE supports and are counted here; the rest are tutorials, lists or other languages. Each was scanned with all 25 rules (`ACE-SEC-008` with `--online`).

**What was checked by hand:** every finding of the secret, authorization, AI-cost, port, migration and Supabase rules was read next to its code. The common low-risk rules (health check, pinned version, `.env.example`) were not read one by one. The owners have not confirmed anything, so this is not yet the "findings owners call real" evidence that Stage 0 asks for.

**Limits:** search by keyword is not a random sample, and public repositories may be less finished than real products. Repositories are listed without names because some still contain live-looking secrets.

| #   | Alias  | Stack                   | Built with (search group) | Consent | Findings (without the ACE- prefix)                                                                         | Score (offline) |
| --- | ------ | ----------------------- | ------------------------- | ------- | ---------------------------------------------------------------------------------------------------------- | --------------- |
| 1   | app-01 | node, vite-static       | Lovable                   | public  | CFG-001, CFG-002, CFG-004, CFG-005, OBS-002, REL-001, REL-002, REL-004, SEC-006, SEC-008, SEC-009, SEC-010 | 14              |
| 2   | app-02 | nextjs                  | Lovable                   | public  | CFG-002, CFG-005, OBS-002, REL-001, SEC-008                                                                | 84              |
| 3   | app-03 | node                    | Lovable                   | public  | CFG-002, CFG-005, OBS-002, REL-001, REL-002, REL-004, SEC-008, SEC-009                                     | 63              |
| 4   | app-04 | vite-static             | Lovable                   | public  | CFG-005, REL-005                                                                                           | 95              |
| 5   | app-05 | vite-static             | Lovable                   | public  | CFG-001, CFG-002, CFG-005, SEC-008, SEC-009                                                                | 49              |
| 6   | app-06 | vite-static, node       | Lovable                   | public  | CFG-001, CFG-002, CFG-004, CFG-005, OBS-002, REL-001, REL-004, SEC-001, SEC-008, SEC-009                   | 0               |
| 7   | app-07 | vite-static             | Lovable                   | public  | CFG-005, SEC-008, SEC-009                                                                                  | 89              |
| 8   | app-08 | nextjs                  | Lovable                   | public  | CFG-001, CFG-005, OBS-002, REL-001, SEC-008                                                                | 84              |
| 9   | app-09 | node                    | Lovable                   | public  | CFG-003, OBS-002, REL-001, REL-004, SEC-008                                                                | 84              |
| 10  | app-10 | nextjs                  | Bolt                      | public  | CFG-001, CFG-005, OBS-002, REL-001, SEC-008                                                                | 84              |
| 11  | app-11 | vite-static             | Bolt                      | public  | CFG-001, CFG-005, SEC-008                                                                                  | 89              |
| 12  | app-12 | vite-static             | Bolt                      | public  | CFG-001, CFG-005, CFG-006, REL-005                                                                         | 81              |
| 13  | app-13 | vite-static             | Bolt                      | public  | CFG-005                                                                                                    | 99              |
| 14  | app-14 | vite-static             | Bolt                      | public  | CFG-005                                                                                                    | 99              |
| 15  | app-15 | vite-static             | Bolt                      | public  | CFG-001, CFG-005, SEC-008, SEC-009                                                                         | 79              |
| 16  | app-16 | vite-static             | Bolt                      | public  | CFG-005, SEC-008                                                                                           | 99              |
| 17  | app-17 | nextjs                  | Bolt                      | public  | CFG-001, CFG-005, OBS-002, SEC-001, SEC-006, SEC-008                                                       | 53              |
| 18  | app-18 | nextjs                  | v0                        | public  | CFG-001, CFG-005, OBS-002, REL-001, SEC-008                                                                | 84              |
| 19  | app-19 | nextjs                  | v0                        | public  | CFG-001, OBS-001, OBS-002, REL-001, REL-005, SEC-002                                                       | 52              |
| 20  | app-20 | nextjs                  | v0                        | public  | CFG-002, CFG-005, OBS-002, REL-001, SEC-008                                                                | 84              |
| 21  | app-21 | python                  | v0                        | public  | CFG-001, CFG-002, CFG-005, OBS-002, SEC-008                                                                | 66              |
| 22  | app-22 | nextjs                  | v0                        | public  | CFG-005, OBS-002, REL-001, SEC-008                                                                         | 94              |
| 23  | app-23 | node                    | Cursor rules + Supabase   | public  | CFG-001, CFG-005, OBS-002, REL-001, SEC-008                                                                | 84              |
| 24  | app-24 | node, vite-static       | Cursor rules + Supabase   | public  | CFG-001, CFG-002, CFG-003, CFG-005, OBS-002, REL-004, SEC-008                                              | 46              |
| 25  | app-25 | node                    | Cursor rules + Supabase   | public  | CFG-002, CFG-005, CST-001, OBS-002, REL-001, SEC-008                                                       | 80              |
| 26  | app-26 | node, vite-static       | Cursor rules + Supabase   | public  | CFG-001, CFG-002, OBS-002, REL-001, SEC-008                                                                | 70              |
| 27  | app-27 | python                  | Cursor rules + Supabase   | public  | CFG-001, CFG-005, OBS-002, SEC-008                                                                         | 88              |
| 28  | app-28 | python                  | Cursor rules + Supabase   | public  | CFG-001, CFG-005, CST-001, OBS-001, SEC-001                                                                | 56              |
| 29  | app-29 | node                    | Claude Code + FastAPI     | public  | CFG-001, CFG-002, OBS-002, REL-001, REL-004, SEC-001, SEC-008, SEC-009                                     | 29              |
| 30  | app-30 | python, fastapi, nextjs | Claude Code + FastAPI     | public  | CFG-001, CFG-002, CFG-005, OBS-002, REL-001                                                                | 62              |
| 31  | app-31 | fastapi                 | Claude Code + FastAPI     | public  | CFG-001, OBS-001, REL-001, SEC-008                                                                         | 82              |
| 32  | app-32 | fastapi, vite-static    | Claude Code + FastAPI     | public  | CFG-001, CFG-002, CFG-005, SEC-006, SEC-008                                                                | 58              |
| 33  | app-33 | python                  | Claude Code + FastAPI     | public  | CFG-005, OBS-002                                                                                           | 98              |
| 34  | app-34 | python, fastapi, node   | Claude Code + FastAPI     | public  | CFG-001, CFG-002, CFG-005, OBS-002, REL-001, REL-004, SEC-008                                              | 49              |
| 35  | app-35 | fastapi, nextjs, node   | Claude Code + FastAPI     | public  | CFG-001, CFG-002, CFG-005, CST-001, OBS-002, REL-001, SEC-008                                              | 65              |
| 36  | app-36 | fastapi                 | Claude Code + FastAPI     | public  | CFG-001, CFG-004, CFG-005, SEC-006, SEC-007, SEC-008                                                       | 65              |
| 37  | app-37 | nextjs                  | Claude Code + Next.js     | public  | CFG-001, CFG-002, CFG-005, REL-001, SEC-008                                                                | 75              |
| 38  | app-38 | nextjs                  | Claude Code + Next.js     | public  | CFG-005, OBS-002, REL-001, SEC-008                                                                         | 94              |
| 39  | app-39 | nextjs                  | Claude Code + Next.js     | public  | CFG-001, CFG-002, CFG-005, CST-001, REL-001, SEC-002, SEC-008                                              | 46              |
| 40  | app-40 | nextjs                  | Claude Code + Next.js     | public  | CFG-001, CFG-005, REL-001, SEC-008                                                                         | 85              |
| 41  | app-41 | nextjs                  | Claude Code + Next.js     | public  | CFG-001, CFG-002, OBS-002, REL-001, SEC-004, SEC-008                                                       | 40              |
| 42  | app-42 | nextjs                  | Claude Code + Next.js     | public  | CFG-001, CFG-002, CST-001, OBS-001                                                                         | 62              |
| 43  | app-43 | nextjs                  | Claude Code + Next.js     | public  | CFG-001, CFG-005, OBS-002, REL-001, SEC-008                                                                | 84              |
| 44  | app-44 | python                  | Claude Code + Next.js     | public  | CFG-001, OBS-002                                                                                           | 78              |
| 45  | app-45 | node                    | Cursor rules + Express    | public  | CFG-001, CFG-005, OBS-002, REL-004, SEC-008                                                                | 87              |
| 46  | app-46 | node                    | Cursor rules + Express    | public  | CFG-001, CFG-002, OBS-002, REL-001, REL-004, SEC-008                                                       | 74              |
| 47  | app-47 | node                    | Cursor rules + Express    | public  | CFG-001, CFG-003, CFG-005, OBS-002, REL-001, REL-004, SEC-008                                              | 71              |
| 48  | app-48 | node                    | Cursor rules + Express    | public  | CFG-001, OBS-002, REL-001, REL-004, SEC-008                                                                | 84              |
| 49  | app-49 | nextjs, node            | Cursor rules + Express    | public  | CFG-001, OBS-002, REL-001, REL-005, SEC-010                                                                | 58              |
| 50  | app-50 | nextjs                  | Cursor rules + Express    | public  | CFG-001, CFG-005, REL-001, SEC-008                                                                         | 85              |
| 51  | app-51 | node, python            | Cursor rules + Express    | public  | CFG-001, CFG-002, OBS-002, SEC-008                                                                         | 68              |

Median score: 79. 7 of 51 reach 90 ("Ready to launch").

## Frequency summary

| Rule ID     | Apps affected | % of corpus |
| ----------- | ------------- | ----------- |
| ACE-SEC-008 | 40            | 78%         |
| ACE-CFG-005 | 39            | 76%         |
| ACE-CFG-001 | 38            | 75%         |
| ACE-OBS-002 | 33            | 65%         |
| ACE-REL-001 | 30            | 59%         |
| ACE-CFG-002 | 21            | 41%         |
| ACE-REL-004 | 11            | 22%         |
| ACE-SEC-009 | 7             | 14%         |
| ACE-CST-001 | 5             | 10%         |
| ACE-SEC-006 | 4             | 8%          |
| ACE-REL-005 | 4             | 8%          |
| ACE-SEC-001 | 4             | 8%          |
| ACE-OBS-001 | 4             | 8%          |
| ACE-CFG-004 | 3             | 6%          |
| ACE-CFG-003 | 3             | 6%          |
| ACE-REL-002 | 2             | 4%          |
| ACE-SEC-010 | 2             | 4%          |
| ACE-SEC-002 | 2             | 4%          |
| ACE-CFG-006 | 1             | 2%          |
| ACE-SEC-007 | 1             | 2%          |
| ACE-SEC-004 | 1             | 2%          |

Not seen in this corpus: ACE-SEC-003, ACE-SEC-005, ACE-REL-003, ACE-CST-002. They stay because each describes a known public incident type and has a failing and a passing test app; review them again when the corpus grows.

## What the corpus changed in ACE

- **Secret rule:** it flagged 10 apps, now 4. The removed ones were false alarms (key headers in docs, placeholder passwords, sample keys, the demo key every local Supabase install shares). Now a key needs its body and a password must not be a placeholder. Two of the remaining 4 are sample values in a test and in a prompt, not live keys.
- **Missed apps:** an app one folder down (`my-app/package.json`) was not recognised and got 100/100. It is found now, and a scan that recognises no app says so.
- **`.gitignore` in subfolders** was not read, so an ignored `backend/.env` could be reported as published.
- **Large lockfiles** (over 1 MB) were skipped and reported as missing.
- **Authorization rule:** real apps keep the route and the saving code in different files, so it now follows a route to its controller. All findings it made here were confirmed by reading the code.
- **localhost rule:** a development branch spread over several lines, and leftover test folders, are no longer reported.
